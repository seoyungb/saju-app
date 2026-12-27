'use strict';
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runApiStream, hasApiKey } = require('./anthropic');

/**
 * 데스크톱 앱에 번들된 claude.exe 를 찾는다.
 * 우선순위: 환경변수 CLAUDE_BIN → Claude-Data 하위 최신 버전 → PATH의 'claude'
 */
function findClaudeBin() {
  if (process.env.CLAUDE_BIN && fs.existsSync(process.env.CLAUDE_BIN)) {
    return process.env.CLAUDE_BIN;
  }
  try {
    const base = path.join(os.homedir(), 'AppData', 'Local', 'Claude-Data');
    const found = [];
    // Claude-Data/<profile>/claude-code/<version>/<hash>/claude.exe
    for (const profile of safeReaddir(base)) {
      const cc = path.join(base, profile, 'claude-code');
      for (const version of safeReaddir(cc)) {
        for (const hash of safeReaddir(path.join(cc, version))) {
          const exe = path.join(cc, version, hash, 'claude.exe');
          if (fs.existsSync(exe)) found.push({ version, exe });
        }
      }
    }
    if (found.length) {
      found.sort((a, b) => compareVersion(b.version, a.version));
      return found[0].exe;
    }
  } catch {
    /* ignore */
  }
  return 'claude'; // PATH fallback
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function compareVersion(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

let CACHED_BIN = null;
function getClaudeBin() {
  if (!CACHED_BIN) CACHED_BIN = findClaudeBin();
  return CACHED_BIN;
}

/**
 * 프리미엄(AI 풀이) 사용 가능 여부.
 * - PREMIUM=on / off 로 강제 가능
 * - ANTHROPIC_API_KEY 가 있으면 사용 가능 (클라우드/공개 배포)
 * - 그 외: 실제 claude 실행파일이 있을 때만 true (로컬)
 */
function isPremiumAvailable() {
  if (process.env.PREMIUM === 'off') return false;
  if (process.env.PREMIUM === 'on') return true;
  if (hasApiKey()) return true;
  const bin = getClaudeBin();
  return bin !== 'claude' && fs.existsSync(bin);
}

/**
 * AI 런타임이 실제로 호출 가능한가 (PREMIUM UI 플래그와 무관).
 * - API 키가 있거나(클라우드) 로컬 claude 실행파일이 있을 때만 true.
 * - 타로/오늘카드가 무료 폴백으로 떨어질지 판단하는 데 사용.
 */
function hasAiRuntime() {
  if (hasApiKey()) return true;
  const bin = getClaudeBin();
  return bin !== 'claude' && fs.existsSync(bin);
}

const AI_FAIL_MSG =
  '⭐ AI 상세 풀이를 불러오지 못했어요. 잠시 후 다시 시도하시거나 무료 요약을 이용해 주세요. (이 서버에 AI 실행 환경이 없을 수 있어요)';
function friendlyErr(e) {
  const m = ((e && e.message) || '').toString();
  if (!m || /ENOENT|not found|spawn|실행 실패|실행파일|시간 초과|ETIMEDOUT/i.test(m)) return AI_FAIL_MSG;
  return m;
}

/**
 * claude -p (헤드리스) 로 프롬프트를 실행하고 응답 텍스트를 반환한다.
 * cwd 를 임시 폴더로 두어 프로젝트 설정/MCP 를 로드하지 않도록 한다.
 */
// 기본 모델: 속도 우선 haiku. 품질을 원하면 CLAUDE_MODEL=sonnet 등으로 변경.
const DEFAULT_MODEL = process.env.CLAUDE_MODEL || 'haiku';
// 추론(thinking) 예산을 줄여 첫 글자까지 걸리는 시간을 단축. CLAUDE_EFFORT 로 변경 가능.
const DEFAULT_EFFORT = process.env.CLAUDE_EFFORT || 'low';
// 운세 앱 전용 최소 시스템 프롬프트 (Claude Code 기본 시스템 프롬프트 ~41k 토큰 교체 → 처리 속도↑)
const SYSTEM_PROMPT =
  '너는 한국어로 답하는 따뜻하고 센스있는 사주·운세·궁합 상담가야. 사용자 메시지의 형식 지시(섹션 제목·문장 수 등)를 그대로 따르고, 서론·메타발언 없이 결과만 바로 출력해.';

// MCP 서버를 로드하지 않도록 빈 설정 파일을 준비 (startup 단축)
let EMPTY_MCP = null;
function emptyMcpConfig() {
  if (EMPTY_MCP) return EMPTY_MCP;
  try {
    const p = path.join(os.tmpdir(), 'saju-empty-mcp.json');
    fs.writeFileSync(p, '{"mcpServers":{}}');
    EMPTY_MCP = p;
  } catch {
    EMPTY_MCP = null;
  }
  return EMPTY_MCP;
}

// 공통 속도 최적화 플래그: 스킬/슬래시커맨드/외부 MCP 비활성 + 최소 시스템 프롬프트 + 낮은 추론 예산
function fastArgs(model) {
  const args = ['-p'];
  if (model) args.push('--model', model);
  if (DEFAULT_EFFORT) args.push('--effort', DEFAULT_EFFORT);
  args.push('--system-prompt', SYSTEM_PROMPT);
  args.push('--disable-slash-commands', '--strict-mcp-config');
  const mcp = emptyMcpConfig();
  if (mcp) args.push('--mcp-config', mcp);
  return args;
}

function runClaude(prompt, { timeoutMs = 180000, model = DEFAULT_MODEL } = {}) {
  // API 키가 있으면 Anthropic API 사용 (클라우드/공개 배포)
  if (hasApiKey()) {
    return runApiStream(prompt, { timeoutMs, model, system: SYSTEM_PROMPT })
      .then((text) => { if (!text) throw new Error(AI_FAIL_MSG); return text; })
      .catch((e) => { throw new Error(friendlyErr(e)); });
  }
  const bin = getClaudeBin();
  const args = fastArgs(model);
  args.push(prompt);
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        cwd: os.tmpdir(),
        timeout: timeoutMs,
        maxBuffer: 20 * 1024 * 1024,
        windowsHide: true,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        const text = (stdout || '').trim();
        if (err && !text) {
          const msg = (stderr || err.message || '').toString().trim();
          return reject(new Error(friendlyErr(new Error(msg))));
        }
        resolve(text);
      }
    );
  });
}

