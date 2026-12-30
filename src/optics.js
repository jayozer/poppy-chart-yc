import * as T from '../vendor/three.module.min.js';
const surfaceVertex = /* glsl */ `
attribute vec2 proximity;
#ifdef WINDOW
attribute vec3 grown, grownNormal;
uniform float emergence, room;
uniform vec2 center;
#endif
#ifdef CROWN
attribute vec4 anatomy;
attribute vec3 relief;
varying vec3 vRelief, vAxisX, vAxisZ;
varying vec4 vEnamel;
#endif
varying vec3 vEye, vNormal, vLocal, vPigment;
varying vec2 vProximity;
void main() {
  vec3 pos=position, n=normal;
  #ifdef WINDOW
    pos=mix(pos,grown,emergence);
    pos.x+=.07*room*smoothstep(-.36,.36,pos.x-center.x)*2.-.07*room;
    n=mix(n,grownNormal,emergence);
  #endif
  vec4 eye = modelViewMatrix * vec4(pos, 1.0);
  vEye = -eye.xyz;
  vNormal = normalMatrix * n;
  vLocal = pos;
  vProximity = proximity;
  vPigment = color;
  #ifdef CROWN

    vEnamel = anatomy;
    vRelief = relief;
    vAxisX = normalize(normalMatrix[0]);
    vAxisZ = normalize(normalMatrix[2]);
  #endif
  gl_Position = projectionMatrix * eye;
}`;

