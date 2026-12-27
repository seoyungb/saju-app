const { calculateFourPillars } = require('manseryeok');

const r = calculateFourPillars({
  year: 1993, month: 10, day: 7, hour: 14, minute: 30,
  isLunar: false, gender: 'female',
});

console.log('toString:', r.toString());
console.log('toObject:', JSON.stringify(r.toObject()));
console.log('toHanjaObject:', JSON.stringify(r.toHanjaObject()));
console.log('tenGods:', JSON.stringify(r.tenGods));
console.log('voidBranches:', JSON.stringify(r.voidBranches));
console.log('dayElement:', JSON.stringify(r.dayElement));
console.log('luckPillars.startAge:', r.luckPillars && r.luckPillars.startAge);
