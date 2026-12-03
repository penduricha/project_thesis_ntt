// php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/DrawerCurrent.tsx
import { useEffect, useRef, useState } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
function DrawerCurrent() {
  const anchor = useRef(null);
  const [current, setCurrent] = useState("");
  const [label, setLabel] = useState("");
  useEffect(() => {
    const host = anchor.current?.parentElement;
    const drawer = host?.closest("#theme_boost-drawers-courseindex");
    const content = drawer?.querySelector(".drawercontent");
    if (!host || !content) {
      return;
    }
    setLabel(host.dataset.drawerCurrentLabel || "");
    const update = () => {
      const item = content.querySelector(".courseindex .courseindex-item.pageitem");
      const name = item?.querySelector('[data-for="cm_name"], [data-for="section_title"]');
      setCurrent(name?.textContent?.trim() || "");
    };
    const observer = new MutationObserver(update);
    observer.observe(content, { attributes: true, attributeFilter: ["class"], childList: true, characterData: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, []);
  return /* @__PURE__ */ jsxDEV("div", { ref: anchor, children: current && label && /* @__PURE__ */ jsxDEV("p", { className: "ntt-drawer-current", children: [
    /* @__PURE__ */ jsxDEV("span", { children: [
      label,
      ":"
    ] }, void 0, true, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/DrawerCurrent.tsx",
      lineNumber: 39,
      columnNumber: 85
    }, this),
    " ",
    /* @__PURE__ */ jsxDEV("strong", { children: current }, void 0, false, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/DrawerCurrent.tsx",
      lineNumber: 39,
      columnNumber: 107
    }, this)
  ] }, void 0, true, {
    fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/DrawerCurrent.tsx",
    lineNumber: 39,
    columnNumber: 51
  }, this) }, void 0, false, {
    fileName: "php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/js/esm/src/DrawerCurrent.tsx",
    lineNumber: 39,
    columnNumber: 12
  }, this);
}
export {
  DrawerCurrent as default
};
/**
 * Read-only React enhancement for the Moodle course index drawer.
 * Moodle owns the actual navigation, tree, focus, editing and drawer state.
 *
 * @module theme_ntt/DrawerCurrent
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=DrawerCurrent.dev.js.map
