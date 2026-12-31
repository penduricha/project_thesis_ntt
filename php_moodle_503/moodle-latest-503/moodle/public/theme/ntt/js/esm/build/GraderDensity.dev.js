// src/GraderDensity.tsx
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { jsxDEV } from "react/jsx-dev-runtime";
var TOOLBAR = "#region-main .tertiary-navigation > .d-flex";
function GraderDensity() {
  const root = useRef(null);
  const [label, setLabel] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [countLabel, setCountLabel] = useState("");
  const [count, setCount] = useState(0);
  const [slot, setSlot] = useState(null);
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
  useEffect(() => {
    const frame = document.querySelector("#page-grade-report-grader-index .gradeparent");
    if (!frame) return;
    const measure = () => {
      const top = Math.round(frame.getBoundingClientRect().top + window.scrollY);
      frame.style.setProperty("--ntt-gr-top", `${top}px`);
    };
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      frame.style.removeProperty("--ntt-gr-top");
    };
  }, []);
  useEffect(() => {
    const bar = document.querySelector(TOOLBAR);
    if (document.body.id !== "page-grade-report-grader-index" || !bar) return;
    const el = document.createElement("div");
    el.className = "navitem ntt-grade-tools-slot";
    bar.append(el);
    setSlot(el);
    return () => {
      el.remove();
      setSlot(null);
    };
  }, []);
  const tools = /* @__PURE__ */ jsxDEV("span", { className: "ntt-grade-tools", children: [
    countLabel && /* @__PURE__ */ jsxDEV("span", { className: "ntt-grade-count", "aria-live": "polite", children: [
      countLabel,
      ": ",
      /* @__PURE__ */ jsxDEV("strong", { children: count }, void 0, false, {
        fileName: "src/GraderDensity.tsx",
        lineNumber: 95,
        columnNumber: 95
      }, this)
    ] }, void 0, true, {
      fileName: "src/GraderDensity.tsx",
      lineNumber: 95,
      columnNumber: 28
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
        lineNumber: 96,
        columnNumber: 23
      },
      this
    )
  ] }, void 0, true, {
    fileName: "src/GraderDensity.tsx",
    lineNumber: 94,
    columnNumber: 9
  }, this);
  return /* @__PURE__ */ jsxDEV("span", { ref: root, children: slot ? createPortal(tools, slot) : tools }, void 0, false, {
    fileName: "src/GraderDensity.tsx",
    lineNumber: 101,
    columnNumber: 12
  }, this);
}
export {
  GraderDensity as default
};
/**
 * Presentation-only tools for the Moodle grader report: the visible-student count and the row-density toggle.
 * The server-rendered table, grading forms, sticky headers, search and filters stay Moodle-owned.
 *
 * The controls are rendered into the report toolbar (next to the report switcher, search and name filter) instead of
 * at the bottom of the page where Moodle's per-page selector sits. React only owns the one slot element it creates and
 * removes again on unmount; it never moves, clones or re-renders any Moodle node. Without the toolbar it falls back
 * to rendering in place, exactly as before.
 *
 * It also tells the stylesheet where the table frame starts (--ntt-gr-top on `.gradeparent`): on wide screens the frame
 * is as tall as the rest of the viewport, and that depends on how tall the page header and toolbar currently are.
 *
 * @module theme_ntt/GraderDensity
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=GraderDensity.dev.js.map
