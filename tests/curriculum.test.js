'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadScript } = require('./helpers/loadScript');
const { PHONICS_DATA } = loadScript('js/phonicsData.js', { capture: ['PHONICS_DATA'] });

test('a guardian only tests what its world taught first', () => {
  // World 1's guardian tests first, last, middle and rhyme; until stage 4
  // became Middle Sound Trail, nothing before it taught middle sounds.
  const worlds = [...new Set(PHONICS_DATA.stageList.map(s => s.world))];
  for (const w of worlds) {
    const stages = PHONICS_DATA.stageList.filter(s => s.world === w);
    const guardian = stages[stages.length - 1];
 // Taught anywhere earlier in the game: a later guardian may review old skills.
    const earlier = PHONICS_DATA.stageList.filter(s => s.id < guardian.id);
    const taught = new Set(earlier.flatMap(s => s.activities || []));
    const untaught = (guardian.activities || []).filter(a => !taught.has(a));
    assert.equal(untaught.length, 0, `world ${w}: "${guardian.name}" tests ${untaught.join(', ')} before teaching it`);
  }
});

test('World 1 runs first, last, rhyme, middle, then the guardian', () => {
  const lead = PHONICS_DATA.stageList.slice(0, 4).map(s => s.activities[0] === 'oral-blend' ? s.activities[1] : s.activities[0]);
  assert.equal(JSON.stringify(lead), JSON.stringify(['first', 'last', 'rhyme', 'middle']));
  assert.equal(PHONICS_DATA.getStage(4).name, 'Middle Sound Trail');
});
