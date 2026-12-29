// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's agent map pill, rows and a subagent's details as the Claude Code panel's new look draws
 * them, for test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/claude-map-look.js, on the
 * background profile of lib/t7-bg-kit.js): a background subagent that made three tool calls, one of which failed, and
 * handed back a report; and a Monitor and a command left running in the background. In a dark, a light and a high
 * contrast theme:
 *   - the pill's hover text is the panel's sentence alone, "Background tasks are running · Click to open the agent
 *     map", with no line of the pill's own words before it, and its name the whole line;
 *   - this conversation's row says "Main agent", the model and the context on one line, cut short at its edge;
 *   - both background tasks' rows say "shell", and the Monitor's details "$ tail -f app.log";
 *   - the subagent's details: "Finished" in the strong ink (--cc-ink-strong) and a semibold weight, the report as the
 *     text of a reply in two paragraphs and not in a code box, the prompt shut, and its tool calls Bash, Search tools
 *     and Send report, each after a 7px dot, the success green (--cc-success-mark) for the done ones and the error
 *     mark (--cc-error-mark) with the word Failed for the failed one; "background" on its second line;
 *   - a foreground subagent's details: "foreground" on its second line, its Read by its file's name in the link
 *     colour, and its other calls ending Not run, Declined, Blocked, Not delivered and Withheld, each a pill, the
 *     blocked and undelivered ones after a dot of the warning mark (--cc-warning-mark), the others after a ring.
 * In the dark theme, the chat's group narrowed so that its page is 262px wide: the narrow box lifts the pill after the
 * model's name ('agents-up') or squeezes it to its diagram mark, its dot and its count ('agents'). Last, with an update
 * every 16 ms as a streaming turn posts them, a press held 100 ms on a running command's count of more lines and Open
 * in editor, on the pill's words and on the back arrow and Close of a running subagent's details each clicks what it is
 * on (lib/press-while-streaming.js). The layout, the theme and the tab are put back as they were.
 */
const MAP_DIALOG = require('./map-dialog');
const STREAMING = require('./press-while-streaming');
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { widthTo } = require('./editor-room');
const { RUN } = require('../helper/stand-in-turns/claude-map-look');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']];
const TIP = 'Background tasks are running · Click to open the agent map';
const NARROW = 262;

