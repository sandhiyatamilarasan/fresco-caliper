const cv=document.getElementById('c'),g=cv.getContext('2d');
const $=id=>document.getElementById(id);
const NOM=[40,60,80];
// n = parts to sort, tol = bin tolerance, sp = sentry speed, lim = noise limit, dry = plaster dry time (s)
const LV=[
 {n:6, tol:6,sp:70, lim:70,dry:9},
 {n:8, tol:5,sp:90, lim:62,dry:8},
 {n:10,tol:4,sp:110,lim:55,dry:7},
 {n:12,tol:3,sp:130,lim:48,dry:6},
 {n:14,tol:2,sp:150,lim:42,dry:5}];
let L=0,score=0,lives=3,done=0,gap=0,part={w:50},noise=0,plaster=0,sx=60,sd=1,alertT=0;
let state='menu',coarseBtn=false,shift=false,noteT=0,last=performance.now();
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const cfg=()=>LV[L];
const factor=()=>0.4+1.6*plaster/cfg().dry; // wet = quiet, dry = loud
const listening=()=>sx>280&&sx<520;

function cls(w){const t=cfg().tol;for(let i=0;i<3;i++)if(Math.abs(w-NOM[i])<=t)return i;return 3;}
function newPart(){
  const t=cfg().tol;let w;
  if(Math.random()<0.25){do{w=rnd(30,90)}while(cls(w)!==3)}
  else w=NOM[rnd(0,2)]+rnd(-t,t);
  part={w};gap=Math.min(100,w+rnd(8,25));
}
function note(s){$('note').textContent=s;noteT=2.5;}
function addNoise(v){noise=Math.min(100,noise+v);}
function labels(){document.querySelectorAll('[data-b]').forEach((b,i)=>{b.textContent=i<3?`${i+1} · ${NOM[i]}±${cfg().tol}`:'4 · Reject';});}
function sync(){
  const b=$('start');b.style.display=state==='play'?'none':'inline-block';
  b.textContent={menu:'Start Game',clear:'Next Level',over:'Retry Level',win:'Play Again'}[state]||'';
}
function startLevel(){lives=3;done=0;noise=0;plaster=0;sx=60;sd=1;alertT=0;newPart();labels();state='play';sync();note('');}
function adjust(d){
  if(state!=='play')return;
  const c=coarseBtn||shift,s=c?5:1,o=gap;
  gap=d<0?Math.max(part.w,gap-s):Math.min(100,gap+s);
  if(gap!==o)addNoise((c?14:5)*factor());
}
function sortTo(b){
  if(state!=='play')return;
  if(gap>part.w){note('Close the caliper until it touches the part first!');return;}
  if(b===cls(part.w)){score+=10;done++;note('Sorted ✔');}
  else{lives--;note('Wrong bin ✘ (real width was '+part.w+')');}
  addNoise(8);
  if(lives<=0){state='over';sync();return;}
  if(done>=cfg().n){state=L===4?'win':'clear';sync();return;}
  newPart();
}
function update(dt){
  if(state!=='play')return;
  plaster+=dt;
  if(plaster>=cfg().dry){plaster=0;note('Fresh plaster applied — quiet again!');}
  noise=Math.max(0,noise-14*dt);
  sx+=sd*cfg().sp*dt;
  if(sx>760){sx=760;sd=-1}if(sx<40){sx=40;sd=1}
  alertT=Math.max(0,alertT-dt);
  if(listening()&&noise>cfg().lim){
    lives--;noise=0;alertT=1;note('The sentry heard you!');
    if(lives<=0){state='over';sync();}
  }
}
function bar(x,y,w,h,f,col,label){
  g.fillStyle='rgba(0,0,0,.4)';g.fillRect(x,y,w,h);
  g.fillStyle=col;g.fillRect(x,y,w*Math.min(1,f),h);
  g.strokeStyle='rgba(255,255,255,.4)';g.strokeRect(x,y,w,h);
  g.fillStyle='#fff';g.font='12px sans-serif';g.textAlign='left';g.fillText(label,x+5,y+h-5);
}
function draw(){
  const c=cfg();
  g.fillStyle='#2b2118';g.fillRect(0,0,800,440);
  g.fillStyle='#3a2c20';g.beginPath();g.arc(400,230,340,Math.PI,0);g.fill();
  g.strokeStyle='#8a6b45';g.lineWidth=2;
  for(let x=60;x<=740;x+=80){g.beginPath();g.moveTo(x,50);g.lineTo(x,150);g.stroke();}
  g.beginPath();g.moveTo(40,90);g.lineTo(760,90);g.stroke();
  g.fillStyle='#5b4630';g.fillRect(0,150,800,50);
  g.fillStyle='rgba(255,200,0,.18)';g.fillRect(280,150,240,50);
  g.fillStyle='#fc3';g.font='11px sans-serif';g.textAlign='center';g.fillText('LISTENING ZONE',400,146);
  g.fillStyle=alertT>0?'#f33':(listening()?'#fc3':'#9cf');
  g.beginPath();g.arc(sx,175,14,0,7);g.fill();
  g.fillStyle='#000';g.fillRect(sx-8,171,16,5);
  const p=plaster/c.dry;
  bar(20,10,360,18,noise/100,noise>c.lim?'#d33':'#3a3','Noise (limit '+c.lim+')');
  g.fillStyle='#fff';g.fillRect(20+360*c.lim/100-1,8,2,22);
  bar(420,10,360,18,p,`rgb(${90+130*p|0},${150+30*p|0},${200-120*p|0})`,p<0.5?'Plaster: WET (quiet)':'Plaster: DRYING (loud)');
  const cx=400,cy=300;
  g.fillStyle='#d9c7a0';g.fillRect(cx-part.w*2,cy-25,part.w*4,50);
  g.fillStyle='#9aa';
  g.fillRect(cx-gap*2-16,cy-45,16,90);g.fillRect(cx+gap*2,cy-45,16,90);
  g.fillRect(cx-gap*2-16,cy-55,gap*4+32,10);
  g.fillStyle=gap<=part.w?'#6f6':'#fff';g.font='20px sans-serif';g.textAlign='center';
  g.fillText('Reading: '+gap+(gap<=part.w?'  ✔ CONTACT':''),cx,cy+90);
  g.fillStyle='#cdbb9a';g.font='14px sans-serif';
  g.fillText('Bins: 1=40  2=60  3=80  (±'+c.tol+')   4=Reject (outside tolerance)',cx,cy+120);
  if(state!=='play'){
    g.fillStyle='rgba(0,0,0,.75)';g.fillRect(0,0,800,440);
    g.fillStyle='#e8c98a';g.textAlign='center';g.font='bold 34px sans-serif';
    const T={menu:'Fresco Caliper',clear:'Level '+(L+1)+' cleared!',over:'Game Over',win:'You win! All 5 levels done'}[state];
    g.fillText(T,400,190);
    g.font='16px sans-serif';g.fillStyle='#fff';
    const S={menu:['Close the caliper on each part and read its width,','then sort it into the right bin. Stay quiet near the sentry!'],
      clear:['Score: '+score,'Next level: tighter tolerance and faster sentry.'],
      over:['Score: '+score,'Try again — use fine adjustments while the plaster is wet.'],
      win:['Final score: '+score,'Great work!']}[state];
    g.fillText(S[0],400,225);g.fillText(S[1],400,250);
  }
}
function hud(){
  $('lvl').textContent='Level '+(L+1)+'/5';
  $('score').textContent='Score '+score;
  $('lives').textContent='Lives '+'♥'.repeat(Math.max(0,lives));
  $('goal').textContent='Sorted '+done+'/'+cfg().n;
  if(noteT>0){noteT-=0.016;if(noteT<=0)$('note').textContent='';}
}
function loop(t){const dt=Math.min(0.05,(t-last)/1000);last=t;update(dt);draw();hud();requestAnimationFrame(loop);}

$('start').onclick=()=>{
  if(state==='menu'){L=0;score=0;}
  else if(state==='clear')L++;
  else if(state==='win'){L=0;score=0;}
  startLevel();
};
$('bClose').onpointerdown=()=>adjust(-1);
$('bOpen').onpointerdown=()=>adjust(1);
$('bMode').onclick=()=>{coarseBtn=!coarseBtn;$('bMode').textContent='Mode: '+(coarseBtn?'Coarse':'Fine');};
document.querySelectorAll('[data-b]').forEach(b=>b.onclick=()=>sortTo(+b.dataset.b));
document.addEventListener('keydown',e=>{
  shift=e.shiftKey;
  if(e.key==='ArrowLeft'){adjust(-1);e.preventDefault();}
  else if(e.key==='ArrowRight'){adjust(1);e.preventDefault();}
  else if('1234'.includes(e.key)&&e.key.length===1)sortTo(+e.key-1);
  else if((e.key==='Enter'||e.key===' ')&&state!=='play'){$('start').click();e.preventDefault();}
});
document.addEventListener('keyup',e=>{shift=e.shiftKey;});
labels();sync();requestAnimationFrame(loop);
