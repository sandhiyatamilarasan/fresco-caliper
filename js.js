const cv=document.getElementById('c'),g=cv?cv.getContext('2d'):null;
const $=id=>document.getElementById(id);
const CONFIG=window.FRESCO_CONFIG||{
  NOMINAL_WIDTHS:[40,60,80],
  PART_MATERIALS:[{name:'Stone',fill:'#d9c7a0',grain:'#b09a72'}],
  DIFFICULTY_MODES:{master:{label:'Master',speedScale:1,noiseLimitBonus:0,tolBonus:0,timeScale:1,scoreMult:1}},
  LEVELS:[{name:'Scaffold Base',n:6,tol:6,sp:70,lim:70,dry:9,time:75}]
};
const NOM=CONFIG.NOMINAL_WIDTHS;
const MATERIALS=CONFIG.PART_MATERIALS;
const DIFFS=CONFIG.DIFFICULTY_MODES;
const LV=CONFIG.LEVELS;
let L=0,score=0,levelStartScore=0,lives=3,done=0,gap=0,part={w:50},noise=0,plaster=0,sx=60,sd=1,alertT=0,timeLeft=75,lastTimeBonus=0;
let streak=0,bestStreak=0,totalAttempts=0,totalHits=0,levelStartAttempts=0,levelStartHits=0,alertsTriggered=0;
let particles=[],popups=[],shakeT=0,rewetCd=0;
const accuracyPct=()=>totalAttempts>0?Math.round((totalHits/totalAttempts)*100):100;
const PROGRESS_KEY='fresco_caliper_progress';
let progress={bestScore:0,bestAccuracy:0,highestLevel:1};
function loadProgress(){
  try{
    const raw=localStorage.getItem(PROGRESS_KEY);
    if(raw){
      const parsed=JSON.parse(raw);
      if(parsed&&typeof parsed==='object'){
        progress.bestScore=Number(parsed.bestScore)||0;
        progress.bestAccuracy=Number(parsed.bestAccuracy)||0;
        progress.highestLevel=Math.max(1,Number(parsed.highestLevel)||1);
      }
    }
  }catch(e){}
}
function saveProgress(){
  let dirty=false;
  if(score>progress.bestScore){progress.bestScore=score;dirty=true;}
  if(L+1>progress.highestLevel){progress.highestLevel=L+1;dirty=true;}
  if((state==='clear'||state==='win')&&accuracyPct()>progress.bestAccuracy){
    progress.bestAccuracy=accuracyPct();dirty=true;
  }
  if(!dirty)return;
  try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress));}catch(e){}
}
loadProgress();
let state='menu',diffKey='master',coarseBtn=false,shift=false,noteT=0,last=performance.now();
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const diffCfg=()=>DIFFS[diffKey]||DIFFS.master;
const cfg=()=>{
  const base=LV[L],d=diffCfg();
  return {
    ...base,
    tol:Math.max(1,base.tol+d.tolBonus),
    sp:Math.round(base.sp*d.speedScale),
    lim:Math.max(25,Math.min(90,base.lim+d.noiseLimitBonus)),
    time:Math.round(base.time*d.timeScale),
    scoreMult:d.scoreMult
  };
};
const factor=()=>0.4+1.6*plaster/cfg().dry; // wet = quiet, dry = loud
const listening=()=>sx>280&&sx<520;

