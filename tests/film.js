// A portrait cut of the actual exhibit. Sample every camera, caption and mesh
// at the same absolute time so a slow software renderer never drops a frame.
import * as T from '../vendor/three.module.min.js';
import {bounds, mouth, pair, specimen} from '../src/model.js';
import {newOptics} from '../src/optics.js';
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
const section=pair(optics), arches=mouth(optics,'mixed'), molar=specimen('19',optics);
for (const subject of [section,arches,molar]) {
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
function model(subject,scale,pitch,yaw,roll=0,dx=0,dy=0) {
  for (const child of pivot.children) child.visible=(child===subject.group);
  pivot.rotation.set(pitch,yaw,roll,subject===molar?'XYZ':'YXZ');
  // Keep the roots and the chewing surface in frame throughout the pitch.
  if (subject===molar) {
    pivot.updateMatrixWorld();
    const box=new T.Box3().setFromObject(molar.group,true);
    const {x,y}=box.getCenter(new T.Vector3());
    const size=box.getSize(new T.Vector3());
    scale=Math.min(scale,745/size.y,830/size.x);
    dx=-x*scale;
    dy=y*scale;
  }
  Object.assign(camera,{left:(-cx-dx)/scale,right:(cx-dx)/scale,
    top:(stageH/2+dy)/scale,bottom:(-stageH/2+dy)/scale});
  camera.updateProjectionMatrix();
  renderer.render(scene,camera);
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
  model(section,205+9*smooth(t,0,3.4)+19*close,.21-.13*close,yaw,-.065+.06*close,-close*7);
}
function arch(t) {
  const u=smooth(t,11.35,15.6);
  model(arches,(778-36*u)/arches.box.size.y,-.09+.18*u,-.44+.88*u,.045-.09*u);
}
function detail(t) {
  const u=smooth(t,14.6,17.32);
  const {x,y,z}=molar.box.size;
  const scale=695/Math.hypot(y,z*.7);
  model(molar,scale+(653/Math.max(x,z)-scale)*u,.24+1.27*u,.23+.71*smooth(t,14.42,17.76));
}
function end(t) {
  section.grow(0);
  optics.aperture.value=.914;
  optics.reveal.value=.47;
  const u=smooth(t,16.9,20.8);
  model(section,232-16*u,.16,-.09-.31*u,-.045);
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
    ctx.fillText('Explore in 3D',cx,1216);
    ctx.font='32px "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle=mint;
    ctx.fillText('jayozer.github.io/poppy-chart-yc',cx,1270);
  });
}
export function drawFrame(t) {
  if (renderer.getContext().isContextLost()) throw Error('Lost WebGL context');
  ctx.drawImage(paper,0,0);
  const a=smooth(t,11.82,12.18), b=smooth(t,14.81,15.19), c=smooth(t,17.32,17.68);
  layer(1-a,()=>canine(t));
  layer(a-b,()=>arch(t));
  layer(b-c,()=>detail(t));
  layer(c,()=>end(t));
  type(t);
  return canvas.toDataURL('image/jpeg',.951);
}
