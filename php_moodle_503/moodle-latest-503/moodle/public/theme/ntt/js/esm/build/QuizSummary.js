import{useEffect as b,useMemo as v,useState as k}from"react";import{createPortal as E}from"react-dom";function x(e,n){return e.replace(/\{\$a(?:->(\w+))?\}/g,(r,a)=>String(n[a??"a"]??""))}function _(e,n){let r=(i,c)=>{try{return new Intl.NumberFormat(e,{minimumFractionDigits:i,maximumFractionDigits:c})}catch{return new Intl.NumberFormat(void 0,{minimumFractionDigits:i,maximumFractionDigits:c})}},a=r(0,0),s=r(0,2),l=r(n,n);return{int:i=>a.format(i),grade:i=>s.format(i),mark:i=>s.format(i),average:i=>l.format(i),percent:i=>{let c=Math.round(i*100),o=i>0&&c===0?1:i<1&&c===100?99:c;return`${a.format(o)}%`}}}var g=e=>(e??"").replace(/[\s\u00a0\u202f]+/g," ").trim();var q=new Map([["notyetanswered","todo"],["invalidanswer","incomplete"],["notanswered","skipped"],["answersaved","saved"],["complete","saved"],["requiresgrading","saved"],["correct","correct"],["partiallycorrect","partial"],["incorrect","wrong"]]),M=/^quizsummary(\d+)$/,C=e=>e==="todo"||e==="incomplete";function T(e,n){let r=Array.from(e.cells),a=r[0]?.querySelector("a[href]")??null,s=g(r[0]?.textContent)||String(n),l=Array.from(e.classList).find(i=>q.has(i));return{key:`q${n}`,slot:n,label:s,href:a?a.href:null,status:g(r[1]?.textContent),marks:g(r[2]?.textContent),flagged:e.querySelector("img.questionflag")!==null,kind:l?q.get(l):"unknown"}}function S(e){let n=e.querySelector("table.quizsummaryofattempt");if(!n)return null;let r=[],a=[],s=null;if(n.querySelectorAll("tbody > tr").forEach(o=>{if(o.classList.contains("quizsummaryheading")){s={title:g(o.textContent),questions:[]},r.push(s);return}let p=Array.from(o.classList).map(m=>M.exec(m)).find(m=>m!==null);if(!p)return;s||(s={title:"",questions:[]},r.push(s));let d=T(o,Number(p[1]));s.questions.push(d),a.push(d)}),a.length===0)return null;let l=Array.from(n.querySelectorAll("thead th")),i=a.filter(o=>o.kind==="todo"||o.kind==="incomplete"||o.kind==="skipped").length,c=a.filter(o=>o.kind==="saved"||o.kind==="correct"||o.kind==="partial"||o.kind==="wrong").length;return{questions:a,sections:r.filter(o=>o.questions.length>0),counts:{total:a.length,answered:c,unanswered:i,flagged:a.filter(o=>o.flagged).length},canNavigate:a.some(o=>o.href!==null),next:a.find(o=>C(o.kind)&&o.href!==null)??null,questionHeader:g(l[0]?.textContent),marksHeader:g(l[2]?.textContent),table:n,wrap:n.closest(".table-responsive")??n}}import{Fragment as h,jsx as t,jsxs as u}from"react/jsx-runtime";var L={overview:"Attempt overview",banner_todo:"Some questions are not answered yet.",banner_done:"All questions are answered.",banner_info:"Check the status of your questions before you submit.",go_first:"Go to question {$a}",answered:"Answered",unanswered:"Not answered",flagged:"Flagged",questions:"Questions",show_details:"Show question details",hide_details:"Hide question details"},w={todo:"todo",incomplete:"incomplete",skipped:"todo",unknown:"todo",saved:"saved",correct:"correct",partial:"partial",wrong:"wrong"},F=["saved","todo","incomplete","correct","partial","wrong"];function f({children:e,size:n=16,box:r=16}){return t("svg",{viewBox:`0 0 ${r} ${r}`,width:n,height:n,fill:"none",stroke:"currentColor",strokeWidth:"1.8",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":"true",focusable:"false",children:e})}function $({look:e}){switch(e){case"saved":case"correct":return t(f,{children:t("path",{d:"M3.5 8.5l3 3 6-6.5"})});case"wrong":return t(f,{children:t("path",{d:"M4.5 4.5l7 7M11.5 4.5l-7 7"})});case"incomplete":return t(f,{children:t("path",{d:"M8 3.5v5.5M8 12.2v.1",strokeWidth:"2.2"})});case"partial":return u(f,{children:[t("circle",{cx:"8",cy:"8",r:"5.2"}),t("path",{d:"M8 2.8a5.2 5.2 0 0 1 0 10.4z",fill:"currentColor",stroke:"none"})]});default:return null}}function N(){return u(f,{children:[t("path",{d:"M3.6 14.5v-13"}),t("path",{d:"M4.4 2h8.2l-2.2 3.4 2.2 3.4H4.4z",fill:"currentColor",stroke:"none"})]})}function A(){return t(f,{size:14,children:t("path",{d:"M6 3l5 5-5 5"})})}function G({tone:e}){return u(f,{size:22,box:20,children:[e==="todo"&&u(h,{children:[t("path",{d:"M10 3.2l7.6 13.2H2.4z"}),t("path",{d:"M10 8.2v3.9M10 14.4v.1"})]}),e==="done"&&u(h,{children:[t("circle",{cx:"10",cy:"10",r:"7.6"}),t("path",{d:"M6.4 10.2l2.7 2.7 4.6-5.1"})]}),e==="info"&&u(h,{children:[t("circle",{cx:"10",cy:"10",r:"7.6"}),t("path",{d:"M10 9.2v4.3M10 6.5v.1"})]})]})}function H(e){let{answered:n,unanswered:r,total:a}=e.counts;return r===0&&n===a?"done":r>0&&e.canNavigate?"todo":"info"}function R({summary:e,strings:n}){let r=H(e),a=r==="todo"?n.banner_todo:r==="done"?n.banner_done:n.banner_info,s=r==="todo"?e.next:null;return u("div",{className:`ntt-qs-banner ntt-qs-banner--${r}`,children:[t("span",{className:"ntt-qs-banner-icon",children:t(G,{tone:r})}),t("p",{className:"ntt-qs-banner-text",children:a}),s&&s.href&&u("a",{className:"ntt-qs-go",href:s.href,children:[x(n.go_first,{a:s.label}),t(A,{})]})]})}function Q({summary:e,strings:n,f:r}){let{answered:a,unanswered:s,flagged:l,total:i}=e.counts,c=i>0?Math.round(a/i*100):0,o=[["answered",a,n.answered],["unanswered",s,n.unanswered],["flagged",l,n.flagged]];return u("div",{className:"ntt-qs-figures",children:[t("ul",{className:"ntt-qs-stats",role:"list",children:o.map(([p,d,m])=>u("li",{className:`ntt-qs-stat ntt-qs-stat--${p}${d===0?" ntt-qs-stat--zero":""}`,children:[t("span",{className:"ntt-qs-stat-value",children:r.int(d)}),t("span",{className:"ntt-qs-stat-label",children:m})]},p))}),u("div",{className:"ntt-qs-progress","aria-hidden":"true",children:[t("span",{className:"ntt-qs-progress-track",children:t("span",{className:"ntt-qs-progress-fill",style:{width:`${c}%`}})}),u("span",{className:"ntt-qs-progress-text",children:[r.int(a)," / ",r.int(i)]})]})]})}function P(e,n,r){let a=[e.status];return e.marks!==""&&a.push(n.marksHeader!==""?`${n.marksHeader} ${e.marks}`:e.marks),e.flagged&&a.push(r.flagged),a.filter(Boolean).join(", ")}function D({question:e,summary:n,strings:r}){let a=w[e.kind],s=`ntt-qs-chip ntt-qs-look--${a}${e.flagged?" ntt-qs-chip--flagged":""}`,l=u(h,{children:[n.questionHeader!==""&&u("span",{className:"visually-hidden",children:[n.questionHeader," "]}),t("span",{className:"ntt-qs-chip-number",children:e.label}),t("span",{className:"visually-hidden",children:`, ${P(e,n,r)}`}),t("span",{className:"ntt-qs-chip-mark","aria-hidden":"true",children:t($,{look:a})}),e.flagged&&t("span",{className:"ntt-qs-chip-flag","aria-hidden":"true",children:t(N,{})})]});return e.href?t("a",{className:s,href:e.href,children:l}):t("span",{className:`${s} ntt-qs-chip--static`,children:l})}function I({summary:e,strings:n}){let r=v(()=>{let a=new Map;return e.questions.forEach(s=>{let l=w[s.kind];a.has(l)||a.set(l,l==="saved"?n.answered:l==="todo"?n.unanswered:s.status)}),F.filter(s=>a.has(s)).map(s=>({look:s,text:a.get(s)}))},[e,n]);return u("ul",{className:"ntt-qs-key",role:"list",children:[r.map(({look:a,text:s})=>u("li",{children:[t("span",{className:`ntt-qs-key-mark ntt-qs-look--${a}`,"aria-hidden":"true",children:t($,{look:a})}),s]},a)),e.counts.flagged>0&&u("li",{children:[t("span",{className:"ntt-qs-key-mark ntt-qs-key-mark--flag","aria-hidden":"true",children:t(N,{})}),n.flagged]})]})}function B({summary:e,strings:n,open:r,onToggle:a}){let s=e.sections.length>1||e.sections.some(l=>l.title!=="");return u("div",{className:"ntt-qs-questions",children:[u("div",{className:"ntt-qs-qhead",children:[t("h4",{className:"ntt-qs-qtitle",children:n.questions}),u("button",{type:"button",className:"ntt-qs-toggle","aria-expanded":r,"aria-controls":e.wrap.id,onClick:a,children:[r?n.hide_details:n.show_details,t("span",{className:"ntt-qs-toggle-icon",children:t(A,{})})]})]}),e.sections.map((l,i)=>u("div",{className:"ntt-qs-section",children:[s&&l.title!==""&&t("h5",{className:"ntt-qs-section-title",children:l.title}),t("ul",{className:"ntt-qs-chips",role:"list",children:l.questions.map(c=>t("li",{children:t(D,{question:c,summary:e,strings:n})},c.key))})]},i)),t(I,{summary:e,strings:n})]})}function O(e){return u("section",{className:"ntt-qs-card","aria-label":e.strings.overview,children:[t(R,{summary:e.summary,strings:e.strings}),t(Q,{summary:e.summary,strings:e.strings,f:e.f}),t(B,{summary:e.summary,strings:e.strings,open:e.open,onToggle:e.onToggle})]})}function z(e){let n=v(()=>({...L,...e.strings}),[e.strings]),[r,a]=k(null),[s,l]=k(!1);b(()=>{let o=document.body,p=document.querySelector('[role="main"]'),d=o.id==="page-mod-quiz-summary"&&p?S(document):null;if(!p||!d){o.classList.remove("ntt-qs-pending");return}let m=document.createElement("div");m.className="ntt-qs-slot",d.wrap.before(m);let y=d.wrap.id==="";return y&&(d.wrap.id="ntt-qs-details"),d.wrap.setAttribute("data-ntt-qs-hidden",""),o.classList.add("ntt-qs-on"),a({slot:m,summary:d}),()=>{m.remove(),d.wrap.removeAttribute("data-ntt-qs-hidden"),y&&d.wrap.removeAttribute("id"),o.classList.remove("ntt-qs-on"),a(null)}},[]),b(()=>{r&&document.body.classList.remove("ntt-qs-pending")},[r]),b(()=>{r&&(s?r.summary.wrap.removeAttribute("data-ntt-qs-hidden"):r.summary.wrap.setAttribute("data-ntt-qs-hidden",""))},[r,s]);let i=document.documentElement.lang||void 0,c=v(()=>_(i,0),[i]);return r?E(t(O,{summary:r.summary,strings:n,f:c,open:s,onToggle:()=>l(o=>!o)}),r.slot):null}export{L as DEFAULT_STRINGS,z as default};
/**
 * Quiz "Results > Grades" report: reads the figures Moodle has already worked out and printed on the page.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - "Attempts: N" above the form;
 *  - the "Overall average" row of the grades table (average grade, number of graded attempts, average mark per question);
 *  - the headers of that table (maximum grade, maximum mark per question), found through their sort keys;
 *  - the accessible data table behind Moodle's "Overall number of students achieving grade ranges" chart.
 * So every number shown by the dashboard is the number of the whole report, not of the table page that is on screen.
 *
 * @module theme_ntt/quizReportData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz report dashboard: turns the figures read by quizReportData into what the screen shows (summary tiles and the
 * specification of every chart, table and CSV file). No DOM and no React here, so it can be tested on its own.
 *
 * @module theme_ntt/quizReportModel
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz landing page (mod/quiz/view.php): reads what Moodle has already printed.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - the `.quizinfo` paragraphs ("Time limit: 30 mins", "Grading method: Highest grade", ...);
 *  - the first heading of `#feedback` ("Highest grade: 1.54 / 10.00.");
 *  - the teacher's "Attempts: 44" link;
 *  - the list of attempt cards, one summary table per attempt.
 *
 * Moodle prints every label in the user's language and the set of rows depends on the quiz settings, so nothing here
 * relies on a word. Rows are identified by their position and by their content: a "Label: value" line is split at its
 * first colon; the grade is the bold figure of the last row that has one; the attempt state is recognised by comparing
 * the cell with the four state names Moodle itself printed (the theme passes them in from the quiz language pack).
 *
 * @module theme_ntt/quizLandingData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Summary of attempt (mod/quiz/summary.php): reads what Moodle has already printed.
 *
 * The only source is Moodle's own table `table.quizsummaryofattempt`. Nothing is recalculated and nothing is requested from
 * the server. Each question is one row whose CSS classes are Moodle's own (`quizsummary7 answersaved`: the slot and the
 * question state, from question_state::get_state_class), so the state is read from the class and never from a word, which
 * keeps it right in every language:
 *  - first cell: the question number, a link to the question when the quiz allows navigation (a sequential quiz and an
 *    overdue attempt print the number without a link), with Moodle's flag icon (`img.questionflag`) when it is flagged;
 *  - second cell: the status text; third cell (only when the quiz shows marks): the marks;
 *  - a `quizsummaryheading` row starts each section (empty when the quiz has a single unnamed section).
 *
 * @module theme_ntt/quizSummaryData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Summary of attempt (mod/quiz/summary.php): the page a student sees just before submitting.
 *
 * Presentation only. Every figure comes from Moodle's own table of questions (quizSummaryData.ts); the "Return to attempt"
 * and "Submit all and finish" forms, the confirmation dialogue Moodle shows before submitting and the countdown are
 * Moodle's own and stay where they are. React owns the one element it creates (above the table) and one attribute on
 * Moodle's table wrapper, both removed again on unmount. Without this script the page is Moodle's, restyled by theme CSS.
 *
 * One card above the table:
 *  - a banner that says whether anything is still unanswered, with a link to the first such question;
 *  - how many questions are answered, not answered and flagged, with a progress bar;
 *  - every question as a numbered chip that links where Moodle's table links (state by colour, icon and wording, never by
 *    colour alone), grouped by section when the quiz has named sections, with a key to the symbols;
 *  - a button that shows or hides Moodle's table (hidden at first: the chips carry the same information, and a long quiz
 *    would otherwise push the submit button far down the page).
 *
 * @module theme_ntt/QuizSummary
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
