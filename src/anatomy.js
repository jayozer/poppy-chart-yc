import * as THREE from "../vendor/three.module.min.js";

const PRIM_DEF = [["E","U",-1,1],["D","U",-1,2],["C","U",-1,3],["B","U",-1,4],["A","U",-1,5],["F","U",1,1],["G","U",1,2],["H","U",1,3],["I","U",1,4],["J","U",1,5],
  ["P","L",-1,1],["Q","L",-1,2],["R","L",-1,3],["S","L",-1,4],["T","L",-1,5],["O","L",1,1],["N","L",1,2],["M","L",1,3],["L","L",1,4],["K","L",1,5]];
const PERM_DEF = [["8","U",-1,1],["7","U",-1,2],["6","U",-1,3],["5","U",-1,4],["4","U",-1,5],["3","U",-1,6],["2","U",-1,7],["9","U",1,1],["10","U",1,2],["11","U",1,3],["12","U",1,4],["13","U",1,5],["14","U",1,6],["15","U",1,7],
  ["25","L",-1,1],["26","L",-1,2],["27","L",-1,3],["28","L",-1,4],["29","L",-1,5],["30","L",-1,6],["31","L",-1,7],["24","L",1,1],["23","L",1,2],["22","L",1,3],["21","L",1,4],["20","L",1,5],["19","L",1,6],["18","L",1,7]];
const W_PRIM = { U:[.62,.5,.58,.72,.9], L:[.44,.46,.56,.8,.98] };
const W_PERM = { U:[.86,.68,.74,.66,.64,1.02,.95], L:[.54,.6,.68,.68,.7,1.08,1.0] };
/* Average tooth measurements in millimetres, central incisor to second molar (Wheeler's Dental Anatomy tables; primary teeth after
   G. V. Black as reproduced there): crown length (incisal edge or buccal cusp tip to the facial cervical line), longest root,
   mesiodistal crown and cervix, labio/buccolingual crown and cervix, and how far the cervical line curves toward the crown on the
   mesial side. Widths on the chart stay W_PRIM/W_PERM; each tooth's other proportions come from here. */
const ANAT = {
  U:  [[10.5,13,8.5,7,7,6,3.5],[9,13,6.5,5,6,5,3],[10,17,7.5,5.5,8,7,2.5],[8.5,14,7,5,9,8,1],[8.5,14,7,5,9,8,1],[7.5,13,10,8,11,10,1],[7,12,9,7,11,10,1]],
  L:  [[9,12.5,5,3.5,6,5.3,3],[9.5,14,5.5,4,6.5,5.8,3],[11,16,7,5.5,7.5,7,2.5],[8.5,14,7,5,7.5,6.5,1],[8,14.5,7,5,8,7,1],[7.5,14,11,9,10.5,9,1],[7,13,10.5,8,10,9,1]],
  pU: [[6,10,6.5,4.5,5,4,1],[5.6,11.4,5.1,3.7,4,3.7,1],[6.5,13.5,7,5.1,7,5.5,1],[5.1,10,7.3,5.2,8.5,6.9,.5],[5.7,11.7,8.2,6.4,10,8.3,.5]],
  pL: [[5,9,4.2,3,4,3.5,1],[5.2,10,4.1,3,4,3.5,1],[6,11.5,5,3.7,4.8,4,1],[6,9.8,7.7,6.5,7,5.3,.5],[5.5,11.3,9.9,7.2,8.7,6.4,.5]],
};
const PRIM_NAMES = {A:"upper right second molar",B:"upper right first molar",C:"upper right canine",D:"upper right lateral incisor",E:"upper right central incisor",F:"upper left central incisor",G:"upper left lateral incisor",H:"upper left canine",I:"upper left first molar",J:"upper left second molar",K:"lower left second molar",L:"lower left first molar",M:"lower left canine",N:"lower left lateral incisor",O:"lower left central incisor",P:"lower right central incisor",Q:"lower right lateral incisor",R:"lower right canine",S:"lower right first molar",T:"lower right second molar"};
const PERM_SLOT = ["central incisor","lateral incisor","canine","first premolar","second premolar","first molar","second molar"];
const kindOf = (primary, slot) => slot <= 2 ? "incisor" : slot === 3 ? "canine" : primary ? "molar" : slot <= 5 ? "premolar" : "molar";
const TEETH = [...PRIM_DEF.map(d => ({ id:d[0], arch:d[1], side:d[2], slot:d[3], primary:true })), ...PERM_DEF.map(d => ({ id:d[0], arch:d[1], side:d[2], slot:d[3], primary:false }))]
  .map(t => ({ ...t, kind: kindOf(t.primary, t.slot),
    name: t.primary ? PRIM_NAMES[t.id] : `${t.arch === "U" ? "upper" : "lower"} ${t.side < 0 ? "right" : "left"} ${PERM_SLOT[t.slot - 1]}` }));
