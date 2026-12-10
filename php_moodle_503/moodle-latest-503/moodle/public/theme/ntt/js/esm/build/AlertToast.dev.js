// src/AlertToast.tsx
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { jsxDEV } from "react/jsx-dev-runtime";
var STACK_ID = "ntt-toast-stack";
var AUTO_HIDE = { success: 8, info: 10 };
var kindOf = (alert) => {
  if (alert.classList.contains("alert-success")) return "success";
  if (alert.classList.contains("alert-danger")) return "danger";
  if (alert.classList.contains("alert-warning")) return "warning";
  return "info";
};
var getStack = (label) => {
  let stack = document.getElementById(STACK_ID);
  if (!stack) {
    stack = document.createElement("div");
    stack.id = STACK_ID;
    stack.className = "ntt-toast-stack";
    stack.setAttribute("role", "region");
    if (label) stack.setAttribute("aria-label", label);
    document.body.append(stack);
  }
  return stack;
};
var ICONS = {
  success: /* @__PURE__ */ jsxDEV("path", { d: "M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm4.1 6.6-4.7 5.2a.9.9 0 0 1-1.3.04L5.9 11.1a.9.9 0 1 1 1.3-1.3l1.5 1.5 4.1-4.5a.9.9 0 0 1 1.3 1.3Z" }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 54,
    columnNumber: 14
  }),
  info: /* @__PURE__ */ jsxDEV("path", { d: "M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm.9 12.6a.9.9 0 0 1-1.8 0V9.4a.9.9 0 0 1 1.8 0v4.7ZM10 7.3a1.05 1.05 0 1 1 0-2.1 1.05 1.05 0 0 1 0 2.1Z" }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 55,
    columnNumber: 11
  }),
  warning: /* @__PURE__ */ jsxDEV("path", { d: "M8.7 2.9a1.5 1.5 0 0 1 2.6 0l6.6 11.6a1.5 1.5 0 0 1-1.3 2.2H3.4a1.5 1.5 0 0 1-1.3-2.2L8.7 2.9Zm2.2 4.7a.9.9 0 0 0-1.8 0v3.4a.9.9 0 0 0 1.8 0V7.6ZM10 15a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1Z" }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 56,
    columnNumber: 14
  }),
  danger: /* @__PURE__ */ jsxDEV("path", { d: "M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm3.1 10.3a.9.9 0 1 1-1.3 1.3L10 11.3l-1.8 1.8a.9.9 0 1 1-1.3-1.3L8.7 10 6.9 8.2a.9.9 0 1 1 1.3-1.3L10 8.7l1.8-1.8a.9.9 0 1 1 1.3 1.3L11.3 10l1.8 1.8Z" }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 57,
    columnNumber: 13
  })
};
function Toast({ item, dismissLabel, onDismiss }) {
  const body = useRef(null);
  const seconds = AUTO_HIDE[item.kind];
  useEffect(() => {
    body.current?.replaceChildren(...item.nodes.map((node) => node.cloneNode(true)));
  }, [item]);
  return /* @__PURE__ */ jsxDEV(
    "div",
    {
      className: `alert alert-${item.kind} ntt-toast`,
      role: item.kind === "danger" || item.kind === "warning" ? "alert" : "status",
      style: { order: item.order },
      onKeyDown: (event) => {
        if (event.key === "Escape") onDismiss();
      },
      children: [
        /* @__PURE__ */ jsxDEV("svg", { className: "ntt-toast__icon", viewBox: "0 0 20 20", width: "20", height: "20", "aria-hidden": "true", focusable: "false", fill: "currentColor", children: ICONS[item.kind] }, void 0, false, {
          fileName: "src/AlertToast.tsx",
          lineNumber: 78,
          columnNumber: 13
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "ntt-toast__body", ref: body }, void 0, false, {
          fileName: "src/AlertToast.tsx",
          lineNumber: 81,
          columnNumber: 13
        }, this),
        /* @__PURE__ */ jsxDEV("button", { type: "button", className: "btn-close ntt-toast__close", "aria-label": dismissLabel, onClick: onDismiss }, void 0, false, {
          fileName: "src/AlertToast.tsx",
          lineNumber: 82,
          columnNumber: 13
        }, this),
        seconds && /* @__PURE__ */ jsxDEV("span", { className: "ntt-toast__timer", style: { animationDuration: `${seconds}s` }, onAnimationEnd: onDismiss, "aria-hidden": "true" }, void 0, false, {
          fileName: "src/AlertToast.tsx",
          lineNumber: 84,
          columnNumber: 17
        }, this)
      ]
    },
    void 0,
    true,
    {
      fileName: "src/AlertToast.tsx",
      lineNumber: 72,
      columnNumber: 9
    },
    this
  );
}
function AlertToast() {
  const root = useRef(null);
  const source = useRef(null);
  const [item, setItem] = useState(null);
  const [stack, setStack] = useState(null);
  const [dismissLabel, setDismissLabel] = useState("");
  useEffect(() => {
    const host = root.current?.closest(".ntt-alert-host");
    const alert = host?.previousElementSibling;
    if (!host || !(alert instanceof HTMLElement) || !alert.matches(".alert") || !alert.closest("#user-notifications")) return;
    const nodes = Array.from(alert.childNodes).filter((node) => !(node instanceof HTMLElement && node.matches(".btn-close")));
    if (!nodes.some((node) => (node.textContent || "").trim())) return;
    source.current = alert;
    alert.classList.add("ntt-alert-toasted");
    setDismissLabel(host.dataset.dismissLabel || "");
    setStack(getStack(host.dataset.regionLabel || ""));
    const order = Array.from(document.querySelectorAll("#user-notifications > .alert")).indexOf(alert);
    setItem({ kind: kindOf(alert), nodes, order });
    return () => {
      alert.classList.remove("ntt-alert-toasted");
      setItem(null);
    };
  }, []);
  const dismiss = () => {
    source.current?.remove();
    source.current = null;
    setItem(null);
  };
  return /* @__PURE__ */ jsxDEV("span", { ref: root, children: item && stack ? createPortal(/* @__PURE__ */ jsxDEV(Toast, { item, dismissLabel, onDismiss: dismiss }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 126,
    columnNumber: 43
  }, this), stack) : null }, void 0, false, {
    fileName: "src/AlertToast.tsx",
    lineNumber: 125,
    columnNumber: 9
  }, this);
}
export {
  AlertToast as default
};
/**
 * Shows Moodle's flash notifications ("Bookmark deleted.", "Post added.", ...) as toasts in the top-right corner.
 *
 * One instance is mounted per notification by the theme override of core/notification_base, which places a host element
 * right after the server-rendered `.alert`. Only alerts inside #user-notifications (the flash/session area) are
 * turned into toasts; inline alerts elsewhere on a page (empty states, form warnings) are left untouched.
 *
 * Moodle keeps the message: the toast clones the alert's nodes, the original alert is only hidden (and removed when the
 * toast is dismissed). Success and info toasts hide themselves after a few seconds (CSS timer bar, paused on hover or
 * keyboard focus, and never running for people who prefer reduced motion). Warnings and errors stay until dismissed.
 * Without this script, or when it fails to load, the original alert is shown inline, aligned with the page content.
 *
 * @module theme_ntt/AlertToast
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=AlertToast.dev.js.map
