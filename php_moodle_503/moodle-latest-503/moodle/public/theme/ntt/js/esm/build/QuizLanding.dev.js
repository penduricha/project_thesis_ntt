// src/QuizLanding.tsx
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

// src/quizReportData.ts
function parseNumber(text) {
  const match = (text ?? "").replace(/[\s\u00a0\u202f]/g, "").match(/-?\d[\d.,]*/);
  if (!match) {
    return NaN;
  }
  let value = match[0];
  const dot = value.lastIndexOf(".");
  const comma = value.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) {
    const decimal = Math.max(dot, comma);
    value = value.slice(0, decimal).replace(/[.,]/g, "") + "." + value.slice(decimal + 1);
  } else if (comma >= 0) {
    value = /^-?\d{1,3}(,\d{3})+$/.test(value) ? value.replace(/,/g, "") : value.replace(",", ".");
  }
  return Number.parseFloat(value);
}

// src/quizLandingData.ts
var NUMBER = /\d+(?:[.,]\d+)*/g;
var clean = (text) => (text ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
function splitFact(line) {
  const match = line.match(/^(.{1,60}?)\s*[:\uff1a]\s+(\S.*)$/);
  if (match && !/\d$/.test(match[1])) {
    return { label: match[1], value: match[2] };
  }
  return { label: "", value: line };
}
function looksLikeDate(text) {
  return /\b\d{4}\b/.test(text) && /\d{1,2}[:.]\d{2}/.test(text);
}
function readFacts(main) {
  const box = main.querySelector(":scope > .quizinfo");
  if (!box) {
    return { facts: [], node: null };
  }
  let lines = Array.from(box.querySelectorAll("p")).map((item) => clean(item.textContent)).filter(Boolean);
  if (lines.length === 0 && clean(box.textContent) !== "") {
    lines = [clean(box.textContent)];
  }
  return { facts: lines.map(splitFact), node: lines.length > 0 ? box : null };
}
function readGrade(main) {
  const heading = main.querySelector("#feedback > h3:first-child");
  if (!heading) {
    return { grade: null, node: null };
  }
  const text = clean(heading.textContent);
  const tokens = text.match(NUMBER) ?? [];
  if (tokens.length !== 2) {
    return { grade: null, node: null };
  }
  const value = parseNumber(tokens[0]);
  const max = parseNumber(tokens[1]);
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value < 0) {
    return { grade: null, node: null };
  }
  const label = clean(text.slice(0, text.indexOf(tokens[0]))).replace(/[\s:\uff1a]+$/, "");
  const box = heading.parentElement;
  return {
    grade: {
      valueText: tokens[0],
      maxText: tokens[1],
      percent: Math.min(100, value / max * 100),
      label,
      caption: text
    },
    node: box && box.id === "feedback" && box.children.length === 1 ? box : heading
  };
}
function readCounter(main) {
  const link = main.querySelector(".quizattemptcounts a[href]");
  const node = link?.closest(".quizattemptcounts") ?? null;
  if (!link || !node || node.querySelector("p")) {
    return { counter: null, node: null };
  }
  const fact = splitFact(clean(link.textContent));
  const match = fact.value.match(/^(\d+(?:[.,]\d+)*)\s*(.*)$/);
  if (!fact.label || !match) {
    return { counter: null, node: null };
  }
  return { counter: { label: fact.label, value: match[1], detail: match[2], href: link.href }, node };
}
function partsOf(cell) {
  const parts = [];
  cell.childNodes.forEach((node) => {
    const text = node.textContent ?? "";
    if (clean(text) === "" && !/\s/.test(text)) {
      return;
    }
    const bold = node instanceof Element && /^(b|strong)$/i.test(node.tagName);
    const last = parts[parts.length - 1];
    if (last && last.bold === bold) {
      last.text += text;
    } else {
      parts.push({ text, bold });
    }
  });
  return parts.map((part) => ({ ...part, text: part.text.replace(/[\s\u00a0\u202f]+/g, " ") })).filter((part) => part.text !== "" && part.text !== " ");
}
function readAttempt(card, index, stateByName) {
  const name = clean(card.querySelector(".card-title")?.textContent);
  const rows = Array.from(card.querySelectorAll("table tr"));
  const cells = [];
  const tds = [];
  let stateCell = -1;
  let gradeCell = -1;
  let state = null;
  let percent = null;
  let gradeText = null;
  rows.forEach((row) => {
    const td = row.querySelector("td");
    if (!td) {
      return;
    }
    const text = clean(td.textContent);
    tds.push(td);
    cells.push({ label: clean(row.querySelector("th")?.textContent), parts: partsOf(td), text });
    const known = stateByName.get(text.toLowerCase());
    if (known && state === null) {
      state = known;
      stateCell = cells.length - 1;
    }
    if (td.querySelector("b, strong")) {
      gradeCell = cells.length - 1;
    }
  });
  if (gradeCell >= 0) {
    const td = tds[gradeCell];
    const bold = Array.from(td.querySelectorAll("b, strong")).map((item) => clean(item.textContent));
    const numbers = clean(td.textContent).match(NUMBER) ?? [];
    const value = parseNumber(bold[0]);
    gradeText = bold[0] ?? null;
    if (bold.length > 1 && Number.isFinite(parseNumber(bold[1]))) {
      percent = parseNumber(bold[1]);
    } else if (numbers.length >= 2 && Number.isFinite(value) && parseNumber(numbers[1]) > 0) {
      percent = value / parseNumber(numbers[1]) * 100;
    }
    if (percent !== null) {
      percent = Math.max(0, Math.min(100, percent));
    }
  }
  const link = card.querySelector(".card-body a[href]");
  const number = Number.parseInt((name.match(/(\d+)\s*$/) ?? [])[1] ?? "", 10);
  return {
    key: link?.href ?? `${name}-${index}`,
    name,
    number: Number.isFinite(number) ? number : index + 1,
    state,
    cells,
    stateCell,
    gradeCell,
    gradeText,
    percent,
    review: link ? { href: link.href, text: clean(link.textContent), title: link.getAttribute("title") ?? "" } : null,
    note: link ? "" : clean(card.querySelector(".card-body")?.textContent)
  };
}
function readAttempts(main, states) {
  const list = Array.from(main.querySelectorAll(":scope > ul")).find((item) => item.querySelector("table.quizreviewsummary"));
  if (!list) {
    return { attempts: [], title: "", list: null, nodes: [] };
  }
  const stateByName = /* @__PURE__ */ new Map();
  Object.keys(states).forEach((key) => {
    const name = clean(states[key]).toLowerCase();
    if (name !== "") {
      stateByName.set(name, key);
    }
  });
  const attempts = Array.from(list.querySelectorAll(":scope > li .card")).map(
    (card, index) => readAttempt(card, index, stateByName)
  );
  const heading = list.previousElementSibling?.matches("h3") ? list.previousElementSibling : null;
  return {
    attempts,
    title: clean(heading?.textContent),
    list: attempts.length > 0 ? list : null,
    nodes: attempts.length > 0 ? [list, ...heading ? [heading] : []] : []
  };
}
function readLanding(root, states) {
  const main = root.querySelector('[role="main"]');
  if (!main) {
    return null;
  }
  const info = readFacts(main);
  const grade = readGrade(main);
  const counter = readCounter(main);
  const list = readAttempts(main, states);
  const landing = {
    facts: info.facts,
    grade: grade.grade,
    counter: counter.counter,
    attempts: list.attempts,
    attemptsTitle: list.title,
    canStart: main.querySelector(".quizstartbuttondiv") !== null,
    attemptsList: list.list,
    replaced: [info.node, grade.node, counter.node, ...list.nodes].filter((node) => node !== null)
  };
  const empty = landing.facts.length === 0 && !landing.grade && !landing.counter && landing.attempts.length === 0;
  return empty ? null : landing;
}

