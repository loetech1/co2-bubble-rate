'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BubbleDetector } = require('../app/src/main/assets/detector.js');
function simulate({ rate = 200, fps = 30, phase = 0.017, width = 0.09, omit = () => false,
  noise = 0, duration = 30, irregular = false, stopped = false, drop = () => false,
  auto = false, amplitude = 90, trace = null } = {}) {
  const d = new BubbleDetector({auto});
  const period = 60 / rate, events = [], truth = [];
  for (let i = 0, t = 2 + phase; t < duration; i++, t = 2 + phase + (i * period)) {
    if (!omit(i) && (!stopped || t < 10)) truth.push(t);
  }
  const pulses = irregular ? [2.1, 2.7, 4.4, 5.1, 8.5, 10, 12.4, 15, 20.1, 20.3, 22.1, 22.8, 26, 28, 29.2] : truth;
  let mintFrames = 0, amberFrames = 0;
  let result, cursor = 0, random = 239;
  for (let f = 0; f <= duration * fps; f++) {
    if (drop(f)) continue;
    const t = f / fps;
    while (cursor + 1 < pulses.length && pulses[cursor + 1] <= t) cursor++;
    const on = pulses.length && t >= pulses[cursor] && t < pulses[cursor] + width;
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const jitter = noise * (random / 4294967296 * 2 - 1);
    result = d.process(new Uint8Array(64).fill(Math.round(90 + (on ? amplitude : 0) + jitter)), t);
    if (trace) trace(result);
    if (result.detected) events.push(result.peakTime);
    if (result.bpm !== null) mintFrames++;
    if (result.signalOnly !== null) amberFrames++;
    for (const value of [result.bpm, result.signalOnly]) {
      if (value !== null) assert.ok(value >= 50 && value <= 400);
    }
  }
  return {rate,fps,phase,width,amplitude,noise,generated:pulses.length,
    completed:pulses.filter(t=>t+width<=duration+1e-9).length, detected:events.length,
    state:result.state, rawBpm:result.rawBpm, displayedBpm:result.bpm, signalOnly:result.signalOnly,
    mintFrames,amberFrames,threshold:result.threshold,rejected:result.rejected};
}
function testRange(root,auto=false) {
  const rows=[];
  const test=(name,opts,check)=>{
    const r=simulate({auto,duration:16,...opts});
    check(r);
    rows.push({name,...r});
  };
  for (const rate of [50,51,60,100,200,275,350,390,400]) for(const fps of [30,60])
    for(const phase of [.003,.017,.029]) test('90 ms pulses',{rate,fps,phase},r=>{
      assert.equal(r.detected,r.completed);
      assert.ok(Math.abs(r.rawBpm/rate-1)<.015);
      if(rate===50||rate===400) assert.equal(r.state,'boundary-uncertain');
      else assert.ok(r.displayedBpm || r.signalOnly);
    });
  for(const rate of [30,45,49,401,450,600]) test('Outside',{rate,width:.06,fps:60},r=>{
    assert.equal(r.state,rate<50?'below-range':rate===401?'boundary-uncertain':'above-range');
    assert.equal(r.displayedBpm,null);
  });
  for(const fps of [10,15,20,24]) for(const rate of [50,200,400])
    test('Low fps',{rate,fps},r=>assert.equal(r.mintFrames,0));
  test('Missing every fifth',{rate:300,omit:i=>i%5===2},r=>assert.ok(Math.abs(r.rawBpm-240)<10));
  test('Alternating missing',{rate:300,omit:i=>i%2===1},r=>assert.equal(r.rawBpm,150));
  test('Lost frames',{drop:f=>f%30===15||f%30===16},r=>assert.equal(r.state,'uncertain-fps'));
  test('Stopped',{stopped:true},r=>assert.equal(r.state,'no-signal'));
  test('Irregular spikes',{irregular:true,duration:30},r=>assert.ok(r.detected>0));
  test('Static',{amplitude:0},r=>assert.equal(r.detected,0));
  for(const noise of [1,4,10]) test('Noise only',{noise,amplitude:0,duration:40},r=>{
    if(noise<=4) assert.equal(r.mintFrames,0);
  });
  for(const phase of [.003,.017,.029]) test('8 ms flashes',{rate:400,width:.008,phase},r=>assert.equal(r.mintFrames,0));
  fs.writeFileSync(path.join(root,'test-results',auto?'auto-tests-v6.json':'range-tests-v6.json'),JSON.stringify(rows,null,2)+'\n');
  return rows;
}
module.exports={simulate,testRange};
if(require.main===module) console.log(testRange(path.resolve(__dirname,'..')).length,'manual cases');
