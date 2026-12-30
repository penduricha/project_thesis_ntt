// src/MessagesEmpty.tsx
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
var DEFAULT_STRINGS = {
  title: "Select a conversation",
  text: "Pick a conversation from the list, or search for a person to start a new one.",
  action: "Find people",
  back: "Back to Messages"
};
var SEARCH = '[data-region="panel-header-container"] input[type="text"]';
function startSearch(app) {
  window.setTimeout(() => {
    const input = app.querySelector(SEARCH);
    input?.focus();
    input?.click();
  }, 0);
}
function settleFocus(app) {
  window.setTimeout(() => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.matches(SEARCH)) {
      active.blur();
      app.querySelector(".overview-section-toggle")?.focus({ preventScroll: true });
    }
  }, 0);
}
function Message({ strings, app }) {
  const canSearch = app.querySelector(SEARCH) !== null;
  return /* @__PURE__ */ jsxDEV("div", { className: "ntt-msg-empty", children: [
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-msg-empty__icon", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV("svg", { viewBox: "0 0 24 24", width: "32", height: "32", focusable: "false", children: [
      /* @__PURE__ */ jsxDEV(
        "path",
        {
          d: "M7.9 20A9 9 0 1 0 4 16.1L2.5 21.5z",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.6",
          strokeLinecap: "round",
          strokeLinejoin: "round"
        },
        void 0,
        false,
        {
          fileName: "src/MessagesEmpty.tsx",
          lineNumber: 79,
          columnNumber: 21
        },
        this
      ),
      /* @__PURE__ */ jsxDEV("circle", { cx: "8.5", cy: "12", r: "1.1", fill: "currentColor" }, void 0, false, {
        fileName: "src/MessagesEmpty.tsx",
        lineNumber: 87,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("circle", { cx: "12.5", cy: "12", r: "1.1", fill: "currentColor" }, void 0, false, {
        fileName: "src/MessagesEmpty.tsx",
        lineNumber: 88,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("circle", { cx: "16.5", cy: "12", r: "1.1", fill: "currentColor" }, void 0, false, {
        fileName: "src/MessagesEmpty.tsx",
        lineNumber: 89,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 78,
      columnNumber: 17
    }, this) }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 77,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("h2", { className: "ntt-msg-empty__title", children: strings.title }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 92,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("p", { className: "ntt-msg-empty__text", children: strings.text }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 93,
      columnNumber: 13
    }, this),
    canSearch && /* @__PURE__ */ jsxDEV(
      "button",
      {
        type: "button",
        className: "btn btn-outline-primary ntt-msg-empty__action",
        onClick: () => startSearch(app),
        children: strings.action
      },
      void 0,
      false,
      {
        fileName: "src/MessagesEmpty.tsx",
        lineNumber: 95,
        columnNumber: 17
      },
      this
    )
  ] }, void 0, true, {
    fileName: "src/MessagesEmpty.tsx",
    lineNumber: 76,
    columnNumber: 9
  }, this);
}
function Back({ label, app }) {
  return /* @__PURE__ */ jsxDEV("a", { href: "#", role: "button", className: "ntt-msg-back", "data-route-back": "", onClick: () => settleFocus(app), children: [
    /* @__PURE__ */ jsxDEV("svg", { viewBox: "0 0 24 24", width: "20", height: "20", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ jsxDEV("path", { d: "M15 5l-7 7 7 7", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 111,
      columnNumber: 17
    }, this) }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 110,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("span", { children: label }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 113,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/MessagesEmpty.tsx",
    lineNumber: 109,
    columnNumber: 9
  }, this);
}
function MessagesEmpty(props) {
  const strings = useMemo(() => ({ ...DEFAULT_STRINGS, ...props.strings }), [props.strings]);
  const [mounted, setMounted] = useState(null);
  useEffect(() => {
    const app = document.querySelector('[data-region="message-index"]');
    const pane = app?.querySelector('[data-region="body-container"]')?.parentElement;
    if (!app || !pane) {
      return;
    }
    const empty = document.createElement("div");
    empty.className = "ntt-msg-empty-slot";
    pane.append(empty);
    const back = document.createElement("div");
    back.className = "ntt-msg-back-slot";
    pane.prepend(back);
    document.body.classList.add("ntt-msg-on");
    const hidden = app.getAttribute("aria-hidden");
    if (hidden === "true") {
      app.removeAttribute("aria-hidden");
    }
    setMounted({ empty, back, app });
    return () => {
      empty.remove();
      back.remove();
      document.body.classList.remove("ntt-msg-on");
      if (hidden !== null) {
        app.setAttribute("aria-hidden", hidden);
      }
      setMounted(null);
    };
  }, []);
  if (!mounted) {
    return null;
  }
  return /* @__PURE__ */ jsxDEV(Fragment, { children: [
    createPortal(/* @__PURE__ */ jsxDEV(Message, { strings, app: mounted.app }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 158,
      columnNumber: 27
    }, this), mounted.empty),
    createPortal(/* @__PURE__ */ jsxDEV(Back, { label: strings.back, app: mounted.app }, void 0, false, {
      fileName: "src/MessagesEmpty.tsx",
      lineNumber: 159,
      columnNumber: 27
    }, this), mounted.back)
  ] }, void 0, true, {
    fileName: "src/MessagesEmpty.tsx",
    lineNumber: 157,
    columnNumber: 9
  }, this);
}
export {
  DEFAULT_STRINGS,
  MessagesEmpty as default
};
/**
 * Messages page (message/index.php): the small things the page needs that CSS cannot supply.
 *
 *  1. What the right-hand side says while no conversation is open. Moodle leaves that pane blank until the person picks a
 *     conversation, so a first-time visitor has nothing to read. One short message there: what to do, and a button that does what
 *     clicking Moodle's own search box does.
 *  2. A way back on a phone. The theme shows one pane at a time on a narrow screen (list, or the open conversation). Moodle only
 *     draws its own back button on a conversation opened from a link; one opened from the list has none, because on a wide screen
 *     the list stays beside it. So on a phone React adds a back button, marked with the attribute Moodle's own back buttons carry
 *     (data-route-back): Moodle's page script handles the click exactly as it does for its own.
 *  3. Moodle's template marks the whole messaging region aria-hidden="true" and, on this page (which has no drawer to open), never
 *     removes it: a screen reader finds an empty page. The attribute is removed while the script runs and put back on unmount.
 *
 * Nothing of Moodle's is moved, replaced or listened to. React owns two empty elements it adds to the right-hand pane and removes
 * again on unmount (plus a class on <body>, so the theme knows the back button exists before it hides the list). Which of them
 * shows is decided by theme CSS from Moodle's own state (a view is "open" when Moodle removes .hidden from it), so there is nothing
 * to keep in sync. Without this script the page is Moodle's, with the theme's layout and no message and no phone back button (the
 * theme then leaves the phone layout as Moodle has it, so nobody is stranded).
 *
 * @module theme_ntt/MessagesEmpty
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=MessagesEmpty.dev.js.map
