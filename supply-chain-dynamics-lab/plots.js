const Plots=(()=>{
 const S='#215bdf', M='#de681c', ink='#1b3756', misc='#7048a9';
 const f=x=>Number(x.toFixed(2)).toString().replace('.',',');
 function size(canvas){
   const w=canvas.clientWidth,h=canvas.clientHeight;
   const d=Math.max(2,window.devicePixelRatio||1);
   canvas.width=w*d;canvas.height=h*d;
   const c=canvas.getContext('2d'); c.scale(d,d);c.fillStyle='white';c.fillRect(0,0,w,h);
   return {w,h,c};
 }
 function line(c,x,y,u,v,color,width=1){
   c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=width;c.stroke();
 }
 function dot(c,x,y,color,rad=5,ring=false){
   c.beginPath();c.arc(x,y,rad,0,Math.PI*2);c.fillStyle=ring?'white':color;c.fill();
   c.strokeStyle=ring?color:'white';c.lineWidth=1.7;c.stroke();
 }
 function label(c,str,x,y,align='center',color='#415570'){
   c.font='13px Segoe UI, sans-serif';c.textAlign=align;c.fillStyle=color;c.fillText(str,x,y);
 }
 function extent(list){
   let a=0;for(const series of list)for(const z of series)a=Math.max(a,Math.abs(z));
   return Math.max(2,Math.ceil(a*1.12/2)*2);
 }
 function series(r,mode){
   if(mode===0)return [r.A,r.C];
   if(mode===1)return [r.B,r.D];
   return [r.A.map((m,i)=>m-r.C[i])];
 }
 function make(canvas,type,r,reference,options){
   const {w,h,c}=size(canvas),mini=type==='mini',time=type==='time',phase=type==='phase';
   const refs=[r,...(reference?[reference]:[])];
   const data=refs.map(q=>series(q,options.mode));
   const extra=phase?options.extra:[];
   const outer=extent(refs.flatMap(q=>[q.A,q.C]));
   const xMax=time?r.p.T:phase?Math.max(10,extent([...refs,...extra].map(q=>q.A))):Math.max(10,outer);
   const yMax=time?extent(data.flat()):phase?Math.max(6,extent([...refs,...extra].map(q=>q.B))):xMax;
   const left=mini?4:38,top=mini?4:26;
   let L=left,R=w-(mini?4:16),T=top,B=h-(mini?4:27);
   if(!time&&!phase){
     const a=Math.min(R-L,B-T),u=(L+R)/2,v=(T+B)/2;
     L=u-a/2;R=u+a/2;T=v-a/2;B=v+a/2;
   }
   const X=x=>L+(R-L)*(time?x/xMax:(1+x/xMax)/2),Y=y=>T+(B-T)*(1-y/yMax)/2;
   const inv=(x,y)=>[(x-L)/(R-L)*xMax*(time?1:2)-(time?0:xMax),(1-2*(y-T)/(B-T))*yMax];
   const ticks=time?(w<460?4:8):4;
   for(let j=0;j<=ticks;j++){
     const a=(time?j/ticks:2*j/ticks-1)*xMax;
     line(c,X(a),T,X(a),B,a===0?'#a2b3ca':'#e6edf6');
     if(!mini)label(c,f(a),X(a),B+18,j===ticks?'right':j===0?'left':'center');
   }
   for(let j=-2;j<=2;j++){
     const b=yMax*j/2;line(c,L,Y(b),R,Y(b),j===0?'#a2b3ca':'#e6edf6');
     if(!mini)label(c,f(b),L-6,Y(b)+4,'right');
   }
   if(!mini){
     label(c,time?['Комплекты','Комплекты / мин','Разрыв, комплекты'][options.mode]:phase?'Скорость M':'Запас M',L,16,'left',time?ink:M);
     label(c,time?'Минуты':phase?'Запас M':'Запас S',R,16,'right',time?ink:phase?M:S);
   }
   c.save();c.beginPath();c.rect(L,T,R-L,B-T);c.clip();
   if(phase){
     const p=r.p;
     if(options.field)for(let x=L+9;x<R;x+=19)for(let y=T+9;y<B;y+=19){
       const [a,b]=inv(x,y),dx=b*(R-L)/xMax,dy=-Supply.acceleration(a,b,p.wm,p)*(B-T)/yMax;
       const d=Math.hypot(dx,dy);if(d<1e-8)continue;
       const e=dx/d,g=dy/d;
       line(c,x-e*5,y-g*5,x+e*5,y+g*5,'#aabbd2');
       for(const t of [-1,1])line(c,x+e*5,y+g*5,x+e*1.3-t*g*2,y+g*1.3+t*e*2,'#aabbd2');
     }
     if(options.nulls){
       c.setLineDash([4,3]);line(c,L,Y(0),R,Y(0),'#008276',1.5);
       if(!p.mu)line(c,X(0),T,X(0),B,misc,1.6);
       else{
         c.beginPath();let prev=0;
         for(let i=0;i<=1200;i++){
           const x=(i/600-1)*xMax,den=p.mu*(1-p.alpha*x*x),y=x*p.wm*p.wm/den;
           if(!den || Math.abs(y)>yMax*1.25){prev=0;continue}
           if(den*prev>0)c.lineTo(X(x),Y(y));else c.moveTo(X(x),Y(y));prev=den;
         }
         c.lineWidth=1.6;c.strokeStyle=misc;c.stroke();
       }
       c.setLineDash([]);
     }
   }else if(!time){
     c.setLineDash([5,4]);line(c,L,B,R,T,'#309989',1.6);c.setLineDash([]);
   }
   function trace(q,arr,color,dashed,ys=null,thin=false){
     c.setLineDash(dashed?[6,4]:[]);c.beginPath();
     for(let i=0;i<=q.N;i++){
       if(i*q.dt>r.p.T+1e-8)break;
       const px=X(ys?arr[i]:i*q.dt),py=Y(ys?ys[i]:arr[i]);
       if(!i)c.moveTo(px,py);else c.lineTo(px,py);
     }
     c.strokeStyle=color;c.lineWidth=thin?1.2:mini?1.1:1.85;c.stroke();c.setLineDash([]);
   }
   for(const q of extra){
     trace(q,q.A,'#ba679f',false,q.B,true);dot(c,X(q.A[0]),Y(q.B[0]),'#ba679f',3,true);
   }
   refs.forEach((q,i)=>{
     c.globalAlpha=i?.76:1;
     if(time)data[i].forEach((values,j)=>trace(q,values,options.mode===2?(i?'#9990ae':misc):j?(i?'#668acf':S):(i?'#bf8656':M),!!i));
     else trace(q,phase?q.A:q.C,i?'#766395':phase?M:mini?S:ink,!!i,phase?q.B:q.A);
   });
   c.globalAlpha=1;c.restore();
   if(phase){
     line(c,X(0)-4,Y(0)-4,X(0)+4,Y(0)+4,ink,2);line(c,X(0)-4,Y(0)+4,X(0)+4,Y(0)-4,ink,2);
   }
   if(!time&&!mini)dot(c,X(phase?r.A[0]:r.C[0]),Y(phase?r.B[0]:r.A[0]),phase?M:ink,8,true);
   if(mini)return;
   const bg=document.createElement('canvas');bg.width=canvas.width;bg.height=canvas.height;bg.getContext('2d').drawImage(canvas,0,0);
   return {
     pick(e){
       const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
       if(x<L||x>R||y<T||y>B)return null;
       return inv(x,y);
     },
     cursor(i){
       c.drawImage(bg,0,0,w,h);
       if(time){
         line(c,X(i*r.dt),T,X(i*r.dt),B,'#586d8b',1.25);
         data[0].forEach((arr,j)=>dot(c,X(i*r.dt),Y(arr[i]),options.mode===2?misc:j?S:M,j?4:6));
       }else dot(c,X(phase?r.A[i]:r.C[i]),Y(phase?r.B[i]:r.A[i]),phase?M:ink,5);
     }
   };
 }
 return {make};
})();
