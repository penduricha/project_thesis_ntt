// src/QuizPager.tsx
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// src/quizPagerEngine.ts
var W = window;
var FORM_ID = "responseform";
var BODY_ID = "page-mod-quiz-attempt";
var NAV_BUTTONS = /* @__PURE__ */ new Set(["mod_quiz-next-nav", "mod_quiz-prev-nav"]);
var SLOW_AFTER = 700;
var HEAVY_CONTENT = '[contenteditable="true"], .tox, .editor_atto, .filemanager, .filepicker';
var KNOWN_YUI = /* @__PURE__ */ new Set(["moodle-mod_quiz-autosave", "core_question_flags", "mod_quiz"]);
var RERUN_AMD = /^(?:(?:qtype_|qbehaviour_)[a-z0-9_]+|core_question)\/[\w-]+$/;
var FRAME_AMD = /^(?:jquery|(?:core|core_[a-z0-9_]+|block_[a-z0-9_]+|theme_[a-z0-9_]+|filter_[a-z0-9_]+|media_[a-z0-9_]+|message_[a-z0-9_]+|tool_[a-z0-9_]+|local_[a-z0-9_]+|report_[a-z0-9_]+|format_[a-z0-9_]+|ai[a-z]*_[a-z0-9_]+)\/[\w\/!:.-]+)$/;
var AMD_CALL = /M\.util\.js_pending\('([^']+)'\);\s*require\(\['([^']+)'\],\s*function\(amd\)\s*\{\s*amd\.([A-Za-z0-9_]+)\(([\s\S]*?)\);\s*M\.util\.js_complete\('\1'\);\s*\}\);/g;
var REQUIRE_DEPS = /\brequire\(\s*\[([^\]]*)\]/g;
var LMS_IMPORT = /["']@moodle\/lms\/([a-z0-9_]+\/[\w\/.-]+)["']/g;
var YUI_USE = /Y\.use\(((?:\s*(?:'[^']*'|"[^"]*")\s*,)+)\s*function/g;
var TIMER_INIT = /M\.mod_quiz\.timer\.init\(\s*Y\s*,\s*(-?\d+(?:\.\d+)?)\s*,/;
var STRINGS = /^\s*M\.str\s*=\s*(\{.*\});\s*$/m;
var inlineScripts = (doc) => Array.from(doc.scripts).filter((s) => !s.src).map((s) => s.textContent || "");
var analyse = (doc) => {
  const text = inlineScripts(doc).join("\n");
  const result = { ok: true, reason: "", amd: [], timeleft: null, strings: null };
  const refuse = (reason) => {
    if (result.ok) {
      result.ok = false;
      result.reason = reason;
    }
  };
  for (const match of text.matchAll(AMD_CALL)) {
    const [, , module, fn, rawArgs] = match;
    if (RERUN_AMD.test(module)) {
      try {
        result.amd.push({ module, fn, args: JSON.parse(`[${rawArgs}]`) });
      } catch {
        refuse(`arguments of ${module}`);
      }
    }
  }
  const mentioned = [];
  for (const match of text.matchAll(REQUIRE_DEPS)) {
    for (const name of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
      mentioned.push(name[1]);
    }
  }
  for (const match of text.matchAll(LMS_IMPORT)) {
    mentioned.push(match[1]);
  }
  let questionModules = 0;
  for (const module of mentioned) {
    if (RERUN_AMD.test(module)) {
      questionModules++;
    } else if (!FRAME_AMD.test(module)) {
      refuse(`module ${module}`);
    }
  }
  if (questionModules !== result.amd.length) {
    refuse("question JS in a form this engine cannot start again");
  }
  for (const match of text.matchAll(YUI_USE)) {
    for (const name of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
      if (!KNOWN_YUI.has(name[1])) {
        refuse(`yui ${name[1]}`);
      }
    }
  }
  const timer = TIMER_INIT.exec(text);
  result.timeleft = timer ? Number(timer[1]) : null;
  const strings = STRINGS.exec(text);
  if (strings) {
    try {
      result.strings = JSON.parse(strings[1]);
    } catch {
      result.strings = null;
    }
  }
  if (doc.getElementById(FORM_ID)?.querySelector(HEAVY_CONTENT)) {
    refuse("editor or file picker in the form");
  }
  return result;
};
var sameAttempt = (url) => {
  const here = new URL(window.location.href);
  return url.origin === here.origin && url.pathname === here.pathname && url.searchParams.get("attempt") === here.searchParams.get("attempt");
};
var scrollingElement = () => {
  const page = document.getElementById("page");
  if (page && page.scrollHeight > page.clientHeight && getComputedStyle(page).overflowY.indexOf("hidden") === -1) {
    return page;
  }
  return document.scrollingElement || document.documentElement;
};
var loadAmd = (module) => new Promise((resolve, reject) => W.require([module], resolve, reject));
var createPager = (hooks) => {
  const form = document.getElementById(FORM_ID);
  if (!form || document.body.id !== BODY_ID || !window.fetch || !window.DOMParser || typeof W.require !== "function") {
    return null;
  }
  const here = analyse(document);
  if (!here.ok) {
    console.info(`[ntt quiz pager] normal navigation on this page: ${here.reason}`);
    return null;
  }
  let busy = false;
  let disposed = false;
  let leaving = false;
  const navBlock = () => document.querySelector("#mod_quiz_navblock .qn_buttons");
  const autosave = () => W.M?.mod_quiz?.autosave;
  const pauseAutosave = () => {
    const a = autosave();
    if (!a) {
      return;
    }
    a.cancel_delay?.();
    try {
      a.save_transaction?.abort?.();
    } catch {
    }
    a.save_transaction = null;
    a.delay_timer = true;
  };
  const resumeAutosave = (clean) => {
    const a = autosave();
    if (!a) {
      return;
    }
    a.delay_timer = null;
    if (clean) {
      a.dirty = false;
      a.save_hidden_field_values?.();
    } else {
      a.start_save_timer_if_necessary?.();
    }
  };
  const initFlags = () => {
    const flags = W.M?.core_question_flags;
    const Y = W.Y;
    if (!flags?.flagattributes || !Y) {
      return;
    }
    const delegate = Y.delegate;
    Y.delegate = () => ({ detach() {
    } });
    try {
      flags.init(Y, flags.actionurl, flags.flagattributes);
    } finally {
      Y.delegate = delegate;
    }
  };
  const markSubmitted = () => {
    form.dataset.formSubmitted = "true";
  };
  const hardNavigate = (href) => {
    leaving = true;
    markSubmitted();
    window.location.assign(href);
  };
  const showServerPage = (html) => {
    markSubmitted();
    document.open();
    document.write(html);
    document.close();
  };
  const buildBody = (submitter, page) => {
    let data;
    try {
      data = new FormData(form, submitter);
    } catch {
      data = new FormData(form);
      const name = submitter?.getAttribute("name");
      if (name) {
        data.append(name, submitter.value);
      }
    }
    if (page !== null) {
      data.delete("next");
      data.delete("previous");
      data.set("thispage", String(page));
    }
    return data;
  };
  const apply = (doc, plan, modules, url, hash, push) => {
    const newForm = doc.getElementById(FORM_ID);
    const newButtons = doc.querySelector("#mod_quiz_navblock .qn_buttons");
    const oldButtons = navBlock();
    form.replaceChildren(...Array.from(newForm.childNodes).map((node) => document.adoptNode(node)));
    form.setAttribute("action", newForm.getAttribute("action") || form.getAttribute("action") || "");
    form.dataset.formDirty = "false";
    form.dataset.formSubmitted = "false";
    if (oldButtons && newButtons) {
      oldButtons.replaceChildren(...Array.from(newButtons.childNodes).map((node) => document.adoptNode(node)));
    }
    form.querySelectorAll(".questionflagsavebutton").forEach((node) => node.remove());
    initFlags();
    if (plan.strings && W.M?.str) {
      for (const [component, strings] of Object.entries(plan.strings)) {
        W.M.str[component] = { ...W.M.str[component] || {}, ...strings };
      }
    }
    for (const call of plan.amd) {
      modules.get(call.module)?.[call.fn]?.(...call.args);
    }
    document.title = doc.title;
    if (plan.timeleft !== null) {
      W.M?.mod_quiz?.timer?.updateEndTime?.(plan.timeleft);
    }
    resumeAutosave(true);
    const state = { nttQuiz: true };
    if (push) {
      window.history.pushState(state, "", url.pathname + url.search + hash);
    } else {
      window.history.replaceState(state, "", url.pathname + url.search + hash);
    }
    const target = hash.startsWith("#question-") ? document.getElementById(hash.slice(1)) : null;
    if (target) {
      target.scrollIntoView({ behavior: "instant", block: "start" });
    } else {
      scrollingElement().scrollTo({ top: 0, behavior: "instant" });
    }
    document.getElementById("maincontent")?.focus({ preventScroll: true });
    W.require(["core_filters/events"], (events) => events.notifyFilterContentUpdated(form), () => void 0);
    hooks.announce(doc.title);
  };
  const go = async (submitter, page, push) => {
    leaving = false;
    const timer = window.setTimeout(() => hooks.slow(true), SLOW_AFTER);
    try {
      await change(submitter, page, push);
    } finally {
      window.clearTimeout(timer);
      if (!leaving) {
        hooks.slow(false);
      }
    }
  };
  const change = async (submitter, page, push) => {
    busy = true;
    form.setAttribute("aria-busy", "true");
    pauseAutosave();
    hooks.fail(false);
    let response;
    const hash = new URL(form.action, window.location.href).hash;
    try {
      const action = new URL(form.action, window.location.href);
      action.hash = "";
      response = await fetch(action.href, { method: "POST", body: buildBody(submitter, page), credentials: "same-origin" });
    } catch {
      resumeAutosave(false);
      form.removeAttribute("aria-busy");
      busy = false;
      hooks.fail(true);
      return;
    }
    const url = new URL(response.url);
    try {
      const html = await response.text();
      if (!sameAttempt(url)) {
        if (response.redirected) {
          hardNavigate(url.href);
        } else {
          showServerPage(html);
        }
        return;
      }
      const doc = new DOMParser().parseFromString(html, "text/html");
      const plan = analyse(doc);
      const knownScripts = new Set(Array.from(document.scripts).map((s) => s.src).filter(Boolean));
      const knownStyles = new Set(Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.href));
      const extra = Array.from(doc.scripts).some((s) => s.src && !knownScripts.has(s.src)) || Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).some((l) => !knownStyles.has(l.href));
      if (!plan.ok || extra || !doc.getElementById(FORM_ID) || navBlock() && !doc.querySelector("#mod_quiz_navblock .qn_buttons")) {
        console.info(`[ntt quiz pager] normal navigation to the next page: ${plan.reason || (extra ? "new script or stylesheet" : "page layout")}`);
        hardNavigate(url.href);
        return;
      }
      const modules = /* @__PURE__ */ new Map();
      await Promise.all(plan.amd.map(async (call) => {
        if (!modules.has(call.module)) {
          modules.set(call.module, await loadAmd(call.module));
        }
      }));
      if (disposed) {
        return;
      }
      apply(doc, plan, modules, url, hash, push);
    } catch {
      hardNavigate(url.href);
      return;
    }
    form.removeAttribute("aria-busy");
    busy = false;
  };
  const onSubmit = (event) => {
    const submitter = event.submitter;
    if (event.target !== form || event.defaultPrevented || !submitter || !NAV_BUTTONS.has(submitter.id)) {
      return;
    }
    if (form.querySelector(HEAVY_CONTENT)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!busy) {
      void go(submitter, null, true);
    }
  };
  const onPopState = (event) => {
    if (!event.state?.nttQuiz || busy) {
      return;
    }
    const page = Number(new URL(window.location.href).searchParams.get("page") || 0);
    void go(null, page, false);
  };
  document.addEventListener("submit", onSubmit, true);
  window.addEventListener("popstate", onPopState);
  window.history.replaceState({ ...window.history.state || {}, nttQuiz: true }, "");
  return () => {
    disposed = true;
    document.removeEventListener("submit", onSubmit, true);
    window.removeEventListener("popstate", onPopState);
  };
};

// src/QuizPager.tsx
import { Fragment, jsxDEV } from "react/jsx-dev-runtime";
var setConnectionError = (visible) => {
  const box = document.getElementById("connection-error");
  if (box) {
    box.style.display = visible ? "block" : "none";
  }
};
function QuizPager() {
  const [announcement, setAnnouncement] = useState("");
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const dispose = createPager({ announce: setAnnouncement, fail: setFailed, slow: setSlow });
    return () => dispose?.();
  }, []);
  useEffect(() => {
    setConnectionError(failed);
    return () => setConnectionError(false);
  }, [failed]);
  return /* @__PURE__ */ jsxDEV(Fragment, { children: [
    /* @__PURE__ */ jsxDEV("div", { className: "visually-hidden", role: "status", "aria-live": "polite", "aria-atomic": "true", children: announcement }, void 0, false, {
      fileName: "src/QuizPager.tsx",
      lineNumber: 50,
      columnNumber: 13
    }, this),
    slow && createPortal(/* @__PURE__ */ jsxDEV("div", { className: "ntt-nav-progress", "aria-hidden": "true" }, void 0, false, {
      fileName: "src/QuizPager.tsx",
      lineNumber: 53,
      columnNumber: 35
    }, this), document.body)
  ] }, void 0, true, {
    fileName: "src/QuizPager.tsx",
    lineNumber: 49,
    columnNumber: 9
  }, this);
}
export {
  QuizPager as default
};
/**
 * In-place page switching for the quiz attempt (no full page reload, no loading flash).
 *
 * Moodle changes quiz page by POSTing #responseform to processattempt.php, which saves the answers and redirects to
 * attempt.php?page=N. The browser then throws the whole document away: navbar, course index, drawers and secondary
 * navigation are rebuilt (blank frame, placeholders, tabs popping in, greyed "Next page" button).
 *
 * This engine keeps the document and runs the same request in the background:
 *  1. it catches the submit of Next / Previous / the question-number links (capture phase, before Moodle's handlers),
 *  2. POSTs the unchanged form to the unchanged processattempt.php with fetch (the server still saves the answers and
 *     still decides where to go),
 *  3. when the redirect lands on attempt.php of the same attempt it replaces only what differs between two pages
 *     (the children of #responseform and the question buttons of the navigation block), re-runs the question JS of the
 *     new page, and pushes the new URL.
 * Nothing is shown while the request runs; the old page stays as it is until the new one is ready. Only when the server
 * needs more than 0.7 s a thin progress bar appears at the top (hooks.slow): no skeleton, nothing greyed or disabled.
 *
 * Whenever something is not understood the engine does the ordinary thing instead, so the student never loses answers:
 *  - the page being left or the page received uses an editor, file manager, drag and drop or any JS this engine does not
 *    know how to start again -> normal submit / normal navigation,
 *  - the answer is not attempt.php of the same attempt (summary, review, time is up, session ended, error) -> normal
 *    navigation to where the server sent us (or the server's own page when it did not redirect),
 *  - anything throws while the new page is applied -> normal navigation to the new page (answers are already saved),
 *  - the network request itself fails -> stay on the page with the answers still in the form, show Moodle's own
 *    "connection error" message and let the student press the button again.
 *
 * Timer, autosave and the form element are kept; only the pieces that Moodle stops on submit (autosave) are paused and
 * resumed around the request.
 *
 * @module theme_ntt/quizPagerEngine
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
/**
 * Quiz attempt: change page without the page-load flash.
 *
 * Lifecycle (React owns when this runs, quizPagerEngine.ts owns what it does):
 *  - mount:   the engine attaches to #responseform (only on mod/quiz/attempt.php, only when the page uses nothing
 *             the engine cannot restart), nothing is rendered for sighted users;
 *  - update:  every page change is announced to screen readers through the live region below, a failed request
 *             switches Moodle's own "connection error" message on (the answers stay in the form), and a server that
 *             needs more than 0.7 s shows a thin progress bar at the top (nothing else: no skeleton, nothing disabled);
 *  - unmount: listeners are removed and the message is hidden again.
 *
 * Without this script quiz pages change the usual way (full reload).
 *
 * @module theme_ntt/QuizPager
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
//# sourceMappingURL=QuizPager.dev.js.map
