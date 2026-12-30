import * as T from '../vendor/three.module.min.js';
import {BY_ID, seatAt, toothDims, rootGeometries} from './anatomy.js';
import {sculptCrown} from './crown.js';
import {gingivalArch, palatalVault, archContact} from './ridge.js';
import {material, rootMaterial} from './optics.js';

// Fixed teaching models. Rows run from the viewer's left to right.
// R and 27 occupy the same lower-right canine position at different depths.
export const rows = {
  primary: ['A B C D E F G H I J', 'T S R Q P O N M L K'],
  mixed: ['3 A B C 7 8 9 10 H I J 14', '30 T S R 26 25 24 23 M L K 19'],
  permanent: ['2 3 4 5 6 7 8 9 10 11 12 13 14 15', '31 30 29 28 27 26 25 24 23 22 21 20 19 18']
};
export const sequence = [...rows.primary,...rows.permanent].join(' ').split(' ');
export const tooth = id => BY_ID[id];
const V = T.Vector3;
function makeTooth(id, optics, mode, developing = false) {
  const t = tooth(id), D = toothDims(t);
  const {w,d,h} = D, ms = t.side * (t.arch === 'U' ? 1 : -1);
  const group = new T.Group(), inner = new T.Group(), body = new T.Group();
  group.add(inner);
  inner.add(body);
  if (t.arch === 'U') inner.rotation.z = Math.PI;
  body.position.y = -h;
  const geo = sculptCrown(T, t.kind, t.arch, w, d, h, ms, D);
  const crown = new T.Mesh(geo, material(optics, h, developing ? 'successor' : 'enamel'));
  body.add(crown);
  crown.userData.id = id;
  if (mode !== 'mouth') {
    // Partial roots and vertical spacing in the cutaway are diagrammatic.
    const relative = developing ? .23 : (mode === 'pair' && t.primary ? .56 : 1);
    const cementum = rootMaterial(optics, id, mode, developing);
    for (const g of rootGeometries(t,D,ms,D.root*relative,true)) {
      const root = new T.Mesh(g,cementum);
      root.userData.id = id;
      body.add(root);
    }
  }
  return {...t, ...D, group, inner, body, crown};
}

function makeArch(ids, mode, optics, frame) {
  const arch = tooth(ids[0]).arch, group = new T.Group();
  const ridge = [], teeth = ids.map(id=>makeTooth(id,optics,mode));
  const byDistance = [...teeth].sort((a,b)=>a.slot-b.slot);
  const cursor = new Map();
  for (const t of byDistance) {
    const s = (cursor.get(t.side) ?? -.025*t.W) + .5*t.W;
    cursor.set(t.side,s+.5*t.W+(t.slot<3 ? -.012 : .03));
    const seat = frame(t,s);
    t.group.position.set(seat.x,0,seat.z);
    t.group.rotation.y = seat.theta;
    group.add(t.group);
    t.s = t.side*s;
    ridge.push({s:t.s, w:t.W, h:t.h, cej:t.cej[0], radius:t.d*t.neck[1]*.5,
      zenith:arch==='U' && t.slot===1 ? t.side*.085 : 0, present:true,
      base:mode==='pair' ? 2.96 : undefined});
  }
  const tissue = [gingivalArch(T,arch,ridge,frame)];
  if (mode==='pair') {
    // A second contour for the gum when the taller crown has emerged.
    // The two ridges share a parametric grid, including the marginal scallop.
    const a=toothDims(tooth('27'));
    const grown=gingivalArch(T,arch,ridge.map(seat=>seat.s===teeth[2].s ?
      {...seat,h:a.h,cej:a.cej[0],radius:a.d*a.neck[1]*.5,w:a.W}:seat),frame);
    tissue[0].setAttribute('grown',grown.attributes.position);
    tissue[0].setAttribute('grownNormal',grown.attributes.normal);
    grown.dispose();
  }
  if (arch==='U') tissue.push(palatalVault(T,ridge,frame));
  archContact(T,teeth,tissue);
  for (const g of tissue) {
    const gum = new T.Mesh(g,material(optics,1,mode==='pair'?'window':'gum'));
    gum.renderOrder=5;
    group.add(gum);
  }
  for (let i=0;i<teeth.length;i++) {
    const t = teeth[i], dir=arch==='U'?-1:1;
    t.crown.material.uniforms.surround.value.set(2/t.w,teeth[i-dir]?1:0,teeth[i+dir]?1:0,1);
  }
  return {group,teeth};
}

