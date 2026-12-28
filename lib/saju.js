'use strict';
const { calculateFourPillars } = require('manseryeok');

/**
 * 입력을 받아 사주팔자를 계산하고, AI 프롬프트/화면에 쓰기 좋은 요약 객체로 변환한다.
 *
 * input: { year, month, day, hour?, minute?, isLunar?, isLeapMonth?, gender? }
 */
// 한글 발음오행 (성명학): 초성 자음 → 오행
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const CHO_EL = {
  ㄱ: '목', ㄲ: '목', ㅋ: '목',
  ㄴ: '화', ㄷ: '화', ㄸ: '화', ㄹ: '화', ㅌ: '화',
  ㅇ: '토', ㅎ: '토',
  ㅅ: '금', ㅆ: '금', ㅈ: '금', ㅉ: '금', ㅊ: '금',
  ㅁ: '수', ㅂ: '수', ㅃ: '수', ㅍ: '수',
};
function nameElements(name) {
  if (!name || typeof name !== 'string') return null;
  const chars = [...name.trim()].filter((ch) => {
    const c = ch.codePointAt(0);
    return c >= 0xac00 && c <= 0xd7a3;
  });
  if (!chars.length) return null;
  const per = chars.map((ch) => {
    const idx = ch.codePointAt(0) - 0xac00;
    const cho = CHO[Math.floor(idx / 588)];
    return { char: ch, cho, el: CHO_EL[cho] || '토' };
  });
  const counts = {};
  per.forEach((p) => { counts[p.el] = (counts[p.el] || 0) + 1; });
  const summary = per.map((p) => `${p.char}=${p.el}`).join(', ');
  return { name: name.trim(), per, counts, summary };
}

function computeSaju(input) {
  const year = toInt(input.year);
  const month = toInt(input.month);
  const day = toInt(input.day);
  if (!year || !month || !day) {
    throw new Error('생년월일(년/월/일)은 필수입니다.');
  }

  const hasTime =
    input.hour !== undefined && input.hour !== null && input.hour !== '';
  const hour = hasTime ? toInt(input.hour) : 12; // 시간 미입력 시 정오로 계산(시주는 참고용)
  const minute = hasTime ? toInt(input.minute) || 0 : 0;

  const birthInfo = {
    year,
    month,
    day,
    hour,
    minute,
    isLunar: !!input.isLunar,
    isLeapMonth: !!input.isLeapMonth,
  };
  if (input.gender === 'male' || input.gender === 'female') {
    birthInfo.gender = input.gender;
  }

  const r = calculateFourPillars(birthInfo);
  const hanja = r.toHanjaObject();

  // 오행 분포 (천간 + 지지). 시간 미입력 시엔 정오로 계산한 "참고용 시주"가
  // 생기므로(예: 임일간 오시=병오=화화), 시주는 실제 입력했을 때만 집계에 포함한다.
  const elementCounts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  const elementPairs = [r.yearElement, r.monthElement, r.dayElement];
  if (hasTime) elementPairs.push(r.hourElement);
  for (const pair of elementPairs) {
    if (pair) {
      if (elementCounts[pair.stem] !== undefined) elementCounts[pair.stem]++;
      if (elementCounts[pair.branch] !== undefined) elementCounts[pair.branch]++;
    }
  }

  const el = (pair, which) => (pair ? pair[which] : null);
  const pillars = {
    year: { korean: hanja.year.korean, hanja: hanja.year.hanja, stemEl: el(r.yearElement, 'stem'), branchEl: el(r.yearElement, 'branch') },
    month: { korean: hanja.month.korean, hanja: hanja.month.hanja, stemEl: el(r.monthElement, 'stem'), branchEl: el(r.monthElement, 'branch') },
    day: { korean: hanja.day.korean, hanja: hanja.day.hanja, stemEl: el(r.dayElement, 'stem'), branchEl: el(r.dayElement, 'branch') },
    hour: hasTime ? { korean: hanja.hour.korean, hanja: hanja.hour.hanja, stemEl: el(r.hourElement, 'stem'), branchEl: el(r.hourElement, 'branch') } : null,
  };

  return {
    input: { year, month, day, hasTime, hour: hasTime ? hour : null, minute, isLunar: !!input.isLunar, gender: birthInfo.gender || null },
    pillars,
    dayMaster: {
      stem: pillars.day.korean[0],
      element: r.dayElement ? r.dayElement.stem : null,
    },
    elements: elementCounts,
    tenGods: r.tenGods,
    voidBranches: r.voidBranches,
    luckPillars: r.luckPillars
      ? { startAge: r.luckPillars.startAge, forward: r.luckPillars.forward }
      : null,
    summaryText: buildSummaryText(pillars, r, elementCounts, hasTime),
  };
}

function buildSummaryText(pillars, r, elements, hasTime) {
  const lines = [];
  lines.push(`연주: ${pillars.year.korean}(${pillars.year.hanja})`);
  lines.push(`월주: ${pillars.month.korean}(${pillars.month.hanja})`);
  lines.push(`일주: ${pillars.day.korean}(${pillars.day.hanja})  ← 일간(나 자신)=${pillars.day.korean[0]}`);
  lines.push(
    hasTime
      ? `시주: ${pillars.hour.korean}(${pillars.hour.hanja})`
      : `시주: (태어난 시간 미입력 — 시주 제외하고 풀이)`
  );
  lines.push(
    `오행 분포: 목${elements.목} 화${elements.화} 토${elements.토} 금${elements.금} 수${elements.수}`
  );
  if (r.dayElement) lines.push(`일간 오행: ${r.dayElement.stem}`);
  if (r.voidBranches && r.voidBranches.length) {
    lines.push(`공망: ${r.voidBranches.join(', ')}`);
  }
  if (r.luckPillars) {
    lines.push(`대운수: ${r.luckPillars.startAge}세 시작 (${r.luckPillars.forward ? '순행' : '역행'})`);
  }
  return lines.join('\n');
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

module.exports = { computeSaju, nameElements };