const BY_ID = Object.fromEntries(TEETH.map(t => [t.id, t]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function archTable(a, b) {
  const pts = []; let s = 0, prev = null;
  for (let i = 0; i <= 800; i++) {
    const phi = i / 800 * 2.0, p = { phi, x: a * Math.sin(phi), z: b * (Math.cos(phi) - 1) };
    if (prev) s += Math.hypot(p.x - prev.x, p.z - prev.z);
    p.s = s; pts.push(p); prev = p;
  }
  return pts;
}
function phiAt(tab, s) { for (let i = 1; i < tab.length; i++) if (tab[i].s >= s) { const a = tab[i - 1], b = tab[i]; return a.phi + (b.phi - a.phi) * ((s - a.s) / (b.s - a.s)); } return tab[tab.length - 1].phi; }
const ARCH = { U: { a: 3.0, b: 3.5 }, L: { a: 2.75, b: 3.25 } };
const TAB = { U: archTable(ARCH.U.a, ARCH.U.b), L: archTable(ARCH.L.a, ARCH.L.b) };
// Where a tooth sits when its centre is `s` along its arch from the midline: position, outward normal, the direction of the
// midline along the arch, and the turn that faces the crown outward.
function seatAt(def, s) {
  const { a, b } = ARCH[def.arch], phi = phiAt(TAB[def.arch], s);
  const n = new THREE.Vector2(def.side * Math.sin(phi) / a, Math.cos(phi) / b).normalize();
  return { x: def.side * a * Math.sin(phi), z: b * (Math.cos(phi) - 1), n, mid: new THREE.Vector2(-def.side * a * Math.cos(phi), b * Math.sin(phi)).normalize(), theta: Math.atan2(n.x, n.y) };
}

function toothDims(t) {
  const { slot, arch, primary, id } = t;
  const W = (primary ? W_PRIM : W_PERM)[arch][slot - 1], w = W * .94;
  const [cl, rl, md, mdc, bl, blc, cm] = ANAT[(primary ? "p" : "") + arch][slot - 1], mm = w / md;
  return { W, w, d: bl * mm, h: cl * mm, crown: cl * mm, root: rl * mm, slot, primary, id, neck: [mdc / md, blc / bl],
    cej: [cm * mm, (primary ? cm * .6 : Math.max(0, cm - 1)) * mm] };
}

/* Roots. Each starts with the crown's own cervical cross-section (outline exponent, cervix, lingual taper, upper-molar skew and
   cervical line) so crown and root read as one tooth, keeps most of its width through the cervical half and ends in a rounded
   apex. Anatomy follows the dental anatomy texts: single roots curve slightly distally near the apex (most in upper laterals and
   premolars); the upper first premolar divides into buccal and palatal roots; upper molars have a root trunk, then mesiobuccal,
   smaller distobuccal and longest, palatally flaring palatal roots; lower molars have broad mesial and distal roots, the mesial
   one curving distally; second molars' roots sit closer together; primary molars have almost no trunk and thin roots that flare
   wide beyond the crown, leaving room for the premolar developing between them. */
const OUTLINE_N = { molar: 2.9, premolar: 2.3, canine: 1.7, incisor: 2.4 };
const TAPER = { incisor: 0.42, canine: 0.3, premolar: 0.16, molar: 0 };
/* `hold`: a root that starts inside a trunk keeps its full width and position until it leaves the trunk (at y = 0). A trunk
   (`cap` false) ends in a shallow dome, the roof of the furcation between its roots, and its edge arches up at each furcation
   entrance (`furcations`: angles around the outline, 90° buccal). */
function tube(hx, hz, len, n, { apex = 0.3, pw = 1.6, top = 0.02, splay = [0, 0], spw = 2, at = [0, 0], shear = 0, taper = 0, bend = 0, cej = null, ms = 1, cap = true, hold = false, furcations = [], film = false } = {}) {
  const R = 16, S = 40, pos = [], idx = [], t0 = hold ? top / (len + top) : 0, along = t => Math.max(0, (t - t0) / (1 - t0));
  // Store each slice relative to its own curved axis. Along an arch,
  // the camera looks across different combinations of the two radii.
  const slices = film ? [] : null, progress = film ? [] : null;
  const role = cap ? (hold ? 2 : 1) : 0;
  const arch = a => furcations.reduce((m, f) => { const da = Math.atan2(Math.sin(a - f), Math.cos(a - f)); return Math.max(m, Math.exp(-da * da / 0.18)); }, 0);
  const ring = (t, y, k, lift) => {
    const a = along(t), ox = at[0] + splay[0] * Math.pow(a, spw) + bend * a * a * a, oz = at[1] + splay[1] * Math.pow(a, spw);
    for (let s = 0; s < S; s++) {
      const a = s / S * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), q = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(sn), n), -1 / n);
      const v = q * sn; let u = q * c + shear * v; if (v < 0) u *= 1 - taper * -v;
      if (film) {
        slices.push(hx*k*u, hz*k*v, hx*k, hz*k);
        // Root overlap inside the trunk varies from almost nothing in
        // primary molars to half the root in a forked first premolar.
        progress.push(t0 ? (t<t0 ? t/t0-1 : along(t)) : t, role);
      }
      const notch = furcations.length ? 0.4 * len * arch(a) * smooth(0.5, 1, t) : 0;
      pos.push(ox + hx * k * u, y + notch + (lift && cej ? lift * Math.min(1, u * u) * (u * ms > 0 ? cej[0] : cej[1]) : 0), oz + hz * k * v);
    }
  };
  for (let r = 0; r <= R; r++) { const t = r / R; ring(t, top - t * (len + top), 1 - (1 - apex) * Math.pow(along(t), pw), 1 - smooth(0, 0.45, t)); }
  const capH = cap ? apex * Math.min(hx, hz) * 1.1 : -len * 0.5;
  if (cap) for (let j = 1; j <= 3; j++) { const th = j / 4 * Math.PI / 2; ring(1, -len - capH * Math.sin(th), apex * Math.cos(th), 0); }
  const rings = pos.length / 3 / S, end = rings * S;
  pos.push(at[0] + splay[0] + bend, -len - capH, at[1] + splay[1]);
  if (film) { slices.push(0,0,0,0); progress.push(1,role); }
  // Counter-clockwise seen from outside, so normals point outward and the tube is opaque.
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < S; s++) { const a = r * S + s, b = r * S + (s + 1) % S, c = a + S, e = b + S; idx.push(a, b, c, b, e, c); }
  for (let s = 0; s < S; s++) idx.push((rings - 1) * S + s, (rings - 1) * S + (s + 1) % S, end);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (film) {
    g.setAttribute("filmSection",new THREE.Float32BufferAttribute(slices,4));
    g.setAttribute("filmPath",new THREE.Float32BufferAttribute(progress,2));
  }
  return g;
}
// Distal curve of a single root's apical third, as a fraction of the crown width: [central, lateral, canine, first premolar, second premolar].
const BEND = { U: [0.03, 0.12, 0.06, 0.08, 0.08], L: [0.02, 0.04, 0.05, 0.06, 0.07], pU: [0.03, 0.03, 0.04], pL: [0.02, 0.02, 0.04] };
/* `ms` is the crown's mesial direction along x (+1 or -1). Multi-root teeth: a trunk, then roots given as
   [mesial offset, buccal offset, width, depth (fractions of the trunk), mesial splay, buccal splay (of w and d), length, distal bend]. */
