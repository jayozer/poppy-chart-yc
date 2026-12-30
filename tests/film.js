// A portrait cut of the actual exhibit. Sample every camera, caption and mesh
// at the same absolute time so a slow software renderer never drops a frame.
import * as T from '../vendor/three.module.min.js';
import {bounds, mouth, pair, specimen} from '../src/model.js';
import {newOptics} from '../src/optics.js';
import {lift} from '../src/lift.js';
import {filmMap} from './film-map.js';
import {growthAt} from '../src/timeline.js';

const W=1080, H=1350, cx=W/2, cy=751, stageH=900;
const canvas=document.createElement('canvas');
canvas.width=W;
canvas.height=H;
const ctx=canvas.getContext('2d',{alpha:false});
ctx.textAlign='center';
ctx.imageSmoothingQuality='high';
const ivory='#fff9e9', gold='#ebdcbc', mint='#ade9da';
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
renderer.setPixelRatio(1.5);
renderer.setSize(W,stageH,false);
renderer.setClearColor(0,0);
const camera=new T.OrthographicCamera(-1,1,1,-1,.1,55);
camera.position.z=22;
const scene=new T.Scene(), pivot=new T.Group();
scene.add(pivot);
const flower=new Image();
flower.src='../src/poppy-kids.webp';
const atlas=await new T.TextureLoader().loadAsync('../src/dental-relief.png');
await flower.decode();
atlas.flipY=false;
atlas.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
const optics=newOptics(atlas);
const section=pair(optics), arches=mouth(optics,'permanent');
const molar=specimen('19',optics), adult=specimen('27',optics);
const maps={'19':await filmMap('19','permanent'),'27':await filmMap('27','permanent')};
for (const subject of [section,arches,molar,adult]) {
  subject.box=bounds(subject);
  subject.group.position.copy(subject.box.center).negate();
  pivot.add(subject.group);
}

// A softly lit cyclorama with a fixed dither, so the gradient stays still.
const paper=document.createElement('canvas');
paper.width=W;
paper.height=H;
const bg=paper.getContext('2d');
const light=bg.createRadialGradient(650,657,30,560,630,785);
light.addColorStop(0,'#386566');
light.addColorStop(.51,'#183c42');
light.addColorStop(1,'#06171c');
bg.fillStyle=light;
bg.fillRect(0,0,W,H);
const grain=bg.getImageData(0,0,W,H);
let seed=17;
for(let i=0;i<grain.data.length;i+=4) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=(seed>>>29)-3;
  for(let k=0;k<3;k++) grain.data[i+k]+=noise;
}
bg.putImageData(grain,0,0);

