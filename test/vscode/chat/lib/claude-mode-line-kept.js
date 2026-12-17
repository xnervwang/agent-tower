// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An auto mode line closed on a Claude Code page stays closed for the user on this computer, for test/vscode/chat/run.js
 * on the stand-in claude program (helper/claude-stand-in.js) with the profile whose model runs auto mode
 * (stand-in-profiles/t2-cards-auto.js), in windows of its own on one home folder (run.js `own(name)`):
 *
 *   MK1  A new conversation shows "Auto mode is now the default"; its close button takes it away, and the close is kept
 *        in the page's storage and in the chat pages' folder (chat/src/host/claude-mode-line-kept.js).
 *   MK2  A new conversation in the same window shows no line.
 *   MK3  Nor does that conversation's page once the window has reloaded.
 *   MK4  With the pages' own storage emptied, as a VS Code that keeps nothing between its starts leaves it, VS Code is
 *        quit and opened again: neither the tab it brings back nor a new conversation shows the line.
 *   MK5  Nor does a new conversation in another VS Code on the same home folder, with a user data folder of its own and
 *        so a page storage of its own.
 *
 * Whether a page shows the line is read once the page has taken the host's first auto mode message that carries the
 * engine's auto mode: a listener the window adds to every page it loads from then on (Playwright's addInitScript)
 * keeps what each such message says, and the page's own listener, added first, has drawn it by the time this one hears
 * it. A tab VS Code brings back as it opens has its page loaded before that, so its page is loaded again first.
 * MK1 reads the line so too, to show that this reading sees a line that is there.
 */
const path = require('path');
const C = require('./t2-cards');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PM = require(path.join(ROOT, 'chat', 'media', 'claude-permission-mode.js'));
const K = require(path.join(ROOT, 'chat', 'src', 'host', 'claude-mode-line-kept.js'));
const CHANNEL = 'Stand-in mode kept';
const PROFILE = 't2-cards-auto';
const TITLE = 'Auto mode is now the default';

/* In the page: the auto mode line on screen, or null. */
function readLine() {
  const l = document.querySelector('.cl-mode-line');
  return l && l.getClientRects().length ? { kind: l.dataset.kind || '', title: l.getAttribute('aria-label') || '' } : null;
}
/* In a frame of the window, as it loads: keeps what each auto mode message the host posts says. A webview's page frame
   runs this while it is still the empty document it starts as, which VS Code then writes the page into with
   document.open(), and that drops the listeners added before; so this one is added each time the page adds a listener
   for messages, right after the page's own. The workbench's own page is left alone. */
function listen() {
  if (location.protocol === 'vscode-file:' || window.__mlkHeard) return;
  const heard = [];
  window.__mlkHeard = heard;
  const spy = (e) => {
    const m = (e && e.data) || {};
    if (m.type === 'claudeAuto') heard.push({ mode: String(m.mode || ''), auto: !!m.auto, closed: Array.isArray(m.closed) ? m.closed.slice() : [] });
  };
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    const r = add.call(this, type, fn, opts);
    if (this === window && type === 'message' && fn !== spy) add.call(window, 'message', spy);
    return r;
  };
}
const heardNow = () => (window.__mlkHeard || []).slice();
const modeNow = () => (document.getElementById('mode') || {}).value || '';
/* In the page: what its own storage keeps of the closed lines. */
const storeOf = (keys) => keys.map((k) => { try { return localStorage.getItem(k); } catch (_) { return 'unreadable'; } });
const emptyStore = (keys) => { for (const k of keys) localStorage.removeItem(k); return true; };