/* In the page: the pill, the footer's fitting, and what the map shows. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const ink = (v, prop = 'color') => {
    const p = document.createElement('span');
    p.style[prop] = v;
    document.body.append(p);
    const got = getComputedStyle(p)[prop];
    p.remove();
    return got;
  };
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, width: b.width, height: b.height }; };
  const bg = document.getElementById('background');
  const sum = bg ? bg.querySelector('summary') : null;
  const tools = document.getElementById('tools');
  const mark = sum ? sum.querySelector('.bg-mark') : null;
  const rest = sum ? sum.querySelector('[data-pill-rest]') : null;
  const model = tools ? tools.querySelector('.model-pill') : null;
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const main = dlg ? dlg.querySelector('.map-card.map-main') : null;
  const mainMeta = main ? main.querySelector(':scope > .map-meta') : null;
  const ms = mainMeta ? getComputedStyle(mainMeta) : null;
  const rows = dlg ? [...dlg.querySelectorAll('.map-card.map-row')].map((c) => {
    const first = c.querySelector('.map-nums > .map-part'), second = c.querySelector('.map-nums > .map-part:nth-child(2)');
    return { name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta:not(.map-nums)')), line: box(c.querySelector('.map-line')),
      time: box(first), tokens: box(second), second: box(c.querySelector('.map-meta:not(.map-nums)')) };
  }) : [];
  const sub = dlg ? dlg.querySelector('.map-sub:not(.map-me-detail):not(.map-task-detail)') : null;
  const state = sub ? sub.querySelector(':scope > .map-meta .map-state') : null;
  const report = sub ? sub.querySelector(':scope > .map-report') : null;
  const prompt = sub ? [...sub.querySelectorAll(':scope > details.map-sub-fold')].find((d) => /^Prompt/.test(text(d.querySelector('summary')))) : null;
  const calls = sub ? [...sub.querySelectorAll('.map-calls > li')].map((li) => {
    const dot = li.querySelector('.map-tool-dot');
    const ds = dot ? getComputedStyle(dot) : null;
    const pill = li.querySelector('.map-tool-end'), ps = pill ? getComputedStyle(pill) : null;
    const file = li.querySelector('a.map-tool-file');
    return { end: li.dataset.end, name: text(li.querySelector('.map-tool-name')), sum: text(li.querySelector('.map-tool-sum')), said: text(pill),
      file: file ? { path: file.dataset.path || '', color: getComputedStyle(file).color } : null,
      pill: ps ? { radius: parseFloat(ps.borderTopLeftRadius), fill: ps.backgroundColor, weight: ps.fontWeight } : null,
      dot: ds ? { w: parseFloat(ds.width), h: parseFloat(ds.height), fill: ds.backgroundColor, ring: ds.boxShadow } : null };
  }) : [];
  const task = dlg ? dlg.querySelector('.map-task-detail') : null;
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return {
    theme: t === 'high-contrast' ? 'hc' : t, width: innerWidth,
    shown: !!bg && !bg.hidden, open: !!bg && !bg.hidden && bg.open, label: text(sum), title: sum ? sum.title : '', name: sum ? sum.getAttribute('aria-label') || '' : '',
    lowered: tools ? tools.dataset.lowered || '' : '', fit: tools ? tools.dataset.fit || '' : '', squeeze: tools ? tools.dataset.squeeze || '' : '',
    pill: box(bg), model: box(model), mark: mark ? { shown: getComputedStyle(mark).display !== 'none', ...box(mark) } : null,
    rest: rest ? { text: rest.textContent, shown: getComputedStyle(rest).display !== 'none' } : null,
    view: dlg ? (sub ? 'sub' : task ? 'task' : 'list') : '',
    main: mainMeta ? { text: text(mainMeta), white: ms.whiteSpace, overflow: ms.textOverflow, height: mainMeta.getBoundingClientRect().height, line: parseFloat(ms.lineHeight) || parseFloat(ms.fontSize) * 1.4 } : null,
    rows, taskCmd: task ? text(task.querySelector('.map-cmdline')) : '', taskFacts: task ? text(task.querySelector(':scope > .map-meta')) : '',
    state: state ? { text: text(state), color: getComputedStyle(state).color, weight: getComputedStyle(state).fontWeight } : null,
    kindLine: sub ? text(sub.querySelectorAll(':scope > .map-meta')[1] || null) : '',
    report: report ? { paras: report.querySelectorAll('p').length, font: getComputedStyle(report).fontFamily, pre: !!sub.querySelector(':scope > pre.map-full') } : null,
    promptOpen: prompt ? prompt.open : null, calls,
    strong: ink('var(--cc-ink-strong)'), success: ink('var(--cc-success-mark)', 'backgroundColor'), error: ink('var(--cc-error-mark)', 'backgroundColor'),
    warning: ink('var(--cc-warning-mark)', 'backgroundColor'), dialogQuiet: ink('var(--cc-dialog-quiet)'),
    /* A link in a dialog of a dark theme is lit to a lightness of .76 at least, as the panel's new look draws it. */
    linkInk: ink(document.body.classList.contains('vscode-dark') && !document.body.classList.contains('vscode-high-contrast')
      ? 'oklab(from var(--cm-link, var(--vscode-textLink-foreground)) max(l, .76) a b / 1)' : 'var(--vscode-textLink-foreground)'),
    status: document.body.dataset.status || '', log: text(document.getElementById('log')).slice(-300),
  };
}

/* In the page: the baselines of the title and the time in the map's row named `full`, each read as the bottom of an
   empty inline block briefly placed on the words' baseline. */