// Open the curvature a little for a frontal five-tooth section. The local frame
// follows the length of an arc, so the anterior end can't bunch up under rotation.
function sectionFrame(t,s) {
  const radius=4.6;
  const angle=(t.side*s+1.5)/radius;
  return {x:radius*Math.sin(angle),z:radius*(Math.cos(angle)-1),
    theta:angle,n:new T.Vector2(Math.sin(angle),Math.cos(angle))};
}
export function pair(optics) {
  const {group,teeth} = makeArch(['T','S','R','26','25'],'pair',optics,sectionFrame);
  const baby = teeth[2];
  for (const [i,id,y] of [[0,'29',1.32],[1,'28',1.33],[2,'27',1.41]]) {
    const next = makeTooth(id,optics,'pair',true);
    next.group.position.copy(teeth[i].group.position);
    next.group.position.y=-y;
    next.group.position.z-=.045;
    next.group.rotation.y=teeth[i].group.rotation.y;
    group.add(next.group);
    teeth.push(next);
  }
  const adult = teeth.at(-1);
  adult.crown.material.uniforms.mainTooth.value=1;
  optics.center.value.x=baby.group.position.x;
  const bases = teeth.map(t=>t.group.position.clone());
  const shedding = baby.body.children;
  // Only the portion below the cervical line changes length. Scaling the
  // whole root would push its upper edge through the side of the enamel.
  function changingRoot(t) {
    const g=t.body.children[1].geometry;
    const points=g.attributes.position;
    const original=points.array.slice();
    let previous=1;
    return scale=>{
      if (previous===scale) return;
      previous=scale;
      for(let i=0;i<points.count;i++) {
        const y=original[3*i+1];
        points.setY(i, y<0?y*scale:y);
      }
      points.needsUpdate=true;
      g.computeVertexNormals();
      g.computeBoundingSphere();
    };
  }
  const resorb=changingRoot(baby), extend=changingRoot(adult);
  for (const mesh of shedding) {
    mesh.material.transparent=true;
    mesh.renderOrder=2;
  }
  // Scrub both directions without accumulating changes to a mesh. The two
  // crowns stay distinct. Only root length, position and the gum profile vary.
  function grow(t) {
    const ease = x=>T.MathUtils.smoothstep(x,0,1);
    const shorten=ease(t/.48), depart=ease((t-.43)/.14), arrive=ease((t-.50)/.42);
    const width=ease((t-.27)/.58);
    optics.emergence.value=arrive;
    optics.room.value=width;
    for(const [i,tooth] of teeth.entries()) {
      if (tooth===adult || tooth===baby) continue;
      tooth.group.position.x=bases[i].x + (bases[i].x<bases[2].x ? -.07:.07)*width;
    }
    baby.group.position.y=depart*.16;
    baby.group.rotation.z=-depart*.19;
    baby.group.visible=depart<1;
    for(const mesh of shedding) mesh.material.uniforms.visibility.value=1-depart;
    resorb(1-.94*shorten);
    adult.group.position.y=-1.41+.61*shorten+.8*arrive;
    adult.group.position.z=bases.at(-1).z+.045*arrive;
    extend(1+1.14*shorten+1.51*ease((t-.52)/.48));
  }
  return {group,teeth,baby,adult,grow};
}
export function mouth(optics,phase) {
  // One fade for both arches. Keep depth writes on so the crowns behind
  // the palate never shine through it as the mouth recedes.
  const archOpacity={value:1};
  const group=new T.Group(), teeth=[];
  for (const line of rows[phase]) {
    const arch = makeArch(line.split(' '),'mouth',{...optics,archOpacity},seatAt);
    const sign = arch.teeth[0].arch==='U' ? 1 : -1;
    arch.group.rotation.x = -sign*1.24;
    // Place the posterior ends on opposite sides of a narrow air gap.
    const box=new T.Box3().setFromObject(arch.group);
    arch.group.position.y = sign*.085 - (sign>0 ? box.min.y : box.max.y);
    group.add(arch.group);
    teeth.push(...arch.teeth);
  }
  return {group,teeth,archOpacity};
}
export function specimen(id,optics) {
  const t=makeTooth(id,optics,'focus');
  return {group:t.group,teeth:[t]};
}
export function bounds(subject) {
  const box=new T.Box3().setFromObject(subject.group,true);
  return {center:box.getCenter(new V()),size:box.getSize(new V())};
}
export function dispose(group) {
  group.traverse(object=>{
    if (object.isMesh) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
}
