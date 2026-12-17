'use strict';
const $=id=>document.getElementById(id);
const all=q=>[...document.querySelectorAll(q)];
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',').replace(/^−?-(0,00)$/,'$1');
const round=(v,d=3)=>+v.toFixed(d);
const asText=x=>String(x).replace('.',',');
const presets=[
 ['В такт',{},'Синхронизация','След сжимается к диагонали. Сильная связь удерживает поставщика близко к темпу завода даже при разных собственных частотах. Небольшой разрыв всё же остаётся.'],
 ['Без связи',{K:0},'Расстройка частот','Волны то совпадают, то расходятся. Каждый склад следует собственному циклу. При независимых графиках одинаковой партии недостаточно для согласованной работы.'],
 ['Центр',{mu:0,K:0,M:2,wm:.42,ws:.42},'Нейтральная устойчивость','На фазовой плоскости каждая стартовая точка выбирает свою орбиту. Частоты одинаковы, амплитуды различны. После толчка нет механизма восстановления размаха запасов.'],
 ['Рост изнутри',{M:1,S:1,T:180,K:.85},'Автоколебания','Завод начинает рядом с нулём. Малые колебания получают энергию и выходят на устойчивый цикл. Запас возвращается к привычному размаху после слабого старта.'],
 ['Возврат снаружи',{M:13,S:13,T:180,K:.85},'Притяжение к циклу','Завод начинает с большого отклонения. Нелинейное торможение сжимает орбиту. Зафиксируйте этот опыт и сравните с ростом изнутри. Размах восстановится, фазы могут отличаться.'],
 ['Быстрые скачки',{mu:2,K:.85,T:180},'Релаксационные колебания','Медленное изменение сменяется быстрым скачком. Линейный период уже плохо описывает интервал партий. Это учебное усиление нелинейности за пределами диапазона μ в статье.']
];
const specs=[
 ['K','Связь K','Чувствительность поставщика к расхождению.',.01],
 ['mu','Отклик μ','Сила усиления и торможения. В статье от 0 до 1.',.01],
 ['alpha','Масштаб α','Чем больше α, тем раньше включается торможение.',.001],
 ['wm','Завод ωᴍ','Плановая частота завода, рад/мин.',.001],
 ['ws','Поставщик ωₛ','Собственный темп поставщика, рад/мин.',.001],
 ['T','Горизонт T','Длительность наблюдения, мин.',1],
 ['M','Запас завода','Комплекты',.1],['V','Скорость завода','Комплекты/мин',.1],
 ['S','Запас поставщика','Комплекты',.1],['U','Скорость поставщика','Комплекты/мин',.1]
];
let p={...Supply.defaults}, result, pin=null, mode=0, chosen=0, graphs={}, time=0, active=false, prevStamp=0, frame, pending, extra=[];
function math(){
 all('.formula').forEach(el=>katex.render(el.textContent,el,{displayMode:true,output:'htmlAndMathml'}));
 const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT), nodes=[];
 while(walk.nextNode())if(walk.currentNode.nodeValue.includes('\\('))nodes.push(walk.currentNode);
 for(const n of nodes){
   const parts=n.nodeValue.split(/\\\((.*?)\\\)/g);
   n.replaceWith(...parts.map((s,i)=>{
     if(i%2===0)return document.createTextNode(s);
     const span=document.createElement('span');katex.render(s,span);return span;
   }));
 }
}
function intro(){
 const demo=Supply.solve({...Supply.defaults,K:0,T:60});
 for(const [values,color] of [[demo.C,'#235ee7'],[demo.A,'#ee7526']]){
   const path=document.createElementNS('http://www.w3.org/2000/svg','path');
   const d=Array.from(values,(v,i)=>(i?'L':'M')+(58+610*i/demo.N).toFixed(2)+' '+(295-4.2*v).toFixed(2));
   path.setAttribute('d',d.join(' '));path.setAttribute('stroke',color);path.setAttribute('fill','none');path.setAttribute('stroke-width','3.4');
   $('waves').append(path);
 }
 $('seats').innerHTML='<i></i>'.repeat(15);
 all('#takt button').forEach((b,i)=>b.onclick=()=>{
   highlight('#takt button',i);
   $('seats').style.width=[79,86,93][i]+'%';
   $('minutes').textContent=['13 мин 45 с','15 мин','16 мин 15 с'][i];
   $('taktText').textContent=['К следующему рейсу не хватит 75 секунд работы. Если резерв исчерпан, линия остановится.','Партии хватает ровно до следующего рейса. Любое опоздание придётся покрыть из резерва.','Грузовик прибудет на 75 секунд раньше расхода партии. Если так продолжится, запас начнёт расти.'][i];
 });
 all('#takt button')[1].click();
 $('burger').onclick=()=>{$('burger').setAttribute('aria-expanded',document.querySelector('nav').classList.toggle('show'))};
 all('header a').forEach(a=>a.onclick=()=>{document.querySelector('nav').classList.remove('show');$('burger').setAttribute('aria-expanded','false')});
 const nav=all('nav a');
 addEventListener('scroll',()=>{
   const current=all('main section').filter(el=>el.getBoundingClientRect().top<135).pop();
   nav.forEach(a=>a.classList.toggle('active',a.hash==='#'+current?.id));
 },{passive:true});
}
function highlight(q,i){
 all(q).forEach((el,j)=>{el.classList.toggle('on',i===j);el.setAttribute('aria-pressed',i===j)});
}
function describe(o){
 return 'K = '+asText(o.K)+' · μ = '+asText(o.mu)+' · α = '+asText(o.alpha)+' · ωM / ωS = '+asText(o.wm)+' / '+asText(o.ws)+
   ' · (M, Ṁ) = ('+asText(o.M)+'; '+asText(o.V)+') · (S, Ṡ) = ('+asText(o.S)+'; '+asText(o.U)+') · '+asText(o.T)+' мин';
}
function controls(){
 specs.forEach(([key,name,desc,step],i)=>{
   const [a,b]=Supply.limits[key];
   const node=document.createElement('div');node.className='control';
   node.innerHTML='<div class="row"><label for="n'+key+'">'+name+'</label><input type="number" id="n'+key+'" min="'+a+'" max="'+b+'" step="any" title="'+a+' … '+b+'"></div>'+
    '<input id="r'+key+'" type="range" min="'+a+'" max="'+b+'" step="'+step+'" aria-label="'+name+'"><small>'+desc+'</small>';
   $(i<6?'params':'starts').append(node);
   const input=$('n'+key),slider=$('r'+key);
   slider.oninput=()=>{input.value=slider.value;edit(key,+slider.value)};
   input.oninput=()=>{
     if(input.value!=='' && input.validity.valid){
       slider.value=input.value;edit(key,+input.value);
     }
   };
   input.onblur=()=>{
     if(!input.value || !input.validity.valid){ input.value=p[key]; $('guide').textContent='Значение за пределами диапазона '+asText(a)+' … '+asText(b)+'. Сохранено прежнее допустимое значение.'; }
   };
   input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
 });
}
function edit(key,v){
 p[key]=v;chosen=-1;pause();clearTimeout(pending);
 pending=setTimeout(()=>calculate(false),55);
}
function sync(){
 for(const [key] of specs){ $('r'+key).value=p[key]; $('n'+key).value=p[key]; }
}
function choose(i,params=null){
 chosen=i;p={...Supply.defaults,...(params||presets[i][1])};time=0;mode=0;
 highlight('#timeMode button',0);calculate();
}
function calculate(populate=true){
 clearTimeout(pending);pause();if(populate)sync();
 highlight('#presets button',chosen);
 $('guide').innerHTML=chosen>=0?'<b>'+presets[chosen][2]+'.</b> '+presets[chosen][3]:
 (chosen===-2?'<b>Таблица 3.</b> Реконструкция за 480 минут. Сравните след на карте с оригиналом.':'<b>Свой опыт.</b> '+describe(p));
 try{
   result=Supply.solve(p);$('error').hidden=true;$('results').hidden=false;
   $('play').disabled=$('seek').disabled=$('pin').disabled=false;
   time=Math.min(time,p.T);updateExtra();stats();draw();
 }catch(err){
   $('error').textContent=err.message;$('error').hidden=false;$('results').hidden=true;
   $('play').disabled=$('seek').disabled=$('pin').disabled=true;result=null;
 }
}
function updateExtra(){
 extra=[];let note='';
 if($('extra').checked){
   for(const M of [1,13])extra.push(Supply.solve({...p,M,V:0,K:0,S:0,U:0}));
   note='Лиловые линии — завод со стартами (1; 0) и (13; 0). ';
 }
 $('phaseNote').textContent=note+($('nulls').checked?'Зелёная линия — нулевая скорость. Фиолетовая — нулевое ускорение. ':'')+
   'Ноль завода — '+(!p.mu?'центр.':p.mu<2*p.wm?'неустойчивый фокус.':'неустойчивый узел.');
}
function stats(){
 const {mean,msp,cycles,h,diff,delta}=result;
 const estimates=key=>cycles.map(z=>z?fmt(z[key]):'—').join(' / ');
 $('stats').innerHTML='<div>MSP · компл.<b>'+fmt(msp)+'</b>Средний разрыв</div><div>Период M / S · мин<b>'+estimates('period')+'</b>Амплитуда '+estimates('amp')+'</div><div>Среднее M / S<b>'+mean.map(v=>fmt(v)).join(' / ')+'</b>Комплекты</div>';
 $('precision').textContent='RK4, максимальные шаги '+asText(2*h)+' и '+asText(h)+' мин. На сетке вывода максимальная разница по четырём компонентам '+diff.toExponential(2)+', по MSP '+delta.toExponential(2)+'. Использован более мелкий шаг.';
 $('insight').textContent=(pin?'Для сравнения MSP сохранённого опыта за '+asText(pin.p.T)+' мин равен '+fmt(pin.msp)+'. ':'')+
   (cycles.some(z=>!z)?'Для оценки обоих периодов нужны повторяющиеся обороты. Попробуйте увеличить горизонт.':
   Math.abs(cycles[0].period-cycles[1].period)<.005*cycles[0].period?'Оценки периодов различаются менее чем на 0,5 %. Проверьте на карте, совпадают ли сами уровни.':'Периоды различаются. Сравните положение пиков в начале и конце интервала.');
 $('pinned').textContent=pin?'Пунктир · '+describe(pin.p):'';
 $('remove').hidden=!pin;
}
function draw(){
 if(!result)return;
 for(const type of ['time','phase','map'])graphs[type]=Plots.make($(type),type,result,pin,{mode,extra,field:$('field').checked,nulls:$('nulls').checked});
 cursor();
}
function cursor(){
 const i=Math.max(0,Math.min(result.N,Math.round(time/result.dt)));
 $('seek').value=i/result.N*10000;$('now').textContent=fmt(i*result.dt,1)+' мин';
 $('readM').textContent=fmt(result.A[i]);$('readS').textContent=fmt(result.C[i]);
 Object.values(graphs).forEach(g=>g.cursor(i));
}
function pause(){
 active=false;cancelAnimationFrame(frame);$('play').textContent='Пуск';
}
function play(){
 if(!result)return;
 if(time>=result.p.T)time=0;
 active=true;prevStamp=performance.now();$('play').textContent='Пауза';
 function animate(t){
   time=Math.min(result.p.T,time+Math.max(0,Math.min(.1,(t-prevStamp)/1000))*+$('speed').value);
   prevStamp=t;cursor();
   if(time>=result.p.T)pause();else if(active)frame=requestAnimationFrame(animate);
 }
 frame=requestAnimationFrame(animate);
}
function bind(){
 $('launch').onclick=()=>{if(!active)play();if(innerWidth<=930)requestAnimationFrame(()=>document.querySelector('.plots').scrollIntoView())};
 $('play').onclick=()=>active?pause():play();
 $('seek').oninput=()=>{pause();time=result.p.T*$('seek').value/10000;cursor()};
 $('reset').onclick=()=>{
   pin=null;$('speed').value='4';$('extra').checked=false;$('field').checked=$('nulls').checked=true;choose(0);
 };
 $('pin').onclick=()=>{pin=result;stats();draw()};
 $('remove').onclick=()=>{pin=null;calculate()};
 all('#timeMode button').forEach((b,i)=>b.onclick=()=>{mode=i;highlight('#timeMode button',i);draw()});
 all('.checks input').forEach(box=>box.onchange=()=>{if(result)calculate()});
 for(const key of ['time','phase','map'])$(key).onclick=e=>{
   const point=graphs[key].pick(e);if(!point)return;
   pause();const [x,y]=point;
   if(key==='time'){time=x;cursor();return}
   const changes=key==='phase'?{M:x,V:y}:{S:x,M:y};
   let clipped=false;
   for(const [k,z] of Object.entries(changes)){
     const [a,b]=Supply.limits[k];p[k]=round(Math.max(a,Math.min(b,z)));clipped||=z<a||z>b;
   }
   time=0;chosen=-1;calculate();
   if(clipped)$('guide').textContent='Старт ограничен диапазоном панели. '+describe(p);
 };
 $('csv').onclick=()=>{
   const {A,B,C,D,N,dt,p:o}=result, keys=Object.keys(o);
   const lines=['time_min,s_M,v_M,s_S,v_S,gap_M_minus_S,'+keys.map(k=>'param_'+k).join(',')];
   const suffix=keys.map(k=>o[k]).join(',');
   for(let i=0;i<=N;i++)lines.push([round(i*dt,10),A[i],B[i],C[i],D[i],A[i]-C[i],suffix].join(','));
   save(new Blob([lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),'supply.csv');
 };
 all('[data-png]').forEach(b=>b.onclick=()=>{
   const k=b.dataset.png, src=$(k), out=document.createElement('canvas'),c=out.getContext('2d');
   out.width=Math.max(1100,src.width);out.height=src.height+172;
   c.fillStyle='white';c.fillRect(0,0,out.width,out.height);c.fillStyle='#132849';c.font='bold 26px Segoe UI';
   c.fillText(({time:'Временной ряд',phase:'Фазовый портрет завода',map:'Карта запасов'})[k]+'   ·   '+fmt(time)+' мин',24,35);
   c.drawImage(src,(out.width-src.width)/2,54);c.font='21px Segoe UI';
   const captions={phase:'Оранжевая линия — завод.'+($('extra').checked?' Лиловые линии — ещё два старта.':'')+($('nulls').checked?' Зелёная и фиолетовая — нульклины.':''),map:'Тёмная линия — два запаса, диагональ — равные уровни.',time:mode===2?'Разрыв между уровнями M и S.':'Синий — поставщик, оранжевый — завод.'};
   c.fillText(captions[k]+(pin?' Пунктир — сравнение.':''),24,out.height-84,out.width-48);
   c.fillText(describe(result.p),24,out.height-49,out.width-48);
   if(pin)c.fillText(describe(pin.p),24,out.height-16,out.width-48);
   out.toBlob(blob=>save(blob,'supply-'+k+'.png'));
 });
}
function save(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
const mini=[];
function examples(){
 presets.forEach(([title,changes,concept,text],i)=>{
   const o={...Supply.defaults,...changes},button=document.createElement('button');
   button.textContent=title;button.onclick=()=>choose(i);$('presets').append(button);
   const el=document.createElement('div');el.className='recipe';
   el.innerHTML='<canvas aria-label="Орбита завода"></canvas><div><h3>'+title+'</h3><b>'+concept+'.</b> '+text+'<p class="note">'+describe(o)+'</p></div><button>Открыть опыт</button>';
   el.querySelector('button').onclick=()=>{choose(i);location.hash='lab';$('lab').scrollIntoView()};
   $('recipes').append(el);
   mini.push([el.querySelector('canvas'),Supply.solve(o),'phase']);
 });
 const numbers=[];
 for(const K of [1,.66,.33,0]){
   const o={...Supply.defaults,K,T:480},r=Supply.solve(o);
   numbers.push(fmt(r.msp));
   const b=document.createElement('button');b.innerHTML='K = '+fmt(K)+'<canvas></canvas>MSP '+fmt(r.msp);
   b.onclick=()=>{pin=null;choose(-2,o);location.hash='lab';$('lab').scrollIntoView()};
   $('repeat').append(b);mini.push([b.querySelector('canvas'),r,'mini']);
 }
 $('repro').innerHTML='<b>В статье</b> 0,35 · 0,63 · 1,52 · 6,11. <b>Здесь</b> '+numbers.join(' · ')+'. Общая тенденция совпала. Наибольшее отличие в этом сравнении наблюдается при K = 0,66.';
}
function resize(){
 draw();
 for(const [canvas,r,type] of mini)Plots.make(canvas,type,r,null,{mode:0,extra:[]});
}
math();intro();controls();examples();bind();choose(0);resize();
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,100)});
