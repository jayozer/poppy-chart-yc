import * as T from '../vendor/three.module.min.js';
import {bounds,dispose,mouth,pair,rows,sequence,specimen,tooth} from './model.js';
import {newOptics} from './optics.js';
import {createScore} from './music.js';
import {growthAt} from './timeline.js';

const $ = id => document.getElementById(id);
const canvas = $('stage'), slider = $('reveal'), body = document.body;
const params = new URLSearchParams(location.search);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => motion.matches || params.get('reduce')==='1';
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
const smooth = x => (x=clamp(x,0,1),x*x*(3-2*x));
const cap = s=>s.at(0).toUpperCase()+s.slice(1);
const direction = t => (t.arch==='U'?'Upper ':'Lower ')+(t.side===-1?'right':'left');
const illustration = $('description').textContent;
const initial = +slider.defaultValue;
let view='pair', phase='mixed', choice='19', returnTo='pair';
let reveal=initial, pitch=0, yaw=0, zoom=1;
let target, stageW=0,stageH=0,raf=0,drag,highlight,playing=false;
let growth=0, chapter=-1, rotating=null;
const isSection=()=>view==='pair'||view==='grow';
const tour={elapsed:0,started:0,part:-1}, duration=20;
const score=createScore($('music'),$('tour'),
  ()=>playing?Math.max(0,(performance.now()-tour.started)/1000):null,duration);
const camera = new T.OrthographicCamera(-1,1,1,-1,.1,55);
camera.position.z=22;
const ray = new T.Raycaster(), scene = new T.Scene(), pivot=new T.Group();
scene.add(pivot);
let renderer, atlas, optics;
const saved = new Map();
const renderSoon = () => { if (!raf) raf=requestAnimationFrame(frame); };

