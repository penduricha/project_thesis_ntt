var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Ô soạn tin nhắn (tự co giãn, Enter để gửi, Shift+Enter xuống dòng).
 *
 * @module     local_nttchat/chat/Composer
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useLayoutEffect, useRef, useState } from "react";
import { IconSend } from "../ui/icons";
import { useEnv } from "../ui/shared";
const AUTOSIZE_MAX = 140;
const autosize = /* @__PURE__ */ __name((input) => {
  input.style.height = "auto";
  const wanted = input.scrollHeight + (input.offsetHeight - input.clientHeight);
  input.style.height = `${Math.min(wanted, AUTOSIZE_MAX)}px`;
  input.style.overflowY = wanted > AUTOSIZE_MAX ? "auto" : "hidden";
}, "autosize");
function Composer({ store, resetKey, denied }) {
  const { t } = useEnv();
  const input = useRef(null);
  const [text, setText] = useState("");
  useLayoutEffect(() => {
    setText("");
    if (window.matchMedia("(pointer: fine)").matches) {
      input.current?.focus();
    }
  }, [resetKey]);
  useLayoutEffect(() => {
    if (input.current) {
      autosize(input.current);
    }
  }, [text]);
  const submit = /* @__PURE__ */ __name(() => {
    const value = text.replace(/\s+$/g, "");
    if (value.trim() === "" || denied) {
      return;
    }
    setText("");
    store.send(value);
  }, "submit");
  const onKeyDown = /* @__PURE__ */ __name((event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      submit();
    }
  }, "onKeyDown");
  return /* @__PURE__ */ jsxDEV("form", { className: "nttchat-composer", "data-region": "composer", autoComplete: "off", onSubmit: (event) => {
    event.preventDefault();
    submit();
  }, children: [
    /* @__PURE__ */ jsxDEV(
      "textarea",
      {
        rows: 1,
        "data-region": "input",
        maxLength: 4e3,
        ref: input,
        value: text,
        disabled: denied,
        placeholder: t("chatplaceholder"),
        "aria-label": t("chatplaceholder"),
        onChange: (event) => {
          setText(event.target.value);
          if (event.target.value.trim() !== "") {
            store.notifyTyping();
          }
        },
        onKeyDown
      },
      void 0,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/chat/Composer.tsx",
        lineNumber: 76,
        columnNumber: 13
      },
      this
    ),
    /* @__PURE__ */ jsxDEV(
      "button",
      {
        type: "submit",
        className: "nttchat-send",
        "data-region": "send",
        disabled: denied || text.trim() === "",
        title: t("chatsend"),
        "aria-label": t("chatsend"),
        children: /* @__PURE__ */ jsxDEV(IconSend, {}, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/chat/Composer.tsx",
          lineNumber: 86,
          columnNumber: 70
        }, this)
      },
      void 0,
      false,
      {
        fileName: "public/local/nttchat/js/esm/src/chat/Composer.tsx",
        lineNumber: 85,
        columnNumber: 13
      },
      this
    )
  ] }, void 0, true, {
    fileName: "public/local/nttchat/js/esm/src/chat/Composer.tsx",
    lineNumber: 72,
    columnNumber: 9
  }, this);
}
__name(Composer, "Composer");
export {
  Composer
};
//# sourceMappingURL=Composer.dev.js.map
