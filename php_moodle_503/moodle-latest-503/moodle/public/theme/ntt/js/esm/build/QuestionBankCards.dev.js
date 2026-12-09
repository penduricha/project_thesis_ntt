// src/QuestionBankCards.tsx
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { jsxDEV } from "react/jsx-dev-runtime";
var PAGE = "page-question-edit";
var STORAGE_KEY = "ntt.qbank.view";
var INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable], .dropdown-menu';
var readView = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "table" ? "table" : "cards";
  } catch {
    return "cards";
  }
};
var windowEl = () => document.querySelector("#page-question-edit .questionbankwindow");
var tableEl = () => windowEl()?.querySelector("table.question-bank-table") ?? null;
var columnLabel = (th) => {
  const clean = (value) => (value || "").replace(/\s+/g, " ").trim();
  const title = clean(th.querySelector(".header-text .title, .header-text > span, .header-text > label")?.textContent);
  if (title) return title;
  const quoted = /['"‘“«„](.+?)['"’”»“]/.exec(th.querySelector(".qbank_columnsortorder-action-handle.move")?.getAttribute("title") || "");
  if (quoted) return clean(quoted[1]);
  const copy = th.cloneNode(true);
  copy.querySelectorAll(".handle-container, .action-menu, .sorters, .help-icon").forEach((el) => el.remove());
  return clean(copy.textContent);
};
var rowId = (tr, index) => tr.querySelector('input[type="checkbox"][name^="q"]')?.name || `row-${index}`;
function QuestionBankCards() {
  const root = useRef(null);
  const [text, setText] = useState({});
  const [view, setView] = useState(readView);
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(() => /* @__PURE__ */ new Set());
  const viewRef = useRef(view);
  const textRef = useRef(text);
  const rowsRef = useRef([]);
  viewRef.current = view;
  textRef.current = text;
  useEffect(() => {
    const host = root.current?.closest(".ntt-qbank-host");
    const d = host?.dataset || {};
    setText({
      view: d.viewLabel || "",
      cards: d.cardsLabel || "",
      table: d.tableLabel || "",
      details: d.detailsLabel || "",
      expand: d.expandLabel || "",
      collapse: d.collapseLabel || "",
      count: d.countLabel || "",
      sort: d.sortLabel || ""
    });
  }, []);
  const sync = useCallback(() => {
    const win = windowEl();
    const table = tableEl();
    if (!win || !table) {
      rowsRef.current = [];
      setRows((previous2) => previous2.length ? [] : previous2);
      return;
    }
    win.classList.add("ntt-qjs");
    win.classList.toggle("ntt-qtable", viewRef.current === "table");
    const head = table.tHead?.rows[0];
    const labels = head ? Array.from(head.cells).map(columnLabel) : [];
    if (head && textRef.current.sort) head.dataset.nttSortlabel = textRef.current.sort;
    if (head) {
      Array.from(head.cells).forEach((th, i) => {
        const sorters = th.querySelector(".sorters")?.textContent || "";
        const prefix = labels[i] && sorters && !sorters.includes(labels[i]) ? labels[i] : "";
        if (prefix) th.dataset.nttPrefix = prefix;
        else th.removeAttribute("data-ntt-prefix");
      });
    }
    const next = [];
    Array.from(table.tBodies[0]?.rows || []).forEach((tr, index) => {
      const cells = Array.from(tr.cells);
      if (labels.length && cells.length === labels.length) {
        cells.forEach((td, i) => {
          if (labels[i] && td.dataset.nttLabel !== labels[i]) td.dataset.nttLabel = labels[i];
        });
      }
      const nameCell = tr.querySelector("td.qnameidnumbertags");
      if (!nameCell) return;
      let slot = nameCell.querySelector(":scope > .ntt-qrow-slot");
      if (!slot) {
        slot = document.createElement("span");
        slot.className = "ntt-qrow-slot";
        nameCell.append(slot);
      }
      const name = nameCell.querySelector("a")?.textContent?.trim() || "";
      next.push({ id: rowId(tr, index), tr, slot, name });
    });
    const previous = rowsRef.current;
    const same = previous.length === next.length && previous.every((r, i) => r.tr === next[i].tr && r.slot === next[i].slot);
    if (!same) {
      rowsRef.current = next;
      setRows(next);
    }
  }, []);
  useEffect(() => {
    if (document.body.id !== PAGE) return;
    const scope = document.querySelector("#region-main") || document.body;
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        observer.disconnect();
        sync();
        observer.takeRecords();
        observer.observe(scope, { childList: true, subtree: true });
      });
    });
    sync();
    observer.takeRecords();
    observer.observe(scope, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      const win = windowEl();
      win?.classList.remove("ntt-qjs", "ntt-qtable");
      const table = tableEl();
      table?.querySelectorAll(".ntt-qrow-slot").forEach((el) => el.remove());
      table?.querySelectorAll("[data-ntt-label], [data-ntt-prefix], [data-ntt-sortlabel]").forEach((el) => {
        el.removeAttribute("data-ntt-label");
        el.removeAttribute("data-ntt-prefix");
        el.removeAttribute("data-ntt-sortlabel");
      });
      table?.querySelectorAll("tr.ntt-qrow-open").forEach((el) => el.classList.remove("ntt-qrow-open"));
    };
  }, [sync]);
  useEffect(() => {
    if (document.body.id === PAGE) sync();
  }, [text, sync]);
  useEffect(() => {
    windowEl()?.classList.toggle("ntt-qtable", view === "table");
    try {
      window.localStorage.setItem(STORAGE_KEY, view);
    } catch {
    }
  }, [view]);
  useEffect(() => {
    rows.forEach((row) => row.tr.classList.toggle("ntt-qrow-open", open.has(row.id)));
  }, [rows, open]);
  const toggle = useCallback((id) => {
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  useEffect(() => {
    const win = windowEl();
    if (!win || view !== "cards") return;
    const onClick = (event) => {
      const target = event.target;
      const tr = target?.closest("table.question-bank-table > tbody > tr");
      if (!tr || target?.closest(INTERACTIVE)) return;
      if (window.getSelection()?.toString()) return;
      const row = rowsRef.current.find((r) => r.tr === tr);
      if (row) toggle(row.id);
    };
    win.addEventListener("click", onClick);
    return () => win.removeEventListener("click", onClick);
  }, [view, toggle, rows.length]);
  const allOpen = rows.length > 0 && rows.every((row) => open.has(row.id));
  const toggleAll = () => setOpen(allOpen ? /* @__PURE__ */ new Set() : new Set(rows.map((row) => row.id)));
  if (document.body.id !== PAGE) return /* @__PURE__ */ jsxDEV("span", { ref: root }, void 0, false, {
    fileName: "src/QuestionBankCards.tsx",
    lineNumber: 216,
    columnNumber: 43
  }, this);
  return /* @__PURE__ */ jsxDEV("span", { ref: root, className: "ntt-qtools", children: [
    text.count && /* @__PURE__ */ jsxDEV("span", { className: "ntt-qcount", "aria-live": "polite", children: [
      text.count,
      ": ",
      /* @__PURE__ */ jsxDEV("strong", { children: rows.length }, void 0, false, {
        fileName: "src/QuestionBankCards.tsx",
        lineNumber: 220,
        columnNumber: 90
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuestionBankCards.tsx",
      lineNumber: 220,
      columnNumber: 28
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-qseg", role: "group", "aria-label": text.view, children: [
      /* @__PURE__ */ jsxDEV("button", { type: "button", "aria-pressed": view === "cards", onClick: () => setView("cards"), children: text.cards }, void 0, false, {
        fileName: "src/QuestionBankCards.tsx",
        lineNumber: 222,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("button", { type: "button", "aria-pressed": view === "table", onClick: () => setView("table"), children: text.table }, void 0, false, {
        fileName: "src/QuestionBankCards.tsx",
        lineNumber: 223,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuestionBankCards.tsx",
      lineNumber: 221,
      columnNumber: 13
    }, this),
    view === "cards" && rows.length > 0 && /* @__PURE__ */ jsxDEV("button", { type: "button", className: "ntt-qexpand", onClick: toggleAll, children: allOpen ? text.collapse : text.expand }, void 0, false, {
      fileName: "src/QuestionBankCards.tsx",
      lineNumber: 226,
      columnNumber: 17
    }, this),
    view === "cards" && rows.map((row) => createPortal(
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "ntt-qrow-toggle",
          "aria-expanded": open.has(row.id),
          "aria-label": `${text.details}: ${row.name}`,
          onClick: () => toggle(row.id),
          children: text.details
        },
        void 0,
        false,
        {
          fileName: "src/QuestionBankCards.tsx",
          lineNumber: 229,
          columnNumber: 17
        },
        this
      ),
      row.slot,
      row.id
    ))
  ] }, void 0, true, {
    fileName: "src/QuestionBankCards.tsx",
    lineNumber: 219,
    columnNumber: 9
  }, this);
}
export {
  QuestionBankCards as default
};
/**
 * Card view for the question bank list (presentation only).
 *
 * Moodle renders a 14-column <table> and its column-resize script writes inline widths (~1850px) that overflow the
 * content area. The theme turns each <tr> into a card with CSS (scss/ntt/_question.scss); this island adds the parts
 * CSS cannot do:
 *  - a Cards | Table switch and an expand/collapse-all button (view is remembered in localStorage when available),
 *  - a "Details" toggle next to each question name, and click-on-card to open or close the details,
 *  - data-ntt-label on each <td> (copied from its column title) so the compact chips are labelled.
 *
 * Moodle keeps ownership of the table, checkboxes, bulk actions, status select, Edit menu, sorting, paging and filtering.
 * React only owns its toolbar and one slot element per row (portal); everything it adds is removed on unmount. When Moodle
 * replaces the table the rows are matched again by question id; if Moodle re-renders the whole controls area the island
 * restarts with every card collapsed.
 * Without this script the cards still render with every detail visible.
 *
 * @module theme_ntt/QuestionBankCards
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=QuestionBankCards.dev.js.map
