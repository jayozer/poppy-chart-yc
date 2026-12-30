import {Euler,Quaternion} from '../vendor/three.module.min.js';
import {lift} from '../src/lift.js';
import assert from 'node:assert/strict';
import {pair,mouth,specimen,bounds,dispose,sequence} from '../src/model.js';
import {newOptics} from '../src/optics.js';
import {growthAt} from '../src/timeline.js';
const near=(a,b,by=1e-9)=>assert.ok(Math.abs(a-b)<by,`${a} is not ${b}`);
for (const [t,amount] of [[0,0],[4,0],[6.1,.43],[7.3,.5],[8.5,.57],[11.6,1],[12,1],[20,1]]) near(growthAt(t),amount);
assert.equal(growthAt(11.6),1);
// It only moves forward, and no frame jumps, including where the pieces meet.
for (let i=1;i<=2000;i++) {
  const step=growthAt(i/100)-growthAt((i-1)/100);
  assert.ok(step>=0 && step<.0035,`Growth moved ${step} at ${i/100}s`);
}
// The baby canine leaves at one steady pace for 2.4 seconds.
const pace=t=>(growthAt(t+1e-4)-growthAt(t-1e-4))/2e-4;
for (const t of [6.1,6.7,7.3,7.9,8.5]) near(pace(t),.14/2.4,1e-3);
for (const t of [4,11.6]) near(pace(t),0,1e-3);
const poses=[];
for (let i=0;i<=2000;i++) {
  const pose=growthAt(i/100,true);
  if (pose!==poses.at(-1)) poses.push(pose);
}
assert.deepEqual(poses,[0,.24,.48,.72,1]);
assert.equal(growthAt(6.1,true),growthAt(8.49,true));
let count=0;
const opts=newOptics(null);
function verify(subject, n) {
  const {center,size} = bounds(subject);
  assert.equal(subject.teeth.length,n);
  assert.deepEqual(new Set(subject.teeth.map(t=>t.id)).size,n);
  assert.ok([...center,...size].every(Number.isFinite));
  assert.ok(size.x>0 && size.y>0 && size.z>0);
  subject.group.traverse(o=>{
    if (!o.isMesh) return;
    for (const a of Object.values(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
    const verts = o.geometry.attributes.position.count;
    assert.ok(o.geometry.index.array.every(i=>i<verts));
  });
  console.log(n,center.toArray().map(v=>v.toFixed(2)),size.toArray().map(v=>v.toFixed(2)));
  dispose(subject.group);
  count++;
}
const section=pair(opts);
assert.equal(section.baby.id,'R');
assert.equal(section.adult.id,'27');
assert.equal(section.adult.group.position.x,section.baby.group.position.x);
assert.ok(section.adult.group.position.y < section.baby.group.position.y);
const roots = [section.baby,section.adult].map(t=>t.body.children[1].geometry.attributes.position);
const baseline = roots.map(pos=>pos.array.slice());
for(const t of [.25,.52,.85,1,0]){
  section.grow(t);
  for (const [i,pos] of roots.entries()){
    for (let y=1;y<pos.array.length;y+=3){
      assert.ok(Number.isFinite(pos.array[y]));
      if (!t || baseline[i][y]>=0) assert.equal(pos.array[y],baseline[i][y]);
      else if(i===0) assert.ok(pos.array[y]>=baseline[i][y]);
      else assert.ok(pos.array[y]<=baseline[i][y]);
    }
  }
}
// The timeline and the model agree about when the baby canine is on its way out.
for (const [t,there] of [[6.1,true],[8.4,true],[8.6,false],[4,true]]) {
  section.grow(growthAt(t));
  assert.equal(section.baby.group.visible,there,`Baby canine at ${t}s`);
}
assert.equal(section.baby.group.position.y,0);
verify(section,8);
// Lifting from a rotated mouth and putting the tooth back must reproduce
// the exact seat, even after the user freely rotates a full-root specimen.
let moves=0;
const wide={rotation:new Quaternion().setFromEuler(new Euler(.17,-.33,0,'YXZ')),scale:62};
const close={rotation:new Quaternion().setFromEuler(new Euler(1.1,2.4,0)),scale:243,x:-88,y:0};
for (const [phase,n] of [['primary',20],['mixed',24],['permanent',28]]) {
  const arch=mouth(opts,phase);
  arch.group.position.copy(bounds(arch).center).negate();
  for(const tooth of arch.teeth) {
    const detail=specimen(tooth.id,opts);
    detail.box=bounds(detail);
    const path=lift(arch,detail,wide,close);
    for(const t of [0,.28,.5,1,.5,.28,0]) {
      const shot=path.sample(t);
      path.scene.updateMatrixWorld();
      assert.ok(shot.scale>=wide.scale-1e-8 && shot.scale<=close.scale+1e-8);
      assert.equal(tooth.group.visible,false);
      assert.ok(detail.group.matrixWorld.elements.every(Number.isFinite));
      if(t===0) {
        const seat=tooth.crown.matrixWorld.elements;
        detail.teeth[0].crown.matrixWorld.elements.forEach((v,i)=>near(v,seat[i]));
      }
      if(t===1) {
        near(detail.box.center.clone().applyMatrix4(detail.group.matrixWorld).length(),0);
        near(arch.archOpacity.value,0);
      }
    }
    path.sample(.38); // An interruption cannot leave holes or a faded mouth.
    path.restore();
    assert.equal(tooth.group.visible,true);
    assert.equal(arch.archOpacity.value,1);
    assert.equal(detail.group.quaternion.w,1);
    dispose(detail.group);
    moves++;
  }
  verify(arch,n);
}
console.log(moves,'placements checked');
assert.equal(sequence.length,48);
for (const id of sequence) verify(specimen(id,opts),1);
console.log(count,'models checked');
