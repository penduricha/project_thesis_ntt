var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
/**
 * Cầu nối giữa Moodle và giao diện React của plugin.
 *
 * Phần còn lại của giao diện không import module Moodle nào: mọi thứ nó cần (AJAX, chuỗi, thông báo lỗi, hộp xác nhận,
 * WebSocket, vẽ công thức bằng bộ lọc của Moodle, ngăn kéo tin nhắn) đi qua đối tượng Host dựng ở đây. Module AMD của
 * plugin và của lõi (core/notification, local_nttchat/socket...) được nạp bằng core/amd.
 *
 * @module     local_nttchat/host
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { fetchOne } from "@moodle/lms/core/ajax";
import config from "@moodle/lms/core/config";
import { requireAsync } from "@moodle/lms/core/amd";
import { getStrings } from "@moodle/lms/core/stringUtils";
const COMPONENT = "local_nttchat";
const reportError = /* @__PURE__ */ __name(async (error) => {
  try {
    (await requireAsync("core/notification")).exception(error);
  } catch (e) {
    window.console.error(error);
  }
}, "reportError");
const createHost = /* @__PURE__ */ __name(async () => {
  const [notification, filterEvents, realtime, socket] = await Promise.all([
    requireAsync("core/notification"),
    requireAsync("core_filters/events"),
    requireAsync("local_nttchat/realtime"),
    requireAsync("local_nttchat/socket")
  ]);
  return {
    // background = true: không kéo dài phiên đăng nhập (dùng cho các lần hỏi định kỳ).
    call: /* @__PURE__ */ __name((methodname, args = {}, background = false) => fetchOne({ methodname, args }, { nosessionupdate: background }), "call"),
    getStrings: /* @__PURE__ */ __name((keys) => getStrings(keys.map((key) => ({ key, component: COMPONENT }))), "getStrings"),
    notifyError: /* @__PURE__ */ __name((error) => notification.exception(error), "notifyError"),
    confirm: /* @__PURE__ */ __name(async (title, question, label, danger = false) => {
      try {
        if (danger) {
          await notification.deleteCancelPromise(title, question, label);
        } else {
          await notification.saveCancelPromise(title, question, label);
        }
        return true;
      } catch (cancelled) {
        return false;
      }
    }, "confirm"),
    // Bộ lọc công thức (MathJax/KaTeX) của Moodle lắng nghe sự kiện này để vẽ lại công thức trong phần tử mới thêm.
    renderMath: /* @__PURE__ */ __name((element) => filterEvents.notifyFilterContentUpdated([element]), "renderMath"),
    refreshUnread: /* @__PURE__ */ __name((userid) => realtime.refreshUnread(userid), "refreshUnread"),
    // Tên tham số là chữ THƯỜNG (conversationid): ngăn kéo thực sự đọc tên đó (xem realtime.js).
    showInDrawer: /* @__PURE__ */ __name(async (conversationid) => {
      (await requireAsync("core_message/message_drawer_helper")).showConversation({ conversationid });
    }, "showInDrawer"),
    startDirectInDrawer: /* @__PURE__ */ __name(async (userid) => {
      (await requireAsync("core_message/message_drawer_helper")).createConversationWithUser({ userid });
    }, "startDirectInDrawer"),
    socket,
    wwwroot: config.wwwroot
  };
}, "createHost");
const loadStrings = /* @__PURE__ */ __name(async (keys) => {
  const values = await getStrings(keys.map((key) => ({ key, component: COMPONENT })));
  const table = {};
  keys.forEach((key, i) => {
    table[key] = values[i];
  });
  return table;
}, "loadStrings");
export {
  createHost,
  loadStrings,
  reportError
};
//# sourceMappingURL=host.dev.js.map
