'use strict';
/**
 * 프리미엄 이용 코드(쿠폰) 생성기.
 *
 * 사용법:
 *   node scripts/gen-codes.js <ACCESS_CODE_SECRET> [개수]
 *
 * - <ACCESS_CODE_SECRET> 는 Render 환경변수 ACCESS_CODE_SECRET 과 "똑같은 값"이어야
 *   서버가 이 코드를 유효한 것으로 인식합니다. (아무에게도 공유 금지)
 * - [개수] 생략 시 20개 생성.
 * - 출력된 코드를 스마트스토어/크몽 주문이 들어올 때 한 건당 하나씩 전달하세요.
 *   (판매 목록은 별도 스프레드시트로 관리 권장)
 *
 * 예) node scripts/gen-codes.js my-super-secret-123 50 > codes.txt
 */
const secret = process.argv[2];
const count = parseInt(process.argv[3], 10) || 20;

if (!secret) {
  console.error('사용법: node scripts/gen-codes.js <ACCESS_CODE_SECRET> [개수]');
  process.exit(1);
}

// payments.js 가 호출 시점에 process.env 를 읽으므로, require 전에 주입
process.env.ACCESS_CODE_SECRET = secret;
const { makeCode } = require('../lib/payments');

const seen = new Set();
const codes = [];
while (codes.length < count) {
  const c = makeCode();
  if (seen.has(c)) continue;
  seen.add(c);
  codes.push(c);
}

console.log(codes.join('\n'));
console.error(`\n✅ ${codes.length}개 생성 완료. 이 코드들은 ACCESS_CODE_SECRET 가 바뀌면 무효화됩니다.`);
