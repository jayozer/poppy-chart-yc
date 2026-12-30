/* Sculpted tooth crowns for the exhibit: one shape per tooth position (seven permanent and five primary in each arch),
 * mirrored for the two sides. Generated in code and illustrative, never a statement of a child's anatomy.
 *
 * Crown space matches anatomy: +y occlusal, +z facial, mesial at x * mesialSign > 0. Inside this file a crown is described in
 * its footprint: m = +1 at the mesial contact and -1 at the distal, b = +1 facial and -1 lingual, y as a fraction of the crown.
 *
 * How a crown is built
 * - Chewing surface: each cusp is a lobe with its own triangular, mesial, distal and outer ridges. Where two lobes meet they form
 *   a developmental groove, and where three meet, a pit, so the fissure pattern follows from the cusps. Marginal ridges are lobes too.
 * - Front teeth: an incisal edge (or a cusp with its two ridges) with its own profile, thickness and line across the arch.
 * - Walls: from the rim of that surface to the height of contour, then in to the cervical line. The cervical outline is exactly
 *   the cervical outline in anatomy, so the roots still meet the crown.
 * - The mesh follows the grooves (vertices sit on the fissure lines), which keeps them crisp at under 5,000 vertices.
 *
 * Morphology sources (public, checked December 29, 2026). Sizes stay anatomy's ANAT table and are not repeated here.
 * [A] eCampusOntario Pressbooks, "Tooth Morphology", anterior and posterior teeth (https://ecampusontario.pressbooks.pub/oralfacialonline/):
 *     incisor angles and mamelons, longer distal ridge on the upper canine, canine colour, premolar grooves (mesial marginal
 *     groove, mesiolingual groove, Y pattern), upper molar cusp order and oblique ridge, five and four cusped lower molars.
 * [B] IntechOpen, "Dental Anatomy and Morphology of Permanent Teeth" (https://www.intechopen.com/chapters/86255): incisal ridge over
 *     the root, rounder upper lateral, lingual cingulum and fossae, canine cusp slopes, smoother lower canine lingual.
 * [C] Al-Mustaqbal University dental anatomy lectures 9, 11 and 13 (https://www.uomus.edu.iq/): heights of contour, contact levels,
 *     marginal ridge heights, rhomboid upper molar, lingual tilt and cusp widths of lower molars, lower first premolar.
 * [D] University of Anbar, College of Dentistry, dental anatomy lectures (https://dentistrycollege.uoanbar.edu.iq/catalog/dental%20anatomy.pdf):
 *     upper first premolar slopes, twisted lower lateral edge, primary canine slopes, primary molar cusp order.
 * [E] Syrian Private University, "The Permanent Incisors" (https://www.spu.edu.sy/downloads/files/1731227011_dental%20anatomy%20Chapter%202.pdf):
 *     cingulum offset to the distal, lingual pit on the upper lateral, incisal angles.
 * [F] University of the Philippines Manila, "The Deciduous Dentition", after Nelson, Wheeler's Dental Anatomy (https://vle.upm.edu.ph/):
 *     no mamelons, cervical bulge, narrow occlusal table, lighter colour, three near-equal buccal cusps on the lower second molar.
 * [G] J. Forensic Sci. Med. 2016 (https://doaj.org/article/d63d07876d2e449489207c6665f4cb34): Y5 and + groove patterns are the usual ones
 *     (read in a search summary only, not in full; [A] and [C] give the same cusp counts).
 * Sources disagree on the lower primary canine's longer slope; it follows [D] and keeps the distal slope longer.*/

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const bell = (x, c, s) => Math.exp(-((x - c) ** 2) / (2 * s * s));

/* ---- Cervix: must stay identical to the cervical outline of the roots in anatomy. ---- */
const NECK_N = { molar: 2.9, premolar: 2.3, canine: 1.7, incisor: 2.4 };
const NECK_TAPER = { molar: 0, premolar: 0.16, canine: 0.3, incisor: 0.42 };
const NECK_SKEW = 0.14;  // upper molars, in the mesial direction, matching the root trunk

/* ---- Back teeth ----
   cusps: [m, b, height, triangular-ridge target m, b, size, ridge]. Size widens the lobe and ridge scales its triangular ridge (1 = average).
   pairs: groove strength between two cusps (default 1); below zero joins them with a ridge instead.
   oblique: the two cusps an oblique ridge runs between, and how prominent it is (less so on the second molar).
   mesial / distal: the marginal ridge as [m, buccal b, lingual b, buccal height, lingual height, groove across it].
   pits: fossae as [m, b, depth, size]. fine: how much supplemental grooving.
   rim: how far out the chewing surface runs before the wall starts, as a fraction of the contour [mesial, distal, buccal, lingual].
   contour: height of the widest point [mesial, distal, buccal, lingual]. n, taper, skew, corner: footprint shape. */