function cls(w){const t=cfg().tol;for(let i=0;i<3;i++)if(Math.abs(w-NOM[i])<=t)return i;return 3;}
function newPart(){
  const t=cfg().tol;let w;
  if(Math.random()<0.25){do{w=rnd(30,90)}while(cls(w)!==3)}
  else w=NOM[rnd(0,2)]+rnd(-t,t);
  const cIdx=cls(w);
  const mat=MATERIALS[cIdx<3?cIdx:rnd(0,MATERIALS.length-1)];
  part={w,mat};gap=Math.min(100,w+rnd(8,25));
}
function note(s){const el=$('note');if(el)el.textContent=s;noteT=2.5;}
function addNoise(v){noise=Math.min(100,noise+v);}
const prefersReducedMotion=()=>window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function labels(){
  document.querySelectorAll('[data-b]').forEach((b,i)=>{
    const txt=i<3?`${i+1} · ${NOM[i]}±${cfg().tol}`:'4 · Reject';
    b.textContent=txt;
    b.setAttribute('aria-label',i<3?`Sort into bin ${i+1}: width ${NOM[i]} plus or minus ${cfg().tol}`:'Sort into bin 4: Reject outside tolerance');
  });
}
function renderOverlay(){
  const ov=$('stage-overlay');if(!ov)return;
  ov.hidden=state==='play';
  if(state==='play')return;
  const ey=$('ov-eyebrow'),ti=$('ov-title'),de=$('ov-desc'),gu=$('ov-guides'),st=$('ov-stats'),pr=$('ov-primary'),mn=$('ov-menu');
  if(state==='menu'){
    ey.textContent='Renaissance Dome Scaffold · '+diffCfg().label+' Mode';
    ti.textContent='Fresco Caliper';
    de.textContent='Clamp the brass caliper onto each stone block, read its width, and sort it into the matching bin without alerting the sentry.';
    gu.hidden=false;
    st.innerHTML=`<span class="stat-badge">Best Score: ${progress.bestScore}</span><span class="stat-badge">Best Accuracy: ${progress.bestAccuracy}%</span><span class="stat-badge">Highest Stage: ${progress.highestLevel}/${LV.length}</span>`;
    pr.textContent='Start Game';
    mn.hidden=true;
  }else{
    gu.hidden=true;
    mn.hidden=false;
    const nextName=L+1<LV.length?LV[L+1].name:'';
    const badges=[
      `<span class="stat-badge">Score: ${score}</span>`,
      `<span class="stat-badge">Accuracy: ${accuracyPct()}%</span>`,
      `<span class="stat-badge">Best Streak: x${bestStreak}</span>`
    ];
    if(state==='clear'||state==='win')badges.push(`<span class="stat-badge">Time Bonus: +${lastTimeBonus}</span>`);
    if(state==='over'||state==='win')badges.push(`<span class="stat-badge">Alerts: ${alertsTriggered}</span>`);
    st.innerHTML=badges.join('');
    ey.textContent=`Stage ${L+1}/${LV.length} · ${cfg().name}`;
    pr.textContent={paused:'Resume Workshop',clear:'Next Level',over:'Retry Level',win:'Play Again'}[state]||'Continue';
    ti.textContent={paused:'Workshop Paused',clear:'Stage Cleared!',over:'Inspection Failed',win:'Grand Master of the Dome!'}[state]||'';
    de.textContent={
      paused:'Take a breath — sentry patrol and plaster drying are frozen.',
      clear:'Next milestone: '+nextName+' (tighter tolerance and faster sentry).',
      over:timeLeft<=0?'Time ran out before all stone blocks were sorted.':'Keep adjustments fine while the plaster is wet.',
      win:'You completed every dome scaffold milestone with precision!'
    }[state]||'';
  }
}
function sync(){
  const b=$('start');b.style.display=state==='play'?'none':'inline-block';
  b.textContent={menu:'Start Game',paused:'Resume Workshop',clear:'Next Level',over:'Retry Level',win:'Play Again'}[state]||'';
  const pb=$('bPause');
  if(pb){
    const canPause=state==='play'||state==='paused';
    pb.disabled=!canPause;
    pb.textContent=state==='paused'?'Resume':'Pause';
    pb.setAttribute('aria-pressed',String(state==='paused'));
  }
  const df=$('difficulty');
  if(df){
    df.disabled=state==='play'||state==='paused';
    df.value=diffKey;
  }
  const playing=state==='play';
  ['bClose','bOpen','bMode'].forEach(id=>{if($(id))$(id).disabled=!playing;});
  document.querySelectorAll('[data-b]').forEach(btn=>{btn.disabled=!playing;});
  renderOverlay();
}
function flashBin(idx,ok){
  const btn=document.querySelector(`[data-b="${idx}"]`);
  if(!btn)return;
  const clsName=ok?'flash-ok':'flash-bad';
  btn.classList.remove('flash-ok','flash-bad');
  void btn.offsetWidth;
  btn.classList.add(clsName);
  setTimeout(()=>btn.classList.remove(clsName),260);
}
function toggleMode(){
  coarseBtn=!coarseBtn;
  const mb=$('bMode');
  if(mb){
    mb.textContent='Mode: '+(coarseBtn?'Coarse':'Fine');
    mb.classList.toggle('coarse-active',coarseBtn);
    mb.setAttribute('aria-pressed',String(coarseBtn));
  }
}
function togglePause(forcePause){
  if(state==='play'){
    state='paused';stopHold();sync();note('Workshop paused');
  }else if(state==='paused'&&forcePause!==true){
    state='play';last=performance.now();sync();note('Workshop resumed');
  }
}
function spawnPopup(x,y,text,color){
  if(popups.length<16)popups.push({x,y,text,color,life:0.95,maxLife:0.95});
}
function spawnParticles(x,y,color,count=10,speed=90,gravity=120){
  for(let i=0;i<count&&particles.length<120;i++){
    const a=Math.random()*Math.PI*2,v=speed*(0.35+Math.random()*0.65);
    particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-25,life:0.55+Math.random()*0.35,maxLife:0.9,color,r:2+Math.random()*2.5,gravity});
  }
}
function startLevel(){
  levelStartScore=score;
  levelStartAttempts=totalAttempts;
  levelStartHits=totalHits;
  lives=3;done=0;noise=0;plaster=0;sx=60;sd=1;alertT=0;streak=0;particles=[];popups=[];shakeT=0;rewetCd=0;
  timeLeft=cfg().time;lastTimeBonus=0;
  newPart();labels();state='play';sync();note('');
}
function syncMuteBtn(){
  const b=$('bMute');if(!b||!window.FrescoAudio)return;
  const m=window.FrescoAudio.isMuted();
  b.textContent=m?'Sound: Off':'Sound: On';
  b.setAttribute('aria-pressed',String(m));
}
function rewetPlaster(){
  if(state!=='play'||rewetCd>0)return;
  plaster=0;rewetCd=6;addNoise(3);
  spawnParticles(600,20,'#7ec8e3',14,90,70);
  spawnPopup(600,45,'WET PLASTER','#7ec8e3');
  note('Misted fresh water — plaster is wet and quiet!');
  if(window.FrescoAudio)window.FrescoAudio.plaster();
}
function adjust(d){
  if(state!=='play')return;
  const c=coarseBtn||shift,s=c?5:1,o=gap;
  gap=d<0?Math.max(part.w,gap-s):Math.min(100,gap+s);
  if(gap!==o){
    addNoise((c?14:5)*factor());
    if(window.FrescoAudio){
      if(gap<=part.w)window.FrescoAudio.contact();
      else window.FrescoAudio.click(c);
    }
    if(gap<=part.w){
      spawnParticles(400-part.w*2,300,'#e8d7b7',6,55,80);
      spawnParticles(400+part.w*2,300,'#e8d7b7',6,55,80);
    }
  }
}
function sortTo(b){
  if(state!=='play')return;
  if(gap>part.w){note('Close the caliper until it touches the part first!');return;}
  totalAttempts++;
  if(b===cls(part.w)){
    flashBin(b,true);
    totalHits++;
    streak++;
    if(streak>bestStreak)bestStreak=streak;
    const streakBonus=Math.min(streak-1,5)*3;
    const quietBonus=(plaster/cfg().dry<0.6&&noise<=cfg().lim*0.6)?5:0;
    const pts=Math.round((10+streakBonus+quietBonus)*cfg().scoreMult);
    score+=pts;done++;saveProgress();
    spawnParticles(400,295,'#ffd27a',14,130,110);
    spawnPopup(400,255,'+'+pts+(streak>=2?' x'+streak:''),'#8ef58e');
    note('Sorted +'+pts+(streak>=2?' (Streak x'+streak+')':'')+(quietBonus?' · Stealth +'+quietBonus:'')+' ✔');
    if(window.FrescoAudio)window.FrescoAudio.sortOk(streak);
  }
  else{flashBin(b,false);streak=0;lives--;shakeT=0.25;spawnParticles(400,295,'#e85a4f',14,120,140);spawnPopup(400,255,'-1 LIFE','#ff7b72');note('Wrong bin ✘ (real width was '+part.w+')');if(window.FrescoAudio)window.FrescoAudio.sortBad();}
  addNoise(8);
  if(lives<=0){state='over';sync();if(window.FrescoAudio)window.FrescoAudio.gameOver();return;}
  if(done>=cfg().n){
    lastTimeBonus=Math.round(timeLeft*1.5*cfg().scoreMult);
    score+=lastTimeBonus;
    state=L>=LV.length-1?'win':'clear';saveProgress();sync();
    if(window.FrescoAudio)window.FrescoAudio.levelClear();
    return;
  }
  newPart();
}
function update(dt){
  if(state!=='play')return;
  timeLeft=Math.max(0,timeLeft-dt);
  if(timeLeft<=0){
    state='over';sync();note('Time expired before scaffold inspection!');
    if(window.FrescoAudio)window.FrescoAudio.gameOver();
    return;
  }
  plaster+=dt;
  rewetCd=Math.max(0,rewetCd-dt);
  if(plaster>=cfg().dry){plaster=0;spawnParticles(600,20,'#7ec8e3',12,80,70);note('Fresh plaster applied — quiet again!');if(window.FrescoAudio)window.FrescoAudio.plaster();}
  noise=Math.max(0,noise-14*dt);
  sx+=sd*cfg().sp*dt;
  if(sx>760){sx=760;sd=-1}if(sx<40){sx=40;sd=1}
  alertT=Math.max(0,alertT-dt);
  shakeT=Math.max(0,shakeT-dt);
  for(let i=particles.length-1;i>=0;i--){
    const pt=particles[i];
    pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.vy+=pt.gravity*dt;pt.life-=dt;
    if(pt.life<=0)particles.splice(i,1);
  }
  for(let i=popups.length-1;i>=0;i--){
    const pp=popups[i];
    pp.y-=38*dt;pp.life-=dt;
    if(pp.life<=0)popups.splice(i,1);
  }
  if(listening()&&noise>cfg().lim){
    alertsTriggered++;
    streak=0;lives--;noise=0;alertT=1;shakeT=0.38;
    spawnParticles(sx,175,'#ff5252',18,150,90);
    spawnPopup(sx,142,'HEARD! -1 LIFE','#ff6b6b');
    note('The sentry heard you!');
    if(window.FrescoAudio)window.FrescoAudio.alert();
    if(lives<=0){state='over';sync();if(window.FrescoAudio)window.FrescoAudio.gameOver();}
  }
}
function bar(x,y,w,h,f,col,label){
  g.fillStyle='rgba(0,0,0,.4)';g.fillRect(x,y,w,h);
  g.fillStyle=col;g.fillRect(x,y,w*Math.min(1,f),h);
  g.strokeStyle='rgba(255,255,255,.4)';g.strokeRect(x,y,w,h);
  g.fillStyle='#fff';g.font='12px sans-serif';g.textAlign='left';g.fillText(label,x+5,y+h-5);
}
const STAGE_W=800,STAGE_H=440;
let bgCanvas=null,canvasDpr=1;
const hudCache={};
function setHudText(id,val){
  if(hudCache[id]===val)return;
  hudCache[id]=val;
  const el=$(id);if(el)el.textContent=val;
}
function configureHiDpi(){
  if(!cv||!g)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  if(dpr===canvasDpr&&cv.width===STAGE_W*dpr)return;
  canvasDpr=dpr;
  cv.width=STAGE_W*dpr;cv.height=STAGE_H*dpr;
  g.setTransform(dpr,0,0,dpr,0,0);
}
function buildBackdropCache(){
  const off=document.createElement('canvas');
  off.width=STAGE_W;off.height=STAGE_H;
  const bg=off.getContext('2d');
  if(!bg)return null;
  const domeGrad=bg.createRadialGradient(400,200,30,400,220,360);
  domeGrad.addColorStop(0,'#4f3a29');
  domeGrad.addColorStop(0.65,'#35261b');
  domeGrad.addColorStop(1,'#221912');
  bg.fillStyle='#231a13';bg.fillRect(0,0,STAGE_W,STAGE_H);
  bg.fillStyle=domeGrad;bg.beginPath();bg.arc(400,230,345,Math.PI,0);bg.fill();
  bg.strokeStyle='rgba(232,201,138,0.16)';bg.lineWidth=2;
  [140,220,300].forEach(r=>{bg.beginPath();bg.arc(400,230,r,Math.PI,0);bg.stroke();});
  bg.strokeStyle='#7a5c3b';bg.lineWidth=3;
  for(let x=60;x<=740;x+=85){
    bg.beginPath();bg.moveTo(x,46);bg.lineTo(x,150);bg.stroke();
    if(x<740){
      bg.strokeStyle='rgba(122,92,59,0.45)';bg.lineWidth=1.5;
      bg.beginPath();bg.moveTo(x,90);bg.lineTo(x+85,150);bg.stroke();
      bg.strokeStyle='#7a5c3b';bg.lineWidth=3;
    }
  }
  bg.fillStyle='#6c5136';bg.fillRect(36,84,728,8);
  bg.fillStyle='#58412b';bg.fillRect(0,150,800,52);
  bg.fillStyle='#413020';bg.fillRect(0,200,800,6);
  bg.fillStyle='#312418';bg.fillRect(0,206,800,234);
  bg.fillStyle='#3f2f20';bg.fillRect(80,238,640,148);
  bg.strokeStyle='#6d5237';bg.lineWidth=2;bg.strokeRect(80,238,640,148);
  return off;
}
function drawWorkshopBackdrop(){
  if(!bgCanvas)bgCanvas=buildBackdropCache();
  if(bgCanvas)g.drawImage(bgCanvas,0,0,STAGE_W,STAGE_H);
}
function drawSentry(c){
  const active=listening();
  const pulse=active?0.22+0.08*Math.sin(performance.now()*0.008):0.14;
  g.fillStyle=`rgba(255,200,50,${pulse})`;g.fillRect(280,150,240,52);
  g.strokeStyle=active?'rgba(255,210,80,0.75)':'rgba(255,210,80,0.35)';
  g.lineWidth=2;g.strokeRect(280,150,240,52);
  g.fillStyle='#ffd260';g.font='bold 11px sans-serif';g.textAlign='center';
  g.fillText(active?'LISTENING ZONE — STAY QUIET':'LISTENING ZONE',400,144);
  if(active){
    const coneGrad=g.createLinearGradient(sx,188,sx,320);
    coneGrad.addColorStop(0,alertT>0?'rgba(255,80,70,0.34)':'rgba(255,210,70,0.22)');
    coneGrad.addColorStop(1,'rgba(255,210,70,0)');
    g.fillStyle=coneGrad;
    g.beginPath();g.moveTo(sx-10,186);g.lineTo(sx-75,320);g.lineTo(sx+75,320);g.lineTo(sx+10,186);g.closePath();g.fill();
  }
  const col=alertT>0?'#ff4747':(active?'#ffd24c':'#8bc6ec');
  g.fillStyle='#5c4534';g.beginPath();g.arc(sx,186,16,Math.PI,0);g.fill();
  g.fillStyle=col;g.beginPath();g.arc(sx,172,13,0,Math.PI*2);g.fill();
  g.fillStyle='#a88652';g.fillRect(sx-10,157,20,5);
  g.fillStyle='#1f1711';g.fillRect(sx+(sd>0?1:-8),169,8,4);
}
function drawCaliperAndPart(c){
  const cx=400,cy=300;
  const pw=part.w*4;
  const mat=part.mat||MATERIALS[1];
  const touched=gap<=part.w;
  g.fillStyle='rgba(0,0,0,0.35)';
  g.fillRect(cx-part.w*2+4,cy-21,pw,52);
  g.fillStyle=mat.fill;
  g.fillRect(cx-part.w*2,cy-25,pw,50);
  g.strokeStyle=mat.grain;g.lineWidth=2;
  g.strokeRect(cx-part.w*2,cy-25,pw,50);
  g.fillStyle=mat.grain;
  for(let gx=-part.w*2+14;gx<part.w*2-10;gx+=22){
    g.fillRect(cx+gx,cy-12,6,3);
    g.fillRect(cx+gx+6,cy+6,5,3);
  }
  const lx=cx-gap*2-16,rx=cx+gap*2,bw=gap*4+32;
  g.fillStyle=touched?'#b8c7c4':'#96a3a6';
  g.fillRect(lx,cy-45,16,92);
  g.fillRect(rx,cy-45,16,92);
  g.fillStyle='#c4a265';
  g.fillRect(lx,cy-57,bw,12);
  g.strokeStyle='#5a4526';g.lineWidth=1;
  g.strokeRect(lx,cy-57,bw,12);
  for(let mm=0;mm<=gap*2;mm+=10){
    const tx=cx-gap*2+mm*2;
    const tall=mm%20===0?7:4;
    g.beginPath();g.moveTo(tx,cy-57);g.lineTo(tx,cy-57+tall);g.stroke();
  }
  if(touched){
    g.strokeStyle='rgba(110,255,140,0.7)';g.lineWidth=2;
    g.strokeRect(lx-2,cy-47,18,96);g.strokeRect(rx-2,cy-47,18,96);
  }
  g.fillStyle=touched?'#6ff078':'#f5ecd9';g.font='bold 20px sans-serif';g.textAlign='center';
  g.fillText('Reading: '+gap+(touched?'  ✔ CONTACT':''),cx,cy+86);
  g.fillStyle='#cdbb9a';g.font='13px sans-serif';
  g.fillText('Bins: 1=40  2=60  3=80  (±'+c.tol+')   4=Reject (outside tolerance)',cx,cy+114);
}
function draw(){
  configureHiDpi();
  const c=cfg();
  g.save();
  if(shakeT>0&&!prefersReducedMotion()){
    const mag=shakeT*14;
    g.translate((Math.random()-0.5)*mag,(Math.random()-0.5)*mag);
  }
  drawWorkshopBackdrop();
  drawSentry(c);
  const p=plaster/c.dry;
  bar(20,10,360,18,noise/100,noise>c.lim?'#d33':'#3a3','Noise (limit '+c.lim+')');
  g.fillStyle='#fff';g.fillRect(20+360*c.lim/100-1,8,2,22);
  const pLabel=p<0.5?'Plaster: WET (quiet)':(p<0.75?'Plaster: DRYING (louder)':'Plaster: DRY! (2x noise)');
  bar(420,10,360,18,p,`rgb(${90+145*p|0},${155-20*p|0},${210-150*p|0})`,pLabel);
  drawCaliperAndPart(c);
  particles.forEach(pt=>{
    g.globalAlpha=Math.max(0,pt.life/pt.maxLife);
    g.fillStyle=pt.color;
    g.beginPath();g.arc(pt.x,pt.y,pt.r,0,Math.PI*2);g.fill();
  });
  popups.forEach(pp=>{
    g.globalAlpha=Math.max(0,pp.life/pp.maxLife);
    g.fillStyle=pp.color;g.font='bold 16px sans-serif';g.textAlign='center';
    g.fillText(pp.text,pp.x,pp.y);
  });
  g.globalAlpha=1;
  if(alertT>0){
    g.strokeStyle=`rgba(255,70,60,${alertT*0.55})`;g.lineWidth=10;g.strokeRect(5,5,790,430);
  }
  g.restore();
  if(state!=='play'&&!$('stage-overlay')){
    g.fillStyle='rgba(0,0,0,.75)';g.fillRect(0,0,800,440);
    g.fillStyle='#e8c98a';g.textAlign='center';g.font='bold 34px sans-serif';
    const T={menu:'Fresco Caliper',paused:'Workshop Paused',clear:'Level '+(L+1)+' Cleared: '+cfg().name,over:'Game Over',win:'Grand Master! All '+LV.length+' levels done'}[state];
    g.fillText(T,400,190);
    g.font='16px sans-serif';g.fillStyle='#fff';
    const nextName=L+1<LV.length?LV[L+1].name:'';
    const S={menu:['Close the caliper on each part and read its width,','then sort it into the right bin. Stay quiet near the sentry!'],
      paused:['Take a breath — sentry and plaster are frozen.','Press P, Escape, or Resume to continue.'],
      clear:['Score: '+score+' · Accuracy: '+accuracyPct()+'% (Time +'+lastTimeBonus+')','Next stage: '+nextName+' (tighter tolerance & faster sentry).'],
      over:['Score: '+score+' · Accuracy: '+accuracyPct()+'%','Failed at '+cfg().name+' — adjust while the plaster is wet.'],
      win:['Final score: '+score+' · Accuracy: '+accuracyPct()+'% · Best Streak x'+bestStreak,'You completed every dome scaffold milestone!']}[state];
    g.fillText(S[0],400,225);g.fillText(S[1],400,250);
  }
}
function hud(dt){
  setHudText('lvl','Lv '+(L+1)+'/'+LV.length+' · '+cfg().name);
  setHudText('score','Score '+score);
  setHudText('lives','Lives '+'♥'.repeat(Math.max(0,lives)));
  setHudText('goal','Sorted '+done+'/'+cfg().n);
  const tEl=$('timer');
  if(tEl){
    const sec=Math.ceil(state==='menu'?cfg().time:timeLeft);
    setHudText('timer','Time '+sec+'s');
    tEl.classList.toggle('warn',state==='play'&&sec<=15);
  }
  setHudText('streak','Streak x'+streak);
  setHudText('accuracy','Acc '+accuracyPct()+'%');
  setHudText('best','Best '+progress.bestScore);
  const rw=$('bRewet');
  if(rw){
    rw.disabled=state!=='play'||rewetCd>0;
    const rwTxt=rewetCd>0?'Wet ('+Math.ceil(rewetCd)+'s)':'Wet Plaster (R)';
    if(rw.textContent!==rwTxt)rw.textContent=rwTxt;
  }
  if(noteT>0){noteT=Math.max(0,noteT-dt);if(noteT<=0)$('note').textContent='';}
}
function loop(t){
  if(!g)return;
  const dt=Math.min(0.05,Math.max(0,(t-last)/1000));
  last=t;update(dt);draw();hud(dt);
  requestAnimationFrame(loop);
}

