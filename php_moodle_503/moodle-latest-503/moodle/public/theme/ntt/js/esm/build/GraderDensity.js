import{useEffect as r,useRef as c,useState as o}from"react";import{jsx as s}from"react/jsx-runtime";function u(){let a=c(null),[n,d]=o(""),[t,l]=o(!1);return r(()=>{let e=a.current?.closest(".ntt-grade-density-host");document.body.id==="page-grade-report-grader-index"&&document.querySelector(".gradeparent")&&d(e?.dataset.label||"")},[]),r(()=>{let e=document.querySelector("#page-grade-report-grader-index .gradeparent");return e?.classList.toggle("ntt-grade-compact",t),()=>e?.classList.remove("ntt-grade-compact")},[t]),s("span",{ref:a,children:n&&s("button",{type:"button",className:"ntt-grade-density","aria-pressed":t,onClick:()=>l(e=>!e),children:n})})}export{u as default};
/**
 * Presentation-only row-density toggle for the Moodle grader report.
 * The server-rendered table, grading forms, sticky headers and actions stay Moodle-owned.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
