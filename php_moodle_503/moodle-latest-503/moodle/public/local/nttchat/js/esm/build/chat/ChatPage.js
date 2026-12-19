import{useEffect as l,useState as m}from"react";import{createHost as c,loadStrings as i,reportError as f}from"../host";import{CHAT_STRINGS as u}from"../strings";import{makeTranslate as h}from"../util";import{createChatApp as d}from"./ChatApp";/**
 * Trang chat toàn màn hình. Moodle gắn component này vào templates/chat.mustache (data-react-component), props lấy từ chat.php.
 *
 * @module     local_nttchat/chat/ChatPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */function C(o){const[a,s]=m(null);return l(()=>{let t,e=!1;return(async()=>{const[n,p]=await Promise.all([c(),i(u)]);if(e)return;const r=d(n,o,h(p));t=r.store,s(r.element),await t.start()})().catch(f),()=>{e=!0,t?.destroy()}},[]),a}export{C as default};