function layer(alpha,draw) {
  if (alpha<=0) return;
  ctx.save();
  ctx.globalAlpha*=alpha;
  draw();
  ctx.restore();
}
function render(world,{scale,x:dx,y:dy}) {
  Object.assign(camera,{left:(-cx-dx)/scale,right:(cx-dx)/scale,
    top:(stageH/2+dy)/scale,bottom:(-stageH/2+dy)/scale});
  camera.updateProjectionMatrix();
  renderer.render(world,camera);
  ctx.drawImage(renderer.domElement,0,cy-stageH/2,W,stageH);
}
const revealAt=t=>23+26*smooth(t,-.15,2.84);
function canine(t) {
  const reveal=revealAt(t);
  const progress=growthAt(t);
  const close=smooth(t,2.9,6.3)-smooth(t,9.9,11.97);
  section.grow(progress);
  optics.aperture.value=-.12+reveal*.019+Math.pow(reveal*.01,4)*1.58;
  optics.reveal.value=reveal*.01;
  const yaw=-.46+.48*smooth(t,-.6,5.6)-.34*smooth(t,6,12.4);
  solo(section,pose(205+9*smooth(t,0,3.4)+19*close,.21-.13*close,yaw,-.065+.06*close,-close*7,0,'YXZ'));
}
// Explore uses the permanent arch so the canine that just grew in is
// still there when we return it to the lower right quadrant.
const outFrom=13.35, outTo=14.3, swap=16.36, backFrom=17.86, backTo=18.82;
const nearX=-178;
const pose=(scale,pitch,yaw,roll,x=0,y=0,order='XYZ')=>({
  scale, x, y, rotation:new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,order))
});
function wide(t) {
  const u=smooth(t,11.45,outFrom), v=smooth(t,backTo,20.6);
  return pose((763-11*u+22*v)/arches.box.size.y,-.07+.08*u+.05*v,-.32+.34*u-.21*v,.04*(1-u)-.03*v);
}
function close(subject,t) {
  if (subject===adult) {
    const turn=smooth(t,swap-.25,backFrom);
    return pose(727/adult.box.size.y,.27-.13*turn,-.69+1.14*turn,-.09+.15*turn,nearX);
  }
  const u=smooth(t,outTo,15.95);
  const {x,y,z}=molar.box.size;
  const scale=718/Math.hypot(y,z*.7);
  const shot=pose(T.MathUtils.lerp(scale,574/Math.max(x,z),u),
    .19+1.36*u,.13+.81*smooth(t,outTo,swap+.45),-.05+.11*u,nearX);
  // Frame the actual rotated outline. The crown and roots have very different
  // centres in projection as the chewing surface turns towards the camera.
  pivot.quaternion.copy(shot.rotation);
  pivot.updateMatrixWorld();
  const box=new T.Box3().setFromObject(subject.group,true);
  const size=box.getSize(new T.Vector3()), center=box.getCenter(new T.Vector3());
  shot.scale=Math.min(shot.scale,740/size.y,595/size.x);
  shot.x-=center.x*shot.scale;
  shot.y+=center.y*shot.scale;
  return shot;
}
function solo(subject,shot) {
  for (const child of pivot.children) child.visible=child===subject.group;
  pivot.quaternion.copy(shot.rotation);
  render(scene,shot);
}
function travel(subject,t,from,to,reverse) {
  const span=(t-from)/(to-from);
  const wideShot=wide(reverse?to:from);
  const detail=close(subject,reverse?from:to);
  subject.group.visible=arches.group.visible=true;
  const flight=lift(arches,subject,wideShot,detail);
  try {
    const shot=flight.sample(reverse?1-span:span);
    render(flight.scene,shot);
  } finally {
    flight.restore();
    pivot.add(arches.group,subject.group);
  }
}
function ring(x,y,r,t) {
  if(t<=0||t>=1) return;
  const u=1-(1-t)**2;
  layer(Math.sin(t*Math.PI),()=>{
    ctx.beginPath();
    ctx.arc(x,y,r*(.45+u),0,Math.PI*2);
    ctx.lineWidth=5-2*u;
    ctx.shadowColor='#ffb640';
    ctx.shadowBlur=12;
    ctx.strokeStyle=ivory;
    ctx.stroke();
  });
}
function jaw(t) {
  // Project the cue onto the selected crown throughout the camera move.
  const before=t<outFrom;
  const target=arches.teeth.find(seat=>seat.id===(before?'19':'27'));
  const glow=target.crown.material.uniforms.hover;
  glow.value=1.6*(before?smooth(t,12.42,12.92):1-smooth(t,19.25,19.94));
  solo(arches,wide(t));
  const p=target.crown.localToWorld(new T.Vector3(0,target.h*.77,0)).project(camera);
  ring(cx+p.x*cx,cy-p.y*stageH/2,before?46:34,before?(t-12.64)/.71:(t-backTo)/.77);
  glow.value=0;
}
function locator(t) {
  const x=851,y=714,w=352,h=1.12*w;
  const active=t<swap?'19':'27';
  const map=maps[active];
  ctx.drawImage(map.image,x-w/2,y-h/2,w,h);
  ctx.font='62px Georgia, serif';
  ctx.fillStyle='#ffe0a7';
  ctx.fillText(active,x,y+20);
  ctx.font='500 35px "Helvetica Neue", Arial, sans-serif';
  ctx.fillStyle=ivory;
  ctx.fillText(active==='19'?'First molar':'Canine',x,971);
  const [u,v]=map.point('27');
  ring(x+(u-.5)*w,y+(v-.5)*h,28,(t-16.02)/.72);
}
function explore(t) {
  if(t<outFrom||t>=backTo) jaw(t);
  else if(t<outTo) travel(molar,t,outFrom,outTo,false);
  else if(t>=backFrom) travel(adult,t,backFrom,backTo,true);
  else if(t<swap) solo(molar,close(molar,t));
  else {
    // Match Explore’s quick fade-in on a map selection. Each frame shows
    // only the tooth named on the map, even when the film is paused.
    const u=Math.min(1,(t-swap)/.19);
    layer(1-.58*(1-u)**2,()=>solo(adult,close(adult,t)));
  }
  layer(smooth(t,13.9,14.28)-smooth(t,17.93,18.25),()=>locator(t));
}
function title(first,second,offset) {
  ctx.letterSpacing='-4px';
  ctx.font='100px Georgia, serif';
  ctx.fillStyle=ivory;
  ctx.fillText(first,cx,208+offset);
  ctx.font='italic 104px Georgia, serif';
  ctx.fillStyle=gold;
  ctx.fillText(second,cx,312+offset);
}
function line(x1,y1,x2,y2,color,width) {
  ctx.beginPath();
  ctx.moveTo(x1,y1);
  ctx.lineTo(x2,y2);
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.stroke();
}
function track(left,right,amount) {
  const y=1220;
  ctx.fillStyle='#deeeea';
  ctx.font='500 34px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign='right';
  ctx.fillText(left,251,y+12);
  ctx.textAlign='left';
  ctx.fillText(right,W-251,y+12);
  line(296,y,784,y,'#94b4b3',2);
  for(let i=0;i<=40;i++){
    const x=296+i*12.2, h=i%5===0?16:10;
    line(x,y-h,x,y+h,'#b9dfd77d',1.6);
  }
  const x=296+488*amount;
  line(296,y,x,y,mint,4);
  for(const [r,color] of [[32,'#a5ebdf44'],[21,ivory]]) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;
    ctx.fill();
  }
}
function type(t) {
  ctx.drawImage(flower,cx-45,29,90,90);
  for(const [a,b,first,second] of [
    [-1,3.97,'Where’s my','grown-up tooth?'],
    [3.97,6.16,'The baby tooth’s','root shortens.'],
    [6.16,8.65,'The baby tooth','comes loose.'],
    [8.65,12,'The new tooth','takes its place.'],
    [12,21,'Beneath','the Gumline']
  ]) {
    const enter=smooth(t,a-.04,a+.22), exit=smooth(t,b-.22,b+.04);
    layer(enter*(1-exit),()=>title(first,second,18*(1-enter-exit)));
  }
  layer(1-smooth(t,3.72,3.99),()=>track('Surface','Beneath',revealAt(t)/100));
  layer(smooth(t,3.99,4.24)-smooth(t,11.75,12),()=>track('Baby','Permanent',growthAt(t)));
  layer(smooth(t,12,12.35),()=>{
    ctx.font='500 42px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle=ivory;
    layer(1-smooth(t,14.08,14.3),()=>ctx.fillText('Tap any tooth',cx,1216));
    layer(smooth(t,14.3,14.55),()=>ctx.fillText('Explore in 3D',cx,1216));
    ctx.font='32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle=mint;
    ctx.fillText('jayozer.github.io/poppy-chart-yc',cx,1270);
  });
}
export function drawFrame(t) {
  if (renderer.getContext().isContextLost()) throw Error('Lost WebGL context');
  ctx.drawImage(paper,0,0);
  const a=smooth(t,11.82,12.18);
  layer(1-a,()=>canine(t));
  layer(a,()=>explore(t));
  type(t);
  return canvas.toDataURL('image/jpeg',.951);
}
