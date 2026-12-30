import {rows,tooth} from './model.js';
import {toothDims} from './anatomy.js';

// A miniature of the whole mouth, drawn as buttons. One unit is 1% of the map's width, so the
// map is 100 by 112. Upper incisors face the top and the viewer's left is the patient's right.
const HIGH=112, MID=HIGH/2, GAP=3.9, POWER=2.35;
const arches={U:{a:42.3,b:44.2},L:{a:41.2,b:44.2}};
const n2=v=>+v.toFixed(2), pct=v=>n2(v)+'%';

// Crown patterns, a simplified plan of the cusps and grooves in crown.js. Points are hundredths
// of half the crown: x runs to the mesial, y to the cheek or lip. Cusps add a size.
const plan={
  incisor:{n:2.5,taper:.4,cusps:'-34,48,84 36,50,84 -4,-68,62',pits:'0,-14,120',ridges:['-84,4 -44,17 0,22 46,18 88,8'],
    grooves:['-66,-6 -52,-34 -24,-58','66,-4 50,-34 20,-60']},
  canine:{n:1.95,taper:.36,cusps:'6,50,112 6,8,64 0,-46,66',pits:'-42,-22,80 46,-20,80',ridges:['-86,-8 -34,8 6,30 40,10 88,-4','6,30 2,-14 -2,-62'],
    grooves:['-58,-10 -34,-30 -22,-64','60,-8 36,-30 20,-66']},
  U4:{n:2.25,taper:.14,cusps:'-2,48,115 8,-50,105',
    grooves:['-60,24 -44,0 0,-4 44,0 60,24','-44,0 -52,-10 -58,-24','44,0 52,-10 58,-24']},
  L4:{n:2.05,taper:.22,cusps:'5,24,135 4,-64,62',
    grooves:['-56,14 -44,-20 0,-38 44,-22 56,12','44,-22 50,-42 50,-66']},
  L5:{n:2.3,taper:.04,cusps:'4,42,118 38,-50,84 -44,-50,80',notch:'-4,-7',
    grooves:['-64,14 -44,-6 0,-13 44,-6 62,14','-4,-13 -3,-50 -4,-88']},
  U6:{n:2.75,skew:.12,cusps:'50,50,94 -40,50,88 34,-46,104 -50,-54,84',notch:'6,9 -12,-9',
    grooves:['6,92 7,52 18,16 40,8 56,2 72,22','56,2 66,-8 72,-22','-72,28 -58,0 -30,-24 -13,-56 -12,-94']},
  L6:{n:2.7,taper:.07,cusps:'54,48,90 -8,50,84 -64,30,66 44,-54,96 -38,-54,92',notch:'23,7 -40,6 4,-7',
    grooves:['80,18 60,-4 26,5 2,-5 -30,3 -62,-6 -80,10','23,90 21,46 6,-2','-42,82 -38,42 -27,3','2,-5 5,-48 4,-92']},
  L7:{n:2.7,taper:.05,cusps:'44,48,96 -42,46,92 43,-52,96 -42,-52,92',notch:'1,8 1,-7',
    grooves:['76,20 58,-4 0,-5 -58,-4 -76,20','1,90 3,42 0,-5 -2,-50 1,-92','58,-4 67,-12 72,-26','-58,-4 -67,-12 -72,-26']},
  pU4:{n:2.4,taper:.18,skew:.04,cusps:'26,42,108 -46,38,82 14,-44,112',notch:'-14,5',
    grooves:['66,26 48,0 2,-2 -42,0 -64,20','2,-2 -12,38 -14,78','48,0 56,-9 62,-24']},
  pL4:{n:2.6,taper:.05,skew:.05,cusps:'34,40,104 -44,38,90 32,-46,96 -44,-46,86',notch:'-8,6 -8,-6',
    grooves:['70,28 52,-2 66,-32','52,-2 40,-6 26,-5','-78,18 -58,-4 -12,-5','-8,86 -10,40 -12,-5 -10,-46 -8,-86']}
};
Object.assign(plan,{U5:plan.U4,U7:plan.U6,pU5:plan.U6,pL5:plan.L6});
const shapeOf=t=>plan[t.kind]||plan[(t.primary?'p':'')+t.arch+t.slot];
const list=s=>s ? s.split(' ').map(p=>p.split(',').map(v=>v/100)) : [];

