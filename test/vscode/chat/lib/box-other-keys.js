// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A step of test/vscode/chat/run.js on the fake backend (chat/media/enter-keys.js and the files that use it): the keys
 * of the pages' boxes other than the message box, and three keys Claude Code's panel keeps from VS Code. Each key is
 * pressed as a user of the system presses it (keysOf); the step then reads the box back and checks whether the key
 * reached the page's window, where VS Code's webview hands it on to VS Code's own keys:
 *   Alt+Enter   (Option+Enter on a Mac) a new line, the box doing nothing else with it: on the Claude Code page, on the
 *               stand-in claude program (profile box-other-keys), the side question box, Report a problem, a custom
 *               style's instructions, Add MCP server's Arguments, a memory being edited and a command changed on a
 *               request card; on an OpenCode page, a comment in a plan request's tab; on a Codex page, on the stand-in
 *               app-server, the box that edits the last message
 *   Ctrl+O      opens every thinking row and closes them again, with the focus in the message box on the Claude Code and
 *               OpenCode pages and with it on the conversation on every page, and goes no further off a Mac, so that
 *               VS Code opens no file; in a Codex page's message box the key goes to VS Code, as on Codex's own
 *               page. On the Claude Code and OpenCode pages a thinking row that comes after it is drawn open or folded
 *               as the key left the rows, also when the page had no row yet; a row the user folded stays folded; and
 *               when the Claude Code page draws the conversation again, its rows stay as they were. On a Codex page a
 *               row that comes after it is drawn as Codex's page draws one: folded once its turn is over
 *   Ctrl+F, P   on a Mac, in the side question box and the side bar's home page box: the caret a character on and a
 *               line up, the keys going no further
 * VS Code's file dialogs are its simple ones while the step runs, so that an Open File it is given shows in the window.
 * The settings are put back as they were, and the secondary side bar left as the step found it.
 */
const path = require('path');
const { kit, litRow, readMenu } = require('./t1-menu');
const opencode = require('./opencode-turns');
const { sideLeftAsFound } = require('./editor-room');
const { noQuickInput } = require('./step-reset');
const { MEMORY_NAME } = require('../helper/stand-in-profiles/box-other-keys');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const SETTINGS = ['agentTower.chat.claude.channels', 'agentTower.chat.codex.channels', 'files.simpleDialog.enable'];
const THOUGHTS = 'details.reasoning:not(.aside):not(.other-raw)';
const PLAN = '# Tidy the parser\n\nStep one: read the parser and note what it keeps.\n\nStep two: write the tests.\n';

/* The keys on `platform` (a process.platform value): Alt+Enter is Option+Enter on a Mac's keyboard; Ctrl+O, F and P are
   Control on every system. */
function keysOf(platform) {
  return Object.freeze({ mac: platform === 'darwin', altEnter: 'Alt+Enter', thoughts: 'Control+o', charOn: 'Control+f', lineUp: 'Control+p' });
}
const KEYS = keysOf(process.platform);

/* In the page: the box `sel`'s words (a textarea's value, else its text as shown) and caret, whether it and the page
   have the keyboard, whether it was marked changed, and the keys that reached the page's window since watchKeys(). */
function fieldNow(sel) {
  const b = document.querySelector(sel);
  const seen = (window.__otherKeysSeen || []).slice();
  if (!b) return { exists: false, seen };
  const typed = b.tagName === 'TEXTAREA' || b.tagName === 'INPUT';
  return { exists: true, value: typed ? b.value : b.innerText, start: typed ? b.selectionStart : -1, end: typed ? b.selectionEnd : -1,
    focused: document.activeElement === b, page: document.hasFocus(), edited: b.hasAttribute('data-edited'), seen };
}
/* In the page: from now on, the keys that reach its window (as VS Code's webview listens for them), each as "Ctrl+o". */
function watchKeys() {
  if (!window.__otherKeysWatch) {
    window.__otherKeysWatch = true;
    window.__otherKeysSeen = [];
    window.addEventListener('keydown', (e) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      window.__otherKeysSeen.push(`${e.ctrlKey ? 'Ctrl+' : ''}${e.metaKey ? 'Cmd+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key}`);
    });
  }
  window.__otherKeysSeen.length = 0;
  return true;
}
/* In the page: the focus in the box `sel`; a textarea holding `words` with the caret at `caret` (their end when not
   given), as typed there; a box whose text is edited in place with the caret at its start. */
