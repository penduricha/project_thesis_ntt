// src/NavLoading.tsx
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { jsxDEV } from "react/jsx-dev-runtime";
var SKELETON_AFTER = 300;
var GIVE_UP_AFTER = 8e3;
var NAV_AREA = [
  ".navbar",
  ".primary-navigation",
  ".secondary-navigation",
  ".tertiary-navigation",
  "#courseindex",
  ".courseindex",
  "#page-navbar",
  ".breadcrumb",
  ".activity-navigation",
  ".pagination",
  ".paging",
  ".block_navigation",
  ".block_settings",
  "#mod_quiz_navblock",
  "a.aalink",
  ".course-card"
].join(", ");
var NOT_A_PAGE_LINK = '[data-bs-toggle], [data-toggle], [data-action], [data-modal], [role="button"], [aria-haspopup="true"], [aria-expanded]';
var NOT_A_PAGE_PATH = /\/(?:pluginfile|draftfile|tokenpluginfile)\.php|\/webservice\/|\/lib\/|\/mod\/(?:resource|url|scorm|lti|imscp)\//;
var NOT_A_PAGE_QUERY = /(?:^|&)(?:download|dataformat|export|exportformat)=/;
var pageLink = (event) => {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    return null;
  }
  const link = event.target?.closest?.("a[href]") ?? null;
  if (!link || !link.closest(NAV_AREA) || link.matches(NOT_A_PAGE_LINK) || link.hasAttribute("download")) {
    return null;
  }
  if (link.target && link.target !== "_self") {
    return null;
  }
  const url = new URL(link.href, window.location.href);
  if (!/^https?:$/.test(url.protocol) || url.origin !== window.location.origin) {
    return null;
  }
  const here = window.location;
  if (url.pathname === here.pathname && url.search === here.search && (url.hash || link.getAttribute("href")?.startsWith("#"))) {
    return null;
  }
  if (NOT_A_PAGE_PATH.test(url.pathname) || NOT_A_PAGE_QUERY.test(url.search.slice(1))) {
    return null;
  }
  return link;
};
var hasUnsavedForm = () => !!document.querySelector('form[data-form-dirty="true"]');
var mainRegion = () => document.querySelector('#region-main [role="main"]') ?? document.querySelector('[role="main"]');
function Skeleton({ label }) {
  return /* @__PURE__ */ jsxDEV("div", { className: "ntt-skeleton", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV("div", { className: "ntt-skeleton__sticky", children: [
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-skeleton__status", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__spinner" }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 84,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("span", { children: label }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 85,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 83,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line ntt-skeleton__line--title" }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 87,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line" }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 88,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line ntt-skeleton__line--short" }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 89,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-skeleton__grid", children: [0, 1, 2].map((item) => /* @__PURE__ */ jsxDEV("div", { className: "ntt-skeleton__card", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line ntt-skeleton__line--short" }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 93,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line" }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 94,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line" }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 95,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-skeleton__line ntt-skeleton__line--short" }, void 0, false, {
        fileName: "src/NavLoading.tsx",
        lineNumber: 96,
        columnNumber: 29
      }, this)
    ] }, item, true, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 92,
      columnNumber: 25
    }, this)) }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 90,
      columnNumber: 17
    }, this)
  ] }, void 0, true, {
    fileName: "src/NavLoading.tsx",
    lineNumber: 82,
    columnNumber: 13
  }, this) }, void 0, false, {
    fileName: "src/NavLoading.tsx",
    lineNumber: 81,
    columnNumber: 9
  }, this);
}
function NavLoading() {
  const root = useRef(null);
  const [phase, setPhase] = useState("idle");
  const [main, setMain] = useState(null);
  const [label, setLabel] = useState("");
  useEffect(() => {
    if (document.body.id === "page-mod-quiz-attempt") {
      return void 0;
    }
    setLabel(root.current?.closest(".ntt-navloading-host")?.dataset.loadingLabel || "");
    const timers = [];
    const stop = () => {
      timers.splice(0).forEach((timer) => window.clearTimeout(timer));
      setPhase("idle");
      setMain(null);
    };
    const start = () => {
      stop();
      setPhase("bar");
      timers.push(window.setTimeout(() => {
        const region = mainRegion();
        if (region) {
          setMain(region);
          setPhase("full");
        }
      }, SKELETON_AFTER));
      timers.push(window.setTimeout(stop, GIVE_UP_AFTER));
    };
    const onClick = (event) => {
      if (!pageLink(event) || hasUnsavedForm()) {
        return;
      }
      window.setTimeout(() => {
        if (!event.defaultPrevented) {
          start();
        }
      }, 0);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        stop();
      }
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("pageshow", stop);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pageshow", stop);
      stop();
    };
  }, []);
  useEffect(() => {
    if (!main || phase !== "full") {
      return void 0;
    }
    main.classList.add("ntt-nav-busy");
    main.setAttribute("aria-busy", "true");
    return () => {
      main.classList.remove("ntt-nav-busy");
      main.removeAttribute("aria-busy");
    };
  }, [main, phase]);
  return /* @__PURE__ */ jsxDEV("div", { ref: root, className: "visually-hidden", role: "status", "aria-live": "polite", "aria-atomic": "true", children: [
    phase !== "idle" ? label : "",
    phase !== "idle" && createPortal(/* @__PURE__ */ jsxDEV("div", { className: "ntt-nav-shield", "aria-hidden": "true" }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 181,
      columnNumber: 47
    }, this), document.body),
    phase !== "idle" && createPortal(/* @__PURE__ */ jsxDEV("div", { className: "ntt-nav-progress", "aria-hidden": "true" }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 182,
      columnNumber: 47
    }, this), document.body),
    phase === "full" && main && createPortal(/* @__PURE__ */ jsxDEV(Skeleton, { label }, void 0, false, {
      fileName: "src/NavLoading.tsx",
      lineNumber: 183,
      columnNumber: 55
    }, this), main)
  ] }, void 0, true, {
    fileName: "src/NavLoading.tsx",
    lineNumber: 179,
    columnNumber: 9
  }, this);
}
export {
  NavLoading as default
};
/**
 * Feedback while a navigation link loads the next page (presentation only).
 *
 * Moodle pages are rendered by PHP and start their own JS, so apart from the quiz attempt (theme_ntt/QuizPager) a
 * navigation link still loads the next page the normal way: the server keeps running exactly as before. What changes is
 * what the user sees while waiting. Without this island the page just freezes, then blanks and rebuilds in pieces.
 *
 * Lifecycle (one island per page, mounted from the theme's core/local/toast/wrapper override):
 *  - click on a navigation link (primary / secondary / course index / breadcrumb / paging / activity navigation, same
 *    origin, plain left click, not a toggle or an action) -> a thin progress bar and a transparent shield that disables the
 *    page straight away (no double navigation), then, if the server takes longer than 300 ms, a skeleton with a spinner
 *    over the main region. Fast navigations show nothing but the bar.
 *  - pageshow (back/forward cache), Escape, or 8 s without the page being replaced (download, cancelled "leave page?"
 *    prompt, ...) -> everything is removed again.
 *  - unmount -> listeners and timers are released.
 * It does nothing on the quiz attempt page (the pager there handles it), when a form has unsaved changes (the browser may
 * ask to confirm leaving), for modified clicks / new tabs / downloads / hash links, and for links that other scripts handle
 * (they call preventDefault).
 *
 * @module theme_ntt/NavLoading
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=NavLoading.dev.js.map