// A smooth line through the midpoints of its control points.
function line(p,closed) {
  const at=(a,b=a)=>n2((a[0]+b[0])/2)+' '+n2((a[1]+b[1])/2), last=p.length-1;
  if (closed) return 'M'+at(p[last],p[0])+p.map((q,i)=>'Q'+at(q)+' '+at(q,p[(i+1)%p.length])).join('')+'Z';
  return 'M'+at(p[0])+p.slice(1,last).map((q,i)=>'Q'+at(q)+' '+(i+2===last ? at(p[last]) : at(q,p[i+2]))).join('');
}
// The same line with a little width that tapers to nothing at both ends.
function sliver(p,half) {
  const shift=k=>p.map((q,i)=>{
    if (!i || i===p.length-1) return q;
    const x=p[i+1][0]-p[i-1][0], y=p[i+1][1]-p[i-1][1], l=Math.hypot(x,y);
    return [q[0]-y/l*k,q[1]+x/l*k];
  });
  return line(shift(half))+line(shift(-half).reverse()).replace('M','L')+'Z';
}
function outline({n,taper=0,skew=0,notch}) {
  return Array.from({length:32},(_,i)=>{
    const f=i/16*Math.PI, c=Math.cos(f), s=Math.sin(f);
    let r=(Math.abs(c)**n+Math.abs(s)**n)**(-1/n);
    for (const [m,depth] of list(notch)) if (depth*s>0) r*=1-Math.abs(depth)*Math.exp(-(((r*c-m)/.17)**2));
    return [(r*c+skew*r*s)*(s<0 ? 1+taper*r*s : 1),r*s];
  });
}

function crown(t,w,d,turn) {
  const shape=shapeOf(t), ms=t.side*(t.arch==='U' ? -1 : 1), a=turn*Math.PI/180;
  // One lamp for the whole map, up and to the left, whichever way the tooth is turned.
  const lamp=[-.5*Math.cos(a)-.87*Math.sin(a),.5*Math.sin(a)-.87*Math.cos(a)];
  const put=(p,shift=0,grow=0)=>p.map(([m,b])=>[ms*m*(w/2+grow)+lamp[0]*shift,-b*(d/2+grow)+lamp[1]*shift]);
  const edge=outline(shape), body=line(put(edge),true);
  const blob=(kind,from,shift,size)=>list(from).map(([m,b,k])=>{
    const [[x,y]]=put([[m*.96,b*.96]],shift);
    return `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="${n2(w*.24*k*size)}" ry="${n2(d*.24*k*size)}" fill="url(#map-${kind})"/>`;
  }).join('');
  const carve=(kind,lines,half,shift=0)=>`<path class="${kind}" d="${lines.map(g=>sliver(put(list(g),shift),half)).join('')}"/>`;
  return `<ellipse class="glow" rx="${n2(w/2+6)}" ry="${n2(d/2+6)}" fill="url(#map-glow)"/>`
    +`<path class="mark" d="${line(put(edge,0,1.15),true)}"/>`
    +`<path class="shade" d="${line(put(edge,-.75),true)}"/>`
    +`<path d="${body}" fill="url(#map-ivory)"/>`
    +`<path class="mint" d="${body}" fill="url(#map-mint)"/><path class="gold" d="${body}" fill="url(#map-gold)"/>`
    +blob('dip',shape.cusps,-.6,1.12)+blob('dip',shape.pits,0,1)+blob('dome',shape.cusps,.35,.86)
    +(shape.ridges ? carve('soft',shape.ridges,1.1,-.5)+carve('ridge',shape.ridges,.62) : '')
    +carve('soft',shape.grooves,.95)+carve('lit',shape.grooves,.34,-.3)+carve('groove',shape.grooves,.34);
}

