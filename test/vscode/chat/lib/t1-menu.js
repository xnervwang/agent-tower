// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu ("/") of a Claude Code conversation's page, for test/vscode/chat/run.js, on the stand-in claude
 * program (helper/claude-stand-in.js) of a channel of agentTower.chat.claude.channels whose profile
 * (helper/stand-in-profiles/t1-menu-picks.js) lists /init and /pr-comments as the program's own commands and gives its
 * model the five efforts, Medium applied. The channel's program is Node, so the engine takes it for a process wrapper,
 * which decides how the program signs in. The workspace folder is marked trusted for Claude Code, so the program starts
 * once the page is up.
 *
 * The menu, opened with "/": its sections in the order of Claude Code's panel, the program's commands under Slash
 * commands. Model has Switch model with, at its right, only the model's name as the model menu shows it (Default, the
 * stand-in's one row, as in Claude Code's panel menu, while the model button names the model it runs), then Effort
 * with the level in use in brackets and the levels as a slider at its right; a level of the slider clicked is taken,
 * the menu staying open with the keyboard in the box and the model button under the box naming the level, and the row
 * clicked moves to the next level. Settings opens with Extension settings, nothing at its right, which /general finds
 * too. Account has Switch account and Sign out after Account and usage, nothing at their right. The menu is as high as
 * the panel's new look draws it: half the page, at least 24em, at most 32em, within the room over the box.
 *
 * A program's command lit by the words typed goes at once with Enter, as does one clicked, and the box is left empty;
 * Tab puts it in the box with a space after it and sends nothing. Typed after words, a slash opens the menu as it does
 * on the panel, with no row lit while the box holds those words; Down lights the command and Enter puts it in the box
 * after them.
 *
 * The menu floats over the conversation as the panel's does (lib/menu-float.js): the bottom bar keeps its height, the
 * menu's foot 7px over the box, its left end on the box's.
 *
 * Its words at the sizes of the panel's new look: a section's name at 12/13 of the rows' text in weight 500, the words
 * beside a row's name at .85 of it, Switch model's model at 12/13 of it. Scrolled down, closed with Esc and opened
 * again, the menu starts at its top; Up with no row lit shows the last row with the list at its end, the program's version
 * under it in view, as the panel's new look keeps room under its last row, and Down from it the first, at the top.
 *
 * The other t1-menu steps (t1-menu-account.js, t1-menu-session.js, t1-menu-mcp.js) use its helpers. The channel setting
 * and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');
const { readFloat, checkFloat } = require('./menu-float');
const { TURN } = require('../helper/claude-stand-in');
const PICKS = require('../helper/stand-in-profiles/t1-menu-picks');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const SECTIONS = ['Context', 'Session', 'Model', 'Customize', 'Settings', 'Account', 'Slash commands', 'Support'];
const EFFORT_NAMES = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

/* What the page shows of its command menu, its message box, its note under the box and its model button. Each row of
   the menu is under the section whose heading comes before it: its name (an Effort row's without the level after it),
   the words at its right, the level in brackets and the slider's levels of an Effort row, and whether it is lit. */