// src/quizReportModel.ts
function makeFormatters(locale, averageDecimals) {
  const make = (min, max) => {
    try {
      return new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max });
    } catch {
      return new Intl.NumberFormat(void 0, { minimumFractionDigits: min, maximumFractionDigits: max });
    }
  };
  const integer = make(0, 0);
  const grade = make(0, 2);
  const average = make(averageDecimals, averageDecimals);
  return {
    int: (value) => integer.format(value),
    grade: (value) => grade.format(value),
    mark: (value) => grade.format(value),
    average: (value) => average.format(value),
    // Never "0%" for something that exists, never "100%" for something that is not complete.
    percent: (share) => {
      const rounded = Math.round(share * 100);
      const safe = share > 0 && rounded === 0 ? 1 : share < 1 && rounded === 100 ? 99 : rounded;
      return `${integer.format(safe)}%`;
    }
  };
}

// src/QuizLanding.tsx
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
var DEFAULT_STRINGS = {
  summary: "Quiz summary",
  grade_label: "Your grade",
  attempts_made: "Attempts made",
  open_report: "Open results report",
  none: "You have not attempted this quiz yet.",
  attempts_title: "Your attempts",
  trend: "Grade by attempt",
  col_attempt: "Attempt",
  col_actions: "Actions",
  // The names Moodle itself prints in the "Status" row (quiz language pack), so the states are recognised in any language.
  state_inprogress: "In progress",
  state_overdue: "Overdue",
  state_finished: "Finished",
  state_abandoned: "Never submitted"
};
var RING_RADIUS = 52;
var RING_LENGTH = 2 * Math.PI * RING_RADIUS;
var LABEL_MAX = 32;
var Chevron = () => /* @__PURE__ */ jsxDEV(
  "svg",
  {
    viewBox: "0 0 16 16",
    width: "14",
    height: "14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.8",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    focusable: "false",
    children: /* @__PURE__ */ jsxDEV("path", { d: "M6 3l5 5-5 5" }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 56,
      columnNumber: 9
    })
  },
  void 0,
  false,
  {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 54,
    columnNumber: 5
  }
);
function GradeRing({ landing, strings: s, f }) {
  const grade = landing.grade;
  if (!grade) {
    return null;
  }
  const arc = grade.percent / 100 * RING_LENGTH;
  const label = grade.label !== "" && grade.label.length <= LABEL_MAX ? grade.label : s.grade_label;
  return /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-grade", children: [
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-ring", role: "img", "aria-label": grade.caption, children: [
      /* @__PURE__ */ jsxDEV("svg", { viewBox: "0 0 120 120", "aria-hidden": "true", focusable: "false", children: [
        /* @__PURE__ */ jsxDEV("circle", { className: "ntt-ql-ring-track", cx: "60", cy: "60", r: RING_RADIUS, fill: "none", strokeWidth: "10" }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 77,
          columnNumber: 21
        }, this),
        arc > 0.5 && /* @__PURE__ */ jsxDEV(
          "circle",
          {
            className: "ntt-ql-ring-arc",
            cx: "60",
            cy: "60",
            r: RING_RADIUS,
            fill: "none",
            strokeWidth: "10",
            strokeLinecap: "round",
            strokeDasharray: `${arc} ${RING_LENGTH}`
          },
          void 0,
          false,
          {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 79,
            columnNumber: 25
          },
          this
        )
      ] }, void 0, true, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 76,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-ring-text", "aria-hidden": "true", children: [
        /* @__PURE__ */ jsxDEV("span", { className: `ntt-ql-ring-value${grade.valueText.length > 6 ? " ntt-ql-ring-value--long" : ""}`, children: grade.valueText }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 84,
          columnNumber: 21
        }, this),
        /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-ring-max", children: [
          "/ ",
          grade.maxText
        ] }, void 0, true, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 87,
          columnNumber: 21
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 83,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 75,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("p", { className: "ntt-ql-grade-label", children: label }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 90,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("p", { className: "ntt-ql-grade-percent", children: f.percent(grade.percent / 100) }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 91,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 74,
    columnNumber: 9
  }, this);
}
function Counter({ landing, strings: s }) {
  const counter = landing.counter;
  if (!counter) {
    return null;
  }
  return /* @__PURE__ */ jsxDEV("a", { className: "ntt-ql-counter", href: counter.href, children: [
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-counter-value", children: counter.value }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 103,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-counter-label", children: counter.label }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 104,
      columnNumber: 13
    }, this),
    counter.detail !== "" && /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-counter-detail", children: counter.detail }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 105,
      columnNumber: 39
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-counter-go", children: [
      s.open_report,
      /* @__PURE__ */ jsxDEV(Chevron, {}, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 108,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 106,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 102,
    columnNumber: 9
  }, this);
}
function LiveAttempt({ attempt }) {
  const state = attempt.stateCell >= 0 ? attempt.cells[attempt.stateCell].text : "";
  const started = attempt.cells.find((cell, index) => index !== attempt.stateCell && looksLikeDate(cell.text))?.text;
  return /* @__PURE__ */ jsxDEV("p", { className: `ntt-ql-live ntt-ql-live--${attempt.state}`, children: [
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-dot", "aria-hidden": "true" }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 120,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("strong", { children: state }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 121,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("span", { children: [attempt.name, started].filter(Boolean).join(" \xB7 ") }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 122,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 119,
    columnNumber: 9
  }, this);
}
function Hero(props) {
  const { landing, strings: s, f } = props;
  const live = landing.attempts.find((attempt) => attempt.state === "inprogress" || attempt.state === "overdue");
  const aside = landing.grade ? /* @__PURE__ */ jsxDEV(GradeRing, { ...props }, void 0, false, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 130,
    columnNumber: 35
  }, this) : landing.counter ? /* @__PURE__ */ jsxDEV(Counter, { ...props }, void 0, false, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 130,
    columnNumber: 80
  }, this) : null;
  const made = landing.counter ? null : landing.attempts.length;
  const none = landing.attempts.length === 0 && !landing.counter && landing.canStart;
  const points = trendPoints(landing.attempts);
  const pairs = landing.facts.filter((fact) => fact.label !== "");
  const notes = landing.facts.filter((fact) => fact.label === "");
  return /* @__PURE__ */ jsxDEV(
    "section",
    {
      className: `ntt-ql-hero${aside ? " ntt-ql-hero--aside" : ""}${points.length >= 2 ? " ntt-ql-hero--trend" : ""}`,
      "aria-label": s.summary,
      children: [
        aside && /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-aside", children: aside }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 143,
          columnNumber: 23
        }, this),
        /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-main", children: [
          live && /* @__PURE__ */ jsxDEV(LiveAttempt, { attempt: live }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 145,
            columnNumber: 26
          }, this),
          (pairs.length > 0 || made) && /* @__PURE__ */ jsxDEV("ul", { className: "ntt-ql-facts", children: [
            pairs.map((fact, index) => /* @__PURE__ */ jsxDEV("li", { className: "ntt-ql-fact", children: [
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-fact-label", children: fact.label }, void 0, false, {
                fileName: "src/QuizLanding.tsx",
                lineNumber: 150,
                columnNumber: 33
              }, this),
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-fact-value", children: fact.value }, void 0, false, {
                fileName: "src/QuizLanding.tsx",
                lineNumber: 151,
                columnNumber: 33
              }, this)
            ] }, index, true, {
              fileName: "src/QuizLanding.tsx",
              lineNumber: 149,
              columnNumber: 29
            }, this)),
            made ? /* @__PURE__ */ jsxDEV("li", { className: "ntt-ql-fact", children: [
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-fact-label", children: s.attempts_made }, void 0, false, {
                fileName: "src/QuizLanding.tsx",
                lineNumber: 156,
                columnNumber: 33
              }, this),
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-fact-value", children: f.int(made) }, void 0, false, {
                fileName: "src/QuizLanding.tsx",
                lineNumber: 157,
                columnNumber: 33
              }, this)
            ] }, void 0, true, {
              fileName: "src/QuizLanding.tsx",
              lineNumber: 155,
              columnNumber: 29
            }, this) : null
          ] }, void 0, true, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 147,
            columnNumber: 21
          }, this),
          notes.length > 0 && /* @__PURE__ */ jsxDEV("ul", { className: "ntt-ql-notes", children: notes.map((fact, index) => /* @__PURE__ */ jsxDEV("li", { children: fact.value }, index, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 164,
            columnNumber: 53
          }, this)) }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 163,
            columnNumber: 21
          }, this),
          none && /* @__PURE__ */ jsxDEV("p", { className: "ntt-ql-none", children: s.none }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 167,
            columnNumber: 26
          }, this)
        ] }, void 0, true, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 144,
          columnNumber: 13
        }, this),
        points.length >= 2 && /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-trendbox", children: [
          /* @__PURE__ */ jsxDEV("p", { className: "ntt-ql-fact-label", children: s.trend }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 171,
            columnNumber: 21
          }, this),
          /* @__PURE__ */ jsxDEV(Trend, { points, strings: s, f }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 172,
            columnNumber: 21
          }, this)
        ] }, void 0, true, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 170,
          columnNumber: 17
        }, this)
      ]
    },
    void 0,
    true,
    {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 139,
      columnNumber: 9
    },
    this
  );
}
function splitDate(text) {
  const at = text.lastIndexOf(",");
  if (at < 0) {
    return null;
  }
  const time = text.slice(at + 1).trim();
  return /^\d{1,2}[:.]\d{2}/.test(time) ? [text.slice(0, at).trim(), time] : null;
}
function CellContent({ attempt, index }) {
  const cell = attempt.cells[index];
  if (index === attempt.stateCell && attempt.state) {
    return /* @__PURE__ */ jsxDEV("span", { className: `ntt-ql-state ntt-ql-state--${attempt.state}`, children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-dot", "aria-hidden": "true" }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 198,
        columnNumber: 17
      }, this),
      cell.text
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 197,
      columnNumber: 13
    }, this);
  }
  if (cell.text === "" || cell.text === "-") {
    return /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-empty", children: "\u2013" }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 204,
      columnNumber: 16
    }, this);
  }
  if (looksLikeDate(cell.text)) {
    const pair = splitDate(cell.text);
    return pair ? /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-date", children: [
      /* @__PURE__ */ jsxDEV("span", { children: pair[0] }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 210,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-time", children: pair[1] }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 211,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 209,
      columnNumber: 13
    }, this) : cell.text;
  }
  if (index === attempt.gradeCell) {
    return /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-gradecell", children: [
      /* @__PURE__ */ jsxDEV("span", { children: cell.parts.map((part, at) => part.bold ? /* @__PURE__ */ jsxDEV("strong", { children: part.text }, at, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 220,
        columnNumber: 27
      }, this) : /* @__PURE__ */ jsxDEV("span", { children: part.text }, at, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 221,
        columnNumber: 27
      }, this)) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 218,
        columnNumber: 17
      }, this),
      attempt.percent !== null && /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-meter", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV("span", { style: { width: `${attempt.percent}%` } }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 225,
        columnNumber: 25
      }, this) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 224,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 217,
      columnNumber: 13
    }, this);
  }
  return cell.text;
}
var BAR = 18;
var GAP = 10;
var PLOT = 64;
var TOP = 16;
var BASE = TOP + PLOT;
var MAX_BARS = 12;
function columnPath(x, y, height) {
  const r = Math.min(4, height / 2);
  return `M${x} ${y + height}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + BAR - r}Q${x + BAR} ${y} ${x + BAR} ${y + r}V${y + height}Z`;
}
function trendPoints(attempts) {
  return attempts.filter((attempt) => attempt.percent !== null).sort((a, b) => a.number - b.number).slice(-MAX_BARS);
}
function Trend({ points, strings: s, f }) {
  const width = points.length * (BAR + GAP) - GAP;
  const height = BASE + 16;
  const best = points.reduce((top, item, at) => item.percent > points[top].percent ? at : top, 0);
  const text = (attempt) => f.percent(attempt.percent / 100);
  const description = `${s.trend}: ${points.map((attempt) => `${attempt.name} ${text(attempt)}`).join(", ")}`;
  return /* @__PURE__ */ jsxDEV("figure", { className: "ntt-ql-trend", role: "img", "aria-label": description, children: /* @__PURE__ */ jsxDEV("svg", { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true", focusable: "false", children: points.map((attempt, at) => {
    const x = at * (BAR + GAP);
    const bar = Math.max(2, attempt.percent / 100 * PLOT);
    const labelled = at === best || at === points.length - 1;
    return /* @__PURE__ */ jsxDEV("g", { children: [
      /* @__PURE__ */ jsxDEV("title", { children: `${attempt.name}: ${attempt.gradeText ?? ""} (${text(attempt)})` }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 276,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("path", { className: "ntt-ql-trend-track", d: columnPath(x, TOP, PLOT) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 277,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV("path", { className: "ntt-ql-trend-bar", d: columnPath(x, BASE - bar, bar) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 278,
        columnNumber: 29
      }, this),
      labelled && /* @__PURE__ */ jsxDEV("text", { className: "ntt-ql-trend-value", x: x + BAR / 2, y: BASE - bar - 4, textAnchor: "middle", children: text(attempt) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 280,
        columnNumber: 33
      }, this),
      /* @__PURE__ */ jsxDEV("text", { className: "ntt-ql-trend-x", x: x + BAR / 2, y: height - 2, textAnchor: "middle", children: attempt.number }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 284,
        columnNumber: 29
      }, this)
    ] }, attempt.key, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 275,
      columnNumber: 25
    }, this);
  }) }, void 0, false, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 269,
    columnNumber: 13
  }, this) }, void 0, false, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 268,
    columnNumber: 9
  }, this);
}
function Attempts({ landing, strings: s }) {
  const labels = useMemo(() => {
    const seen = [];
    landing.attempts.forEach((attempt) => attempt.cells.forEach((cell) => {
      if (!seen.includes(cell.label)) {
        seen.push(cell.label);
      }
    }));
    return seen;
  }, [landing.attempts]);
  const title = landing.attemptsTitle || s.attempts_title;
  return /* @__PURE__ */ jsxDEV("section", { className: "ntt-ql-attempts", "aria-labelledby": "ntt-ql-attempts-title", children: [
    /* @__PURE__ */ jsxDEV("h3", { id: "ntt-ql-attempts-title", className: "ntt-ql-attempts-title", children: title }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 307,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-ql-table-wrap", children: /* @__PURE__ */ jsxDEV("table", { className: "ntt-ql-table", role: "table", children: [
      /* @__PURE__ */ jsxDEV("thead", { children: /* @__PURE__ */ jsxDEV("tr", { role: "row", children: [
        /* @__PURE__ */ jsxDEV("th", { scope: "col", role: "columnheader", children: s.col_attempt }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 312,
          columnNumber: 29
        }, this),
        labels.map((label) => /* @__PURE__ */ jsxDEV("th", { scope: "col", role: "columnheader", children: label }, label, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 313,
          columnNumber: 50
        }, this)),
        /* @__PURE__ */ jsxDEV("th", { scope: "col", role: "columnheader", children: /* @__PURE__ */ jsxDEV("span", { className: "visually-hidden", children: s.col_actions }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 314,
          columnNumber: 65
        }, this) }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 314,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 311,
        columnNumber: 25
      }, this) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 310,
        columnNumber: 21
      }, this),
      /* @__PURE__ */ jsxDEV("tbody", { children: landing.attempts.map((attempt) => /* @__PURE__ */ jsxDEV("tr", { role: "row", className: `ntt-ql-row ntt-ql-row--${attempt.state ?? "none"}`, children: [
        /* @__PURE__ */ jsxDEV("th", { scope: "row", role: "rowheader", "data-label": s.col_attempt, children: attempt.name }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 320,
          columnNumber: 33
        }, this),
        labels.map((label) => {
          const index = attempt.cells.findIndex((cell) => cell.label === label);
          return /* @__PURE__ */ jsxDEV("td", { role: "cell", "data-label": label, className: index < 0 ? "ntt-ql-none-cell" : void 0, children: index >= 0 ? /* @__PURE__ */ jsxDEV(CellContent, { attempt, index }, void 0, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 325,
            columnNumber: 59
          }, this) : null }, label, false, {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 324,
            columnNumber: 41
          }, this);
        }),
        /* @__PURE__ */ jsxDEV("td", { role: "cell", className: "ntt-ql-actions", children: attempt.review ? /* @__PURE__ */ jsxDEV(
          "a",
          {
            className: "ntt-ql-review",
            href: attempt.review.href,
            title: attempt.review.title || void 0,
            children: attempt.review.text
          },
          void 0,
          false,
          {
            fileName: "src/QuizLanding.tsx",
            lineNumber: 331,
            columnNumber: 41
          },
          this
        ) : attempt.note !== "" ? /* @__PURE__ */ jsxDEV("span", { className: "ntt-ql-note", children: attempt.note }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 335,
          columnNumber: 63
        }, this) : null }, void 0, false, {
          fileName: "src/QuizLanding.tsx",
          lineNumber: 329,
          columnNumber: 33
        }, this)
      ] }, attempt.key, true, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 319,
        columnNumber: 29
      }, this)) }, void 0, false, {
        fileName: "src/QuizLanding.tsx",
        lineNumber: 317,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 309,
      columnNumber: 17
    }, this) }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 308,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 306,
    columnNumber: 9
  }, this);
}
function QuizLanding(props) {
  const strings = useMemo(() => ({ ...DEFAULT_STRINGS, ...props.strings }), [props.strings]);
  const [mounted, setMounted] = useState(null);
  useEffect(() => {
    const body = document.body;
    const main = document.querySelector('[role="main"]');
    const states = {
      inprogress: strings.state_inprogress,
      overdue: strings.state_overdue,
      finished: strings.state_finished,
      abandoned: strings.state_abandoned
    };
    const landing = body.id === "page-mod-quiz-view" && main ? readLanding(document, states) : null;
    if (!main || !landing) {
      body.classList.remove("ntt-ql-pending");
      return;
    }
    const top = document.createElement("div");
    top.className = "ntt-ql-slot";
    main.insertBefore(top, main.firstChild);
    let bottom = null;
    if (landing.attemptsList) {
      bottom = document.createElement("div");
      bottom.className = "ntt-ql-slot";
      landing.attemptsList.after(bottom);
    }
    landing.replaced.forEach((node) => node.setAttribute("data-ntt-ql-hidden", ""));
    body.classList.add("ntt-ql-on");
    setMounted({ top, bottom, landing });
    return () => {
      landing.replaced.forEach((node) => node.removeAttribute("data-ntt-ql-hidden"));
      top.remove();
      bottom?.remove();
      body.classList.remove("ntt-ql-on");
      setMounted(null);
    };
  }, [strings]);
  useEffect(() => {
    if (mounted) {
      document.body.classList.remove("ntt-ql-pending");
    }
  }, [mounted]);
  const locale = document.documentElement.lang || void 0;
  const f = useMemo(() => makeFormatters(locale, 0), [locale]);
  if (!mounted) {
    return null;
  }
  const shared = { landing: mounted.landing, strings, f };
  return /* @__PURE__ */ jsxDEV(Fragment, { children: [
    createPortal(/* @__PURE__ */ jsxDEV(Hero, { ...shared }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 409,
      columnNumber: 27
    }, this), mounted.top),
    mounted.bottom && createPortal(/* @__PURE__ */ jsxDEV(Attempts, { ...shared }, void 0, false, {
      fileName: "src/QuizLanding.tsx",
      lineNumber: 410,
      columnNumber: 45
    }, this), mounted.bottom)
  ] }, void 0, true, {
    fileName: "src/QuizLanding.tsx",
    lineNumber: 408,
    columnNumber: 9
  }, this);
}
export {
  DEFAULT_STRINGS,
  QuizLanding as default
};
/**
 * Quiz "Results > Grades" report: reads the figures Moodle has already worked out and printed on the page.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - "Attempts: N" above the form;
 *  - the "Overall average" row of the grades table (average grade, number of graded attempts, average mark per question);
 *  - the headers of that table (maximum grade, maximum mark per question), found through their sort keys;
 *  - the accessible data table behind Moodle's "Overall number of students achieving grade ranges" chart.
 * So every number shown by the dashboard is the number of the whole report, not of the table page that is on screen.
 *
 * @module theme_ntt/quizReportData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz landing page (mod/quiz/view.php): reads what Moodle has already printed.
 *
 * Nothing is recalculated and nothing is requested from the server. The sources are Moodle's own markup:
 *  - the `.quizinfo` paragraphs ("Time limit: 30 mins", "Grading method: Highest grade", ...);
 *  - the first heading of `#feedback` ("Highest grade: 1.54 / 10.00.");
 *  - the teacher's "Attempts: 44" link;
 *  - the list of attempt cards, one summary table per attempt.
 *
 * Moodle prints every label in the user's language and the set of rows depends on the quiz settings, so nothing here
 * relies on a word. Rows are identified by their position and by their content: a "Label: value" line is split at its
 * first colon; the grade is the bold figure of the last row that has one; the attempt state is recognised by comparing
 * the cell with the four state names Moodle itself printed (the theme passes them in from the quiz language pack).
 *
 * @module theme_ntt/quizLandingData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz report dashboard: turns the figures read by quizReportData into what the screen shows (summary tiles and the
 * specification of every chart, table and CSV file). No DOM and no React here, so it can be tested on its own.
 *
 * @module theme_ntt/quizReportModel
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz landing page (mod/quiz/view.php): a summary card and a compact table of attempts.
 *
 * Presentation only. Every figure comes from what Moodle has already printed on the page (quizLandingData.ts). The start /
 * continue / preview button, its confirmation dialogue and the review links are Moodle's own and stay where they are; theme
 * CSS turns the button's bar into the footer of the summary card. React owns the two elements it creates (one above the
 * button, one where Moodle's list of attempt cards was) and a data attribute on the Moodle nodes it replaces, all removed
 * again on unmount. Without this script the page is exactly Moodle's, restyled by theme CSS.
 *
 *  - summary card: the quiz rules (time limit, grading method, ...), the headline grade as a ring, a banner while an attempt
 *    is open, from two graded attempts on a small column chart of the grades, and for teachers the attempt count as a link
 *    to the results report;
 *  - attempts: one table row per attempt (state, dates, marks, grade with a small meter, review link).
 *
 * @module theme_ntt/QuizLanding
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=QuizLanding.dev.js.map
