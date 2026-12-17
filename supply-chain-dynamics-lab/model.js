/* Equations (7a,b), Klug (2022). Time in minutes. No DOM dependencies. */
const Supply = (() => {
  const defaults = {wm:.46, ws:.39, mu:.2, alpha:.07, K:1, M:7.5, V:0, S:7.5, U:0, T:120};
  const limits = {wm:[.30,.6],ws:[.30,.6],K:[0,1.2],mu:[0,2],alpha:[.03,.15],
    M:[-14,14],V:[-8,8],S:[-14,14],U:[-8,8],T:[15,960]};
  function acceleration(s,v,w,p) {
    return p.mu*(1-p.alpha*s*s)*v-w*w*s;
  }
  // Store states on a common grid. Only internal steps shrink in the stiff outer regions.
  function run(p,h=.04) {
    for (const [k,[a,b]] of Object.entries(limits))
      if(!Number.isFinite(p[k]) || p[k]<a || p[k]>b) throw Error('Проверьте параметр '+k);
    let {M:x,V:v,S:y,U:u,T}=p, N=Math.ceil(T/.05), dt=T/N;
    const A=new Float64Array(N+1), B=new Float64Array(N+1), C=new Float64Array(N+1), D=new Float64Array(N+1);
    const a=(x,v)=>acceleration(x,v,p.wm,p);
    const b=(x,y,u)=>acceleration(y,u,p.ws,p)+p.K*(x-y);
    let steps=0, integral=0, averageM=0,averageS=0;
    for(let i=0;i<=N;i++){
      A[i]=x; B[i]=v; C[i]=y; D[i]=u;
      const w=(i===0||i===N)?.5:1;
      integral+=w*Math.abs(x-y); averageM+=w*x; averageS+=w*y;
      if(i===N)break;
      let remaining=dt;
      while(remaining>1e-12){
        const d=Math.min(remaining,h, .6/(1+p.mu*p.alpha*Math.max(x*x,y*y))*(h/.05));
        const a1=a(x,v), b1=b(x,y,u);
        const x2=x+d*v/2, y2=y+d*u/2, v2=v+d*a1/2, u2=u+d*b1/2;
        const a2=a(x2,v2), b2=b(x2,y2,u2);
        const x3=x+d*v2/2, y3=y+d*u2/2, v3=v+d*a2/2, u3=u+d*b2/2;
        const a3=a(x3,v3), b3=b(x3,y3,u3);
        const x4=x+d*v3, y4=y+d*u3, v4=v+d*a3, u4=u+d*b3;
        const a4=a(x4,v4), b4=b(x4,y4,u4);
        x+=d*(v+2*v2+2*v3+v4)/6; y+=d*(u+2*u2+2*u3+u4)/6;
        v+=d*(a1+2*a2+2*a3+a4)/6; u+=d*(b1+2*b2+2*b3+b4)/6;
        remaining-=d;
        if(++steps>800000 || !(Math.max(Math.abs(x),Math.abs(y),Math.abs(v),Math.abs(u))<500))
          throw Error('Выход за пределы надёжного расчёта. Сократите интервал или уменьшите связь.');
      }
    }
    return {p:{...p}, A,B,C,D,dt,N,msp:integral/N,mean:[averageM/N,averageS/N]};
  }
  // Compare both continuous states and velocities at all output times.
  function solve(p) {
    let prev=run(p,.05);
    for(const h of [.025,.0125,.00625]){
      const next=run(p,h);
      let diff=0;
      for(const k of ['A','B','C','D'])
        for(let i=0;i<=next.N;i++)diff=Math.max(diff,Math.abs(prev[k][i]-next[k][i]));
      const delta=Math.abs(next.msp-prev.msp);
      if(diff<.002 && delta<.0001)
        return {...next,h,diff,delta,cycles:[cycles(next.A,next.B,next.dt),cycles(next.C,next.D,next.dt)]};
      prev=next;
    }
    throw Error('Решения при уменьшении шага расходятся. Сократите горизонт расчёта.');
  }
  function cycles(s,v,dt) {
    const peaks=[], troughs=[];
    for(let i=1;i<s.length;i++){
      if(!(v[i-1]>0 && v[i]<=0 || v[i-1]<0 && v[i]>=0))continue;
      const f=v[i-1]/(v[i-1]-v[i]);
      const t=(i-1+f)*dt, z=s[i-1]+.5*v[i-1]*f*dt;
      (v[i-1]>0?peaks:troughs).push({t,z});
    }
    const last=peaks.slice(-7);
    if(last.length<7 || last[6].t<(s.length-1)*dt*.8)return null;
    const periods=[],amps=[];
    for(let j=1;j<7;j++){
      const low=troughs.filter(o=>o.t>last[j-1].t && o.t<last[j].t);
      if(low.length!==1)return null;
      amps.push((last[j].z-low[0].z)/2);
      periods.push(last[j].t-last[j-1].t);
    }
    const mean=a=>a.reduce((m,n)=>m+n,0)/a.length;
    const amp=mean(amps), period=mean(periods);
    const spread=a=>Math.max(...a)-Math.min(...a);
    if(amp<.01 || spread(amps)>.002*amp || spread(periods)>.002*period ||
       spread(last.map(o=>o.z))>.002*amp || (s.length-1)*dt-last[6].t>period*1.01)return null;
    // Check that velocity and level traces also repeat, not just their extrema.
    for(const z of [s,v]){
      let size=0,err=0;
      for(let i=Math.ceil(last[1].t/dt);i<z.length;i++){
        const r=i-period/dt, j=Math.floor(r);
        if(j<0) return null;
        size=Math.max(size,Math.abs(z[i]));
        err=Math.max(err,Math.abs(z[i]-z[j]-(r-j)*(z[j+1]-z[j])));
      }
      if(err>.01*size)return null;
    }
    return {amp,period};
  }
  return {solve,defaults,limits,acceleration};
})();
if(typeof module!=='undefined') module.exports=Supply;
