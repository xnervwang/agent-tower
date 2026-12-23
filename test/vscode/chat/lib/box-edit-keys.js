// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's editing keys, for test/vscode/chat/run.js on the fake backend: on a Claude Code page (the stand-in
 * claude program), a Codex page (the stand-in app-server) and an OpenCode page; the code under test is
 * chat/media/chat.js (the box's keys, putBox, undoPaste). Each key is pressed with the shortcut the test machine's
 * system uses (keysOf), and the box is read back:
 *   Select All          every word of the box selected
 *   caret and deletion  a word back and forward, the line's start and end, the box's start and end, a word deleted
 *                       back, and on a Mac the line deleted back to its start; with Shift, a word back and the line's
 *                       and box's start and end each select as they go
 *   Emacs keys          on a Mac: Ctrl+A, E, B, N, D, H and K; Ctrl+F and P on the Claude Code and OpenCode pages,
 *                       which keep them from VS Code's webview as Claude Code's panel does, while on the Codex page the
 *                       webview takes them as its Find and Print keys and they move nothing, as on Codex's own page
 *                       (every page leaves Ctrl+Y to the webview as its Redo key)
 *   Undo and Redo       words typed and undone, then redone, also with Ctrl+Y off a Mac, and with Cmd+Y on a Codex
 *                       page on a Mac
 *   cut, copy, paste    a selection cut and pasted at the start, then copied and pasted at the end
 *   a pick, undone      "@READ" typed, README.md taken from the @ list with Enter, and Undo bringing back "@READ" with
 *                       the caret after it, and Undo again taking back words typed
 *   a long paste, undone  on the Claude Code page, a paste longer than a message can hold goes in as a Pasted text card
 *                       in place of the selection; Undo takes the card off and leaves the box's words, and Undo again
 *                       brings the selection back (the OpenCode page's paste is the same code, and the fake model's
 *                       message limit is shorter than a paste must be to become a card)
 * On a Mac the keys VS Code does the work of (Select All, Undo, Redo, cut, copy and paste) are sent as the window
 * delivers them to a webview, with no editing command of their own for the page's browser (pressRaw): the browser
 * leaves them to the window, where Playwright's own Meta keys would have the browser select, undo or paste by itself
 * and hide a box that leaves the key unhandled. A key that did its work while another part of the window took the focus
 * from the page is read again once the page, its editor focused again, has put the focus back in the box. Afterwards the
 * step puts back agentTower.chat.codex.channels, which it points at the stand-in app-server for the Codex page.
 */
const path = require('path');
const claude = require('./t6-asks-claude');
const opencode = require('./opencode-turns');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');

/* The keys on `platform` (a process.platform value): the Cmd and Option keys on macOS, where Ctrl is the Emacs keys';
   the Ctrl keys, Home and End elsewhere. `raw` names those a Mac's window hands to VS Code, which the page's browser
   does nothing with by itself. */
function keysOf(platform) {
  const mac = platform === 'darwin';
  return Object.freeze({
    mac,
    selectAll: mac ? 'Meta+a' : 'Control+a',
    undo: mac ? 'Meta+z' : 'Control+z',
    redo: mac ? 'Meta+Shift+z' : 'Control+Shift+z',
    redoY: mac ? 'Meta+y' : 'Control+y',
    cut: mac ? 'Meta+x' : 'Control+x',
    copy: mac ? 'Meta+c' : 'Control+c',
    paste: mac ? 'Meta+v' : 'Control+v',
    wordBack: mac ? 'Alt+ArrowLeft' : 'Control+ArrowLeft',
    wordOn: mac ? 'Alt+ArrowRight' : 'Control+ArrowRight',
    deleteWord: mac ? 'Alt+Backspace' : 'Control+Backspace',
    lineStart: mac ? 'Meta+ArrowLeft' : 'Home',
    lineEnd: mac ? 'Meta+ArrowRight' : 'End',
    boxStart: mac ? 'Meta+ArrowUp' : 'Control+Home',
    boxEnd: mac ? 'Meta+ArrowDown' : 'Control+End',
    deleteLine: mac ? 'Meta+Backspace' : '',
    raw: mac ? Object.freeze(['Meta+a', 'Meta+z', 'Meta+Shift+z', 'Meta+y', 'Meta+x', 'Meta+c', 'Meta+v']) : Object.freeze([]),
  });
}
const KEYS = keysOf(process.platform);
/* Where a word forward stops from the start of "alpha beta": the next word's start on Windows, the word's end elsewhere. */
const WORD_ON = process.platform === 'win32' ? 6 : 5;

const TEXT = 'alpha beta\ngamma delta';
/* Long enough to go in as a Pasted text card. */
const LONG = Array.from({ length: 1200 }, (_, i) => `line ${i} of the long paste, to go in as a card`).join('\n');

/* CDP's bits for the modifiers of a key combination such as "Meta+Shift+z". */
function modifiersOf(parts) {
  return (parts.includes('Alt') ? 1 : 0) | (parts.includes('Control') ? 2 : 0) | (parts.includes('Meta') ? 4 : 0) | (parts.includes('Shift') ? 8 : 0);
}
/* Presses `combo` ("Meta+z", a letter last) the way macOS's window passes it to a webview: the key and its modifiers,
   with no editing command attached. */
async function pressRaw(cdp, combo) {
  const parts = combo.split('+');
  const letter = parts.pop();
  const modifiers = modifiersOf(parts);
  const code = `Key${letter.toUpperCase()}`;
  const keyCode = letter.toUpperCase().charCodeAt(0);
  const key = parts.includes('Shift') ? letter.toUpperCase() : letter;
  const mods = parts.map((m) => ({ Meta: ['Meta', 'MetaLeft', 91], Shift: ['Shift', 'ShiftLeft', 16], Control: ['Control', 'ControlLeft', 17], Alt: ['Alt', 'AltLeft', 18] }[m]));
  let held = 0;
  for (const [k, c, n] of mods) {
    held |= modifiersOf([k]);
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: held, key: k, code: c, windowsVirtualKeyCode: n, nativeVirtualKeyCode: n });
  }
  const ev = { modifiers, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
  for (const [k, c, n] of mods.reverse()) {
    held &= ~modifiersOf([k]);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: held, key: k, code: c, windowsVirtualKeyCode: n, nativeVirtualKeyCode: n });
  }
}

