// src/QuizReportDashboard.tsx
import { useEffect, useMemo, useState as useState2 } from "react";
import { createPortal } from "react-dom";

// src/quizReportData.ts
var TIER_MIN = [0.8, 0.65, 0.5, 0];
var LEVEL_MIN = [0.8, 0.4, 0];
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
function decimalsOf(text) {
  const match = (text ?? "").match(/\d[.,](\d+)\s*$/) ?? (text ?? "").match(/\d[.,](\d+)/);
  return match ? Math.min(match[1].length, 5) : 0;
}
function integerOf(text) {
  const digits = (text ?? "").replace(/[^\d]/g, "");
  return digits ? Number.parseInt(digits, 10) : null;
}
function parseRange(label) {
  const match = label.match(/(-?\d[\d.,]*)\s*[-\u2013\u2014]\s*(-?\d[\d.,]*)/);
  if (!match) {
    return null;
  }
  const lo = parseNumber(match[1]);
  const hi = parseNumber(match[2]);
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? { lo, hi } : null;
}
function sortKey(cell) {
  return cell.querySelector("[data-sortby]")?.dataset.sortby ?? "";
}
function afterSlash(cell) {
  const text = (cell.textContent ?? "").replace(/\s+/g, " ").trim();
  const cut = text.lastIndexOf("/");
  return cut < 0 ? { before: text, max: NaN } : { before: text.slice(0, cut).trim(), max: parseNumber(text.slice(cut + 1)) };
}
function readBands(root) {
  const bands = [];
  const table = root.querySelector("table.chart-output-htmltable");
  if (!table) {
    return bands;
  }
  for (const row of Array.from(table.querySelectorAll("tr"))) {
    const head = row.querySelector('th[scope="row"]');
    const value = row.querySelector("td");
    if (!head || !value) {
      continue;
    }
    const label = (head.textContent ?? "").trim();
    const range = parseRange(label);
    const count = parseNumber(value.textContent);
    if (!range || !Number.isFinite(count)) {
      return [];
    }
    bands.push({ ...range, label, count });
  }
  return bands.sort((a, b) => a.lo - b.lo);
}
function readReport(root = document) {
  const table = root.querySelector("table#attempts");
  if (!table) {
    return null;
  }
  const counter = Array.from(root.querySelectorAll(".quizattemptcounts")).find((el) => !el.querySelector("p"));
  const attempts = integerOf(counter?.textContent);
  const headers = Array.from(table.querySelectorAll("thead tr:first-child > th"));
  const rows = Array.from(table.querySelectorAll("tbody > tr"));
  const averageRows = rows.filter((row) => row.querySelector(".avgcell"));
  const overall = averageRows[averageRows.length - 1] ?? null;
  let gradeColumn = headers.findIndex((th) => sortKey(th) === "sumgrades");
  const questionColumns = headers.map((th, index) => ({ th, index })).filter(({ th }) => /^qsgrade\d+$/.test(sortKey(th)));
  if (gradeColumn < 0 && overall) {
    gradeColumn = Array.from(overall.cells).findIndex((cell) => cell.querySelector(".avgcell"));
  }
  let avgGrade = null;
  let graded = null;
  let maxGrade = null;
  let avgDecimals = 2;
  if (gradeColumn >= 0) {
    const { max } = afterSlash(headers[gradeColumn]);
    maxGrade = Number.isFinite(max) && max > 0 ? max : null;
    const cell = overall?.cells[gradeColumn];
    const average = cell?.querySelector(".average")?.textContent ?? "";
    const value = parseNumber(average);
    avgGrade = Number.isFinite(value) ? value : null;
    avgDecimals = decimalsOf(average) || 2;
    graded = integerOf(cell?.querySelector(".count")?.textContent);
  }
  const questions = [];
  questionColumns.forEach(({ th, index }, position) => {
    const { before, max } = afterSlash(th);
    const cell = overall?.cells[index];
    const avg = parseNumber(cell?.querySelector(".average")?.textContent);
    if (!(max > 0) || !Number.isFinite(avg)) {
      return;
    }
    questions.push({
      n: position + 1,
      label: before || `Q. ${position + 1}`,
      avg,
      max,
      pct: Math.max(0, Math.min(1, avg / max)),
      count: integerOf(cell?.querySelector(".count")?.textContent) ?? 0
    });
  });
  const bands = readBands(root);
  const students = bands.reduce((sum, band) => sum + band.count, 0);
  if (maxGrade === null && bands.length) {
    maxGrade = bands[bands.length - 1].hi;
  }
  const heading = root.querySelector(".page-header-headings h1, #page-header h1");
  return {
    attempts,
    graded,
    avgGrade,
    avgDecimals,
    maxGrade,
    bands,
    students,
    questions,
    gradingMethod: (root.querySelector(".quizattemptcounts .gradedattempt")?.textContent ?? "").trim(),
    title: ((heading?.textContent ?? "") || document.title.split("|")[0]).trim()
  };
}
function bandGroupSize(bandCount, students) {
  const wanted = students < 20 ? 4 : students < 100 ? 2 : 1;
  return [4, 2, 1].find((size) => size <= wanted && bandCount % size === 0) ?? 1;
}
function mergeBands(bands, size) {
  if (size <= 1) {
    return bands;
  }
  const merged = [];
  for (let start = 0; start < bands.length; start += size) {
    const part = bands.slice(start, start + size);
    const lo = part[0].lo;
    const hi = part[part.length - 1].hi;
    merged.push({ lo, hi, label: `${lo} - ${hi}`, count: part.reduce((sum, band) => sum + band.count, 0) });
  }
  return merged;
}
function classOf(share, thresholds) {
  const index = thresholds.findIndex((min) => share >= min - 1e-9);
  return index < 0 ? thresholds.length - 1 : index;
}
function tiersFromBands(bands, maxGrade) {
  const counts = TIER_MIN.map(() => 0);
  let approximate = false;
  for (const band of bands) {
    counts[classOf((band.lo + band.hi) / 2 / maxGrade, TIER_MIN)] += band.count;
    for (const limit of TIER_MIN.slice(0, -1)) {
      if (band.count > 0 && band.lo / maxGrade < limit - 1e-6 && band.hi / maxGrade > limit + 1e-6) {
        approximate = true;
      }
    }
  }
  return { counts, approximate };
}
function extremes(questions) {
  let hardest = 0;
  let easiest = 0;
  questions.forEach((question, index) => {
    if (question.pct < questions[hardest].pct) {
      hardest = index;
    }
    if (question.pct > questions[easiest].pct) {
      easiest = index;
    }
  });
  return { hardest, easiest };
}
function levelsFromQuestions(questions) {
  const counts = LEVEL_MIN.map(() => 0);
  for (const question of questions) {
    counts[classOf(question.pct, LEVEL_MIN)] += 1;
  }
  return counts;
}
function shares(values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) {
    return values.map(() => 0);
  }
  const exact = values.map((value) => value / total * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest).forEach(({ index }) => {
    if (left > 0) {
      floors[index] += 1;
      left -= 1;
    }
  });
  return floors;
}
function countTicks(max, limit = 5) {
  const peak = Math.max(1, Math.ceil(max));
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3, 2e3, 2500, 5e3, 1e4];
  const step = steps.find((candidate) => Math.ceil(peak / candidate) <= limit) ?? peak;
  const count = Math.ceil(peak / step);
  const ticks = Array.from({ length: count + 1 }, (_, index) => index * step);
  return { ticks, top: ticks[ticks.length - 1] };
}
function toCsv(rows) {
  const cell = (value) => {
    const text = String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

// src/quizReportModel.ts
var DEFAULT_STRINGS = {
  title: "Results overview",
  options: "Report options",
  kpi_attempts: "Attempts",
  kpi_attempts_hint: "{$a} graded",
  kpi_students: "Students with a grade",
  kpi_students_hint: "Grading method: {$a}",
  kpi_average: "Average grade",
  kpi_average_hint: "{$a} of the maximum",
  kpi_pass: "Scored 50% or more",
  kpi_pass_hint: "{$a->count} of {$a->total} students",
  kpi_hardest: "Hardest question",
  kpi_hardest_hint: "{$a->pct} on average. Easiest: {$a->easy}",
  ds_distribution: "Grade distribution",
  ds_questions: "Average per question",
  type_bar: "Columns",
  type_line: "Line",
  type_pie: "Pie",
  chart_type: "Chart type",
  data_shown: "Data shown",
  export_png: "Save image (PNG)",
  export_csv: "Download data (CSV)",
  show_table: "Show data table",
  students: "Students",
  average: "Average",
  questions: "Questions",
  x_grade: "Grade (out of {$a})",
  x_question: "Question",
  tier_high: "Excellent",
  tier_good: "Good",
  tier_fair: "Average",
  tier_low: "Weak",
  level_easy: "Easy",
  level_medium: "Medium",
  level_hard: "Hard",
  fig_distribution: "Grade distribution",
  fig_distribution_sub: "Number of students in each grade range, by final grade. The dashed line is the average grade.",
  fig_tiers: "Students by tier",
  fig_tiers_sub: "Share of students by tier of the maximum grade.",
  fig_questions: "Average mark per question",
  fig_questions_sub: "Average mark as a percentage of each question's maximum. The dashed line is the overall average.",
  fig_levels: "Questions by difficulty",
  fig_levels_sub: "Share of questions by average success rate.",
  col_range: "Grade range",
  col_students: "Students",
  col_share: "Share",
  col_question: "Question",
  col_average: "Average mark",
  col_max: "Maximum mark",
  col_percent: "Average, % of maximum",
  col_tier: "Tier",
  col_class: "Class",
  col_questions: "Questions",
  note_bin: "Each bar (or point) covers grades in a range of width {$a}.",
  approximate: "Tiers are approximate: a grade range that straddles a limit is placed by its midpoint.",
  empty: "There is no grade to chart yet."
};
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
function sharesOf(counts) {
  return shares(counts);
}
function buildDistribution(data, s, f) {
  const { maxGrade, students } = data;
  if (!data.bands.length || !maxGrade || students <= 0) {
    return null;
  }
  const bands = mergeBands(data.bands, bandGroupSize(data.bands.length, students));
  const total = bands.length;
  const first = bands[0].lo;
  const last = bands[total - 1].hi;
  const span = last - first;
  const peak = Math.max(...bands.map((band) => band.count));
  const { ticks: yTicks } = countTicks(peak);
  const share = (count) => students > 0 ? count / students : 0;
  const points = bands.map((band) => ({
    title: `${f.grade(band.lo)} \u2013 ${f.grade(band.hi)}`,
    value: band.count,
    lines: [`${s.students}: ${f.int(band.count)} (${f.percent(share(band.count))})`]
  }));
  const edges = [...bands.map((band) => band.lo), last];
  const ticks = edges.map((value, index) => ({ pos: (value - first) / span * total, label: f.grade(value), index }));
  const average = data.avgGrade;
  const ref = average !== null && average >= first && average <= last ? { axis: "x", pos: (average - first) / span * total, label: `${s.average}: ${f.average(average)}` } : void 0;
  const top = peak > 0 ? bands.findIndex((band) => band.count === peak) : -1;
  const spec = (kind) => ({
    kind,
    points,
    ticks,
    xTitle: tpl(s.x_grade, { a: f.grade(maxGrade) }),
    yTicks,
    yFormat: f.int,
    ref,
    marks: top >= 0 ? [{ index: top, label: f.int(peak) }] : [],
    ariaLabel: `${s.fig_distribution}. ${s.students}: ${f.int(students)}`
  });
  const rangeText = (band) => `${f.grade(band.lo)} \u2013 ${f.grade(band.hi)}`;
  const xyTable = {
    head: [s.col_range, s.col_students, s.col_share],
    rows: bands.map((band) => [rangeText(band), f.int(band.count), f.percent(share(band.count))])
  };
  const xyCsv = [
    [s.col_range, "from", "to", s.col_students, `${s.col_share} (%)`],
    ...bands.map((band) => [
      rangeText(band),
      band.lo,
      band.hi,
      band.count,
      Math.round(share(band.count) * 1e3) / 10
    ])
  ];
  const xyView = (kind) => ({
    title: s.fig_distribution,
    subtitle: s.fig_distribution_sub,
    xy: spec(kind),
    table: xyTable,
    csv: xyCsv,
    file: "grade-distribution",
    note: tpl(s.note_bin, { a: f.grade(bands[0].hi - bands[0].lo) })
  });
  const { counts, approximate } = tiersFromBands(data.bands, maxGrade);
  const percents = sharesOf(counts);
  const names = [s.tier_high, s.tier_good, s.tier_fair, s.tier_low];
  const slices = TIER_MIN.map((min, index) => {
    const upper = index === 0 ? 1 : TIER_MIN[index - 1];
    return {
      id: `tier${index}`,
      name: names[index],
      range: `${f.grade(min * maxGrade)} \u2013 ${f.grade(upper * maxGrade)}`,
      value: counts[index],
      percent: percents[index],
      detail: `${s.students}: ${f.int(counts[index])} (${percents[index]}%)`
    };
  });
  const pieView = {
    title: s.fig_tiers,
    subtitle: s.fig_tiers_sub,
    pie: { slices, colors: [], ariaLabel: `${s.fig_tiers}. ${s.students}: ${f.int(students)}` },
    table: {
      head: [s.col_tier, s.col_range, s.col_students, s.col_share],
      rows: slices.map((slice) => [slice.name, slice.range, f.int(slice.value), `${slice.percent}%`])
    },
    csv: [
      [s.col_tier, s.col_range, s.col_students, `${s.col_share} (%)`],
      ...slices.map((slice) => [slice.name, slice.range, slice.value, slice.percent])
    ],
    file: "grade-tiers",
    note: approximate ? s.approximate : void 0
  };
  return { id: "distribution", tab: s.ds_distribution, views: { bar: xyView("bar"), line: xyView("line"), pie: pieView } };
}
function buildQuestions(data, s, f) {
  const { questions } = data;
  if (!questions.length) {
    return null;
  }
  const points = questions.map((question) => ({
    title: question.label,
    value: question.pct * 100,
    lines: [`${s.average}: ${f.mark(question.avg)} / ${f.mark(question.max)} (${f.percent(question.pct)})`]
  }));
  const ticks = questions.map((question, index) => ({ pos: index + 0.5, label: String(question.n), index }));
  const sumAverage = questions.reduce((sum, question) => sum + question.avg, 0);
  const sumMax = questions.reduce((sum, question) => sum + question.max, 0);
  const overall = sumMax > 0 ? sumAverage / sumMax : 0;
  const edge = extremes(questions);
  const marks = questions.length > 1 && questions[edge.hardest].pct !== questions[edge.easiest].pct ? [edge.hardest, edge.easiest].map((index) => {
    const question = questions[index];
    return { index, label: `${question.label}: ${f.percent(question.pct)}` };
  }) : [];
  const spec = (kind) => ({
    kind,
    points,
    ticks,
    xTitle: s.x_question,
    yTicks: [0, 25, 50, 75, 100],
    yFormat: (value) => `${value}%`,
    ref: { axis: "y", pos: overall * 100, label: `${s.average}: ${f.percent(overall)}` },
    marks,
    ariaLabel: `${s.fig_questions}. ${s.questions}: ${f.int(questions.length)}`
  });
  const table = {
    head: [s.col_question, s.col_average, s.col_max, s.col_percent],
    rows: questions.map((question) => [
      question.label,
      f.mark(question.avg),
      f.mark(question.max),
      f.percent(question.pct)
    ])
  };
  const csv = [
    [s.col_question, s.col_average, s.col_max, `${s.col_percent} (%)`],
    ...questions.map((question) => [
      question.label,
      question.avg,
      question.max,
      Math.round(question.pct * 1e3) / 10
    ])
  ];
  const xyView = (kind) => ({
    title: s.fig_questions,
    subtitle: s.fig_questions_sub,
    xy: spec(kind),
    table,
    csv,
    file: "question-averages"
  });
  const counts = levelsFromQuestions(questions);
  const percents = sharesOf(counts);
  const names = [s.level_easy, s.level_medium, s.level_hard];
  const ranges = [
    `\u2265 ${Math.round(LEVEL_MIN[0] * 100)}%`,
    `${Math.round(LEVEL_MIN[1] * 100)}\u2013${Math.round(LEVEL_MIN[0] * 100)}%`,
    `< ${Math.round(LEVEL_MIN[1] * 100)}%`
  ];
  const slices = LEVEL_MIN.map((_min, index) => ({
    id: `level${index}`,
    name: names[index],
    range: ranges[index],
    value: counts[index],
    percent: percents[index],
    detail: `${s.questions}: ${f.int(counts[index])} (${percents[index]}%)`
  }));
  const pieView = {
    title: s.fig_levels,
    subtitle: s.fig_levels_sub,
    pie: { slices, colors: [], ariaLabel: `${s.fig_levels}. ${s.questions}: ${f.int(questions.length)}` },
    table: {
      head: [s.col_class, s.col_average, s.col_questions, s.col_share],
      rows: slices.map((slice) => [slice.name, slice.range, f.int(slice.value), `${slice.percent}%`])
    },
    csv: [
      [s.col_class, s.col_average, s.col_questions, `${s.col_share} (%)`],
      ...slices.map((slice) => [slice.name, slice.range, slice.value, slice.percent])
    ],
    file: "question-difficulty"
  };
  return { id: "questions", tab: s.ds_questions, views: { bar: xyView("bar"), line: xyView("line"), pie: pieView } };
}
function buildKpis(data, s, f) {
  const kpis = [];
  const attempts = data.attempts ?? data.graded;
  if (attempts !== null) {
    kpis.push({
      id: "attempts",
      label: s.kpi_attempts,
      value: f.int(attempts),
      hint: data.graded !== null && data.attempts !== null ? tpl(s.kpi_attempts_hint, { a: f.int(data.graded) }) : void 0
    });
  }
  if (data.students > 0) {
    kpis.push({
      id: "students",
      label: s.kpi_students,
      value: f.int(data.students),
      hint: data.gradingMethod ? tpl(s.kpi_students_hint, { a: data.gradingMethod }) : void 0
    });
  }
  if (data.avgGrade !== null) {
    kpis.push({
      id: "average",
      label: s.kpi_average,
      value: f.average(data.avgGrade),
      unit: data.maxGrade ? `/ ${f.grade(data.maxGrade)}` : void 0,
      hint: data.maxGrade ? tpl(s.kpi_average_hint, { a: f.percent(data.avgGrade / data.maxGrade) }) : void 0
    });
  }
  if (data.bands.length && data.maxGrade && data.students > 0) {
    const { counts } = tiersFromBands(data.bands, data.maxGrade);
    const passed = counts[0] + counts[1] + counts[2];
    kpis.push({
      id: "pass",
      label: s.kpi_pass,
      value: f.percent(passed / data.students),
      hint: tpl(s.kpi_pass_hint, { count: f.int(passed), total: f.int(data.students) })
    });
  }
  if (data.questions.length > 1) {
    const edge = extremes(data.questions);
    const hardest = data.questions[edge.hardest];
    const easiest = data.questions[edge.easiest];
    kpis.push({
      id: "hardest",
      label: s.kpi_hardest,
      value: hardest.label,
      hint: tpl(s.kpi_hardest_hint, {
        pct: f.percent(hardest.pct),
        easy: `${easiest.label} (${f.percent(easiest.pct)})`
      })
    });
  }
  return kpis;
}

// src/quizReportCharts.tsx
import {
  useId,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
var LIGHT = {
  series: "#004b87",
  ramp4: ["#004b87", "#3d7fb9", "#6fa4d3", "#8fb8de"],
  ramp3: ["#004b87", "#3d7fb9", "#8fb8de"],
  ink: "#1b2a41",
  muted: "#5b6b82",
  grid: "#e3ebf5",
  axis: "#aab6c6",
  surface: "#ffffff",
  hover: "#eef3f9"
};
var DARK = {
  series: "#6fa4d3",
  ramp4: ["#cfe2f4", "#a0c4e6", "#6fa4d3", "#3d7fb9"],
  ramp3: ["#cfe2f4", "#7ab0dc", "#3d7fb9"],
  ink: "#d8d8d8",
  muted: "#a3abb5",
  grid: "#343a40",
  axis: "#555d66",
  surface: "#212529",
  hover: "#2b3036"
};
var STRIDES = [1, 2, 4, 5, 10, 20, 25, 50];
function luminance(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [value >> 16, value >> 8 & 255, value & 255].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function readableOn(background) {
  const bg = luminance(background);
  const contrast = (other) => (Math.max(bg, other) + 0.05) / (Math.min(bg, other) + 0.05);
  return contrast(luminance("#ffffff")) >= contrast(luminance("#0b1626")) ? "#ffffff" : "#0b1626";
}
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const update = () => setWidth(Math.round(element.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
function Tip(props) {
  const half = 96;
  const left = Math.max(half, Math.min(props.width - half, props.x));
  return /* @__PURE__ */ jsxDEV("div", { className: `ntt-qr-tip${props.below ? " is-below" : ""}`, style: { left, top: props.y }, "aria-hidden": "true", children: [
    /* @__PURE__ */ jsxDEV("strong", { children: props.title }, void 0, false, {
      fileName: "src/quizReportCharts.tsx",
      lineNumber: 150,
      columnNumber: 13
    }, this),
    props.lines.map((line, index) => /* @__PURE__ */ jsxDEV("span", { children: line }, index, false, {
      fileName: "src/quizReportCharts.tsx",
      lineNumber: 151,
      columnNumber: 47
    }, this))
  ] }, void 0, true, {
    fileName: "src/quizReportCharts.tsx",
    lineNumber: 149,
    columnNumber: 9
  }, this);
}
var MARGIN = { top: 28, right: 16, bottom: 50, left: 46 };
var FONT_SIZE = 12;
function XYChart(props) {
  const { spec, pal } = props;
  const [wrapper, width] = useWidth();
  const svg = useRef(null);
  const [active, setActive] = useState(null);
  const [announce, setAnnounce] = useState("");
  const liveId = useId();
  const count = spec.points.length;
  const height = props.height ?? Math.max(240, Math.min(340, Math.round(width * 0.42)));
  const plotW = Math.max(10, width - MARGIN.left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const band = count ? plotW / count : plotW;
  const yMax = spec.yTicks[spec.yTicks.length - 1] || 1;
  const yAt = (value) => MARGIN.top + plotH - Math.max(0, value) / yMax * plotH;
  const xMid = (index) => MARGIN.left + (index + 0.5) * band;
  const thickness = Math.max(2, Math.min(band - 2, Math.max(26, Math.min(56, band * 0.4))));
  const stride = STRIDES.find((candidate) => candidate * band >= 38) ?? STRIDES[STRIDES.length - 1];
  const select = (index, announceIt = false) => {
    setActive(index);
    setAnnounce(announceIt && index !== null ? `${spec.points[index].title}. ${spec.points[index].lines.join(". ")}` : "");
  };
  const pointerIndex = (event) => {
    const box = svg.current?.getBoundingClientRect();
    const x = event.clientX - (box?.left ?? 0) - MARGIN.left;
    return Math.max(0, Math.min(count - 1, Math.floor(x / band)));
  };
  const onKeyDown = (event) => {
    if (!count) {
      return;
    }
    const last = count - 1;
    const current = active ?? -1;
    let next = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = Math.min(last, current + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = Math.max(0, current < 0 ? 0 : current - 1);
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = last;
    } else if (event.key === "Escape") {
      select(null);
      return;
    }
    if (next !== null) {
      event.preventDefault();
      select(next, true);
    }
  };
  const isLine = spec.kind === "line";
  const line = spec.points.map((point, index) => `${xMid(index).toFixed(1)},${yAt(point.value).toFixed(1)}`);
  const baseline = MARGIN.top + plotH;
  const showMarkers = count <= 30;
  const tipPoint = active !== null ? spec.points[active] : null;
  const refAt = spec.ref ? spec.ref.axis === "x" ? MARGIN.left + spec.ref.pos * band : yAt(spec.ref.pos) : null;
  const plotRight = MARGIN.left + plotW;
  const textW = (text) => text.length * FONT_SIZE * 0.6 + 4;
  const topOfData = (x0, x1) => {
    let top = Infinity;
    spec.points.forEach((point, index) => {
      const x = xMid(index);
      const y = yAt(point.value);
      if (isLine) {
        if (x >= x0 && x <= x1) {
          top = Math.min(top, y);
        }
        const next = spec.points[index + 1];
        if (next) {
          const nextX = xMid(index + 1);
          for (const edge of [x0, x1]) {
            if (edge > x && edge < nextX) {
              top = Math.min(top, y + (yAt(next.value) - y) * ((edge - x) / (nextX - x)));
            }
          }
        }
      } else if (point.value > 0 && x + thickness / 2 >= x0 && x - thickness / 2 <= x1) {
        top = Math.min(top, y);
      }
    });
    return top;
  };
  const refLabel = (() => {
    if (!spec.ref || refAt === null) {
      return null;
    }
    const w = textW(spec.ref.label);
    const free = (x0, x1, y2) => x0 >= MARGIN.left && x1 <= plotRight && topOfData(x0, x1) >= y2 + 4;
    if (spec.ref.axis === "x") {
      const y2 = MARGIN.top + 4;
      const beside = [
        { x: refAt + 6, y: y2, anchor: "start", x0: refAt + 6, x1: refAt + 6 + w },
        { x: refAt - 6, y: y2, anchor: "end", x0: refAt - 6 - w, x1: refAt - 6 }
      ];
      const found = beside.find((place) => free(place.x0, place.x1, y2));
      if (found) {
        return found;
      }
      const x = Math.max(MARGIN.left + w / 2, Math.min(plotRight - w / 2, refAt));
      return { x, y: MARGIN.top - 10, anchor: "middle", x0: x - w / 2, x1: x + w / 2 };
    }
    const y = refAt - 6;
    for (let x1 = plotRight - 2; x1 - w >= MARGIN.left; x1 -= 10) {
      if (free(x1 - w, x1, y)) {
        return { x: x1, y, anchor: "end", x0: x1 - w, x1 };
      }
    }
    return { x: plotRight - 2, y: MARGIN.top - 10, anchor: "end", x0: plotRight - 2 - w, x1: plotRight - 2 };
  })();
  const markLabels = (spec.marks ?? []).flatMap((mark) => {
    const point = spec.points[mark.index];
    if (!point) {
      return [];
    }
    const w = textW(mark.label);
    const x = Math.max(w / 2 + 4, Math.min(width - w / 2 - 4, xMid(mark.index)));
    const y = yAt(point.value) - (isLine ? 12 : 7);
    const clash = refLabel !== null && x + w / 2 >= refLabel.x0 && x - w / 2 <= refLabel.x1 && y + 3 >= refLabel.y - 12 && y - 12 <= refLabel.y + 3;
    return clash || topOfData(x - w / 2, x + w / 2) < y + 4 ? [] : [{ label: mark.label, index: mark.index, x, y }];
  });
  return /* @__PURE__ */ jsxDEV(
    "div",
    {
      ref: wrapper,
      className: "ntt-qr-plot",
      role: "group",
      tabIndex: 0,
      "aria-label": spec.ariaLabel,
      "aria-describedby": liveId,
      onKeyDown,
      onBlur: () => select(null),
      children: [
        /* @__PURE__ */ jsxDEV("span", { id: liveId, className: "visually-hidden", "aria-live": "polite", children: announce }, void 0, false, {
          fileName: "src/quizReportCharts.tsx",
          lineNumber: 311,
          columnNumber: 13
        }, this),
        width > 0 && /* @__PURE__ */ jsxDEV(
          "svg",
          {
            ref: svg,
            width,
            height,
            viewBox: `0 0 ${width} ${height}`,
            "aria-hidden": "true",
            focusable: "false",
            style: { display: "block", fontFamily: "inherit", fontSize: FONT_SIZE },
            children: [
              spec.yTicks.map((tick) => /* @__PURE__ */ jsxDEV("g", { children: [
                /* @__PURE__ */ jsxDEV(
                  "line",
                  {
                    x1: MARGIN.left,
                    x2: MARGIN.left + plotW,
                    y1: yAt(tick),
                    y2: yAt(tick),
                    stroke: pal.grid,
                    strokeWidth: 1
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 324,
                    columnNumber: 29
                  },
                  this
                ),
                /* @__PURE__ */ jsxDEV("text", { x: MARGIN.left - 8, y: yAt(tick), dy: "0.34em", textAnchor: "end", fill: pal.muted, children: spec.yFormat(tick) }, void 0, false, {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 326,
                  columnNumber: 29
                }, this)
              ] }, tick, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 323,
                columnNumber: 25
              }, this)),
              active !== null && !isLine && /* @__PURE__ */ jsxDEV("rect", { x: MARGIN.left + active * band, y: MARGIN.top, width: band, height: plotH, fill: pal.hover }, void 0, false, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 333,
                columnNumber: 25
              }, this),
              !isLine && spec.points.map((point, index) => {
                if (!(point.value > 0)) {
                  return null;
                }
                const barH = Math.max(2, point.value / yMax * plotH);
                const x = xMid(index) - thickness / 2;
                const y = baseline - barH;
                const r = Math.min(4, thickness / 2, barH);
                return /* @__PURE__ */ jsxDEV(
                  "path",
                  {
                    fill: pal.series,
                    d: `M${x},${baseline}V${y + r}Q${x},${y} ${x + r},${y}H${x + thickness - r}Q${x + thickness},${y} ${x + thickness},${y + r}V${baseline}Z`
                  },
                  index,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 345,
                    columnNumber: 29
                  },
                  this
                );
              }),
              isLine && count > 0 && /* @__PURE__ */ jsxDEV(Fragment, { children: [
                /* @__PURE__ */ jsxDEV(
                  "path",
                  {
                    fill: pal.series,
                    fillOpacity: 0.1,
                    d: `M${line.join("L")}L${xMid(count - 1).toFixed(1)},${baseline}L${xMid(0).toFixed(1)},${baseline}Z`
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 353,
                    columnNumber: 29
                  },
                  this
                ),
                /* @__PURE__ */ jsxDEV(
                  "path",
                  {
                    d: `M${line.join("L")}`,
                    fill: "none",
                    stroke: pal.series,
                    strokeWidth: 2,
                    strokeLinejoin: "round",
                    strokeLinecap: "round"
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 356,
                    columnNumber: 29
                  },
                  this
                )
              ] }, void 0, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 352,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("line", { x1: MARGIN.left, x2: MARGIN.left + plotW, y1: baseline, y2: baseline, stroke: pal.axis, strokeWidth: 1 }, void 0, false, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 361,
                columnNumber: 21
              }, this),
              spec.ticks.filter((tick) => tick.index % stride === 0).map((tick) => /* @__PURE__ */ jsxDEV("g", { children: [
                /* @__PURE__ */ jsxDEV(
                  "line",
                  {
                    x1: MARGIN.left + tick.pos * band,
                    x2: MARGIN.left + tick.pos * band,
                    y1: baseline,
                    y2: baseline + 4,
                    stroke: pal.axis,
                    strokeWidth: 1
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 365,
                    columnNumber: 29
                  },
                  this
                ),
                /* @__PURE__ */ jsxDEV("text", { x: MARGIN.left + tick.pos * band, y: baseline + 19, textAnchor: "middle", fill: pal.muted, children: tick.label }, void 0, false, {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 367,
                  columnNumber: 29
                }, this)
              ] }, tick.index, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 364,
                columnNumber: 25
              }, this)),
              /* @__PURE__ */ jsxDEV("text", { x: MARGIN.left + plotW / 2, y: height - 8, textAnchor: "middle", fill: pal.muted, children: spec.xTitle }, void 0, false, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 372,
                columnNumber: 21
              }, this),
              spec.ref && refAt !== null && /* @__PURE__ */ jsxDEV("g", { children: [
                spec.ref.axis === "x" ? /* @__PURE__ */ jsxDEV(
                  "line",
                  {
                    x1: refAt,
                    x2: refAt,
                    y1: MARGIN.top - 4,
                    y2: baseline,
                    stroke: pal.muted,
                    strokeWidth: 1.5,
                    strokeDasharray: "5 4"
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 377,
                    columnNumber: 33
                  },
                  this
                ) : /* @__PURE__ */ jsxDEV(
                  "line",
                  {
                    x1: MARGIN.left,
                    x2: plotRight,
                    y1: refAt,
                    y2: refAt,
                    stroke: pal.muted,
                    strokeWidth: 1.5,
                    strokeDasharray: "5 4"
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 380,
                    columnNumber: 33
                  },
                  this
                ),
                refLabel && /* @__PURE__ */ jsxDEV(
                  "text",
                  {
                    x: refLabel.x,
                    y: refLabel.y,
                    textAnchor: refLabel.anchor,
                    fill: pal.ink,
                    stroke: pal.surface,
                    strokeWidth: 3,
                    paintOrder: "stroke",
                    children: spec.ref.label
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 384,
                    columnNumber: 33
                  },
                  this
                )
              ] }, void 0, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 375,
                columnNumber: 25
              }, this),
              active !== null && isLine && /* @__PURE__ */ jsxDEV("line", { x1: xMid(active), x2: xMid(active), y1: MARGIN.top, y2: baseline, stroke: pal.axis, strokeWidth: 1 }, void 0, false, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 393,
                columnNumber: 25
              }, this),
              isLine && spec.points.map((point, index) => {
                const shown = showMarkers || index === active || spec.marks?.some((mark) => mark.index === index);
                return shown ? /* @__PURE__ */ jsxDEV(
                  "circle",
                  {
                    cx: xMid(index),
                    cy: yAt(point.value),
                    r: index === active ? 5.5 : 4,
                    fill: pal.series,
                    stroke: pal.surface,
                    strokeWidth: 2
                  },
                  index,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 399,
                    columnNumber: 29
                  },
                  this
                ) : null;
              }),
              markLabels.map((mark) => /* @__PURE__ */ jsxDEV(
                "text",
                {
                  x: mark.x,
                  y: mark.y,
                  textAnchor: "middle",
                  fill: pal.ink,
                  stroke: pal.surface,
                  strokeWidth: 3,
                  paintOrder: "stroke",
                  fontWeight: 600,
                  children: mark.label
                },
                mark.index,
                false,
                {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 405,
                  columnNumber: 25
                },
                this
              )),
              /* @__PURE__ */ jsxDEV(
                "rect",
                {
                  x: MARGIN.left,
                  y: MARGIN.top,
                  width: plotW,
                  height: plotH,
                  fill: "transparent",
                  style: { cursor: "default", touchAction: "pan-y" },
                  onPointerMove: (event) => select(pointerIndex(event)),
                  onPointerDown: (event) => select(pointerIndex(event)),
                  onPointerLeave: (event) => {
                    if (event.pointerType === "mouse") {
                      select(null);
                    }
                  }
                },
                void 0,
                false,
                {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 411,
                  columnNumber: 21
                },
                this
              )
            ]
          },
          void 0,
          true,
          {
            fileName: "src/quizReportCharts.tsx",
            lineNumber: 313,
            columnNumber: 17
          },
          this
        ),
        tipPoint && active !== null && /* @__PURE__ */ jsxDEV(
          Tip,
          {
            x: xMid(active),
            y: Math.max(0, yAt(tipPoint.value)),
            width,
            below: yAt(tipPoint.value) < MARGIN.top + 70,
            title: tipPoint.title,
            lines: tipPoint.lines
          },
          void 0,
          false,
          {
            fileName: "src/quizReportCharts.tsx",
            lineNumber: 423,
            columnNumber: 17
          },
          this
        )
      ]
    },
    void 0,
    true,
    {
      fileName: "src/quizReportCharts.tsx",
      lineNumber: 301,
      columnNumber: 9
    },
    this
  );
}
function arc(cx, cy, r, from, to) {
  const x0 = cx + r * Math.cos(from);
  const y0 = cy + r * Math.sin(from);
  const x1 = cx + r * Math.cos(to);
  const y1 = cy + r * Math.sin(to);
  const large = to - from > Math.PI ? 1 : 0;
  return `M${cx},${cy}L${x0.toFixed(2)},${y0.toFixed(2)}A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}Z`;
}
function PieChart(props) {
  const { spec, pal } = props;
  const [wrapper, width] = useWidth();
  const [active, setActive] = useState(null);
  const [announce, setAnnounce] = useState("");
  const liveId = useId();
  const stacked = width > 0 && width < 520;
  const size = Math.max(160, Math.min(stacked ? width - 16 : 280, 280));
  const radius = size / 2 - 8;
  const center = size / 2;
  const total = spec.slices.reduce((sum, slice) => sum + slice.value, 0);
  const drawn = spec.slices.map((slice, index) => ({ slice, index })).filter((item) => item.slice.value > 0);
  let angle = -Math.PI / 2;
  const geometry = /* @__PURE__ */ new Map();
  for (const { slice, index } of drawn) {
    const sweep = slice.value / total * Math.PI * 2;
    geometry.set(index, { from: angle, to: angle + sweep, mid: angle + sweep / 2 });
    angle += sweep;
  }
  const select = (index, announceIt = false) => {
    setActive(index);
    setAnnounce(announceIt && index !== null ? `${spec.slices[index].name}. ${spec.slices[index].detail}` : "");
  };
  const onKeyDown = (event) => {
    if (!drawn.length) {
      return;
    }
    const order = drawn.map((item) => item.index);
    const at = active === null ? -1 : order.indexOf(active);
    let next = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = order[Math.min(order.length - 1, at + 1)];
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = order[Math.max(0, at < 0 ? 0 : at - 1)];
    } else if (event.key === "Home") {
      next = order[0];
    } else if (event.key === "End") {
      next = order[order.length - 1];
    } else if (event.key === "Escape") {
      select(null);
      return;
    }
    if (next !== null) {
      event.preventDefault();
      select(next, true);
    }
  };
  const activeSlice = active !== null ? spec.slices[active] : null;
  const activeGeometry = active !== null ? geometry.get(active) : void 0;
  return /* @__PURE__ */ jsxDEV(
    "div",
    {
      ref: wrapper,
      className: `ntt-qr-pie${stacked ? " is-stacked" : ""}`,
      role: "group",
      tabIndex: 0,
      "aria-label": spec.ariaLabel,
      "aria-describedby": liveId,
      onKeyDown,
      onBlur: () => select(null),
      children: [
        /* @__PURE__ */ jsxDEV("span", { id: liveId, className: "visually-hidden", "aria-live": "polite", children: announce }, void 0, false, {
          fileName: "src/quizReportCharts.tsx",
          lineNumber: 507,
          columnNumber: 13
        }, this),
        width > 0 && /* @__PURE__ */ jsxDEV("div", { className: "ntt-qr-pie-plot", style: { width: size, height: size }, children: [
          /* @__PURE__ */ jsxDEV(
            "svg",
            {
              width: size,
              height: size,
              viewBox: `0 0 ${size} ${size}`,
              "aria-hidden": "true",
              focusable: "false",
              style: { display: "block", fontFamily: "inherit", fontSize: 13, overflow: "visible" },
              children: [
                drawn.length === 1 && /* @__PURE__ */ jsxDEV(
                  "circle",
                  {
                    cx: center,
                    cy: center,
                    r: radius,
                    fill: spec.colors[drawn[0].index],
                    onPointerEnter: () => select(drawn[0].index),
                    onPointerLeave: () => select(null)
                  },
                  void 0,
                  false,
                  {
                    fileName: "src/quizReportCharts.tsx",
                    lineNumber: 513,
                    columnNumber: 29
                  },
                  this
                ),
                drawn.length > 1 && drawn.map(({ slice, index }) => {
                  const g = geometry.get(index);
                  const lift = index === active ? 5 : 0;
                  return /* @__PURE__ */ jsxDEV(
                    "path",
                    {
                      d: arc(center, center, radius, g.from, g.to),
                      fill: spec.colors[index],
                      stroke: pal.surface,
                      strokeWidth: 2,
                      strokeLinejoin: "round",
                      transform: `translate(${(Math.cos(g.mid) * lift).toFixed(2)} ${(Math.sin(g.mid) * lift).toFixed(2)})`,
                      onPointerEnter: () => select(index),
                      onPointerMove: () => select(index),
                      onPointerDown: () => select(index),
                      onPointerLeave: (event) => {
                        if (event.pointerType === "mouse") {
                          select(null);
                        }
                      }
                    },
                    slice.id,
                    false,
                    {
                      fileName: "src/quizReportCharts.tsx",
                      lineNumber: 520,
                      columnNumber: 33
                    },
                    this
                  );
                }),
                drawn.map(({ slice, index }) => {
                  const g = geometry.get(index);
                  if (slice.percent < 7) {
                    return null;
                  }
                  const spot = drawn.length === 1 ? 0 : radius * 0.62;
                  return /* @__PURE__ */ jsxDEV(
                    "text",
                    {
                      x: center + Math.cos(g.mid) * spot,
                      y: center + Math.sin(g.mid) * spot,
                      textAnchor: "middle",
                      dominantBaseline: "central",
                      fontWeight: 600,
                      fill: readableOn(spec.colors[index]),
                      pointerEvents: "none",
                      children: [
                        slice.percent,
                        "%"
                      ]
                    },
                    slice.id,
                    true,
                    {
                      fileName: "src/quizReportCharts.tsx",
                      lineNumber: 540,
                      columnNumber: 33
                    },
                    this
                  );
                })
              ]
            },
            void 0,
            true,
            {
              fileName: "src/quizReportCharts.tsx",
              lineNumber: 510,
              columnNumber: 21
            },
            this
          ),
          activeSlice && activeGeometry && /* @__PURE__ */ jsxDEV(
            Tip,
            {
              x: center + Math.cos(activeGeometry.mid) * radius * 0.7,
              y: center + Math.sin(activeGeometry.mid) * radius * 0.7,
              width: size,
              title: activeSlice.name,
              lines: [activeSlice.range, activeSlice.detail]
            },
            void 0,
            false,
            {
              fileName: "src/quizReportCharts.tsx",
              lineNumber: 549,
              columnNumber: 25
            },
            this
          )
        ] }, void 0, true, {
          fileName: "src/quizReportCharts.tsx",
          lineNumber: 509,
          columnNumber: 17
        }, this),
        /* @__PURE__ */ jsxDEV("ul", { className: "ntt-qr-legend", children: spec.slices.map((slice, index) => /* @__PURE__ */ jsxDEV(
          "li",
          {
            className: index === active ? "is-active" : void 0,
            onPointerEnter: () => slice.value > 0 && select(index),
            onPointerLeave: () => select(null),
            children: [
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-qr-swatch", style: { backgroundColor: spec.colors[index] }, "aria-hidden": "true" }, void 0, false, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 560,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-qr-legend-name", children: [
                slice.name,
                /* @__PURE__ */ jsxDEV("small", { children: slice.range }, void 0, false, {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 563,
                  columnNumber: 29
                }, this)
              ] }, void 0, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 561,
                columnNumber: 25
              }, this),
              /* @__PURE__ */ jsxDEV("span", { className: "ntt-qr-legend-value", children: [
                /* @__PURE__ */ jsxDEV("strong", { children: slice.value }, void 0, false, {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 566,
                  columnNumber: 29
                }, this),
                /* @__PURE__ */ jsxDEV("small", { children: [
                  slice.percent,
                  "%"
                ] }, void 0, true, {
                  fileName: "src/quizReportCharts.tsx",
                  lineNumber: 567,
                  columnNumber: 29
                }, this)
              ] }, void 0, true, {
                fileName: "src/quizReportCharts.tsx",
                lineNumber: 565,
                columnNumber: 25
              }, this)
            ]
          },
          slice.id,
          true,
          {
            fileName: "src/quizReportCharts.tsx",
            lineNumber: 558,
            columnNumber: 21
          },
          this
        )) }, void 0, false, {
          fileName: "src/quizReportCharts.tsx",
          lineNumber: 556,
          columnNumber: 13
        }, this)
      ]
    },
    void 0,
    true,
    {
      fileName: "src/quizReportCharts.tsx",
      lineNumber: 497,
      columnNumber: 9
    },
    this
  );
}

