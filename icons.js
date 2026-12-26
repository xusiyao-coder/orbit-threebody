'use strict'
const shapes = {
 clip:'M20 11.5l-8.8 8.8a5.6 5.6 0 0 1-8-8L13 2.6a3.9 3.9 0 0 1 5.5 5.5l-9.7 9.7a2.1 2.1 0 0 1-3-3l8.9-8.9',
 swap:'M3 7h17l-4-4M21 17H4l4 4',
 dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.3"/><rect x="14" y="3" width="7" height="7" rx="1.3"/><rect x="3" y="14" width="7" height="7" rx="1.3"/><rect x="14" y="14" width="7" height="7" rx="1.3"/>',
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l3.5 2',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',
 settings:'<path d="M9.5 2.5h5l.75 2.4 2.5 1.4 2.45-.5 2.3 4.2-1.7 1.8v2.6l1.7 1.8-2.3 4.2-2.45-.55-2.5 1.4-.75 2.4h-5l-.75-2.4-2.5-1.4-2.45.55-2.3-4.2 1.7-1.8v-2.6L1.5 10l2.3-4.2 2.45.5 2.5-1.4z" transform="translate(1.2 .3) scale(.9)"/><circle cx="12" cy="12" r="3.4"/>',
 folder:'M3 6a2 2 0 0 1 2-2h5l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
 branch:'<circle cx="6" cy="18" r="2.5"/><circle cx="17" cy="6" r="2.5"/><path d="M6 3v12.5M17 8.5Q17 16 8.5 17"/>',
 clock:'<circle cx="12" cy="12" r="9.3"/><path d="M12 6.5V12l3.5 2"/>',
 play:'<path d="M7 4.6v14.8L19 12Z" fill="currentColor" stroke-width="1.3"/>',
 pauseFill:'<path d="M8.8 5.5v13m6.4-13v13" stroke-width="3.4" />',
 pause:'<rect x="5" y="4" width="4.5" height="16" rx="1.3"/><rect x="14.5" y="4" width="4.5" height="16" rx="1.3"/>',
 stop:'<rect x="4.5" y="4.5" width="15" height="15" rx="3"/>',
 orbit:'<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="12" ry="3.7" transform="rotate(-38 12 12)"/><circle cx="18" cy="6.8" r="1.2" fill="currentColor"/>',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.6M3 12h.6M3 19h.6',
 expand:'M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5',shrink:'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5',
 focus:'<path d="M9 3H5a2 2 0 0 0-2 2v4m12-6h4q2 0 2 2v4M9 21H5q-2 0-2-2v-4m12 6h4q2 0 2-2v-4"/><circle cx="12" cy="12" r="3.4"/>',
 terminal:'m4 5 7 7-7 7m9-1h7',file:'M14 2.5H6a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-11ZM14 3v6h6m-12 4h8m-8 4h5',
 box:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
 follow:'M12 3v12m-5-5 5 5 5-5M4 20h16',download:'M12 3v12m-5-5 5 5 5-5M3.5 15v4q0 2 2 2h13q2 0 2-2v-4',
 copy:'<rect x="8" y="8" height="13" width="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5q-2 0-2 2v8q0 2 2 2"/>',
 close:'M5 5l14 14M5 19 19 5',check:'m4.5 12 5 5 10-10',search:'<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>',
 demo:'M8 3h8m-6 0v7L4 19a1.4 1.4 0 0 0 1.2 2h13.6a1.4 1.4 0 0 0 1.2-2l-6-9V3M7.5 14h9',
 refresh:'M3 11A9 9 0 1 1 5 18M3 4v7h6', arrow:'M4 12h16m-6-6 6 6-6 6',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
 gemini:'<path stroke="none" fill="currentColor" d="M12 0C12 5.45 5.45 12 0 12c5.45 0 12 6.55 12 12 0-5.45 6.55-12 12-12-5.45 0-12-6.55-12-12Z"/>',
 opus:Array.from({length:12},(_,i)=>`<path d="M12 11V${i%3?2:1.55}" stroke-width="2.45" transform="rotate(${i*30+9} 12 12)"/>`).join(''),
 codex:Array.from({length:6},(_,i)=>`<path d="M8.62 14V6.94l6.05-3.47a5.46 5.46 0 0 1 7.28 7.5" transform="rotate(${i*60} 12 12)" stroke-width="1.79"/>`).join(''),
 system:'M2 12h5l3-8 4 16 3-8h5'
}
function icon(name,cls='') {
 const d=shapes[name] || shapes.info
 return `<svg class="icon ${cls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d[0]==='<'?d:`<path d="${d}"/>`}</svg>`
}
document.querySelectorAll('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i))
