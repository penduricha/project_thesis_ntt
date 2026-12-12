// src/CalendarFit.tsx
import { useEffect, useRef } from "react";
import { jsxDEV } from "react/jsx-dev-runtime";
var ROOT = '[data-template="core_calendar/month_detailed"]';
var CARD = "#topofscroll";
var VAR = "--ntt-cal-cell-h";
var MORE = '[data-action="view-more-events"]';
var BOTTOM_GAP = 12;
var MIN_CELL = 74;
var MAX_CELL = 240;
var DEBOUNCE_MS = 50;
var px = (value) => Number.parseFloat(value) || 0;
function CalendarFit() {
  const anchor = useRef(null);
  useEffect(() => {
    const island = anchor.current?.closest(".ntt-calendar-fit");
    const root = anchor.current?.closest(ROOT);
    if (!root || document.body.id !== "page-calendar-view") return;
    const host = root.closest("#region-main") ?? root;
    const card = root.closest(CARD) ?? document.body;
    const moreText = island?.dataset.more || "+__n__";
    let lastLayout = "";
    const layout = (table) => {
      const weeks = table.querySelectorAll("tbody > tr").length;
      const mobile = !window.matchMedia("(min-width: 769px)").matches;
      if (!weeks || mobile) {
        host.style.removeProperty(VAR);
        lastLayout = "";
        return;
      }
      const tableRect = table.getBoundingClientRect();
      const tableTop = tableRect.top + window.scrollY;
      const below = card.getBoundingClientRect().bottom - tableRect.bottom;
      const head = table.tHead?.getBoundingClientRect().height ?? 0;
      const cell = table.querySelector("tbody td");
      const style = cell ? getComputedStyle(cell) : null;
      const chrome = style ? px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) : 0;
      const rowHeight = (window.innerHeight - tableTop - below - BOTTOM_GAP - head) / weeks;
      const inner = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor(rowHeight - chrome)));
      const signature = `${inner}|${weeks}`;
      if (signature !== lastLayout || host.style.getPropertyValue(VAR) === "") {
        lastLayout = signature;
        host.style.setProperty(VAR, `${inner}px`);
      }
    };
    const fit = (table) => {
      const days = [];
      table.querySelectorAll("td.day.hasevent").forEach((td) => {
        const box = td.querySelector(":scope > div.d-md-block");
        const ul = box?.querySelector('[data-region="day-content"] > ul');
        if (!box || !ul || box.getClientRects().length === 0) return;
        const items = Array.from(ul.children).filter((li) => li instanceof HTMLElement && !li.matches(MORE) && li.dataset.eventFiltered !== "true");
        days.push({ items, more: ul.querySelector(`:scope > ${MORE}`), ul, box });
      });
      for (const { items, more } of days) {
        for (const li of items) {
          li.removeAttribute("data-ntt-fit");
          li.style.removeProperty("display");
          if (li.dataset.eventFolded === "true") li.dataset.eventFolded = "false";
        }
        if (more) more.style.display = "list-item";
      }
      const plans = days.map(({ items, more, ul, box }) => {
        const top = ul.getBoundingClientRect().top;
        const room = box.getBoundingClientRect().bottom - top - 2;
        const bottoms = items.map((li) => li.getBoundingClientRect().bottom - top);
        const moreHeight = more ? more.getBoundingClientRect().bottom - top - (bottoms[bottoms.length - 1] ?? 0) : 0;
        let shown = items.length;
        if (bottoms.length && bottoms[bottoms.length - 1] > room) {
          shown = bottoms.filter((bottom) => bottom + moreHeight <= room).length;
        }
        return { items, more, shown };
      });
      for (const { items, more, shown } of plans) {
        items.forEach((li, i) => {
          if (i >= shown) li.setAttribute("data-ntt-fit", "hidden");
        });
        if (!more) continue;
        const hidden = items.length - shown;
        more.style.display = hidden > 0 ? "list-item" : "none";
        more.dataset.eventFolded = "false";
        const link = more.querySelector("a");
        const text = moreText.replace("__n__", String(hidden));
        if (hidden > 0 && link && link.textContent?.trim() !== text) link.textContent = text;
      }
    };
    const observer = new MutationObserver(() => schedule());
    const watch = () => observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-event-filtered", "data-event-folded", "style"]
    });
    const run = () => {
      observer.disconnect();
      try {
        const table = root.querySelector("table.calendarmonth");
        if (table) {
          layout(table);
          fit(table);
        } else {
          host.style.removeProperty(VAR);
          lastLayout = "";
        }
      } finally {
        watch();
      }
    };
    let timer = 0;
    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, DEBOUNCE_MS);
    }
    run();
    window.addEventListener("resize", schedule);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(root);
    void document.fonts?.ready.then(schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", schedule);
      resize?.disconnect();
      observer.disconnect();
      host.style.removeProperty(VAR);
    };
  }, []);
  return /* @__PURE__ */ jsxDEV("div", { ref: anchor }, void 0, false, {
    fileName: "src/CalendarFit.tsx",
    lineNumber: 151,
    columnNumber: 12
  }, this);
}
export {
  CalendarFit as default
};
//# sourceMappingURL=CalendarFit.dev.js.map