function rootGeometries(t, D, ms = 1, len = D.root, film = false) {
  const { w, d, neck: [fx, fz], cej } = D, n = OUTLINE_N[t.kind], hx = fx * w / 2 * 0.97, hz = fz * d / 2 * 0.97, taper = TAPER[t.kind];
  const twoRooted = !t.primary && t.arch === "U" && t.slot === 4;
  if (t.kind !== "molar" && !twoRooted) {
    const bend = BEND[(t.primary ? "p" : "") + t.arch][t.slot - 1];
    return [tube(hx, hz, len, n, { film, apex: t.kind === "canine" ? 0.26 : 0.3, taper, cej, ms, bend: -ms * bend * w })];
  }
  let trunk, f = 0.84, spw = 2, roots;
  const sh = t.kind === "molar" && t.arch === "U" ? 0.14 * ms : 0, m2 = t.slot === 7;
  // Each root's outer edge meets the trunk's outline (offset + size ≈ 1), so the trunk shows only as the furcation between roots.
  if (twoRooted) { trunk = 0.5; f = 0.92; roots = [[0, 0.46, 0.95, 0.54, 0, 0.05, 1, 0.05], [0, -0.46, 0.9, 0.54, 0, -0.06, 0.95, 0.05]]; }
  else if (t.primary) {
    trunk = 0.07; f = 0.94; spw = 1.4;
    roots = t.arch === "U" ? [[0.5, 0.42, 0.46, 0.5, 0.3, 0.08, 0.95], [-0.54, 0.42, 0.42, 0.46, -0.28, 0.08, 0.88], [0, -0.46, 0.5, 0.5, 0, -0.36, 1]]
                           : [[0.52, 0, 0.44, 0.88, 0.32, 0, 1], [-0.54, 0, 0.42, 0.84, -0.3, 0, 0.95]];
  } else if (t.arch === "U") {
    trunk = m2 ? 0.34 : 0.28;
    roots = [[0.47, 0.45, 0.5, 0.55, m2 ? 0.02 : 0.05, 0.04, 0.92, 0.06], [-0.55, 0.45, 0.42, 0.5, m2 ? -0.04 : -0.09, 0.04, 0.88, 0.03],
             [0, -0.42, 0.62, 0.58, 0, m2 ? -0.08 : -0.16, 1, 0]];
  } else {
    trunk = m2 ? 0.28 : 0.21;
    roots = [[0.47, 0, 0.5, 0.92, m2 ? 0.02 : 0.05, 0, 1, 0.1], [-0.5, 0, 0.47, 0.88, m2 ? -0.03 : -0.08, 0, 0.93, 0.02]];
  }
  const T0 = len * trunk, rest = len - T0;
  const P = Math.PI, furcations = twoRooted ? [0, P] : roots.length === 3 ? [P / 2, P * 1.28, P * 1.72] : [P / 2, P * 1.5];
  return [tube(hx, hz, T0, n, { film, apex: f, pw: 1, shear: sh, taper, cej, ms, cap: false, furcations }),
    ...roots.map(([mx, bz, sx, sz, px, pz, lf, bd = 0]) => {
      const g = tube(hx * sx * f, hz * sz * f, rest * lf, 2.2, { film, apex: 0.3, pw: 2.2, top: T0 * 0.6, hold: true, spw, at: [(mx * ms + sh * bz) * hx * f, bz * hz * f],
        splay: [px * ms * w, pz * d], bend: -ms * bd * w });
      g.translate(0, -T0, 0); return g;
    })];
}

export { BY_ID, seatAt, toothDims, rootGeometries };
