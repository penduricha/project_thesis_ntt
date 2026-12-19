var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
/**
 * Trang chat toàn màn hình. Moodle gắn component này vào templates/chat.mustache (data-react-component), props lấy từ chat.php.
 *
 * @module     local_nttchat/chat/ChatPage
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useEffect, useState } from "react";
import { createHost, loadStrings, reportError } from "../host";
import { CHAT_STRINGS } from "../strings";
import { makeTranslate } from "../util";
import { createChatApp } from "./ChatApp";
function ChatPage(props) {
  const [app, setApp] = useState(null);
  useEffect(() => {
    let store;
    let cancelled = false;
    (async () => {
      const [host, strings] = await Promise.all([createHost(), loadStrings(CHAT_STRINGS)]);
      if (cancelled) {
        return;
      }
      const created = createChatApp(host, props, makeTranslate(strings));
      store = created.store;
      setApp(created.element);
      await store.start();
    })().catch(reportError);
    return () => {
      cancelled = true;
      store?.destroy();
    };
  }, []);
  return app;
}
__name(ChatPage, "ChatPage");
export {
  ChatPage as default
};
//# sourceMappingURL=ChatPage.dev.js.map