function levels(full) {
  const c = [...document.querySelectorAll('#background .map-card.map-row')].find((x) => (x.querySelector('.map-name') || {}).dataset?.full === full);
  const at = (e) => {
    if (!e) return null;
    const m = document.createElement('span');
    m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    e.prepend(m);
    const y = m.getBoundingClientRect().bottom;
    m.remove();
    return y;
  };
  return c ? { name: at(c.querySelector('.map-name')), time: at(c.querySelector('.map-nums > .map-part')) } : null;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
  await theme(THEMES[0][1]);
  const c = await kit.conversation(t, 'map-look');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = async (ok, ms = 20000) => (await until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200)) || null;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  /* The map's list, once each background task's row says how long it has run: under a second it says nothing, as the
     panel's does. */
  const openMap = async () => { await MAP_DIALOG.open(c.f); return when((r) => r.open && r.view === 'list' && r.rows.length >= 3 && r.rows.filter((x) => [RUN.watch.description, RUN.command.description].includes(x.name)).every((x) => !!x.time)); };
  const back = async () => { await c.f.click('#background .map-back'); return when((r) => r.view === 'list'); };
  const closeMap = async () => { await c.f.click('#background .map-close').catch(() => {}); await when((r) => !r.open, 10000); };
  const row = (r, name) => r.rows.find((x) => x.name === name) || null;
  /* Sets the chat's group to the share of the editor area that leaves its page about `px` wide, with an empty group
     beside it, and reads once the layout under the page settles (lib/editor-room.js). */
  const sizeTo = async (px) => (await widthTo({ page, call, until }, () => c.f, px, { most: 0.8, least: 0.1, tries: 6,
    hit: (w) => Math.abs(w - px) <= 2 })).width;
  try {
    check(await c.send('[turn:claude-map-look] List the expense files, then watch the log and wait in the background.'), 'the message goes to the stand-in program', await now());
    const left = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && r.shown && r.label === '2 tasks', 60000);
    check(!!left, 'the turn ends with its subagent finished and a Monitor and a command left in the background: the pill says "2 tasks"', left || await now());

    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const p = await when((r) => r.theme === tag && r.shown && r.label === '2 tasks');
      check(!!p && p.title === TIP, `${tag}: the pill's hover text is "${TIP}" alone, without its own words`, p && p.title);
      check(!!p && p.name === `2 tasks · ${TIP}`, `${tag}: its name is the whole line`, p && p.name);
      check(!!p && !!p.mark && !p.mark.shown && !!p.rest && p.rest.shown && p.rest.text === ' tasks', `${tag}: on a wide page the pill shows its full words, with no mark`, p && { mark: p.mark, rest: p.rest });

      const m = p ? await openMap() : null;
      check(!!m && !!m.main && m.main.white === 'nowrap' && m.main.overflow === 'ellipsis' && m.main.height <= m.main.line + 0.5 && /^Main agent · .+ · [\d.]+k? tokens in context$/.test(m.main.text),
        `${tag}: this conversation's row says Main agent, the model and the context on one line, cut short at its edge`, m && m.main);
      const watch = m && row(m, RUN.watch.description), cmd = m && row(m, RUN.command.description), agent = m && row(m, RUN.agent.description);
      check(!!watch && watch.meta === 'shell' && !!cmd && cmd.meta === 'shell', `${tag}: the Monitor's row and the command's both say "shell", as the panel counts a Monitor that runs a script`, m && m.rows);
      check(!!agent && agent.meta === 'Finished', `${tag}: the subagent's row says "Finished"`, agent);
      /* Level with the title: the time's words sit on the title's baseline (the two use different font sizes, so the
         tops of their boxes differ), and its box ends above the second line's top. */
      const lv = watch ? await c.f.evaluate(levels, RUN.watch.description) : null;
      check(!!watch && !!watch.time && !!watch.line && !!watch.second && !!lv && typeof lv.name === 'number' && typeof lv.time === 'number'
        && Math.abs(lv.time - lv.name) <= 1 && watch.time.top + watch.time.height <= watch.second.top + 1,
        `${tag}: a background task's time is on its title's line, level with it, not between its two lines`,
        watch && { time: watch.time, line: watch.line, second: watch.second, baselines: lv });
      if (lv) console.log(`  note  ${tag}: a background task's time on the baseline ${lv.time}, its title on ${lv.name}`);
      if (tag === 'dark') {
        await c.f.click(`#background .map-card.map-row:has(.map-name[data-full="${RUN.watch.description}"])`);
        const tk = await when((r) => r.view === 'task');
        check(!!tk && tk.taskCmd === `$ ${RUN.watch.command}` && /^Running · shell\b/.test(tk.taskFacts), 'the Monitor\'s details say "Running · shell" and "$ tail -f app.log"', tk && { cmd: tk.taskCmd, facts: tk.taskFacts });
        await shot('claude-map-look-01-monitor', { features: ['claude-map-look'], part: kit.EDITOR,
          expect: 'A Claude Code chat tab in a dark theme with the Agent map showing a task\'s details: a back arrow, a green three-dot mark and the title "Watch the app log", then "Running · shell" and a time, a code box reading "$ tail -f app.log", and buttons. Not: "monitor" for its kind, a details view without the command.' });
        await back();
      }
      await c.f.click(`#background .map-card.map-row:has(.map-name[data-full="${RUN.agent.description}"])`);
      const s = await when((r) => r.view === 'sub' && r.calls.length === 3);
      check(!!s && !!s.state && s.state.text === 'Finished' && s.state.color === s.strong && s.state.weight === '600',
        `${tag}: the subagent's details say "Finished" in the strong ink, ${s && s.strong}, and a semibold weight`, s && s.state);
      check(!!s && !!s.report && s.report.paras === 2 && !s.report.pre && !/mono/i.test(s.report.font),
        `${tag}: its report is the text of a reply in two paragraphs, not a code box`, s && s.report);
      check(!!s && s.promptOpen === false, `${tag}: its prompt stays folded until it is opened`, s && s.promptOpen);
      const names = s ? s.calls.map((x) => x.name) : [];
      check(names.join('|') === 'Bash|Search tools|Send report', `${tag}: its tool calls by the names the panel gives them: Bash, Search tools, Send report`, names);
      const [done, failed, sent] = s ? s.calls : [];
      check(!!done && done.end === 'Done' && !!done.dot && near(done.dot.w, 7) && near(done.dot.h, 7) && done.dot.fill === s.success && done.said === '' && !!sent && sent.dot.fill === s.success,
        `${tag}: a done call has a 7px dot of the success green, ${s && s.success}, and no word of its end`, s && s.calls);
      check(!!sent && sent.sum === '' && !!done && done.sum === RUN.steps.bash.description, `${tag}: Send report is named alone, Bash with what it did`, s && s.calls);
      check(!!failed && failed.end === 'Failed' && failed.said === 'Failed' && failed.dot.fill === s.error,
        `${tag}: the failed call has a dot of the error mark, ${s && s.error}, and says Failed`, failed);
      check(!!s && /· background$/.test(s.kindLine), `${tag}: the background subagent's details say "background", as the engine says its task runs`, s && s.kindLine);
      const subShot = { features: ['claude-map-look'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme with the Agent map showing a subagent's details: a back arrow, a green dot and the title "List expense files"; a line starting with "Finished" in bold, then a time; the report in two ordinary paragraphs ("The folder holds README.md and expenses.csv." and "README.md describes the expense tracker."); a shut "Prompt" fold; "Tool calls (3)" with three lines, each after a small dot: "Bash List files in the folder" (green dot), "Search tools" with its query "select:Read" in quotes (red dot, "Failed" at the line's end) and "Send report" (green dot). Not: the report or the prompt in a monospace code box, an open prompt, the names ToolSearch or SubagentHandback, a numbered list.` };
      if (tag === 'dark') await shot('claude-map-look-02-subagent-dark', subShot);
      else if (tag === 'light') await shot('claude-map-look-03-subagent-light', subShot);

      // The subagent of the foreground: "foreground", its Read named by its file's name, and the end state the program
      // gave each call.
      await back();
      await c.f.click(`#background .map-card.map-row:has(.map-name[data-full="${RUN.front.description}"])`);
      const fr = await when((r) => r.view === 'sub' && r.calls.length === 6);
      check(!!fr && /· foreground$/.test(fr.kindLine), `${tag}: the foreground subagent's details say "foreground", as its task started there`, fr && fr.kindLine);
      const [read, ...rest] = fr ? fr.calls : [];
      check(!!read && read.name === 'Read' && read.sum === 'README.md' && !!read.file && read.file.path === RUN.front.file && read.file.color === fr.linkInk && read.end === 'Done',
        `${tag}: its Read says only its file's name, "README.md", a link in the link colour, ${fr && fr.linkInk}`, read);
      check(rest.map((x) => x.end).join('|') === RUN.ends.join('|') && rest.every((x) => x.said === x.end),
        `${tag}: its calls end ${RUN.ends.join(', ')}, each in words at its line's end`, rest.map((x) => [x.name, x.end, x.said]));
      check(rest.every((x) => !!x.pill && x.pill.radius > 0 && x.pill.weight === '500' && (tag === 'hc' || !/rgba\(0, 0, 0, 0\)/.test(x.pill.fill))),
        `${tag}: each end is the panel's pill, round, medium weight${tag === 'hc' ? '' : ', on a tint of its ink'}`, rest.map((x) => x.pill));
      const warned = rest.filter((x) => x.end === 'Blocked' || x.end === 'Not delivered'), ringed = rest.filter((x) => !warned.includes(x));
      check(warned.length === 2 && warned.every((x) => x.dot.fill === fr.warning)
        && ringed.every((x) => /inset/.test(x.dot.ring) && x.dot.ring.startsWith(fr.dialogQuiet) && /rgba\(0, 0, 0, 0\)/.test(x.dot.fill)),
        `${tag}: a blocked and an undelivered call have a dot of the warning mark, ${fr && fr.warning}; one that did not run, was declined or withheld a ring of the dialog's quiet ink, ${fr && fr.dialogQuiet}`, rest.map((x) => [x.end, x.dot]));
      const frontShot = { features: ['claude-map-look'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme with the Agent map showing a subagent's details: the title "Check the readme"; a line starting with "Finished"; a line ending in "foreground"; "Tool calls (6)" with six lines: "Read README.md" with the file name in the link colour and no folder after it, and a green dot, then Bash "Wait ten minutes" ending in a pill "Not run", Edit ending in "Declined", Write ending in "Blocked" with an amber dot, SendMessage ending in "Not delivered" with an amber dot, and WebFetch ending in "Withheld"; the pills round and tinted. Not: the whole path "/work/notes/README.md" or its folder on the Read line, "Failed" on any of these lines.` };
      if (tag === 'dark') await shot('claude-map-look-05-calls-dark', frontShot);
      else if (tag === 'light') await shot('claude-map-look-06-calls-light', frontShot);
      await closeMap();
    }

    // The narrow box: the pill moves up after the model's name, or shrinks to its mark, dot and count.
    await theme(THEMES[0][1]);
    await pointerAway(page, c.f, until);
    const w = await sizeTo(NARROW);
    check(w > 0 && Math.abs(w - NARROW) <= 2, `the chat's group narrowed, its page is ${w}px wide (${NARROW}px wanted)`, { w });
    const n = await when((r) => r.width === w && /\bagents(-up)?\b/.test(r.lowered), 15000) || await now();
    const up = /\bagents-up\b/.test(n.lowered), squeezed = /\bagents\b/.test(n.lowered.replace(/agents-up/g, ''));
    check(up || squeezed, `on a page ${w}px wide the narrow box lifts the pill or squeezes it (data-lowered "${n.lowered}")`, n);
    if (up) check(!!n.pill && !!n.model && Math.abs(n.pill.top + n.pill.height / 2 - (n.model.top + n.model.height / 2)) <= 1 && n.pill.left >= n.model.right && n.pill.left - n.model.right <= 8,
      'lifted, the pill is on the model\'s line, right after the model\'s name', { pill: n.pill, model: n.model });
    if (squeezed) check(!!n.mark && n.mark.shown && near(n.mark.width, 16) && near(n.mark.height, 16) && !!n.rest && !n.rest.shown && n.label === '2 tasks',
      'squeezed, the pill shows a 16px diagram mark, its dot and its count "2", the words after it left out', { mark: n.mark, rest: n.rest });
    else check(!!n.mark && !n.mark.shown && !!n.rest && n.rest.shown, 'not squeezed, its words stay whole and no mark shows', { mark: n.mark, rest: n.rest });
    await shot('claude-map-look-04-narrow', { features: ['claude-map-look'], part: kit.EDITOR,
      expect: `A Claude Code chat tab narrowed to a strip ${NARROW}px wide in a dark theme, an empty group beside it; under the message box the pill of the agent map either on the line of the model's name reading "2 tasks" after a green three-dot mark, or squeezed to a small diagram of three linked boxes, the green three-dot mark and "2". Not: the pill cut short with an ellipsis, a pill that reads "2 tasks" beside a diagram mark.` });

    // Last, as it leaves its rows and map on the page: presses held 100 ms on what each update draws again, with an
    // update every 16 ms (lib/press-while-streaming.js).
    await single();
    await pointerAway(page, c.f, until);
    await STREAMING.run(t, c);
  } finally {
    await single().catch(() => {});
    c.open(RUN.end, 'completed');
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read, TIP };
