'use strict';
const path = require('node:path');
const express = require('express');
const { computeSaju, nameElements } = require('./lib/saju');
const { drawCards, FOCUS_LABELS } = require('./lib/tarot');
const { buildSajuPrompt, buildTarotPrompt, buildGunghapPrompt } = require('./lib/prompts');
const { buildFreeReading } = require('./lib/freeReading');
const { buildFreeTarot } = require('./lib/freeTarot');
const { buildFreeGunghap } = require('./lib/freeGunghap');
const { runClaude, runClaudeStream, getClaudeBin, isPremiumAvailable, hasAiRuntime } = require('./lib/claude');
const { storeId, channelKey, isPayEnabled, price, orderName, passHours, verifyPayment, isPassValid, isCodeUnlockEnabled, requireUnlock, redeemCode } = require('./lib/payments');

const app = express();
const PORT = process.env.PORT || 5178;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => {
  // premium: 실제로 AI 상세 리포트를 생성할 수 있는 환경인지 (무료 베타 시 라이브에선 false → 프런트가 프리미엄 숨김)
  res.json({ ok: true, premium: hasAiRuntime(), premiumFlag: isPremiumAvailable(), claudeBin: getClaudeBin() });
});

// 프론트 결제 설정 (상점·채널 키는 공개용). API Secret 은 절대 내려보내지 않음.
app.get('/api/config', (req, res) => {
  res.json({
    payEnabled: isPayEnabled(),
    codeEnabled: isCodeUnlockEnabled(),
    portOneStoreId: storeId(),
    portOneChannelKey: channelKey(),
    price: price(),
    orderName: orderName(),
    passHours: passHours(),
  });
});

// 이용 코드(쿠폰) 검증 → 성공 시 통합 이용권 발급 (PG 연동 전 외부 판매 채널용)
app.post('/api/unlock/code', (req, res) => {
  try {
    const { code } = req.body || {};
    const result = redeemCode(code);
    res.json({ ok: true, unlockToken: result.unlockToken, expiresAt: result.expiresAt });
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message || '코드 확인 실패' });
  }
});

// 포트원 결제 검증 → 성공 시 통합 이용권(만료형 토큰) 발급 (금액 검증은 서버에서 수행)
app.post('/api/payment/confirm', async (req, res) => {
  try {
    const { paymentId } = req.body || {};
    const result = await verifyPayment({ paymentId });
    res.json({ ok: true, unlockToken: result.unlockToken, expiresAt: result.expiresAt });
  } catch (err) {
    console.error('[payment/confirm]', err.message);
    res.status(400).json({ ok: false, message: err.message || '결제 검증 실패' });
  }
});

// 사주 풀이 (프리미엄 AI) — 결제 활성 시 유효한 unlockToken 필요
app.post('/api/saju', async (req, res) => {
  try {
    // 결제/코드 게이트: 활성화돼 있으면 유효한 이용권(unlockToken) 없이는 거부
    if (requireUnlock()) {
      const token = (req.body && req.body.unlockToken) || req.get('x-unlock-token');
      if (!isPassValid(token)) {
        return res.status(402).json({ ok: false, error: 'payment_required', message: '프리미엄 리포트는 결제/이용 코드 후 이용할 수 있어요.' });
      }
    }
    const saju = computeSaju(req.body || {});
    const name = sanitizeName(req.body && req.body.name);
    const nameInfo = nameElements(name);
    const mbti = sanitizeMbti(req.body && req.body.mbti);
    const mode = (req.body && req.body.mode) === 'newyear2027' ? 'newyear2027' : 'general';
    const concern = req.body && req.body.concern;
    const prompt = buildSajuPrompt(saju, { mbti, mode, name, nameInfo, concern });
    const send = sse(res);
    send('meta', { saju, mbti, mode });
    await runClaudeStream(prompt, {}, (t) => send('delta', t));
    send('done', {});
    res.end();
  } catch (err) {
    console.error('[saju]', err);
    failSSE(res, err, '사주 계산 실패');
  }
});

// 프리미엄 결제 게이트 (타로·오늘카드·궁합 공용) — 결제 활성 시 유효한 이용권 필요
function premiumGate(req, res) {
  if (!requireUnlock()) return true; // 로컬/키 미설정: 결제·코드 없이 허용
  const token = (req.body && req.body.unlockToken) || req.get('x-unlock-token');
  if (!isPassValid(token)) {
    res.status(402).json({ ok: false, error: 'payment_required', message: '프리미엄은 결제/이용 코드 후 이용할 수 있어요.' });
    return false;
  }
  return true;
}

// 무료 사주 요약 (AI 미사용 · 규칙기반 · 즉시 응답)
app.post('/api/saju-free', (req, res) => {
  try {
    const saju = computeSaju(req.body || {});
    const name = sanitizeName(req.body && req.body.name);
    const nameInfo = nameElements(name);
    const mbti = sanitizeMbti(req.body && req.body.mbti);
    const reading = buildFreeReading(saju, { name, nameInfo, mbti });
    res.json({ ok: true, saju, reading, mbti, tier: 'free' });
  } catch (err) {
    console.error('[saju-free]', err);
    res.status(400).json({ ok: false, error: err.message || '사주 계산 실패' });
  }
});

