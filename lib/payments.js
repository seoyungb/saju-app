'use strict';
/**
 * 포트원(PortOne) V2 결제 검증 + 프리미엄 잠금해제(unlock) 관리.
 * - 키는 환경변수로 받는다 (저장소에 커밋 금지):
 *     PORTONE_STORE_ID     : 상점 ID (프론트 SDK용, 공개돼도 됨)
 *     PORTONE_CHANNEL_KEY  : 채널 키 (프론트 SDK용, 공개돼도 됨)
 *     PORTONE_API_SECRET   : V2 API Secret (서버 전용, 절대 노출 금지)
 *     PAY_PRICE            : 프리미엄 리포트 가격(원), 기본 4900
 *     PAY_ORDER_NAME       : 주문명
 * - API_SECRET 가 없으면 결제 비활성(payEnabled=false) → 기존처럼 바로 열림.
 * - 결제가 검증되면 1회용 unlockToken 을 발급하고, 프리미엄 생성 때 1회 소비한다.
 */

const crypto = require('node:crypto');

const PORTONE_API = 'https://api.portone.io';

function storeId() {
  return (process.env.PORTONE_STORE_ID || '').trim();
}
function channelKey() {
  return (process.env.PORTONE_CHANNEL_KEY || '').trim();
}
function apiSecret() {
  return (process.env.PORTONE_API_SECRET || '').trim();
}
function isPayEnabled() {
  // 상점·채널·시크릿이 모두 있어야 결제 검증 가능 → 결제 활성
  return !!(storeId() && channelKey() && apiSecret());
}
function price() {
  const p = parseInt(process.env.PAY_PRICE, 10);
  return Number.isFinite(p) && p > 0 ? p : 4900;
}
function orderName() {
  return process.env.PAY_ORDER_NAME || '사주랩 프리미엄 리포트';
}

// 검증된 주문 / 발급된 unlock 토큰 (메모리 저장: 재시작 시 초기화 — MVP)
const paidOrders = new Map(); // paymentId -> { amount, ts }
const unlocks = new Map(); // token     -> { orderId, consumed, ts }

/** 포트원 결제 단건 조회로 결제를 검증한다. 성공 시 unlock 토큰 발급. */
async function verifyPayment({ paymentId }) {
  const secret = apiSecret();
  if (!secret) throw new Error('PORTONE_API_SECRET 미설정');
  if (!paymentId) throw new Error('결제 정보 누락');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(`${PORTONE_API}/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `PortOne ${secret}` },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && (data.message || data.type)) || `결제 조회 실패(${res.status})`;
      throw new Error(msg);
    }
    // 결제 상태 확인 (PAID = 승인 완료)
    if (data.status !== 'PAID') {
      throw new Error(`결제가 완료되지 않았어요 (상태: ${data.status || '알 수 없음'})`);
    }
    // 금액 위변조 방지: 서버가 정한 가격과 실제 결제액이 일치해야 함
    const paid = data.amount && Number(data.amount.total);
    if (paid !== price()) {
      throw new Error('결제 금액이 올바르지 않습니다.');
    }
    // 검증 성공 → 주문 기록 + unlock 토큰 발급
    paidOrders.set(paymentId, { amount: paid, ts: Date.now() });
    const token = crypto.randomBytes(24).toString('hex');
    unlocks.set(token, { orderId: paymentId, consumed: false, ts: Date.now() });
    return { ok: true, unlockToken: token };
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
  storeId, channelKey, isPayEnabled, price, orderName,
  verifyPayment, isUnlockValid, redeemUnlock,
};
