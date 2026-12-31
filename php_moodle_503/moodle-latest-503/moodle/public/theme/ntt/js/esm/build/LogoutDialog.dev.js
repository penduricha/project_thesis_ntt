// src/LogoutDialog.tsx
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { jsxDEV } from "react/jsx-dev-runtime";
var LINK = 'a[href*="/login/logout.php?"]';
var CLOSE_MS = 180;
var DEFAULT_STRINGS = {
  title: "Confirm",
  text: "Do you really want to log out?",
  cancel: "Cancel",
  confirm: "Log out"
};
function LogoutDialog({ strings }) {
  const t = { ...DEFAULT_STRINGS, ...strings };
  const dialog = useRef(null);
  const opener = useRef(null);
  const [href, setHref] = useState("");
  const [closing, setClosing] = useState(false);
  const [host, setHost] = useState(null);
  useEffect(() => {
    const el = document.createElement("div");
    document.body.append(el);
    setHost(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    if (!host) return;
    const onClick = (event) => {
      const link = event.target.closest?.(LINK);
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (!dialog.current?.showModal) return;
      event.preventDefault();
      opener.current = link;
      setHref(link.href);
      setClosing(false);
      if (!dialog.current.open) dialog.current.showModal();
    };
    const onShow = () => dialog.current?.close();
    document.addEventListener("click", onClick, true);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("pageshow", onShow);
    };
  }, [host]);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => {
      dialog.current?.close();
      setClosing(false);
      const link = opener.current;
      const target = link?.offsetParent ? link : document.querySelector("#user-menu-toggle");
      target?.focus();
    }, CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [closing]);
  if (!host) return null;
  return createPortal(
    /* @__PURE__ */ jsxDEV(
      "dialog",
      {
        ref: dialog,
        className: closing ? "ntt-logout is-closing" : "ntt-logout",
        "aria-labelledby": "ntt-logout-title",
        "aria-describedby": "ntt-logout-text",
        onCancel: (event) => {
          event.preventDefault();
          setClosing(true);
        },
        onClick: (event) => event.target === event.currentTarget && setClosing(true),
        children: /* @__PURE__ */ jsxDEV("div", { className: "ntt-logout__panel", children: [
          /* @__PURE__ */ jsxDEV("h2", { className: "ntt-logout__title", id: "ntt-logout-title", children: t.title }, void 0, false, {
            fileName: "src/LogoutDialog.tsx",
            lineNumber: 91,
            columnNumber: 17
          }, this),
          /* @__PURE__ */ jsxDEV("p", { className: "ntt-logout__text", id: "ntt-logout-text", children: t.text }, void 0, false, {
            fileName: "src/LogoutDialog.tsx",
            lineNumber: 92,
            columnNumber: 17
          }, this),
          /* @__PURE__ */ jsxDEV("div", { className: "ntt-logout__actions", children: [
            /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-secondary", autoFocus: true, onClick: () => setClosing(true), children: t.cancel }, void 0, false, {
              fileName: "src/LogoutDialog.tsx",
              lineNumber: 94,
              columnNumber: 21
            }, this),
            /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn btn-primary", onClick: () => window.location.assign(href), children: t.confirm }, void 0, false, {
              fileName: "src/LogoutDialog.tsx",
              lineNumber: 97,
              columnNumber: 21
            }, this)
          ] }, void 0, true, {
            fileName: "src/LogoutDialog.tsx",
            lineNumber: 93,
            columnNumber: 17
          }, this)
        ] }, void 0, true, {
          fileName: "src/LogoutDialog.tsx",
          lineNumber: 90,
          columnNumber: 13
        }, this)
      },
      void 0,
      false,
      {
        fileName: "src/LogoutDialog.tsx",
        lineNumber: 83,
        columnNumber: 9
      },
      this
    ),
    host
  );
}
export {
  LogoutDialog as default
};
/**
 * Confirmation dialog, sliding down from the top, shown when a "Log out" link is clicked.
 *
 * Moodle's link (with its sesskey) is left untouched: the island only holds the click and follows that same address once
 * the user confirms. Without this script the link logs out at once, exactly as before. A native <dialog> gives the focus
 * trap, the Escape key and an inert page behind it.
 *
 * @module theme_ntt/LogoutDialog
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=LogoutDialog.dev.js.map
