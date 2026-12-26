(() => {
'use strict';
const games = {
  flight:['Звёздный рывок','Лови кристаллы и обходи астероиды.','#6ef5ff','#184583','Веди корабль пальцем влево и вправо или используй стрелки. У тебя три жизни.'],
  tower:['Башня света','Ставь блоки точно друг на друга.','#d3abff','#56298b','Коснись поля или нажми пробел, чтобы поставить блок. Края срезаются. Три точных попадания расширяют блок.'],
  circuit:['Энергоцепь','Поверни плитки и зажги всю сеть.','#68ffc9','#115454','Касайся плиток, чтобы повернуть их. Соедини все узлы с золотым источником.']
};
const $ = id => document.getElementById(id);
const board=$('arc-play'), stage=$('game-stage'), list=$('arcade-list');
const ctx=board.getContext('2d'), tau=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let mode,world,phase='closed',frame=0,last=0,drag=null;
const records={};
function best(id){
  if(records[id]===undefined){
    try {records[id]=Number(localStorage.getItem('earnvilo.arcade.'+id))||0;} catch {records[id]=0;}
  }
  return records[id];
}
function score(){
  const n=world.points;
  if(n>best(mode)){
    records[mode]=n;
    try {localStorage.setItem('earnvilo.arcade.'+mode,String(n));} catch {}
  }
  $('arc-score').textContent=mode==='flight'?'Очки '+n+'  ·  '+ '♥'.repeat(world.lives):
    mode==='tower'?'Этажи '+n:'Уровень '+(n+1)+' · Ходы '+world.moves;
  $('arc-best').textContent='Рекорд '+best(mode);
}
function poly(c,color,pts){
  c.fillStyle=color;c.beginPath();
  pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  c.closePath();c.fill();
}
function dot(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
function line(c,x,y,X,Y,w,color){
  c.lineCap='round';c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();
}
function fade(c,y,h,a,b){
  const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g;
}
function gem(c,x,y,r){
  c.save();c.translate(x,y);c.scale(r,r);
  poly(c,'#0bcbbb',[[0,-1.3],[.88,0],[0,1.3],[-.88,0]]);
  poly(c,'#a8ffef',[[0,-1.3],[0,.15],[-.88,0]]);
  poly(c,'#2079ef',[[.88,0],[0,.15],[0,1.3]]);
  line(c,-.88,0,0,-1.3,.1,'white');c.restore();
}
function rock(c,x,y,r){
  c.save();c.translate(x,y);c.scale(r,r);
  poly(c,'#9a355e',[[-1,-.2],[-.58,-.88],[.25,-1],[.95,-.5],[1,.3],[.25,1],[-.64,.78]]);
  poly(c,'#ff7059',[[-1,-.2],[-.58,-.88],[.25,-1],[.95,-.5],[.48,.15],[-.44,.51]]);
  poly(c,'#ffb380',[[-1,-.2],[-.58,-.88],[.25,-1],[-.37,-.38]]);
  dot(c,.28,-.45,.21,'#b03954');dot(c,-.33,.2,.16,'#ac3457');c.restore();
}
function ship(c,x,y,k){
  c.save();c.translate(x,y);c.scale(k,k);
  poly(c,fade(c,10,44,'#65ffff','#0eaaff00'),[[-8,10],[8,10],[0,55]]);
  for(const d of [-1,1]){
    c.save();c.scale(d,1);
    poly(c,'#7451fd',[[0,-16],[24,11],[23,18],[4,10]]);
    poly(c,'#adfaff',[[7,-6],[24,11],[12,6]]);
    poly(c,d===1?'#9194ff':'#fff',[[0,-28],[10,6],[6,14],[0,11]]);
    line(c,5,14,1,14,2,'#37fffc');c.restore();
  }
  poly(c,'#24205e',[[0,-16],[5,2],[0,5],[-5,2]]);
  poly(c,'#29dcff',[[0,-14],[0,3],[-4,1]]);c.restore();
}
function block(c,x,y,w,hue){
  const a=x+w,dx=29,dy=-18;
  poly(c,'hsl('+hue+' 84% 72%)',[[x,y],[x+dx,y+dy],[a+dx,y+dy],[a,y]]);
  poly(c,'hsl('+hue+' 72% 37%)',[[a,y],[a+dx,y+dy],[a+dx,y+dy+18],[a,y+18]]);
  poly(c,fade(c,y,18,'hsl('+hue+' 90% 62%)','hsl('+hue+' 75% 44%)'),[[x,y],[a,y],[a,y+18],[x,y+18]]);
  line(c,x,y,a,y,1.5,'#ffffffa0');
}
const dirs=[[0,-1],[1,0],[0,1],[-1,0]];
function tile(c,x,y,s,mask,on,source){
  c.save();c.translate(x,y);c.scale(s/80,s/80);
  const color=source?'#ffd575':on?'#5affdc':'#868bbd';
  c.beginPath();c.roundRect(-38,-38,76,76,12);
  c.fillStyle=on?'#12404c':'#252748';c.fill();
  c.strokeStyle=on?'#278e94':'#43456b';c.lineWidth=1.6;c.stroke();
  dirs.forEach(([u,v],i)=>{
    if(mask&(1<<i))line(c,0,0,u*39,v*39,7,color);
  });
  dot(c,0,0,13,color);dot(c,0,0,8,'#141b3b');dot(c,0,0,5,source?'#ffbf38':on?'#dffffc':'#666a94');c.restore();
}
function stars(c,t){
  for(let i=0;i<57;i++){
    const x=(i*129.8)%355,y=(i*73+t*(32+i%5*10))%360;
    dot(c,x,y,i%3*.55+.5,i%4?'#b4caff88':'#fff');
  }
}
function cards(){
  $('arcade-cards').innerHTML=Object.keys(games).map(id=>{
    const [title,copy,tone,sky]=games[id];
    return '<button type="button" class="arc-card" style="--tone:'+tone+';--sky:'+sky+'" data-game-start="'+id+'"><canvas width="720" height="720" aria-hidden="true"></canvas><span>Рекорд · '+best(id)+'</span><strong>'+title+'</strong><small>'+copy+'</small><b>Играть　›</b></button>';
  }).join('');
  for(const card of list.querySelectorAll('[data-game-start]')){
    const c=card.querySelector('canvas').getContext('2d');
    c.scale(2,2);
    switch(card.dataset.gameStart){
      case 'flight':
        stars(c,0);gem(c,85,129,24);gem(c,219,58,17);rock(c,275,115,27);
        c.translate(167,179);c.rotate(.48);ship(c,0,0,3.25);break;
      case 'tower':
        c.translate(29,35);c.scale(1.6,1.6);
        for(let i=0;i<6;i++)block(c,24+i*2,140-i*18,104-i*4,188+i*16);
        block(c,60,18,80,319);break;
      case 'circuit':
        c.translate(169,181);c.rotate(-.21);
        [6,10,12,3,12,5,2,11,9].forEach((m,i)=>tile(c,(i%3-1)*76,(Math.floor(i/3)-1)*76,76,m,true,i===4));
    }
  }
}

// A random spanning tree guarantees at least one solution at every size.
function rotate(mask){return ((mask<<1)&15)|(mask>>3);}
function connected(cells,n){
  const active=new Set([0]);
  for(const i of active){
    dirs.forEach(([dx,dy],d)=>{
      const x=i%n+dx,y=Math.floor(i/n)+dy,j=y*n+x;
      if(x>=0&&x<n&&y>=0&&y<n&&(cells[i]&(1<<d))&&(cells[j]&(1<<((d+2)%4))))active.add(j);
    });
  }
  return active;
}
function puzzle(level){
  const n=Math.min(5,3+Math.floor(level/2)),cells=Array(n*n).fill(0),seen=new Set([0]);
  while(seen.size<cells.length){
    const edges=[];
    for(const i of seen)dirs.forEach(([dx,dy],d)=>{
      const x=i%n+dx,y=Math.floor(i/n)+dy,j=y*n+x;
      if(x>=0&&x<n&&y>=0&&y<n&&!seen.has(j))edges.push([i,j,d]);
    });
    const [i,j,d]=edges[Math.floor(Math.random()*edges.length)];
    cells[i]|=1<<d;cells[j]|=1<<((d+2)%4);seen.add(j);
  }
  const solution=cells.slice();
  for(let i=0;i<cells.length;i++)for(let k=Math.floor(Math.random()*4);k>0;k--)cells[i]=rotate(cells[i]);
  if(connected(cells,n).size===cells.length)cells[0]=rotate(cells[0]);
  return {n,cells,solution,moves:0,points:level};
}
function overlap(base,x){
  if(Math.abs(x-base.x)<=5)return {x:base.x,w:base.w};
  const left=Math.max(base.x,x);
  return {x:left,w:Math.max(0,Math.min(base.x,x)+base.w-left)};
}
function burst(label,color,x,y){
  world.fx={label,color,x:clamp(x,68,292),y,at:world.time};
}
function feedback(c,w){
  if(!w.fx)return;
  const {at,label,color,x,y}=w.fx,t=(w.time-at)/.65;
  if(t>=1)return;
  c.save();
  c.globalAlpha=Math.min(1,(1-t)*3);
  if(!reduce.matches)for(let i=0;i<10;i++){
    const a=i*tau/10,d=13+t*(i%2?52:36);
    dot(c,x+d*Math.cos(a),y+d*Math.sin(a),3*(1-t),color);
  }
  c.font='800 17px system-ui';c.textAlign='center';c.fillStyle=color;
  c.fillText(label,x,y-24-(reduce.matches?0:t*22));c.restore();
}
function place(){
  const w=world,base=w.layers.at(-1),next=overlap(base,w.x);
  if(!next.w)return finish();
  w.perfect=next.w===base.w?w.perfect+1:0;
  if(w.perfect)burst(w.perfect===3?'Бонус ширины':'Точно!', '#adfff1',next.x+next.w/2,300-(w.layers.length-1)*18);
  if(w.perfect===3){
    const gain=Math.min(18,148-next.w);next.x=clamp(next.x-gain/2,5,325-next.w-gain);
    next.w+=gain;w.perfect=0;
  }
  w.points++;w.layers.push(next);if(w.layers.length>13)w.layers.shift();
  w.dir=w.points%2?-1:1;w.x=w.dir===1?5:325-next.w;score();
}
function turn(x,y){
  const w=world,s=336/w.n,i=Math.floor((x-12)/s),j=Math.floor((y-12)/s);
  if(i<0||i>=w.n||j<0||j>=w.n)return;
  const k=j*w.n+i;w.cells[k]=rotate(w.cells[k]);w.moves++;
  score();draw();
  if(connected(w.cells,w.n).size===w.cells.length){
    w.points++;finish();
  }
}
function advance(dt){
  const w=world;w.time+=dt;
  if(mode==='tower'){
    const max=325-w.layers.at(-1).w;
    w.x+=dt*w.dir*Math.min(280,95+w.points*9);
    if(w.x>=max||w.x<=5){w.x=clamp(w.x,5,max);w.dir*=-1;}
    return;
  }
  const speed=Math.min(300,110+w.time*3.2);
  w.x+=clamp(w.target-w.x,-480*dt,480*dt);
  w.timer-=dt;
  if(w.timer<=0){
    const lane=Math.floor(Math.random()*5);
    w.items.push({x:40+lane*70,y:-24,rock:true},{x:40+((lane+1+Math.floor(Math.random()*4))%5)*70,y:-24,rock:false});
    w.timer=108/speed;
  }
  for(const item of w.items){
    item.y+=speed*dt;
    if(Math.hypot(item.x-w.x,item.y-292)<(item.rock?30:29)){
      burst(item.rock?'−1 ♥':'+10',item.rock?'#ff987e':'#8efffa',item.x,item.y);
      item.y=410;
      if(item.rock)w.lives--;else w.points+=10;
      score();
      if(!w.lives)return finish();
    }
  }
  w.items=w.items.filter(item=>item.y<390);
}
function draw(){
  const c=ctx,w=world;
  c.setTransform(board.width/360,0,0,board.height/360,0,0);
  c.fillStyle=fade(c,0,360,'#0b0f2a',mode==='tower'?'#432473':'#13305b');c.fillRect(0,0,360,360);
  if(mode==='flight'){
    stars(c,reduce.matches?0:w.time);
    w.items.forEach(v=>v.rock?rock(c,v.x,v.y,19):gem(c,v.x,v.y,13));
    ship(c,w.x,292,1);
  }else if(mode==='tower'){
    stars(c,0);
    for(let i=0;i<16;i++){
      const y=307-((i*47)%83);
      c.fillStyle='#15163799';c.fillRect(i*24,y,21,140);
      for(let j=y+7;j<359;j+=14)line(c,i*24+5,j,i*24+8,j,2,'#a5a1fa88');
    }
    w.layers.forEach((b,i)=>block(c,b.x,314-i*18,b.w,(181+9*(w.points-w.layers.length+i+1))%360));
    if(phase!=='over')block(c,w.x,314-w.layers.length*18,w.layers.at(-1).w,(190+9*w.points)%360);
    c.fillStyle='#fff';c.font='bold 15px system-ui';c.textAlign='center';
    c.fillText('Точно подряд: '+w.perfect+' / 3',180,32);
  }else{
    const lit=connected(w.cells,w.n),s=336/w.n;
    w.cells.forEach((mask,i)=>tile(c,12+(i%w.n+.5)*s,12+(Math.floor(i/w.n)+.5)*s,s,mask,lit.has(i),i===0));
  }
  if(mode!=='circuit')feedback(c,w);
}
function stop(){
  cancelAnimationFrame(frame);frame=0;drag=null;
}
function overlay(text,label){
  $('arc-status').textContent=text;$('arc-start').textContent=label;
  $('arc-overlay').hidden=false;$('arc-pause').disabled=true;
}
function finish(){
  stop();phase='over';score();draw();
  const won=mode==='circuit';
  overlay(won?'Сеть зажжена!':(mode==='tower'?'Этажи: ':'Очки: ')+world.points,won?'Следующий уровень':'Ещё раз');
}
function pause(){
  if(phase!=='play')return;
  stop();phase='paused';overlay('Пауза','Продолжить');
}
function tick(now){
  if(phase!=='play')return;
  if(document.hidden||!stage.getClientRects().length||now-last>1000)return pause();
  advance(Math.min(.05,Math.max(0,(now-last)/1000)));last=now;
  if(phase!=='play')return;
  draw();frame=requestAnimationFrame(tick);
}
function play(){
  stop();phase='play';$('arc-overlay').hidden=true;$('arc-pause').disabled=false;
  last=performance.now();
  if(mode!=='circuit')frame=requestAnimationFrame(tick);
}
function setup(level=0){
  stop();phase='ready';
  world=mode==='flight'?{points:0,lives:3,x:180,target:180,time:0,timer:.6,
    items:[{x:110,y:104,rock:true},{x:180,y:104,rock:false},{x:250,y:1,rock:true},{x:40,y:1,rock:false}]}:
    mode==='tower'?{points:0,layers:[{x:91,w:148}],x:5,dir:1,time:0,perfect:0}:puzzle(level);
  score();draw();
  if(mode==='circuit')play();else overlay(games[mode][0],'Начать');
}
function resizeBoard(){
  const width=board.getBoundingClientRect().width;
  if(!width)return;
  const size=Math.max(720,Math.ceil(width*clamp(window.devicePixelRatio||1,2,4)));
  if(board.width!==size){
    board.width=board.height=size;
    if(world&&phase!=='closed')draw();
  }
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(resizeBoard).observe(board);
function openGame(id){
  if(!games[id])return;
  mode=id;list.hidden=true;stage.classList.remove('hidden');
  $('arc-title').textContent=games[id][0];$('arc-hint').textContent=games[id][4];
  board.setAttribute('aria-label',games[id][0]);
  resizeBoard();
  setup();stage.scrollIntoView({block:'start',behavior:'instant'});
}
list.addEventListener('click',e=>{
  const card=e.target.closest('[data-game-start]');
  if(card)openGame(card.dataset.gameStart);
});
$('arc-start').onclick=()=>{
  if(phase==='over'){
    if(mode==='circuit')return setup(world.points);
    setup();
  }
  if(phase==='ready'||phase==='paused')play();
};
$('arc-pause').onclick=pause;
$('arc-restart').onclick=()=>setup(mode==='circuit'?world.points:0);
stage.querySelector('[data-game-back]').onclick=()=>{
  stop();phase='closed';stage.classList.add('hidden');list.hidden=false;cards();
  list.scrollIntoView({block:'start',behavior:'instant'});
};
function pointer(e){
  const r=board.getBoundingClientRect();
  const x=(e.clientX-r.left)*360/r.width,y=(e.clientY-r.top)*360/r.height;
  if(mode==='flight')world.target=clamp(x,24,336);
  else if(mode==='tower')place();
  else turn(x,y);
}
board.onpointerdown=e=>{
  if(phase!=='play'||!e.isPrimary||e.button!==0)return;
  e.preventDefault();
  if(mode==='flight'){drag=e.pointerId;board.setPointerCapture(drag);}
  pointer(e);
};
board.onpointermove=e=>{if(phase==='play'&&mode==='flight'&&e.pointerId===drag)pointer(e);};
board.onlostpointercapture=()=>{drag=null;};
document.addEventListener('keydown',e=>{
  if(phase!=='play'||!stage.getClientRects().length)return;
  if(e.key==='Escape')return pause();
  if(mode==='flight'&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();world.target=clamp(world.target+(e.key==='ArrowLeft'?-35:35),24,336);
  }
  if(mode==='tower'&&e.code==='Space'){e.preventDefault();if(!e.repeat)place();}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('pagehide',pause);
const observer=new MutationObserver(()=>{if(!stage.getClientRects().length)pause();});
for(const id of ['games-section','menu-page','app-content'])observer.observe($(id),{attributes:true,attributeFilter:['class']});
cards();
})();
