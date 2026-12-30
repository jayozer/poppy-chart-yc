const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const mix = (a, b, t) => a + t * (b - a);
const ease = x => (x = clamp(x, 0, 1), x*x*(3-2*x));
const bell = x => Math.exp(-x*x);

// Smoothly vary ridge width and height along the dental arcade. One tooth with two recorded
// generations shares its seat with its successor. Those half-size drawings should not
// make the surrounding alveolar ridge collapse. Missing teeth leave a rounded, unmarked span.
function section(s, seats) {
  let radius = 0, root = 0, sum = 0, centre = 0, tooth = 0, papilla = 0, curve = 0, zenith = 0;
  for (const item of seats) {
    const delta = Math.abs(item.s - s), q = delta / item.w;
    if (delta > 2) continue;
    const k = bell(delta / (.6*item.w+.14));
    sum += k;
    radius += item.radius*k;
    root += item.h*k;
    curve += item.cej*k;
    if (item.present) {
      centre = Math.max(centre, bell(2.75*q));
      // A subtle distal shift for permanent upper centrals and canines.
      // Fade before the interproximal peak, shared by both neighbours.
      if (item.zenith && q < .46) {
        const u = (s-item.s)/item.w;
        zenith += .052*item.h*(bell((u-item.zenith)/.27)-bell(u/.27))*(1-ease((q-.31)/.15));
      }
      tooth = Math.max(tooth, 1-ease((q-.44)/.29));
      // The papilla is high only between neighbouring, visible crowns. Leave a flatter
      // shoulder at a terminal or an empty place, without forming an open socket.
      const side = s < item.s ? item.left : item.right;
      const contact = side?.present && Math.abs(side.s-item.s) < .65*(item.w+side.w);
      // A lateral incisor and its central neighbour have different
      // widths. Centre the peak on the space between their contact
      // points. Both seats then describe exactly the same papilla.
      const seam = contact ? (side.s*item.w + item.s*side.w)/(item.w+side.w) : s;
      const ridge = contact ? bell((s-seam)/(.116*(item.w+side.w))) : .35*bell((q-.42)/.19);
      papilla = Math.max(papilla, ridge);
    }
  }
  const a = root/sum, r = radius/sum, lift = curve/sum;
  const soft = 1 - tooth;
  const anterior = ease((lift-.105)/.17);
  const margin = a*(.878-(.151+.035*anterior)*papilla) - papilla*(.032+lift*.44) + .025*soft;
  const socket = r*(.91 - .167*papilla - .22*soft) + .016;
  const body = r + .144 + .062*centre - .038*papilla - .038*soft;
  const apical = seats[0].base ?? a + .59;
  // Section points are (distance from arch, distance away from bite, occlusion, mucosa, warmth).
  // The rolled margin meets a shallow free gingival groove before merging into attached tissue.
  const points = [[0, margin+.105*tooth, .53+.35*soft, 0, .42]];
  const half = (outer) => {
    const side = outer ? 1 : -1, roll = socket * (outer ? 1 : .96);
    const rim = margin + (outer ? zenith : .044);
    const b = body*(outer ? 1 : .97);
    const frenum = outer ? bell(s/.109)*.035 : 0;
    const f = (x, y, shade, mucosa, blush) => [side*x, y, shade, mucosa, blush];
    return [
      f(.65*roll, rim+.062*tooth, .50+.38*soft, 0, .7),
      f(roll-.008, rim+.016*tooth, .48+.41*soft, .015, .58),
      f(roll+.030, rim-.008*tooth, .82, 0, .38),
      f(roll+.063, rim+.022, 1.01, 0, .12),
      f(mix(roll,b,.54), rim+.069, 1.03, 0, .04),
      f(mix(roll,b,.61), rim+.116, .865, .04, .23),
      f(b-.014+frenum*.22, mix(rim,apical,.4), .96, .04, .04),
      f(b+.012+frenum, mix(rim,apical,.61), .98, .17, .09),
      f(b+.008+frenum*1.8, mix(rim,apical,.76), .85, .53, .34),
      f(b-.049+frenum*2.1, mix(rim,apical,.91), .68, .89, .46),
      f(.74*b, apical-.003, .50, 1, .48),
      f(.42*b, apical+.031, .4, 1, .56)
    ];
  };
  points.push(...half(true), [0,apical+.04,.38,1,.6], ...half(false).reverse());
  return { points, mid: mix(a,apical,.27), centre, tooth };
}

