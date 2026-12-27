'use strict';

// 메이저 아르카나 22장
const MAJOR = [
  ['0. 바보', 'The Fool'],
  ['1. 마법사', 'The Magician'],
  ['2. 여사제', 'The High Priestess'],
  ['3. 여황제', 'The Empress'],
  ['4. 황제', 'The Emperor'],
  ['5. 교황', 'The Hierophant'],
  ['6. 연인', 'The Lovers'],
  ['7. 전차', 'The Chariot'],
  ['8. 힘', 'Strength'],
  ['9. 은둔자', 'The Hermit'],
  ['10. 운명의 수레바퀴', 'Wheel of Fortune'],
  ['11. 정의', 'Justice'],
  ['12. 매달린 사람', 'The Hanged Man'],
  ['13. 죽음', 'Death'],
  ['14. 절제', 'Temperance'],
  ['15. 악마', 'The Devil'],
  ['16. 탑', 'The Tower'],
  ['17. 별', 'The Star'],
  ['18. 달', 'The Moon'],
  ['19. 태양', 'The Sun'],
  ['20. 심판', 'Judgement'],
  ['21. 세계', 'The World'],
];

// 마이너 아르카나 56장 생성
const SUITS = [
  ['완드', 'Wands'],
  ['컵', 'Cups'],
  ['소드', 'Swords'],
  ['펜타클', 'Pentacles'],
];
const RANKS = [
  ['에이스', 'Ace'],
  ['2', 'Two'],
  ['3', 'Three'],
  ['4', 'Four'],
  ['5', 'Five'],
  ['6', 'Six'],
  ['7', 'Seven'],
  ['8', 'Eight'],
  ['9', 'Nine'],
  ['10', 'Ten'],
  ['페이지', 'Page'],
  ['나이트', 'Knight'],
  ['퀸', 'Queen'],
  ['킹', 'King'],
];

function buildDeck() {
  const deck = MAJOR.map(([ko, en]) => ({ ko, en, arcana: 'major' }));
  for (const [sko, sen] of SUITS) {
    for (const [rko, ren] of RANKS) {
      deck.push({ ko: `${sko} ${rko}`, en: `${ren} of ${sen}`, arcana: 'minor' });
    }
  }
  return deck;
}

const DECK = buildDeck();

/** n장을 중복 없이 뽑고 정/역방향을 랜덤 지정 */
function drawCards(n = 1) {
  const pool = [...DECK];
  const out = [];
  for (let i = 0; i < n && pool.length; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    const card = pool.splice(idx, 1)[0];
    out.push({
      ko: card.ko,
      en: card.en,
      orientation: Math.random() < 0.5 ? '정방향' : '역방향',
    });
  }
  return out;
}

const FOCUS_LABELS = {
  total: '전체 운세',
  love: '연애운',
  money: '금전운',
  work: '일/직장운',
  newyear: '2027 신년운',
  spread: '3카드 스프레드',
};

module.exports = { drawCards, FOCUS_LABELS, DECK_SIZE: DECK.length };
