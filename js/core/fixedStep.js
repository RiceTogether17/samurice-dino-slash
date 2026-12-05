'use strict';
// ============================================================
// FIXED-STEP SIMULATION CLOCK — js/core/fixedStep.js
//
// Every game mode's physics is tuned in per-frame units (gravity 0.65
// px/frame², run 6 px/frame…), so the simulation must advance in exact
// 1/60 s steps however often the screen refreshes. Stepping once per
// display frame makes a 120Hz screen play twice as fast and a phone
// dropping to 40fps play at two-thirds speed.
//
// advance(elapsed, step) turns real elapsed time into whole steps:
//  - a little slack (2ms) absorbs normal 60Hz timer jitter, so a frame
//    that arrives at 16.5ms still gets its step instead of none-then-two,
//    and a remainder within it is snapped to zero rather than carried;
//  - catch-up is capped (maxSteps per frame), and a backlog beyond it is
//    dropped, so a device that cannot keep up slows down gracefully
//    rather than spiralling into ever-longer frames.
// ============================================================
class FixedStep {
  constructor({ step = 1 / 60, maxSteps = 3, slack = 0.002 } = {}) {
    this.step = step;
    this.maxSteps = maxSteps;
    this.slack = slack;
    this.acc = 0;
  }

  /** Run `fn(step)` once per whole step due; returns how many ran. */
  advance(elapsedSec, fn) {
    if (!(elapsedSec > 0)) return 0;
    // A long gap (tab hidden, debugger) is not time the player played.
    let e = Math.min(elapsedSec, this.step * (this.maxSteps + 1));
    // Vsync snap: a frame within the slack of a whole number of steps
    // (16.4ms or 16.9ms on a 60Hz screen) is that number of steps. The
    // jitter is the timer's, not the player's, so snapping the *frame*
    // keeps every 60Hz frame to exactly one step, while frames that are
    // nowhere near a multiple (144Hz: 6.9ms) are added exactly, so no
    // display gains or loses time.
    const whole = Math.round(e / this.step);
    if (whole >= 1 && Math.abs(e - whole * this.step) < this.slack) e = whole * this.step;
    this.acc += e;
    let n = 0;
    while (this.acc >= this.step - 1e-9 && n < this.maxSteps) {
      fn(this.step);
      this.acc -= this.step;
      n++;
    }
    if (this.acc > this.step) this.acc = 0; // fell behind: drop it
    return n;
  }

  reset() { this.acc = 0; }
}

if (typeof window !== 'undefined') window.FixedStep = FixedStep;
