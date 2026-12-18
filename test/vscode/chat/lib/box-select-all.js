// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Select All in the message box, for test/vscode/chat/run.js on the fake backend, on a Claude Code page on the
 * stand-in claude program, a Codex page on the stand-in app-server and an OpenCode page (chat/media/composer.js
 * selectAllKey). On each page the platform's Select All selects every word of the box and no select all comes back to
 * the page from VS Code: the page counts the document's execCommand("selectAll") calls, which VS Code's webview makes
 * a few milliseconds after it is sent the key, and none comes within half a second. On the Claude Code page, three
 * times over, "/" typed opens the command menu, Esc closes it, Select All and Backspace empty the box and "@READ" typed
 * at once stays "@READ", with the list of files open; emptied the same way again, "/st" typed at once stays "/st", with
 * the command menu open. Then, the box empty and the conversation idle, Esc twice opens Rewind and Esc closes it, while
 * another key first, Enter, and then one Esc at once opens nothing: only Esc counts toward the two (chat/media/chat.js,
 * the box's keys), though the box looks for Select All first.
 */
const path = require('path');
const claude = require('./t6-asks-claude');
const opencode = require('./opencode-turns');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const SELECT_ALL = process.platform === 'darwin' ? 'Meta+a' : 'Control+a';
const WORDS = 'words to select';

/* In the page: from now on, the count of the document's execCommand("selectAll") calls in window.__selectAlls. */
function countSelectAlls() {
  if (window.__selectAlls !== undefined) { window.__selectAlls = 0; return true; }
  window.__selectAlls = 0;
  const ex = document.execCommand;
  document.execCommand = function (command, ...rest) {
    if (String(command).toLowerCase() === 'selectall') window.__selectAlls++;
    return ex.call(this, command, ...rest);
  };
  return true;
}
/* In the page: the box's words and selection, the open list's kind and the select alls counted. */
function boxNow() {
  const i = document.getElementById('input');
  const m = document.getElementById('menu');
  return { value: i ? i.value : null, start: i ? i.selectionStart : -1, end: i ? i.selectionEnd : -1, focused: document.activeElement === i,
    menu: m && !m.hidden ? m.dataset.kind || '' : '', echoes: window.__selectAlls };
}

/* In the page: whether the Rewind dialog shows. */
function rewindOpen() {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-rewind-box');
  return !!box && box.getClientRects().length > 0;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const read = (f) => f.evaluate(boxNow).catch((e) => ({ error: e.message }));
  /* Select All in the box of page `f` holding WORDS: every word selected, and no select all back from VS Code. */
  const selects = async (f, name) => {
    await f.fill('#input', WORDS);
    await f.click('#input');
    await f.evaluate(countSelectAlls);
    await page.keyboard.press(SELECT_ALL);
    await sleep(500);
    const r = await read(f);
    check(r.focused && r.start === 0 && r.end === WORDS.length, `${name}: ${SELECT_ALL} in the message box selects all of its words`, r);
    check(r.echoes === 0, `${name}: and no select all comes back to the page from VS Code within half a second`, r);
    await page.keyboard.press('Backspace');
  };

  /* The Claude Code page, and an @ typed at once into the box just emptied. */
  const cl = await claude.open(t, 'box-select-all');
  if (cl) {
    try {
      const f = cl.page;
      await selects(f, 'Claude Code');
      for (let i = 1; i <= 3; i++) {
        await f.click('#input');
        await page.keyboard.type('/');
        const slash = await until(async () => { const r = await read(f); return r.menu === 'slash' ? r : null; }, 5000, 100);
        check(!!slash, `Claude Code (${i}): "/" in the box opens the command menu`, await read(f));
        await page.keyboard.press('Escape');
        await sleep(300);
        await f.click('#input');
        await f.evaluate(countSelectAlls);
        await page.keyboard.press(SELECT_ALL);
        await page.keyboard.press('Backspace');
        await page.keyboard.type('@READ', { delay: 8 });
        const at = await until(async () => { const r = await read(f); return r.value === '@READ' && r.menu === 'at' ? r : null; }, 3000, 100);
        const r = at || await read(f);
        check(!!at && r.echoes === 0, `Claude Code (${i}): with the box emptied by Select All and Backspace, "@READ" typed at once stays "@READ" and opens the list of files`, r);
        if (i === 1) {
          await sleep(600);
          await shot('bsa1-claude-at-list', { features: ['message box select all'], part: '#workbench\\.parts\\.editor',
            expect: 'A Claude Code conversation with nothing sent. The message box holds "@READ", with the caret after it, and over the box the list of the workspace\'s files that answer it (or the words saying none is found); no other words in the box and no part of "@READ" selected.' });
        }
        /* The same for a command: "/st" typed at once into the box emptied again stays "/st" with the command menu
           open, its slash not taken by a select all coming back. */
        await page.keyboard.press('Escape');
        await f.evaluate(countSelectAlls);
        await page.keyboard.press(SELECT_ALL);
        await page.keyboard.press('Backspace');
        await page.keyboard.type('/st', { delay: 8 });
        const cmd = await until(async () => { const x = await read(f); return x.value === '/st' && x.menu === 'slash' ? x : null; }, 3000, 100);
        const c = cmd || await read(f);
        check(!!cmd && c.echoes === 0, `Claude Code (${i}): emptied the same way, "/st" typed at once stays "/st" and opens the command menu`, c);
        await page.keyboard.press('Escape');
        await f.fill('#input', '');
      }
      /* Esc twice in the empty box of the idle conversation opens Rewind; Enter and then one Esc does not. */
      await f.click('#input');
      await sleep(900);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      const twice = await until(async () => (await f.evaluate(rewindOpen).catch(() => false)) || null, 3000, 100);
      if (check(!!twice, 'Claude Code: Esc twice in the empty box of the idle conversation opens Rewind', await read(f))) {
        await page.keyboard.press('Escape');
        check(!!await until(async () => !(await f.evaluate(rewindOpen).catch(() => true)) || null, 3000, 100), 'Claude Code: and Esc closes it', null);
        await f.click('#input');
        await sleep(900);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await sleep(900);
        const once = await f.evaluate(rewindOpen).catch(() => null);
        check(once === false, 'Claude Code: Enter in the empty box and then one Esc at once opens nothing: only Esc counts toward the two', { rewind: once, box: await read(f) });
        if (once) await page.keyboard.press('Escape');
      }
    } finally { await cl.close(); }
  }

  /* The Codex page. */
  const wasChannels = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Select all stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(out, 'box-select-all-codex'), FAKE_CODEX_LOG: path.join(out, 'box-select-all-codex.jsonl') } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const cx = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (check(!!cx, 'a Codex conversation opens on the stand-in app-server')) await selects(cx, 'Codex');
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
  }

  /* The OpenCode page. */
  const oc = await opencode.open(t);
  if (oc) {
    try { await selects(oc.f, 'OpenCode'); } finally { await oc.close(); }
  }
}

module.exports = { run };