const BACK = {
  U4: { pits: [[0.44, -0.02, 0.05, 0.11], [-0.46, 0, 0.055, 0.11]],
    cusps: [[-0.07, 0.5, 1, 0, 0, 0.98], [0.1, -0.52, 0.885, 0, -0.05, 1.06]],
    mesial: [0.77, 0.46, -0.48, 0.75, 0.73, 1.6], distal: [-0.79, 0.46, -0.48, 0.75, 0.735, 0.1],
    rim: [0.86, 0.86, 0.76, 0.76], contour: [0.6, 0.64, 0.33, 0.5], n: 2.25, taper: 0.2, skew: 0, corner: 0.03,
    ridge: 0.05, dent: [0.05, 0.012], fine: 0.7 },
  U5: { pits: [[0.36, 0, 0.045, 0.11], [-0.38, 0, 0.045, 0.11]],
    cusps: [[0.03, 0.47, 1, 0, 0, 1], [0.07, -0.5, 0.965, 0, -0.02, 1]], pairs: { "0-1": 0.8 },
    mesial: [0.77, 0.44, -0.46, 0.77, 0.765, 0.15], distal: [-0.78, 0.44, -0.46, 0.765, 0.755, 0.15],
    rim: [0.86, 0.86, 0.76, 0.76], contour: [0.6, 0.62, 0.33, 0.5], n: 2.15, taper: 0.1, skew: 0, corner: 0,
    ridge: 0.035, dent: [0.012, 0.012], fine: 1.5 },
  U6: { pits: [[0.18, 0.16, 0.062, 0.14], [0.56, 0.03, 0.05, 0.1], [-0.58, -0.02, 0.05, 0.11]],
    cusps: [[0.5, 0.52, 0.975, 0.1, 0.06, 1], [-0.38, 0.5, 0.94, -0.06, -0.02, 0.92], [0.32, -0.46, 1, 0.06, 0.04, 1.08], [-0.47, -0.53, 0.89, -0.6, -0.1, 1.02, 0.35]],
    pairs: { "1-2": -0.45, "0-1": 1.1, "2-3": 1.1, "1-3": 0.5, "0-3": 0 }, oblique: [1, 2, 0.42],
    mesial: [0.8, 0.36, -0.3, 0.8, 0.79, 0.12], distal: [-0.85, 0.3, -0.34, 0.75, 0.74, 0.12],
    rim: [0.87, 0.89, 0.78, 0.8], contour: [0.68, 0.56, 0.3, 0.5], n: 2.75, taper: -0.05, skew: 0.13, corner: 0.02,
    grooves: { buccal: [0.09, 0.03], lingual: [0.09, 0.05] }, carabelli: 1, fine: 1 },
  U7: { pits: [[0.15, 0.16, 0.064, 0.14], [0.54, 0.03, 0.05, 0.1], [-0.6, -0.06, 0.045, 0.1]],
    cusps: [[0.44, 0.53, 0.985, 0.1, 0.06, 1.05], [-0.44, 0.46, 0.9, -0.1, 0, 0.86], [0.27, -0.45, 1, 0.04, 0.04, 1.1], [-0.46, -0.54, 0.83, -0.6, -0.14, 0.95, 0.3]],
    pairs: { "1-2": -0.22, "0-1": 1.05, "2-3": 0.95, "1-3": 0.5, "0-3": 0 }, oblique: [1, 2, 0.3],
    mesial: [0.79, 0.36, -0.3, 0.8, 0.79, 0.12], distal: [-0.84, 0.26, -0.3, 0.73, 0.7, 0.12],
    rim: [0.87, 0.89, 0.78, 0.8], contour: [0.67, 0.55, 0.3, 0.5], n: 2.5, taper: 0.05, skew: 0.2, corner: 0.01,
    grooves: { buccal: [0.08, 0.025], lingual: [0.07, 0.03] }, fine: 1.2 },
  L4: { pits: [[0.4, -0.22, 0.23, 0.14], [-0.4, -0.18, 0.15, 0.14]],
    cusps: [[0.07, 0.16, 1, 0.02, -0.5, 0.92, 0.15], [0.04, -0.6, 0.75, 0.05, 0, 0.76]], pairs: { "0-1": 0.55 },
    mesial: [0.7, 0.14, -0.44, 0.7, 0.62, 0.1], distal: [-0.72, 0.12, -0.4, 0.745, 0.66, 0],
    rim: [0.86, 0.86, 0.6, 0.86], contour: [0.58, 0.6, 0.34, 0.5], n: 2.05, taper: 0.24, skew: 0, corner: 0,
    ridge: 0.06, dent: [0.01, 0.01], lingualGroove: [0.42, 0.055], fine: 0.7 },
  L5: { pits: [[0.44, -0.06, 0.05, 0.1], [-0.5, -0.06, 0.05, 0.1], [-0.08, -0.14, 0.05, 0.12]],
    cusps: [[0.04, 0.35, 1, 0, -0.1, 1.05], [0.3, -0.52, 0.9, 0.02, -0.12, 0.98], [-0.42, -0.5, 0.85, -0.12, -0.14, 0.92]], pairs: { "0-1": 1, "0-2": 1, "1-2": 1 },
    mesial: [0.77, 0.32, -0.42, 0.78, 0.765, 0.12], distal: [-0.79, 0.3, -0.42, 0.755, 0.735, 0.12],
    rim: [0.86, 0.86, 0.7, 0.86], contour: [0.62, 0.62, 0.33, 0.52], n: 2.3, taper: 0.02, skew: 0, corner: 0,
    grooves: { lingual: [0.06, 0.012] }, ridge: 0.03, dent: [0.012, 0.012], fine: 1.1 },
  L6: { pits: [[0.02, -0.04, 0.06, 0.14], [0.6, -0.03, 0.05, 0.1], [-0.64, -0.05, 0.05, 0.1]],
    cusps: [[0.52, 0.48, 0.955, 0.14, -0.04, 1.05], [-0.07, 0.5, 0.935, -0.04, -0.06, 0.95], [-0.62, 0.32, 0.845, -0.36, -0.02, 0.76], [0.44, -0.58, 1, 0.12, -0.06, 1.03], [-0.36, -0.58, 0.97, -0.14, -0.06, 1]],
    pairs: { "0-1": 1.1, "1-2": 1, "3-4": 1.05, "1-3": 1, "1-4": 1, "0-4": 0.4, "0-2": 0, "2-3": 0 },
    mesial: [0.8, 0.32, -0.36, 0.8, 0.8, 0.15], distal: [-0.84, 0.14, -0.38, 0.735, 0.74, 0.1],
    rim: [0.88, 0.89, 0.74, 0.86], contour: [0.67, 0.58, 0.3, 0.54], n: 2.7, taper: 0.07, skew: -0.02, corner: 0.02, distalTaper: 0.09,
    grooves: { buccal: [0.07, 0.032], lingual: [0.07, 0.02] }, fine: 1 },
  L7: { pits: [[0, -0.05, 0.065, 0.14], [0.58, -0.04, 0.05, 0.1], [-0.58, -0.04, 0.05, 0.1]],
    cusps: [[0.45, 0.46, 0.965, 0.1, -0.02, 1], [-0.42, 0.46, 0.94, -0.1, -0.04, 0.97], [0.44, -0.56, 1, 0.1, -0.06, 1], [-0.42, -0.56, 0.965, -0.1, -0.06, 0.97]],
    pairs: { "0-1": 1.1, "2-3": 1.05, "0-2": 1, "1-3": 1, "0-3": 0.5, "1-2": 0.5 },
    mesial: [0.8, 0.3, -0.36, 0.8, 0.8, 0.15], distal: [-0.84, 0.28, -0.36, 0.77, 0.76, 0.15],
    rim: [0.88, 0.89, 0.74, 0.86], contour: [0.67, 0.6, 0.3, 0.54], n: 2.7, taper: 0.05, skew: 0.02, corner: 0.015, distalTaper: 0.05,
    grooves: { buccal: [0.085, 0.03], lingual: [0.065, 0.015] }, fine: 1.15 },
  // Primary molars: a bulbous crown with its widest point low on the cheek side, and a narrow chewing surface.
  pU4: { pits: [[0.02, 0, 0.04, 0.12], [0.48, 0, 0.05, 0.1], [-0.52, -0.02, 0.03, 0.09]],
    cusps: [[0.24, 0.4, 0.985, 0.04, 0, 1.1], [-0.46, 0.36, 0.87, -0.2, 0, 0.8], [0.14, -0.42, 1, 0.04, 0, 1.1], [-0.5, -0.42, 0.84, -0.4, -0.06, 0.8, 0.4]],
    pairs: { "0-1": 0.75, "2-3": 0.5, "1-2": 0.2, "1-3": 0.7, "0-3": 0 },
    mesial: [0.72, 0.28, -0.26, 0.76, 0.76, 0.2], distal: [-0.78, 0.22, -0.26, 0.71, 0.7, 0.15],
    rim: [0.85, 0.87, 0.64, 0.68], contour: [0.56, 0.52, 0.24, 0.36], n: 2.4, taper: 0.2, skew: 0.04, corner: 0.01,
    grooves: { buccal: [0.05, 0.01], lingual: [0.045, 0.01] }, bulge: 0.05, fine: 0.6, primary: true },
  pU5: { pits: [[0.16, 0.14, 0.06, 0.135], [0.54, 0.02, 0.05, 0.1], [-0.56, -0.02, 0.045, 0.1]],
    cusps: [[0.46, 0.45, 0.975, 0.1, 0.04, 1], [-0.38, 0.44, 0.94, -0.06, 0, 0.94], [0.3, -0.42, 1, 0.06, 0.04, 1.06], [-0.46, -0.47, 0.88, -0.58, -0.08, 1, 0.35]],
    pairs: { "1-2": -0.4, "0-1": 1, "2-3": 1, "1-3": 0.5, "0-3": 0 }, oblique: [1, 2, 0.42],
    mesial: [0.77, 0.32, -0.28, 0.79, 0.78, 0.15], distal: [-0.82, 0.28, -0.3, 0.75, 0.74, 0.15],
    rim: [0.86, 0.88, 0.7, 0.72], contour: [0.6, 0.52, 0.25, 0.4], n: 2.6, taper: -0.03, skew: 0.12, corner: 0.02,
    grooves: { buccal: [0.07, 0.02], lingual: [0.07, 0.03] }, carabelli: 0.7, bulge: 0.05, fine: 0.8, primary: true },
  pL4: { pits: [[0.56, -0.03, 0.06, 0.09], [-0.12, -0.05, 0.06, 0.13], [-0.58, -0.04, 0.04, 0.09]],
    cusps: [[0.32, 0.3, 0.965, 0.14, -0.06, 1.08], [-0.44, 0.3, 0.9, -0.22, -0.04, 0.92], [0.3, -0.42, 1, 0.12, -0.06, 1], [-0.44, -0.42, 0.88, -0.24, -0.08, 0.94]],
    pairs: { "0-2": -0.45, "0-1": 0.8, "2-3": 0.75, "1-3": 0.85, "0-3": 0.4, "1-2": 0.4 },
    mesial: [0.76, 0.2, -0.26, 0.79, 0.78, 0.25], distal: [-0.82, 0.2, -0.28, 0.69, 0.69, 0.1],
    rim: [0.86, 0.88, 0.58, 0.76], contour: [0.56, 0.5, 0.22, 0.42], n: 2.6, taper: 0.05, skew: 0.06, corner: 0.01,
    grooves: { buccal: [0.05, 0.008], lingual: [0.05, 0.01] }, bulge: 0.07, fine: 0.6, primary: true },
  pL5: { pits: [[0.02, -0.05, 0.05, 0.13], [0.6, -0.03, 0.05, 0.09], [-0.62, -0.05, 0.045, 0.09]],
    cusps: [[0.54, 0.4, 0.955, 0.16, -0.04, 0.96], [0, 0.43, 0.965, 0, -0.06, 0.96], [-0.56, 0.34, 0.925, -0.28, -0.04, 0.9], [0.42, -0.5, 1, 0.12, -0.06, 1], [-0.38, -0.5, 0.965, -0.14, -0.06, 0.97]],
    pairs: { "0-1": 1, "1-2": 1, "3-4": 1, "1-3": 1, "1-4": 1, "0-4": 0.4, "0-2": 0, "2-3": 0 },
    mesial: [0.8, 0.26, -0.32, 0.79, 0.79, 0.15], distal: [-0.84, 0.16, -0.34, 0.745, 0.745, 0.1],
    rim: [0.88, 0.89, 0.64, 0.8], contour: [0.62, 0.55, 0.24, 0.44], n: 2.75, taper: 0.1, skew: 0, corner: 0.02, distalTaper: 0.05,
    grooves: { buccal: [0.07, 0.02], lingual: [0.06, 0.012] }, bulge: 0.06, fine: 0.75, primary: true },
};

/* ---- Front teeth ----
   edge: mesial and distal ends of the incisal edge along m, then how far each end drops and where the rounding starts.
   tip (canines): [m, mesial shoulder height, distal shoulder height, roundness]. line: [b of the edge, twist, bow]. thick: half
   thickness of the edge. contour: as above. lingual: cingulum [m offset, size], fossa depth, marginal ridge height, ridge height.
   labial: depth of the two developmental depressions, height of the middle ridge. mamelon: scallop height (new permanent incisors). */
