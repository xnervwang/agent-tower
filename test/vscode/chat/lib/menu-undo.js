// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Undo and Redo from VS Code's Command Palette and its Edit menu while a chat tab is in front, for
 * test/vscode/chat/run.js on the fake backend, on a Claude Code page on the stand-in claude program and a Codex page on
 * the stand-in app-server (src/host/menu-undo.js, media/edit-history.js). VS Code gives the undo and redo commands to a
 * chat tab's own history, which holds nothing, ahead of its page. On each page, words typed in the message box and
 * then:
 *   the palette    its Undo takes the words back (some or all of them, as the browser groups typing) and its Redo
 *                  brings them back
 *   the Edit menu  from the window's own menu bar on Linux and Windows, opened with a click and its item taken with
 *                  the arrow keys and Enter: as in Claude Code's own panel, the box keeps its words, since the menu
 *                  bar takes the focus out of the page and VS Code leaves it on the window as the menu closes; a
 *                  Mac's menu bar is the system's, out of a page's reach, and leaves the focus where it was, so its
 *                  Undo runs the command as the next line does
 *   the command    undo and redo run as an extension runs them, with the focus left in the box
 * and on the Claude Code page also:
 *   no focus       with the box's focus taken off it and nothing else on the page focused, the palette's Undo takes
 *                  the box's words back, the box taking the focus again, as VS Code does in a webview
 *   elsewhere      with the focus in the Quick Open box, Undo there takes back what was typed there and leaves the
 *                  message box as it is
 * As the palette closes VS Code sometimes leaves the focus in the frame that holds the page, never moving it on into
 * the page, which cannot tell that from the focus being in another part of VS Code and so takes no Undo: a box left
 * as it was then is noted, not judged. The tab never shows unsaved changes. Each is tried with the window holding the
 * system's focus (lib/window-front.js),
 * which another program's window can take on a test machine. A note after each says what the page heard and when:
 * the host telling it of the command, and its focus coming and going. The channel settings are put back as they were.
 *
 * An OpenCode page takes Undo and Redo as a Claude Code page does: the host hands the command to whichever page has
 * the focus without asking its agent (src/host/menu-undo.js), and every page's edit-history.js is attached the same way
 * (media/chat.js EditHistory.attach), with no code of an OpenCode page's own on the box's focus or its edits.
 */
const path = require('path');
const claude = require('./t6-asks-claude');
const { keysOf, pressRaw } = require('./box-edit-keys');
const { front } = require('./window-front');
const probe = require('./menu-undo-probe');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const KEYS = keysOf(process.platform);
/* Where the window has a menu bar of its own to click: not on a Mac, whose menu bar is the system's. */
const MENU_BAR = process.platform !== 'darwin';
const WORDS = 'one two';
/* Whether box reading `r` holds the words typed with some of them taken back: how much one Undo takes back is the
   browser's, which on a Mac can end a run of typing at a space or a pause. */
const takenBack = (r) => typeof r.value === 'string' && r.value.length < WORDS.length && WORDS.startsWith(r.value);

