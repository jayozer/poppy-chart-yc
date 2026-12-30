// Growth across the guided tour, as a fraction from 0 to 1. Time is absolute
// tour seconds. The baby canine leaves between .43 and .57 in model.js, so
// that stretch runs slowly and evenly while the flanks ease in and out.
const start=4, loosen=6.1, gone=8.5, grown=11.6;
const before=.43, after=.57, pace=(after-before)/(gone-loosen);

// A cubic from a to b. The slopes at each end are in units per second.
function ease(t,from,to,a,b,slopeA,slopeB) {
  const span=to-from, u=(t-from)/span, v=1-u;
  return v*v*(1+2*u)*a + u*u*(3-2*u)*b + u*v*span*(v*slopeA-u*slopeB);
}
export function growthAt(t,reduced=false) {
  // Five still poses, one for each caption.
  if (reduced) return t<5?0:t<loosen?.24:t<gone?.48:t<10.1?.72:1;
  if (t<=start) return 0;
  if (t<loosen) return ease(t,start,loosen,0,before,0,pace);
  if (t<=gone) return before+pace*(t-loosen);
  if (t<grown) return ease(t,gone,grown,after,1,pace,0);
  return 1;
}
