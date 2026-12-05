'use strict';
/**
 * Compare two autopilot runs and write a machine-readable diff.
 *
 *   node tools/autopilot-compare.js before.json after.json > comparison.json
 */
const fs = require('fs');
const { summarize, perStage } = require('./autopilotSummary');

const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) { console.error('usage: autopilot-compare before.json after.json'); process.exit(2); }
const before = JSON.parse(fs.readFileSync(beforeFile, 'utf8'));
const after = JSON.parse(fs.readFileSync(afterFile, 'utf8'));
const a = summarize(before), b = summarize(after);
const delta = {};
for (const k of Object.keys(a)) if (typeof a[k] === 'number') delta[k] = Math.round((b[k] - a[k]) * 1000) / 1000;
const sa = perStage(before), sb = perStage(after);
const stages = sb.map(s => ({ ...s, before: sa.find(x => x.stage === s.stage) || null }));
process.stdout.write(JSON.stringify({ before: a, after: b, delta, stages }, null, 1) + '\n');
