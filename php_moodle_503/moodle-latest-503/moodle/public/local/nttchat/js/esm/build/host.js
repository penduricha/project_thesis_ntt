import{fetchOne as d}from"@moodle/lms/core/ajax";import w from"@moodle/lms/core/config";import{requireAsync as t}from"@moodle/lms/core/amd";import{getStrings as c}from"@moodle/lms/core/stringUtils";/**
 * Cầu nối giữa Moodle và giao diện React của plugin.
 *
 * Phần còn lại của giao diện không import module Moodle nào: mọi thứ nó cần (AJAX, chuỗi, thông báo lỗi, hộp xác nhận,
 * WebSocket, vẽ công thức bằng bộ lọc của Moodle, ngăn kéo tin nhắn) đi qua đối tượng Host dựng ở đây. Module AMD của
 * plugin và của lõi (core/notification, local_nttchat/socket...) được nạp bằng core/amd.
 *
 * @module     local_nttchat/host
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */const l="local_nttchat",v=async r=>{try{(await t("core/notification")).exception(r)}catch{window.console.error(r)}},y=async()=>{const[r,i,s,o]=await Promise.all([t("core/notification"),t("core_filters/events"),t("local_nttchat/realtime"),t("local_nttchat/socket")]);return{call:(e,n={},a=!1)=>d({methodname:e,args:n},{nosessionupdate:a}),getStrings:e=>c(e.map(n=>({key:n,component:l}))),notifyError:e=>r.exception(e),confirm:async(e,n,a,m=!1)=>{try{return m?await r.deleteCancelPromise(e,n,a):await r.saveCancelPromise(e,n,a),!0}catch{return!1}},renderMath:e=>i.notifyFilterContentUpdated([e]),refreshUnread:e=>s.refreshUnread(e),showInDrawer:async e=>{(await t("core_message/message_drawer_helper")).showConversation({conversationid:e})},startDirectInDrawer:async e=>{(await t("core_message/message_drawer_helper")).createConversationWithUser({userid:e})},socket:o,wwwroot:w.wwwroot}},P=async r=>{const i=await c(r.map(o=>({key:o,component:l}))),s={};return r.forEach((o,e)=>{s[o]=i[e]}),s};export{y as createHost,P as loadStrings,v as reportError};
