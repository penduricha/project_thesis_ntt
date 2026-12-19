var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Thành phần giao diện dùng chung (chuỗi dịch, ảnh đại diện, chip...).
 *
 * @module     local_nttchat/ui/shared
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { createContext, memo, useContext, useEffect, useRef, useState } from "react";
import { DEFAULT_AVATAR, hue, initials } from "../util";
import { IconGroup } from "./icons";
const EnvContext = createContext(null);
const useEnv = /* @__PURE__ */ __name(() => {
  const env = useContext(EnvContext);
  if (!env) {
    throw new Error("EnvContext ch\u01B0a \u0111\u01B0\u1EE3c cung c\u1EA5p");
  }
  return env;
}, "useEnv");
const Avatar = memo(({ name, url, size = "m", group = false, gap = false, children }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const showImage = Boolean(url) && !DEFAULT_AVATAR.test(url) && !broken;
  return /* @__PURE__ */ jsxDEV(
    "span",
    {
      className: `nttchat-avatar nttchat-avatar--${size}${gap ? " is-gap" : ""}`,
      "aria-hidden": "true",
      style: { "--h": hue(name) },
      children: [
        gap ? null : showImage ? /* @__PURE__ */ jsxDEV("img", { src: url, alt: "", loading: "lazy", onError: () => setBroken(true) }, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/ui/shared.tsx",
          lineNumber: 59,
          columnNumber: 17
        }) : group ? /* @__PURE__ */ jsxDEV(IconGroup, {}, void 0, false, {
          fileName: "public/local/nttchat/js/esm/src/ui/shared.tsx",
          lineNumber: 60,
          columnNumber: 25
        }) : initials(name),
        children
      ]
    },
    void 0,
    true,
    {
      fileName: "public/local/nttchat/js/esm/src/ui/shared.tsx",
      lineNumber: 56,
      columnNumber: 9
    }
  );
});
Avatar.displayName = "Avatar";
const useEscape = /* @__PURE__ */ __name((fn) => {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const handler = /* @__PURE__ */ __name((event) => {
      if (event.key === "Escape") {
        ref.current();
      }
    }, "handler");
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);
}, "useEscape");
const useSafely = /* @__PURE__ */ __name(() => {
  const { host } = useEnv();
  return async (work) => {
    try {
      await work();
      return true;
    } catch (error) {
      host.notifyError(error);
      return false;
    }
  };
}, "useSafely");
export {
  Avatar,
  EnvContext,
  useEnv,
  useEscape,
  useSafely
};
//# sourceMappingURL=shared.dev.js.map