$('start').onclick=()=>{
  if(state==='paused'){togglePause();return;}
  if(state==='menu'||state==='win'){L=0;score=0;totalAttempts=0;totalHits=0;bestStreak=0;alertsTriggered=0;}
  else if(state==='clear'){L++;}
  else if(state==='over'){score=levelStartScore;totalAttempts=levelStartAttempts;totalHits=levelStartHits;}
  startLevel();
};
if($('ov-primary'))$('ov-primary').onclick=()=>$('start').click();
if($('ov-menu'))$('ov-menu').onclick=()=>{
  stopHold();
  L=0;score=0;levelStartScore=0;done=0;lives=3;streak=0;
  state='menu';labels();sync();note('Returned to main workshop menu.');
};
function setHelpOpen(open){
  const m=$('help-modal');if(!m)return;
  if(open&&state==='play')togglePause(true);
  m.hidden=!open;
  if(open&&$('bHelpClose'))$('bHelpClose').focus();
  else if(!open&&$('bHelp'))$('bHelp').focus();
}
if($('bHelp'))$('bHelp').onclick=()=>setHelpOpen(true);
if($('bHelpClose'))$('bHelpClose').onclick=()=>setHelpOpen(false);
if($('help-modal'))$('help-modal').onclick=e=>{if(e.target===$('help-modal'))setHelpOpen(false);};
if($('bPause'))$('bPause').onclick=()=>togglePause();
if($('difficulty'))$('difficulty').onchange=e=>{
  if(DIFFS[e.target.value]){
    diffKey=e.target.value;
    labels();
    renderOverlay();
    note('Difficulty set to '+diffCfg().label);
  }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='play')togglePause(true);});