const FRONT = {
  U1: { edge: [0.955, -0.885, 0.022, 0.085, 0.72, 0.3], slope: 0.012, line: [0.02, 0, -0.03], thick: 0.135, contour: [0.83, 0.7, 0.24, 0.2],
    n: 2.5, taper: 0.4, cingulum: [-0.12, 1], fossa: 0.2, marginal: 0.085, labial: [0.03, 0], mamelon: 0.007 },
  U2: { edge: [0.9, -0.8, 0.045, 0.14, 0.55, 0.15], slope: 0.02, line: [0.02, 0, -0.05], thick: 0.14, contour: [0.77, 0.62, 0.24, 0.21],
    n: 2.2, taper: 0.38, cingulum: [-0.07, 1.1], fossa: 0.25, marginal: 0.11, pit: 1, labial: [0.02, 0.008], mamelon: 0.005 },
  U3: { tip: [0.09, 0.8, 0.725, 0.11], edge: [0.8, -0.78], line: [0.08, 0, -0.06], thick: 0.17, contour: [0.71, 0.58, 0.3, 0.24],
    n: 2.05, taper: 0.4, cingulum: [-0.03, 1.25], fossa: 0.13, marginal: 0.09, lingualRidge: 0.12, labial: [0.03, 0.05] },
  L1: { edge: [0.93, -0.93, 0.018, 0.02, 0.76, 0.76], slope: 0, line: [-0.12, 0, -0.02], thick: 0.115, contour: [0.86, 0.85, 0.24, 0.22],
    n: 2.15, taper: 0.4, cingulum: [0, 0.8], fossa: 0.17, marginal: 0.025, labial: [0.012, 0], mamelon: 0.007 },
  L2: { edge: [0.93, -0.88, 0.02, 0.05, 0.75, 0.5], slope: 0.028, line: [-0.12, 0.07, -0.02], thick: 0.118, contour: [0.85, 0.77, 0.24, 0.22],
    n: 2.15, taper: 0.4, cingulum: [-0.12, 0.85], fossa: 0.17, marginal: 0.035, labial: [0.014, 0], mamelon: 0.006 },
  L3: { tip: [0.12, 0.86, 0.74, 0.12], edge: [0.82, -0.77], line: [-0.06, 0.03, -0.04], thick: 0.15, contour: [0.77, 0.6, 0.27, 0.23],
    n: 2, taper: 0.42, cingulum: [-0.08, 0.95], fossa: 0.08, marginal: 0.045, lingualRidge: 0.05, labial: [0.02, 0.035] },
  pU1: { edge: [0.94, -0.88, 0.025, 0.07, 0.7, 0.4], slope: 0.008, line: [0.02, 0, -0.03], thick: 0.15, contour: [0.72, 0.62, 0.2, 0.22],
    n: 2.4, taper: 0.34, cingulum: [-0.03, 1.15], fossa: 0.16, marginal: 0.07, labial: [0, 0], bulge: 0.05, primary: true },
  pU2: { edge: [0.9, -0.8, 0.035, 0.13, 0.6, 0.2], slope: 0.015, line: [0.02, 0, -0.04], thick: 0.155, contour: [0.72, 0.58, 0.2, 0.22],
    n: 2.25, taper: 0.34, cingulum: [-0.03, 1.1], fossa: 0.2, marginal: 0.07, labial: [0, 0], bulge: 0.05, primary: true },
  pU3: { tip: [-0.08, 0.7, 0.745, 0.1], edge: [0.77, -0.77], line: [0.05, 0, -0.05], thick: 0.17, contour: [0.56, 0.58, 0.24, 0.24],
    n: 2.05, taper: 0.36, cingulum: [-0.02, 1.2], fossa: 0.11, marginal: 0.07, lingualRidge: 0.09, labial: [0.012, 0.035], bulge: 0.06, primary: true },
  pL1: { edge: [0.93, -0.92, 0.022, 0.026, 0.72, 0.7], slope: 0, line: [-0.05, 0, -0.02], thick: 0.14, contour: [0.78, 0.77, 0.21, 0.22],
    n: 2.2, taper: 0.36, cingulum: [0, 1], fossa: 0.13, marginal: 0.035, labial: [0, 0], bulge: 0.04, primary: true },
  pL2: { edge: [0.92, -0.84, 0.024, 0.09, 0.7, 0.35], slope: 0.022, line: [-0.05, 0.05, -0.02], thick: 0.14, contour: [0.77, 0.67, 0.21, 0.22],
    n: 2.2, taper: 0.36, cingulum: [-0.06, 1], fossa: 0.14, marginal: 0.045, labial: [0, 0], bulge: 0.04, primary: true },
  pL3: { tip: [0.09, 0.79, 0.705, 0.1], edge: [0.78, -0.76], line: [0, 0.02, -0.04], thick: 0.16, contour: [0.64, 0.55, 0.24, 0.23],
    n: 2.05, taper: 0.38, cingulum: [-0.04, 1], fossa: 0.08, marginal: 0.05, lingualRidge: 0.05, labial: [0.01, 0.03], bulge: 0.05, primary: true },
};
const isFront = kind => kind === "incisor" || kind === "canine";
// Generic calls (no slot) get the commonest tooth of that kind.
const DEFAULT_SLOT = { incisor: 1, canine: 3, premolar: 5, molar: 6 };
function shapeFor(kind, arch, slot, primary) {
  let s = slot || (primary && kind === "molar" ? 5 : DEFAULT_SLOT[kind]);
  const table = isFront(kind) ? FRONT : BACK, a = arch === "L" ? "L" : "U";
  return { key: (primary ? "p" : "") + a + s, shape: table[(primary ? "p" : "") + a + s] || table[a + DEFAULT_SLOT[kind]] };
}

/* A superellipse point at angle phi: the point and nothing else, so callers can shape it. */
function superellipse(phi, n) {
  const c = Math.cos(phi), s = Math.sin(phi), r = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
  return [r * c, r * s];
}
/* A value given at the mesial, distal, facial and lingual, carried smoothly round the crown. */
const around = (phi, [me, di, fa, li]) => { const c = Math.cos(phi), s = Math.sin(phi); return c * c * (c > 0 ? me : di) + s * s * (s > 0 ? fa : li); };

/* ---- The chewing surface as a height field, in units of half the crown width so slopes are true angles ---- */
function lobes(shape, ad, ay) {
  const list = [], cusps = shape.cusps, fine = shape.fine ?? 1, broad = cusps.length >= 4;
  const dir = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
  const turn = ([x, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - z * s, x * s + z * c]; };
  cusps.forEach(([m, b, y, tm, tb, size, rib = 1], i) => {
    const X = m, Z = b * ad, tri = dir(tm - m, (tb - b) * ad), out = Math.sign(b) || 1;
    // Ridges: [direction x, z, change of slope, sharpness, start]. A ridge runs down from the tip more gently than the inclines
    // beside it; the narrow steeper ones are the supplemental grooves on either side of a triangular ridge, starting clear of the tip.
    const v = 0.5 + 0.5 * Math.sin(i * 2.4 + cusps.length * 1.7 + m * 5), ridges = [
      [...tri, (broad ? -.27 : -.4) * rib, 11, 0], [...dir(1, -0.2 * out), broad ? -.292 : -.46, 8, 0], [...dir(-1, -0.2 * out), broad ? -.292 : -.46, 8, 0], [0, out, 0.3, 2, 0],
      [...turn(tri, 0.5 + 0.12 * v), (0.13 + 0.06 * v) * fine * rib, 38, 0.2], [...turn(tri, -0.62 + 0.14 * v), (0.19 - 0.06 * v) * fine * rib, 38, 0.2],
    ];
    if (fine > 1) ridges.push([...turn(tri, 0.98 - 0.1 * v), 0.14 * (fine - 0.6), 44, 0.24], [...turn(tri, -1.02 + 0.1 * v), 0.14 * (fine - 0.6), 44, 0.24]);
    if (shape.oblique && (shape.oblique[0] === i || shape.oblique[1] === i)) {
      const o = cusps[shape.oblique[shape.oblique[0] === i ? 1 : 0]];
      const to = dir(o[0] - m, (o[1] - b) * ad);
      for (let k = ridges.length - 1; k > 3; k--) if (ridges[k][0] * to[0] + ridges[k][1] * to[1] > 0.8) ridges.splice(k, 1);
      // The distobuccal triangular ridge joins the distal ridge of the
      // mesiolingual cusp. Blend their flanks so the crossing stays a
      // saddle and the two separate cusp tips remain legible from above.
      ridges[0][2] *= .69;
      ridges.push([...to, -.09, 12, 0]);
    }
    list.push({ X, Z, Y: y * ay, r0: 0.22 * size, s: (broad ? .89 : 1.08) / size, ridges, seg: null,
      fine: broad ? fine*rib : 0, tri, variation:v });
  });
  for (const [m, b0, b1, y0, y1] of [shape.mesial, shape.distal])
    list.push({ X: m, Z: b0 * ad, dz: (b1 - b0) * ad, Y: y0 * ay, dy: (y1 - y0) * ay, r0: 0.14, s: 0.86, sag: 0.025 * ay, bow: -0.09 * Math.sign(m), seg: true });
  const n = list.length, nc = cusps.length, G = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let g;
    if (j < nc) g = shape.pairs?.[`${i}-${j}`] ?? 1;
    else g = i < nc ? 0.12 : 0;
    G[i * n + j] = g;
  }
  return { list, n, nc, G };
}
/* The bridge across an upper molar is a curved ridge between two cusp tips.
   A shared, low saddle keeps the triangular ridges distinct from it. Its
   two fossae lie on opposite sides, with a much lighter notch in between. */
function upperTable(shape, ad, ay) {
  const [db, ml, strength] = shape.oblique, A=shape.cusps[db], B=shape.cusps[ml];
  const dx=B[0]-A[0], dz=(B[1]-A[1])*ad, len=Math.hypot(dx,dz);
  const loss=.052+.071*(.42-strength);
  return (x,z,y) => {
    const t=clamp(((x-A[0])*dx+(z-A[1]*ad)*dz)/(len*len),0,1);
    const mid=4*t*(1-t);
    const dist=((z-A[1]*ad)*dx-(x-A[0])*dz)/len+.048*mid*(1.27-.57*t);
    const y0=(mix(A[2],B[2],t)-loss*mid)*ay;
    const slope=.78*(Math.sqrt(dist*dist+.009)-.09487);
    const diff=y0-slope-y;
    // Soft maximum only in the saddle. Never raise the peak of a cusp.
    return y + smooth(0,.19,t)*smooth(1,.81,t)*.5*(diff+Math.sqrt(diff*diff+.00145));
  };
}

