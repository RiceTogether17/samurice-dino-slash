'use strict';
/**
 * Aggregate numbers from an autopilot run (`--out file.json`), shared by the
 * CI gate and by tools/autopilot-compare.js. Every value is a plain number so
 * two runs can be diffed by machine.
 */
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function summarize(rows) {
  const flat = k => rows.flatMap(r => r[k]);
  const rhythm = flat('rhythm'), clumsy = flat('clumsy');
  const sighted = rows.map(r => r.sighted);
  const clear = rs => rs.filter(c => c.clear);
  return {
    stageRuns: rows.length,
    sizes: [...new Set(rows.map(r => r.size))],
    idleClears: rows.filter(r => r.idle.clear).length,
    holdRightClears: rows.filter(r => r.hold.clear).length,
    rhythmClearShare: round(clear(rhythm).length / rhythm.length),
    sightedClearShare: round(clear(sighted).length / sighted.length),
    sightedCleanShare: round(sighted.filter(c => c.clear && !c.falls && !c.hits).length / sighted.length),
    sightedMedianSecs: median(clear(sighted).map(c => c.secs)),
    sightedMeanHeartsLost: round(mean(sighted.map(c => c.hits)), 2),
    clumsyClearShare: round(clear(clumsy).length / clumsy.length),
    clumsyMeanFalls: round(mean(clumsy.map(c => c.falls)), 2),
    clumsyMeanHeartsLost: round(mean(clumsy.map(c => c.hits)), 2),
    clumsyMedianSecs: median(clear(clumsy).map(c => c.secs)),
  };
}

// Per stage, across sizes: the numbers a level designer looks at first.
function perStage(rows) {
  const by = new Map();
  for (const r of rows) {
    const s = by.get(r.stage) || { stage: r.stage, sighted: [], clumsy: [], rhythm: [] };
    s.sighted.push(r.sighted); s.clumsy.push(...r.clumsy); s.rhythm.push(...r.rhythm);
    by.set(r.stage, s);
  }
  return [...by.values()].sort((a, b) => a.stage - b.stage).map(s => ({
    stage: s.stage,
    sightedClean: s.sighted.filter(c => c.clear && !c.falls && !c.hits).length + '/' + s.sighted.length,
    sightedMedianSecs: median(s.sighted.filter(c => c.clear).map(c => c.secs)),
    clumsyClearShare: round(s.clumsy.filter(c => c.clear).length / s.clumsy.length),
    clumsyMeanFalls: round(mean(s.clumsy.map(c => c.falls)), 2),
    clumsyMeanHeartsLost: round(mean(s.clumsy.map(c => c.hits)), 2),
    rhythmClearShare: round(s.rhythm.filter(c => c.clear).length / s.rhythm.length),
  }));
}

module.exports = { summarize, perStage };
