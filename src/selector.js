import {rows,tooth} from './model.js';
import {drawMap} from './tooth-map.js';

const $=id=>document.getElementById(id);
const name=id=>{
  const t=tooth(id);
  return (t.primary?'Baby':'Permanent')+' '+t.name+' · '+id;
};
export const order=phase=>rows[phase].join(' ').split(' ');

// A single tab stop for each arch selector. Arrow keys walk the row or
// cross to the same side of the opposite arch. Enter and Space are native.
function toolbar(root,choose,preview,leave) {
  const buttons=()=>[...root.querySelectorAll('button')];
  const item=id=>root.querySelector('[data-id="'+id+'"]');
  function mark(id) {
    for (const button of buttons()) button.tabIndex=button.dataset.id===id?0:-1;
  }
  root.addEventListener('focusin',e=>{
    const id=e.target.dataset.id;
    mark(id);
    preview(id);
  });
  root.addEventListener('focusout',leave);
  root.addEventListener('click',e=>{
    const id=e.target.closest('button')?.dataset.id;
    if (id) choose(id,e.detail===0);
  });
  root.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey) return;
    const keys=buttons(), n=keys.length/2, i=keys.indexOf(e.target);
    if(i<0) return;
    const next={ArrowRight:i+1,ArrowLeft:i-1,ArrowUp:i%n,ArrowDown:i%n+n,Home:0,End:keys.length-1}[e.key];
    if (next===undefined) return;
    e.stopPropagation();
    e.preventDefault();
    keys[(next+keys.length)%keys.length].focus({preventScroll:true});
  });
  return {mark,item};
}

export function selectors(choose,highlight,leave) {
  const jaw=$('jawKeys'), map=$('map'), picker=$('picker'), nav=$('navigator');
  const locator=$('locator'), toggle=$('mapToggle');
  const compact=matchMedia('(max-width:960px), (max-height:570px), (pointer:coarse)');
  let selected, mapPhase, jawPhase;
  const keys=toolbar(jaw,choose,highlight,leave);
  function caption(id) {
    $('mapId').textContent=id;
    $('mapName').textContent=name(id);
  }
  const mini=toolbar(map,(id,keyboard)=>{
    const expanded=picker.open;
    if(expanded) picker.close();
    if(id!==selected) choose(id,false);
    if(keyboard&&!expanded) mini.item(id).focus({preventScroll:true});
  },caption,()=>caption(selected));
  map.onpointerover=e=>{
    const id=e.target.closest('button')?.dataset.id;
    if(id) caption(id);
  };
  map.onpointerout=()=>caption(selected);
  const sync=()=>{map.inert=compact.matches&&!picker.open};
  compact.addEventListener('change',sync);
  toggle.onclick=()=>{
    $('mapHolder').append(locator);
    map.inert=false;
    picker.showModal();
    mini.item(selected).focus({preventScroll:true});
  };
  picker.onclose=()=>{
    nav.prepend(locator);
    sync();
    caption(selected);
  };

  function show(mode,phase,id) {
    jaw.hidden=mode!=='mouth';
    nav.hidden=mode!=='focus';
    if(mode==='mouth') {
      if(phase!==jawPhase) {
        jawPhase=phase;
        jaw.replaceChildren(...order(phase).map(key=>{
          const button=document.createElement('button');
          button.type='button';
          button.dataset.id=key;
          button.setAttribute('aria-label',name(key));
          return button;
        }));
      }
      keys.mark(keys.item(id)?id:order(phase)[0]);
    }
    if(mode==='focus') {
      selected=id;
      if(phase!==mapPhase) {
        mapPhase=phase;
        drawMap(map,phase,id);
      }
      for(const b of map.querySelectorAll('button')) {
        b.setAttribute('aria-pressed',String(b.dataset.id===id));
        b.title=name(b.dataset.id);
      }
      mini.mark(id);
      caption(id);
      sync();
    }
  }
  function place(teeth,project) {
    for (const [i,t] of teeth.entries()) {
      const button=jaw.children[i];
      const [x,y,w]=project(t);
      button.style.left=x+'px';
      button.style.top=y+'px';
      button.style.width=button.style.height=w+'px';
    }
  }
  return {show,place,focus:id=>keys.item(id)?.focus({preventScroll:true}),compact};
}