/* Fissures are cuts in the height field. The broad walls and a narrower
   floor share their centreline. The naturally wandering coordinates come
   from the same function that shapes the cusps. */
function sulci(shape) {
  const upper=!!shape.oblique, primary=!!shape.primary;
  const scale=primary ? .86 : 1;
  const mesial=shape.pits[1][0], distal=shape.pits[2][0];
  const blade = d => {
    if (d>.34 || d<-.34) return 0;
    const r=d*d;
    return .53*Math.exp(-r*35) + .32*Math.exp(-r*310) + .15*Math.exp(-r*2500);
  };
  return (m,b) => {
    let f=0;
    // Forks at the mesial and distal triangular fossae die out before the
    // marginal ridge reaches the proximal contact.
    if (Math.abs(m)>.29 && Math.abs(b)<.42) {
      const d=(m>0 ? m-mesial : distal-m), s=m>0 ? 1 : -1;
      const lateral=b-(upper ? .035*s : -.038);
      const v=Math.abs(lateral);
      const bend=.36*v-.024*Math.sin(15*v+s)+.26*v*v;
      f += .62*blade((d-bend)*1.53)*smooth(.335,.055,v)*smooth(-.21,-.05,d);
    }
    if (!upper) return f*.68*scale;
    // Central, transverse and distal grooves on the two sides of the
    // oblique ridge. Follow through into the buccal and lingual grooves.
    const centre=.025+.061*Math.cos(4.2*(m-.1))+.015*Math.sin(12*m+.8);
    const transverse=.23+.77*Math.max(smooth(.01,.185,m),smooth(-.18,-.44,m));
    const trunk=blade(b-centre)*transverse*smooth(distal-.21,distal+.08,m)*smooth(mesial+.19,mesial-.08,m);
    const buccal=blade(m-(.113-.169*b+.034*Math.sin(7*b)))*smooth(-.03,.15,b)*smooth(.88,.34,b);
    const lingual=blade(m-(-.46-.43*b+.034*Math.cos(9*b)))*smooth(.12,-.13,b)*smooth(-.82,-.36,b);
    const main=Math.max(buccal,lingual);
    f+=Math.max(trunk,main)+.28*Math.min(trunk,main);
    return f*scale;
  };
}

const K = 0.022, TIGHT = 0.07, WIDE = 0.18;
/* Height at (X, Z), and how much of it is groove (0 to 1, for shading). `cross` is the groove over a marginal ridge. */
function backSurface(shape, ad, ay, seed) {
  const { list, n, nc, G } = lobes(shape, ad, ay), pits = shape.pits.map(([m, b, depth, size]) => [m, b * ad, depth, 1 / (2 * size * size)]), L = new Float64Array(n), E = new Float64Array(n), W = new Float64Array(n);
  const crossM = shape.mesial[5], crossD = shape.distal[5], w1 = 2.3 + seed * 0.7, w2 = 4.1 + seed * 1.3;
  const molar = shape.cusps.length >= 4;
  const veins = new Float64Array(n);
  const bridge=shape.oblique ? upperTable(shape,ad,ay) : null;
  const incise=molar ? sulci(shape) : null;
  const out = { y: 0, groove: 0, pair: -1, meeting: 0, own: 0, L, G, n };
  const at = (X0, Z0) => {
    // A slight wander, so that grooves are never ruled lines.
    const X = X0 + 0.018 * Math.sin(w1 * 2 * Z0 + seed * 5) + 0.008 * Math.sin(w2 * 3 * Z0 + 1.7 * X0), Z = Z0 + 0.018 * Math.sin(w1 * 1.7 * X0 + seed * 3 + 1) + 0.008 * Math.sin(w2 * 2.6 * X0 - Z0);
    let top = -1e9;
    for (let i = 0; i < n; i++) {
      const c = list[i]; let h;
      if (c.seg) {
        const t = clamp((Z - c.Z) / c.dz, 0, 1), bow = c.bow * 4 * (t - 0.5) * (t - 0.5), dx = X - c.X - bow, dz = Z - (c.Z + c.dz * t);
        h = c.Y + c.dy * t - c.sag * 4 * t * (1 - t) - c.s * (Math.sqrt(dx * dx + dz * dz + c.r0 * c.r0) - c.r0);
      } else {
        const dx = X - c.X, dz = Z - c.Z, r2 = dx * dx + dz * dz, r = Math.sqrt(r2) + 1e-9, ux = dx / r, uz = dz / r;
        let s = c.s; const far = r < 0.42 ? r : 0.42;
        for (const q of c.ridges) { const e = q[3] * (ux * q[0] + uz * q[1] - 1); if (e > -8) s += q[2] * Math.exp(e) * (q[4] ? smooth(q[4] * 0.6, 0.42, far) : 1); }
        if (shape.oblique) s = .5*(s+.255+Math.sqrt((s-.255)**2+.010));
        h = c.Y - s * (Math.sqrt(r2 + c.r0 * c.r0) - c.r0);
        // Tapered supplemental grooves diverge from each fossa on either
        // side of its triangular ridge. Stop before the tip or the rim.
        veins[i] = 0;
        if (c.fine && r>.16 && r<.74) {
          const run = dx*c.tri[0] + dz*c.tri[1];
          if (run > .14) {
            const across = dx*c.tri[1] - dz*c.tri[0];
            const drift = c.variation*.05 + .034*Math.sin(8*run+seed*11+i);
            const edge = (across>0 ? .182 : .142) + drift + .033*(i%2);
            const end = (across>0 ? .28 : .21)+.11*c.variation;
            const taper = smooth(end-.095,end+.12,run)*smooth(.67,.51,run);
            const width = .018+.021*taper;
            const arc = edge + .037*Math.sin((run-.25)*6+i) - .17*(run-.32);
            const fine = c.fine*taper*bell(Math.abs(across),arc,width);
            h -= .024*fine;
            veins[i] = fine;
          }
        }
      }
      L[i] = h; if (h > top) { top = h; out.own = i; }
    }
    let sum = 0; for (let i = 0; i < n; i++) { const e = (L[i] - top) / K; if (e > -16) sum += Math.exp(e); }
    const M = top + K * Math.log(sum);
    for (let i = 0; i < n; i++) { const g = L[i] - M; E[i] = g > -TIGHT * 9 ? Math.exp(g / TIGHT) : 0; W[i] = g > -WIDE * 7 ? Math.exp(g / WIDE) : 0; }
    let tight = 0, wide = 0, join = 0, best = 0; out.pair = -1;
    for (let i = 0; i < nc; i++) { if (W[i] < 1e-3) continue; for (let j = i + 1; j < n; j++) {
      const g = G[i * n + j]; if (!g || W[j] < 1e-3) continue;
      if (g > 0) { const e = g * E[i] * E[j]; tight += e; wide += g * W[i] * W[j]; if (j < nc && e > best) { best = e; out.pair = i * n + j; } }
      else join -= g * W[i] * W[j];
    } }
    // The groove over a marginal ridge (deep only on the upper first premolar).
    const over = (crossM ? crossM * bell(X, shape.mesial[0], 0.14) : 0) + (crossD ? crossD * bell(X, shape.distal[0], 0.14) : 0);
    const nick = over > 0.01 ? over * Math.exp(-Math.sqrt(Z * Z + 1e-4) / 0.05) : 0;
    tight = tight / (1 + 0.45 * tight); wide = wide / (1 + 0.5 * wide);
    let bowl = 0; for (const q of pits) { const dx = X - q[0], dz = Z - q[1], e = (dx * dx + dz * dz) * q[3]; if (e < 9) bowl += q[2] * Math.exp(-e); }
    const cuspGroove = bridge ? .017 : molar ? .054 : .09;
    const table = bridge ? bridge(X,Z,M) : M;
    out.y = table - cuspGroove*tight - (bridge ? .026 : .05)*wide + (bridge ? 0 : .075)*join - .07*nick - bowl;
    if (molar) {
      // The base of a fossa is shallower than the raw intersection of
      // two steep slopes. Retain individual tip heights and marginal ridges.
      const recess = 1-out.y/ay;
      out.y += .25*smooth(.08,.41,recess)*recess*ay;
    }
    const cut=incise ? incise(X,Z/ad) : 0;
    out.y -= .071*cut;
    // Fading a groove across an oblique ridge is an optical choice. At
    // the rim the cusp junction itself determines where the walls fold in.
    out.meeting = best;
    out.groove = Math.min(1, (bridge ? .56 : 1.35)*tight + .7*nick + .48*veins[out.own] + .82*cut);
    return out;
  };
  return at;
}

