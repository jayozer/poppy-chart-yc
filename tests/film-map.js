// The Explore miniature as one transparent picture for the launch film. It keeps the crowns, places
// and paint of the exhibit: an SVG image cannot see the page's stylesheet, so the rules go inside it.
import {drawMap} from '../src/tooth-map.js';

// One unit is 1% of the map's width, as in the source. The margin holds the glow of any tooth.
const W=1200, H=1344, MARGIN=5, SPAN=100+2*MARGIN;
const share=percent=>(parseFloat(percent)+MARGIN)/SPAN;

export async function filmMap(id,phase='mixed') {
  const sheet=await fetch(new URL('../src/tooth-map.css',import.meta.url));
  if (!sheet.ok) throw Error('Could not load the tooth map styles');
  const css=await sheet.text(), root=document.createElement('div');
  drawMap(root,phase,id);
  const chosen=root.querySelector('[aria-pressed=true]');
  if (!chosen) throw Error(`Tooth ${id} is not on the ${phase} map`);
  // Paint order stands in for z-index, and these transforms for the buttons' and the selected svg's.
  root.append(chosen);
  const teeth=[...root.querySelectorAll('button')];
  const crowns=teeth.map(b=>`<g aria-pressed="${b===chosen}" transform="translate(${parseFloat(b.style.left)} ${parseFloat(b.style.top)*1.12})`
    +` rotate(${parseFloat(b.style.getPropertyValue('--turn'))})${b===chosen ? ' scale(1.07)' : ''}">${b.firstElementChild.innerHTML}</g>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-MARGIN} ${-MARGIN*1.12} ${SPAN} ${SPAN*1.12}">`
    +`<style><![CDATA[${css}]]></style>${root.firstElementChild.innerHTML}<g id="map" stroke-linejoin="round">${crowns}</g></svg>`;

  const image=document.createElement('canvas'), picture=new Image();
  image.width=W;
  image.height=H;
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try {
    picture.src=url;
    await picture.decode();
    image.getContext('2d').drawImage(picture,0,0,W,H);
  } finally {
    URL.revokeObjectURL(url);
  }
  // Both margins are 5% of their own side, so left and top convert alike.
  const points=new Map(teeth.map(b=>[b.dataset.id,[share(b.style.left),share(b.style.top)]]));
  return {image,point:otherId=>points.get(otherId)};
}