// A broad key, lower bounce and two soft strip reflections in camera space. Using analytic
// emitters keeps the same light on an enamel section in all three renderers without storing a
// cube map or computing a second lighting scene every time a scene opens.
const studio = /* glsl */ `
varying vec3 vEye, vNormal, vLocal, vPigment;
varying vec2 vProximity;

uniform float scaleY, aperture, hover, mainTooth;
uniform vec2 center;
uniform float reveal, visibility, emergence, archOpacity;
uniform vec4 surround;
float sat(float f) { return clamp(f, 0.0, 1.0); }
uniform mat3 normalMatrix;
// A volume sample and its analytic local gradient. Differentiating the
// interpolant instead of neighbouring pixels keeps the saliva film soft
// as the tooth turns, including at a silhouette and on high-DPI displays.
vec4 lattice(vec4 t) {
  t=fract(t*.1031);
  t*=t+33.33;
  return fract(t*(t+t));
}
vec4 reliefAt(vec3 p) {
  vec3 i=floor(p), f=fract(p), g=f*f*(3.-2.*f), d=6.*f*(1.-f);
  vec4 a=i.x+vec4(0.,1.,59.,60.)+59.*i.y+193.*i.z;
  vec4 lo=lattice(a), hi=lattice(a+193.);
  vec4 w=mix(lo,hi,g.z), dz=hi-lo;
  vec2 rows=mix(w.xz,w.yw,g.x);
  vec2 slices=mix(dz.xz,dz.yw,g.x);
  vec3 slope=vec3(mix(w.y-w.x,w.w-w.z,g.y),rows.y-rows.x,mix(slices.x,slices.y,g.y));
  return vec4(mix(rows.x,rows.y,g.y),d*slope);
}
float volume(vec3 p) { return reliefAt(p).x; }
// Rotate the sampling grid and return the derivative to model space.
// Crossing the fine and broad fields at an angle breaks the regular
// dots that otherwise travel across a smooth crown in reflected light.
vec4 angled(vec3 p) {
  const mat3 axes = mat3(.8,.6,0., -.48,.64,.6, .36,-.48,.8);
  vec4 value = reliefAt(axes*p);
  return vec4(value.x, value.yzw*axes);
}
vec3 bump(vec3 n, vec3 slope) {
  // Both specimen views and the small, shared eruption seats are scaled.
  // Transform the direction without amplifying or erasing the film's slope.
  vec3 g=(normalMatrix*slope)*inversesqrt(dot(normalMatrix[0],normalMatrix[0]));
  return normalize(n - (g-n*dot(n,g)));
}
float strip(vec3 r, vec3 L, vec2 size, float blur) {
  vec3 right = normalize(cross(vec3(0,1,0), L));
  vec2 uv = vec2(dot(r,right),dot(r,cross(L,right)));
  vec2 d = abs(uv)-size;
  float gap = length(max(d,0.0)) + min(max(d.x,d.y),0.0);
  return smoothstep(.2,.66,dot(r,L)) * (1.0-smoothstep(-blur*.4,blur,gap));
}
vec3 light(vec3 n, vec3 eye, vec3 base, float wet, float thin) {
  vec3 key = normalize(vec3(-.62,.72,.65));
  vec3 fill = normalize(vec3(.68,-.13,.55));
  vec3 kick = normalize(vec3(.48,.55,-.50));
  vec3 r = reflect(-eye, n);
  float rim = pow(1.0-sat(dot(n, eye)), 3.0);
  // Wrapped diffuse imitates the broad transition of light in dentine and living tissue.
  vec3 irradiance = vec3(.145,.137,.134)
          + vec3(.772,.751,.731)*sat((dot(n,key)+.19)/1.19)
          + vec3(.190,.206,.231)*sat(dot(n,fill))
          + vec3(.17,.130,.129)*sat(dot(n,vec3(-.42,-.91,.01)))
          + vec3(.21,.242,.29)*sat(dot(n,kick));
  float soft = pow(sat(dot(r,key)),7.0)*.092 + pow(sat(dot(r,fill)),14.0)*.044;
  float boxes = .22*strip(r,key,vec2(.31,.108),.175)
              + 1.32*strip(r,key,vec2(.205,.050),.067)
              + .46*strip(r,fill,vec2(.038,.286),.091)
              + .23*strip(r,normalize(vec3(-.86,-.19,.1)),vec2(.046,.35),.138);
  float flash = pow(sat(dot(r,normalize(vec3(.155,.426,.89)))),220.)*.36;
  boxes += flash + .34*strip(r,normalize(vec3(-.24,.48,.894)),vec2(.147,.018),.04);
  float back = pow(sat(dot(r,kick)),5.0)*.35;
  vec3 specular = vec3(.978,.99,1.)*(soft+boxes+back)*wet*(.72+rim*2.);
  vec3 edge = vec3(.45,.68,.86)*(rim*.13+thin*.056)*wet;
  return base*irradiance + specular + edge;
}
vec3 rolloff(vec3 energy) {
  // Soft shoulder for the saliva film; leave dark tones intact.
  vec3 high = max(energy - .72, vec3(0.));
  return min(energy,vec3(.72)) + .28 * high / (high + .28);
}
`;
const enamel = studio + /* glsl */ `
varying vec4 vEnamel;
varying vec3 vRelief, vAxisX, vAxisZ;
uniform sampler2D enamelAtlas;
uniform float atlasReady;
void main() {
  vec3 V = normalize(vEye), N = normalize(vNormal);
  float along = sat(vLocal.y / scaleY);
  float width = max(length(dFdx(vLocal)),length(dFdy(vLocal)));
  float closeUp = 1. - smoothstep(.006,.019,width);
  // Each posterior table carries the mesial-facing UV of its own field.
  // Reconstruct slope in model space, mirror it on the contralateral
  // tooth and rotate into view. Filter by pixel footprint at arch scale.
  vec3 data = texture2D(enamelAtlas, vRelief.xy).rgb;
  vec2 horizontal = (data.rg * 2. - 1.) * vec2(sign(vRelief.z),1.);
  float vertical = sqrt(max(.001,1.-dot(horizontal,horizontal)));
  vec3 detail = vAxisX*horizontal.x + vAxisZ*horizontal.y + cross(vAxisZ,vAxisX)*vertical;
  float atlas = atlasReady*abs(vRelief.z);
  N = normalize(mix(N,detail,atlas*(.63+.32*closeUp)));
  vec3 p = vLocal+vec3(vEnamel.w*.038,vEnamel.w*.011,vEnamel.w*.023);
  float pattern = volume(p*8.2);
  // Subdued bundles along the growth direction under the surface film.
  const vec3 grain = vec3(32.,3.8,32.);
  vec4 threads = angled(p*grain+pattern*.83);
  vec4 bodyRidges = reliefAt(p*29.+pattern*1.2);
  vec4 speckle = angled(p*131.+bodyRidges.x*.76);
  float wisp=threads.x, slope=bodyRidges.x, fine=speckle.x;
  float side=1.-smoothstep(.64,.95,along);
  // Shallow growth ridges follow the crown, crowding near the neck.
  // They affect the direction of the reflected light, never a painted line.
  float arc = along - .16*vLocal.x*vLocal.x + .021*pattern;
  float lines = cos(arc*(364.-93.*arc) + 4.8*vLocal.x + 2.3*slope + 1.6*wisp);
  float resolve=1.-smoothstep(.0025,.009,width);
  vec3 micro=.00087*grain*threads.yzw+.016*bodyRidges.yzw+.016*resolve*speckle.yzw;
  micro.y+=.013*lines*side*resolve/scaleY;
  N=bump(N,micro*closeUp);
  float tip = smoothstep(.65,1.,along);
  float neck = 1.-smoothstep(.08,.54,along);
  float edge = vEnamel.z;
  // Calcified tissue scatters more broadly than the thin wet outer film.
  float crevice = smoothstep(.03,.23,vEnamel.x);
  float fissure = smoothstep(.28,.74,vEnamel.y)*smoothstep(.012,.128,vEnamel.x);
  float shelter = data.b;
  float depth = mix(.36*crevice+.38*fissure, .164*crevice+.87*shelter, atlas);
  float recess = smoothstep(.025,.47,shelter)*atlas;
  float glaze = (.42 + .68*pattern + .32*wisp - .14*neck) * (1.+.24*closeUp*(fine-.5));
  vec3 body = vPigment * vec3(.990,.970,.946);
  body *= 1.+.051*(pattern-.5)+(.089*(wisp-.5)+.048*(fine-.5))*closeUp;
  body += vec3(.031,.030,.028)*smoothstep(.64,.82,wisp)*side*closeUp;
  body *= mix(vec3(1.),vec3(.925,.823,.729),neck);
  // Warm lobes under cool translucent enamel. Let the transition follow
  // the actual thickness of the sculpt, with a narrow light return where
  // the edge folds back, rather than drawing a band at a fixed height.
  float veil=sat(edge*(1.08+.34*(pattern-.5)+.37*(wisp-.5)));
  float incidence=sat(dot(N,V));
  body *= 1.-veil*vec3(.235,.183,.112)*(.6+.48*incidence);
  body += veil*(1.-incidence)*vec3(.024,.049,.086);
  body += vec3(.066,.057,.033)*edge*smoothstep(.921,.993,along);
  body *= 1.-vec3(.45,.59,.72)*depth;
  body *= 1.-vec3(.14,.19,.255)*recess;
  // Soft transmission favours the face turned away from the key.
  float through = sat(-dot(N, normalize(vec3(-.57,.54,.83))));
  body += vec3(.09,.047,.029)*through*(.64+.36*tip);
  // Warm bounce beneath the marginal ridges. Keep the strongest
  // distance cues in the troughs and the slope visible in the enamel.
  float hollow = smoothstep(.035,.54,shelter)*atlas*closeUp;
  body *= 1.-vec3(.17,.20,.247)*hollow;
  body += vec3(.016,.009,.004)*hollow;
  float across = vLocal.x*surround.x;
  float contact = smoothstep(.66,1.,abs(across)) * (across<0. ? surround.y : surround.z);
  float cervical = 1.0 - smoothstep(.105,.39,along-.23*across*across);
  float adjacent = vProximity.x, collar = vProximity.y*surround.w;
  float shadow = .53*contact*(1.-.46*tip)+.48*cervical*surround.w+.60*adjacent+.50*collar;
  vec3 attenuation = 1. - vec3(.72,.88,.97)*sat(shadow);
  vec3 lit = light(N,V,body,glaze*max(.08,1.-.88*depth),veil);
  // A small soft source near the lens returns through the film on
  // a smooth vertical wall.
  vec3 reflection=reflect(-V,N);
  float widthInView=min(.12,.4*length(fwidth(reflection)));
  float diffuser = strip(reflection,normalize(vec3(-.056,.13,1.)),vec2(.105,.215),.22+widthInView);
  float catchLight = strip(reflection,normalize(vec3(.069,.17,1.)),vec2(.011,.073),.029+widthInView);
  lit+=vec3(.86,.92,1.)*(.103*diffuser+.59*catchLight)*glaze*closeUp*side*(1.-depth);
  // The strongest glints come from a thin, broken film near a cusp.
  float glint=pow(sat(dot(reflect(-V,N),normalize(vec3(.12,.52,.85)))),490.);
  lit+=vec3(.52,.54,.58)*glint*(.26+.74*tip)*(.55+.82*wisp);
  float neckFilm=smoothstep(.17,.64,collar)*(1.-smoothstep(.74,.98,collar));
  // Two optical elements in the same lamp. Vary the width with
  // the pixel footprint so inspection can resolve separate reflections
  // without sparkling at the size of the full arch.
  float rough=.012+.022*pattern+.017*(1.-glaze)+min(.12, .42*length(fwidth(reflection)));
  vec3 lamp=normalize(vec3(.38,.40,1.));
  float spill=strip(reflection,lamp,vec2(.074,.013),rough);
  float returnLight=strip(reflection,normalize(vec3(-.43,-.09,.82)),vec2(.018,.119),1.52*rough);
  float clearcoat=(spill+.61*returnLight)*(.34+.64*closeUp)*(.63+.41*wisp);
  lit += vec3(.78,.845,.94)*clearcoat*(1.-.83*depth)*glaze;
  lit += neckFilm*vec3(.17,.145,.142)*pow(sat(dot(reflection,normalize(vec3(-.2,.81,.54)))),4.);
  lit += vec3(.023,.007,.004)*(collar+.45*adjacent);
  // Light transmitted through thinner enamel picks up a cool rim and a
  // warmer, less directional core at the cervical margin.
  float rim = pow(1.-sat(dot(N,V)),2.);
  vec3 rgb = (lit + vec3(.047,.029,.023)*neck + vec3(.029,.043,.059)*edge*rim)*attenuation;
  // A small amount of transmitted light from the neighbouring crown.
  rgb += vec3(.061,.037,.023)*adjacent*(.24+.76*incidence);
  // Resolve a bead of reflected light at the enamel side of the
  // margin. Only a physical tissue neighbour supplies the contact.
  float seam = smoothstep(.39,.79,collar)*(1.-smoothstep(.78,.98,collar));
  float arcLight = pow(sat(dot(reflection,normalize(vec3(-.26,.07,1.)))),7.);
  rgb += vec3(.19,.176,.162)*seam*arcLight*(.52+.71*pattern)*closeUp;
  // Secondary enamel is lit from within the section.
  #ifdef DEVELOPING
    vec3 original=rgb;
    float edgeLight = pow(1.-incidence,1.55);
    rgb *= mix(vec3(.36,.61,.67),vec3(1.02,.89,.65),mainTooth);
    rgb += (edgeLight*.84+.062)*mix(vec3(.19,.69,.91),vec3(1.,.62,.25),mainTooth);
    rgb += mainTooth*vec3(.116,.051,.012);
    rgb=mix(rgb,original,mainTooth*emergence*.93);
  #else
    rgb += vec3(.056,.085,.13)*rim;
  #endif
  rgb += vec3(.68,.4,.13)*hover*(.1+1.3*rim);
  gl_FragColor = vec4(rolloff(rgb),visibility);
  #include <colorspace_fragment>
  gl_FragColor *= archOpacity;
}
`;

