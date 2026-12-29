// src/QuizSummary.tsx
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

// src/quizReportModel.ts
function tpl(text, values) {
  return text.replace(/\{\$a(?:->(\w+))?\}/g, (_match, key) => String(values[key ?? "a"] ?? ""));
}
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

// src/quizLandingData.ts
var clean = (text) => (text ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();

// src/quizSummaryData.ts
var KINDS = /* @__PURE__ */ new Map([
  ["notyetanswered", "todo"],
  ["invalidanswer", "incomplete"],
  ["notanswered", "skipped"],
  ["answersaved", "saved"],
  ["complete", "saved"],
  ["requiresgrading", "saved"],
  ["correct", "correct"],
  ["partiallycorrect", "partial"],
  ["incorrect", "wrong"]
]);
var SLOT_CLASS = /^quizsummary(\d+)$/;
var isOpen = (kind) => kind === "todo" || kind === "incomplete";
function readQuestion(row, slot) {
  const cells = Array.from(row.cells);
  const link = cells[0]?.querySelector("a[href]") ?? null;
  const label = clean(cells[0]?.textContent) || String(slot);
  const state = Array.from(row.classList).find((name) => KINDS.has(name));
  return {
    key: `q${slot}`,
    slot,
    label,
    href: link ? link.href : null,
    status: clean(cells[1]?.textContent),
    marks: clean(cells[2]?.textContent),
    flagged: row.querySelector("img.questionflag") !== null,
    kind: state ? KINDS.get(state) : "unknown"
  };
}
function readSummary(root) {
  const table = root.querySelector("table.quizsummaryofattempt");
  if (!table) {
    return null;
  }
  const sections = [];
  const questions = [];
  let current = null;
  table.querySelectorAll("tbody > tr").forEach((row) => {
    if (row.classList.contains("quizsummaryheading")) {
      current = { title: clean(row.textContent), questions: [] };
      sections.push(current);
      return;
    }
    const match = Array.from(row.classList).map((name) => SLOT_CLASS.exec(name)).find((found) => found !== null);
    if (!match) {
      return;
    }
    if (!current) {
      current = { title: "", questions: [] };
      sections.push(current);
    }
    const question = readQuestion(row, Number(match[1]));
    current.questions.push(question);
    questions.push(question);
  });
  if (questions.length === 0) {
    return null;
  }
  const headers = Array.from(table.querySelectorAll("thead th"));
  const unanswered = questions.filter((question) => question.kind === "todo" || question.kind === "incomplete" || question.kind === "skipped").length;
  const answered = questions.filter((question) => question.kind === "saved" || question.kind === "correct" || question.kind === "partial" || question.kind === "wrong").length;
  return {
    questions,
    sections: sections.filter((section) => section.questions.length > 0),
    counts: {
      total: questions.length,
      answered,
      unanswered,
      flagged: questions.filter((question) => question.flagged).length
    },
    canNavigate: questions.some((question) => question.href !== null),
    next: questions.find((question) => isOpen(question.kind) && question.href !== null) ?? null,
    questionHeader: clean(headers[0]?.textContent),
    marksHeader: clean(headers[2]?.textContent),
    table,
    wrap: table.closest(".table-responsive") ?? table
  };
}

// src/QuizSummary.tsx
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
var DEFAULT_STRINGS = {
  overview: "Attempt overview",
  banner_todo: "Some questions are not answered yet.",
  banner_done: "All questions are answered.",
  banner_info: "Check the status of your questions before you submit.",
  go_first: "Go to question {$a}",
  answered: "Answered",
  unanswered: "Not answered",
  flagged: "Flagged",
  questions: "Questions",
  show_details: "Show question details",
  hide_details: "Hide question details"
};
var LOOK = {
  todo: "todo",
  incomplete: "incomplete",
  skipped: "todo",
  unknown: "todo",
  saved: "saved",
  correct: "correct",
  partial: "partial",
  wrong: "wrong"
};
var LOOK_ORDER = ["saved", "todo", "incomplete", "correct", "partial", "wrong"];
function Svg({ children, size = 16, box = 16 }) {
  return /* @__PURE__ */ jsxDEV(
    "svg",
    {
      viewBox: `0 0 ${box} ${box}`,
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
      children
    },
    void 0,
    false,
    {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 72,
      columnNumber: 9
    },
    this
  );
}
function Mark({ look }) {
  switch (look) {
    case "saved":
    case "correct":
      return /* @__PURE__ */ jsxDEV(Svg, { children: /* @__PURE__ */ jsxDEV("path", { d: "M3.5 8.5l3 3 6-6.5" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 84,
        columnNumber: 25
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 84,
        columnNumber: 20
      }, this);
    case "wrong":
      return /* @__PURE__ */ jsxDEV(Svg, { children: /* @__PURE__ */ jsxDEV("path", { d: "M4.5 4.5l7 7M11.5 4.5l-7 7" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 86,
        columnNumber: 25
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 86,
        columnNumber: 20
      }, this);
    case "incomplete":
      return /* @__PURE__ */ jsxDEV(Svg, { children: /* @__PURE__ */ jsxDEV("path", { d: "M8 3.5v5.5M8 12.2v.1", strokeWidth: "2.2" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 88,
        columnNumber: 25
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 88,
        columnNumber: 20
      }, this);
    case "partial":
      return /* @__PURE__ */ jsxDEV(Svg, { children: [
        /* @__PURE__ */ jsxDEV("circle", { cx: "8", cy: "8", r: "5.2" }, void 0, false, {
          fileName: "src/QuizSummary.tsx",
          lineNumber: 92,
          columnNumber: 21
        }, this),
        /* @__PURE__ */ jsxDEV("path", { d: "M8 2.8a5.2 5.2 0 0 1 0 10.4z", fill: "currentColor", stroke: "none" }, void 0, false, {
          fileName: "src/QuizSummary.tsx",
          lineNumber: 93,
          columnNumber: 21
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 91,
        columnNumber: 17
      }, this);
    default:
      return null;
  }
}
function Flag() {
  return /* @__PURE__ */ jsxDEV(Svg, { children: [
    /* @__PURE__ */ jsxDEV("path", { d: "M3.6 14.5v-13" }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 104,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("path", { d: "M4.4 2h8.2l-2.2 3.4 2.2 3.4H4.4z", fill: "currentColor", stroke: "none" }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 105,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 103,
    columnNumber: 9
  }, this);
}
function Chevron() {
  return /* @__PURE__ */ jsxDEV(Svg, { size: 14, children: /* @__PURE__ */ jsxDEV("path", { d: "M6 3l5 5-5 5" }, void 0, false, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 111,
    columnNumber: 27
  }, this) }, void 0, false, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 111,
    columnNumber: 12
  }, this);
}
function BannerIcon({ tone }) {
  return /* @__PURE__ */ jsxDEV(Svg, { size: 22, box: 20, children: [
    tone === "todo" && /* @__PURE__ */ jsxDEV(Fragment, { children: [
      /* @__PURE__ */ jsxDEV("path", { d: "M10 3.2l7.6 13.2H2.4z" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 117,
        columnNumber: 35
      }, this),
      /* @__PURE__ */ jsxDEV("path", { d: "M10 8.2v3.9M10 14.4v.1" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 117,
        columnNumber: 69
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 117,
      columnNumber: 33
    }, this),
    tone === "done" && /* @__PURE__ */ jsxDEV(Fragment, { children: [
      /* @__PURE__ */ jsxDEV("circle", { cx: "10", cy: "10", r: "7.6" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 118,
        columnNumber: 35
      }, this),
      /* @__PURE__ */ jsxDEV("path", { d: "M6.4 10.2l2.7 2.7 4.6-5.1" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 118,
        columnNumber: 69
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 118,
      columnNumber: 33
    }, this),
    tone === "info" && /* @__PURE__ */ jsxDEV(Fragment, { children: [
      /* @__PURE__ */ jsxDEV("circle", { cx: "10", cy: "10", r: "7.6" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 119,
        columnNumber: 35
      }, this),
      /* @__PURE__ */ jsxDEV("path", { d: "M10 9.2v4.3M10 6.5v.1" }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 119,
        columnNumber: 69
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 119,
      columnNumber: 33
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 116,
    columnNumber: 9
  }, this);
}
function toneOf(summary) {
  const { answered, unanswered, total } = summary.counts;
  if (unanswered === 0 && answered === total) {
    return "done";
  }
  return unanswered > 0 && summary.canNavigate ? "todo" : "info";
}
function Banner({ summary, strings: s }) {
  const tone = toneOf(summary);
  const text = tone === "todo" ? s.banner_todo : tone === "done" ? s.banner_done : s.banner_info;
  const next = tone === "todo" ? summary.next : null;
  return /* @__PURE__ */ jsxDEV("div", { className: `ntt-qs-banner ntt-qs-banner--${tone}`, children: [
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-banner-icon", children: /* @__PURE__ */ jsxDEV(BannerIcon, { tone }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 152,
      columnNumber: 50
    }, this) }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 152,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("p", { className: "ntt-qs-banner-text", children: text }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 153,
      columnNumber: 13
    }, this),
    next && next.href && /* @__PURE__ */ jsxDEV("a", { className: "ntt-qs-go", href: next.href, children: [
      tpl(s.go_first, { a: next.label }),
      /* @__PURE__ */ jsxDEV(Chevron, {}, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 157,
        columnNumber: 21
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 155,
      columnNumber: 17
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 151,
    columnNumber: 9
  }, this);
}
function Stats({ summary, strings: s, f }) {
  const { answered, unanswered, flagged, total } = summary.counts;
  const share = total > 0 ? Math.round(answered / total * 100) : 0;
  const stats = [
    ["answered", answered, s.answered],
    ["unanswered", unanswered, s.unanswered],
    ["flagged", flagged, s.flagged]
  ];
  return /* @__PURE__ */ jsxDEV("div", { className: "ntt-qs-figures", children: [
    /* @__PURE__ */ jsxDEV("ul", { className: "ntt-qs-stats", role: "list", children: stats.map(([name, value, label]) => /* @__PURE__ */ jsxDEV("li", { className: `ntt-qs-stat ntt-qs-stat--${name}${value === 0 ? " ntt-qs-stat--zero" : ""}`, children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-stat-value", children: f.int(value) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 177,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-stat-label", children: label }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 178,
        columnNumber: 25
      }, this)
    ] }, name, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 176,
      columnNumber: 21
    }, this)) }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 174,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-qs-progress", "aria-hidden": "true", children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-progress-track", children: /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-progress-fill", style: { width: `${share}%` } }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 184,
        columnNumber: 21
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 183,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-progress-text", children: [
        f.int(answered),
        " / ",
        f.int(total)
      ] }, void 0, true, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 186,
        columnNumber: 17
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 182,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 173,
    columnNumber: 9
  }, this);
}
function describe(question, summary, s) {
  const parts = [question.status];
  if (question.marks !== "") {
    parts.push(summary.marksHeader !== "" ? `${summary.marksHeader} ${question.marks}` : question.marks);
  }
  if (question.flagged) {
    parts.push(s.flagged);
  }
  return parts.filter(Boolean).join(", ");
}
function Chip({ question, summary, strings: s }) {
  const look = LOOK[question.kind];
  const className = `ntt-qs-chip ntt-qs-look--${look}${question.flagged ? " ntt-qs-chip--flagged" : ""}`;
  const inner = /* @__PURE__ */ jsxDEV(Fragment, { children: [
    summary.questionHeader !== "" && /* @__PURE__ */ jsxDEV("span", { className: "visually-hidden", children: [
      summary.questionHeader,
      " "
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 209,
      columnNumber: 47
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-chip-number", children: question.label }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 210,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "visually-hidden", children: `, ${describe(question, summary, s)}` }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 211,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-chip-mark", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV(Mark, { look }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 212,
      columnNumber: 67
    }, this) }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 212,
      columnNumber: 13
    }, this),
    question.flagged && /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-chip-flag", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV(Flag, {}, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 213,
      columnNumber: 88
    }, this) }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 213,
      columnNumber: 34
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 208,
    columnNumber: 9
  }, this);
  return question.href ? /* @__PURE__ */ jsxDEV("a", { className, href: question.href, children: inner }, void 0, false, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 217,
    columnNumber: 11
  }, this) : /* @__PURE__ */ jsxDEV("span", { className: `${className} ntt-qs-chip--static`, children: inner }, void 0, false, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 218,
    columnNumber: 11
  }, this);
}
function Key({ summary, strings: s }) {
  const items = useMemo(() => {
    const found = /* @__PURE__ */ new Map();
    summary.questions.forEach((question) => {
      const look = LOOK[question.kind];
      if (!found.has(look)) {
        found.set(look, look === "saved" ? s.answered : look === "todo" ? s.unanswered : question.status);
      }
    });
    return LOOK_ORDER.filter((look) => found.has(look)).map((look) => ({ look, text: found.get(look) }));
  }, [summary, s]);
  return /* @__PURE__ */ jsxDEV("ul", { className: "ntt-qs-key", role: "list", children: [
    items.map(({ look, text }) => /* @__PURE__ */ jsxDEV("li", { children: [
      /* @__PURE__ */ jsxDEV("span", { className: `ntt-qs-key-mark ntt-qs-look--${look}`, "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV(Mark, { look }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 238,
        columnNumber: 97
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 238,
        columnNumber: 21
      }, this),
      text
    ] }, look, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 237,
      columnNumber: 17
    }, this)),
    summary.counts.flagged > 0 && /* @__PURE__ */ jsxDEV("li", { children: [
      /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-key-mark ntt-qs-key-mark--flag", "aria-hidden": "true", children: /* @__PURE__ */ jsxDEV(Flag, {}, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 244,
        columnNumber: 96
      }, this) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 244,
        columnNumber: 21
      }, this),
      s.flagged
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 243,
      columnNumber: 17
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 235,
    columnNumber: 9
  }, this);
}
function Questions({ summary, strings: s, open, onToggle }) {
  const titled = summary.sections.length > 1 || summary.sections.some((section) => section.title !== "");
  return /* @__PURE__ */ jsxDEV("div", { className: "ntt-qs-questions", children: [
    /* @__PURE__ */ jsxDEV("div", { className: "ntt-qs-qhead", children: [
      /* @__PURE__ */ jsxDEV("h4", { className: "ntt-qs-qtitle", children: s.questions }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 258,
        columnNumber: 17
      }, this),
      /* @__PURE__ */ jsxDEV(
        "button",
        {
          type: "button",
          className: "ntt-qs-toggle",
          "aria-expanded": open,
          "aria-controls": summary.wrap.id,
          onClick: onToggle,
          children: [
            open ? s.hide_details : s.show_details,
            /* @__PURE__ */ jsxDEV("span", { className: "ntt-qs-toggle-icon", children: /* @__PURE__ */ jsxDEV(Chevron, {}, void 0, false, {
              fileName: "src/QuizSummary.tsx",
              lineNumber: 262,
              columnNumber: 58
            }, this) }, void 0, false, {
              fileName: "src/QuizSummary.tsx",
              lineNumber: 262,
              columnNumber: 21
            }, this)
          ]
        },
        void 0,
        true,
        {
          fileName: "src/QuizSummary.tsx",
          lineNumber: 259,
          columnNumber: 17
        },
        this
      )
    ] }, void 0, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 257,
      columnNumber: 13
    }, this),
    summary.sections.map((section, at) => /* @__PURE__ */ jsxDEV("div", { className: "ntt-qs-section", children: [
      titled && section.title !== "" && /* @__PURE__ */ jsxDEV("h5", { className: "ntt-qs-section-title", children: section.title }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 267,
        columnNumber: 56
      }, this),
      /* @__PURE__ */ jsxDEV("ul", { className: "ntt-qs-chips", role: "list", children: section.questions.map((question) => /* @__PURE__ */ jsxDEV("li", { children: /* @__PURE__ */ jsxDEV(Chip, { question, summary, strings: s }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 270,
        columnNumber: 52
      }, this) }, question.key, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 270,
        columnNumber: 29
      }, this)) }, void 0, false, {
        fileName: "src/QuizSummary.tsx",
        lineNumber: 268,
        columnNumber: 21
      }, this)
    ] }, at, true, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 266,
      columnNumber: 17
    }, this)),
    /* @__PURE__ */ jsxDEV(Key, { summary, strings: s }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 275,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 256,
    columnNumber: 9
  }, this);
}
function Card(props) {
  return /* @__PURE__ */ jsxDEV("section", { className: "ntt-qs-card", "aria-label": props.strings.overview, children: [
    /* @__PURE__ */ jsxDEV(Banner, { summary: props.summary, strings: props.strings }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 283,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(Stats, { summary: props.summary, strings: props.strings, f: props.f }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 284,
      columnNumber: 13
    }, this),
    /* @__PURE__ */ jsxDEV(Questions, { summary: props.summary, strings: props.strings, open: props.open, onToggle: props.onToggle }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 285,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizSummary.tsx",
    lineNumber: 282,
    columnNumber: 9
  }, this);
}
function QuizSummary(props) {
  const strings = useMemo(() => ({ ...DEFAULT_STRINGS, ...props.strings }), [props.strings]);
  const [mounted, setMounted] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const body = document.body;
    const main = document.querySelector('[role="main"]');
    const summary = body.id === "page-mod-quiz-summary" && main ? readSummary(document) : null;
    if (!main || !summary) {
      body.classList.remove("ntt-qs-pending");
      return;
    }
    const slot = document.createElement("div");
    slot.className = "ntt-qs-slot";
    summary.wrap.before(slot);
    const ownId = summary.wrap.id === "";
    if (ownId) {
      summary.wrap.id = "ntt-qs-details";
    }
    summary.wrap.setAttribute("data-ntt-qs-hidden", "");
    body.classList.add("ntt-qs-on");
    setMounted({ slot, summary });
    return () => {
      slot.remove();
      summary.wrap.removeAttribute("data-ntt-qs-hidden");
      if (ownId) {
        summary.wrap.removeAttribute("id");
      }
      body.classList.remove("ntt-qs-on");
      setMounted(null);
    };
  }, []);
  useEffect(() => {
    if (mounted) {
      document.body.classList.remove("ntt-qs-pending");
    }
  }, [mounted]);
  useEffect(() => {
    if (mounted) {
      if (open) {
        mounted.summary.wrap.removeAttribute("data-ntt-qs-hidden");
      } else {
        mounted.summary.wrap.setAttribute("data-ntt-qs-hidden", "");
      }
    }
  }, [mounted, open]);
  const locale = document.documentElement.lang || void 0;
  const f = useMemo(() => makeFormatters(locale, 0), [locale]);
  if (!mounted) {
    return null;
  }
  return createPortal(
    /* @__PURE__ */ jsxDEV(Card, { summary: mounted.summary, strings, f, open, onToggle: () => setOpen((value) => !value) }, void 0, false, {
      fileName: "src/QuizSummary.tsx",
      lineNumber: 356,
      columnNumber: 9
    }, this),
    mounted.slot
  );
}
export {
  DEFAULT_STRINGS,
  QuizSummary as default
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
 * Quiz report dashboard: turns the figures read by quizReportData into what the screen shows (summary tiles and the
 * specification of every chart, table and CSV file). No DOM and no React here, so it can be tested on its own.
 *
 * @module theme_ntt/quizReportModel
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
 * Summary of attempt (mod/quiz/summary.php): reads what Moodle has already printed.
 *
 * The only source is Moodle's own table `table.quizsummaryofattempt`. Nothing is recalculated and nothing is requested from
 * the server. Each question is one row whose CSS classes are Moodle's own (`quizsummary7 answersaved`: the slot and the
 * question state, from question_state::get_state_class), so the state is read from the class and never from a word, which
 * keeps it right in every language:
 *  - first cell: the question number, a link to the question when the quiz allows navigation (a sequential quiz and an
 *    overdue attempt print the number without a link), with Moodle's flag icon (`img.questionflag`) when it is flagged;
 *  - second cell: the status text; third cell (only when the quiz shows marks): the marks;
 *  - a `quizsummaryheading` row starts each section (empty when the quiz has a single unnamed section).
 *
 * @module theme_ntt/quizSummaryData
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Summary of attempt (mod/quiz/summary.php): the page a student sees just before submitting.
 *
 * Presentation only. Every figure comes from Moodle's own table of questions (quizSummaryData.ts); the "Return to attempt"
 * and "Submit all and finish" forms, the confirmation dialogue Moodle shows before submitting and the countdown are
 * Moodle's own and stay where they are. React owns the one element it creates (above the table) and one attribute on
 * Moodle's table wrapper, both removed again on unmount. Without this script the page is Moodle's, restyled by theme CSS.
 *
 * One card above the table:
 *  - a banner that says whether anything is still unanswered, with a link to the first such question;
 *  - how many questions are answered, not answered and flagged, with a progress bar;
 *  - every question as a numbered chip that links where Moodle's table links (state by colour, icon and wording, never by
 *    colour alone), grouped by section when the quiz has named sections, with a key to the symbols;
 *  - a button that shows or hides Moodle's table (hidden at first: the chips carry the same information, and a long quiz
 *    would otherwise push the submit button far down the page).
 *
 * @module theme_ntt/QuizSummary
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=QuizSummary.dev.js.map