/* ---- The incisal edge as a height field: its profile along m, rounded across b ---- */
function frontSurface(shape, ad, ay, seed) {
  const [em, ed] = shape.edge, [lb, twist, bow] = shape.line, tip = shape.tip;
  const lineAt = m => (lb + twist * m + bow * m * m) * ad;
  const thickAt = m => shape.thick * ad * (tip ? 1 + 0.45 * bell(m, tip[0], 0.32) : 1) * (1 - 0.25 * smooth(0.55, 1, Math.abs(m)));
  let profile;
  if (tip) {
    const [tm, ym, yd, r] = tip, rise = (d, end) => (Math.sqrt(d * d + r * r) - r) / (Math.sqrt(end * end + r * r) - r);
    profile = m => { const d = m - tm, end = d > 0 ? em - tm : tm - ed, t = Math.abs(d) / end; return 1 - (1 - (d > 0 ? ym : yd)) * (rise(Math.abs(d), end) + 0.1 * Math.sin(Math.PI * Math.min(1, t)) * t); };
  } else {
    const [, , dm, dd, sm, sd] = shape.edge, k = shape.mamelon || 0;
    profile = m => {
      const u = clamp((m - sm) / (em - sm), 0, 1.2), v = clamp((-m - sd) / (-ed - sd), 0, 1.2);
      // Three soft mamelons; the middle one is the smallest [A].
      const scallop = k ? k * (Math.pow(Math.abs(Math.cos((m + 0.02) * Math.PI * 1.5)), 0.9) - 1) * smooth(0.98, 0.6, Math.abs(m)) : 0;
      return 1 - dm * Math.pow(u, 2.4) - dd * Math.pow(v, 2.1) - shape.slope * smooth(0.6, -1, m) + scallop;
    };
  }
  const out = { y: 0, groove: 0, pair: -1 }, drop = 0.075;
  const at = (X, Z) => { const t = clamp((Z - lineAt(X)) / thickAt(X), -1.02, 1.02); out.y = profile(X) * ay - drop * (1 - Math.sqrt(1 - 0.9 * t * t)) / 0.684; return out; };
  return { at, lineAt, thickAt, profile, em, ed };
}

// Canonical coordinates for the optional close-up detail atlas. Its source is
// the very same field as the occlusal mesh. An atlas cell covers one crown,
// with an eight-texel gutter at each edge and no patient-specific information.
export const posteriorKeys = Object.freeze(["U4","U5","U6","U7","L4","L5","L6","L7","pU4","pU5","pL4","pL5"]);
const seedFor = key => [...key].reduce((s,c) => (s*31+c.charCodeAt(0))%997,7)/997;
export function posteriorField(key, ad, ay) {
  if (!posteriorKeys.includes(key)) throw new Error("Unknown posterior tooth " + key);
  return backSurface(BACK[key],ad,ay,seedFor(key));
}