// 오늘의 타로
app.post('/api/taro', async (req, res) => {
  try {
    const allowed = ['total', 'love', 'money', 'work', 'newyear'];
    const reqFocus = req.body && req.body.focus;
    const focus = allowed.includes(reqFocus) ? reqFocus : 'total';
    const focusLabel = FOCUS_LABELS[focus];
    const isNewyear = focus === 'newyear';
    const premium = !!(req.body && req.body.premium);
    if (premium && !premiumGate(req, res)) return; // 402 응답됨
    const positions = isNewyear ? ['상반기', '하반기', '한 해 전략'] : ['과거', '현재', '미래'];
    const cards = drawCards(3).map((c, i) => ({ ...c, position: positions[i] }));
    const concern = req.body && req.body.concern;
    const prompt = buildTarotPrompt(cards, focusLabel, true, isNewyear ? 'newyear' : 'default', concern);
    const send = sse(res);
    send('meta', { focus, focusLabel, cards });
    if (premium && hasAiRuntime()) {
      try {
        await runClaudeStream(prompt, {}, (t) => send('delta', t));
      } catch (e) {
        send('delta', buildFreeTarot(cards, focusLabel)); // 상세 생성 실패 → 무료 해석
      }
    } else {
      send('delta', buildFreeTarot(cards, focusLabel)); // 무료 티어 → 규칙기반 해석
    }
    send('done', {});
    res.end();
  } catch (err) {
    console.error('[taro]', err);
    failSSE(res, err, '타로 리딩 실패');
  }
});

// 오늘의 카드 (단일 카드)
app.post('/api/daily', async (req, res) => {
  try {
    const premium = !!(req.body && req.body.premium);
    if (premium && !premiumGate(req, res)) return; // 402 응답됨
    const cards = drawCards(1).map((c) => ({ ...c, position: '오늘의 카드' }));
    const prompt = buildTarotPrompt(cards, '오늘의 운세', false);
    const send = sse(res);
    send('meta', { cards });
    if (premium && hasAiRuntime()) {
      try {
        await runClaudeStream(prompt, {}, (t) => send('delta', t));
      } catch (e) {
        send('delta', buildFreeTarot(cards, '오늘의 운세'));
      }
    } else {
      send('delta', buildFreeTarot(cards, '오늘의 운세'));
    }
    send('done', {});
    res.end();
  } catch (err) {
    console.error('[daily]', err);
    failSSE(res, err, '오늘의 카드 실패');
  }
});

// 궁합
app.post('/api/gunghap', async (req, res) => {
  try {
    const body = req.body || {};
    const premium = !!body.premium;
    if (premium && !premiumGate(req, res)) return; // 402 응답됨
    const a = computeSaju(body.a || {});
    const b = computeSaju(body.b || {});
    const relation = typeof body.relation === 'string' ? body.relation.slice(0, 20) : '연인';
    const mbtiA = sanitizeMbti(body.a && body.a.mbti);
    const mbtiB = sanitizeMbti(body.b && body.b.mbti);
    const nameA = sanitizeName(body.a && body.a.name);
    const nameB = sanitizeName(body.b && body.b.name);
    const nameInfoA = nameElements(nameA);
    const nameInfoB = nameElements(nameB);
    const concern = body.concern;
    const prompt = buildGunghapPrompt(a, b, { relation, mbtiA, mbtiB, nameA, nameB, nameInfoA, nameInfoB, concern });
    const send = sse(res);
    send('meta', { a, b, relation, mbtiA, mbtiB });
    if (premium && hasAiRuntime()) {
      try {
        await runClaudeStream(prompt, {}, (t) => send('delta', t));
      } catch (e) {
        send('delta', buildFreeGunghap(a, b, { relation, mbtiA, mbtiB, nameA, nameB }));
      }
    } else {
      send('delta', buildFreeGunghap(a, b, { relation, mbtiA, mbtiB, nameA, nameB }));
    }
    send('done', {});
    res.end();
  } catch (err) {
    console.error('[gunghap]', err);
    failSSE(res, err, '궁합 계산 실패');
  }
});

// SSE 스트리밍 헬퍼
function sse(res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (res.flushHeaders) res.flushHeaders();
  return (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function failSSE(res, err, fallback) {
  const msg = (err && err.message) || fallback;
  if (!res.headersSent) {
    res.status(400).json({ ok: false, error: msg });
  } else {
    try { res.write(`event: error\ndata: ${JSON.stringify({ error: msg })}\n\n`); } catch {}
    res.end();
  }
}

function sanitizeMbti(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().toUpperCase();
  return /^[EI][NS][TF][JP]$/.test(m) ? m : null;
}

function sanitizeName(v) {
  if (typeof v !== 'string') return null;
  const n = v.trim().replace(/[\r\n]/g, ' ').slice(0, 20);
  return n || null;
}

app.listen(PORT, () => {
  console.log(`\n🔮 사주 웹앱 실행 중 → http://localhost:${PORT}`);
  console.log(`   claude 실행파일: ${getClaudeBin()}\n`);
});