const stops=(id,...s)=>`<radialGradient id="map-${id}">`+s.map(([at,color,alpha=1])=>
  `<stop offset="${at}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')+'</radialGradient>';
const paint='<svg aria-hidden="true"><defs>'
  +stops('ivory',[0,'#fffdf7'],[.6,'#fcf4e5'],[.88,'#ecdcbe'],[1,'#c9ae83'])
  +stops('mint',[0,'#f4fffb'],[.58,'#cdf5eb'],[.86,'#97dccd'],[1,'#5fae9f'])
  +stops('gold',[0,'#fff0c2'],[.55,'#ffd88a'],[.86,'#f6b04a'],[1,'#c67a22'])
  +stops('dome',[0,'#fff',.95],[.45,'#fff',.5],[1,'#fff',0])
  +stops('dip',[0,'#80562a',.3],[.6,'#80562a',.14],[1,'#80562a',0])
  +stops('glow',[0,'#ffb648',.95],[.55,'#ffb648',.6],[1,'#ffb648',0])+'</defs></svg>';

function seats(ids) {
  const {a,b}=arches[tooth(ids[0]).arch], track=[[0,b,0]];
  for (let i=1;i<=600;i++) {
    const f=i/1200*Math.PI, x=a*Math.sin(f)**(2/POWER), y=b*Math.cos(f)**(2/POWER), p=track[i-1];
    track.push([x,y,p[2]+Math.hypot(x-p[0],y-p[1])]);
  }
  // Even out the widths a little, so a lower incisor is still easy to hit.
  const teeth=ids.map(id=>({...tooth(id),...toothDims(tooth(id))}));
  const mean=teeth.reduce((s,t)=>s+t.W,0)/teeth.length, share=t=>t.W*.55+mean*.45;
  const end=[-1,1].map(side=>teeth.filter(t=>t.side===side).reduce((s,t)=>s+share(t),0));
  const run={'-1':0,1:0};
  return teeth.sort((p,q)=>p.slot-q.slot).map(t=>{
    const room=share(t)/end[t.side<0 ? 0 : 1]*track[600][2], s=run[t.side]+room/2;
    run[t.side]+=room;
    const [x,y]=track.find(p=>p[2]>=s), lower=t.arch==='L';
    const lean=Math.atan2(x**(POWER-1)/a**POWER,y**(POWER-1)/b**POWER)*180/Math.PI;
    // Line up the outer faces. Large teeth sit further in, as they do in the jaw.
    const w=Math.min(room*.86,8.4+room*.3), d=w*(t.d/t.w)**.8, inset=(d-11)/2, a1=lean*Math.PI/180;
    return {t,room,tight:Math.max(0,inset)*.45,w,d,x:50+t.side*(x-inset*Math.sin(a1)),y:MID+(lower ? 1 : -1)*(GAP+y-inset*Math.cos(a1)),
      turn:n2(t.side*(lower ? 180-lean : lean))};
  }).sort((p,q)=>ids.indexOf(p.t.id)-ids.indexOf(q.t.id));
}

export function drawMap(root,phase,choice) {
  root.innerHTML=paint+rows[phase].flatMap(row=>seats(row.split(' '))).map(({t,room,tight,w,d,x,y,turn})=>{
    const bw=n2(room-.5-tight), bh=n2(Math.max(15,d+4));
    return `<button type="button" data-id="${t.id}" aria-pressed="${t.id===choice}" aria-label="${t.id}, ${t.name}"`
      +` style="left:${pct(x)};top:${pct(y/HIGH*100)};width:${pct(bw)};height:${pct(bh/HIGH*100)};--turn:${turn}deg">`
      +`<svg aria-hidden="true" viewBox="${-bw/2} ${-bh/2} ${bw} ${bh}">${crown(t,w,d,turn)}</svg></button>`;
  }).join('');
}
