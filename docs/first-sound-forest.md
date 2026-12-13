# First Sound Forest: stage design
This is a Stage 1 prototype. It does not change the campaign sequence or the first-sound questions in Sound Sprout's arena.

## The challenge curve
1. **Learn:** Play goes straight to movement. A sound coin leads to a wide, low ledge with safe ground and no opponent. **Stage 1 help** retains the original tutorial.
2. **Choose:** Sun models an initial sound, then dog cues a choice between two signs. Take the higher `d` platform to wake a sprout, or keep going on the ground under `m`. No stop gate, no penalty, and the same normal coins remain available. Either path works with the sound off. Both lead to the same checkpoint.
3. **Practise:** From that checkpoint, time two narrower terrace jumps and a drop to a dino. Jump or slash, then clear a taller final step before reaching Sound Sprout. Losing a life doesn't make a child replay the whole lesson.

The parkour is the challenge; the phonics is part of choosing a way through. Relaxed Mode still defaults to no timer. Do not award mastery for discovering the sprout: a child might have jumped without listening. The guardian retains responsibility for first-sound practice.

## Benchmark and regression checks
- `npm test`, `npm run lint`, `npm run smoke`
- `npm run autopilot -- --gate --sizes 900x520,390x844,1280x720,740x360`
- `node tools/startup-check.js . --gate` for first touch
- `npm run perf:check` for the frame budget
- Capture portrait and landscape with `node tools/screenshot.js --stage 1 --state runner --forest-mark fork`; use `--forest-mark reveal` or `--forest-mark challenge` for the next beats.