/* In the page: the box's words, whether it has the page's focus, and where the focus is. */
function boxNow() {
  const i = document.getElementById('input');
  const a = document.activeElement;
  return { value: i ? i.value : null, focused: document.activeElement === i, frame: document.hasFocus(),
    active: a ? `${a.tagName}${a.id ? `#${a.id}` : ''}` : '' };
}
/* In the page: a record of the page's focus and of each Undo or Redo the host tells it of (src/host/menu-undo.js), with
   the milliseconds since the record was started, for the step's notes. */
function watch() {
  if (window.__menuUndoWatch) { window.__menuUndoWatch.at = performance.now(); window.__menuUndoWatch.events = []; return true; }
  const w = window.__menuUndoWatch = { at: performance.now(), events: [] };
  const note = (what) => w.events.push(`${what}@${Math.round(performance.now() - w.at)}${document.hasFocus() ? '+frame' : ''}`);
  window.addEventListener('focus', () => note('focus'));
  window.addEventListener('blur', () => note('blur'));
  window.addEventListener('message', (e) => { if (e.data && e.data.type === 'editHistory') note(`told-${e.data.command}`); });
  return true;
}
/* In the page: `words` in the box, the caret after them, as typed there. */
function putIn(words) {
  const i = document.getElementById('input');
  i.focus();
  i.value = words;
  i.dispatchEvent(new Event('input'));
  i.setSelectionRange(words.length, words.length);
  return true;
}
/* In the window: where its focus is, and whether the active tab shows unsaved changes. */
function windowNow() {
  const a = document.activeElement;
  const tab = document.querySelector('.editor-group-container.active .tab.active');
  return { active: a ? `${a.tagName}.${String(a.className || '').split(' ').slice(0, 2).join('.')}` : '', top: document.hasFocus(),
    dirty: !!tab && tab.classList.contains('dirty'), tab: tab ? tab.getAttribute('aria-label') || '' : '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  /* Whether VS Code says its window has the system's focus. */
  const focused = () => call('return vscode.window.state.focused === true;').catch(() => null);
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  const read = (f) => f.evaluate(boxNow).catch((e) => ({ error: e.message }));
  const settle = async (f, want, ms = 4000) => {
    let last = null;
    const got = await until(async () => { last = await read(f); return want(last) ? last : null; }, ms, 50);
    return { r: got || last, held: !!got };
  };

  /* Runs the Command Palette's command `label` ("Undo", "Redo"), opened with F1 as the keyboard opens it. */
  const palette = async (label) => {
    await page.keyboard.press('F1');
    const open = await until(() => page.evaluate(() => {
      const w = document.querySelector('.quick-input-widget');
      return !!w && getComputedStyle(w).display !== 'none' && !!document.activeElement && !!document.activeElement.closest('.quick-input-widget');
    }), 5000, 50);
    if (!open) return 'the Command Palette did not open';
    await page.keyboard.type(label, { delay: 10 });
    /* The row is lit with the arrow keys and taken with Enter, as the palette is used from the keyboard. */
    const lit = () => page.evaluate((l) => {
      const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')];
      const on = rows.find((r) => r.classList.contains('focused'));
      return { any: rows.some((r) => ((r.querySelector('.label-name') || {}).textContent || '').trim() === l),
        on: on ? ((on.querySelector('.label-name') || {}).textContent || '').trim() : '' };
    }, label);
    const listed = await until(async () => ((await lit()).any ? true : null), 5000, 50);
    if (!listed) { await page.keyboard.press('Escape'); return `no row "${label}" in the Command Palette`; }
    for (let n = 0; n < 40 && (await lit()).on !== label; n++) await page.keyboard.press('ArrowDown');
    if ((await lit()).on !== label) { await page.keyboard.press('Escape'); return `"${label}" not lit in the Command Palette`; }
    await page.keyboard.press('Enter');
    return '';
  };
  /* Runs the Edit menu's `label` ("Undo", "Redo") from the window's menu bar: the menu opened with a click on Edit,
     the item lit with the arrow keys and taken with Enter, as the menu's own keys take it (the menu does not take a
     click sent this way on its items). */
  const menu = async (label) => {
    const edit = page.locator('.menubar .menubar-menu-button').filter({ hasText: /^\s*Edit\s*$/ });
    if (!(await edit.count())) return 'no Edit in the window\'s menu bar';
    await edit.first().click();
    const item = page.locator('.monaco-menu .action-menu-item').filter({ has: page.locator('.action-label', { hasText: new RegExp(`^\\s*${label}\\s*$`) }) });
    try { await item.first().waitFor({ state: 'visible', timeout: 5000 }); } catch (_) { await page.keyboard.press('Escape'); return `no ${label} in the Edit menu`; }
    const lit = () => page.locator('.monaco-menu .action-item.focused .action-label').first().textContent({ timeout: 500 }).then((x) => String(x || '').trim(), () => '');
    for (let n = 0; n < 12 && (await lit()) !== label; n++) await page.keyboard.press('ArrowDown');
    if ((await lit()) !== label) { await page.keyboard.press('Escape'); return `${label} not lit in the Edit menu`; }
    await page.keyboard.press('Enter');
    const closed = await until(async () => !(await item.first().isVisible().catch(() => false)), 3000, 50);
    return closed ? '' : 'the Edit menu stayed open';
  };
  /* The command `id` run as an extension runs it, the focus where it is. */
  const command = async (id) => { await call('await vscode.commands.executeCommand(arg); return true;', id); return ''; };

  /* The box of page `f`, on agent `name`'s page. */
  const history = async (f, name, { more = false } = {}) => {
    /* Whether VS Code left the focus in the frame that holds the page, never moving it on into the page: it skips
       that move when the frame's report of losing the focus, sent on a timer, reaches it late, and the page, whose
       window.parent VS Code sets to its own window, cannot see the difference from the focus being elsewhere. */
    const keptOutside = async () => {
      const host = f.parentFrame();
      const h = host ? await host.evaluate(() => document.hasFocus()).catch(() => null) : null;
      const p = await f.evaluate(() => document.hasFocus()).catch(() => null);
      return h === true && p === false;
    };
    /* With `stays`, `want` has to hold of the box once the page has had longer than it waits for the focus. With
       `passed`, a box left as it was while VS Code kept the focus outside the page (keptOutside) is noted, not
       judged: the page is never told where the focus is then. */
    const expect = async (what, how, want, { stays = false, passed = false } = {}) => {
      /* The window has the system's focus, without which no page of it has the focus to give back: another
         program's window can take it on a test machine. */
      const raised = (await focused()) === true ? '' : await front(page, null, focused, 5000);
      await f.evaluate(watch).catch(() => false);
      /* The focus's time line in the window (W), the frame that holds the page (H) and the page (P), as
         lib/menu-undo-probe.js keeps it, with the editing commands the page ran. */
      const t0 = Date.now();
      const layers = [[page.mainFrame(), 'W'], [f.parentFrame(), 'H'], [f, 'P']].filter(([fr]) => !!fr);
      for (const [fr, l] of layers) await fr.evaluate(probe.watch, [t0, l]).catch(() => {});
      const failed = await how();
      if (stays) await sleep(1500);
      const { r, held } = await settle(f, want);
      const w = await page.evaluate(windowNow).catch(() => ({}));
      const events = await f.evaluate(() => (window.__menuUndoWatch || {}).events || []).catch(() => []);
      const system = await focused();
      const all = [];
      for (const [fr] of layers) all.push(...(await fr.evaluate(probe.takeWatch).catch(() => [])));
      all.sort((a, b) => a[0] - b[0]);
      const timeline = all.map(([ms, l, x]) => `${l}:${x}@${ms}`).join(' ');
      console.log(`  note  menu-undo: ${name}: ${what}: ${events.join(' ') || 'nothing heard'}${raised ? ` (the window put in front first: ${raised})` : ''}; ${timeline}`);
      const outside = !failed && !held && passed && (await keptOutside());
      if (outside) console.log(`  note  menu-undo: ${name}: ${what}: not taken, VS Code left the focus in the frame that holds the page`);
      check(!failed && (held || outside) && !w.dirty, `${name}: ${what}${outside ? ' (or, as here, VS Code left the focus outside the page)' : ''}`, { failed, box: r, window: w, events, system, raised });
      return r;
    };
    const typed = async () => {
      await f.click('#input');
      await f.evaluate(putIn, '');
      await sleep(60);
      await page.keyboard.type(WORDS, { delay: 10 });
      return (await settle(f, (r) => r.value === WORDS)).held;
    };
    if (!check(await typed(), `${name}: the words go in the box`, await read(f))) return;
    await expect('the Command Palette\'s Undo takes back the words typed in the box', () => palette('Undo'), takenBack, { passed: true });
    await expect('and its Redo brings them back', () => palette('Redo'), (r) => r.value === WORDS, { passed: true });
    if (name === 'Claude Code') {
      await shot('mu1-claude-palette-redo', { features: ['Undo and Redo from the menus'], part: '#workbench\\.parts\\.editor',
        expect: 'A Claude Code conversation with nothing sent. The message box holds the words "one two", brought back by the Command Palette\'s Redo after its Undo took them out; the tab\'s title shows no dot for unsaved changes.' });
    }
    /* As in Claude Code's own panel (lib/menu-undo-official.js notes it): the window's menu bar takes the focus out of
       the page, and as it closes VS Code does not give it back to a webview but leaves it on the window, where Undo
       and Redo have nothing to take back; the box keeps its words, past the time the page waits for the focus. */
    if (MENU_BAR) {
      await f.click('#input');
      await f.evaluate(putIn, WORDS);
      await expect('the Edit menu\'s Undo leaves the box\'s words, as Claude Code\'s panel leaves its own', () => menu('Undo'), (r) => r.value === WORDS, { stays: true });
      await expect('and so does its Redo', () => menu('Redo'), (r) => r.value === WORDS, { stays: true });
    }
    if (!check(await typed(), `${name}: the words go in the box for the commands`, await read(f))) return;
    await expect('undo run as an extension runs it, the focus in the box, takes them back', () => command('undo'), (r) => takenBack(r) && r.focused);
    await expect('and redo brings them back', () => command('redo'), (r) => r.value === WORDS && r.focused);
    if (!more) return;

    /* Nothing on the page focused: the box, which had the focus last, takes it again, as in VS Code's webviews. */
    if (!check(await typed(), `${name}: the words go in the box again`, await read(f))) return;
    await f.evaluate(() => { document.activeElement.blur(); return true; });
    const off = await read(f);
    check(off.active === 'BODY' && off.frame, `${name}: the box's focus taken off it, nothing on the page has it`, off);
    await expect('with nothing on the page focused, the Command Palette\'s Undo takes back the box\'s words, the box taking the focus again',
      () => palette('Undo'), (r) => takenBack(r) && r.focused, { passed: true });

    /* The focus elsewhere in VS Code: Undo is that box's, as VS Code has it. */
    await f.click('#input');
    await f.evaluate(putIn, WORDS);
    await call('await vscode.commands.executeCommand("workbench.action.quickOpen"); return true;');
    const quick = () => page.evaluate(() => { const a = document.activeElement; return a && a.closest && a.closest('.quick-input-widget') ? a.value : null; });
    const opened = await until(async () => (await quick()) === '', 5000, 50);
    if (check(opened, `${name}: Quick Open takes the focus`, await quick())) {
      await page.keyboard.type('xyz', { delay: 10 });
      await until(async () => (await quick()) === 'xyz', 3000, 50);
      await press(KEYS.undo);
      /* How much one Undo takes back there is VS Code's: its box takes each key as an edit of its own. */
      const back = await until(async () => { const v = await quick(); return typeof v === 'string' && v.length < 3 && 'xyz'.startsWith(v); }, 4000, 50);
      check(back, `${name}: with the focus in Quick Open's box, Undo (${KEYS.undo}) takes back what was typed there`, await quick());
      const box = await read(f);
      check(box.value === WORDS, `${name}: and leaves the message box as it was`, box);
      await page.keyboard.press('Escape');
    }
    const w = await page.evaluate(windowNow).catch(() => ({}));
    check(!w.dirty, `${name}: the tab shows no unsaved changes`, w);
  };

  /* The Claude Code page. */
  const cl = await claude.open(t, 'menu-undo');
  if (cl) {
    try { await history(cl.page, 'Claude Code', { more: true }); } finally { await cl.close(); }
  }

  /* The Codex page. */
  const wasChannels = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'Menu undo stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { CODEX_HOME: path.join(out, 'menu-undo-codex'), FAKE_CODEX_LOG: path.join(out, 'menu-undo-codex.jsonl') } }]);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const cx = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (check(!!cx, 'a Codex conversation opens on the stand-in app-server')) await history(cx, 'Codex');
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
  }
  if (cdp) await cdp.detach().catch(() => {});
}

module.exports = { run, MENU_BAR };
