var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { jsxDEV } from "react/jsx-dev-runtime";
/**
 * Optional, client-side filter for the existing group cards.
 * The legacy groups module retains ownership of all card content and actions.
 *
 * @module local_nttchat/GroupFilter
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import { useEffect, useState } from "react";
const normalise = /* @__PURE__ */ __name((value) => value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim(), "normalise");
function GroupFilter({ label, nomatches }) {
  const [query, setQuery] = useState("");
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    const list = document.querySelector('[data-region="nttchat-page"] [data-region="groups"]');
    if (!list) {
      return;
    }
    const apply = /* @__PURE__ */ __name(() => {
      const cards = Array.from(list.querySelectorAll('[data-region="group"]'));
      const needle = normalise(query);
      let matched = 0;
      cards.forEach((card) => {
        const name = card.querySelector('[data-region="group-name"]')?.textContent || "";
        const visible = !needle || normalise(name).includes(needle);
        card.hidden = !visible;
        if (visible) {
          matched++;
        }
      });
      setEmpty(Boolean(needle) && cards.length > 0 && matched === 0);
    }, "apply");
    const observer = new MutationObserver(apply);
    observer.observe(list, { childList: true });
    apply();
    return () => {
      observer.disconnect();
      list.querySelectorAll('[data-region="group"]').forEach((card) => {
        card.hidden = false;
      });
    };
  }, [query]);
  return /* @__PURE__ */ jsxDEV("div", { className: "mb-3", children: [
    /* @__PURE__ */ jsxDEV("label", { htmlFor: "nttchat-filter-groups", className: "form-label", children: label }, void 0, false, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/js/esm/src/GroupFilter.tsx",
      lineNumber: 73,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(
      "input",
      {
        id: "nttchat-filter-groups",
        type: "search",
        className: "form-control",
        value: query,
        onChange: (event) => setQuery(event.target.value),
        autoComplete: "off"
      },
      void 0,
      false,
      {
        fileName: "php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/js/esm/src/GroupFilter.tsx",
        lineNumber: 74,
        columnNumber: 13
      },
      this
    ),
    /* @__PURE__ */ jsxDEV("p", { className: "text-muted mt-2 mb-0", role: "status", "aria-live": "polite", children: empty ? nomatches : "" }, void 0, false, {
      fileName: "php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/js/esm/src/GroupFilter.tsx",
      lineNumber: 76,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/js/esm/src/GroupFilter.tsx",
    lineNumber: 72,
    columnNumber: 9
  }, this);
}
__name(GroupFilter, "GroupFilter");
export {
  GroupFilter as default
};
//# sourceMappingURL=GroupFilter.dev.js.map
