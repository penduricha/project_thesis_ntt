import{useEffect as u,useRef as f,useState as t}from"react";import{jsx as d,jsxs as g}from"react/jsx-runtime";function y(){let s=f(null),[a,i]=t(""),[n,b]=t(!1),[o,p]=t(""),[m,L]=t(0);return u(()=>{let e=s.current?.closest(".ntt-grade-density-host"),r=document.querySelector("#user-grades");if(document.body.id!=="page-grade-report-grader-index"||!r)return;i(e?.dataset.label||""),p(e?.dataset.countLabel||"");let l=()=>L(r.querySelectorAll("tr.userrow").length),c=new MutationObserver(l);return c.observe(r,{childList:!0,subtree:!0}),l(),()=>c.disconnect()},[]),u(()=>{let e=document.querySelector("#page-grade-report-grader-index .gradeparent");return e?.classList.toggle("ntt-grade-compact",n),()=>e?.classList.remove("ntt-grade-compact")},[n]),g("span",{ref:s,className:"ntt-grade-tools",children:[o&&g("span",{className:"ntt-grade-count","aria-live":"polite",children:[o,": ",d("strong",{children:m})]}),a&&d("button",{type:"button",className:"ntt-grade-density","aria-pressed":n,onClick:()=>b(e=>!e),children:a})]})}export{y as default};
/**
 * Presentation-only row-density toggle for the Moodle grader report.
 * The server-rendered table, grading forms, sticky headers and actions stay Moodle-owned.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
