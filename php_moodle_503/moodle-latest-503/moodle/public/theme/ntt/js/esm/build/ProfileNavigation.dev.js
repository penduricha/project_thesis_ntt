// php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx
import { useEffect, useRef, useState } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
function ProfileNavigation({ title, hint }) {
  const anchor = useRef(null);
  const [sections, setSections] = useState([]);
  useEffect(() => {
    const profile = anchor.current?.closest(".userprofile");
    const tree = profile?.querySelector(".profile_tree");
    if (!tree) {
      return;
    }
    const update = () => {
      const next = Array.from(tree.querySelectorAll(":scope > section.node_category")).map((element) => ({ element, title: element.querySelector(":scope > .card-body > h3")?.textContent?.trim() || "" })).filter((section) => section.title !== "");
      setSections(next);
    };
    const observer = new MutationObserver(update);
    observer.observe(tree, { childList: true, characterData: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, []);
  const jump = (section) => {
    if (!section.element.isConnected) {
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    section.element.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  };
  return /* @__PURE__ */ jsxDEV("div", { ref: anchor, children: sections.length > 0 && /* @__PURE__ */ jsxDEV("nav", { className: "ntt-profile-nav", "aria-label": title, children: [
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-profile-nav-intro", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-profile-nav-icon", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV("svg", { width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", children: [
        /* @__PURE__ */ jsxDEV("rect", { x: "3", y: "3", width: "7", height: "7", rx: "2" }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 53,
          columnNumber: 25
        }, this),
        /* @__PURE__ */ jsxDEV("rect", { x: "14", y: "3", width: "7", height: "7", rx: "2" }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 53,
          columnNumber: 72
        }, this),
        /* @__PURE__ */ jsxDEV("rect", { x: "3", y: "14", width: "7", height: "7", rx: "2" }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 54,
          columnNumber: 25
        }, this),
        /* @__PURE__ */ jsxDEV("rect", { x: "14", y: "14", width: "7", height: "7", rx: "2" }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 54,
          columnNumber: 73
        }, this)
      ] }, void 0, true, {
        fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
        lineNumber: 52,
        columnNumber: 21
      }, this) }, void 0, false, {
        fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
        lineNumber: 51,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("span", { children: [
        /* @__PURE__ */ jsxDEV("strong", { children: title }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 57,
          columnNumber: 23
        }, this),
        /* @__PURE__ */ jsxDEV("small", { children: hint }, void 0, false, {
          fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
          lineNumber: 57,
          columnNumber: 47
        }, this)
      ] }, void 0, true, {
        fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
        lineNumber: 57,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
      lineNumber: 50,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-profile-nav-links", children: sections.map((section, index) => /* @__PURE__ */ jsxDEV("button", { type: "button", onClick: () => jump(section), children: section.title }, index, false, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
      lineNumber: 60,
      columnNumber: 51
    }, this)) }, void 0, false, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
      lineNumber: 59,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
    lineNumber: 49,
    columnNumber: 33
  }, this) }, void 0, false, {
    fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/ProfileNavigation.tsx",
    lineNumber: 48,
    columnNumber: 12
  }, this);
}
export {
  ProfileNavigation as default
};
/**
 * Read-only navigation for the profile categories rendered by Moodle.
 * The original nodes, actions, permissions and contents remain owned by Moodle.
 *
 * @module theme_ntt/ProfileNavigation
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=ProfileNavigation.dev.js.map
