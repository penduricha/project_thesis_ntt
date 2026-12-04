// src/GraderDensity.tsx
import { useEffect, useRef, useState } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
function GraderDensity() {
  const root = useRef(null);
  const [label, setLabel] = useState("");
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const host = root.current?.closest(".ntt-grade-density-host");
    if (document.body.id === "page-grade-report-grader-index" && document.querySelector(".gradeparent")) {
      setLabel(host?.dataset.label || "");
    }
  }, []);
  useEffect(() => {
    const table = document.querySelector("#page-grade-report-grader-index .gradeparent");
    table?.classList.toggle("ntt-grade-compact", enabled);
    return () => table?.classList.remove("ntt-grade-compact");
  }, [enabled]);
  return /* @__PURE__ */ jsxDEV("span", { ref: root, children: label && /* @__PURE__ */ jsxDEV(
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
      lineNumber: 33,
      columnNumber: 39
    },
    this
  ) }, void 0, false, {
    fileName: "src/GraderDensity.tsx",
    lineNumber: 33,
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