/* t: { check, shot, until, sleep, frameWith, folder, root, own, chatHome } */
async function run(t) {
  const { check, shot, until, frameWith, folder, root, own, chatHome } = t;
  const file = path.join(chatHome, K.FILE);
  const keys = Object.values(PM.KEYS);
  /* Has `w` add the listener to the pages it loads from now on. */
  const listening = async (w) => { await w.page.addInitScript(listen); return w; };
  /* The page of conversation `id` in window `w` once its listener has heard the auto mode with the conversation in auto
     mode: { f, line, heard, mode }, with `heard` null when it heard none in time. The host sends the message again when
     the program's options come, so the first one may still carry the mode the conversation had before them; the last
     one heard is taken when none says auto in time. */
  const settled = async (w, id) => {
    const f = await until(async () => {
      const g = await frameWith(w.page, '#input', 5000, id);
      return g && await g.evaluate(() => !!window.__mlkHeard).catch(() => false) ? g : null;
    }, 30000, 300);
    if (!f) return { f: null, line: null, heard: null };
    const heard = await until(async () => (await f.evaluate(heardNow)).filter((m) => m.auto && m.mode === 'auto').pop() || null, 30000, 200)
      || (await f.evaluate(heardNow)).filter((m) => m.auto).pop() || null;
    return { f, line: await f.evaluate(readLine), heard, mode: await f.evaluate(modeNow) };
  };
  const tOf = (w) => ({ page: w.page, call: w.call, check, until, frameWith, root, folder });
  const storeIs = async (f, want) => JSON.stringify(await f.evaluate(storeOf, keys)) === JSON.stringify(want);

  let a = await listening(await own('a'));
  let kept = '';
  try {
    // MK1. A new conversation shows the line; closing it keeps it closed.
    const first = await C.open(tOf(a), { channel: CHANNEL, profile: PROFILE });
    if (!first) return;
    const before = await settled(a, first.id);
    check(!!before.heard && !!before.line && before.line.kind === 'fromDefault' && before.line.title === TITLE && before.heard.closed.length === 0,
      `a new conversation whose model runs auto mode shows "${TITLE}", and the host says no line is closed`, before.f ? { line: before.line, heard: before.heard } : 'no page');
    if (!before.f) return;
    let f = before.f;
    await shot('mode-line-kept-01-shown', { on: a.page, part: C.EDITOR, features: ['claude-mode-line-kept'],
      expect: `An empty Claude Code chat tab in a dark theme; at the top of its message box the line "${TITLE} · Runs what it judges lower-risk, blocks the rest, rarely asks" with its blue info sign, Learn more and a close cross at its right end. The mode pill under the box says Auto. Not: two such lines, or none.` });
    await C.tap(f, '.cl-mode-line .cl-mode-line-close');
    const gone = await until(async () => ((await f.evaluate(readLine)) === null ? true : null), 5000, 200);
    check(!!gone, 'the close button takes the line away', await f.evaluate(readLine));
    const written = await until(() => (K.closedKinds(file).length === 2 ? K.closedKinds(file) : null), 10000, 200);
    check(!!written, 'the close is kept in the chat pages\' folder, the default\'s line and the other one', { file: path.basename(file), kinds: K.closedKinds(file) });
    check(await storeIs(f, ['true', 'true']), 'and in the page\'s own storage', await f.evaluate(storeOf, keys));

    // MK2. A new conversation in the same window.
    const second = await C.open(tOf(a), { channel: CHANNEL, profile: PROFILE });
    if (!second) return;
    kept = second.id;
    const next = await settled(a, kept);
    check(!!next.heard && next.line === null && next.heard.closed.includes('fromDefault') && next.mode === 'auto',
      'a new conversation in the same window, in auto mode as the default, shows no line, and the host says the default\'s line is closed', { line: next.line, heard: next.heard, mode: next.mode });

    // MK3. That page after the window reloads.
    await a.reload();
    await until(() => a.ext('return !!(api && api.test);').catch(() => false), 60000);
    const reloaded = await settled(a, kept);
    check(!!reloaded.heard && reloaded.line === null, 'after the window reloads, the conversation\'s page shows no line', { line: reloaded.line, heard: reloaded.heard, page: !!reloaded.f });

    // MK4. VS Code quit and opened again, the pages' own storage emptied first.
    f = reloaded.f;
    if (f) await f.evaluate(emptyStore, keys);
    check(!!f && await storeIs(f, [null, null]), 'the page\'s own storage is emptied', f ? await f.evaluate(storeOf, keys) : 'no page');
    check(await a.quit(), 'VS Code quits');
    a = await listening(await own('a'));
    const back = await frameWith(a.page, '#input', 30000, kept);
    if (back) {
      /* Loaded before the listener was added: loaded again. */
      await a.call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      const restored = await settled(a, kept);
      check(!!restored.heard && restored.line === null && !!restored.f && await storeIs(restored.f, [null, null]),
        'opened again, the tab VS Code brings back shows no line, though its page\'s storage keeps nothing of it', { line: restored.line, heard: restored.heard, page: !!restored.f });
    } else check(true, 'opened again, VS Code brought no chat tab back: the new conversation below is what is read');
    const fresh = await C.open(tOf(a), { channel: CHANNEL, profile: PROFILE });
    if (!fresh) return;
    const after = await settled(a, fresh.id);
    check(!!after.heard && after.line === null && after.heard.closed.includes('fromDefault') && after.mode === 'auto' && !!after.f && await storeIs(after.f, [null, null]),
      'nor does a new conversation, in auto mode as the default, its page\'s storage keeping nothing of it', { line: after.line, heard: after.heard, mode: after.mode });
    await shot('mode-line-kept-02-reopened', { on: a.page, part: C.EDITOR, features: ['claude-mode-line-kept'],
      expect: 'An empty Claude Code chat tab in a dark theme, after VS Code was quit and opened again: its message box has "Ask Claude" at its top with no line above it, the mode pill under the box says Auto. Not: "Auto mode is now the default" or "Auto mode is on" over the box.' });
    await a.quit();
    a = null;

    // MK5. Another VS Code on the same home folder.
    const b = await listening(await own('b'));
    try {
      const other = await C.open(tOf(b), { channel: CHANNEL, profile: PROFILE });
      if (!other) return;
      const there = await settled(b, other.id);
      check(!!there.heard && there.line === null && there.mode === 'auto' && !!there.f && await storeIs(there.f, [null, null]),
        'another VS Code on the same home folder, whose page storage keeps nothing of it, shows no line either', { line: there.line, heard: there.heard, mode: there.mode });
      await shot('mode-line-kept-03-other-vscode', { on: b.page, part: C.EDITOR, features: ['claude-mode-line-kept'],
        expect: 'An empty Claude Code chat tab of another VS Code on the same home folder, in a dark theme: no auto mode line over the message box, the mode pill says Auto. Not: a line saying "Auto mode is now the default".' });
    } finally { await b.quit(); }
  } finally {
    if (a) await a.quit().catch(() => {});
  }
}

module.exports = { run };