function tissueColour(shade, mucosa, blush, x, y, z) {
  // Linear RGB. Small, deterministic colour changes follow the tissue, never the camera
  // or the viewer. The deeper mobile tissue is redder than attached gingiva.
  const hue = Math.sin(x*7.4+z*2.72+y*3.71) * .024 + Math.cos(x*14.1-z*9.7+y*3.9)*.010;
  return [(.625-.248*mucosa+blush*.062+hue)*shade,
          (.207-.128*mucosa-.083*blush+hue*.77)*shade,
          (.216-.138*mucosa-.057*blush+hue*.62)*shade];
}

// A single continuous, capped arch, not separate rings around each tooth. The U and L groups
// rotate it together with their crowns. No selectable IDs or clinical surfaces on this mesh.
export function gingivalArch(THREE, arch, input, seatAt) {
  const seats = input.map(p => ({...p})).sort((a,b) => a.s-b.s);
  for (let i = 0; i < seats.length; ++i) {
    seats[i].left = seats[i-1];
    seats[i].right = seats[i+1];
  }
  const first = seats[0], last = seats[seats.length-1];
  const start = first.s - .42*first.w, end = last.s + .42*last.w;
  const edges = 16, slices = Math.ceil((end-start)*37);
  const around = 26*2, faceCount = (slices+edges*2-1)*around*2;
  const vertexCount = (slices+edges*2-1)*around + 2;
  if (vertexCount>65535) throw new RangeError("Gingival mesh exceeds its index space");
  const pos = new Float32Array(3*vertexCount), col = new Float32Array(3*vertexCount);
  const index = new Uint16Array(faceCount*3);
  let n = 0, tri = 0;
  const sign = arch === 'U' ? 1 : -1;
  const write = (x, y, z, shade, mucosa, blush) => {
    pos.set([x,y,z],n*3);
    col.set(tissueColour(shade,mucosa,blush,x,y,z),n++*3);
  };
  // Each terminal pad rolls around the last distal margin without a flat cut face.
  for (let i = -edges; i <= slices+edges; ++i) {
    const cap = i < 0 ? i/edges : i > slices ? (i-slices)/edges : 0;
    const arc = mix(start,end,clamp(i/slices,0,1));
    const s = arc + Math.sin(cap*Math.PI/2)*.45, radius = Math.cos(cap*Math.PI/2);
    const frame = seatAt({arch, side:s<0?-1:1}, Math.abs(s));
    const {points,mid} = section(arc,seats);
    if (Math.abs(cap) === 1) { write(frame.x, sign*mid, frame.z, .76,.2,.06); continue; }
    const project = ([b,a,shade,mucosa,blush]) => {
      const undulation = .003*Math.cos(17*s + 6*a) + .004*Math.sin(9*s-3*b) + .0018*Math.sin(29*s+5*b);
      const bulge = (b+undulation)*radius;
      const y = sign*(mix(mid,a,radius)+undulation*radius);
      write(frame.x+frame.n.x*bulge, y, frame.z+frame.n.y*bulge,
        mix(.76,shade,radius),mix(.2,mucosa,radius),mix(.06,blush,radius));
    };
    for (let j=0; j<points.length; ++j) {
      const N=points.length, a=points[(j+N-1)%N], b=points[j], c=points[(j+1)%N], d=points[(j+2)%N];
      project(b);
      project(b.map((v,k) => (9*(v+c[k])-a[k]-d[k])/16)); // periodic cubic midpoint
    }
  }
  const triangle = (a,b,c) => { index[tri++] = a; index[tri++] = sign>0?b:c; index[tri++] = sign>0?c:b; };
  const final = n-1-around;
  for (let j=0; j<around; ++j) {
    const next = (j+1)%around;
    triangle(0, 1+j, 1+next);
    for (let i=1; i<final; i+=around) {
      const a=i+j, b=i+next;
      triangle(a,a+around,b);
      triangle(b,a+around,b+around);
    }
    triangle(final+j,n-1,final+next);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('proximity',new THREE.BufferAttribute(new Float32Array(pos.length/3*2),2));
  g.setAttribute('color',new THREE.BufferAttribute(col,3));
  g.setIndex(new THREE.BufferAttribute(index,1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// The oral side of the maxillary vault. The boundary hides inside the lingual
// gingival roll, follows the occupied arch and turns back just behind the
// terminal molars. There is deliberately no matching surface in the mandible.
export function palatalVault(THREE, input, seatAt) {
  const seats = input.slice().sort((a,b) => a.s-b.s);
  const first = seats[0], last = seats.at(-1);
  const start = first.s - first.w*.31, end = last.s + last.w*.31;
  const rim = [], slices = Math.ceil((end-start)*30);
  for (let i=0; i<=slices; ++i) {
    const s = mix(start,end,i/slices);
    const f = seatAt({arch:"U", side:s<0?-1:1},Math.abs(s));
    // Smooth out changes in crown height, especially an adult incisor
    // next to its smaller primary neighbour. The vault has no tooth IDs.
    let weight=0, h=0, radius=0;
    for (const seat of seats) {
      const k = bell((s-seat.s)/.76);
      weight += k; h += seat.h*k; radius += seat.radius*k;
    }
    radius = .72*radius/weight;
    rim.push({x:f.x-f.n.x*radius, z:f.z-f.n.y*radius, y:h/weight+.11, back:0});
  }
  const right = rim.at(-1), left = rim[0];
  const z0 = .30*(left.z+right.z), length = -z0/.60;
  const width = (right.x-left.x)*.5;
  const rise = 1.27 + .23*width;
  const across = Math.ceil(width*46);
  for (let i=1; i<across; ++i) {
    const t=i/across, u=t*2-1, roll=ease((1-Math.abs(u))/.38);
    rim.push({x:mix(right.x,left.x,t), z:mix(right.z,left.z,t)-.17*(1-u*u)+.12*bell(u/.2),
      y:mix(mix(right.y,left.y,t),rise-.09,1-u**4), back:roll});
  }
  // Low, unequal transverse palatine folds sweep away from the midline.
  function relief(x,z) {
    const u=Math.abs(x), side=x<0 ? 1 : -1, d=-z;
    let h=.066*bell(x/.132)*bell((d-.60)/.18); // incisive papilla
    h+=.027*bell((x-.009*Math.sin(d*6))/.054)*ease((d-.5)/.32)*(1-ease((d-1.6)/1.3));
    for (let i=0; i<4; i++) {
      const wave=.033*Math.sin((u+.76*i)*9+side*.7)+.017*Math.sin(19*u+3*i);
      const at=.76+.248*i + .03*side*Math.cos(i*3.6) + wave + (.17-.052*i)*u + .17*u*u;
      const span=.89+i*.17+.06*side*Math.sin(i*4+.3);
      const amp=ease((u-.088-.035*(i%2))/.21)*(1-ease((u-span+.31)/.35));
      h += (.055-.006*i)*amp*bell((d-at)/(.072+.008*i));
    }
    return h;
  }
  const N=rim.length, rings=74, count=rings*N+1;
  const pos=new Float32Array(count*3), col=new Float32Array(count*3);
  const indices=new Uint16Array((2*rings-1)*N*3);
  let n=0, next=0;
  const vertex = (x,z,y,r,back) => {
    const rel = relief(x,z);
    const d = -z/length;
    const edge = back*ease((r-.87)/.13);
    const wash = ease((d-.23)/.62);
    const corrugation=.0035*Math.sin(13*x+2*z)*Math.sin(14*z-x*4);
    pos.set([x, y-rel+edge*.105+corrugation, z],3*n);
    const light = (.83-.33*wash-.12*(1-r)-.11*r**9+.8*rel)*(1-.64*edge);
    col.set(tissueColour(light,.08+.4*wash+.25*edge,.13,x,y,z),3*n++);
  };
  vertex(0,z0,rise-(rise-.96)*Math.max(0,1.06+z0/2.98)**2,0,0);
  for (let i=1; i<=rings; i++) {
    const r = i/rings;
    for (let j=0; j<N; j++) {
      const point = rim[j], x = r*point.x, z=mix(z0,point.z,r);
      // Resolve height in anatomical coordinates. A function of radius alone
      // propagates the two corners of the posterior cut through the vault.
      const q = Math.hypot(x/2.83, Math.max(0,1.06+z/2.98));
      const dome = rise - (rise-.96)*q*q;
      const y = mix(dome,point.y,ease((r-.76)/.24)*.76);
      vertex(x,z,y,r,point.back);
      const a=1+(i-1)*N+j, b=1+(i-1)*N+(j+1)%N;
      if (i===1) { indices.set([0,b,a],next); next+=3; }
      else { indices.set([a-N,b,a, a-N,b-N,b],next); next+=6; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.BufferAttribute(pos,3));
  g.setAttribute("proximity",new THREE.BufferAttribute(new Float32Array(pos.length/3*2),2));
  g.setAttribute("color",new THREE.BufferAttribute(col,3));
  g.setIndex(new THREE.BufferAttribute(indices,1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Bake mutual contact once per arch layout, from the actual surfaces in
// arch coordinates. Opening the bite, moving the camera and applying ink
// leave the relative distances unchanged. An absent tooth contributes no
// shadow. The two channels separate contact with enamel and with soft
// tissue so hiding the gums removes their influence as well.
//
// A spatial hash limits the symmetric nearest-point search to one cell
// around the sample. The second pass averages contact along the surface,
// not across a screen-space edge or between different teeth.
export function archContact(THREE, row, tissue) {
  const teeth = row.map(t => {
    t.group.updateMatrix(); t.inner.updateMatrix(); t.body.updateMatrix();
    const transform = t.group.matrix.clone().multiply(t.inner.matrix).multiply(t.body.matrix);
    return { geometry:t.crown.geometry, transform, h:t.h, w:t.w };
  });
  const parts = [...tissue.map(geometry => ({ geometry })), ...teeth];
  const samples = parts.reduce((n,p)=>n+p.geometry.attributes.position.count,0);
  const x = new Float32Array(samples), y = new Float32Array(samples), z = new Float32Array(samples);
  const next = new Int32Array(samples);
  const radius = .155, radius2 = radius*radius, scale = 1/radius;
  const head = new Int32Array(128*128*32).fill(-1);
  const near = new Float32Array(2*samples).fill(radius2);
  const cell = (x,y,z) => Math.floor(x*scale+64)+128*Math.floor(z*scale+72)+16384*Math.floor(y*scale+16);
  const offsets = [];
  for (let a=-1; a<=1; a++) for (let b=-1; b<=1; b++) for (let c=-1; c<=1; c++) offsets.push(a+128*b+16384*c);
  let n=0, softEnd=0;
  const v = new THREE.Vector3();
  for (const part of parts) {
    const start = part.start = n, positions = part.geometry.attributes.position;
    for (let i=0; i<positions.count; i++,n++) {
      v.fromBufferAttribute(positions,i);
      if (part.transform) {
        // Only flanks and cervical enamel can approach another surface.
        if (v.y>part.h*.71 && Math.abs(v.x)<.29*part.w) continue;
        v.applyMatrix4(part.transform);
      }
      const key = cell(v.x,v.y,v.z);
      x[n]=v.x; y[n]=v.y; z[n]=v.z;
      if (part.transform) {
        for (const offset of offsets) {
          for (let other=head[key+offset]; other>=0; other=next[other]) {
            const dx=v.x-x[other], dy=v.y-y[other], dz=v.z-z[other];
            const dist2=dx*dx+dy*dy+dz*dz;
            if (dist2>=radius2) continue;
            const channel = n*2+(other<softEnd?1:0);
            if (dist2<near[channel]) near[channel]=dist2;
            if (dist2<near[2*other]) near[2*other]=dist2;
          }
        }
      }
    }
    if (!part.transform) softEnd=n;
    // Delay insertion until the entire part has been compared, preventing
    // any tooth from casting contact shadow on its own outward surface.
    for (let k=start; k<n; k++) {
      if (part.transform && x[k]===0 && y[k]===0 && z[k]===0) continue;
      const key=cell(x[k],y[k],z[k]);
      next[k]=head[key]; head[key]=k;
    }
  }
  for (const {geometry:g,start} of parts) {
    const count=g.attributes.position.count, idx=g.index.array;
    const output = g.attributes.proximity;
    const a=output.array;
    for (let i=0; i<a.length; i++) a[i]=1-ease(Math.sqrt(near[start*2+i])/radius);
    const sum=new Float32Array(count*2), weight=new Uint16Array(count);
    for (let pass=0; pass<3; pass++) {
      sum.fill(0); weight.fill(0);
      for (let j=0; j<idx.length; j+=3) {
        const i=idx[j], k=idx[j+1], l=idx[j+2];
        const f=a[2*i]+a[2*k]+a[2*l], b=a[2*i+1]+a[2*k+1]+a[2*l+1];
        sum[2*i]+=f; sum[2*k]+=f; sum[2*l]+=f;
        sum[2*i+1]+=b; sum[2*k+1]+=b; sum[2*l+1]+=b;
        weight[i]+=3; weight[k]+=3; weight[l]+=3;
      }
      for (let i=0; i<count; i++) {
        if (!weight[i]) continue;
        a[2*i]=mix(a[2*i],sum[2*i]/weight[i],.79);
        a[2*i+1]=mix(a[2*i+1],sum[2*i+1]/weight[i],.79);
      }
    }
    output.needsUpdate=true;
  }
}
