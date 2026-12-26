'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { BubbleDetector } = require('../app/src/main/assets/detector.js');

// Synthetic primary flashes start at 1.5 seconds. In some trials, add a
// smaller reflection 100 ms later. None of the input rates go to the detector.
function run({rate=280, fps=30, filterRepeats=true, every=0, height=15, alternate=false}={}) {
  const d=new BubbleDetector({auto:true,filterRepeats});
  const period=60/rate, peaks=[], skips=[];
  let r;
  for (let f=0; f<=17*fps; f++) {
    const time=f/fps-1.5, i=Math.floor(time/period+1e-8);
    const phase=time-i*period;
    const main = time>=0 && phase<0.05-1e-8;
    const reflection = time>=0 && every && i%every===1 && phase>=0.10-1e-8 && phase<0.14-1e-8;
    const light = main ? (alternate && i%2 ? 15 : 50) : reflection ? height : 0;
    r=d.process([90+light],f/fps);
    if(r.detected) peaks.push(r.peakTime);
    if(r.skippedTime!==null) skips.push(r.skippedTime);
  }
  return {rate,fps,every,height,alternate,filterRepeats,hits:peaks.length,skipped:skips.length,
    finalRate:r.rawBpm,state:r.state,peaks};
}
const rows=[];
for (const fps of [30,60]) {
  const clean=run({fps});
  assert.equal(clean.hits,73);
  rows.push(clean);
  for (const every of [6,7,10]) {
    const off=run({fps,every,filterRepeats:false});
    const on=run({fps,every});
    assert.ok(off.hits>clean.hits);
    assert.deepEqual(on.peaks,clean.peaks);
    assert.equal(on.skipped,off.hits-on.hits);
    rows.push(off,on);
  }
  const strong=run({fps,every:7,height:40});
  assert.ok(strong.hits>clean.hits,'Known limitation: second flash nearly as bright as main');
  rows.push(strong);
  for (const rate of [300,320,330,350,390,400,450,500,600]) {
    const filtered=run({fps,rate,alternate:true});
    const unfiltered=run({fps,rate,alternate:true,filterRepeats:false});
    if (rate<=400) {
      assert.deepEqual(filtered.peaks,unfiltered.peaks);
      assert.ok(Math.abs(filtered.finalRate-rate)<2);
    } else assert.equal(filtered.state,'above-range');
    rows.push(filtered);
  }
}
fs.writeFileSync(path.resolve(__dirname,'../test-results/repeats-v6.json'),JSON.stringify(rows,null,2)+'\n');
console.log(rows.length,'synthetic repeat cases passed');
