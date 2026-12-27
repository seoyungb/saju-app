'use strict';
/**
 * 포트원(PortOne) V2 결제 검증 + 통합 이용권(패스) 관리.
 * - 키는 환경변수로 받는다 (저장소에 커밋 금지):
 *     PORTONE_STORE_ID     : 상점 ID (프론트 SDK용, 공개돼도 됨)
 *     PORTONE_CHANNEL_KEY  : 채널 키 (프론트 SDK용, 공개돼도 됨)
 *     PORTONE_API_SECRET   : V2 API Secret (서버 전용, 절대 노출 금지)
 *     PAY_PRICE            : 이용권 가격(원), 기본 4900
 *     PAY_ORDER_NAME       : 주문명
 *     PAY_PASS_HOURS       : 이용권 유효 시간(시간), 기본 24
 * - API_SECRET 가 없으면 결제 비활성(payEnabled=false) → 기존처럼 바로 열림.
 * - 결제가 검증되면 "통합 이용권"(만료시각을 서명한 토큰)을 발급한다.
 *   이용권은 유효기간(기본 24시간) 동안 모든 프리미엄 메뉴(사주·타로·궁합·오늘)에서
 *   횟수 제한 없이 무제한으로 쓰며, 사용해도 소비되지 않는다.
 *   만료시각이 토큰에 서명돼 있어 서버 재시작과도 무관(저장 불필요).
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
  return process.env.PAY_ORDER_NAME || '사주랩 프리미엄 이용권';
}
function passHours() {
  const h = parseInt(process.env.PAY_PASS_HOURS, 10);
  return Number.isFinite(h) && h > 0 ? h : 24;
}

// 서명 비밀키: API Secret 재사용(결제 활성 시 항상 존재, env라 재시작에도 안정)
function signSecret() {
  return apiSecret() || 'saju-pass-dev-secret';
}
function sign(payload) {
  return crypto.createHmac('sha256', signSecret()).update(payload).digest('hex').slice(0, 32);
}

/** 통합 이용권 발급: 만료시각을 서명한 토큰 (저장 불필요) */
function issuePass() {
  const expiresAt = Date.now() + passHours() * 3600 * 1000;
  const payload = 'pass.' + expiresAt;
  const token = payload + '.' + sign(payload);
  return { unlockToken: token, expiresAt };
}

/** 이용권 유효성 검사(소비하지 않음): 서명 일치 + 미만료 */
function isPassValid(token) {
  if (!token || typeof token !== 'string') return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!payload.startsWith('pass.')) return false;
  if (sign(payload) !== sig) return false;
  const exp = parseInt(payload.slice(5), 10);
  return Number.isFinite(exp) && exp > Date.now();
}

/** 포트원 결제 단건 조회로 결제를 검증한다. 성공 시 통합 이용권 발급. */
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
    // 검증 성공 → 통합 이용권 발급 (유효기간 내 전 메뉴 무제한)
    const pass = issuePass();
    return { ok: true, unlockToken: pass.unlockToken, expiresAt: pass.expiresAt };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  storeId, channelKey, isPayEnabled, price, orderName, passHours,
  verifyPayment, isPassValid, issuePass,
  // 하위호환: 서버 코드가 쓰던 이름 (이제 소비하지 않고 유효성만 검사)
  redeemUnlock: isPassValid,
};
