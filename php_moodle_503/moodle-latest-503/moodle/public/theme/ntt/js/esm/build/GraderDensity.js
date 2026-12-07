import{useEffect as o,useRef as E,useState as n}from"react";import{createPortal as S}from"react-dom";import{jsx as a,jsxs as p}from"react/jsx-runtime";var M="#region-main .tertiary-navigation > .d-flex";function T(){let s=E(null),[l,b]=n(""),[r,L]=n(!1),[c,f]=n(""),[y,v]=n(0),[d,u]=n(null);o(()=>{let e=s.current?.closest(".ntt-grade-density-host"),t=document.querySelector("#user-grades");if(document.body.id!=="page-grade-report-grader-index"||!t)return;b(e?.dataset.label||""),f(e?.dataset.countLabel||"");let g=()=>v(t.querySelectorAll("tr.userrow").length),m=new MutationObserver(g);return m.observe(t,{childList:!0,subtree:!0}),g(),()=>m.disconnect()},[]),o(()=>{let e=document.querySelector("#page-grade-report-grader-index .gradeparent");return e?.classList.toggle("ntt-grade-compact",r),()=>e?.classList.remove("ntt-grade-compact")},[r]),o(()=>{let e=document.querySelector(M);if(document.body.id!=="page-grade-report-grader-index"||!e)return;let t=document.createElement("div");return t.className="navitem ntt-grade-tools-slot",e.append(t),u(t),()=>{t.remove(),u(null)}},[]);let i=p("span",{className:"ntt-grade-tools",children:[c&&p("span",{className:"ntt-grade-count","aria-live":"polite",children:[c,": ",a("strong",{children:y})]}),l&&a("button",{type:"button",className:"ntt-grade-density","aria-pressed":r,onClick:()=>L(e=>!e),children:l})]});return a("span",{ref:s,children:d?S(i,d):i})}export{T as default};
/**
 * Presentation-only tools for the Moodle grader report: the visible-student count and the row-density toggle.
 * The server-rendered table, grading forms, sticky headers, search and filters stay Moodle-owned.
 *
 * The controls are rendered into the report toolbar (next to the report switcher, search and name filter) instead of
 * at the bottom of the page where Moodle's per-page selector sits. React only owns the one slot element it creates and
 * removes again on unmount; it never moves, clones or re-renders any Moodle node. Without the toolbar it falls back
 * to rendering in place, exactly as before.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
