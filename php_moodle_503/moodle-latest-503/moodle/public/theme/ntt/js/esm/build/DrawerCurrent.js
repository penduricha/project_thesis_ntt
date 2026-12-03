import{useEffect as b,useRef as f,useState as c}from"react";import{jsx as i,jsxs as u}from"react/jsx-runtime";function p(){let r=f(null),[n,l]=c(""),[s,d]=c("");return b(()=>{let e=r.current?.parentElement,t=e?.closest("#theme_boost-drawers-courseindex")?.querySelector(".drawercontent");if(!e||!t)return;d(e.dataset.drawerCurrentLabel||"");let o=()=>{let m=t.querySelector(".courseindex .courseindex-item.pageitem")?.querySelector('[data-for="cm_name"], [data-for="section_title"]');l(m?.textContent?.trim()||"")},a=new MutationObserver(o);return a.observe(t,{attributes:!0,attributeFilter:["class"],childList:!0,characterData:!0,subtree:!0}),o(),()=>a.disconnect()},[]),i("div",{ref:r,children:n&&s&&u("p",{className:"ntt-drawer-current",children:[u("span",{children:[s,":"]})," ",i("strong",{children:n})]})})}export{p as default};
/**
 * Read-only React enhancement for the Moodle course index drawer.
 * Moodle owns the actual navigation, tree, focus, editing and drawer state.
 *
 * @module theme_ntt/DrawerCurrent
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
