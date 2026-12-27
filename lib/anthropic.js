'use strict';
/**
 * Anthropic Messages API 스트리밍 (클라우드/공개 배포용)
 * - 로컬에서는 claude -p (CLI) 를 쓰지만, Render 같은 서버엔 CLI 가 없으므로
 *   ANTHROPIC_API_KEY 가 설정되어 있으면 이 모듈로 AI 풀이를 생성한다.
 * - Node 18+ 내장 fetch 사용 (별도 SDK 의존성 없음).
 */

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

// 짧은 별칭 → 실제 모델 ID. ANTHROPIC_MODEL 로 통째로 덮어쓸 수 있음.
const MODEL_MAP = {
  haiku: 'claude-haiku-5-5', // 고속·저비용 (운세앱 기본)
  sonnet: 'claude-sonnet-5-6',
  opus: 'claude-opus-5-6',
};

function apiModel(model) {
  if (process.env.ANTHROPIC_MODEL) return process.env.ANTHROPIC_MODEL;
  if (!model) return MODEL_MAP.haiku;
  if (String(model).includes('-')) return model; // 이미 완전한 ID
  return MODEL_MAP[model] || MODEL_MAP.haiku;
}

/** API 키가 설정되어 있는가 (= 클라우드에서 AI 사용 가능) */
function hasApiKey() {
  return !!(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim());
}

const MAX_TOKENS = parseInt(process.env.ANTHROPIC_MAX_TOKENS, 10) || 2048;

/**
 * Messages API 를 SSE 스트리밍으로 호출.
 * text_delta 조각마다 onDelta(text) 를 호출하고, 완료되면 전체 텍스트로 resolve.
 */
async function runApiStream(prompt, { timeoutMs = 180000, model, system } = {}, onDelta) {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) throw new Error('ANTHROPIC_API_KEY 미설정');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let full = '';
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify({
        model: apiModel(model),
        max_tokens: MAX_TOKENS,
        system: system || undefined,
        messages: [{ role: 'user', content: prompt }],
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API ${res.status}: ${errText.slice(0, 200)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop() || '';
      for (const chunk of chunks) {
        const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
        if (!dataLine) continue;
        const json = dataLine.slice(5).trim();
        if (!json || json === '[DONE]') continue;
        let ev;
        try { ev = JSON.parse(json); } catch { continue; }
        if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
          const t = ev.delta.text || '';
          full += t;
          if (t && onDelta) { try { onDelta(t); } catch {} }
        } else if (ev.type === 'error') {
          throw new Error((ev.error && ev.error.message) || 'API error');
        }
      }
    }
    return full.trim();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { runApiStream, hasApiKey, apiModel, MODEL_MAP };
