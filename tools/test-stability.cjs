'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {BubbleDetector, TapCounter, graphScale} = require('../app/src/main/assets/detector.js');
const folder = path.resolve(__dirname, '../test-results');
function analyse(version) {
  const frames = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'auto-frames-v'+version+'.json'), 'utf8'));
  const active = frames.filter(f=>f.time>=3.000011);
  const changes = active.slice(1).map((p,i)=>Math.abs(p.threshold-active[i].threshold));
  const peaks = active.filter(p=>p.peakTime!==null).map(p=>p.peakTime);
  return {version, largestStep:Math.max(...changes), totalMovement:changes.reduce((a,b)=>a+b,0),peaks};
}
const before=analyse(4), after=analyse(6);
assert.ok(after.largestStep<before.largestStep);
assert.deepEqual(after.peaks,before.peaks);
const checks=[];
for(const fps of [30,60]) {
  const d = new BubbleDetector({auto:true});
  let held, maxRatio=1, maxGraphRatio=1, scale=5;
  const history=[];
  for(let i=0;i<=18*fps;i++) {
    const time=i/fps;
    if(time===5) {held=d.threshold;d.locked=true;}
    if(time===10) d.locked=false;
    const signal=Math.sin(time*2*Math.PI*4);
    const level=110+signal*(time<6?40:5);
    const previous=d.threshold;
    const r=d.process([level],time);
    if(time>=1) {
      const ratio=Math.max(r.threshold/previous,previous/r.threshold);
      maxRatio=Math.max(maxRatio,ratio);
      assert.ok(ratio<=Math.pow(1.28,1/fps)+1e-10);
    }
    if(d.locked) assert.equal(r.threshold,held);
    history.push(r);
    while(history[0].time<=time-5) history.shift();
    const next=d.locked?scale:graphScale(scale,history,1/fps,r.warmup);
    if(time>1) maxGraphRatio=Math.max(maxGraphRatio,next/scale,scale/next);
    scale=next;
  }
  assert.ok(maxGraphRatio<=Math.pow(1.6,1/fps)+1e-10);
  assert.ok(d.threshold < held);
  checks.push({fps,maxRatio,maxGraphRatio,held,afterUnlock:d.threshold});
}
const isolated = [{score:10,threshold:3},{score:10,threshold:3},{score:190,threshold:3}];
assert.equal(graphScale(12.2,isolated,1/30,false),12.2);
const comparisons=[];
for(const missed of [false,true]) {
  const taps=new TapCounter(), d=new BubbleDetector({auto:true});
  let r;
  for(let i=0;i<=600;i++) {
    const t=i/60;
    const start=i>=120 && i%15===0;
    if(start && (!missed || i!==450)) taps.tap(t);
    r=d.process([100+(i>=120 && i%15<3?25:0)],t);
  }
  // A peak at 10 s still needs a falling edge. Compare after the fall.
  for(let i=601;i<=604;i++) r=d.process([i<603?125:100],i/60);
  const ref=taps.reading(r.time);
  assert.equal(r.count,20);
  assert.equal(r.bpm,240);
  assert.equal(ref.count,missed?19:20);
  assert.ok(Math.abs(ref.rate-(missed?60*18/4.75:240))<1e-6);
  comparisons.push({missed,peakRate:r.bpm,tapRate:ref.rate,taps:ref.count});
  assert.equal(taps.reading(16).rate,null);
}
const report={before,after,checks,comparisons};
fs.writeFileSync(path.join(folder,'stability-v6.json'),JSON.stringify(report,null,2)+'\n');
console.log(checks,comparisons);