const gingiva = studio + /* glsl */ `
void main() {
  vec3 V = normalize(vEye);
  vec3 N = normalize(vNormal);
  float footprint = max(length(dFdx(vLocal)),length(dFdy(vLocal)));
  float strong = 1.0-smoothstep(.006,.023,footprint);
  // A few scales of subsurface colour, stippling and wet surface relief.
  // Fade individual frequencies as they become smaller than a pixel.
  vec3 p = vLocal;
  vec4 carrier=reliefAt(p*4.8);
  float field=carrier.x;
  float blush=volume(p*10.6+field*.88);
  vec4 cells=reliefAt(p*22.+vec3(blush,field,blush)*1.3);
  float tissue=cells.x;
  vec4 pores=angled(p*47.+tissue*.73);
  float pits=pores.x;
  vec4 filmDetail=reliefAt(p*65.+vec3(0.,field*2.,tissue));
  float fine=angled(p*131.+blush*.91).x;
  // Only the smoother attached tissue carries strong stippling.
  float attached=smoothstep(.23,.36,vPigment.g/max(vPigment.r,.001));
  float ring=sat((pits-.57)/.35);
  float resolve=1.-smoothstep(.005,.017,footprint);
  vec3 slope=.035*carrier.yzw + .042*cells.yzw
             + (.033*filmDetail.yzw-.69*ring*(1.-ring)*(.2+.80*attached)*pores.yzw)*resolve;
  N=bump(N,slope*(.40+.53*strong));
  float hue = (field-.5)*.26 + (blush-.5)*.205 + (tissue-.5)*.148;
  vec3 base = vPigment*(1.+vec3(.59,1.46,1.18)*hue + strong*(.107*(pits-.5)+.054*(fine-.5)));
  base *= 1.-vec3(.116,.174,.145)*ring*ring*attached*resolve;
  // A muted warmer trace beneath the mobile mucosa. Varies slowly and
  // carries no hard line, lesion, or diagnostic implication.
  float warm = 1.-smoothstep(.002,.060,abs(.47-volume(p*4.2+.62*blush+.21*tissue)));
  base *= 1.-vec3(.025,.131,.100)*warm*(1.-.62*attached);
  float filaments = smoothstep(.62,.74,field+.088*blush)*(.4+.6*tissue);
  base*=1.-vec3(.036,.127,.094)*filaments;
  float rim = 1.-sat(dot(N,V));
  float scatter = .19*pow(rim,1.8);
  float contact = vProximity.x;
  float meniscus=smoothstep(.39,.78,contact);
  float moisture=.105+.34*blush+.52*meniscus+.24*max(0.,.6-attached);
  moisture *= 1.+.34*resolve*(filmDetail.x-.5);
  moisture *= 1.+.19*strong*(pits-.26);
  // A thin reflected film along the true tooth-to-tissue contact.
  float filmLip=meniscus*(1.-smoothstep(.67,.95,contact));
  vec3 rgb = light(N,V,base,moisture,.0) + base*vec3(1.,.35,.18)*scatter;
  rgb *= 1.-vec3(.58,.73,.74)*contact;
  rgb += vec3(.036,.009,.005)*meniscus + filmLip*vec3(.082,.064,.056)*(.72+.48*blush);
  vec3 ray=reflect(-V,N);
  float softbox = strip(ray,normalize(vec3(-.06,.14,1.)),vec2(.079,.148),.11);
  rgb += vec3(.208,.151,.151)*strong*softbox*moisture*(.24+1.46*filmLip);
  float opacity = 1.;
  #ifdef WINDOW
    // An elliptical cut through the volume travels with the canine, even
    // when the section turns. The second halo shows the transition to enamel.
    vec2 local = (vec2(p.x,-p.y)-center)*vec2(1.14,.83);
    float distanceToCut = length(local) - aperture + .025*(field-.5);
    float opened = 1.-smoothstep(-.135,.07,distanceToCut);
    float border = 1.-smoothstep(.0,.021,abs(distanceToCut));
    float aureole = exp(-9.*abs(distanceToCut));
    float sideScatter = pow(rim,1.9);
    float falloff = smoothstep(1.1,3.,-p.y);
    float blue = smoothstep(-.24,.04,-distanceToCut)*smoothstep(0.,.12,reveal);
    rgb *= 1.-falloff*.41;
    // Silky low-frequency colour and sparse capillaries in the marginal tissue.
    float vessel = 1.-smoothstep(.001,.032,abs(volume(p*3.1+field*.32)-.42));
    rgb *= 1.-vec3(.035,.21,.22)*vessel*falloff;
    // A mottled field in the section keeps the sockets in a shared volume.
    // Cross two frequencies of ridged noise, anchored in the jaw, then taper
    // the impression towards the rim and along the margin of the gum.
    float fleck = abs(.48-volume(p*23.6+field*2.1));
    float web = (1.-smoothstep(.015,.11,fleck)) * (.5+.5*blush);
    float veins = abs(.53-volume(p*9.2+cells.x*.29));
    float lace = (1.-smoothstep(.02,.095,veins))*(.5+.5*field);
    float scatterField=(web*.45+lace*.65)*smoothstep(.74,1.45,-p.y);
    rgb+=vec3(.028,.006,.004)*scatterField;
    rgb = mix(rgb,vec3(.052,.17,.19)*(.56+.55*tissue)+sideScatter*vec3(.18,.44,.48),blue*.96);
    rgb += vec3(.62,.91,.94)*(.44*border+.135*aureole);
    rgb+=opened*vec3(.1,.32,.39)*scatterField;
    opacity = mix(1.,.08+.035*tissue+.41*sideScatter+.21*scatterField,opened);
    opacity = max(opacity,border*.8);
  #endif
  gl_FragColor = vec4(rolloff(rgb),opacity);
  #include <colorspace_fragment>
  gl_FragColor *= archOpacity;
}`;