function readMenu() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const menu = document.getElementById('menu');
  const out = { open: !!menu && !menu.hidden && menu.getClientRects().length > 0, kind: menu ? menu.dataset.kind || '' : '', sections: [] };
  if (menu) {
    let sec = null;
    for (const n of menu.children) {
      if (n.classList.contains('panel-section')) { sec = { title: text(n), rows: [] }; out.sections.push(sec); continue; }
      if (!n.classList.contains('menu-item')) { if (n.classList.contains('menu-empty')) out.empty = text(n); continue; }
      if (!sec) { sec = { title: '', rows: [] }; out.sections.push(sec); }
      const nameEl = n.querySelector('.menu-name');
      const name = nameEl ? [...nameEl.childNodes].filter((c) => !(c.classList && c.classList.contains('menu-effort-now'))).map((c) => c.textContent).join('').trim() : '';
      sec.rows.push({ name, active: n.classList.contains('active'), note: text(n.querySelector('.menu-desc')), trail: text(n.querySelector('.menu-trail')),
        effort: text(n.querySelector('.menu-effort-now')), toggle: n.classList.contains('menu-switch'),
        steps: [...n.querySelectorAll('.effort-step')].map((b) => ({ value: b.dataset.effort || '', current: b.classList.contains('current') })) });
    }
    const cs = getComputedStyle(menu);
    Object.assign(out, { height: menu.getBoundingClientRect().height, maxHeight: cs.maxHeight, em: parseFloat(cs.fontSize), view: window.innerHeight,
      scrolls: menu.scrollHeight > menu.clientHeight + 1 });
  }
  const input = document.getElementById('input');
  const note = document.getElementById('note');
  const pill = document.getElementById('model');
  return { ...out, input: input ? input.value : '', focused: !!input && document.activeElement === input,
    note: note && !note.hidden && note.getClientRects().length ? text(note) : '',
    pill: { name: text(pill && pill.querySelector('.model-name')), effort: text(pill && pill.querySelector('.model-effort')) },
    status: document.body.dataset.status || '', agent: document.body.dataset.agent || '', log: text(document.getElementById('log')) };
}

/* The rows of section `title` of a readMenu() answer, and the row named `name` there (any section with no title). */
const sectionOf = (m, title) => ((m && m.sections.find((s) => s.title === title)) || { rows: [] }).rows;
const rowOf = (m, title, name) => (title ? sectionOf(m, title) : (m ? m.sections.flatMap((s) => s.rows) : [])).find((r) => r.name === name) || null;
const litRow = (m) => (m ? m.sections.flatMap((s) => s.rows).find((r) => r.active) || null : null);

/* The lines the stand-in wrote to `log`: the starts of the program, with its arguments and folder, and the messages
   it read. */
function linesOf(log) {
  let text = '';
  try { text = fs.readFileSync(log, 'utf8'); } catch (_) { return []; }
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
}
const startsIn = (log) => linesOf(log).filter((l) => Array.isArray(l.args) && l.args.includes('--input-format'));
const sentIn = (log) => linesOf(log).filter((l) => typeof l.received === 'string').map((l) => l.received);

/* The page's note of the Enters in its message box (watchEnters), under this name on its window. */
const ENTERS = '__agentTowerTestEnters';
/* In the page: from now on, notes each Enter that reaches the message box, with the words the box held as the key
   came and, once the page is done with the key, whether it took them then (they are no longer in the box). An Enter the
   page holds back until it has heard from its host (media/early-send.js) is noted when the page does it again. Gives
   how many Enters are noted so far; a page loaded again starts a note of its own. */
function watchEnters(key) {
  if (!Array.isArray(window[key])) {
    const seen = [];
    window[key] = seen;
    window.addEventListener('keydown', (e) => {
      const box = document.getElementById('input');
      if (e.key !== 'Enter' || !box || e.target !== box) return;
      const at = { words: box.value, taken: null };
      seen.push(at);
      setTimeout(() => { at.taken = box.value !== at.words; }, 0);
    }, true);
  }
  return window[key].length;
}
/* In the page: Enter in the message box, given only while the box holds `words`, in the same task that finds them
   there, so that it cannot land on a box the page emptied in between (its panel took the message, media/chat.js
   sendTaken), where Enter answers a request waiting over the box (P.enterAnswers). Gives whether it was given. */
function enterIfHolds(words) {
  const box = document.getElementById('input');
  if (!box || box.value !== words) return false;
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  return true;
}
/* In the page: of the Enters noted after the first `from`, how many found `words` in the box and the page took them,
   and how many found them and the page is not done with yet. The box keeps the words it sent until its panel says it
   took the message (media/chat.js sendTaken), which comes after the key: the last Enter that found them counts as
   taken too once the box no longer holds them. */
function entersSince({ key, from, words }) {
  const seen = Array.isArray(window[key]) ? window[key] : [];
  const mine = seen.slice(seen.length < from ? 0 : from).filter((x) => x.words === words);
  const box = document.getElementById('input');
  const last = mine[mine.length - 1];
  const gone = !!box && box.value !== words;
  return { taken: mine.filter((x) => x.taken === true || (x === last && x.taken === false && gone)).length, pending: mine.filter((x) => x.taken === null).length };
}

