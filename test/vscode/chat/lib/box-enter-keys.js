// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's keys around Enter, for test/vscode/chat/run.js on the fake backend: on a Claude Code page (the
 * stand-in claude program), a Codex page (the stand-in app-server) and the side bar's home page, with an OpenCode tab in
 * front (chat/media/enter-keys.js, chat/media/chat.js, chat/src/host/chat-sidebar.js). Each key is pressed with the shortcut
 * the test machine's system uses (keysOf). The box is read back, and the step notes whether the key reached the page's
 * window, where VS Code's webview hands it on to VS Code's own keys (a Ctrl+J that does not get there does not toggle
 * VS Code's panel):
 *   Shift+Enter, Alt+Enter   a new line on every page; Alt+Enter (Option+Enter on a Mac) goes on to VS Code, and the
 *                            keyboard stays in the page, out of VS Code's menu bar, once Alt is let go
 *   Ctrl+J                   a new line on the Claude Code and OpenCode pages, kept from VS Code off a Mac; on the Codex
 *                            page it puts nothing in the box and goes on to VS Code; with
 *                            agentTower.chat.ctrlJInsertsNewline off, the same on the Claude Code page
 *   Enter, Ctrl+Enter        each sends (Cmd+Enter on a Mac)
 *   the @ list open          on the Claude Code and OpenCode pages, Ctrl+Enter picks the selected file, Alt+Enter and
 *                            Ctrl+J start a new line
 *   useCtrlEnterToSend on    Enter a new line, Ctrl+Enter sends, on every page
 *   the home page            with a chat tab in front: Select All, Undo of words typed, Shift+Enter, Alt+Enter and Ctrl+J
 *                            new lines, Enter a new line while useCtrlEnterToSend is on, and sending with it off
 * The settings are put back as they were, and the secondary side bar left as the step found it.
 *
 * An OpenCode page's box takes these keys as a Claude Code page's does: media/chat.js gives both the same keydown, in
 * the panel's look (LOOK), whose only branch of an OpenCode page's own is on Esc (its rewind list), and the @ list is
 * the same on both; so the Claude Code page stands for both, and the OpenCode page here is only the tab in front of the
 * home page.
 */
const path = require('path');
const claude = require('./t6-asks-claude');
const opencode = require('./opencode-turns');
const { sideLeftAsFound } = require('./editor-room');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const SETTINGS = ['agentTower.chat.useCtrlEnterToSend', 'agentTower.chat.ctrlJInsertsNewline', 'agentTower.chat.codex.channels'];

/* The keys on `platform` (a process.platform value): Cmd with Enter on macOS, Ctrl with it elsewhere; Ctrl+J is Control
   on every system. */
function keysOf(platform) {
  const mac = platform === 'darwin';
  return Object.freeze({
    mac,
    send: mac ? 'Meta+Enter' : 'Control+Enter',
    altEnter: 'Alt+Enter',
    shiftEnter: 'Shift+Enter',
    ctrlJ: 'Control+j',
    selectAll: mac ? 'Meta+a' : 'Control+a',
    undo: mac ? 'Meta+z' : 'Control+z',
  });
}
const KEYS = keysOf(process.platform);

/* In the page: reads the box `id`'s words and caret, whether the box and the page have the focus, which list is open
   and its rows, and the keys that reached the page's window since watchKeys(). */
function boxNow(id) {
  const i = document.getElementById(id);
  const m = document.getElementById('menu');
  return { value: i ? i.value : null, start: i ? i.selectionStart : -1, end: i ? i.selectionEnd : -1, focused: document.activeElement === i,
    page: document.hasFocus(), menu: m && !m.hidden ? m.dataset.kind || '' : '', rows: m && !m.hidden ? m.querySelectorAll('.menu-item').length : 0,
    seen: (window.__enterKeysSeen || []).slice() };
}
/* In the page: from now on, the keys that reach its window (as VS Code's webview listens for them), each as "Ctrl+j". */
function watchKeys() {
  if (!window.__enterKeysWatch) {
    window.__enterKeysWatch = true;
    window.__enterKeysSeen = [];
    window.addEventListener('keydown', (e) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      window.__enterKeysSeen.push(`${e.ctrlKey ? 'Ctrl+' : ''}${e.metaKey ? 'Cmd+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${e.key}`);
    });
  }
  window.__enterKeysSeen.length = 0;
  return true;
}
/* In the page: puts `words` in the box `id`, with the input event typing fires, and the caret at their end. */
function putIn([id, words]) {
  const i = document.getElementById(id);
  i.focus();
  i.value = words;
  i.dispatchEvent(new Event('input'));
  i.setSelectionRange(words.length, words.length);
  return true;
}
/* In the window: whether its keyboard is in VS Code's menu bar. */
function inMenuBar() {
  const a = document.activeElement;
  return !!(a && a.closest && a.closest('.menubar'));
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = {};
  for (const k of SETTINGS) was[k] = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', k);
  const panelShown = () => page.locator('#workbench\\.parts\\.panel').first().isVisible().catch(() => false);

  /* The box `id` of page `f`: read it, fill it, or press a key in it and check the result; `name` labels the checks. */
  const boxOf = (f, name, id = 'input') => {
    const read = () => f.evaluate(boxNow, id).catch((e) => ({ error: e.message }));
    const set = async (words) => { await f.evaluate(putIn, [id, words]); await f.evaluate(watchKeys); await sleep(60); };
    /* Presses `key`, reads the box until `want` is met or `ms` pass, and checks that it was met with the box
       focused. */
    const expect = async (what, key, want, ms = 3000) => {
      await page.keyboard.press(key);
      let last = null;
      const got = await until(async () => { last = await read(); return want(last) ? last : null; }, ms, 50);
      const r = got || last;
      check(!!got && r.focused, `${name}: ${what} (${key})`, r);
      return r;
    };
    return { read, set, expect };
  };
  const reached = (r, key) => !!r && Array.isArray(r.seen) && r.seen.includes(key);
  const J = 'Ctrl+j';
  /* Waits up to ten seconds for page `f`'s turn to end, so that the next keys go to an idle page. */
  const idle = (f) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null).catch(() => null), 10000, 100);

  /* Presses every key in turn on the conversation page `f`; `name` labels the checks. */
  const keys = async (f, name, { codex = false } = {}) => {
    const b = boxOf(f, name);
    await f.click('#input');

    /* New lines. */
    await b.set('one');
    await b.expect('Shift+Enter starts a new line', KEYS.shiftEnter, (r) => r.value === 'one\n');
    await b.set('one');
    const alt = await b.expect('Alt+Enter starts a new line and sends nothing', KEYS.altEnter, (r) => r.value === 'one\n' && r.start === 4);
    check(reached(alt, 'Alt+Enter'), `${name}: and Alt+Enter goes on to VS Code`, alt && alt.seen);
    await sleep(400);
    const menuBar = await page.evaluate(inMenuBar).catch(() => null);
    const still = await b.read();
    check(menuBar === false && still.focused && still.page, `${name}: the box keeps the keyboard once Alt is let go, and VS Code's menu bar does not take it`, { menuBar, box: still });
    if (name === 'Claude Code') {
      await shot('bnk1-claude-alt-enter', { features: ['message box send and new line keys'], part: '#workbench\\.parts\\.editor',
        expect: 'A Claude Code conversation with nothing sent. The message box holds the word "one" on its first line and an empty second line with the caret on it; nothing was sent, and no menu of the window is open.' });
    }

    /* Ctrl+J: a new line on a Claude Code and an OpenCode page and nothing on a Codex page; off a Mac, only the Codex
       page passes it on to VS Code. */
    await b.set('one');
    const panelWas = await panelShown();
    if (codex) {
      await page.keyboard.press(KEYS.ctrlJ);
      await sleep(600);
      const r = await b.read();
      check(r.value === 'one', `${name}: Ctrl+J puts nothing in the box, as Codex's composer has no Ctrl+J`, r);
      check(reached(r, J), `${name}: and goes on to VS Code`, r.seen);
      /* VS Code's Toggle Panel, off a Mac: the step puts the panel back as it was and the keyboard back in the box. */
      if ((await panelShown()) !== panelWas) await call(`return vscode.commands.executeCommand(${panelWas ? '"workbench.action.togglePanel"' : '"workbench.action.closePanel"'});`).catch(() => {});
      await f.click('#input');
    } else {
      const r = await b.expect('Ctrl+J starts a new line', KEYS.ctrlJ, (x) => x.value === 'one\n');
      check(KEYS.mac ? reached(r, J) : !reached(r, J), KEYS.mac ? `${name}: and reaches VS Code on a Mac, where nothing is bound to it` : `${name}: and goes no further, so that VS Code does not toggle its panel`, r && r.seen);
      await sleep(400);
      check((await panelShown()) === panelWas, `${name}: VS Code's panel stays as it was`, { was: panelWas });
    }

    /* Enter and Ctrl+Enter send. */
    await b.set('sent with Enter');
    await b.expect('Enter sends', 'Enter', (r) => r.value === '', 5000);
    await sleep(300);
    await b.set('sent with Ctrl+Enter');
    await b.expect('Ctrl+Enter sends too', KEYS.send, (r) => r.value === '', 5000);
    await idle(f);

    /* With the @ list open (Claude Code and OpenCode pages only). */
    if (!codex) {
      const list = async () => {
        await b.set('');
        await page.keyboard.type('@READ', { delay: 10 });
        let last = null;
        const got = await until(async () => { last = await b.read(); return last.menu === 'at' && last.rows > 0 ? last : null; }, 8000, 50);
        return check(!!got, `${name}: "@READ" typed opens the list of files with a row in it`, last);
      };
      /* Esc only while the list is still open: with no list open, Esc would reach the page's own Esc action. */
      const away = async () => { if ((await b.read()).menu) await page.keyboard.press('Escape'); };
      if (await list()) await b.expect('with the list open, Ctrl+Enter picks the list\'s row and sends nothing', KEYS.send, (r) => /README\.md/.test(r.value || '') && !r.menu);
      await away();
      if (await list()) await b.expect('with the list open, Alt+Enter starts a new line', KEYS.altEnter, (r) => r.value === '@READ\n');
      await away();
      if (await list()) await b.expect('with the list open, Ctrl+J starts a new line', KEYS.ctrlJ, (r) => r.value === '@READ\n');
      await away();
    }

    /* useCtrlEnterToSend on: Enter is a new line and Ctrl+Enter sends. */
    await setting('agentTower.chat.useCtrlEnterToSend', true);
    await sleep(800);
    await b.set('one');
    await b.expect('with useCtrlEnterToSend on, Enter starts a new line', 'Enter', (r) => r.value === 'one\n');
    await b.set('one');
    await b.expect('and Alt+Enter too', KEYS.altEnter, (r) => r.value === 'one\n');
    await b.set('sent with Ctrl+Enter while the setting is on');
    await b.expect('and Ctrl+Enter sends', KEYS.send, (r) => r.value === '', 5000);
    await idle(f);
    await setting('agentTower.chat.useCtrlEnterToSend', was['agentTower.chat.useCtrlEnterToSend']);
    await sleep(800);

    /* ctrlJInsertsNewline off: Ctrl+J goes to VS Code. */
    if (name === 'Claude Code') {
      const off = await setting('agentTower.chat.ctrlJInsertsNewline', false).catch((e) => e.message);
      check(off === true, `${name}: agentTower.chat.ctrlJInsertsNewline can be turned off`, off);
      await sleep(800);
      await b.set('one');
      const panelBefore = await panelShown();
      await page.keyboard.press(KEYS.ctrlJ);
      await sleep(600);
      const r = await b.read();
      check(r.value === 'one' && reached(r, J), `${name}: with ctrlJInsertsNewline off, Ctrl+J puts nothing in the box and goes on to VS Code`, r);
      await setting('agentTower.chat.ctrlJInsertsNewline', was['agentTower.chat.ctrlJInsertsNewline']);
      if ((await panelShown()) !== panelBefore) await call(`return vscode.commands.executeCommand(${panelBefore ? '"workbench.action.togglePanel"' : '"workbench.action.closePanel"'});`).catch(() => {});
      await sleep(500);
    }
    await b.set('');
  };

  try {
    /* The Claude Code page. */
    const cl = await claude.open(t, 'box-enter-keys');
    if (cl) {
      try { await keys(cl.page, 'Claude Code'); } finally { await cl.close(); }
    }

    /* The Codex page. */
    try {
      await setting('agentTower.chat.codex.channels', [{ name: 'Enter keys stand-in', program: process.execPath, args: [FAKE_CODEX],
        env: { CODEX_HOME: path.join(out, 'box-enter-keys-codex'), FAKE_CODEX_LOG: path.join(out, 'box-enter-keys-codex.jsonl') } }]);
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
      const cx = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (check(!!cx, 'a Codex conversation opens on the stand-in app-server')) await keys(cx, 'Codex', { codex: true });
    } finally {
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      await setting('agentTower.chat.codex.channels', was['agentTower.chat.codex.channels']).catch(() => {});
    }

    /* The side bar's home page with an OpenCode tab in front. */
    const oc = await opencode.open(t);
    if (oc) {
      try {
        await homeKeys();
      } finally { await oc.close(); }
    }
  } finally {
    for (const k of SETTINGS) await setting(k, was[k]).catch(() => {});
  }

  /* The home page's box, with the OpenCode tab in front: a custom editor, which VS Code gives Undo and Redo to. */
  async function homeKeys() {
    const where = await ext('return api.test.sidebar();').catch(() => null);
    if (!check(!!where && !!where.viewId, 'home: the chat pages have a sidebar view', where)) return;
    if (where.current) await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await call('return vscode.commands.executeCommand(arg);', `${where.viewId}.focus`).catch(() => {});
    const h = await frameWith(page, '#homeInput', 20000);
    if (!check(!!h, 'home: the sidebar view shows its home page', await ext('return api.test.sidebar();').catch(() => null))) return;
    const front = await call('const a = vscode.window.tabGroups.activeTabGroup.activeTab; return !!a && a.input instanceof vscode.TabInputCustom && a.input.viewType === "agentTower.chat.chat";');
    check(front === true, 'home: the OpenCode conversation\'s tab is the editor in front', front);
    const b = boxOf(h, 'home', 'homeInput');
    await h.click('#homeInput');

    await b.set('alpha beta');
    await b.expect('Select All selects every word of the box', KEYS.selectAll, (r) => r.start === 0 && r.end === 'alpha beta'.length);
    await b.set('');
    await page.keyboard.type('one two', { delay: 10 });
    await b.expect('Undo takes back the words typed, even with a chat tab in front', KEYS.undo, (r) => r.value === '');
    await b.set('one');
    await b.expect('Shift+Enter starts a new line', KEYS.shiftEnter, (r) => r.value === 'one\n');
    await b.set('one');
    const alt = await b.expect('Alt+Enter starts a new line without starting a conversation', KEYS.altEnter, (r) => r.value === 'one\n');
    check(reached(alt, 'Alt+Enter'), 'home: and Alt+Enter goes on to VS Code', alt && alt.seen);
    await b.set('one');
    const j = await b.expect('Ctrl+J starts a new line', KEYS.ctrlJ, (r) => r.value === 'one\n');
    check(KEYS.mac ? reached(j, J) : !reached(j, J), KEYS.mac ? 'home: and Ctrl+J goes on to VS Code on a Mac' : 'home: and Ctrl+J goes no further', j && j.seen);
    await setting('agentTower.chat.useCtrlEnterToSend', true);
    await sleep(800);
    await b.set('one');
    await b.expect('with useCtrlEnterToSend on, Enter starts a new line', 'Enter', (r) => r.value === 'one\n');
    await setting('agentTower.chat.useCtrlEnterToSend', was['agentTower.chat.useCtrlEnterToSend']);
    await sleep(800);
    /* Last, since it replaces the home page: Enter starts a conversation in the view with the words typed. */
    await b.set('Reply with only the word home.');
    await page.keyboard.press('Enter');
    const started = await until(async () => ((await ext('return api.test.sidebar();').catch(() => null)) || {}).current || null, 20000);
    check(!!started, 'home: Enter starts a conversation in the sidebar with the words', await ext('return api.test.sidebar();').catch(() => null));
    if (started) await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), keysOf };