function radius(n){return -.12+n*.019+Math.pow(n*.01,4)*1.58}
function setReveal(amount) {
  reveal=clamp(Math.round(amount),0,100);
  slider.value=String(reveal);
  slider.style.setProperty('--at',reveal+'%');
  slider.setAttribute('aria-valuetext',reveal===0?'Surface':reveal===100?'Fully revealed':reveal+' percent revealed');
  // Keep the opening smooth between the slider’s whole-number ticks.
  const exact=clamp(amount,0,100);
  optics.reveal.value=exact/100;
  optics.aperture.value=radius(exact);
  renderSoon();
}
function setGrowth(amount) {
  // The model keeps the exact amount. Only the slider shows whole steps.
  growth=clamp(amount,0,100);
  const shown=String(Math.round(growth));
  $('age').value=shown;
  $('age').style.setProperty('--at',shown+'%');
  const step=growth<15?0:growth<44?1:growth<60?2:growth<90?3:4;
  if (step!==chapter) {
    chapter=step;
    const lines=[
      'Start under the baby canine. Slide to follow the permanent tooth.',
      'The baby tooth’s root gets shorter, making room for the new crown.',
      'The baby tooth loosens and falls out. The new crown is still below.',
      'The permanent canine emerges. Its root is still developing.',
      'The permanent canine now fills the space. Slide back to reverse.'
    ];
    text('Lower right canine  ·  R to 27','Room','to grow',lines[chapter],'Drag to move through time');
    $('age').setAttribute('aria-valuetext',lines[chapter]);
  }
  target.grow(growth/100);
  renderSoon();
}
function setPosition(amount) { if(view==='grow') setGrowth(amount); else setReveal(amount); }
function crownText(on){
  $('crownView').textContent=on?'Side view':'View crown';
  $('crownView').setAttribute('aria-pressed',String(on));
}
function crown(){
  if(view!=='focus')return;
  const facing=$('crownView').getAttribute('aria-pressed')!=='true';
  const to = facing ? [tooth(choice).arch==='U'?-Math.PI/2:Math.PI/2,0,1.32] :
    [tooth(choice).arch==='U'?-.22:.22,.44,1];
  crownText(facing);
  if (reduced()) [pitch,yaw,zoom]=to;
  else {
    const startYaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
    rotating={at:performance.now(),from:[pitch,startYaw,zoom],to};
  }
  renderSoon();
}
function resetPose(){
  rotating=null;
  crownText(false);
  pitch=0;yaw=0;zoom=1;
  if (isSection()) { pitch=.16; yaw=-.235; }
  if (view==='focus') { pitch=tooth(choice).arch==='U'?-.22:.22; yaw=.44; }
  renderSoon();
}
function text(kicker,a,b,description,hint){
  $('kicker').textContent=kicker;
  const emphasis=document.createElement('em');
  emphasis.textContent=b;
  $('title').replaceChildren(a,document.createElement('br'),emphasis);
  $('description').textContent=description;
  $('gesture').textContent=hint;
  $('status').textContent=kicker+'. '+a+' '+b+'. '+description;
}
function updateCopy(){
  if (view==='grow') {
    chapter=-1;
    setGrowth(growth);
    canvas.setAttribute('aria-label','Canine replacement in five illustrative stages. Use the slider to follow tooth 27.');
  } else if (view==='pair') {
    text('The hidden smile','Beneath','the Gumline',illustration,'Drag to reveal');
    canvas.setAttribute('aria-label','Five lower teeth. The window reveals permanent canine 27 below baby canine R.');
  } else if (view==='mouth') {
    const words={
      primary:['Baby','teeth','Explore the first set of teeth. Choose any crown to see the shape of its roots.'],
      mixed:['Two','generations','Baby and permanent teeth share these arches. Choose any tooth to explore it up close.'],
      permanent:['Permanent','teeth','These arches show the permanent teeth through the second molars. Select a tooth to turn it in the light.']
    };
    text(rows[phase].join(' ').split(' ').length+' teeth shown',...words[phase],'Select a tooth to inspect');
    canvas.setAttribute('aria-label',phase+' dentition. Upper arch above lower arch. Use Tooth lab to select individual teeth.');
  } else {
    const t=tooth(choice);
    const desc={
      incisor:'Follow the thin cutting edge as you turn the tooth from its smooth outer face to the ridges on the inside.',
      canine:'A single pointed cusp meets two sloping edges. Turn the tooth to follow the crown down to its long root.',
      premolar:'Look down at the chewing surface and trace the groove between the cusps.',
      molar:'Tilt the chewing surface towards you. The ridges and grooves between its cusps form a pattern of their own.'
    };
    const name=t.name.split(' ').slice(2).join(' ');
    text(direction(t)+'  ·  '+choice,t.primary?'Baby':'Permanent', name,desc[t.kind],matchMedia('(pointer: coarse)').matches ? 'Drag to rotate' : 'Drag to rotate · Scroll to zoom');
    canvas.setAttribute('aria-label',t.name+' '+choice+'. Arrow keys rotate, plus and minus zoom.');
  }
}
function show(mode,id=choice) {
  if(view!=='focus' && mode==='focus') returnTo=view;
  clearHover();
  view=mode;
  choice=id;
  const key=mode==='mouth'?phase:isSection()?'pair':mode;
  if (view==='focus' && saved.has(key) && saved.get(key).teeth[0].id!==id) {
    dispose(saved.get(key).group);
    saved.delete(key);
  }
  if (!saved.has(key)) {
    const subject=mode==='pair'?pair(optics):mode==='mouth'?mouth(optics,phase):specimen(id,optics);
    subject.box=bounds(subject);
    saved.set(key,subject);
  }
  target=saved.get(key);
  if (body.dataset.ready && view!=='grow' && !reduced()) {
    canvas.animate([{opacity:.18},{opacity:1}],{duration:230,easing:'ease-out'});
    document.querySelector('.intro').animate([{opacity:.35},{opacity:1}],{duration:240});
  }
  if(isSection()){
    target.grow(0);
    optics.aperture.value=view==='grow'?1.12:radius(reveal);
    optics.reveal.value=view==='grow'?.65:reveal/100;
  }
  pivot.clear();
  pivot.add(target.group);
  target.group.position.copy(target.box.center).negate();
  body.dataset.view=view;
  body.dataset.tooth=view==='focus'?choice:'';
  $('teeth').value=id;
  for (const [name,button,tools] of [['pair','pair','lens'],['grow','grow','timeline'],['mouth','whole','ages'],['focus','focus','spin']]) {
    $(button).setAttribute('aria-pressed',String(view===name));
    $(tools).hidden=view!==name;
  }
  for(const btn of $('ages').children) btn.setAttribute('aria-pressed',String(btn.dataset.phase===phase));
  $('resetView').hidden=isSection();
  $('crownView').hidden=view!=='focus';
  canvas.tabIndex=isSection()?-1:0;
  canvas.style.cursor=isSection()?'ew-resize':view==='mouth'?'default':'grab';
  updateCopy();
  resetPose();
  resize();
}
function resize() {
  if (!renderer||!target) return;
  const w=canvas.clientWidth, h=canvas.clientHeight;
  if (!w||!h) return;
  if (stageW!==w || stageH!==h) {
    stageW=w;stageH=h;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2,Math.sqrt(2600000/(w*h))));
    renderer.setSize(w,h,false);
  }
  renderSoon();
}
function fit(){
  const {x,y,z}=target.box.size;
  const phone=stageW<520;
  let scale;
  if (isSection()) scale=Math.min(stageW/(x*(phone?1.08:1.16)),stageH/(y*(phone?1.4:1.33)));
  if (view==='mouth') scale=Math.min(stageW/(x*1.08),stageH/(y*1.09));
  if (view==='focus') {
    const h=Math.hypot(y,z*.7);
    // Fit the widest diagonal as the crown rolls into view, including on phones.
    const across=Math.hypot(x,z)*1.09;
    const limit=stageW/across;
    scale=Math.min(limit,stageH/(h*1.16));
    if (zoom>1 && (playing||rotating||$('crownView').getAttribute('aria-pressed')==='true'))
      scale=Math.min(scale,limit/zoom);
  }
  const cw=stageW/(2*scale*zoom),ch=stageH/(2*scale*zoom);
  Object.assign(camera,{left:-cw,right:cw,top:ch,bottom:-ch});
  camera.updateProjectionMatrix();
  pivot.rotation.set(pitch,yaw,isSection()?-.04:0,view==='focus'?'XYZ':'YXZ');
}
function point(t) {
  const p=t.crown.localToWorld(new T.Vector3(0,t.h*.52,t.d*.47)).project(camera);
  return [(p.x+1)*stageW/2,(1-p.y)*stageH/2];
}
function leader(index,id,t) {
  const button=$(id), g=$('leaders').children[index];
  const [x,y]=point(t);
  const w=button.offsetWidth, h=button.offsetHeight;
  const side=index?1:-1;
  const cx=clamp(x+side*stageW*.246,w/2+5,stageW-w/2-5);
  const cy=clamp(stageH*(index?.936:.075),h/2+6,stageH-h/2-6);
  button.style.left=cx+'px';
  button.style.top=cy+'px';
  const end=cx-side*(w/2-16);
  g.children[0].setAttribute('d',`M${x},${y} L${x+side*Math.min(53,Math.abs(y-cy)*.44)},${cy} H${end}`);
  for (const circle of g.querySelectorAll('circle')){
    circle.setAttribute('cx',x);
    circle.setAttribute('cy',y);
  }
}
function labels(){
  $('pins').hidden=!isSection();
  if (!isSection()) return;
  const babyVisible=view==='pair'||growth<51;
  $('baby').hidden=!babyVisible;
  $('leaders').children[0].style.display=babyVisible?'':'none';
  if(babyVisible) leader(0,'baby',target.baby);
  const open=view==='grow'||reveal>=28;
  $('adult').hidden=!open;
  $('leaders').children[1].style.display=open?'':'none';
  if (open) leader(1,'adult',target.adult);
}
function frame(now) {
  raf=0;
  if (playing) {
    tour.elapsed=Math.min(duration,(now-tour.started)/1000);
    seek(tour.elapsed);
    if (tour.elapsed>=duration) stopTour(true);
    else renderSoon();
  }
  if (rotating) {
    const u=smooth((now-rotating.at)/520);
    [pitch,yaw,zoom]=rotating.to.map((end,i)=>rotating.from[i]*(1-u)+end*u);
    if (u>=1) rotating=null;
    else renderSoon();
  }
  if (!stageW || !stageH || !target) return;
  const light = view==='pair' ? reveal/100 : view==='grow' ? growth/100 : view==='mouth' ? .72 : .96;
  score.reveal(light);
  fit();
  renderer.render(scene,camera);
  labels();
  if (!body.dataset.ready) {
    $('loading').hidden=true;
    body.dataset.ready='true';
    window.__ready=true;
  }
}
function pick(x,y) {
  const rect=canvas.getBoundingClientRect();
  ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
  const hit=ray.intersectObject(pivot,true).find(h=>{
    for(let obj=h.object;obj;obj=obj.parent) if(!obj.visible) return false;
    if (h.object.material.name!=='window') return true;
    const p=h.object.worldToLocal(h.point.clone()), c=optics.center.value;
    return Math.hypot((p.x-c.x)*1.14,(p.y+c.y)*.83)>optics.aperture.value;
  });
  return hit?.object.userData.id;
}
function clearHover(){
  if (!highlight) return;
  highlight.crown.material.uniforms.hover.value=0;
  highlight=null;$('tip').hidden=true;
  renderSoon();
}
function hover(e){
  if (view!=='mouth'||playing||e.pointerType==='touch') return;
  const id=pick(e.clientX,e.clientY);
  if (id!==highlight?.id) {
    clearHover();
    canvas.style.cursor=id?'pointer':'default';
    if (id) {
      highlight=target.teeth.find(t=>t.id===id);
      highlight.crown.material.uniforms.hover.value=.92;
      $('tip').textContent=cap(highlight.name)+' · '+id;
      $('tip').hidden=false;
      renderSoon();
    }
  }
  if (id) {
    const rect=canvas.getBoundingClientRect(), w=$('tip').offsetWidth/2+8;
    $('tip').style.left=clamp(e.clientX-rect.left,w,stageW-w)+'px';
    $('tip').style.top=clamp(e.clientY-rect.top,56,stageH)+'px';
  }
}
function move(value) {
  show('focus',sequence[(sequence.indexOf(choice)+value+sequence.length)%sequence.length]);
}
function rotate(x,y) {
  if(isSection()) return;
  rotating=null;
  if(view==='focus') crownText(false);
  const max=view==='mouth'?.26:Math.PI*.53;
  yaw=view==='mouth'?clamp(x,-.4,.4):x;
  pitch=clamp(y,-max,max);
  renderSoon();
}
function listen(){
  $('home').onclick=()=>{growth=0;phase='mixed';show('pair','19');setReveal(initial)};
  $('pair').onclick=()=>show('pair');
  $('grow').onclick=()=>show('grow');
  $('age').oninput=()=>{cancelTour();setGrowth(+$('age').value)};
  $('early').onclick=()=>setGrowth(0);
  $('late').onclick=()=>setGrowth(100);
  $('whole').onclick=()=>show('mouth');
  $('focus').onclick=()=>show('focus');
  $('baby').onclick=()=>show('focus','R');
  $('adult').onclick=()=>show('focus','27');
  $('prev').onclick=()=>move(-1);
  $('next').onclick=()=>move(1);
  $('teeth').onchange=e=>{cancelTour();show('focus',e.target.value)};
  $('resetView').onclick=resetPose;
  $('crownView').onclick=crown;
  for (const btn of $('ages').children) btn.onclick=()=>{phase=btn.dataset.phase;show('mouth')};
  slider.oninput=()=>{cancelTour();setReveal(+slider.value)};
  $('surface').onclick=()=>setReveal(0);
  $('beneath').onclick=()=>setReveal(100);
  $('tour').onclick=toggleTour;
  $('about').onclick=()=>$('info').showModal();
  $('fullscreen').hidden=!document.fullscreenEnabled;
  $('fullscreen').onclick=async()=>{
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { $('status').textContent='Full screen is unavailable in this browser.'; }
  };
  document.addEventListener('fullscreenchange',()=>{
    const button=$('fullscreen'), full=!!document.fullscreenElement;
    button.querySelector('use').setAttribute('href',full?'#collapse':'#expand');
    button.title=full?'Leave full screen':'Enter full screen';
    button.setAttribute('aria-label',button.title);resize();
  });
  document.addEventListener('click',e=>{if (!e.target.closest('#tour, #info, #music, #fullscreen')) cancelTour()},true);
  canvas.addEventListener('pointerdown',e=>{
    if (e.button!==0||!e.isPrimary) return;
    cancelTour();clearHover();
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,pitch,yaw,amount:view==='grow'?growth:reveal,id:e.pointerId,moved:false};
    if(!isSection()) canvas.style.cursor='grabbing';
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag) return hover(e);
    if(e.pointerId!==drag.id) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved=true;
    if(isSection()) setPosition(drag.amount+dx/stageW*142);
    else rotate(drag.yaw+dx*.009,drag.pitch+dy*.009);
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag||e.pointerId!==drag.id) return;
    const moved=drag.moved;
    drag=null;
    if(!isSection()) canvas.style.cursor=view==='mouth'?'default':'grab';
    if (moved||view==='focus') return;
    const id=pick(e.clientX,e.clientY);
    if (id) show('focus',id); else if (view==='pair') setReveal(reveal>64?0:100);
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null});
  canvas.addEventListener('pointerleave',clearHover);
  canvas.addEventListener('wheel',e=>{
    if(view!=='focus'||e.ctrlKey) return;
    e.preventDefault();cancelTour();rotating=null;
    zoom=clamp(zoom*Math.exp(-.0015*e.deltaY),.65,2.2);renderSoon();
  },{passive:false});
  document.addEventListener('keydown',e=>{
    if($('info').open||e.altKey||e.ctrlKey||e.metaKey) return;
    if(e.key==='Escape'){cancelTour();if(view==='focus')show(returnTo);else show('pair');return}
    if(e.target.matches('select,input')||isSection()) return;
    const d={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,-.15],ArrowDown:[0,.15]}[e.key];
    if(d){e.preventDefault();cancelTour();rotate(yaw+d[0],pitch+d[1])}
    if(view==='focus' && ['+','=','-'].includes(e.key)){cancelTour();zoom=clamp(zoom+(e.key==='-'?-.1:.1),.65,2.2);renderSoon()}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stopTour(false)});
  motion.addEventListener('change',()=>{cancelTour();resetPose()});
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize',resize);
}