/* ---- Building one crown, mesial toward +x ---- */
const templates = new Map(), MAX_TEMPLATES = 96;
function buildTemplate(kind, arch, w, d, crown, neck, cej, slot, primary, neckSkew) {
  const { key, shape } = shapeFor(kind, arch, slot, primary), front = isFront(kind);
  const H = w / 2, ad = d / w, ay = crown / H;                       // everything below is in half-widths
  const seed = seedFor(key);
  const [nu, nv] = neck || (front ? [0.72, 0.88] : [0.8, 0.82]);
  // Grid of the top surface (GU by GV cells), then NS rings of wall ending exactly on the cervical line, then the underside.
  const [GU, GV, NS] = front ? (kind === "canine" ? [40, 8, 44] : [44, 6, 44]) : kind === "premolar" ? [38, 38, 20] : [42, 42, 17];
  const P = 2 * (GU + GV), nTop = (GU + 1) * (GV + 1), nWall = NS * P, count = nTop + nWall + P + 1;
  const pos = new Float64Array(count * 3), nor = new Float32Array(count * 3), groove = new Float32Array(count), top = new Uint8Array(count);
  const F = front ? frontSurface(shape, ad, ay, seed) : null;
  const field = front ? F.at : backSurface(shape, ad, ay, seed);

  // Footprint at the height of contour, normalised so the crown is exactly w by d.
  const raw = phi => {
    let [m, b] = superellipse(phi, shape.n);
    const li = Math.max(0, -b), di = Math.max(0, -m);
    m *= 1 - (shape.taper || 0) * (front ? Math.pow(li, 1.4) : li);
    if (shape.distalTaper) b *= 1 - shape.distalTaper * di * di;
    if (front) m += shape.cingulum[0] * li * li * 0.6;
    m += (shape.skew || 0) * b;
    if (shape.bulge && !front) b += shape.bulge * bell(m, 0.35, 0.42) * smooth(0.2, 0.9, b);      // mesiobuccal cervical ridge
    if (shape.corner) { const k = 1 + shape.corner * Math.sin(2 * phi) ** 2; m *= k; b *= k; }
    return [m, b];
  };
  const ext = { m0: 1e9, m1: -1e9, b0: 1e9, b1: -1e9 };
  for (let i = 0; i < 360; i++) { const [m, b] = raw(i / 360 * TAU); ext.m0 = Math.min(ext.m0, m); ext.m1 = Math.max(ext.m1, m); ext.b0 = Math.min(ext.b0, b); ext.b1 = Math.max(ext.b1, b); }
  const footprint = phi => { const [m, b] = raw(phi); return [(2 * m - ext.m0 - ext.m1) / (ext.m1 - ext.m0), (2 * b - ext.b0 - ext.b1) / (ext.b1 - ext.b0) * ad]; };

  // Rim of the top surface.
  const rimAt = front
    ? phi => { const [c, s] = superellipse(phi, 2.6), m = mix(F.ed, F.em, (c + 1) / 2); return [m, F.lineAt(m) + F.thickAt(m) * s]; }
    : phi => { const [m, b] = footprint(phi), r = around(phi, shape.rim); return [m * r, b * r]; };

  // Perimeter angles: evenly spaced by arc length, with a vertex on every groove that leaves over the rim.
  const arcTable = f => { const t = [0]; let [x, z] = f(0); for (let i = 1; i <= 720; i++) { const [a, b] = f(i / 720 * TAU); t.push(t[i - 1] + Math.hypot(a - x, b - z)); x = a; z = b; } return t; };
  const invert = (t, s) => { const L = t[720]; s = ((s % L) + L) % L; let lo = 0, hi = 720; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (t[c] <= s) lo = c; else hi = c; } return (lo + (s - t[lo]) / (t[hi] - t[lo] || 1)) / 720 * TAU; };
  const spread = (t, anchors) => {
    // anchors: [index, angle], index ascending; even spacing by arc length between them.
    const out = new Float64Array(P), len = t[720], S = a => { const x = ((a / TAU) % 1 + 1) % 1 * 720, i = Math.min(719, Math.floor(x)); return t[i] + (t[i + 1] - t[i]) * (x - i); };
    anchors.forEach(([i0, a0], k) => {
      const [i1, a1] = anchors[(k + 1) % anchors.length], n = ((i1 - i0) % P + P) % P || P; let s0 = S(a0), s1 = S(a1); if (s1 <= s0) s1 += len;
      for (let i = 0; i < n; i++) out[(i0 + i) % P] = invert(t, s0 + (s1 - s0) * i / n);
    });
    return out;
  };
  // Perimeter index 0 is the mesiolingual corner of the grid, running along the mesial edge to facial, distal, lingual.
  const corners = [0, GV, GV + GU, 2 * GV + GU];
  let rimPhi, wallPhi; const exits = [];
  if (front) {
    const a = 0.3; rimPhi = spread(arcTable(rimAt), [[0, -a], [GV, a], [GV + GU, Math.PI - a], [2 * GV + GU, Math.PI + a]]);
    // The wall below spreads out evenly from the ends of the edge, which carry only a few vertices of their own.
    const t = arcTable(footprint), shift = GV / 2 / P; wallPhi = new Float64Array(P);
    for (let i = 0; i < P; i++) wallPhi[i] = invert(t, (i / P - shift) * t[720]);
  } else {
    // Find where cusp-to-cusp grooves cross the rim.
    const N = 240, g = new Float64Array(N), who = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const [x, z] = rimAt(i / N * TAU), f = field(x, z);
      g[i] = shape.oblique ? f.meeting : f.groove;
      who[i] = f.pair;
    }
    for (let i = 0; i < N; i++) if (g[i] > 0.45 && who[i] >= 0 && g[i] >= g[(i + N - 1) % N] && g[i] > g[(i + 1) % N]) exits.push(i / N * TAU);
    // The grid's own corners sit on the diagonals, or a little to one side when a groove leaves the crown there.
    const base = corners.map((i, k) => { const q = (k - 0.5) * Math.PI / 2; let a = q; for (const e of exits) { const da = Math.atan2(Math.sin(q - e), Math.cos(q - e)); if (Math.abs(da) < 0.3) a = e + (da < 0 ? -0.3 : 0.3); } return [i, a]; });
    const t = arcTable(footprint), even = spread(t, base), anchors = [...base];
    for (const a of exits) {
      let best = -1, bd = 1e9; for (let i = 0; i < P; i++) { const e = Math.abs(Math.atan2(Math.sin(even[i] - a), Math.cos(even[i] - a))); if (e < bd) { bd = e; best = i; } }
      if (anchors.every(([i]) => Math.min(Math.abs(i - best), P - Math.abs(i - best)) > 2)) anchors.push([best, a]);
    }
    rimPhi = wallPhi = spread(t, anchors.sort((x, y) => x[0] - y[0]));
  }
  // How far a groove presses into the outline at the rim (0) and at the height of contour (1).
  const pressed = (phi, level) => {
    let r = 0;
    for (const a of exits) {
      const g = shape.grooves && shape.grooves[Math.sin(a) > 0 ? "buccal" : "lingual"]; if (!g) continue;
      const da = Math.atan2(Math.sin(phi - a), Math.cos(phi - a)); r += g[level] * Math.exp(-(Math.abs(da) ** 1.6) / (level ? 0.05 : 0.022));
    }
    return r;
  };

  /* Top surface: a grid stretched to the rim, relaxed, then pulled onto the groove lines. */
  const gid = (i, j) => j * (GU + 1) + i;                             // i along m (0 = distal), j along b (0 = lingual)
  const ring0 = new Int32Array(P); { let k = 0;
    for (let j = 0; j < GV; j++) ring0[k++] = gid(GU, j); for (let i = GU; i > 0; i--) ring0[k++] = gid(i, GV);
    for (let j = GV; j > 0; j--) ring0[k++] = gid(0, j); for (let i = 0; i < GU; i++) ring0[k++] = gid(i, 0); }
  const gx = new Float64Array(nTop), gz = new Float64Array(nTop), fixed = new Uint8Array(nTop);
  for (let k = 0; k < P; k++) { const phi = rimPhi[k]; let [x, z] = rimAt(phi); if (exits.length) { const r = 1 - pressed(phi, 0); x *= r; z *= r; } const v = ring0[k]; gx[v] = x; gz[v] = z; fixed[v] = 1; }
  // Start from a blend of the opposite sides (a Coons patch), then relax.
  for (let j = 1; j < GV; j++) for (let i = 1; i < GU; i++) {
    const s = i / GU, t = j / GV, v = gid(i, j), A = gid(0, j), B = gid(GU, j), C = gid(i, 0), D = gid(i, GV), c00 = gid(0, 0), c10 = gid(GU, 0), c01 = gid(0, GV), c11 = gid(GU, GV);
    for (const a of [gx, gz]) a[v] = (1 - s) * a[A] + s * a[B] + (1 - t) * a[C] + t * a[D] - ((1 - s) * (1 - t) * a[c00] + s * (1 - t) * a[c10] + (1 - s) * t * a[c01] + s * t * a[c11]);
  }
  const turn = (a,b,c) => (gx[b]-gx[a])*(gz[c]-gz[a]) - (gz[b]-gz[a])*(gx[c]-gx[a]);
  // Opposing cusps may project two neighbours onto the same point.
  // Accept a step only if every adjoining quad can still split into
  // two outward-facing triangles along at least one diagonal.
  const splits = a => {
    const b=a+1, c=b+GU+1, d=c-1;
    return (turn(a,b,c)>1e-6 && turn(a,c,d)>1e-6) ||
           (turn(a,b,d)>1e-6 && turn(b,c,d)>1e-6);
  };
  const relax = n => { for (let k = 0; k < n; k++) for (let j = 1; j < GV; j++) for (let i = 1; i < GU; i++) { const v = gid(i, j); if (fixed[v]) continue;
    gx[v] += 0.9 * ((gx[v - 1] + gx[v + 1] + gx[v - GU - 1] + gx[v + GU + 1]) / 4 - gx[v]); gz[v] += 0.9 * ((gz[v - 1] + gz[v + 1] + gz[v - GU - 1] + gz[v + GU + 1]) / 4 - gz[v]); } };
  const onGroove = new Uint8Array(nTop), between = new Int16Array(nTop).fill(-1);
  if (!front) {
    relax(14);
    // Move one end of every grid edge that a groove crosses onto the crossing, so each fissure runs along mesh edges.
    const n = shape.cusps.length + 2, LV = new Float64Array(nTop * n), own = new Uint8Array(nTop), near = new Float64Array(nTop).fill(1), sx = Float64Array.from(gx), sz = Float64Array.from(gz);
    let G; for (let v = 0; v < nTop; v++) { const f = field(gx[v], gz[v]); LV.set(f.L, v * n); own[v] = f.own; G = f.G; }
    for (let j = 1; j < GV; j++) for (let i = 1; i < GU; i++) { const v = gid(i, j), A = own[v]; for (const o of [v - 1, v + 1, v - GU - 1, v + GU + 1]) {
      const B = own[o]; if (A === B || !(G[Math.min(A, B) * n + Math.max(A, B)] > 0.3)) continue;
      const ga = LV[v * n + A] - LV[v * n + B], gb = LV[o * n + B] - LV[o * n + A]; let f = ga / (ga + gb || 1); if (f > 0.5 || f >= near[v]) continue;
      const q = field(gx[v] + (gx[o] - gx[v]) * f, gz[v] + (gz[o] - gz[v]) * f), gm = q.L[A] - q.L[B]; f = clamp(f + f * gm / (ga - gm || 1), 0, 0.6);
      { const t = field(gx[v] + (gx[o] - gx[v]) * f, gz[v] + (gz[o] - gz[v]) * f); f = clamp(f + (t.L[A] - t.L[B]) / ((ga + gb) || 1), 0, 0.6); }
      near[v] = f; sx[v] = gx[v] + (gx[o] - gx[v]) * f; sz[v] = gz[v] + (gz[o] - gz[v]) * f; onGroove[v] = 1; between[v] = Math.min(A, B) * n + Math.max(A, B);
    } }
    gx.set(sx); gz.set(sz); for (let v = 0; v < nTop; v++) if (onGroove[v]) fixed[v] = 1;
    relax(6);
    // Then slide those vertices along their fissure until they are evenly spaced, so no wall is pinched.
    const e = 0.004, around8 = [-1, 1, -GU - 1, GU + 1, -GU - 2, -GU, GU, GU + 2];
    for (let pass = 0; pass < 6; pass++) {
      for (let j = 2; j < GV - 1; j++) for (let i = 2; i < GU - 1; i++) {
        const v = gid(i, j), p = between[v]; if (p < 0) continue;
        let x = 0, z = 0, k = 0; for (const o of around8) if (between[v + o] === p) { x += gx[v + o]; z += gz[v + o]; k++; }
        if (k !== 2) continue;                                           // ends and junctions stay
        x = mix(gx[v], x / k, 0.5); z = mix(gz[v], z / k, 0.5);
        const A = Math.floor(p / n), B = p % n, gap = (a, b) => { const q = field(a, b); return q.L[A] - q.L[B]; };
        for (let q = 0; q < 2; q++) { const g0 = gap(x, z), dx = (gap(x + e, z) - g0) / e, dz = (gap(x, z + e) - g0) / e, l = dx * dx + dz * dz; if (l > 0.01) { x -= clamp(g0 * dx / l, -0.02, 0.02); z -= clamp(g0 * dz / l, -0.02, 0.02); } }
        const oldX = gx[v], oldZ = gz[v];
        gx[v] = x; gz[v] = z;
        if (!splits(v) || !splits(v-1) || !splits(v-GU-1) || !splits(v-GU-2)) {
          gx[v] = oldX; gz[v] = oldZ;
        }
      }
      relax(2);
    }
  }
  let peak = -1e9; const gy = new Float64Array(nTop), side = new Uint8Array(nTop);
  for (let v = 0; v < nTop; v++) { const f = field(gx[v], gz[v]); side[v] = f.own || 0; gy[v] = f.y; groove[v] = f.groove; if (f.y > peak) peak = f.y; }
  const fy = ay / peak;                                                // the highest vertex is exactly the crown length
  for (let v = 0; v < nTop; v++) { pos[v * 3] = gx[v]; pos[v * 3 + 1] = gy[v] * fy; pos[v * 3 + 2] = gz[v]; top[v] = 1; }

  /* Walls. */
  const neckAt = phi => {
    let [m, b] = superellipse(phi, NECK_N[kind]); const s = b;
    if (kind === "molar" && arch !== "L") m += neckSkew * s;
    if (b < 0) m *= 1 - NECK_TAPER[kind] * -b;
    return [m * nu, b * nv * ad, Math.min(1, m * m) * (m > 0 ? cej[0] : cej[1]) / H];
  };
  const crest = front ? shape.tip ? shape.tip[0] : 0 : shape.cusps[0][0];
  const sculpt = (x, z, y, s, nz) => {                                  // how far the wall stands out from its smooth form
    const Y = y / ay, u = x; let r = 0;
    if (front) {
      const cover = smooth(0, 0.12, s) * smooth(1, 0.82, s), W = 1 - 0.3 * smooth(0.55, 0.1, Y);
      if (nz > 0) {
        const f = smooth(0.1, 0.6, nz) * cover, [dep, mid] = shape.labial;
        r -= dep * f * (bell(u, 0.33, 0.12) + bell(u, -0.33, 0.12)) * smooth(0.3, 0.85, Y);
        r += mid * f * bell(u, crest, 0.2) * smooth(0.12, 0.5, Y) * (0.55 + 0.45 * smooth(1, 0.7, Y));
      } else {
        const f = smooth(0.05, 0.5, -nz) * cover, inner = u / W, c0 = shape.cingulum[0];
        // Lingual fossa between the marginal ridges, above the cingulum; ridges run from the incisal corners down to it.
        const lo = 0.26 + 0.05 * shape.cingulum[1], span = smooth(lo, lo + 0.2, Y) * smooth(0.98, 0.76, Y), half = mix(0.3, 0.62, smooth(lo, 0.8, Y)), q = (inner - c0 * smooth(0.7, 0.3, Y)) / half;
        r -= shape.fossa * f * span * Math.exp(-(q * q) * (q * q) * 0.55) * 0.75;
        r += shape.marginal * f * span * smooth(0.36, 0.62, Y) * Math.exp(-(((Math.abs(q) - 1.28) / 0.42) ** 2));
        if (shape.lingualRidge) r += shape.lingualRidge * f * span * bell(u, mix(c0, crest, smooth(0.3, 0.9, Y)), 0.13);
        if (shape.pit) r -= 0.05 * f * bell(u, c0, 0.07) * bell(Y, lo + 0.05, 0.035);
      }
    } else {
      const cover = smooth(0, 0.2, s) * smooth(1, 0.8, s);
      if (shape.ridge && nz > 0) r += shape.ridge * cover * smooth(0.2, 0.7, nz) * bell(u, crest, 0.24);
      if (shape.dent) r -= cover * smooth(0.3, 0.8, 1 - Math.abs(nz)) * (u > 0 ? shape.dent[0] : shape.dent[1]) * bell(z / ad, -0.05, 0.22) * smooth(0.75, 0.4, Y);
      if (shape.lingualGroove && nz < 0) r -= shape.lingualGroove[1] * smooth(0, 0.08, s) * smooth(0.85, 0.3, s) * bell(u, shape.lingualGroove[0], 0.07) * smooth(0.1, 0.5, -nz);
      if (shape.carabelli && nz < 0) {
        const f = shape.carabelli * smooth(0.1, 0.5, -nz) * smooth(0, 0.12, s), U = u - 0.4;
        r += f * (0.1 * Math.exp(-((U / 0.21) ** 2) - (((Y - 0.55) / 0.12) ** 2)) - 0.05 * Math.exp(-(((Y - 0.72 + 1.6 * U * U) / 0.035) ** 2) - ((U / 0.24) ** 2)));
      }
    }
    // Enamel is never optically flat.
    r += 0.0035 * smooth(0, 0.2, s) * smooth(1, 0.85, s) * (Math.sin(5.1 * u + 3.7 * Y + seed * 9) * Math.sin(6.3 * Y - 2.9 * u + seed * 4) + 0.6 * Math.sin(9.5 * Y + 4 * z + seed * 7));
    return r;
  };
  const herm = (a, b, ta, tb, t) => { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ta + (3 * t2 - 2 * t3) * b + (t3 - t2) * tb; };
  const eps = 0.02;
  for (let k = 0; k < P; k++) {
    const phi = wallPhi[k], v0 = ring0[k], X0 = pos[v0 * 3], Y0 = pos[v0 * 3 + 1], Z0 = pos[v0 * 3 + 2];
    let [cx, cz] = footprint(phi); if (exits.length) { const r = 1 - pressed(phi, 1); cx *= r; cz *= r; }
    let cy = around(phi, shape.contour) * ay; cy = Math.min(cy, Y0 - 0.12 * ay);
    const [nx, nz, ny] = neckAt(phi);
    // Horizontal way out of the crown here, and the slope the top surface leaves the rim with.
    let ox = cx - X0, oz = cz - Z0; const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const inner = field(X0 - ox * eps, Z0 - oz * eps).y * fy, slope = clamp((Y0 - inner) / eps, -6, -0.12), sl = Math.hypot(1, slope);
    const c1 = Math.hypot(cx - X0, cz - Z0, cy - Y0), c2 = Math.hypot(nx - cx, nz - cz, ny - cy);
    const li = Math.max(0, -Math.sin(phi)), a0 = front ? mix(0.75, 1.15, li) : 0.95, a1 = front ? mix(0.95, 0.75, li) : 1.05;
    let tx = ox / sl, tz = oz / sl, ty = slope / sl;
    const pull = shape.primary ? 1.05 : 0.45, il = Math.hypot(nx - cx, nz - cz) || 1, tl = Math.hypot(pull, 1), ix = (nx - cx) / il * pull / tl, iz = (nz - cz) / il * pull / tl, iy = -1 / tl;
    const total = c1 + c2, nl = Math.hypot(cx, cz / ad) || 1, hx = cx / nl, hz = cz / ad / nl;
    for (let r = 1; r <= NS; r++) {
      // Rings gather slightly toward the rim, where the form turns fastest.
      const s = r / NS, q = front ? mix(s, s * s, 0.35) : mix(s, s * s, 0.15), at = q * total; let x, y, z;
      if (r === NS) { x = nx; y = ny; z = nz; }
      else {
        if (at <= c1) { const t = at / c1; x = herm(X0, cx, c1 * a0 * tx, 0, t); z = herm(Z0, cz, c1 * a0 * tz, 0, t); y = herm(Y0, cy, c1 * a0 * ty, -c1 * a1, t); }
        else { const t = (at - c1) / c2; x = herm(cx, nx, 0, c2 * ix, t); z = herm(cz, nz, 0, c2 * iz, t); y = herm(cy, ny, -c2, c2 * iy, t); }
        const o = sculpt(x, z, y, q, hz); x += hx * o; z += hz * o;
      }
      const v = nTop + (r - 1) * P + k; pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
      // The incisal section takes in the turn of the edge, so it reads from the front as well as from above.
      if (front && y > (F.profile(clamp(x, F.ed, F.em)) - 0.1) * ay) top[v] = 1;
      groove[v] = r === 1 && !front ? groove[v0] * 0.6 : 0;
      if (!front && r > 1 && r < 7) groove[v] = groove[v0] * 0.6 * (1 - r / 7);
    }
    // Underside: one ring in from the neck, closed by a single vertex.
    const u = nTop + nWall + k; pos[u * 3] = nx * 0.55; pos[u * 3 + 1] = ny * 0.3 - 0.012 / H; pos[u * 3 + 2] = nz * 0.55;
  }
  pos[(count - 1) * 3 + 1] = -0.02 / H;
  // Ridges and hollows can move the widest point a little, so bring the crown back to exactly w by d, easing off to nothing at the neck.
  for (let pass = 0; pass < 3; pass++) for (const [q, half] of [[0, 1], [2, ad]]) {
    let lo = 1e9, hi = -1e9; for (let v = 0; v < count; v++) { lo = Math.min(lo, pos[v * 3 + q]); hi = Math.max(hi, pos[v * 3 + q]); }
    const k = 2 * half / (hi - lo), c = (lo + hi) / 2;
    for (let v = 0; v < nTop + nWall - P; v++) { const e = smooth(0.01, 0.12, pos[v * 3 + 1] / ay); pos[v * 3 + q] = mix(pos[v * 3 + q], (pos[v * 3 + q] - c) * k, e); }
  }

  /* Faces, counter-clockwise from outside for mesial toward +x. */
  const idx = [];
  // A groove can pull one corner inside the cell. Pick the inward
  // diagonal so neither triangle turns back under the chewing surface.
  for (let j = 0; j < GV; j++) for (let i = 0; i < GU; i++) {
    const a = gid(i, j), b = gid(i + 1, j), c = gid(i + 1, j + 1), e = gid(i, j + 1);
    // Split each cell along the groove if one crosses it, otherwise along the diagonal closer to the true surface.
    const ac = onGroove[a] && onGroove[c], be = onGroove[b] && onGroove[e];
    const ya = pos[a * 3 + 1] + pos[c * 3 + 1], yb = pos[b * 3 + 1] + pos[e * 3 + 1];
    let useAC = ac;
    if (ac === be) { const y = 2 * fy * field((gx[a] + gx[b] + gx[c] + gx[e]) / 4, (gz[a] + gz[b] + gz[c] + gz[e]) / 4).y; useAC = Math.abs(ya - y) <= Math.abs(yb - y); }
    if (useAC && Math.min(turn(a,b,c),turn(a,c,e)) <= 0) useAC = false;
    else if (!useAC && Math.min(turn(a,b,e),turn(b,c,e)) <= 0) useAC = true;
    if (useAC) idx.push(a, e, c, a, c, b); else idx.push(a, e, b, b, e, c);
  }
  const wv = (r, k) => r === 0 ? ring0[k % P] : nTop + (r - 1) * P + k % P;
  for (let r = 0; r <= NS; r++) for (let k = 0; k < P; k++) { const a = wv(r, k), b = wv(r, k + 1), c = wv(r + 1, k), e = wv(r + 1, k + 1); idx.push(a, b, c, b, e, c); }
  for (let k = 0; k < P; k++) idx.push(wv(NS + 1, k), wv(NS + 1, k + 1), count - 1);

  /* Normals: from the faces, then from the height field itself on the chewing surface, where the detail is finest. */
  const N = new Float64Array(count * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; }
  }
  const unitN = v => { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; for (let q = 0; q < 3; q++) nor[v * 3 + q] = N[v * 3 + q] / l; };
  for (let v = 0; v < count; v++) unitN(v);
  if (!front) for (let j = 1; j < GV; j++) for (let i = 1; i < GU; i++) {
    const v = gid(i, j), e = 0.022, x = gx[v], z = gz[v]; if (onGroove[v]) continue;   // both walls of a fissure count, so its floor keeps the average
    const dx = (field(x + e, z).y - field(x - e, z).y) * fy / (2 * e), dz = (field(x, z + e).y - field(x, z - e).y) * fy / (2 * e), l = Math.hypot(dx, 1, dz), near = Math.min(i, j, GU - i, GV - j), k = near > 2 ? 1 : near / 3;
    let a = mix(nor[v * 3], -dx / l, k), b = mix(nor[v * 3 + 1], 1 / l, k), c = mix(nor[v * 3 + 2], -dz / l, k); const m = Math.hypot(a, b, c); nor[v * 3] = a / m; nor[v * 3 + 1] = b / m; nor[v * 3 + 2] = c / m;
  }

  /* Hollows: how far the surface sits below its own smoothed form, at two scales. Drives occlusion and tint. */
  const nb = new Float64Array(count), sm = new Float64Array(pos), acc = new Float64Array(count * 3), hollow = new Float32Array(count);
  for (let t = 0; t < idx.length; t++) nb[idx[t]] += 2;
  for (let pass = 1; pass <= 9; pass++) {
    acc.fill(0);
    for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const a = idx[t + q] * 3, b = idx[t + (q + 1) % 3] * 3, c = idx[t + (q + 2) % 3] * 3; acc[a] += sm[b] + sm[c]; acc[a + 1] += sm[b + 1] + sm[c + 1]; acc[a + 2] += sm[b + 2] + sm[c + 2]; }
    for (let v = 0; v < count; v++) for (let q = 0; q < 3; q++) sm[v * 3 + q] = mix(sm[v * 3 + q], acc[v * 3 + q] / nb[v], 0.8);
    if (pass === 2 || pass === 9) for (let v = 0; v < count; v++) { let h = 0; for (let q = 0; q < 3; q++) h += (sm[v * 3 + q] - pos[v * 3 + q]) * nor[v * 3 + q]; hollow[v] += Math.max(0, h) * (pass === 2 ? 6 : 3.4); }
  }
  const blur = (a, n, same) => { for (let pass = 0; pass < n; pass++) { const sum = new Float64Array(count), k = new Float64Array(count);
    for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const u = idx[t + q], v = idx[t + (q + 1) % 3]; if (same && !same(u, v)) continue; sum[u] += a[v]; sum[v] += a[u]; k[u]++; k[v]++; }
    for (let v = 0; v < count; v++) if (k[v]) a[v] = mix(a[v], sum[v] / k[v], 0.5); } };
  blur(hollow, 2);
  if (!front) {
    // Along each fissure, even out the shading of its floor and of each wall separately, so it runs as a clean line.
    const bank = new Uint8Array(count);
    for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const u = idx[t + q], v = idx[t + (q + 1) % 3], w = idx[t + (q + 2) % 3]; if (u < nTop && onGroove[u]) { bank[u] = 1; for (const o of [v, w]) if (o < nTop && !onGroove[o]) bank[o] = 2 + side[o]; } }
    const same = (u, v) => bank[u] > 0 && bank[u] === bank[v], part = new Float32Array(count);
    for (let q = 0; q < 3; q++) { for (let v = 0; v < count; v++) part[v] = nor[v * 3 + q]; blur(part, 4, same); for (let v = 0; v < count; v++) nor[v * 3 + q] = part[v]; }
    for (let v = 0; v < nTop; v++) if (bank[v]) { const l = Math.hypot(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]) || 1; for (let q = 0; q < 3; q++) nor[v * 3 + q] /= l; }
    blur(hollow, 4, same); blur(groove, 4, same);
  }
  const index = new Uint16Array(idx), flipped = new Uint16Array(idx.length);
  for (let i = 0; i < idx.length; i += 3) { flipped[i] = idx[i]; flipped[i + 1] = idx[i + 2]; flipped[i + 2] = idx[i + 1]; }
  const relief = new Float32Array(3*count);
  const cell = posteriorKeys.indexOf(key);
  if (cell >= 0) {
    // Fade to the surface normals before the wall. Carry the original field
    // coordinates, including the adaptive grid over the fissures, through
    // the slight adjustment of width and depth at the height of contour.
    for (let v=0; v<nTop; v++) {
      const i=v%(GU+1), j=Math.floor(v/(GU+1));
      relief[3*v] = (cell%4+.5+.46875*gx[v])/4;
      relief[3*v+1] = (Math.floor(cell/4)+.5+.46875*gz[v]/ad)/3;
      relief[3*v+2] = smooth(0,3,Math.min(i,j,GU-i,GV-j));
    }
  }
  return { key, shape, front, H, ad, ay, count, relief, pos: Float32Array.from(pos, x => x * H), nor, groove, top, hollow, index, flipped, F,
    layout: { top: nTop, perimeter: P, rings: NS, neck: nTop + (NS - 1) * P } };
}

