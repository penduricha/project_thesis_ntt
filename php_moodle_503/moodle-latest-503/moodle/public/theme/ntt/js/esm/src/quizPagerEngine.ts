// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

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

type Hooks = {
    /** Text for the screen reader live region (the new page title). */
    announce: (text: string) => void;
    /** Show or hide Moodle's "connection error" message. */
    fail: (failed: boolean) => void;
    /** True while the server is slow to answer (a thin progress bar only: no skeleton, nothing is greyed or disabled). */
    slow: (slow: boolean) => void;
};

type AmdCall = {module: string; fn: string; args: unknown[]};

type Analysis = {
    ok: boolean;
    reason: string;
    /** Question JS (qtype_*, qbehaviour_*, core_question/*) to run again for the new nodes. */
    amd: AmdCall[];
    /** Seconds left according to the server, when the quiz has a time limit. */
    timeleft: number | null;
    /** M.str additions of the new page. */
    strings: Record<string, Record<string, string>> | null;
};

const W = window as any;

const FORM_ID = 'responseform';
const BODY_ID = 'page-mod-quiz-attempt';
const NAV_BUTTONS = new Set(['mod_quiz-next-nav', 'mod_quiz-prev-nav']);
/** A page change that answers faster than this shows nothing at all; slower ones get the thin progress bar. */
const SLOW_AFTER = 700;
// Nodes that mean "this question needs an editor or an uploader": the engine does not drive those.
const HEAVY_CONTENT = '[contenteditable="true"], .tox, .editor_atto, .filemanager, .filepicker';
// YUI modules that attempt.php always loads and that this engine knows how to keep running.
const KNOWN_YUI = new Set(['moodle-mod_quiz-autosave', 'core_question_flags', 'mod_quiz']);
// AMD modules emitted for the questions themselves: started again for every new page.
const RERUN_AMD = /^(?:(?:qtype_|qbehaviour_)[a-z0-9_]+|core_question)\/[\w-]+$/;
// AMD modules of the page frame (drawers, navbar, messages, filters, ...): already running, never started twice.
// Anything else (editor_*, tiny_*, atto_*, repository_*, quizaccess_*, mod_*, ...) is not understood: native navigation.
const FRAME_AMD = /^(?:jquery|(?:core|core_[a-z0-9_]+|block_[a-z0-9_]+|theme_[a-z0-9_]+|filter_[a-z0-9_]+|media_[a-z0-9_]+|message_[a-z0-9_]+|tool_[a-z0-9_]+|local_[a-z0-9_]+|report_[a-z0-9_]+|format_[a-z0-9_]+|ai[a-z]*_[a-z0-9_]+)\/[\w\/!:.-]+)$/;

