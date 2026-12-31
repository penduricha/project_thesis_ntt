import{useEffect as s,useRef as M,useState as o}from"react";import{createPortal as S}from"react-dom";import{jsx as l,jsxs as b}from"react/jsx-runtime";var T="#region-main .tertiary-navigation > .d-flex";function h(){let c=M(null),[d,y]=o(""),[a,v]=o(!1),[u,L]=o(""),[f,E]=o(0),[i,m]=o(null);s(()=>{let e=c.current?.closest(".ntt-grade-density-host"),t=document.querySelector("#user-grades");if(document.body.id!=="page-grade-report-grader-index"||!t)return;y(e?.dataset.label||""),L(e?.dataset.countLabel||"");let n=()=>E(t.querySelectorAll("tr.userrow").length),r=new MutationObserver(n);return r.observe(t,{childList:!0,subtree:!0}),n(),()=>r.disconnect()},[]),s(()=>{let e=document.querySelector("#page-grade-report-grader-index .gradeparent");return e?.classList.toggle("ntt-grade-compact",a),()=>e?.classList.remove("ntt-grade-compact")},[a]),s(()=>{let e=document.querySelector("#page-grade-report-grader-index .gradeparent");if(!e)return;let t=()=>{let w=Math.round(e.getBoundingClientRect().top+window.scrollY);e.style.setProperty("--ntt-gr-top",`${w}px`)},n=0,r=()=>{cancelAnimationFrame(n),n=requestAnimationFrame(t)};t();let g=new ResizeObserver(r);return g.observe(document.body),window.addEventListener("resize",r),()=>{cancelAnimationFrame(n),g.disconnect(),window.removeEventListener("resize",r),e.style.removeProperty("--ntt-gr-top")}},[]),s(()=>{let e=document.querySelector(T);if(document.body.id!=="page-grade-report-grader-index"||!e)return;let t=document.createElement("div");return t.className="navitem ntt-grade-tools-slot",e.append(t),m(t),()=>{t.remove(),m(null)}},[]);let p=b("span",{className:"ntt-grade-tools",children:[u&&b("span",{className:"ntt-grade-count","aria-live":"polite",children:[u,": ",l("strong",{children:f})]}),d&&l("button",{type:"button",className:"ntt-grade-density","aria-pressed":a,onClick:()=>v(e=>!e),children:d})]});return l("span",{ref:c,children:i?S(p,i):p})}export{h as default};
/**
 * Presentation-only tools for the Moodle grader report: the visible-student count and the row-density toggle.
 * The server-rendered table, grading forms, sticky headers, search and filters stay Moodle-owned.
 *
 * The controls are rendered into the report toolbar (next to the report switcher, search and name filter) instead of
 * at the bottom of the page where Moodle's per-page selector sits. React only owns the one slot element it creates and
 * removes again on unmount; it never moves, clones or re-renders any Moodle node. Without the toolbar it falls back
 * to rendering in place, exactly as before.
 *
 * It also tells the stylesheet where the table frame starts (--ntt-gr-top on `.gradeparent`): on wide screens the frame
 * is as tall as the rest of the viewport, and that depends on how tall the page header and toolbar currently are.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
