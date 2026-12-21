import {townGates} from './town.js?v=4.84.0';

// Button art is local to each gate. Only the tiny light layers animate,
// so a stationary player doesn't keep the full map rendering.
function arch(map){
 const sea=map==='field',id='warp-'+map;
 const [deep,mid,light]=sea?['#123bb9','#009dfe','#8cfaff']:['#07584f','#0fcb83','#b2ff85'];
 const fill=key=>'url(#'+id+key+')';
 const gem=sea?'<path d="M64 48 76 68 64 88 52 68Z" fill="#d7ffff"/><path d="M64 55 71 68 64 81 57 68Z" fill="#138cff"/>':
  '<path fill="#fffdd4" d="M72 51a19 19 0 1 0 10 25A17 17 0 0 1 72 51Z"/><path fill="#fffdd4" d="m75 54 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>';
 return `<svg viewBox="0 0 128 140" aria-hidden="true" focusable="false">
  <defs>
   <radialGradient id="${id}glow"><stop stop-color="${light}"/><stop offset=".56" stop-color="${mid}" stop-opacity=".67"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
   <linearGradient id="${id}pool" x2="0" y2="1"><stop stop-color="${deep}"/><stop offset=".58" stop-color="${mid}"/><stop offset="1" stop-color="#fcffff"/></linearGradient>
   <linearGradient id="${id}gold" x2=".25" y2="1"><stop stop-color="#fff9c8"/><stop offset=".35" stop-color="#ffbf57"/><stop offset=".55" stop-color="#ae5628"/><stop offset=".77" stop-color="#ffe89a"/><stop offset="1" stop-color="#dd8834"/></linearGradient>
  </defs>
  <ellipse cx="64" cy="121" rx="55" ry="14" fill="#142b33" opacity=".48"/>
  <ellipse cx="64" cy="72" rx="64" ry="69" fill="${fill('glow')}"/>
  <ellipse cx="64" cy="115" rx="64" ry="24" fill="${fill('glow')}"/>
  <path d="M19 111V66Q19 30 64 11Q109 30 109 66V111" fill="none" stroke="${light}" stroke-opacity=".4" stroke-width="7"/>
  <ellipse cx="64" cy="119" rx="47" ry="12" fill="#205251" stroke="#503333" stroke-width="3"/>
  <ellipse cx="64" cy="116" rx="46" ry="12" fill="${deep}" stroke="${fill('gold')}" stroke-width="4"/>
  <path d="M27 114V66Q27 34 64 17Q101 34 101 66V114Z" fill="${fill('pool')}" stroke="#422d35" stroke-width="12" stroke-linejoin="round"/>
  <path d="M27 112V66Q27 34 64 17Q101 34 101 66V112" fill="none" stroke="${fill('gold')}" stroke-width="8"/>
  <path d="M33 112V66Q33 39 64 24Q95 39 95 66V112" fill="none" stroke="${light}" stroke-width="5"/>
  <path d="M36 112V66Q36 41 64 28Q92 41 92 66V112" fill="none" stroke="white" stroke-width="2"/>
  <path d="M40 106V66Q40 45 64 32Q88 45 88 66V106" fill="none" stroke="${light}" stroke-opacity=".58" stroke-width="1.5" stroke-dasharray="8 5"/>
  <path d="M38 91 45 54 52 108 61 76 72 103 82 63 90 102V114H38Z" fill="#fff" opacity=".22"/>
  <path d="M31 40 39 45M44 25 49 33M97 40 89 45M84 25 79 33" stroke="#844629" stroke-width="2"/>
  <g fill="${fill('gold')}" stroke="#753f2c" stroke-width="1.7" stroke-linejoin="round">
   <path d="M14 59 27 48 39 58 34 66 20 66ZM89 58 101 48 114 59 108 66 94 66Z"/>
   <path d="M19 91H34L39 106V115H14V106ZM94 91H109L114 106V115H89V106Z"/>
   <path d="M47 18 64 2 81 18 64 35Z"/>
  </g>
  <path d="M15 106H38M90 106H113M20 95H34M94 95H108" stroke="#fff7a7" stroke-width="2"/>
  <path d="M21 71 27 66 33 71V87L27 92 21 87ZM95 71 101 66 107 71V87L101 92 95 87Z" fill="${deep}" stroke="#ffe8ab" stroke-width="1.5"/>
  <path d="M27 70 30 79 27 88 24 79ZM101 70 104 79 101 88 98 79Z" fill="${light}"/>
  <path d="M54 18 64 7 74 18 64 29Z" fill="${mid}" stroke="#fff4b4" stroke-width="2"/>
  <path d="M64 8 55 18H64ZM64 28 73 18H64Z" fill="${light}"/>
  <path d="M22 58 27 53 32 58 27 63ZM96 58 101 53 106 58 101 63Z" fill="${light}"/>
  <ellipse cx="64" cy="116" rx="34" ry="7.5" fill="${light}" stroke="#ffffe8" stroke-width="2"/>
  <ellipse cx="64" cy="116" rx="22" ry="4" fill="${mid}"/>
  <ellipse class="gateLight" cx="64" cy="86" rx="53" ry="55" fill="${fill('glow')}"/>
  <path d="M4 117Q7 129 33 131M124 117Q121 129 95 131M41 132Q64 136 87 132" stroke="${light}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M29 81V118M99 81V118M53 100V125M74 104V123" stroke="#fff9da" stroke-width="1" stroke-dasharray="4 7"/>
  <g class="gateRune">${gem}</g>
  <path d="m10 69 2 7 5 2-5 2-2 7-2-7-5-2 5-2ZM111 25l2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM45 82l1.5 5 4 1.5-4 1.5-1.5 5-1.5-5-4-1.5 4-1.5Z" fill="#fffed1"/>
 </svg>`;
}

export function installPortals(canvas,walk){
 const layer=document.createElement('div');
 layer.id='townGates';
 layer.hidden=true;
 const buttons=townGates.map(gate=>{
   const b=document.createElement('button');
   b.className='townGate';b.type='button';b.dataset.map=gate.map;
   b.innerHTML=arch(gate.map)+'<span></span>';
   b.lastElementChild.textContent=gate.name;
   b.setAttribute('aria-label','เดินเข้าประตูวาร์ปไป'+gate.name);
   b.onclick=()=>walk(gate);
   b.onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
   layer.append(b);
   return b;
 });
 canvas.after(layer);
 let lastX,lastY;
 function show(inTown){
   if(layer.hidden===!inTown)return;
   layer.hidden=!inTown;
   canvas.closest('#play').classList.toggle('inTown',inTown);
 }
 function frame(x,y,goal,me,low){
   for(const [i,gate] of townGates.entries()){
     const b=buttons[i];
     if(x!==lastX||y!==lastY){
       b.style.left=(gate.x-x)*100/canvas.width+'%';
       b.style.top=(gate.y+30-y)*100/canvas.height+'%';
     }
     b.classList.toggle('heading',goal?.x===gate.x&&goal?.y===gate.y);
     b.classList.toggle('approach',Math.abs(me.x-gate.x)<55&&me.y>gate.y-112&&me.y<gate.y+49);
   }
   layer.classList.toggle('quiet',low);
   lastX=x;lastY=y;
 }
 return {show,frame};
}