const rootVertex = `
attribute vec4 filmSection;
attribute vec2 filmPath;
varying vec3 normalEye, point;
varying vec4 profile;
void main() {
  normalEye = normalMatrix * normal;
  point = position;
  profile = vec4(filmSection.xy / max(filmSection.zw,vec2(.001)),filmPath);
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const rootFragment = studio + `
varying vec3 normalEye, point;
varying vec4 profile;
uniform float young, hero, cutaway;
void main() {
  vec3 n = normalize(normalEye);
  float taper = smoothstep(.62,1.,profile.z);
  float tip = taper * step(.5,profile.w);
  float neck = 1.-smoothstep(.015,.28,abs(point.y));
  float crease = step(1.5,profile.w)*(1.-smoothstep(-.5,.3,profile.z))
    +(1.-step(.5,profile.w))*taper;
  vec3 grain = vec3(profile.x*3.4,point.y*1.8,profile.y*3.4);
  float structure = volume(point*13.);
  vec4 fibres = reliefAt(grain + structure*.47);
  vec3 groove = vec3(fibres.y,0.,fibres.w)*(1.-tip);
  n = bump(n,.065*groove);
  vec3 cement = mix(vec3(.67,.49,.298),vec3(.79,.67,.49),young);
  cement *= 1.+.17*(structure-.5)+.14*(fibres.x-.5);
  cement *= 1.-vec3(.09,.16,.23)*neck;
  cement *= 1.-vec3(.34,.42,.51)*crease;
  float fresnel = pow(1.-sat(n.z),1.4);
  vec3 lit=light(n,vec3(0.,0.,1.),cement,.13+.14*structure,0.)+cement*.105;
  vec3 ice=vec3(.21,.53,.63);
  vec3 bone=mix(ice, vec3(1.,.85,.60),hero);
  vec3 ray = bone*(lit*.87+.038+.39*fresnel+.07*neck);
  vec3 rgb=mix(lit,ray,cutaway);
  rgb+=vec3(.36,.32,.18)*hover*(.13+.65*fresnel);
  gl_FragColor=vec4(rolloff(rgb),visibility);
  #include <colorspace_fragment>
}`;

export function newOptics(map) {
  return {
    emergence:{value:0},room:{value:0},aperture:{value:0}, center:{value:new T.Vector2(0,1.68)}, reveal:{value:0},
    enamelAtlas:{value:map}, atlasReady:{value:map ? 1 : 0}
  };
}
export function material(shared,height,type) {
  const tissue=type==='window'||type==='gum';
  return new T.ShaderMaterial({
    name:type,vertexColors:true,transparent:type==='window',
    defines:tissue ? (type==='window'?{WINDOW:1}:{}) :
      (type==='successor'?{CROWN:1,DEVELOPING:1}:{CROWN:1}),
    vertexShader:surfaceVertex,fragmentShader:tissue?gingiva:enamel,
    uniforms:{archOpacity:{value:1},...shared,visibility:{value:1},scaleY:{value:height},surround:{value:new T.Vector4()},
      hover:{value:0},mainTooth:{value:0}}
  });
}
export function rootMaterial(shared,id,mode,developing) {
  return new T.ShaderMaterial({
    vertexShader:rootVertex,fragmentShader:rootFragment,
    uniforms:{...shared,visibility:{value:1},hero:{value:id==='27'||id==='R'?1:0},
      cutaway:{value:mode==='pair'?1:0},young:{value:developing?1:0},hover:{value:0}}
  });
}
