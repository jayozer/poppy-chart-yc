import * as T from '../vendor/three.module.min.js';

// The arch and the specimen use the same crown shape and local origin.
// Borrow the full-root model for the move, starting exactly at the seat
// of its matching crown. Running the path backwards returns it there.
export function lift(jaw,detail,wide,close) {
  const scene=new T.Scene(), frame=new T.Group();
  const subject=detail.group;
  const seat=jaw.teeth.find(t=>t.id===detail.teeth[0].id);
  const roots=detail.teeth[0].body.children.slice(1);
  frame.quaternion.copy(wide.rotation);
  frame.add(jaw.group);
  scene.add(frame,subject);
  const start=seat.group.getWorldPosition(new T.Vector3());
  const rotation=seat.group.getWorldQuaternion(new T.Quaternion());
  const dest=new T.Vector3();
  seat.group.visible=false;
  for (const root of roots) root.material.transparent=true;

  function sample(t) {
    const ease=T.MathUtils.smoothstep;
    const travel=ease(t,.04,1);
    const turn=ease(t,.09,.95);
    subject.quaternion.slerpQuaternions(rotation,close.rotation,turn);
    dest.copy(detail.box.center).negate().applyQuaternion(subject.quaternion);
    subject.position.lerpVectors(start,dest,travel);
    subject.position.z+=1.6*Math.sin(Math.PI*travel);
    for (const root of roots) root.material.uniforms.visibility.value=ease(t,.06,.36);
    jaw.archOpacity.value=1-ease(t,.08,.62);
    frame.visible=jaw.archOpacity.value>0;
    // Interpolate the orthographic camera's visible span, not magnification.
    const approach=ease(t,.30,1);
    return {
      scale:1/T.MathUtils.lerp(1/wide.scale,1/close.scale,approach),
      x:close.x*travel,y:close.y*travel
    };
  }
  function restore() {
    seat.group.visible=true;
    jaw.archOpacity.value=1;
    subject.quaternion.identity();
    subject.position.copy(detail.box.center).negate();
    for (const root of roots) {
      root.material.transparent=false;
      root.material.uniforms.visibility.value=1;
    }
    frame.remove(jaw.group);
    scene.remove(subject);
  }
  return {scene,sample,restore};
}
