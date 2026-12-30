import assert from 'node:assert/strict';
import {pair,mouth,specimen,bounds,dispose,sequence} from '../src/model.js';
import {newOptics} from '../src/optics.js';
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
verify(section,8);
for (const [phase,n] of [['primary',20],['mixed',24],['permanent',28]]) verify(mouth(opts,phase),n);
assert.equal(sequence.length,48);
for (const id of sequence) verify(specimen(id,opts),1);
console.log(count,'models checked');
