'use strict';
/**
 * 토스페이먼츠 결제 승인 + 프리미엄 잠금해제(unlock) 관리.
 * - 키는 환경변수로 받는다 (저장소에 커밋 금지):
 *     TOSS_CLIENT_KEY  : 프론트 SDK 초기화용 (클라이언트에 노출됨)
 *     TOSS_SECRET_KEY  : 결제 승인 API 호출용 (서버 전용, 절대 노출 금지)
 *     TOSS_PRICE       : 프리미엄 리포트 가격(원), 기본 2900
 * - TOSS_SECRET_KEY 가 없으면 결제 비활성(payEnabled=false) → 기존처럼 AI가 바로 열림.
 * - 결제가 승인되면 1회용 unlockToken 을 발급하고, 프리미엄 생성 때 1회 소비한다.
 */

const crypto = require('node:crypto');

const CONFIRM_URL = 'https://api.tosspayments.com/v1/payments/confirm';
// 문서용 공개 테스트 클라이언트 키 (결제창이 열리는 데모용). 본인 키를 넣는 것을 권장.
const DEFAULT_TEST_CLIENT_KEY = 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm';

function clientKey() {
  return process.env.TOSS_CLIENT_KEY || DEFAULT_TEST_CLIENT_KEY;
}
function secretKey() {
  return (process.env.TOSS_SECRET_KEY || '').trim();
}
function isPayEnabled() {
  return !!secretKey(); // 시크릿 키가 있어야 결제 승인이 가능 → 결제 활성
}
function price() {
  const p = parseInt(process.env.TOSS_PRICE, 10);
  return Number.isFinite(p) && p > 0 ? p : 4900;
}
function orderName() {
  return process.env.TOSS_ORDER_NAME || '사주랩 프리미엄 AI 리포트';
}

// 승인된 주문 / 발급된 unlock 토큰 (메모리 저장: 재시작 시 초기화 — MVP)
const paidOrders = new Map(); // orderId -> { amount, ts }
const unlocks = new Map(); // token   -> { orderId, consumed, ts }

/** 토스 결제 승인 API 호출 */
async function confirmPayment({ paymentKey, orderId, amount }) {
  const sk = secretKey();
  if (!sk) throw new Error('TOSS_SECRET_KEY 미설정');
  if (!paymentKey || !orderId || !amount) throw new Error('결제 정보 누락');

  const auth = Buffer.from(sk + ':').toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(CONFIRM_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paymentKey, orderId, amount: Number(amount) }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && (data.message || data.code)) || `승인 실패(${res.status})`;
      throw new Error(msg);
    }
    // 승인 성공 → 주문 기록 + unlock 토큰 발급
    paidOrders.set(orderId, { amount: Number(amount), ts: Date.now() });
    const token = crypto.randomBytes(24).toString('hex');
    unlocks.set(token, { orderId, consumed: false, ts: Date.now() });
    return { ok: true, unlockToken: token, data };
  } finally {
    clearTimeout(timer);
  }
}

/** unlock 토큰 유효성 검사(소비하지 않음) */
function isUnlockValid(token) {
  const u = token && unlocks.get(token);
  return !!(u && !u.consumed);
}

/** unlock 토큰을 1회 소비 (프리미엄 생성 직전 호출). 성공 시 true. */
function redeemUnlock(token) {
  const u = token && unlocks.get(token);
  if (!u || u.consumed) return false;
  u.consumed = true;
  return true;
}

module.exports = {
  clientKey, secretKey, isPayEnabled, price, orderName,
  confirmPayment, isUnlockValid, redeemUnlock,
};