// src/quizReportTable.ts
var COLUMNS = {
  picture: "picture",
  firstname: "name",
  lastname: "name",
  fullname: "name",
  email: "email",
  state: "state",
  timestart: "date",
  timefinish: "date",
  duration: "duration",
  sumgrades: "grade",
  feedbacktext: "feedback"
};
function columnKind(header) {
  if (header.querySelector('input[type="checkbox"]')) {
    return "select";
  }
  const key = header.querySelector("[data-sortby]")?.dataset.sortby ?? "";
  if (/^qsgrade\d+$/.test(key)) {
    return "question";
  }
  if (COLUMNS[key]) {
    return COLUMNS[key];
  }
  if (header.classList.contains("picture")) {
    return "picture";
  }
  return header.classList.contains("sticky-column") ? "name" : "";
}
function stateNames(form) {
  const names = /* @__PURE__ */ new Map();
  form?.querySelectorAll('input[type="checkbox"][name^="state"]').forEach((input) => {
    const label = (input.closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim();
    if (label) {
      names.set(label, input.name.replace(/^state/, ""));
    }
  });
  return names;
}
var TIME = /\d{1,2}:\d{2}/;
function splitDateTime(cell) {
  const original = cell.firstChild;
  if (cell.childNodes.length !== 1 || original?.nodeType !== Node.TEXT_NODE) {
    return null;
  }
  const text = (original.nodeValue ?? "").replace(/\s+/g, " ").trim();
  const at = text.search(TIME);
  if (at <= 0) {
    return null;
  }
  const day = document.createElement("span");
  day.className = "ntt-qr-day";
  day.textContent = text.slice(0, at).replace(/[\s,]+$/, "");
  const time = document.createElement("span");
  time.className = "ntt-qr-time";
  time.textContent = text.slice(at);
  cell.replaceChildren(day, time);
  return () => cell.replaceChildren(original);
}
function enhanceTable(table, data, form) {
  const tagged = [];
  const undo = [];
  const tag = (element, name, value) => {
    element.dataset[name] = value;
    tagged.push(element);
  };
  table.classList.add("ntt-qr-table");
  const headers = Array.from(table.querySelectorAll("thead tr:first-child > th"));
  const kinds = headers.map(columnKind);
  headers.forEach((header, index) => kinds[index] && tag(header, "nttCol", kinds[index]));
  const states = stateNames(form);
  const gradeIndex = kinds.indexOf("grade");
  const max = data.maxGrade ?? 0;
  for (const row of Array.from(table.querySelectorAll("tbody > tr"))) {
    const isAverage = Boolean(row.querySelector(".avgcell"));
    tag(row, "nttRow", isAverage ? "average" : "attempt");
    Array.from(row.cells).forEach((cell, index) => {
      if (kinds[index]) {
        tag(cell, "nttCol", kinds[index]);
      }
    });
    if (isAverage) {
      continue;
    }
    Array.from(row.cells).forEach((cell, index) => {
      const restore = kinds[index] === "date" ? splitDateTime(cell) : null;
      if (restore) {
        undo.push(restore);
      }
    });
    const stateCell = row.cells[kinds.indexOf("state")];
    if (stateCell) {
      const name = states.get((stateCell.textContent ?? "").replace(/\s+/g, " ").trim());
      if (name) {
        tag(stateCell, "nttState", name);
      }
    }
    const gradeCell = gradeIndex >= 0 ? row.cells[gradeIndex] : void 0;
    if (gradeCell && max > 0) {
      const value = parseNumber(gradeCell.textContent);
      if (Number.isFinite(value)) {
        gradeCell.style.setProperty("--ntt-pct", String(Math.max(0, Math.min(100, value / max * 100))));
        tagged.push(gradeCell);
      }
    }
  }
  return () => {
    undo.forEach((restore) => restore());
    table.classList.remove("ntt-qr-table");
    for (const element of tagged) {
      delete element.dataset.nttCol;
      delete element.dataset.nttRow;
      delete element.dataset.nttState;
      element.style.removeProperty("--ntt-pct");
    }
  };
}

// src/quizReportExport.tsx
import { createRoot } from "react-dom/client";
import { jsxDEV as jsxDEV2 } from "react/jsx-dev-runtime";
var EXPORT_WIDTH = 820;
var PAD = 28;
function slug(text) {
  const base = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0111/g, "d").replace(/\u0110/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return base || "quiz";
}
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4e3);
}
function exportCsv(view, quiz) {
  save(new Blob([toCsv(view.csv)], { type: "text/csv;charset=utf-8" }), `${slug(quiz)}-${view.file}.csv`);
}
var escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function drawOffscreen(node, width) {
  const host = document.createElement("div");
  host.className = "ntt-qr-offscreen";
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;visibility:hidden;pointer-events:none;`;
  document.body.append(host);
  const root = createRoot(host);
  root.render(node);
  const dispose = () => {
    root.unmount();
    host.remove();
  };
  const svg = await new Promise((resolve) => {
    const started = performance.now();
    const look = () => {
      const found = host.querySelector("svg");
      if (found) {
        resolve(found);
      } else if (performance.now() - started > 1500) {
        resolve(null);
      } else {
        window.requestAnimationFrame(look);
      }
    };
    look();
  });
  if (!svg) {
    dispose();
    return null;
  }
  return { svg, dispose };
}
function wrap(text, font, maxWidth) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) {
    return [text];
  }
  context.font = font;
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const attempt = line ? `${line} ${word}` : word;
    if (line && context.measureText(attempt).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = attempt;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}
async function toDataUrl(url) {
  const response = await fetch(url, { credentials: "same-origin" });
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
async function embeddedFontCss(family) {
  const wanted = family.split(",")[0].replace(/["']/g, "").trim();
  if (!wanted) {
    return "";
  }
  const rules = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (rule instanceof CSSFontFaceRule && rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim() === wanted && ["400", "600"].includes(rule.style.getPropertyValue("font-weight").trim())) {
          rules.push({ rule, base: sheet.href ?? document.baseURI });
        }
      }
    } catch {
    }
  }
  const parts = await Promise.all(rules.map(async ({ rule, base }) => {
    const source = rule.style.getPropertyValue("src").match(/url\(["']?([^"')]+)["']?\)/);
    if (!source) {
      return "";
    }
    try {
      const data = await toDataUrl(new URL(source[1], base).href);
      const range = rule.style.getPropertyValue("unicode-range");
      return `@font-face{font-family:'${wanted}';font-weight:${rule.style.getPropertyValue("font-weight").trim()};src:url(${data}) format('woff2');${range ? `unicode-range:${range};` : ""}}`;
    } catch {
      return "";
    }
  }));
  return parts.join("");
}
async function exportPng(request) {
  const { view, quiz } = request;
  const pal = LIGHT;
  const probe = document.querySelector(".ntt-qr");
  const family = (probe ? getComputedStyle(probe).fontFamily : "system-ui, sans-serif").replace(/"/g, "'");
  const bodyWidth = EXPORT_WIDTH - PAD * 2;
  let chart;
  let legend = "";
  let legendHeight = 0;
  let chartWidth = bodyWidth;
  if (view.xy) {
    chart = await drawOffscreen(/* @__PURE__ */ jsxDEV2(XYChart, { spec: view.xy, pal, height: 340 }, void 0, false, {
      fileName: "src/quizReportExport.tsx",
      lineNumber: 176,
      columnNumber: 37
    }, this), bodyWidth);
  } else if (view.pie) {
    const spec = { ...view.pie, colors: colorsFor(view.pie.slices.length) };
    chart = await drawOffscreen(/* @__PURE__ */ jsxDEV2(PieChart, { spec, pal }, void 0, false, {
      fileName: "src/quizReportExport.tsx",
      lineNumber: 179,
      columnNumber: 37
    }, this), bodyWidth);
    chartWidth = Number(chart?.svg.getAttribute("width")) || 280;
    const rowHeight = 44;
    const x = chartWidth + 36;
    legend = spec.slices.map((slice, index) => {
      const y2 = index * rowHeight + 8;
      return `<rect x="${x}" y="${y2 + 3}" width="14" height="14" rx="3" fill="${spec.colors[index]}"/><text x="${x + 24}" y="${y2 + 15}" font-size="14" font-weight="600" fill="${pal.ink}">${escapeXml(slice.name)}</text><text x="${x + 24}" y="${y2 + 33}" font-size="12" fill="${pal.muted}">${escapeXml(slice.range)}</text><text x="${bodyWidth}" y="${y2 + 15}" font-size="14" font-weight="600" text-anchor="end" fill="${pal.ink}">${slice.value}</text><text x="${bodyWidth}" y="${y2 + 33}" font-size="12" text-anchor="end" fill="${pal.muted}">${slice.percent}%</text>`;
    }).join("");
    legendHeight = spec.slices.length * rowHeight + 16;
  } else {
    return;
  }
  if (!chart) {
    return;
  }
  const titleFont = `600 20px ${family}`;
  const titleLines = wrap(view.title, titleFont, bodyWidth);
  const subLines = wrap(view.subtitle, `400 13px ${family}`, bodyWidth);
  const noteLines = view.note ? wrap(view.note, `400 12px ${family}`, bodyWidth) : [];
  const chartSvg = chart.svg;
  const chartHeight = Number(chartSvg.getAttribute("height")) || 300;
  const inner = new XMLSerializer().serializeToString(chartSvg).replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  const chartFontSize = Number.parseFloat(chartSvg.style.fontSize) || 12;
  chart.dispose();
  let y = PAD + 20;
  const head = [];
  for (const line of titleLines) {
    head.push(`<text x="${PAD}" y="${y}" font-size="20" font-weight="600" fill="${pal.ink}">${escapeXml(line)}</text>`);
    y += 26;
  }
  y -= 6;
  for (const line of subLines) {
    y += 18;
    head.push(`<text x="${PAD}" y="${y}" font-size="13" fill="${pal.muted}">${escapeXml(line)}</text>`);
  }
  y += 18;
  const chartTop = y;
  const bodyHeight = Math.max(chartHeight, legendHeight);
  y += bodyHeight + 14;
  const foot = [];
  for (const line of noteLines) {
    foot.push(`<text x="${PAD}" y="${y}" font-size="12" font-style="italic" fill="${pal.muted}">${escapeXml(line)}</text>`);
    y += 17;
  }
  const stamp = (/* @__PURE__ */ new Date()).toLocaleDateString(request.locale || void 0);
  foot.push(`<line x1="${PAD}" x2="${EXPORT_WIDTH - PAD}" y1="${y}" y2="${y}" stroke="${pal.grid}"/>`);
  y += 20;
  foot.push(`<text x="${PAD}" y="${y}" font-size="12" fill="${pal.muted}">${escapeXml(quiz)}</text>`);
  foot.push(`<text x="${EXPORT_WIDTH - PAD}" y="${y}" font-size="12" text-anchor="end" fill="${pal.muted}">${escapeXml(stamp)}</text>`);
  const total = y + PAD - 8;
  const fonts = await embeddedFontCss(family).catch(() => "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${EXPORT_WIDTH}" height="${total}" viewBox="0 0 ${EXPORT_WIDTH} ${total}" font-family="${family}">` + (fonts ? `<defs><style>${fonts}</style></defs>` : "") + `<rect width="100%" height="100%" fill="${pal.surface}"/>` + head.join("") + `<g transform="translate(${PAD} ${chartTop})" font-size="${chartFontSize}">${inner}</g>` + (legend ? `<g transform="translate(${PAD} ${chartTop})">${legend}</g>` : "") + foot.join("") + "</svg>";
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not draw the chart image"));
      image.src = url;
    });
    await image.decode().catch(() => void 0);
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = EXPORT_WIDTH * scale;
    canvas.height = total * scale;
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, EXPORT_WIDTH, total);
    await new Promise((resolve) => window.setTimeout(resolve, 60));
    context.clearRect(0, 0, EXPORT_WIDTH, total);
    context.drawImage(image, 0, 0, EXPORT_WIDTH, total);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (blob) {
      save(blob, `${slug(quiz)}-${view.file}.png`);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
function colorsFor(count) {
  return count === 3 ? LIGHT.ramp3 : LIGHT.ramp4;
}

// src/QuizReportDashboard.tsx
import { Fragment as Fragment2, jsxDEV as jsxDEV3 } from "react/jsx-dev-runtime";
var VIEW_KEY = "ntt.quizReport.view";
var OPTIONS_KEY = "ntt.quizReport.options";
var TYPES = ["bar", "line", "pie"];
function readStored(storage, key) {
  try {
    const raw = (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeStored(storage, key, value) {
  try {
    (storage === "local" ? window.localStorage : window.sessionStorage).setItem(key, JSON.stringify(value));
  } catch {
  }
}
function useDarkMode() {
  const read = () => document.documentElement.getAttribute("data-bs-theme") === "dark";
  const [dark, setDark] = useState2(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-bs-theme"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}
function colorsFor2(pal, count) {
  return count === 3 ? pal.ramp3 : pal.ramp4;
}
var Icon = (props) => /* @__PURE__ */ jsxDEV3(
  "svg",
  {
    className: "ntt-qr-icon",
    viewBox: "0 0 16 16",
    width: "16",
    height: "16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true",
    focusable: "false",
    children: [
      /* @__PURE__ */ jsxDEV3("path", { d: props.path }, void 0, false, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 72,
        columnNumber: 9
      }),
      props.extra && /* @__PURE__ */ jsxDEV3("path", { d: props.extra }, void 0, false, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 73,
        columnNumber: 25
      })
    ]
  },
  void 0,
  true,
  {
    fileName: "src/QuizReportDashboard.tsx",
    lineNumber: 70,
    columnNumber: 5
  }
);
function Dashboard({ data, strings: s, form }) {
  const dark = useDarkMode();
  const pal = dark ? DARK : LIGHT;
  const locale = document.documentElement.lang || void 0;
  const f = useMemo(() => makeFormatters(locale, data.avgDecimals), [locale, data.avgDecimals]);
  const datasets = useMemo(
    () => [buildDistribution(data, s, f), buildQuestions(data, s, f)].filter((item) => item !== null),
    [data, s, f]
  );
  const kpis = useMemo(() => buildKpis(data, s, f), [data, s, f]);
  const saved = useMemo(() => readStored("local", VIEW_KEY), []);
  const [datasetId, setDatasetId] = useState2(saved?.ds ?? "distribution");
  const [type, setType] = useState2(saved?.type && TYPES.includes(saved.type) ? saved.type : "bar");
  const [busy, setBusy] = useState2(false);
  const [open, setOpen] = useState2(() => {
    if (!form) {
      return false;
    }
    const failed = Array.from(form.querySelectorAll(".invalid-feedback")).some((el) => (el.textContent ?? "").trim() !== "");
    return failed || readStored("session", OPTIONS_KEY) === true;
  });
  const dataset = datasets.find((item) => item.id === datasetId) ?? datasets[0];
  const view = dataset?.views[type];
  useEffect(() => {
    writeStored("local", VIEW_KEY, { ds: dataset?.id, type });
  }, [dataset?.id, type]);
  useEffect(() => {
    if (!form) {
      return;
    }
    form.classList.toggle("ntt-qr-open", open);
    writeStored("session", OPTIONS_KEY, open);
    return () => form.classList.remove("ntt-qr-open");
  }, [form, open]);
  const labels = { bar: s.type_bar, line: s.type_line, pie: s.type_pie };
  const onTabKey = (event) => {
    if (datasets.length < 2 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    const at = datasets.findIndex((item) => item.id === dataset.id);
    const next = event.key === "Home" ? 0 : event.key === "End" ? datasets.length - 1 : (at + (event.key === "ArrowRight" ? 1 : -1) + datasets.length) % datasets.length;
    setDatasetId(datasets[next].id);
    window.requestAnimationFrame(() => document.getElementById(`ntt-qr-tab-${datasets[next].id}`)?.focus());
  };
  const savePng = async () => {
    if (!view || busy) {
      return;
    }
    setBusy(true);
    try {
      await exportPng({ view, quiz: data.title, locale });
    } catch (error) {
      window.console.error("[ntt-quiz-report] PNG export failed", error);
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ jsxDEV3("section", { className: "ntt-qr", "aria-label": s.title, children: [
    /* @__PURE__ */ jsxDEV3("header", { className: "ntt-qr-head", children: [
      /* @__PURE__ */ jsxDEV3("h2", { className: "ntt-qr-title", children: s.title }, void 0, false, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 154,
        columnNumber: 17
      }, this),
      form && /* @__PURE__ */ jsxDEV3(
        "button",
        {
          type: "button",
          className: "ntt-qr-options",
          "aria-expanded": open,
          "aria-controls": form.id || void 0,
          onClick: () => setOpen((value) => !value),
          children: [
            /* @__PURE__ */ jsxDEV3(
              Icon,
              {
                path: "M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7",
                extra: "M10.5 3a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM5.5 10a1.5 1.5 0 100 3 1.5 1.5 0 000-3z"
              },
              void 0,
              false,
              {
                fileName: "src/QuizReportDashboard.tsx",
                lineNumber: 158,
                columnNumber: 25
              },
              this
            ),
            /* @__PURE__ */ jsxDEV3("span", { children: s.options }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 160,
              columnNumber: 25
            }, this),
            /* @__PURE__ */ jsxDEV3(Icon, { path: "M4 6l4 4 4-4" }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 161,
              columnNumber: 25
            }, this)
          ]
        },
        void 0,
        true,
        {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 156,
          columnNumber: 21
        },
        this
      )
    ] }, void 0, true, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 153,
      columnNumber: 13
    }, this),
    kpis.length > 0 && /* @__PURE__ */ jsxDEV3("ul", { className: "ntt-qr-kpis", children: kpis.map((kpi) => /* @__PURE__ */ jsxDEV3("li", { className: "ntt-qr-kpi", children: [
      /* @__PURE__ */ jsxDEV3("span", { className: "ntt-qr-kpi-label", children: kpi.label }, void 0, false, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 170,
        columnNumber: 29
      }, this),
      /* @__PURE__ */ jsxDEV3("span", { className: "ntt-qr-kpi-value", children: [
        kpi.value,
        kpi.unit && /* @__PURE__ */ jsxDEV3("small", { children: kpi.unit }, void 0, false, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 173,
          columnNumber: 46
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 171,
        columnNumber: 29
      }, this),
      kpi.hint && /* @__PURE__ */ jsxDEV3("span", { className: "ntt-qr-kpi-hint", children: kpi.hint }, void 0, false, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 175,
        columnNumber: 42
      }, this)
    ] }, kpi.id, true, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 169,
      columnNumber: 25
    }, this)) }, void 0, false, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 167,
      columnNumber: 17
    }, this),
    /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-card", children: !dataset || !view ? /* @__PURE__ */ jsxDEV3("p", { className: "ntt-qr-empty", children: s.empty }, void 0, false, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 183,
      columnNumber: 21
    }, this) : /* @__PURE__ */ jsxDEV3(Fragment2, { children: [
      /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-toolbar", children: [
        datasets.length > 1 ? /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-tabs", role: "tablist", "aria-label": s.data_shown, onKeyDown: onTabKey, children: datasets.map((item) => /* @__PURE__ */ jsxDEV3(
          "button",
          {
            type: "button",
            role: "tab",
            id: `ntt-qr-tab-${item.id}`,
            "aria-selected": item.id === dataset.id,
            "aria-controls": "ntt-qr-figure",
            tabIndex: item.id === dataset.id ? 0 : -1,
            onClick: () => setDatasetId(item.id),
            children: item.tab
          },
          item.id,
          false,
          {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 190,
            columnNumber: 41
          },
          this
        )) }, void 0, false, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 188,
          columnNumber: 33
        }, this) : /* @__PURE__ */ jsxDEV3("span", { className: "ntt-qr-tabs-single", children: dataset.tab }, void 0, false, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 198,
          columnNumber: 33
        }, this),
        /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-tools", children: [
          /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-seg", role: "group", "aria-label": s.chart_type, children: TYPES.map((item) => /* @__PURE__ */ jsxDEV3("button", { type: "button", "aria-pressed": item === type, onClick: () => setType(item), children: labels[item] }, item, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 203,
            columnNumber: 41
          }, this)) }, void 0, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 201,
            columnNumber: 33
          }, this),
          /* @__PURE__ */ jsxDEV3(
            "button",
            {
              type: "button",
              className: "ntt-qr-export",
              title: s.export_png,
              "aria-label": s.export_png,
              disabled: busy,
              onClick: savePng,
              children: [
                /* @__PURE__ */ jsxDEV3(Icon, { path: "M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10" }, void 0, false, {
                  fileName: "src/QuizReportDashboard.tsx",
                  lineNumber: 210,
                  columnNumber: 37
                }, this),
                /* @__PURE__ */ jsxDEV3("span", { children: "PNG" }, void 0, false, {
                  fileName: "src/QuizReportDashboard.tsx",
                  lineNumber: 211,
                  columnNumber: 37
                }, this)
              ]
            },
            void 0,
            true,
            {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 208,
              columnNumber: 33
            },
            this
          ),
          /* @__PURE__ */ jsxDEV3(
            "button",
            {
              type: "button",
              className: "ntt-qr-export",
              title: s.export_csv,
              "aria-label": s.export_csv,
              onClick: () => exportCsv(view, data.title),
              children: [
                /* @__PURE__ */ jsxDEV3(Icon, { path: "M8 2v8M4.5 7L8 10.5 11.5 7M3 13.5h10" }, void 0, false, {
                  fileName: "src/QuizReportDashboard.tsx",
                  lineNumber: 215,
                  columnNumber: 37
                }, this),
                /* @__PURE__ */ jsxDEV3("span", { children: "CSV" }, void 0, false, {
                  fileName: "src/QuizReportDashboard.tsx",
                  lineNumber: 216,
                  columnNumber: 37
                }, this)
              ]
            },
            void 0,
            true,
            {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 213,
              columnNumber: 33
            },
            this
          )
        ] }, void 0, true, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 200,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 186,
        columnNumber: 25
      }, this),
      /* @__PURE__ */ jsxDEV3(
        "div",
        {
          className: "ntt-qr-figure",
          id: "ntt-qr-figure",
          role: "tabpanel",
          "aria-labelledby": datasets.length > 1 ? `ntt-qr-tab-${dataset.id}` : void 0,
          children: [
            /* @__PURE__ */ jsxDEV3("h3", { className: "ntt-qr-figure-title", children: view.title }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 223,
              columnNumber: 29
            }, this),
            /* @__PURE__ */ jsxDEV3("p", { className: "ntt-qr-figure-sub", children: view.subtitle }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 224,
              columnNumber: 29
            }, this),
            view.xy && /* @__PURE__ */ jsxDEV3(XYChart, { spec: view.xy, pal }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 225,
              columnNumber: 41
            }, this),
            view.pie && /* @__PURE__ */ jsxDEV3(PieChart, { spec: { ...view.pie, colors: colorsFor2(pal, view.pie.slices.length) }, pal }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 227,
              columnNumber: 33
            }, this),
            view.note && /* @__PURE__ */ jsxDEV3("p", { className: "ntt-qr-note", children: view.note }, void 0, false, {
              fileName: "src/QuizReportDashboard.tsx",
              lineNumber: 229,
              columnNumber: 43
            }, this)
          ]
        },
        void 0,
        true,
        {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 221,
          columnNumber: 25
        },
        this
      ),
      /* @__PURE__ */ jsxDEV3("details", { className: "ntt-qr-data", children: [
        /* @__PURE__ */ jsxDEV3("summary", { children: s.show_table }, void 0, false, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 233,
          columnNumber: 29
        }, this),
        /* @__PURE__ */ jsxDEV3("div", { className: "ntt-qr-data-scroll", children: /* @__PURE__ */ jsxDEV3("table", { children: [
          /* @__PURE__ */ jsxDEV3("thead", { children: /* @__PURE__ */ jsxDEV3("tr", { children: view.table.head.map((cell, index) => /* @__PURE__ */ jsxDEV3("th", { scope: "col", children: cell }, index, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 237,
            columnNumber: 83
          }, this)) }, void 0, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 237,
            columnNumber: 41
          }, this) }, void 0, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 236,
            columnNumber: 37
          }, this),
          /* @__PURE__ */ jsxDEV3("tbody", { children: view.table.rows.map((row, index) => /* @__PURE__ */ jsxDEV3("tr", { children: row.map((cell, column) => column === 0 ? /* @__PURE__ */ jsxDEV3("th", { scope: "row", children: cell }, column, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 243,
            columnNumber: 55
          }, this) : /* @__PURE__ */ jsxDEV3("td", { children: cell }, column, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 244,
            columnNumber: 55
          }, this)) }, index, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 241,
            columnNumber: 45
          }, this)) }, void 0, false, {
            fileName: "src/QuizReportDashboard.tsx",
            lineNumber: 239,
            columnNumber: 37
          }, this)
        ] }, void 0, true, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 235,
          columnNumber: 33
        }, this) }, void 0, false, {
          fileName: "src/QuizReportDashboard.tsx",
          lineNumber: 234,
          columnNumber: 29
        }, this)
      ] }, void 0, true, {
        fileName: "src/QuizReportDashboard.tsx",
        lineNumber: 232,
        columnNumber: 25
      }, this)
    ] }, void 0, true, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 185,
      columnNumber: 21
    }, this) }, void 0, false, {
      fileName: "src/QuizReportDashboard.tsx",
      lineNumber: 181,
      columnNumber: 13
    }, this)
  ] }, void 0, true, {
    fileName: "src/QuizReportDashboard.tsx",
    lineNumber: 152,
    columnNumber: 9
  }, this);
}
function QuizReportDashboard(props) {
  const strings = useMemo(() => ({ ...DEFAULT_STRINGS, ...props.strings }), [props.strings]);
  const [mounted, setMounted] = useState2(null);
  useEffect(() => {
    const body = document.body;
    const main = document.querySelector('[role="main"]');
    const table = document.querySelector("table#attempts");
    const data = body.id === "page-mod-quiz-report" && main && table ? readReport(document) : null;
    body.classList.remove("ntt-qr-pending");
    if (!main || !table || !data) {
      return;
    }
    const form = main.querySelector(":scope > form.mform");
    const counter = Array.from(main.querySelectorAll(":scope > .quizattemptcounts")).find((el) => !el.querySelector("p"));
    const anchor = counter ?? form ?? table.closest("#tablecontainer") ?? null;
    if (!anchor?.parentElement) {
      return;
    }
    const slot = document.createElement("div");
    slot.className = "ntt-qr-slot";
    anchor.parentElement.insertBefore(slot, anchor);
    body.classList.add("ntt-qr-on");
    const restoreTable = enhanceTable(table, data, form);
    setMounted({ slot, data, form });
    const graph = main.querySelector(":scope > .graph");
    let frame = 0;
    const refresh = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const next = readReport(document);
        setMounted((current) => !current || !next || JSON.stringify(current.data) === JSON.stringify(next) ? current : { ...current, data: next });
      });
    };
    const observer = graph ? new MutationObserver(refresh) : null;
    observer?.observe(graph, { childList: true, subtree: true });
    refresh();
    return () => {
      observer?.disconnect();
      window.cancelAnimationFrame(frame);
      restoreTable();
      slot.remove();
      body.classList.remove("ntt-qr-on");
      setMounted(null);
    };
  }, []);
  return mounted ? createPortal(/* @__PURE__ */ jsxDEV3(Dashboard, { data: mounted.data, strings, form: mounted.form }, void 0, false, {
    fileName: "src/QuizReportDashboard.tsx",
    lineNumber: 318,
    columnNumber: 35
  }, this), mounted.slot) : null;
}
export {
  QuizReportDashboard as default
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
 * Small SVG charts for the quiz report dashboard: column, line and pie.
 *
 * No chart library: every mark is a plain SVG element, so the picture can also be saved as a PNG without a canvas copy.
 * The colours are the validated NTT blue ramp (see the palettes below); they are plain hex values, not CSS variables,
 * so the exported image looks the same as the screen.
 *
 * Interaction: pointer hover or touch shows a tooltip; the arrow keys, Home and End do the same from the keyboard;
 * the same numbers are always available as a table (the dashboard's "Show data table").
 *
 * @module theme_ntt/quizReportCharts
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz report: presentation hooks on Moodle's own grades table.
 *
 * The table is not rebuilt, moved or re-rendered: sorting, paging, selection, links and bulk actions stay Moodle's.
 * This only tags the existing cells with data attributes so the theme's CSS can style columns by what they hold
 * (a status chip, a grade bar, narrow question columns, the average row) without depending on the column order, and
 * removes every tag again when the dashboard unmounts. The one change to the content is cosmetic: a date and its time
 * become two lines, and the original text comes back on unmount.
 *
 * @module theme_ntt/quizReportTable
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz report dashboard: saving what is on screen for a written report.
 *
 *  - CSV: the numbers behind the chart, UTF-8 with a BOM so Excel reads Vietnamese correctly.
 *  - PNG: the same chart component, drawn off screen with the LIGHT palette (so a dark-mode user still gets a picture
 *    that prints well), wrapped with a title, the legend, a footnote and the quiz name, then rasterised at 2x.
 *    The theme font is embedded into the image, because an SVG drawn as an image cannot use the page's web fonts.
 *
 * @module theme_ntt/quizReportExport
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz > Results > Grades: summary tiles and charts above Moodle's own report.
 *
 * Presentation only. Every number comes from what Moodle has already printed on the page (quizReportData.ts); the form,
 * the table, its sorting, paging and bulk actions stay Moodle's. React owns one element it creates (the slot at the
 * top of the report) and a handful of CSS classes and data attributes on Moodle's nodes, all removed again on unmount.
 * Without this script the report is exactly Moodle's, restyled by theme CSS.
 *
 *  - summary tiles: attempts, students with a grade, average, share scoring 50%+, hardest question;
 *  - one chart card: "grade distribution" and "average per question" as columns, a line or a pie;
 *  - the options form is folded behind one button (state remembered for the tab);
 *  - PNG / CSV export and a data table for every chart.
 *
 * @module theme_ntt/QuizReportDashboard
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=QuizReportDashboard.dev.js.map
