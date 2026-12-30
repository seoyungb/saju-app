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

// 서명 비밀키: API Secret 우선, 없으면 코드 시크릿(쿠폰 모드), 둘 다 없으면 개발용.
// 코드 모드에서도 이용권 토큰이 위조되지 않도록 비공개 env(ACCESS_CODE_SECRET)로 서명한다.
function signSecret() {
  return apiSecret() || codeSecret() || 'saju-pass-dev-secret';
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

// ================= 이용 코드(쿠폰) =================
// PG(포트원) 연동 전, 스마트스토어·크몽 등 외부 채널에서 판매한 "이용 코드"로
// 프리미엄을 해제하는 다리(bridge). PG가 켜지면(isPayEnabled) 자동으로 PG가 우선된다.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 혼동 문자(0,1,I,O) 제외, 정확히 32자

function codeSecret() {
  return (process.env.ACCESS_CODE_SECRET || '').trim();
}
// PG 비활성 + 코드 시크릿 존재 → 코드 해제 모드
function isCodeUnlockEnabled() {
  return !isPayEnabled() && !!codeSecret();
}
// 프리미엄을 잠가야 하는 상황인지 (결제 또는 코드 중 하나라도 활성)
function requireUnlock() {
  return isPayEnabled() || isCodeUnlockEnabled();
}
function b32(buf) {
  let out = '';
  for (const byte of buf) out += CODE_ALPHABET[byte % 32]; // 256=8*32 → 균등
  return out;
}
function codeSig(serial) {
  const mac = crypto
    .createHmac('sha256', codeSecret() || 'saju-code-dev')
    .update('saju-code.v1.' + serial)
    .digest();
  return b32(mac).slice(0, 8);
}
/** 새 이용 코드 1개 생성: SAJU-XXXX-XXXX-XXXX (판매용, 시크릿 없이는 위조 불가) */
function makeCode() {
  const serial = b32(crypto.randomBytes(6)); // 6자 시리얼
  const core = serial + codeSig(serial); // 6 + 8 = 14자
  return 'SAJU-' + core.slice(0, 4) + '-' + core.slice(4, 8) + '-' + core.slice(8, 12) + '-' + core.slice(12);
}
/** 입력 코드 검증 → 유효하면 통합 이용권 발급, 아니면 throw */
function redeemCode(code) {
  if (!codeSecret()) throw new Error('코드 기능이 비활성 상태예요.');
  let cleaned = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length === 18 && cleaned.startsWith('SAJU')) cleaned = cleaned.slice(4);
  if (cleaned.length < 14) throw new Error('코드 형식이 올바르지 않아요.');
  const core = cleaned.slice(0, 14);
  const serial = core.slice(0, 6);
  const sig = core.slice(6, 14);
  if (codeSig(serial) !== sig) throw new Error('유효하지 않은 코드예요. 다시 확인해 주세요.');
  const pass = issuePass();
  return { ok: true, unlockToken: pass.unlockToken, expiresAt: pass.expiresAt };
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
  // 이용 코드(쿠폰) 모드
  isCodeUnlockEnabled, requireUnlock, makeCode, redeemCode,
  // 하위호환: 서버 코드가 쓰던 이름 (이제 소비하지 않고 유효성만 검사)
  redeemUnlock: isPassValid,
};