/* `t` as run.js gives it: { page, call, check, shot, until, sleep, folder, root }. */
function kit(t) {
  const { page, call, until } = t;
  const { setting, viaUi } = helpers(call);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, column: x.group.viewColumn }));`);
  /* The chat page of conversation `id`, whichever frame it is in. */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  return {
    setting, viaUi, tabs, pageOf,
    /* agentTower.chat.claude.channels as it is before the step, to be put back. */
    channels: () => call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;'),
    /* One channel, `name`, whose program is the stand-in with profile `profile`, its log in `log`. */
    standIn: (name, profile, log) => setting('agentTower.chat.claude.channels', [{ name, program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: profile } }]),
    putBack: (was) => setting('agentTower.chat.claude.channels', was),
    /* The workspace folder trusted, or not, for Claude Code as Claude Code records it (in the run's own home). */
    trust: (folder) => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted, key: t.key, file: t.file };`, folder),
    /* Claude Code's record is started empty when the run's home has none yet: no earlier step has trusted a folder.
       Every key the folder is read under (on Windows each spelling, trust.js keysOf) is marked not trusted. */
    untrust: (folder) => call(`const fs = require("fs");
      const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const trust = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js"));
      const t = trust.folderTrust(arg);
      let data = {};
      try { data = JSON.parse(fs.readFileSync(t.file, "utf8")); } catch (err) { if (!err || err.code !== "ENOENT") throw err; }
      fs.mkdirSync(require("path").dirname(t.file), { recursive: true });
      const projects = data.projects && typeof data.projects === "object" ? data.projects : {};
      for (const k of t.keys || [t.key]) projects[k] = { ...(projects[k] || {}), [trust.KEY]: false };
      fs.writeFileSync(t.file, JSON.stringify({ ...data, projects }, null, 2) + "\\n");
      return { trusted: trust.folderTrust(arg).trusted };`, folder),
    /* New Claude Code Conversation: { id, f } of its tab and page, id '' when none opened. */
    open: async () => {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!id) return { id: '', f: null };
      return { id, f: await until(() => pageOf(id), 30000) };
    },
    close: (id) => (id ? call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false) : false),
    /* Types `words` into the box of page `f` and waits for its menu to answer `ok`, typing them again while it does not
       (the program's commands and the options come once it has started); the last menu read, or null. */
    menuFor: async (f, words, ok, ms = 15000) => {
      let last = null;
      const got = await until(async () => {
        await f.fill('#input', '');
        await f.fill('#input', words);
        last = await f.evaluate(readMenu);
        return ok(last) ? last : null;
      }, ms, 500);
      return got || null;
    },
    /* Sends `words` from the box of page `f`, the conversation's stand-in writing to `log`, and resolves whether it
       went: the stand-in read it, or the page draws it as a message. One the page gave back to the box is sent again,
       by an Enter given only while the box still holds it (enterIfHolds), never to a box its panel has emptied since.
       An empty box is typed into again only when the box had lost the words before an Enter could take them: one the
       page took is on its way, to be drawn once the host has it (or given back), however long that takes, and typing
       it again would send it twice. */
    send: async (f, log, words, ms = 20000) => {
      const before = sentIn(log).length;
      const went = () => sentIn(log).length > before;
      const from = await f.evaluate(watchEnters, ENTERS);
      await f.fill('#input', words);
      await f.press('#input', 'Enter');
      return !!await until(async () => {
        if (went()) return true;
        const x = await f.evaluate(readMenu);
        if (x.log.includes(words)) return true;
        if (x.input === words) { await f.evaluate(enterIfHolds, words); return null; }
        if (!x.input) {
          await f.evaluate(watchEnters, ENTERS);
          const e = await f.evaluate(entersSince, { key: ENTERS, from, words });
          if (!e.taken && !e.pending) { await f.fill('#input', words); await f.press('#input', 'Enter'); }
        }
        return null;
      }, ms, 1000);
    },
    /* The messages the stand-in writing to `log` has read, once one of them is a message `ok` takes (a test of its
       words), or null when none is within `ms`. send() resolves once the page draws the message, which the engine
       gives the page as it writes the message to the program, before the program has read it: a check of what the
       program read waits for the read here. */
    readIn: async (log, ok, ms = 15000) => (await until(() => (sentIn(log).some(ok) ? sentIn(log) : null), ms, 100)) || null,
    /* The menu of page `f` scrolled so that section `title` is at its top. */
    scrollTo: (f, title) => f.evaluate((s) => {
      const menu = document.getElementById('menu');
      const head = [...menu.querySelectorAll('.panel-section')].find((h) => h.textContent.trim() === s);
      if (head) menu.scrollTop = head.offsetTop - menu.clientTop;
      return !!head;
    }, title),
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 't1-menu-picks.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu', 't1-menu-picks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const started = await until(() => (startsIn(log).length ? startsIn(log) : null), 30000);
    check(!!started, "with the folder trusted, the channel's stand-in program starts once the page is up", linesOf(log));

    // TM1. The menu's sections, Model's Switch model and Effort, Settings' Extension settings, Account's rows, the program's commands.
    const shut = await f.evaluate(readFloat, 'menu');
    const m = await k.menuFor(f, '/', (x) => x.open && !!rowOf(x, 'Slash commands', '/init') && (rowOf(x, 'Model', 'Effort') || {}).effort === `(${EFFORT_NAMES[PICKS.FIRST]})`);
    const seen = m || await f.evaluate(readMenu);
    if (!check(!!m, `"/" opens the menu with the program's /init under Slash commands and Effort (${EFFORT_NAMES[PICKS.FIRST]}) under Model`, seen)) return;
    checkFloat(check, shut, await f.evaluate(readFloat, 'menu'), { name: 'the command menu', gap: 7, left: true });
    const titles = m.sections.map((s) => s.title);
    check(JSON.stringify(titles) === JSON.stringify(SECTIONS.filter((s) => titles.includes(s))) && ['Session', 'Model', 'Settings', 'Account', 'Slash commands'].every((s) => titles.includes(s)),
      "its sections come in Claude Code's panel's order, the program's commands headed Slash commands in sentence case", titles);
    check(['/init', '/pr-comments'].every((n) => rowOf(m, 'Slash commands', n)) && !titles.includes('Slash Commands'),
      'the program\'s /init and /pr-comments are under Slash commands', sectionOf(m, 'Slash commands'));
    const model = sectionOf(m, 'Model');
    check(!!model[0] && model[0].name === 'Switch model' && model[0].trail === 'Default'
      && !Object.values(EFFORT_NAMES).some((w) => model[0].trail.includes(w)),
    'Model opens with Switch model, the model menu\'s name for the model alone at its right, Default, as Claude Code\'s panel\'s menu names it, with no effort', { row: model[0], pill: m.pill });
    check(!!model[1] && model[1].name === 'Effort' && model[1].effort === `(${EFFORT_NAMES[PICKS.FIRST]})`
      && JSON.stringify(model[1].steps.map((s) => s.value)) === JSON.stringify(PICKS.LEVELS) && model[1].steps.filter((s) => s.current).map((s) => s.value).join() === PICKS.FIRST,
    'its second row is Effort with the level in use in brackets and the five levels as a slider at its right, the one in use lit', model[1]);
    const settings = sectionOf(m, 'Settings');
    check(!!settings[0] && settings[0].name === 'Extension settings' && !settings[0].note && !settings[0].trail,
      'Settings opens with Extension settings, with nothing at its right', settings);
    const account = sectionOf(m, 'Account').map((r) => r.name);
    check(account.join() === 'Account and usage,Switch account,Sign out'
      && ['Switch account', 'Sign out'].every((n) => { const r = rowOf(m, 'Account', n); return !!r && !r.note && !r.trail; }),
    'with the channel starting the program through a process wrapper, Account has Switch account and Sign out after Account and usage, nothing at their right', sectionOf(m, 'Account'));
    const em = m.em, view = m.view;
    const want = Math.min(Math.max(24 * em, view / 2), 32 * em, Math.max(3 * em, view - 180));
    const max = parseFloat(m.maxHeight);
    check(Math.abs(max - want) <= 1 && max > 260 && m.scrolls && m.height >= max - 1 && m.height <= max + 12,
      `the menu is as high as Claude Code's panel draws it: min(max(24em, 50vh), 32em, 100vh - 180px), ${Math.round(want)}px on this page, and scrolls`, { maxHeight: m.maxHeight, height: m.height, em, view, scrolls: m.scrolls });
    await shot('t1-menu-01-panel', { features: ['claude-menu-model'], part: EDITOR,
      expect: 'A Claude Code chat tab with the command menu open just above the message box, which holds "/"; the menu has a scroll bar at its right and no icons. Under the small grey heading "Context" are "Attach file" and "Mention file from this project"; under "Session" "Rewind", "Bookmarks", "Export session" and "Clear session", each with grey words at its right ("Start a new session" for the last); under "Model" first "Switch model" with only the word "Default" in grey at the right end of the row, the model menu\'s name for the model, which the model button gives it too; then "Effort (Medium)", "(Medium)" in grey, with a slider of five dots at the right end of the row, in Claude\'s orange up to its knob on the second dot; then "Thinking" with a switch, then "Switch models when a message is flagged" with a switch. The headings are in sentence case, each after the first with a thin line over it.' });

    // TM2. A level of the slider is taken; the row clicked moves to the next level; the menu stays open.
    const steps = f.locator('#menu .menu-item.menu-effort .effort-step[data-effort="high"]');
    await steps.click({ timeout: 5000 }).catch(() => steps.dispatchEvent('mousedown'));
    const high = await until(async () => { const x = await f.evaluate(readMenu); return x.open && (rowOf(x, 'Model', 'Effort') || {}).effort === '(High)' ? x : null; }, 10000);
    const afterHigh = high || await f.evaluate(readMenu);
    check(!!high && high.focused && high.pill.effort === 'High' && high.input === '/',
      'a click on the slider\'s High takes it: Effort (High), the menu still open, the keyboard still in the box, the model button naming High', { menu: rowOf(afterHigh, 'Model', 'Effort'), focused: afterHigh.focused, pill: afterHigh.pill, open: afterHigh.open });
    await shot('t1-menu-02-effort-high', { features: ['claude-menu-model'], part: EDITOR,
      expect: 'The same command menu, still open over the message box that holds "/": its Model section\'s Effort row now reads "Effort (High)", the slider at its right in Claude\'s orange up to its knob on the third dot. The model button under the message box reads "Default High". Nothing else changed.' });
    await f.locator('#menu .menu-item.menu-effort .menu-name').click({ timeout: 5000 });
    const next = await until(async () => { const x = await f.evaluate(readMenu); return x.open && (rowOf(x, 'Model', 'Effort') || {}).effort === '(Extra high)' ? x : null; }, 10000);
    check(!!next && next.pill.effort === 'Extra high', 'a click on the Effort row itself moves to the next level, Extra high, and the menu stays open',
      next ? rowOf(next, 'Model', 'Effort') : rowOf(await f.evaluate(readMenu), 'Model', 'Effort'));

    // TM3. /general finds Extension settings; the Settings, Account and Slash commands sections scrolled into view.
    const general = await k.menuFor(f, '/general', (x) => x.open && !!rowOf(x, '', 'Extension settings'), 5000);
    check(!!general, '"/general" finds Extension settings, by the name Claude Code\'s panel gives it', general || await f.evaluate(readMenu));
    /* Lit by that name, as the panel lights a row found by its other name, so that Enter takes it: the extension's
       settings open in the Settings editor and no message goes. */
    const generalLit = await k.menuFor(f, '/general', (x) => x.open && (litRow(x) || {}).name === 'Extension settings', 5000);
    check(!!generalLit, '"/general" lights Extension settings, the first row', generalLit || await f.evaluate(readMenu));
    if (generalLit) {
      await shot('t1-menu-03b-general', { features: ['claude-menu-general-lit'], part: EDITOR,
        expect: 'The command menu over the message box that holds "/general": its first row "Extension settings" under the grey heading "Settings" is highlighted, the highlight a filled band across the row. No other row is highlighted. The row has no grey words at its right.' });
      const sentBefore = sentIn(log).length;
      const settingsOpen = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.label === "Settings" && !(x.input instanceof vscode.TabInputCustom));');
      await f.press('#input', 'Enter');
      const opened = await until(async () => (await settingsOpen()) || null, 10000, 200);
      check(!!opened && sentIn(log).length === sentBefore, 'Enter on "/general" opens the Settings editor and sends no message', { opened: !!opened, sent: sentIn(log).slice(sentBefore) });
      await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "Settings" && !(x.input instanceof vscode.TabInputCustom)); await vscode.window.tabGroups.close(t); return true;').catch(() => false);
      await until(async () => !(await settingsOpen()) || null, 10000, 200);
    }
    await k.menuFor(f, '/',(x) => x.open && !!rowOf(x, 'Settings', 'Extension settings'), 5000);
    check(await k.scrollTo(f, 'Settings'), 'the menu scrolls to its Settings section');
    await shot('t1-menu-03-settings', { features: ['claude-menu-settings'], part: EDITOR,
      expect: 'The command menu over the message box, scrolled so that the grey heading "Settings" is at its top. Its first row is "Extension settings" with nothing at its right (no grey words beside it), then "Focus view" with the grey words "Hide tool calls" and a switch, off, at its right. Under the heading "Account": "Account and usage", "Switch account" and "Sign out", nothing at the right of any of them. Under the heading "Slash commands" (with a small c) rows of a slash and a name in order of name, each with its grey description, "/init" with "Initialize a new CLAUDE.md file with codebase documentation" among them. The menu stands about half as high as the page. The model button under the box reads "Default Extra high".' });

    // TM4. A program's command lit by the words typed goes with Enter; one clicked goes too; the box is left empty.
    const turnsDone = () => f.evaluate((w) => (document.getElementById('log').textContent.split(w).length - 1), TURN.closing);
    /* The box once a command sent from it is taken: it keeps the words until the panel says it took the message
       (media/chat.js sendTaken), at once. */
    const emptied = async () => (await until(async () => { const x = await f.evaluate(readMenu); return x.input === '' ? x : null; }, 2000, 20)) || f.evaluate(readMenu);
    const sentThen = async (before, ends) => {
      const went = await until(() => (sentIn(log).length > before ? sentIn(log) : null), 15000);
      const idle = await until(async () => { const x = await f.evaluate(readMenu); return x.status === 'idle' && (await turnsDone()) > ends ? x : null; }, 60000, 500);
      return { went, idle };
    };
    let before = sentIn(log).length, ends = await turnsDone();
    const lit = await k.menuFor(f, '/ini', (x) => x.open && (litRow(x) || {}).name === '/init', 5000);
    check(!!lit, '"/ini" lights /init, the program\'s command', lit || await f.evaluate(readMenu));
    await f.press('#input', 'Enter');
    const box1 = await emptied();
    let r = await sentThen(before, ends);
    check(!!r.went && r.went[r.went.length - 1] === '/init' && box1.input === '' && !box1.open,
      'Enter on the lit row sends /init to the program at once and leaves the box empty, as Claude Code\'s panel sends the command picked', { sent: r.went || sentIn(log), box: box1.input, open: box1.open });
    check(!!r.idle, 'and the program\'s turn for it ends', r.idle ? r.idle.status : (await f.evaluate(readMenu)).status);
    before = sentIn(log).length; ends = await turnsDone();
    await k.menuFor(f, '/ini', (x) => x.open && !!rowOf(x, 'Slash commands', '/init'), 5000);
    await f.locator('#menu .menu-item', { hasText: '/init' }).first().click({ timeout: 5000 });
    const box2 = await emptied();
    r = await sentThen(before, ends);
    check(!!r.went && r.went.length === before + 1 && r.went[r.went.length - 1] === '/init' && box2.input === '' && !box2.open,
      'a click on /init sends it at once too, and leaves the box empty', { sent: r.went || sentIn(log), box: box2.input });

    // TM5. Tab puts it in the box and sends nothing.
    before = sentIn(log).length;
    await k.menuFor(f, '/ini', (x) => x.open && (litRow(x) || {}).name === '/init', 5000);
    await f.press('#input', 'Tab');
    const tabbed = await until(async () => { const x = await f.evaluate(readMenu); return x.input === '/init ' && !x.open ? x : null; }, 5000);
    check(!!tabbed && sentIn(log).length === before, 'Tab puts "/init " in the box, the menu closed, and sends nothing', { box: (tabbed || await f.evaluate(readMenu)).input, sent: sentIn(log).slice(before) });
    await shot('t1-menu-04-tab', { features: ['claude-menu-send'], part: EDITOR,
      expect: 'The Claude Code chat tab, titled "/init" on its tab and in its header, with no menu open: the message box holds "/init", nothing sent. Above it the conversation shows the ends of the two turns the earlier picks of /init started, the last whole: the message "/init" in a band of Claude\'s orange, a bar down its left edge and a faint orange fill, the line "I will list the source folder, read the README and ask a subagent to look around.", the rows "Bash List the source folder" open on "$ ls src" and "sum.js", "Read README.md", "Agent Look around" on one line with how long it took or "Finished" and a small scroll icon at its right, and the reply "All three calls ran." No red error card.' });

    // TM6. A slash typed after words opens the menu with no row lit; Down lights the command and Enter puts it in the
    // box after the words.
    before = sentIn(log).length;
    const words = 'Look at /ini';
    await f.fill('#input', '');
    await f.fill('#input', words);
    const after = await until(async () => { const x = await f.evaluate(readMenu); return x.open && rowOf(x, '', '/init') ? x : null; }, 3000);
    const afterSeen = after || await f.evaluate(readMenu);
    if (check(!!after && !litRow(after), 'typed after words, "/ini" opens the menu listing /init with no row lit, as a slash after a space does on Claude Code\'s panel', afterSeen)) {
      await f.press('#input', 'ArrowDown');
      const lit = await until(async () => { const x = await f.evaluate(readMenu); return (litRow(x) || {}).name === '/init' ? x : null; }, 3000);
      if (check(!!lit, 'Down lights /init', lit || await f.evaluate(readMenu))) {
        await f.press('#input', 'Enter');
        const put = await until(async () => { const x = await f.evaluate(readMenu); return x.input === 'Look at /init ' ? x : null; }, 5000);
        check(!!put && sentIn(log).length === before, 'and Enter puts /init in the box after the words, sending nothing', { box: (put || await f.evaluate(readMenu)).input, sent: sentIn(log).slice(before) });
      }
    }

    // TM7. The menu's words at the panel's sizes; scrolled down, closed and opened again it starts at its top; the keys bring the lit row into view.
    const opened = await k.menuFor(f, '/', (x) => x.open && !!rowOf(x, 'Model', 'Switch model') && !!rowOf(x, 'Session', 'Clear session'), 5000);
    if (check(!!opened, '"/" opens the menu again', opened || await f.evaluate(readMenu))) {
      const sizes = await f.evaluate(() => {
        const menu = document.getElementById('menu');
        const of = (n) => (n ? { size: parseFloat(getComputedStyle(n).fontSize), weight: getComputedStyle(n).fontWeight, text: n.textContent.trim() } : null);
        const row = menu.querySelector('.menu-item.panel');
        return { row: row ? parseFloat(getComputedStyle(row).fontSize) : 0, head: of(menu.querySelector('.panel-section')),
          note: of([...menu.querySelectorAll('.menu-item.panel .menu-desc')].find((d) => d.textContent.trim())), trail: of(menu.querySelector('.menu-item.panel .menu-trail')) };
      });
      const near = (got, want) => !!got && Math.abs(got.size - want) < 0.06;
      check(near(sizes.head, sizes.row * 12 / 13) && sizes.head.weight === '500',
        `a section's name is ${(sizes.row * 12 / 13).toFixed(2)}px in weight 500, 12/13 of the rows' ${sizes.row}px, as Claude Code's panel draws it`, sizes.head);
      check(near(sizes.note, sizes.row * 0.85), `the words beside a row's name are ${(sizes.row * 0.85).toFixed(2)}px, .85 of the rows' text`, sizes.note);
      check(near(sizes.trail, sizes.row * 12 / 13), `Switch model's model at its right is ${(sizes.row * 12 / 13).toFixed(2)}px, 12/13 of the rows' text`, sizes.trail);
      const scrolled = async (to) => f.evaluate((y) => { const m = document.getElementById('menu'); m.scrollTop = y === 'end' ? m.scrollHeight : y; return m.scrollTop; }, to);
      const reopened = async () => {
        await f.press('#input', 'Escape');
        const shut = await until(async () => { const x = await f.evaluate(readMenu); return !x.open ? x : null; }, 3000);
        await f.fill('#input', '');
        await f.fill('#input', '/');
        const back = await until(async () => { const x = await f.evaluate(readMenu); return x.open ? x : null; }, 3000);
        return { shut: !!shut, open: !!back, top: await f.evaluate(() => document.getElementById('menu').scrollTop) };
      };
      const end = await scrolled('end');
      const again = await reopened();
      check(end > 0 && again.shut && again.open && again.top === 0,
        'scrolled to its end, closed with Esc and "/" typed again, the menu starts at its top, as Claude Code\'s panel opens it', { end, ...again });
      await shot('t1-menu-05-reopened', { features: ['claude-menu-reopen'], part: EDITOR,
        expect: 'A Claude Code chat tab with the command menu open over the message box, which holds "/". The menu is at its top: its first heading, the small grey "Context", is at the top of the menu, with "Attach file" under it, then "Session" and its rows; the "Support" section is not in view. The headings are a little larger than the grey words at the right of the Session rows and in a slightly heavier weight; where the Model section is in view, the model\'s name at the right of "Switch model" is about the size of the headings. No row is lit, and no scroll position left over from before: the list is not opened part way down.' });
      const part = await scrolled(600);
      const twice = await reopened();
      check(part > 0 && twice.top === 0, 'scrolled part way down, closed and opened again, it starts at its top too', { part, ...twice });
      const view = () => f.evaluate(() => {
        const m = document.getElementById('menu');
        const lit = m.querySelector('.menu-item.active');
        const mb = m.getBoundingClientRect();
        const lb = lit ? lit.getBoundingClientRect() : null;
        const head = lit && lit.previousElementSibling && lit.previousElementSibling.classList.contains('model-group-label') ? lit.previousElementSibling.getBoundingClientRect() : null;
        const version = m.querySelector('.menu-version');
        const vb = version ? version.getBoundingClientRect() : null;
        return { top: m.scrollTop, end: m.scrollHeight - m.clientHeight, inView: !!lb && lb.top >= mb.top - 1 && lb.bottom <= mb.bottom + 1, headInView: !head || head.top >= mb.top - 1,
          lit: lit ? lit.textContent.trim() : '', last: !!lit && [...m.querySelectorAll('.menu-item')].pop() === lit,
          version: vb ? { text: version.textContent.trim(), inView: vb.top >= mb.top - 1 && vb.bottom <= mb.bottom + 1 } : null };
      });
      await f.press('#input', 'ArrowUp');
      const up = await view();
      check(up.inView && up.last && up.top > 0 && up.end - up.top <= 1 && !!up.version && up.version.inView && /^v\d/.test(up.version.text),
        'Up with no row lit lights the last row, the list scrolled to its end, the row of the program\'s version under it in view', up);
      await shot('t1-menu-06-last-row', { features: ['claude-menu-reopen'], part: EDITOR,
        expect: `A Claude Code chat tab with the command menu open over the message box, which holds "/". The menu is scrolled to its end: its last row, "${up.lit}", lit, and under it, inside the menu's foot, a row with the small grey version "${up.version ? up.version.text : 'v…'}" at its right. Not: the menu stopped with the last row at its very bottom edge and no version row showing.` });
      await f.press('#input', 'ArrowDown');
      const down = await view();
      check(down.inView && down.headInView && down.top === 0, 'Down from the last row lights the first, the list back at its top with the first section\'s name in view', down);
    }
    await f.fill('#input', '');
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, kit, readMenu, rowOf, sectionOf, litRow, linesOf, startsIn, sentIn, watchEnters, entersSince, enterIfHolds, ENTERS, STAND_IN, EDITOR };