function tourLabel(){
  $('tour').querySelector('use').setAttribute('href',playing?'#pause':'#play');
  $('tour').querySelector('span').textContent=playing?'Pause tour':tour.elapsed?'Resume tour':'Play tour';
  $('tour').querySelector('small').textContent='0:'+String(Math.ceil(duration-tour.elapsed)).padStart(2,'0');
  $('tour').setAttribute('aria-pressed',String(playing));
}
function stopTour(done){
  playing=false;
  score.stopTour(done);
  if(done){tour.elapsed=0;tour.part=-1}
  tourLabel();
}
function cancelTour(){if(playing||tour.elapsed) stopTour(true)}
function toggleTour(){
  if(playing) return stopTour(false);
  playing=true;tour.started=performance.now()-tour.elapsed*1000;
  score.startTour();
  tourLabel();renderSoon();
}
// Time is absolute. No autoplay, no unbounded animation loop.
function seek(t){
  const part=t<4?0:t<12?1:t<15?2:t<19?3:4;
  if(tour.part!==part){
    tour.part=part;
    if(part===0||part===4) show('pair');
    if(part===1) {growth=0;show('grow')}
    if(part===2){phase='mixed';show('mouth')}
    if(part===3) show('focus','19');
  }
  const still=reduced();
  if(part===0){
    setReveal(still?(t<2?0:57):57*smooth((t-.35)/3.15));
    if(!still) yaw=-.38+.45*smooth(t/4);
  }
  if(part===1){
    setGrowth(100*growthAt(t,still));
    if(!still) yaw=.07-.42*smooth((t-4)/8);
  }
  if(part===2&&!still) yaw=-.165+.33*smooth((t-12)/3);
  if(part===3&&still&&t>=17){
    pitch=Math.PI/2; yaw=0; zoom=1.32;
    crownText(true);
  }
  if(part===3&&!still){
    pitch=.22+1.28*smooth((t-15)/2.6);
    yaw=.44+.40*smooth((t-15)/4);
    zoom=1+.60*smooth((t-15.9)/2.8);
    crownText(pitch>1.15);
  }
  if(part===4)setReveal(initial);
  tourLabel();
}
async function start(){
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setClearColor(0x000000,0);
  atlas=await new T.TextureLoader().loadAsync(new URL('./dental-relief.png',import.meta.url).href);
  atlas.flipY=false;
  atlas.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);
  optics=newOptics(atlas);
  for (const [label,list] of [['Baby teeth',rows.primary],['Permanent teeth',rows.permanent]]){
    const group=document.createElement('optgroup');group.label=label;
    for (const id of list.join(' ').split(' ')) group.append(new Option(id+' · '+cap(tooth(id).name),id));
    $('teeth').append(group);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();cancelTour();$('loading').hidden=false;$('loading').textContent='Restoring the view…';
  });
  canvas.addEventListener('webglcontextrestored',()=>{$('loading').hidden=true;renderSoon()});
  show('pair');setReveal(initial);listen();tourLabel();
  if(params.has('t'))seek(clamp(Number(params.get('t'))||0,0,duration));
}
start().catch(error=>{
  console.error(error);
  const still = document.createElement('img');
  still.src='./cover.jpg';
  still.alt='A cutaway showing the permanent canine directly beneath the baby tooth.';
  const note = document.createElement('p');
  note.setAttribute('role','alert');
  note.textContent='The interactive view could not load. Check your connection and try a browser with WebGL 2 enabled.';
  const retry=document.createElement('button');
  retry.textContent='Try again';
  retry.onclick=()=>location.reload();
  body.dataset.ready='error';
  body.replaceChildren(still,note,retry);
});