/* In the page: reads the box's words and selection, whether it has the focus, which list is open and how many rows it
   has, and the Pasted text cards over it. */
function boxNow() {
  const i = document.getElementById('input');
  const m = document.getElementById('menu');
  return { value: i ? i.value : null, start: i ? i.selectionStart : -1, end: i ? i.selectionEnd : -1, focused: document.activeElement === i,
    menu: m && !m.hidden ? m.dataset.kind || '' : '', rows: m && !m.hidden ? m.querySelectorAll('.menu-item').length : 0,
    cards: document.querySelectorAll('#attachments .att-pasted').length };
}
/* In the window: the element of the workbench that has the focus, with its words or label, for the log. */
function focusIn(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a) return 'nothing';
    const words = String(a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    return `${a.tagName.toLowerCase()}.${String(a.className || '').trim().split(/\s+/).slice(0, 3).join('.')}${words ? ` "${words}"` : ''}`;
  }).catch((e) => `(not read: ${e.message})`);
}

/* In the page: puts `words` in the box, with the input event typing fires, and selects from `start` to `end`. */
function putIn([words, start, end]) {
  const i = document.getElementById('input');
  i.focus();
  i.value = words;
  i.dispatchEvent(new Event('input'));
  i.setSelectionRange(start, end);
  return true;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  const read = (f) => f.evaluate(boxNow).catch((e) => ({ error: e.message }));
  /* Reads the box of page `f` until `want` is true of the reading or `ms` pass, since VS Code handles its side of a
     key a moment after the key. Returns the last reading and whether `want` was met. */
  const settle = async (f, want, ms = 3000) => {
    let last = null;
    const got = await until(async () => { last = await read(f); return want(last) ? last : null; }, ms, 50);
    return { r: got || last, held: !!got };
  };
  const at = (start, end = start) => (r) => r.start === start && r.end === end;
  const holds = (value, start, end = start) => (r) => r.value === value && r.start === start && r.end === end;

  /* Presses every key in turn in the box of page `f`, agent `name`'s page. */
  const keys = async (f, name, { codex = false, pastes = false } = {}) => {
    const set = async (words, start, end = start) => { await f.evaluate(putIn, [words, start, end]); await sleep(60); };
    const expect = async (what, key, want, ms) => {
      await press(key);
      let { r, held } = await settle(f, want, ms);
      /* The key did its work, but the page lost the focus as it was handled: another part of the window took it (seen in
         macOS's virtual machines), which leaves no element of the page focused. With the page's editor focused again,
         the page puts the focus back in the box, and it is read again. A key that moves the focus elsewhere in the page
         still fails. */
      if (held && !r.focused && !(await f.evaluate(() => document.hasFocus()).catch(() => true))) {
        console.log(`  note  ${name}: the page lost the focus after ${key}, to ${await focusIn(page)}; its editor is focused again`);
        await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;').catch(() => {});
        ({ r, held } = await settle(f, (x) => want(x) && x.focused, 3000));
      }
      check(held && r.focused, `${name}: ${what} (${key})`, r);
      return r;
    };
    await f.click('#input');
    await set(TEXT, 3);
    await expect('Select All selects every word of the box', KEYS.selectAll, at(0, TEXT.length));
    if (name === 'Claude Code') {
      await shot('bek1-claude-select-all', { features: ['message box editing keys'], part: '#workbench\\.parts\\.editor',
        expect: 'A Claude Code conversation with nothing sent. The message box holds two lines, "alpha beta" and "gamma delta", every word of both selected in the selection colour; nothing else in the box.' });
    }

    /* The caret, and the words it deletes. */
    await set(TEXT, 10);
    await expect('a word back puts the caret at the start of the word', KEYS.wordBack, at(6));
    await set(TEXT, 0);
    await expect('a word forward puts the caret past the word', KEYS.wordOn, at(WORD_ON));
    await set(TEXT, 10);
    await expect('deleting a word back removes the word before the caret', KEYS.deleteWord, holds(TEXT.replace('beta', ''), 6));
    await set(TEXT, 8);
    await expect('the line\'s start', KEYS.lineStart, at(0));
    await set(TEXT, 8);
    await expect('the line\'s end', KEYS.lineEnd, at(10));
    await set(TEXT, 15);
    await expect('the box\'s start', KEYS.boxStart, at(0));
    await set(TEXT, 3);
    await expect('the box\'s end', KEYS.boxEnd, at(TEXT.length));
    if (KEYS.deleteLine) {
      await set(TEXT, 8);
      await expect('deleting back to the line\'s start', KEYS.deleteLine, holds(TEXT.slice(8), 0));
    }
    /* With Shift, each selects as it goes. */
    await set(TEXT, 10);
    await expect('a word back with Shift selects the word', `Shift+${KEYS.wordBack}`, at(6, 10));
    await set(TEXT, 10);
    await expect('Shift and the line-start key select back to the line\'s start', `Shift+${KEYS.lineStart}`, at(0, 10));
    await set(TEXT, 0);
    await expect('Shift and the line-end key select on to the line\'s end', `Shift+${KEYS.lineEnd}`, at(0, 10));
    await set(TEXT, 3);
    await expect('Shift and the box-end key select on to the end of the box', `Shift+${KEYS.boxEnd}`, at(3, TEXT.length));
    await set(TEXT, 15);
    await expect('Shift and the box-start key select back to the start of the box', `Shift+${KEYS.boxStart}`, at(0, 15));

    /* The Emacs keys a Mac's text boxes have. */
    if (KEYS.mac) {
      await set(TEXT, 8);
      await expect('Ctrl+A puts the caret at the start of the line', 'Control+a', at(0));
      await set(TEXT, 3);
      await expect('Ctrl+E puts the caret at the end of the line', 'Control+e', at(10));
      await expect('Ctrl+B moves it back a character', 'Control+b', at(9));
      await set(TEXT, 3);
      await expect('Ctrl+N moves it down a line', 'Control+n', (r) => r.start === r.end && r.start > 10);
      await set(TEXT, 0);
      await expect('Ctrl+D deletes the character after the caret', 'Control+d', holds(TEXT.slice(1), 0));
      await set(TEXT, 1);
      await expect('Ctrl+H deletes the character before it', 'Control+h', holds(TEXT.slice(1), 0));
      await set(TEXT, 6);
      await expect('Ctrl+K deletes to the end of the line', 'Control+k', holds(TEXT.replace('beta', ''), 6));
      /* Ctrl+F and Ctrl+P, a character on and a line up: the box's own on the Claude Code and OpenCode pages, which
         keep them from VS Code's webview as Claude Code's panel does; the Codex page leaves them to the webview, which
         takes them as its Find and Print and moves nothing, as on Codex's own page. */
      for (const [combo, label, from, moved] of [['Control+f', 'Ctrl+F moves the caret a character on', 3, at(4)],
        ['Control+p', 'Ctrl+P moves it up a line', 14, (r) => r.start === r.end && r.start < 11]]) {
        await set(TEXT, from);
        if (!codex) { await expect(label, combo, moved); continue; }
        await press(combo);
        await sleep(600);
        const r = await read(f);
        check(r.start === from && r.end === from && r.focused, `${name}: ${label.split(' ')[0]} moves nothing, as on Codex's own page`, r);
      }
    }

    /* Undo and Redo of words typed. */
    await set('', 0);
    await page.keyboard.type('one two', { delay: 10 });
    await expect('Undo takes back the words typed', KEYS.undo, (r) => r.value === '');
    await expect('Redo brings them back', KEYS.redo, (r) => r.value === 'one two');
    if (!KEYS.mac || codex) {
      await expect('Undo takes them back again', KEYS.undo, (r) => r.value === '');
      await expect('the other Redo brings them back', KEYS.redoY, (r) => r.value === 'one two');
    }

    /* Cut, copy and paste. */
    await set('alpha beta', 6, 10);
    await expect('cut takes the selection out', KEYS.cut, holds('alpha ', 6));
    const cut = await call('return vscode.env.clipboard.readText();').catch(() => null);
    check(cut === 'beta', `${name}: and puts it on the clipboard`, cut);
    await set('alpha ', 0);
    await expect('paste puts it at the caret', KEYS.paste, holds('betaalpha ', 4));
    await set('betaalpha ', 4, 9);
    await expect('copy leaves the words as they are', KEYS.copy, at(4, 9), 600);
    const copied = await until(async () => { const c = await call('return vscode.env.clipboard.readText();').catch(() => null); return c === 'alpha' ? c : null; }, 3000, 100);
    check(copied === 'alpha', `${name}: and puts the selection on the clipboard`, copied);
    await set('betaalpha ', 10);
    await expect('and paste puts the copy at the caret', KEYS.paste, holds('betaalpha alpha', 15));

    /* Pick a file from the @ list, then undo the pick. */
    await set('', 0);
    await page.keyboard.type('@READ', { delay: 10 });
    const list = await settle(f, (r) => r.menu === 'at' && r.rows > 0, 8000);
    if (check(list.held, `${name}: "@READ" typed opens the list of files with a row in it`, list.r)) {
      await page.keyboard.press('Enter');
      const pick = await settle(f, (r) => r.value !== '@READ' && /README\.md/.test(r.value || '') && !r.menu, 3000);
      check(pick.held, `${name}: Enter puts the file in the box`, pick.r);
      await expect('Undo takes the pick back and leaves the caret after the words typed before it', KEYS.undo, holds('@READ', 5));
      await press('Escape');
      /* The browser decides how much typing one Undo takes back, and opening the list can end a run of typing. */
      await expect('and Undo again takes back words typed before it', KEYS.undo, (r) => r.value.length < 5 && '@READ'.startsWith(r.value));
    }
    await press('Escape');

    /* Paste a long text, then undo the paste. */
    if (pastes) {
      await set('alpha beta', 6, 10);
      await call('await vscode.env.clipboard.writeText(arg); return true;', LONG);
      await expect('a paste longer than a message can hold goes in as a Pasted text card in place of the selection', KEYS.paste,
        (r) => r.cards === 1 && r.value === 'alpha ', 5000);
      await expect('Undo takes the card off and leaves the words', KEYS.undo, (r) => r.cards === 0 && r.value === 'alpha ');
      await expect('and Undo again brings back the selection the paste replaced', KEYS.undo, (r) => r.cards === 0 && r.value === 'alpha beta');
    }
    await set('', 0);
  };

  /* The Claude Code page. */
  const cl = await claude.open(t, 'box-edit-keys');
  if (cl) {
    try { await keys(cl.page, 'Claude Code', { pastes: true }); } finally { await cl.close(); }
  }

  /* The Codex page. */
  const wasChannels = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Edit keys stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(out, 'box-edit-keys-codex'), FAKE_CODEX_LOG: path.join(out, 'box-edit-keys-codex.jsonl') } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const cx = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (check(!!cx, 'a Codex conversation opens on the stand-in app-server')) await keys(cx, 'Codex', { codex: true });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
  }

  /* The OpenCode page. */
  const oc = await opencode.open(t);
  if (oc) {
    try { await keys(oc.f, 'OpenCode'); } finally { await oc.close(); }
  }
  if (cdp) await cdp.detach().catch(() => {});
}

module.exports = { run, keysOf, pressRaw, WORD_ON };
