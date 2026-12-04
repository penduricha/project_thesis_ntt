// src/GraderDensity.tsx
import { useEffect, useRef, useState } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
function GraderDensity() {
  const root = useRef(null);
  const [label, setLabel] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [countLabel, setCountLabel] = useState("");
  const [count, setCount] = useState(0);
  useEffect(() => {
    const host = root.current?.closest(".ntt-grade-density-host");
    const table = document.querySelector("#user-grades");
    if (document.body.id !== "page-grade-report-grader-index" || !table) return;
    setLabel(host?.dataset.label || "");
    setCountLabel(host?.dataset.countLabel || "");
    const update = () => setCount(table.querySelectorAll("tr.userrow").length);
    const observer = new MutationObserver(update);
    observer.observe(table, { childList: true, subtree: true });
    update();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const table = document.querySelector("#page-grade-report-grader-index .gradeparent");
    table?.classList.toggle("ntt-grade-compact", enabled);
    return () => table?.classList.remove("ntt-grade-compact");
  }, [enabled]);
  return /* @__PURE__ */ jsxDEV("span", { ref: root, className: "ntt-grade-tools", children: [
    countLabel && /* @__PURE__ */ jsxDEV("span", { className: "ntt-grade-count", "aria-live": "polite", children: [
      countLabel,
      ": ",
      /* @__PURE__ */ jsxDEV("strong", { children: count }, void 0, false, {
        fileName: "src/GraderDensity.tsx",
        lineNumber: 41,
        columnNumber: 139
      }, this)
    ] }, void 0, true, {
      fileName: "src/GraderDensity.tsx",
      lineNumber: 41,
      columnNumber: 72
    }, this),
    label && /* @__PURE__ */ jsxDEV(
      "button",
      {
        type: "button",
        className: "ntt-grade-density",
        "aria-pressed": enabled,
        onClick: () => setEnabled((value) => !value),
        children: label
      },
      void 0,
      false,
      {
        fileName: "src/GraderDensity.tsx",
        lineNumber: 41,
        columnNumber: 181
      },
      this
    )
  ] }, void 0, true, {
    fileName: "src/GraderDensity.tsx",
    lineNumber: 41,
    columnNumber: 12
  }, this);
}
export {
  GraderDensity as default
};
/**
 * Presentation-only row-density toggle for the Moodle grader report.
 * The server-rendered table, grading forms, sticky headers and actions stay Moodle-owned.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=GraderDensity.dev.js.map