/**
 * claude -p 를 스트리밍(stream-json)으로 실행.
 * 생성되는 텍스트 조각마다 onDelta(text) 를 호출하고, 완료되면 전체 텍스트로 resolve.
 */
function runClaudeStream(prompt, { timeoutMs = 180000, model = DEFAULT_MODEL } = {}, onDelta) {
  // API 키가 있으면 Anthropic API 로 스트리밍 (클라우드/공개 배포)
  if (hasApiKey()) {
    return runApiStream(prompt, { timeoutMs, model, system: SYSTEM_PROMPT }, onDelta)
      .then((text) => { if (!text) throw new Error(AI_FAIL_MSG); return text; })
      .catch((e) => { throw new Error(friendlyErr(e)); });
  }
  const bin = getClaudeBin();
  const args = fastArgs(model);
  args.push('--output-format', 'stream-json', '--include-partial-messages', '--verbose', prompt);
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: os.tmpdir(), windowsHide: true });
    let full = '';
    let buf = '';
    let stderr = '';
    let settled = false;
    const done = (fn) => (v) => { if (!settled) { settled = true; clearTimeout(timer); fn(v); } };
    const ok = done(resolve);
    const bad = done(reject);
    const timer = setTimeout(() => { try { child.kill(); } catch {} bad(new Error('시간 초과')); }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          if (
            ev.type === 'stream_event' &&
            ev.event && ev.event.type === 'content_block_delta' &&
            ev.event.delta && ev.event.delta.type === 'text_delta'
          ) {
            const t = ev.event.delta.text || '';
            full += t;
            if (onDelta) { try { onDelta(t); } catch {} }
          }
        } catch { /* 부분 JSON 라인 무시 */ }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (e) => bad(new Error(friendlyErr(e))));
    child.on('close', () => {
      const text = full.trim();
      if (text) ok(text);
      else bad(new Error(friendlyErr(new Error((stderr || '').trim()))));
    });
  });
}

module.exports = { runClaude, runClaudeStream, getClaudeBin, isPremiumAvailable, hasAiRuntime };
