'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { BubbleDetector } = require('../app/src/main/assets/detector.js');
const { testRange } = require('./test-range.cjs');
function runAuto(root) {
  const rows = testRange(root,true), changes=[];
  for(const fps of [30,60]) for(const kind of ['variable','brightness','speed','single-frame']) {
    const d=new BubbleDetector({auto:true}), truth=[], hits=[], samples=[];
    let next=2*fps, i=0, height=0, width=0;
    for(let f=0; f<18*fps; f++) {
      if(f===next && f<17*fps) {
        truth.push(f);
        height=kind==='variable'?[55,4,12,22,6,38][i%6]:kind==='brightness'?(f<6*fps?50:f<12*fps?4:25):20;
        width=kind==='variable'?[1,2,3,2,1,2][i%6]:kind==='single-frame'?1:fps/15;
        next+=kind==='speed'?(f<7*fps?.5*fps:.2*fps):kind==='variable'?[5,14,6,9,17,8][i%6]*fps/30:.3*fps;
        i++;
      }
      const r=d.process([110+(width>0?height:0)],f/fps);
      width--;
      if(r.detected) hits.push(Math.round(r.peakTime*fps));
      // Match the open left edge in presentation seconds. A timestamp exactly
      // five seconds ago can round to either side of the cutoff.
      const recent=hits.filter(x=>x/fps > f/fps-5);
      assert.ok(hits.filter(x=>x>f-5*fps).length <= r.count);
      assert.ok(r.count <= hits.filter(x=>x>=f-5*fps).length);
      assert.equal(r.count,recent.length);
      if(recent.length>=2) {
        const expected=60*fps*(recent.length-1)/(recent.at(-1)-recent[0]);
        assert.ok(Math.abs(expected-r.rawBpm)<1e-6);
        if(expected>=50 && expected<=400) assert.ok(r.bpm || r.signalOnly);
      }
      if(f%fps===0 && f>=6*fps) samples.push(r.rawBpm);
    }
    assert.deepEqual(hits,truth);
    changes.push({kind,fps,peaks:hits.length,ratesFromSecondSix:samples});
  }
  fs.writeFileSync(path.join(root,'test-results/rolling-v6.json'),JSON.stringify(changes,null,2)+'\n');
  console.log(rows.length,'Auto cases and',changes.length,'rolling tests');
}
module.exports={runAuto};
if(require.main===module) runAuto(path.resolve(__dirname,'..'));