// M.util.js_pending('x'); require(['module'], function(amd) {amd.fn(ARGS); M.util.js_complete('x');});
const AMD_CALL = /M\.util\.js_pending\('([^']+)'\);\s*require\(\['([^']+)'\],\s*function\(amd\)\s*\{\s*amd\.([A-Za-z0-9_]+)\(([\s\S]*?)\);\s*M\.util\.js_complete\('\1'\);\s*\}\);/g;
// Every module named in a require([...]) of the page, whatever the shape of the call (js_call_amd or js_amd_inline),
// and every ES module of the LMS import map.
const REQUIRE_DEPS = /\brequire\(\s*\[([^\]]*)\]/g;
const LMS_IMPORT = /["']@moodle\/lms\/([a-z0-9_]+\/[\w\/.-]+)["']/g;
const YUI_USE = /Y\.use\(((?:\s*(?:'[^']*'|"[^"]*")\s*,)+)\s*function/g;
const TIMER_INIT = /M\.mod_quiz\.timer\.init\(\s*Y\s*,\s*(-?\d+(?:\.\d+)?)\s*,/;
const STRINGS = /^\s*M\.str\s*=\s*(\{.*\});\s*$/m;

const inlineScripts = (doc: Document): string[] =>
    Array.from(doc.scripts).filter(s => !s.src).map(s => s.textContent || '');

/** Reads the end-of-page JS that Moodle generated and says whether this engine can take over that page. */
export const analyse = (doc: Document): Analysis => {
    const text = inlineScripts(doc).join('\n');
    const result: Analysis = {ok: true, reason: '', amd: [], timeleft: null, strings: null};
    const refuse = (reason: string) => {
        if (result.ok) {
            result.ok = false;
            result.reason = reason;
        }
    };

    // Question JS that can be started again from its recorded arguments.
    for (const match of text.matchAll(AMD_CALL)) {
        const [, , module, fn, rawArgs] = match;
        if (RERUN_AMD.test(module)) {
            try {
                result.amd.push({module, fn, args: JSON.parse(`[${rawArgs}]`)});
            } catch {
                refuse(`arguments of ${module}`);
            }
        }
    }
    // Everything the page loads, in any shape of call: frame modules are fine, question modules must all have been
    // understood above, the rest (editors, file pickers, access rules, ...) is not driven by this engine.
    const mentioned: string[] = [];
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
        refuse('question JS in a form this engine cannot start again');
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
        refuse('editor or file picker in the form');
    }
    return result;
};

const sameAttempt = (url: URL): boolean => {
    const here = new URL(window.location.href);
    return url.origin === here.origin
        && url.pathname === here.pathname
        && url.searchParams.get('attempt') === here.searchParams.get('attempt');
};

const scrollingElement = (): Element => {
    const page = document.getElementById('page');
    if (page && page.scrollHeight > page.clientHeight && getComputedStyle(page).overflowY.indexOf('hidden') === -1) {
        return page;
    }
    return document.scrollingElement || document.documentElement;
};

const loadAmd = (module: string) => new Promise<any>((resolve, reject) => W.require([module], resolve, reject));

export const createPager = (hooks: Hooks): (() => void) | null => {
    const form = document.getElementById(FORM_ID) as HTMLFormElement | null;
    if (!form || document.body.id !== BODY_ID || !window.fetch || !window.DOMParser || typeof W.require !== 'function') {
        return null;
    }
    const here = analyse(document);
    if (!here.ok) {
        // This page uses something we do not drive (editor, drag and drop, ...): leave Moodle alone.
        console.info(`[ntt quiz pager] normal navigation on this page: ${here.reason}`);
        return null;
    }

    let busy = false;
    let disposed = false;
    let leaving = false; // Handing over to a normal page load: the bar stays until the browser replaces the page.
    const navBlock = () => document.querySelector<HTMLElement>('#mod_quiz_navblock .qn_buttons');

    // --- Autosave: Moodle stops it for good on submit; here it only pauses while the request is running. -----------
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
            // Nothing to abort.
        }
        a.save_transaction = null;
        a.delay_timer = true; // Same marker Moodle's own stop_autosaving uses: no new timer while we wait.
    };
    const resumeAutosave = (clean: boolean) => {
        const a = autosave();
        if (!a) {
            return;
        }
        a.delay_timer = null;
        if (clean) {
            a.dirty = false;
            a.save_hidden_field_values?.(); // The new page's hidden fields are the new baseline, not "changes".
        } else {
            a.start_save_timer_if_necessary?.();
        }
    };

    // --- Flags: Moodle turns each flag checkbox into a toggle on init; same code, without its page-wide listeners. ---
    const initFlags = () => {
        const flags = W.M?.core_question_flags;
        const Y = W.Y;
        if (!flags?.flagattributes || !Y) {
            return;
        }
        const delegate = Y.delegate;
        Y.delegate = () => ({detach() {}});
        try {
            flags.init(Y, flags.actionurl, flags.flagattributes);
        } finally {
            Y.delegate = delegate;
        }
    };

    // The answers are already saved by the request that just finished: same as a normal submit, so core_form/changechecker
    // must not ask "leave this page?" when we hand over to a normal navigation.
    const markSubmitted = () => {
        form.dataset.formSubmitted = 'true';
    };

    const hardNavigate = (href: string) => {
        leaving = true;
        markSubmitted();
        window.location.assign(href);
    };

    const showServerPage = (html: string) => {
        markSubmitted();
        document.open();
        document.write(html);
        document.close();
    };

    const buildBody = (submitter: HTMLElement | null, page: number | null): FormData => {
        let data: FormData;
        try {
            data = new FormData(form, submitter as HTMLElement | null);
        } catch {
            data = new FormData(form);
            const name = submitter?.getAttribute('name');
            if (name) {
                data.append(name, (submitter as HTMLInputElement).value);
            }
        }
        if (page !== null) {
            // Same thing Moodle's own question-number links do: no next/previous, thispage = target page.
            data.delete('next');
            data.delete('previous');
            data.set('thispage', String(page));
        }
        return data;
    };

    /** Everything that makes the new page the current one. Runs in one synchronous block: one paint. */
    const apply = (doc: Document, plan: Analysis, modules: Map<string, any>, url: URL, hash: string, push: boolean) => {
        const newForm = doc.getElementById(FORM_ID) as HTMLFormElement;
        const newButtons = doc.querySelector('#mod_quiz_navblock .qn_buttons');
        const oldButtons = navBlock();

        form.replaceChildren(...Array.from(newForm.childNodes).map(node => document.adoptNode(node)));
        form.setAttribute('action', newForm.getAttribute('action') || form.getAttribute('action') || '');
        // The new page starts clean for core_form/changechecker (no "leave page?" warning) and the repeat-submit guard.
        form.dataset.formDirty = 'false';
        form.dataset.formSubmitted = 'false';
        if (oldButtons && newButtons) {
            oldButtons.replaceChildren(...Array.from(newButtons.childNodes).map(node => document.adoptNode(node)));
        }
        form.querySelectorAll('.questionflagsavebutton').forEach(node => node.remove());
        initFlags();

        if (plan.strings && W.M?.str) {
            for (const [component, strings] of Object.entries(plan.strings)) {
                W.M.str[component] = {...(W.M.str[component] || {}), ...strings};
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

        const state = {nttQuiz: true};
        if (push) {
            window.history.pushState(state, '', url.pathname + url.search + hash);
        } else {
            window.history.replaceState(state, '', url.pathname + url.search + hash);
        }

        // Same place a new page would start: the top, or the question the student asked for.
        const target = hash.startsWith('#question-') ? document.getElementById(hash.slice(1)) : null;
        // 'instant': the theme sets scroll-behavior: smooth, a new page would not glide to its top.
        if (target) {
            target.scrollIntoView({behavior: 'instant' as ScrollBehavior, block: 'start'});
        } else {
            scrollingElement().scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
        }
        document.getElementById('maincontent')?.focus({preventScroll: true});

        W.require(['core_filters/events'], (events: any) => events.notifyFilterContentUpdated(form), () => undefined);
        hooks.announce(doc.title);
    };

    const go = async (submitter: HTMLElement | null, page: number | null, push: boolean) => {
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

    const change = async (submitter: HTMLElement | null, page: number | null, push: boolean) => {
        busy = true;
        form.setAttribute('aria-busy', 'true');
        pauseAutosave();
        hooks.fail(false);

        let response: Response;
        const hash = new URL(form.action, window.location.href).hash;
        try {
            const action = new URL(form.action, window.location.href);
            action.hash = '';
            response = await fetch(action.href, {method: 'POST', body: buildBody(submitter, page), credentials: 'same-origin'});
        } catch {
            // The request never completed: the answers are still in the form, nothing was left.
            resumeAutosave(false);
            form.removeAttribute('aria-busy');
            busy = false;
            hooks.fail(true);
            return;
        }

        const url = new URL(response.url);
        try {
            const html = await response.text();
            if (!sameAttempt(url)) {
                if (response.redirected) {
                    hardNavigate(url.href); // summary, review, login, ...: where the server sent us.
                } else {
                    showServerPage(html); // An error page of processattempt.php itself: show exactly that.
                }
                return;
            }

            const doc = new DOMParser().parseFromString(html, 'text/html');
            const plan = analyse(doc);
            const knownScripts = new Set(Array.from(document.scripts).map(s => s.src).filter(Boolean));
            const knownStyles = new Set(Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map(l => l.href));
            const extra = Array.from(doc.scripts).some(s => s.src && !knownScripts.has(s.src))
                || Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).some(l => !knownStyles.has(l.href));
            if (!plan.ok || extra || !doc.getElementById(FORM_ID) || (navBlock() && !doc.querySelector('#mod_quiz_navblock .qn_buttons'))) {
                console.info(`[ntt quiz pager] normal navigation to the next page: ${plan.reason || (extra ? 'new script or stylesheet' : 'page layout')}`);
                hardNavigate(url.href);
                return;
            }

            // Load what the new questions need first, so starting them is synchronous with the swap.
            const modules = new Map<string, any>();
            await Promise.all(plan.amd.map(async call => {
                if (!modules.has(call.module)) {
                    modules.set(call.module, await loadAmd(call.module));
                }
            }));
            if (disposed) {
                return;
            }
            apply(doc, plan, modules, url, hash, push);
        } catch {
            hardNavigate(url.href); // Saved on the server already; show the new page the ordinary way.
            return;
        }
        form.removeAttribute('aria-busy');
        busy = false;
    };

    // --- Events ---------------------------------------------------------------------------------------------------
    const onSubmit = (event: SubmitEvent) => {
        const submitter = event.submitter as HTMLElement | null;
        if (event.target !== form || event.defaultPrevented || !submitter || !NAV_BUTTONS.has(submitter.id)) {
            return; // Check/redo buttons, time-up submit, finish: Moodle's normal submit.
        }
        if (form.querySelector(HEAVY_CONTENT)) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation(); // Moodle's handlers would stop the timer and autosave for good.
        if (!busy) {
            void go(submitter, null, true);
        }
        // Moodle's question-number handler temporarily clears `name` on the Next input before clicking it.
        // A normal page load replaces that input; if this fetch fails (or another click arrives while busy), the
        // form stays mounted. Restore it after go() has synchronously captured FormData so retry/next navigation works.
        if (submitter.id === 'mod_quiz-next-nav' && submitter.getAttribute('name') === '') {
            submitter.setAttribute('name', 'next');
        }
    };

    const onPopState = (event: PopStateEvent) => {
        if (!event.state?.nttQuiz || busy) {
            return;
        }
        // Back/Forward between pages of this attempt: same as pressing a question number, so the page is saved first.
        const page = Number(new URL(window.location.href).searchParams.get('page') || 0);
        void go(null, page, false);
    };

    document.addEventListener('submit', onSubmit, true);
    window.addEventListener('popstate', onPopState);
    window.history.replaceState({...(window.history.state || {}), nttQuiz: true}, '');

    return () => {
        disposed = true;
        document.removeEventListener('submit', onSubmit, true);
        window.removeEventListener('popstate', onPopState);
    };
};