let holdDelay=null,holdRepeat=null;
function stopHold(){
  if(holdDelay){clearTimeout(holdDelay);holdDelay=null;}
  if(holdRepeat){clearInterval(holdRepeat);holdRepeat=null;}
}
function bindHoldButton(el,dir){
  if(!el)return;
  el.addEventListener('pointerdown',e=>{
    e.preventDefault();
    stopHold();
    adjust(dir);
    holdDelay=setTimeout(()=>{holdRepeat=setInterval(()=>adjust(dir),75);},220);
  });
  ['pointerup','pointercancel','pointerleave'].forEach(ev=>el.addEventListener(ev,stopHold));
}
bindHoldButton($('bClose'),-1);
bindHoldButton($('bOpen'),1);
window.addEventListener('blur',()=>{stopHold();shift=false;});
$('bMode').onclick=()=>toggleMode();
if($('bRewet'))$('bRewet').onclick=()=>rewetPlaster();
if($('bMute'))$('bMute').onclick=()=>{if(window.FrescoAudio){window.FrescoAudio.toggleMute();syncMuteBtn();}};
document.querySelectorAll('[data-b]').forEach(b=>b.onclick=()=>sortTo(+b.dataset.b));
document.addEventListener('keydown',e=>{
  shift=e.shiftKey;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const helpOpen=$('help-modal')&&!$('help-modal').hidden;
  if(helpOpen){
    if(e.key==='Escape'||e.key==='h'||e.key==='H'||e.key==='?'){setHelpOpen(false);e.preventDefault();}
    return;
  }
  if(e.key==='?'||e.key==='h'||e.key==='H'){setHelpOpen(true);e.preventDefault();return;}
  if(e.key==='ArrowLeft'){adjust(-1);e.preventDefault();}
  else if(e.key==='ArrowRight'){adjust(1);e.preventDefault();}
  else if((e.key==='f'||e.key==='F')&&state==='play'){toggleMode();e.preventDefault();}
  else if(e.key==='m'||e.key==='M'){if(window.FrescoAudio){window.FrescoAudio.toggleMute();syncMuteBtn();}e.preventDefault();}
  else if((e.key==='r'||e.key==='R')&&state==='play'){rewetPlaster();e.preventDefault();}
  else if('1234'.includes(e.key)&&e.key.length===1){sortTo(+e.key-1);}
  else if((e.key==='p'||e.key==='P'||e.key==='Escape')&&(state==='play'||state==='paused')){togglePause();e.preventDefault();}
  else if((e.key==='Enter'||e.key===' ')&&state!=='play'&&document.activeElement!==$('difficulty')){$('start').click();e.preventDefault();}
});
document.addEventListener('keyup',e=>{shift=e.shiftKey;});
labels();sync();syncMuteBtn();requestAnimationFrame(loop);
