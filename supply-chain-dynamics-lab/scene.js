// Isometric projection. All elements of the opening illustration are drawn locally.
(()=>{
const svg=document.querySelector('#scene');
let s='';
const P=(x,y,z=0)=>[325+(x-y)*.87,65+(x+y)*.44-z];
const points=list=>list.map(v=>P(...v).map(n=>n.toFixed(2)).join(',')).join(' ');
const ink='#475e82',light='#e9f0fc',side='#c7d6ed',blue='#3469e7',deep='#204cbd',orange='#f08739';
function poly(list,fill,stroke=ink,w=.95){
 s+='<polygon points="'+points(list)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'"/>';
}
function line(a,b,color=ink,w=1,dash=''){
 s+='<polyline points="'+points([a,b])+'" stroke="'+color+'" stroke-width="'+w+'" stroke-dasharray="'+dash+'"/>';
}
function box(x,y,z,l,d,h,u='#fff',a=light,b=side,c=ink,w=.85){
 poly([[x,y+d,z],[x+l,y+d,z],[x+l,y+d,z+h],[x,y+d,z+h]],a,c,w);
 poly([[x+l,y,z],[x+l,y+d,z],[x+l,y+d,z+h],[x+l,y,z+h]],b,c,w);
 poly([[x,y,z+h],[x+l,y,z+h],[x+l,y+d,z+h],[x,y+d,z+h]],u,c,w);
}
function shadow(x,y,l,d){box(x+6,y+3,-2,l,d,1,'#d5e0f3','#d5e0f3','#d5e0f3','none')}
function parcel(x,y,z){box(x,y,z,15,15,14,'#fff4d9','#ffdfac','#f5b978','#99714e');line([x+7,y,z+14],[x+7,y+15,z+14],'#d09b59',2.3);line([x+7,y+15,z+14],[x+7,y+15,z+10],'#ba884d',2.3)}
function stacks(x,y){for(let i=0;i<2;i++)for(let j=0;j<2;j++){parcel(x+i*16,y+j*16,0);if(!j||!i)parcel(x+i*16,y+j*16,14)}}
function vent(x,y,z){
 box(x,y,z,22,17,8);for(let j=0;j<4;j++)line([x+3,y+3+j*3,z+8],[x+19,y+3+j*3,z+8],'#7b91b6',1.4)
}
function door(x,y,w,h,color,dark){
 box(x,y,0,w,2,h,'#fff',color,dark);
 for(let i=4;i<h;i+=4)line([x,y+2,i],[x+w,y+2,i],dark,.7);
 box(x-2,y, h, w+4,7,2,'#eef4ff',side,'#a6b6ce');
}
function tree(x,y){
 const [a,b]=P(x,y);
 s+='<ellipse cx="'+(a+4)+'" cy="'+b+'" rx="10" ry="4" fill="#d3deee"/><path d="M'+a+' '+b+'v-23" stroke="'+ink+'" stroke-width="2"/><path d="M'+a+' '+(b-8)+'c-15 0 -8 -34 0 -34s15 34 0 34Z" fill="#daebf4" stroke="'+ink+'"/><path d="M'+a+' '+(b-9)+'q7 -13 0 -32q17 32 0 32" fill="#acc9e1"/>';
}
s+='<g stroke-linejoin="round" stroke-linecap="round">';
for(let i=-450;i<400;i+=32){
 line([i,-480,0],[i,480,0],'#dfe7f5',.75);
 line([-480,i,0],[480,i,0],'#dfe7f5',.75);
}
// Driveway and loading aprons
box(-119,67,-4,414,70,4,'#e3eafa','#bacce7','#c7d7ef','#b3c4e1');
for(let x=-106;x<280;x+=24)line([x,102],[x+12,102],'#fff',3);
for(const y of [71,133])line([-118,y],[294,y],'#fff',2);
box(-158,32,0,180,148,4,'#f5f9ff','#cfddf2',side,'#9aaecd');
box(177,-94,0,148,188,4,'#f4f8ff','#cfddf2',side,'#9aaecd');
tree(-141,65);tree(-140,92);
shadow(-121,45,120,83);
box(-121,45,4,120,83,62);
box(-121,45,51,120,83,5,'#537dee',blue,deep);
box(-124,42,66,126,89,4,'#f8fbff',light,side);
for(let i=0;i<5;i++)line([-111+i*24,46,70],[-111+i*24,127,70],'#cedbf1');
vent(-101,63,70);vent(-68,63,70);
for(let i=0;i<3;i++)door(-113+i*38,128,29,40,blue,deep);
for(let i=0;i<7;i++)box(-1,50+10*i,27,1,8,14,light,'#a7c8fe','#6d94cb');
for(let i=0;i<4;i++)line([-118+i*38,140,4],[-118+i*38,172,4],'#bccbe1',1.5);
stacks(-75,140);parcel(-92,157,4);tree(10,155);
shadow(193,-78,115,112);
for(let i=0;i<2;i++){
 const x=202+i*22; box(x,-78,4,14,14,104,'#e3edf9',light,side);
 for(const z of [85,98])box(x,-78,z,14,14,5,'#ffba73',orange,'#d16e31');
 box(x-1,-79,108,16,16,3,ink,light,side)
}
box(193,-55,4,114,108,56);
box(193,-55,47,114,108,5,'#ffcf99',orange,'#d87129');
for(let i=0;i<3;i++){
 const x=193+i*38;
 poly([[x,-55,60],[x+38,-55,83],[x+38,53,83],[x,53,60]],'#f9fbff');
 for(let j=1;j<=5;j++)line([x,-55+j*18,60],[x+38,-55+j*18,83],'#ccdcf3');
 poly([[x,53,60],[x+38,53,83],[x+38,53,60]],light);
 poly([[x+38,-55,60],[x+38,53,60],[x+38,53,83],[x+38,-55,83]],side);
 for(let j=0;j<8;j++)box(x+38,-51+j*13,64,1,10,14,light,'#ffdeac','#6996cb');
}

for(let j=0;j<3;j++)door(200+j*36,53,26,36,'#ffad65','#bd652d');
for(let j=0;j<9;j++)box(307,-51+j*11,23,1,8,14,light,side,'#6086b9');
stacks(257,63);tree(314,14);tree(319,-14);
// Truck, cab and tyres
shadow(55,101,92,28);
box(54,98,8,94,30,7,'#364965','#455d81','#223b60');
box(53,97,15,66,32,36,'#fff','#f8fbff','#d4e1f6');
for(let i=0;i<3;i++)line([57,129,22+i*4],[115,129,22+i*4],blue,2);
box(122,98,14,25,30,27,'#ffbd80',orange,'#dc7532');
box(123,98,39,24,30,4,'#ffd8a1','#ff9c56',orange);
box(147,101,26,1,24,11,ink,ink,'#344967');
box(129,128,26,15,1,11,'#94bdf4','#466897',ink);
box(147,98,12,3,30,5,light,side,ink);
for(let x of [65,78,133]){
 const [a,b]=P(x,129,9);
 s+='<g transform="translate('+a+' '+b+') skewY(27)"><ellipse rx="7.7" ry="9" fill="#213655"/><ellipse rx="4" ry="5" fill="#c3d3ed"/><circle r="2" fill="#526689"/></g>';
}
s+='</g>';
svg.innerHTML=s;
})();
