// Optional regression tests: node test.cjs
const assert=require('node:assert/strict');
const {defaults,solve}=require('./model.js');
const compute=patch=>solve({...defaults,...patch});
const center=compute({mu:0,K:0,M:2,wm:.42,ws:.42});
for(let i=0;i<=center.N;i++){
  assert.ok(Math.abs(center.A[i]-2*Math.cos(.42*i*center.dt))<1e-6);
}
assert.ok(Math.abs(center.cycles[0].period-2*Math.PI/.42)<1e-4);
assert.deepEqual(compute({M:0,S:0}).cycles,[null,null]);
assert.deepEqual(compute({T:15}).cycles,[null,null]);
const inside=compute({M:1,T:180}),outside=compute({M:13,T:180});
assert.ok(Math.abs(inside.cycles[0].amp-outside.cycles[0].amp)<.002);
const base=compute({}),unlinked=compute({K:0});
assert.ok(unlinked.msp>base.msp);
for(let i=0;i<=base.N;i++)assert.ok(Math.abs(base.A[i]-unlinked.A[i])<.0001);
assert.equal(compute({wm:.42,ws:.42}).msp,0);
const values=[1,.66,.33,0].map(K=>compute({K,T:480}).msp.toFixed(2));
assert.deepEqual(values,['0.35','0.56','1.53','6.10']);
assert.throws(()=>compute({alpha:-1}));
let count=0;
for(const wm of [.3,.6])for(const ws of [.3,.6])for(const mu of [0,.04,.2,1,2])
 for(const K of [0,.1,1.2])for(const alpha of [.03,.15]){
   const r=compute({wm,ws,mu,K,alpha,M:-14,V:-8,S:14,U:8,T:960});
   assert.ok(Number.isFinite(r.msp)&&r.diff<.002&&r.delta<1e-4);
   count++;
 }
console.log('OK',values,count,'boundary tests');
