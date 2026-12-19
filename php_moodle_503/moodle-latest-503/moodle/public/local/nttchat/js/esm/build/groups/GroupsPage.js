import{useEffect as a,useState as l}from"react";import{createHost as n,loadStrings as m,reportError as c}from"../host";import{GROUPS_STRINGS as u}from"../strings";import{makeTranslate as f}from"../util";import{createGroupsApp as i}from"./GroupsApp";/**
 * Trang "Nhóm chat". Moodle gắn component này vào templates/groups.mustache (data-react-component), props lấy từ index.php.
 *
 * @module     local_nttchat/groups/GroupsPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */function G(r){const[e,o]=l(null);return a(()=>{let t=!1;return(async()=>{const[p,s]=await Promise.all([n(),m(u)]);t||o(i(p,r,f(s)))})().catch(c),()=>{t=!0}},[]),e}export{G as default};
