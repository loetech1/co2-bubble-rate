'use strict';
const assert = require('node:assert/strict');
const { BubbleDetector, thresholdForSensitivity } = require('../app/src/main/assets/detector.js');

function runTests() {
  const results = [];
  function test(name, fn) { fn(); results.push({ name, passed: true }); }
  function run(detector, seconds, signal, fps = 30) {
    let result;
    for (let f = 0; f <= seconds * fps; f++) {
      const t = f / fps;
      result = detector.process(Uint8Array.from({ length: 64 }, (_, p) => signal(t, p)), t);
    }
    return result;
  }
  test('Static scene gives zero, startup does not report a rate', () => {
    const d = new BubbleDetector();
    assert.equal(d.process(new Uint8Array(64).fill(100), 0).bps, null);
    const r = run(d, 12, () => 100);
    assert.equal(r.total, 0); assert.equal(r.bps, null); assert.equal(r.state, 'no-signal'); assert.equal(r.seconds, 5);
  });
  test('Known isolated bright pulses: 8 events after warmup', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
    const r = run(d, 10, t => (t >= 2 && t < 10 && t % 1 < 0.1) ? 200 : 100);
    assert.equal(r.total, 8); assert.equal(r.count, 4);
    assert.equal(r.bpm, 60);
    assert.equal(r.bpm, r.bps * 60);
  });
  test('One broad flash is not counted every frame', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
    assert.equal(run(d, 5, t => t >= 2 && t < 3 ? 200 : 100).total, 1);
  });
  test('Bright-only mode ignores the initial dark edge', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
    assert.equal(run(d, 2.5, t => t < 2 ? 160 : 60).total, 0);
  });
  test('Change mode sees a dark edge', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'change' });
    assert.equal(run(d, 2.5, t => t < 2 ? 160 : 60).total, 1);
  });
  test('Minimum interval rejects close pulses', () => {
    const d = new BubbleDetector({ threshold: 12, minGap: 1.5, mode: 'bright' });
    const r = run(d, 7, t => t >= 2 && t < 6 && t % 1 < 0.1 ? 200 : 100);
    assert.equal(r.total, 2);
  });
  test('Events age out to zero after flow stops', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
    const r = run(d, 15, t => t >= 2 && t < 2.1 ? 200 : 100);
    assert.equal(r.total, 1); assert.equal(r.count, 0); assert.equal(r.bps, null); assert.equal(r.state, 'no-signal');
  });
  test('Duplicate frames cannot add events', () => {
    const d = new BubbleDetector(); run(d, 2, () => 100);
    const r = d.process(new Uint8Array(64).fill(255), 2);
    assert.equal(r.total, 0);
  });
  test('Seek and frame gaps clear stale measurements', () => {
    const d = new BubbleDetector({ mode: 'bright' });
    run(d, 4, t => t >= 2 && t < 2.1 ? 200 : 100);
    const r = d.process(new Uint8Array(64).fill(100), 8);
    assert.equal(r.discontinuity, true); assert.equal(r.total, 0); assert.equal(r.bps, null);
    assert.equal(d.process(new Uint8Array(64).fill(100), 0).discontinuity, true);
  });
  test('Slow exposure drift and small deterministic noise stay below threshold', () => {
    const d = new BubbleDetector({ threshold: 12 });
    assert.equal(run(d, 12, (t, p) => 80 + t * 0.5 + ((p + Math.floor(t * 30)) % 5)).total, 0);
  });
  test('Same isolated pulses at 15/30/60 fps', () => {
    for (const fps of [15, 30, 60]) {
      const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
      const r = run(d, 10, t => t >= 2 && t < 10 && t % 1 < 0.15 ? 200 : 100, fps);
      assert.equal(r.total, 8, 'fps=' + fps);
    }
  });
  test('Sensitivity maps monotonically to a bounded threshold', () => {
    assert.equal(thresholdForSensitivity(1), 30);
    assert.equal(thresholdForSensitivity(100), 2);
    assert.ok(thresholdForSensitivity(70) < thresholdForSensitivity(50));
  });
  test('Balanced moving texture does not become a bright flash', () => {
    const d = new BubbleDetector({ threshold: 12, mode: 'bright' });
    const r = run(d, 8, (t, p) => 120 + (((p + Math.floor(t * 30)) % 2) ? 40 : -40));
    assert.equal(r.total, 0);
  });
  test('Persistent unresolved change has no repeating peaks', () => {
    const d = new BubbleDetector({ threshold: 2, mode: 'change' });
    const r = run(d, 8, (t, p) => 120 + (((p + Math.floor(t * 30)) % 2) ? 40 : -40));
    assert.equal(r.bps, null); assert.equal(r.signalOnly, null);
  });
  test('Plateau is counted once at the first maximum, confirmed on the fall', () => {
    const d = new BubbleDetector({threshold: 10});
    run(d, 2, () => 90);
    const rows = [105,130,130,130,95,90].map((v,i) => d.process(new Uint8Array(64).fill(v),2+(i+1)/30));
    assert.deepEqual(rows.filter(r => r.detected).map(r => r.peakTime),[2+2/30]);
    assert.ok(rows[4].detected);
  });
  test('Two peaks count even if the intervening valley stays above the trigger', () => {
    const d = new BubbleDetector({threshold:10});
    run(d, 2, () => 90);
    const rows = [130,117,115,122,134,110,90].map((v,i) => d.process(new Uint8Array(64).fill(v),2+(i+1)/30));
    assert.deepEqual(rows.filter(r=>r.detected).map(r=>r.peakTime),[2+1/30,2+5/30]);
    assert.equal(rows.at(-1).total,2);
  });
  return results;
}
module.exports = { runTests };
if (require.main === module) {
  const results = runTests();
  require('node:fs').writeFileSync(require('node:path').resolve(__dirname,'../test-results/unit-tests-v6.json'),
    JSON.stringify(results, null, 2) + '\n');
  console.log(results.length, 'detector tests passed');
}