/* ---- Enamel colour ---- */
const PALETTE = { body: "#F0E7D6", neck: "#E3CDA5", tip: "#F5F0E6", edge: "#CDD8DB", halo: "#ECE7DB", groove: "#C6AC82" };
const PRIMARY_PALETTE = { body: "#F3EDE1", neck: "#E9DAC0", tip: "#F8F4EC", edge: "#DAE2E3", halo: "#F0ECE4", groove: "#D3C19E" };
let palettes = null;
const hash = id => { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };

/**
 * Build a single mirrored, shaded crown.
 * @param THREE the caller's three.js
 * @param options neck: cervix as a fraction of the crown [mesiodistal, buccolingual]; cej: rise of the cervical line at the
 *   [mesial, distal] in chart units; slot: 1 to 7 from the midline (primary 1 to 5); primary; id: Universal designation, for the
 *   tooth's own shade; crown: exact crown length (highest point), otherwise h.
 */
export function sculptCrown(THREE, kind, arch, w, d, h, mesialSign, options = {}) {
  const { neck = null, cej = [0, 0], slot = 0, primary = false, id = "", crown = 0 } = options, tall = crown || h, sign = mesialSign < 0 ? -1 : 1;
  // Build once in mesial coordinates, mirror the crown and its cervical line together.
  const key = [kind, arch, slot, primary ? 1 : 0, w, d, tall, neck, cej].join("|");
  let T = templates.get(key);
  if (!T) { T = buildTemplate(kind, arch, w, d, tall, neck, cej, slot, primary, NECK_SKEW); if (templates.size >= MAX_TEMPLATES) templates.delete(templates.keys().next().value); templates.set(key, T); }
  const { count, H, ad, ay, front } = T;
  palettes ||= [PALETTE, PRIMARY_PALETTE].map(p => Object.fromEntries(Object.entries(p).map(([k, c]) => [k, new THREE.Color(c)])));
  const C = palettes[primary ? 1 : 0], col = new THREE.Color();
  const pos = new Float32Array(T.pos), nor = new Float32Array(T.nor), base = new Float32Array(count * 3);
  const anatomy = new Float32Array(4*count);
  const own = hash(id || T.key), light = 1 + (own - 0.5) * 0.03, warm = (hash(own) - 0.5) * 0.12 + (kind === "canine" && !primary ? 0.14 : 0), a1 = own * 6, a2 = own * 11;
  for (let i = 0; i < count; i++) {
    const X = pos[i * 3] / H, Y = pos[i * 3 + 1] / H / ay, Z = pos[i * 3 + 2] / H;
    if (sign < 0) { pos[i * 3] = -pos[i * 3]; nor[i * 3] = -nor[i * 3]; }

    anatomy[4*i] = T.hollow[i];
    anatomy[4*i+1] = T.groove[i];
    anatomy[4*i+3] = own * 31;
    const under = i >= count - T.layout.perimeter - 1, g = T.groove[i], a = clamp(1 - 1.5 * T.hollow[i] - 0.1 * smooth(0.3, 1, g) - 0.1 * smooth(0.22, 0, Y) - (under ? 0.12 : 0), 0.52, 1);
    // Dentine shows through toward the neck; thick enamel is brighter at the cusps; a thin incisal edge turns translucent.
    const drift = 0.5 + 0.25 * Math.sin(2.3 * X + 1.9 * Y + a1) + 0.25 * Math.sin(3.1 * Z - 2.7 * Y + a2);
    col.copy(C.body).lerp(C.neck, clamp(0.78 * smooth(0.5, 0, Y) + warm + 0.07 * (drift - 0.5), 0, 1));
    if (front) {
      const below = T.F.profile(clamp(X, T.F.ed, T.F.em)) - Y;                    // distance from the edge, in crown lengths
      const lobe = X + .025 + .032*Math.sin(X*4+own*8) + .03*(own-.5);
      const dentine = .5 + .5*Math.cos(lobe*Math.PI*3)*(primary || T.shape.tip ? .3 : 1);
      col.lerp(C.tip, 0.35 * smooth(0.2, 0.5, Y) * smooth(0.95, 0.6, Y));
      anatomy[4*i+2] = (T.shape.tip ? .42 : primary ? .64 : .88)
        * smooth(.254-.119*dentine,.03,below)*smooth(.001,.018,below);
      col.lerp(C.edge, (T.shape.tip ? .26 : primary ? .38 : .51) * smooth(.235 - .112*dentine, .028, below));
      col.lerp(C.halo, .63 * smooth(.041, .010, below));
    } else {
      col.lerp(C.tip, 0.55 * smooth(0.62, 1, Y));
      col.lerp(C.groove, 0.26 * smooth(0.5, 0.95, g) * smooth(0.03, 0.14, T.hollow[i]));   // only where the fissure is deep
    }
    const k = a * light * (1 + 0.018 * (drift - 0.5));
    base[i * 3] = Math.min(1, col.r * k); base[i * 3 + 1] = Math.min(1, col.g * k); base[i * 3 + 2] = Math.min(1, col.b * k);
  }
  const g = new THREE.BufferGeometry(), index = new Uint16Array(sign > 0 ? T.index : T.flipped);
  const relief = T.relief.slice();
  if (sign<0) for (let i=2; i<relief.length; i+=3) relief[i] = -relief[i];
  g.setAttribute("relief", new THREE.BufferAttribute(relief, 3));
  g.setAttribute("anatomy", new THREE.BufferAttribute(anatomy, 4));
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
  // Where things are in the vertex list: `top` grid vertices, then `rings` rings of `perimeter` vertices, the last one (from `neck`) on the cervical line.
  g.userData.sculpt = { tooth: T.key, ...T.layout };
  g.setAttribute("color", new THREE.BufferAttribute(base,3));
  g.setAttribute("proximity", new THREE.BufferAttribute(new Float32Array(count*2),2));
  return g;
}