function putIn([sel, words, caret]) {
  const b = document.querySelector(sel);
  if (!b) return false;
  b.focus();
  if (b.tagName === 'TEXTAREA' || b.tagName === 'INPUT') {
    b.value = words;
    b.dispatchEvent(new Event('input', { bubbles: true }));
    const at = caret == null ? words.length : caret;
    b.setSelectionRange(at, at);
  } else {
    const s = getSelection();
    const r = document.createRange();
    r.selectNodeContents(b);
    r.collapse(true);
    s.removeAllRanges();
    s.addRange(r);
  }
  return document.activeElement === b;
}
/* In the page: whether each thinking row is open. */
function thoughtsNow(sel) { return [...document.querySelectorAll(`#log ${sel}`)].map((d) => d.open); }
/* Runs in the page: takes the focus off every box and puts it on the conversation itself. */
function offTheBoxes() {
  const a = document.activeElement;
  if (a && typeof a.blur === 'function') a.blur();
  const log = document.getElementById('log');
  if (log && log.tabIndex >= 0) log.focus();
  const now = document.activeElement;
  return !now || !now.matches('input, textarea, [contenteditable]:not([contenteditable="false"])');
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, folder, root, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = {};
  for (const k of SETTINGS) was[k] = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', k);
  await setting('files.simpleDialog.enable', true);
  const dispatch = (id, ev) => ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev });
  const quickOpen = () => page.locator('.quick-input-widget').first().isVisible().catch(() => false);
  const closeQuickOpen = () => call('return vscode.commands.executeCommand("workbench.action.closeQuickOpen");').catch(() => {});
  const reached = (r, key) => !!r && Array.isArray(r.seen) && r.seen.includes(key);
  const read = (f, sel) => f.evaluate(fieldNow, sel).catch((e) => ({ error: e.message }));

  /* Alt+Enter in the box `sel` of page `f` while it holds "one" (or, for a box edited in place, its own text with the
     caret at its start): the box gets a new line and keeps the focus, and `nothing()`, run in the page, is true because
     the box did nothing else with the key. */
  const altEnter = async (f, name, sel, nothing) => {
    const before = await read(f, sel);
    const put = await f.evaluate(putIn, [sel, 'one']).catch(() => false);
    if (!check(put === true, `${name}: the box takes the keyboard`, before)) return null;
    await f.evaluate(watchKeys);
    const lines = (v) => String(v || '').split('\n').length;
    const was0 = await read(f, sel);
    await sleep(60);
    await page.keyboard.press(KEYS.altEnter);
    const want = (r) => r.exists && (was0.start >= 0 ? r.value === 'one\n' && r.start === 4 : lines(r.value) === lines(was0.value) + 1 && r.edited);
    let last = null;
    const got = await until(async () => { last = await read(f, sel); return want(last) ? last : null; }, 3000, 50);
    check(!!got && got.focused, `${name}: Alt+Enter starts a new line (${KEYS.altEnter})`, { before: was0, after: got || last });
    await sleep(400);
    const n = await f.evaluate(nothing).catch((e) => ({ error: e.message }));
    check(n === true, `${name}: and does nothing else with it`, n);
    return got;
  };

  /* A turn of page `id`'s conversation with a thinking row and an answer, as the engines report one. */
  let turns = 0;
  const thought = async (id) => {
    turns += 1;
    const turnId = `box-other-keys-${turns}`;
    await dispatch(id, { type: 'turnStart', turnId, at: Date.now() });
    await dispatch(id, { type: 'reasoning', delta: 'Weighing which part to change first.', durationMs: 2400 });
    await dispatch(id, { type: 'text', delta: 'The parser first.' });
    await dispatch(id, { type: 'turnEnd', turnId, reason: 'endTurn', at: Date.now() });
  };
  /* Ctrl+O on page `f`, with the focus where `where()`, run in the page, puts it: every thinking row open, then closed
     again; off a Mac the key goes no further, and VS Code shows no Open File. Whether VS Code opened a file is read
     from a quick input showing after the keys, so none is open before them: one left open is closed first
     (lib/step-reset.js noQuickInput). */
  const ctrlO = async (f, name, where, what) => {
    const before = await noQuickInput({ page, call, until });
    if (!check(before.closed, `${name}: no quick input is open before the keys`, before)) return;
    const at = await f.evaluate(where).catch(() => false);
    if (!check(at === true, `${name}: the keyboard ${what}`, at)) return;
    await f.evaluate(watchKeys);
    for (const open of [true, false]) {
      await page.keyboard.press(KEYS.thoughts);
      const rows = await until(async () => { const r = await f.evaluate(thoughtsNow, THOUGHTS).catch(() => []); return r.length && r.every((o) => o === open) ? r : null; }, 3000, 50);
      check(!!rows, `${name}: Ctrl+O with the keyboard ${what} ${open ? 'opens' : 'closes'} every thinking row`, await f.evaluate(thoughtsNow, THOUGHTS).catch(() => null));
    }
    await sleep(400);
    const r = await f.evaluate(fieldNow, 'body');
    const shown = await quickOpen();
    if (shown) await closeQuickOpen();
    if (!KEYS.mac) check(!reached(r, 'Ctrl+o') && !shown, `${name}: and goes no further, so that VS Code opens no file`, { seen: r.seen, quickOpen: shown });
  };
  /* Whether each thinking row of page `f` is open; and the same once a turn of conversation `id` added a row to the
     `n` it had, as the page drew it, or null when none came. */
  const rowsNow = (f) => f.evaluate(thoughtsNow, THOUGHTS).catch(() => null);
  const nextThought = async (f, id, n) => {
    await thought(id);
    return until(async () => { const r = await rowsNow(f); return r && r.length > n ? r : null; }, 10000, 50);
  };
  /* Ctrl+O on page `f`, the keyboard in its message box: every row `open` (true or false) once the page took it. */
  const pressThoughts = async (f, open) => {
    await f.evaluate(() => { const i = document.getElementById('input'); i.focus(); return document.activeElement === i; });
    await page.keyboard.press(KEYS.thoughts);
    return until(async () => { const r = await rowsNow(f); return r && r.every((o) => o === open) ? r : null; }, 3000, 50);
  };
  /* Runs on a Claude Code or OpenCode page `f` showing conversation `id`. After Ctrl+O, a turn with a thinking row
     draws the row open, because the key opened the rows. The user folds the first row, and it stays folded while the
     next row comes in open. With `redraw`, the page draws the conversation again and the rows keep their state. Ctrl+O
     then opens all of them, since one was folded; pressed again it folds them, and the next row is drawn folded. With
     no row on the page yet, the first Ctrl+O still makes the next row come in open. */
  const laterThoughts = async (f, id, name, redraw) => {
    const had = (await rowsNow(f)) || [];
    if (had.length) {
      const opened = await pressThoughts(f, true);
      check(!!opened, `${name}: Ctrl+O opens the thinking rows`, await rowsNow(f));
    } else {
      await f.evaluate(() => { const i = document.getElementById('input'); i.focus(); return true; });
      await page.keyboard.press(KEYS.thoughts);
      await sleep(300);
    }
    const one = await nextThought(f, id, had.length);
    check(!!one && one[one.length - 1] === true, `${name}: a thinking row that comes after Ctrl+O opened the rows${had.length ? '' : ' (none yet)'} is drawn open`, one || await rowsNow(f));
    if (!one) return;
    if (had.length) {
      await shot('bok2-thought-after-ctrl-o', { features: ['other boxes new line keys'], part: '#workbench\\.parts\\.editor',
        expect: `A ${name} conversation whose thinking rows are all open, each with its words under its "Thought for 2s" line, the last one too: it came after Ctrl+O opened the rows.` });
      await f.locator(`#log ${THOUGHTS} > summary`).first().click({ timeout: 5000 });
      const folded = await until(async () => { const r = await rowsNow(f); return r && r[0] === false ? r : null; }, 3000, 50);
      check(!!folded, `${name}: a click folds the first thinking row`, await rowsNow(f));
      const two = await nextThought(f, id, one.length);
      check(!!two && two[0] === false && two[two.length - 1] === true, `${name}: the next thinking row is drawn open, and the row the user folded stays folded`, two || await rowsNow(f));
      if (!two) return;
      if (redraw) {
        /* The host sends the page its conversation's view once more, as when the page draws the conversation again: the
           page asks for it as it does on taking over another conversation's page (chat.js 'adopt'). */
        await f.evaluate((s) => { for (const d of document.querySelectorAll(`#log ${s}`)) d.__drawnBefore = true; window.dispatchEvent(new MessageEvent('message', { data: { type: 'adopt' } })); return true; }, THOUGHTS);
        const again = await until(() => f.evaluate(([s, n]) => {
          const rows = [...document.querySelectorAll(`#log ${s}`)];
          return rows.length === n && rows.every((d) => !d.__drawnBefore) ? rows.map((d) => d.open) : null;
        }, [THOUGHTS, two.length]).catch(() => null), 15000, 100);
        check(!!again && JSON.stringify(again) === JSON.stringify(two), `${name}: drawn again, the rows are open or folded as they were, and the one the user folded stays folded`, { before: two, after: again || await rowsNow(f) });
      }
      const all = await pressThoughts(f, true);
      check(!!all, `${name}: Ctrl+O opens every row, as one was folded`, await rowsNow(f));
    }
    const none = await pressThoughts(f, false);
    check(!!none, `${name}: Ctrl+O again folds every row`, await rowsNow(f));
    const n = ((await rowsNow(f)) || []).length;
    const three = await nextThought(f, id, n);
    check(!!three && three.every((o) => o === false), `${name}: and the thinking row that comes after it is drawn folded`, three || await rowsNow(f));
  };
  /* On a Mac, Ctrl+F and Ctrl+P in the textarea `sel` of page `f`: the caret a character on and a line up, the keys
     going no further. */
  const macField = async (f, name, sel) => {
    if (!KEYS.mac) return;
    await f.evaluate(putIn, [sel, 'abc\ndef', 0]);
    await f.evaluate(watchKeys);
    await page.keyboard.press(KEYS.charOn);
    const on = await until(async () => { const r = await read(f, sel); return r.start === 1 ? r : null; }, 3000, 50);
    check(!!on && !reached(on, 'Ctrl+f'), `${name}: Ctrl+F moves the caret a character on and goes no further`, on || await read(f, sel));
    await f.evaluate(putIn, [sel, 'abc\ndef', 5]);
    await f.evaluate(watchKeys);
    await page.keyboard.press(KEYS.lineUp);
    const up = await until(async () => { const r = await read(f, sel); return r.start >= 0 && r.start <= 3 ? r : null; }, 3000, 50);
    check(!!up && !reached(up, 'Ctrl+p'), `${name}: Ctrl+P moves the caret up a line and goes no further`, up || await read(f, sel));
  };

  try {
    await claudePage();
    await openCodePage();
    await codexPage();
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    for (const k of SETTINGS) await setting(k, was[k]).catch(() => {});
  }

  /* ---------- the Claude Code page ---------- */
  async function claudePage() {
    const k = kit(t);
    await k.standIn('Stand-in other boxes', 'box-other-keys', path.join(root, 'box-other-keys-stand-in.jsonl'));
    const trusted = await k.trust(folder);
    check(!!trusted && trusted.trusted, 'the workspace folder is trusted for Claude Code', trusted);
    const c = await k.open();
    if (!check(!!c.f, 'a Claude Code conversation opens on the stand-in claude program', c.id)) return;
    const f = c.f;
    const name = 'Claude Code';
    const slash = async (words) => {
      await f.fill('#input', words);
      await until(() => f.evaluate((w) => document.getElementById('input').value.trim() === w || null, words).catch(() => null), 3000, 50);
      await f.press('#input', 'Enter');
    };
    const shown = (sel) => until(() => f.evaluate((s) => { const n = document.querySelector(s); return !!n && n.getClientRects().length > 0 || null; }, sel).catch(() => null), 15000, 100);
    const closeDialog = () => f.evaluate(() => { const b = document.querySelector('.cl-cover > .cl-dialog-box .cl-dialog-head [aria-label="Close"]'); if (b) b.click(); return true; });
    try {
      /* The side question box: nothing asked. */
      await slash('/btw');
      if (check(!!await shown('.side-q:not([hidden]) .side-q-input'), `${name}: /btw opens the side question box`)) {
        const sq = '.side-q-input';
        const got = await altEnter(f, `${name} side question`, sq, () => !document.querySelector('.side-q').hidden && document.querySelectorAll('.side-q-exchange').length === 0);
        if (got) {
          await shot('bok1-claude-side-question', { features: ['other boxes new line keys'], part: '#workbench\\.parts\\.editor',
            expect: 'A Claude Code conversation with the "Side question" box open above the message box: its box holds the word "one" on its first line and an empty second line with the caret on it; no question in the box\'s thread, nothing asked.' });
        }
        await macField(f, `${name} side question`, sq);
        await f.press(sq, 'Escape').catch(() => {});
      }

      /* Report a problem: nothing sent. */
      await slash('/feedback');
      if (check(!!await shown('.cl-cover .cl-feedback-text'), `${name}: /feedback opens Report a problem`)) {
        await altEnter(f, `${name} Report a problem`, '.cl-feedback-text', () => !!document.querySelector('.cl-cover .cl-feedback-text') && !document.querySelector('.cl-cover .cl-feedback-text').disabled);
        await closeDialog();
      }

      /* A custom style's instructions: the step not left. */
      let list = await k.menuFor(f, '/output', (m) => m.open && m.sections.some((s) => s.rows.some((r) => r.name === 'Output styles')));
      for (let i = 0; list && i < 12 && (litRow(list) || {}).name !== 'Output styles'; i += 1) {
        await page.keyboard.press('ArrowDown');
        list = await f.evaluate(readMenu);
      }
      if (check(!!list && (litRow(list) || {}).name === 'Output styles', `${name}: Output styles is in the / list`, list)) {
        await page.keyboard.press('Enter');
        const menu = await shown('.cl-style-row.cl-style-build');
        if (menu) { await page.keyboard.press('End'); await page.keyboard.press('Enter'); }
        const nameBox = await until(() => f.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('cl-style-input') && !a.classList.contains('multi') || null; }).catch(() => null), 10000, 100);
        if (check(!!nameBox, `${name}: Build a custom style opens on its Name box`)) {
          await page.keyboard.type('Terse', { delay: 10 });
          await page.keyboard.press('Enter');
          await until(() => f.evaluate(() => /Step 2 of 4/.test((document.querySelector('.cl-style-step') || {}).textContent || '') || null).catch(() => null), 5000, 100);
          await page.keyboard.press('Enter');
          const third = await shown('.cl-style-input.multi');
          if (check(!!third, `${name}: Enter twice reaches the style's instructions`)) {
            await altEnter(f, `${name} a custom style's instructions`, '.cl-style-input.multi', () => /Step 3 of 4/.test((document.querySelector('.cl-style-step') || {}).textContent || ''));
          }
        }
        await closeDialog();
      }

      /* Add MCP server's Arguments: the form still open. */
      await slash('/mcp');
      const add = await shown('.cl-dialog-head-slot .cl-hook-add');
      if (check(!!add, `${name}: /mcp offers Add server`)) {
        await f.locator('.cl-dialog-head-slot .cl-hook-add').first().click({ timeout: 5000 });
        const multi = 'textarea.cl-hook-input.multi';
        if (check(!!await shown(multi), `${name}: Add server opens its form with a box of several lines`)) {
          await altEnter(f, `${name} Add MCP server's Arguments`, multi, () => !!document.querySelector('.cl-cover textarea.cl-hook-input.multi'));
        }
        await closeDialog();
      }

      /* A memory being edited: not saved. */
      await slash('/memory');
      const row = await until(() => f.evaluate((n) => { const r = [...document.querySelectorAll('.cl-memory-row')].find((x) => x.textContent.includes(n)); if (r) r.click(); return !!r || null; }, MEMORY_NAME).catch(() => null), 15000, 200);
      if (check(!!row, `${name}: /memory lists ${MEMORY_NAME}`)) {
        const edit = await until(() => f.evaluate(() => { const b = [...document.querySelectorAll('.cl-cover button')].find((x) => x.textContent.trim() === 'Edit'); if (b) b.click(); return !!b || null; }).catch(() => null), 10000, 200);
        if (check(!!edit && !!await shown('textarea.cl-memory-text'), `${name}: Edit on the memory opens its text in a box`)) {
          await altEnter(f, `${name} a memory`, 'textarea.cl-memory-text', () => !!document.querySelector('.cl-cover textarea.cl-memory-text') && !/Saving/.test(document.querySelector('.cl-cover').textContent));
        }
        await closeDialog();
      }

      /* Ctrl+O, in the message box and on the conversation. */
      await thought(c.id);
      await until(() => f.evaluate((s) => document.querySelectorAll(`#log ${s}`).length > 0 || null, THOUGHTS).catch(() => null), 10000, 100);
      await ctrlO(f, name, () => { const i = document.getElementById('input'); i.focus(); return document.activeElement === i; }, 'in the message box');
      await ctrlO(f, name, offTheBoxes, 'on the conversation');
      /* The thinking rows that come after Ctrl+O, and the page drawing the conversation again. */
      await laterThoughts(f, c.id, name, true);

      /* A command changed on its card, with the card still asking. This comes last, since the card then waits for an
         answer. */
      await f.fill('#input', '[turn:claude-command-edit] short');
      await f.press('#input', 'Enter');
      const cmd = '#log .permission:not(.settled) [contenteditable="plaintext-only"]';
      if (check(!!await shown(cmd), `${name}: a request card shows its command in an editable box`)) {
        await altEnter(f, `${name} a command on its card`, cmd, () => !!document.querySelector('#log .permission:not(.settled)'));
        await f.evaluate(() => { const b = document.querySelector('#log .permission:not(.settled) button[data-decision="deny"]'); if (b) b.click(); return true; });
      }
    } finally {
      await k.close(c.id);
      await k.putBack(was['agentTower.chat.claude.channels']).catch(() => {});
    }
  }

  /* ---------- an OpenCode page, its plan tab and, with its tab in front, the side bar's home page ---------- */
  async function openCodePage() {
    const oc = await opencode.open(t);
    if (!oc) return;
    const name = 'OpenCode';
    try {
      const f = oc.f;
      /* Ctrl+O with no thinking row on the page yet, and the rows that come after it. */
      await laterThoughts(f, oc.id, name, false);
      await thought(oc.id);
      await until(() => f.evaluate((s) => document.querySelectorAll(`#log ${s}`).length > 0 || null, THOUGHTS).catch(() => null), 10000, 100);
      await ctrlO(f, name, () => { const i = document.getElementById('input'); i.focus(); return document.activeElement === i; }, 'in the message box');
      await ctrlO(f, name, offTheBoxes, 'on the conversation');
      await homeKeys();

      /* A comment in the plan's tab: none added. */
      await dispatch(oc.id, { type: 'turnStart', turnId: 'box-other-keys-plan', at: Date.now() });
      await dispatch(oc.id, { type: 'permission', requestId: 'box-other-keys-plan-1', request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN,
        choices: [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'deny', label: 'No, keep planning' }] } });
      const tab = await until(async () => {
        for (const fr of page.frames()) {
          try { if (await fr.evaluate(() => document.body.classList.contains('plan-preview') && !!document.getElementById('content').textContent.trim())) return fr; } catch (_) { /* gone */ }
        }
        return null;
      }, 15000);
      if (check(!!tab, `${name}: the plan request opens the plan in a tab`)) {
        const picked = await tab.evaluate(() => {
          const body = document.querySelector('#content');
          const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const at = n.nodeValue.indexOf('read the parser');
            if (at < 0) continue;
            const r = document.createRange();
            r.setStart(n, at);
            r.setEnd(n, at + 'read the parser'.length);
            getSelection().removeAllRanges();
            getSelection().addRange(r);
            body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            return true;
          }
          return false;
        });
        const btn = picked && await until(() => tab.evaluate(() => { const b = document.querySelector('.plan-note-btn'); return b && !b.hidden || null; }), 5000);
        if (check(!!btn, `${name}: words selected in the plan offer Add comment`)) {
          await tab.click('.plan-note-btn');
          await altEnter(tab, `${name} a plan comment`, 'textarea.plan-note-input', () => !document.querySelector('.plan-note-form').hidden && document.querySelectorAll('#content .plan-note-mark').length === 0);
          await tab.press('textarea.plan-note-input', 'Escape').catch(() => {});
        }
      }
      await dispatch(oc.id, { type: 'turnEnd', turnId: 'box-other-keys-plan', reason: 'endTurn', at: Date.now() }).catch(() => {});
    } finally { await oc.close(); }
  }

  /* The home page's box, with the OpenCode tab in front: on a Mac, Ctrl+F and Ctrl+P its own. */
  async function homeKeys() {
    if (!KEYS.mac) return;
    const where = await ext('return api.test.sidebar();').catch(() => null);
    if (!check(!!where && !!where.viewId, 'home: the chat pages have a sidebar view', where)) return;
    if (where.current) await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('return vscode.commands.executeCommand(arg);', `${where.viewId}.focus`).catch(() => {});
    const h = await frameWith(page, '#homeInput', 20000);
    if (!check(!!h, 'home: the sidebar view shows its home page')) return;
    await h.click('#homeInput');
    await macField(h, 'home', '#homeInput');
    await h.evaluate(() => { const b = document.getElementById('homeInput'); b.value = ''; b.dispatchEvent(new Event('input')); return true; });
  }

  /* ---------- a Codex page ---------- */
  async function codexPage() {
    const name = 'Codex';
    await setting('agentTower.chat.codex.channels', [{ name: 'Other boxes stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(out, 'box-other-keys-codex'), FAKE_CODEX_LOG: path.join(out, 'box-other-keys-codex.jsonl') } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!f, 'a Codex conversation opens on the stand-in app-server')) return;
    const id = await f.evaluate(() => document.body.dataset.conversation || '');

    /* Ctrl+O on the conversation is the page's; in the message box it is VS Code's, as on Codex's own page. */
    await thought(id);
    await until(() => f.evaluate((s) => document.querySelectorAll(`#log ${s}`).length > 0 || null, THOUGHTS).catch(() => null), 10000, 100);
    await ctrlO(f, name, offTheBoxes, 'on the conversation');
    /* A row that comes after Ctrl+O opened the rows is drawn as Codex's page draws one: folded once its turn is over. */
    await f.evaluate(offTheBoxes);
    await page.keyboard.press(KEYS.thoughts);
    const opened = await until(async () => { const r = await rowsNow(f); return r && r.length && r.every((o) => o) ? r : null; }, 3000, 50);
    if (check(!!opened, `${name}: Ctrl+O on the conversation opens the thinking rows`, await rowsNow(f))) {
      await thought(id);
      const later = await until(async () => {
        const r = await rowsNow(f);
        const idle = await f.evaluate(() => document.body.dataset.status === 'idle').catch(() => false);
        return r && r.length > opened.length && idle && r[r.length - 1] === false ? r : null;
      }, 10000, 100);
      check(!!later, `${name}: the thinking row that comes after it is folded once its turn is over, as on Codex's page`, await rowsNow(f));
    }
    if (!KEYS.mac) {
      await f.evaluate(() => { const i = document.getElementById('input'); i.focus(); return true; });
      await f.evaluate(watchKeys);
      const before = await f.evaluate(thoughtsNow, THOUGHTS);
      await page.keyboard.press(KEYS.thoughts);
      await sleep(800);
      const r = await f.evaluate(fieldNow, '#input');
      const after = await f.evaluate(thoughtsNow, THOUGHTS);
      check(reached(r, 'Ctrl+o') && JSON.stringify(before) === JSON.stringify(after), `${name}: Ctrl+O in the message box opens no thinking row and goes on to VS Code`, { seen: r.seen, before, after });
      if (await quickOpen()) await closeQuickOpen();
    }

    /* The box that edits the last message: nothing sent. */
    await f.fill('#input', 'Reply with the single word ready.');
    await f.press('#input', 'Enter');
    const idle = await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && !!document.querySelector('#log .msg.user button.edit-msg')) || null).catch(() => null), 30000, 200);
    if (check(!!idle, `${name}: the message sent offers Edit message once its turn ends`)) {
      await f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.user button.edit-msg')].pop(); if (b) b.click(); return true; });
      const box = '#log .edit-box .edit-text';
      const sent = () => f.evaluate(() => document.querySelectorAll('#log .msg.user').length).catch(() => -1);
      const users = await sent();
      if (check(!!await until(() => f.evaluate((s) => !!document.querySelector(s) || null, box).catch(() => null), 5000, 100), `${name}: Edit message opens its box`)) {
        await altEnter(f, `${name} Edit message`, box, () => !!document.querySelector('#log .edit-box .edit-text') && !document.querySelector('#log .edit-box .edit-send').disabled);
        check((await sent()) === users, `${name}: and sends no edit`, { before: users, after: await sent() });
        await f.press(box, 'Escape').catch(() => {});
      }
    }
  }
}

module.exports = { run: sideLeftAsFound(run), keysOf };
