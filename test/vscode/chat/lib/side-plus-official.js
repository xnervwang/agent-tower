// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the official extensions do with their own New Session in the side bar on a new conversation that has had no
 * message, for test/vscode/chat/run.js (step side-plus-official), so that Agent Tower's chat sidebar (lib/side-plus.js)
 * can be held against them. Each runs in a VS Code of its own with only that extension, its view in the secondary side
 * bar about 320px wide:
 *   Claude Code   anthropic.claude-code at CLAUDE (AGENT_TOWER_CHAT_CLAUDE_OFFICIAL names another; without it the package
 *                 of this version beside the repository is taken, lib/official-package.js), on the stand-in claude
 *                 program through its process wrapper (lib/cc-compare.js writeWrapper()); the + in its view's title bar,
 *                 Claude Code: New Session from the Command Palette, its new conversation key (with
 *                 claudeCode.enableNewConversationShortcut on), the + once the permission mode was moved on with
 *                 Shift+Tab, each of those three once the other model of the stand-in's two
 *                 (helper/stand-in-profiles/side-plus-models.js) was picked with Switch model, and the + once more with
 *                 no model picked; each time noting the model and the mode its buttons show, the model the new
 *                 session's program was started with (--model), the ones it was asked to move to (set_model and the
 *                 flag settings), the model of the user settings it read, and Claude Code's settings (claudeCode.*)
 *                 before and after
 *   Codex         openai.chatgpt at the version the comparisons pin (lib/cx-compare.js official()), its codex given a model
 *                 provider that needs no sign-in (lib/cx-scope-official.js CONFIG); the New chat button on its page, and
 *                 Ctrl+N (Cmd+N on macOS), its New Chat key, with the keyboard in its box
 * Each is used on the new conversation's page with the box empty, then with WORDS typed in it. Before each, the page's
 * document and its box are marked; for TRACE_MS after, the page is read every TRACE_EVERY_MS: whether its frame is gone,
 * whether the document and the box are the ones marked, what the box holds, where the keyboard is and the first words of
 * the page. Each round goes to <out>/side-plus-official/<extension>.json with a picture of the side bar before and after;
 * the checks fail only when a round could not be taken.
 */
const fs = require('fs');
const path = require('path');
const cx = require('./cx-compare');
const cc = require('./cc-compare');
const { CONFIG } = require('./cx-scope-official');

const CLAUDE = 'anthropic.claude-code@2.1.352';
const claudeOfficial = () => require('./official-package').pick(CLAUDE, 'AGENT_TOWER_CHAT_CLAUDE_OFFICIAL');
const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const TRUST = path.join(__dirname, '..', '..', '..', '..', 'src', 'engines', 'claude', 'trust.js');
const SIDE = '#workbench\\.parts\\.auxiliarybar';
/* A message box: Claude Code's is contenteditable with a value other than "true". */
const BOX = '[contenteditable]:not([contenteditable="false"]), textarea';
const WORDS = 'side plus words';
const TRACE_MS = 8000;
const TRACE_EVERY_MS = 250;
const NEW_KEY = process.platform === 'darwin' ? 'Meta+n' : 'Control+n';

/* In a page: marks its document and its lowest message box with `mark`. */
function markPage(mark) {
  const boxes = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  boxes.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  window.__sidePlus = mark;
  if (boxes[0]) boxes[0].dataset.sidePlus = String(mark);
  return !!boxes[0];
}

/* In a page: what it shows of `mark` (markPage()), its box and the keyboard. */
function readPage(mark) {
  const boxes = [...document.querySelectorAll('[contenteditable]:not([contenteditable="false"]), textarea')].filter((e) => e.getClientRects().length);
  boxes.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
  const box = boxes[0] || null;
  const a = document.activeElement;
  return {
    document: window.__sidePlus === mark, sameBox: !!box && box.dataset.sidePlus === String(mark),
    box: box ? (box.tagName === 'TEXTAREA' ? box.value : box.innerText).replace(/\u200b/g, '').trim() : null,
    keyboard: !document.hasFocus() ? 'not this page' : box && (a === box || box.contains(a)) ? 'its box' : `its page (${a ? (a.getAttribute('aria-label') || a.id || a.tagName.toLowerCase()) : ''})`,
    head: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 160),
    /* Claude Code's model and permission mode buttons, by the words on them. */
    model: (([...document.querySelectorAll('button')].find((b) => /Switch model/.test(b.getAttribute('title') || b.getAttribute('aria-label') || '')) || {}).innerText || '').trim(),
    mode: (([...document.querySelectorAll('button')].find((b) => /Shift\+Tab/.test(b.getAttribute('title') || '')) || {}).innerText || '').trim(),
  };
}

/* In a page: its buttons, by name, title and words. */
function buttonsOf() {
  return [...document.querySelectorAll('button, [role="button"]')].filter((e) => e.getClientRects().length)
    .map((b) => ({ label: (b.getAttribute('aria-label') || '').trim(), title: (b.getAttribute('title') || '').trim(), text: (b.innerText || '').trim().slice(0, 40) }))
    .slice(0, 120);
}

/* The shown page of extension `extId` in the secondary side bar that has a message box, or null. */
async function sideFrame(page, extId) {
  const r = await page.locator(SIDE).first().boundingBox().catch(() => null);
  if (!r) return null;
  const re = new RegExp(`[?&]extensionId=${extId.replace(/\./g, '\\.')}(&|$)`, 'i');
  for (const f of page.frames()) {
    try {
      const outer = f.parentFrame();
      if (!outer || !re.test(outer.url())) continue;
      if (!(await f.evaluate((sel) => !!document.querySelector(sel), BOX))) continue;
      let top = f;
      while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
      const el = top.parentFrame() ? await top.frameElement() : null;
      const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
      if (b && b.width > 50 && b.x + b.width / 2 >= r.x && b.x + b.width / 2 <= r.x + r.width && b.y + b.height / 2 >= r.y && b.y + b.height / 2 <= r.y + r.height) return f;
    } catch (_) { /* a frame going away */ }
  }
  return null;
}

/* t: corpusT of run.js */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note, env, folder } = t;
  const dir = path.join(out, 'side-plus-official');
  fs.mkdirSync(dir, { recursive: true });

  /* One round on extension `extId`'s page in VS Code `v`: `typed` words in the box first or none, then `press()`;
     resolves to what was seen, or null when there was no page to use. */
  const round = async (v, name, extId, n, typed, press, extra = async () => ({}), prep = null) => {
    const f = await until(() => sideFrame(v.page, extId), 60000, 300);
    if (!f) {
      /* What the VS Code showed instead: its picture and every frame's address and first words. */
      await v.page.screenshot({ path: path.join(dir, `${name}-${n}-no-page.png`) }).catch(() => {});
      const frames = [];
      for (const x of v.page.frames()) frames.push({ url: x.url().slice(0, 300), text: await x.evaluate(() => (document.body ? document.body.innerText : '').slice(0, 400)).catch((e) => `not read: ${e.message}`) });
      fs.writeFileSync(path.join(dir, `${name}-${n}-no-page.json`), JSON.stringify(frames, null, 1));
      return null;
    }
    await cx.dismissDialogs(v.page).catch(() => {});
    await cx.settled(f).catch(() => {});
    const mark = n;
    await f.evaluate(markPage, mark).catch(() => false);
    await f.locator(`[data-side-plus="${mark}"]`).first().click({ timeout: 8000 }).catch(() => {});
    const prepped = prep ? await prep(f, mark) : null;
    if (prep) await f.locator(`[data-side-plus="${mark}"]`).first().click({ timeout: 8000 }).catch(() => {});
    if (typed) await v.page.keyboard.type(typed).catch(() => {});
    await sleep(400);
    const before = { ...(await f.evaluate(readPage, mark).catch((e) => ({ error: e.message }))), ...(await extra()), ...(prepped ? { prepped } : {}) };
    const buttons = await f.evaluate(buttonsOf).catch(() => []);
    await v.page.locator(SIDE).first().screenshot({ path: path.join(dir, `${name}-${n}-before.png`) }).catch(() => {});
    const how = await press(f);
    const trace = [];
    const t0 = Date.now();
    let last = '';
    while (Date.now() - t0 < TRACE_MS) {
      const gone = f.isDetached();
      const seen = gone ? null : await f.evaluate(readPage, mark).catch((e) => ({ error: String(e.message).slice(0, 80) }));
      const now = await sideFrame(v.page, extId);
      const fresh = now && now !== f ? await now.evaluate(readPage, mark).catch(() => null) : null;
      const s = { gone, seen, other: !!fresh, fresh, ...(await extra()) };
      const key = JSON.stringify(s);
      if (key !== last) { trace.push({ ms: Date.now() - t0, ...s }); last = key; }
      await sleep(TRACE_EVERY_MS);
    }
    await v.page.locator(SIDE).first().screenshot({ path: path.join(dir, `${name}-${n}-after.png`) }).catch(() => {});
    const after = trace[trace.length - 1] || null;
    note(`side-plus-official ${name} round ${n} (${typed ? `"${typed}" typed` : 'box empty'}, ${how}): before ${JSON.stringify(before)}; after ${JSON.stringify(after)}`);
    return { round: n, typed, how, before, buttons, trace, after };
  };

  // Claude Code.
  let v = null;
  const claude = { extension: claudeOfficial(), rounds: [] };
  try {
    const cdir = path.join(dir, 'claude');
    const gates = path.join(cdir, 'gates');
    fs.mkdirSync(gates, { recursive: true });
    const calls = path.join(cdir, 'wrapper-calls.txt');
    const standInLog = path.join(cdir, 'stand-in.jsonl');
    const made = cc.writeWrapper({ dir: cdir, calls, env: { T7_BG_GATES: gates, CLAUDE_STAND_IN_LOG: standInLog, CLAUDE_STAND_IN_PROFILE: 'side-plus-models' } });
    if (made.error) note(`side-plus-official: ${made.error}`);
    let trusted = null;
    try { trusted = require(TRUST).trustFolder(folder, { env }).trusted; } catch (e) { trusted = String(e.message); }
    claude.trusted = trusted;
    v = await instance('side-plus-official-claude', { install: [claudeOfficial()], tower: false, settings: {
      'claudeCode.claudeProcessWrapper': made.wrapper, 'claudeCode.disableLoginPrompt': true, 'claudeCode.hideOnboarding': true,
      'claudeCode.initialPermissionMode': 'default', 'claudeCode.preferredLocation': 'sidebar', 'claudeCode.enableNewConversationShortcut': true } });
    claude.version = await v.call('const x = vscode.extensions.getExtension("anthropic.claude-code"); return x ? x.packageJSON.version : "";').catch(() => '');
    await v.call('await vscode.commands.executeCommand("claude-vscode.sidebar.open"); return true;').catch(() => {});
    await cc.internals.sideWidth(v, 320).catch(() => {});
    const sessions = () => { try { return fs.readFileSync(calls, 'utf8').split('\n').filter((l) => / --input-format /.test(` ${l} `)).length; } catch (_) { return 0; } };
    /* The + in the view's title bar, else the command it runs. The pointer goes to the side bar's title bar first,
       where its actions are: the middle of the side bar is the view's webview, in a layer VS Code puts over the part
       from outside it, so a hover of the part never reaches it and waits out Playwright's timeout. */
    const plus = async () => {
      const b = v.page.locator(`${SIDE} .title-actions .action-label[aria-label^="New Session"]`).first();
      const hovered = await v.page.locator(`${SIDE} .composite.title`).first().hover({ timeout: 5000 }).then(() => '', (e) => String((e && e.message) || e).split('\n')[0].slice(0, 160));
      if (await b.count().catch(() => 0)) { try { await b.click({ timeout: 8000 }); return hovered ? `the + in the title bar, its title bar not hovered first: ${hovered}` : 'the + in the title bar'; } catch (_) { /* below */ } }
      await v.call('await vscode.commands.executeCommand("claude-vscode.sideBar.newSession"); return true;').catch(() => {});
      return 'claude-vscode.sideBar.newSession';
    };
    const tabs = () => v.call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /claudeVSCodePanel$/.test((x.input && x.input.viewType) || "")).length;').catch(() => -1);
    /* The program started last, as the stand-in's log has it: its pid, the model its --model named ('' without one),
       the models set_model and the flag settings (apply_flag_settings, null to hand it back) asked it for, in order, and
       the model of the user settings as it read them last. */
    const program = () => {
      let lines = [];
      try { lines = fs.readFileSync(standInLog, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean); } catch (_) { return null; }
      const starts = lines.filter((l) => Array.isArray(l.args) && l.args.includes('--input-format'));
      const last = starts[starts.length - 1];
      if (!last) return null;
      const a = last.args;
      const i = a.indexOf('--model');
      const joined = a.find((x) => String(x).startsWith('--model='));
      return { pid: last.pid, model: i >= 0 ? String(a[i + 1] || '') : joined ? joined.slice(8) : '',
        setModel: lines.filter((l) => l.pid === last.pid && l.control === 'set_model').map((l) => l.model),
        flagModel: lines.filter((l) => l.pid === last.pid && l.control === 'apply_flag_settings' && l.settings && 'model' in l.settings).map((l) => l.settings.model),
        userModel: ([...lines].reverse().find((l) => l.pid === last.pid && typeof l.userModel === 'string') || {}).userModel };
    };
    const extra = async () => ({ sessionsStarted: sessions(), tabs: await tabs(), program: program() });
    /* Claude Code's settings of the window (claudeCode.*), as they are now. */
    const settingsNow = () => v.call('return JSON.parse(JSON.stringify(vscode.workspace.getConfiguration("claudeCode")));').catch((e) => ({ error: String(e.message).slice(0, 120) }));
    /* Claude Code: New Session from the Command Palette, as a user picks it there. */
    const palette = async () => {
      await v.page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+p' : 'Control+Shift+p').catch(() => {});
      await sleep(700);
      await v.page.keyboard.type('Claude Code: New Session').catch(() => {});
      await sleep(900);
      const row = await v.page.evaluate(() => { const r = document.querySelector('.quick-input-widget .monaco-list-row.focused'); return r ? r.innerText.replace(/\s+/g, ' ').trim() : ''; }).catch(() => '');
      await v.page.keyboard.press('Enter').catch(() => {});
      return `the Command Palette's "${row}"`;
    };
    /* Claude Code's new conversation key, with the keyboard in the box (claudeCode.enableNewConversationShortcut on). */
    const newKey = async () => { await v.page.keyboard.press(process.platform === 'darwin' ? 'Meta+n' : 'Control+n').catch(() => {}); return 'its new conversation key'; };
    /* The permission mode moved on with Shift+Tab in the box, and another model picked in the model menu. */
    const nextMode = async (f, mark) => {
      const was = (await f.evaluate(readPage, mark).catch(() => ({}))).mode;
      await v.page.keyboard.press('Shift+Tab').catch(() => {});
      await sleep(600);
      return { mode: [was, (await f.evaluate(readPage, mark).catch(() => ({}))).mode] };
    };
    /* Switch model opened and the row of `name` (the words it starts with) picked. */
    const toModel = (name) => async (f, mark) => {
      const was = (await f.evaluate(readPage, mark).catch(() => ({}))).model;
      await f.locator('button[title="Switch model"], button[aria-label="Switch model"], [role="combobox"][title^="Switch model"]').first().click({ timeout: 8000 }).catch(() => {});
      await sleep(800);
      const seen = await f.evaluate((want) => {
        const rows = [...document.querySelectorAll('[role="option"], [role="menuitem"], [role="menuitemradio"]')].filter((e) => e.getClientRects().length);
        const words = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
        for (const e of document.querySelectorAll('[data-side-plus-model]')) e.removeAttribute('data-side-plus-model');
        const row = rows.find((e) => words(e).startsWith(want));
        if (row) row.setAttribute('data-side-plus-model', '');
        return { items: rows.map(words), pick: row ? words(row) : '' };
      }, name).catch(() => ({ items: [], pick: '' }));
      if (seen.pick) await f.locator('[data-side-plus-model]').first().click({ timeout: 8000 }).catch(() => {});
      else await v.page.keyboard.press('Escape').catch(() => {});
      await sleep(800);
      return { ...seen, model: [was, (await f.evaluate(readPage, mark).catch(() => ({}))).model] };
    };
    const second = toModel('Stand-in 2');
    for (const [n, typed, press, prep] of [[1, '', plus], [2, WORDS, plus], [3, WORDS, palette], [4, WORDS, newKey], [5, WORDS, plus, nextMode],
      [6, WORDS, plus, second], [7, WORDS, palette, second], [8, WORDS, newKey, second], [9, WORDS, plus]]) {
      const settingsBefore = await settingsNow();
      const r = await round(v, 'claude', 'anthropic.claude-code', n, typed, press, extra, prep || null);
      check(!!r, `side-plus-official: Claude Code's side bar shows a new conversation's page for round ${n}`, r ? undefined : 'no page with a message box in 60 s');
      if (r) claude.rounds.push({ ...r, settings: { before: settingsBefore, after: await settingsNow() } });
      /* A round that opened Claude Code in a tab leaves it to the side bar again. */
      if (r && (await tabs()) > 0) {
        await v.call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("claude-vscode.sidebar.open"); return true;').catch(() => {});
      }
    }
    await shot('side-plus-official-01-claude', { on: v.page, part: SIDE, features: ['side-plus-official'],
      expect: "Claude Code's own view in the secondary side bar, in a VS Code where only Claude Code is installed, after its + was clicked on a new conversation with words typed in the box." });
  } catch (e) {
    check(false, "side-plus-official: every round on Claude Code's side bar finished without an error", (e && e.stack) || String(e));
  } finally {
    fs.writeFileSync(path.join(dir, 'claude.json'), JSON.stringify(claude, null, 1));
    if (v) await v.close().catch(() => {});
  }

  // Codex.
  v = null;
  const codex = { extension: cx.official(), rounds: [] };
  try {
    const home = path.join(dir, 'codex-home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.toml'), CONFIG);
    v = await instance('side-plus-official-codex', { install: [cx.official()], tower: false, extra: { CODEX_HOME: home } });
    codex.version = await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '');
    await v.call('await vscode.commands.executeCommand("chatgpt.openSidebar"); return true;').catch(() => {});
    await cc.internals.sideWidth(v, 320).catch(() => {});
    /* The New chat button on its page, else the command its key runs. */
    const newChat = async (f) => {
      const found = await f.evaluate(() => {
        const all = [...document.querySelectorAll('button, [role="button"]')].filter((e) => e.getClientRects().length);
        const name = (b) => (b.getAttribute('aria-label') || b.getAttribute('title') || b.innerText || '').trim();
        const b = all.find((x) => /^new chat$/i.test(name(x))) || all.find((x) => /^(new (chat|thread|task)|start new chat)/i.test(name(x)));
        for (const e of document.querySelectorAll('[data-side-plus-new]')) e.removeAttribute('data-side-plus-new');
        if (b) b.setAttribute('data-side-plus-new', '');
        return b ? name(b) : '';
      }).catch(() => '');
      if (found) { try { await f.locator('[data-side-plus-new]').first().click({ timeout: 8000 }); return `the page's "${found}" button`; } catch (_) { /* below */ } }
      await v.call('await vscode.commands.executeCommand("chatgpt.newChat"); return true;').catch(() => {});
      return 'chatgpt.newChat (no New chat button on the page)';
    };
    const key = async () => { await v.page.keyboard.press(NEW_KEY).catch(() => {}); return NEW_KEY; };
    for (const [n, typed, press] of [[1, '', newChat], [2, WORDS, newChat], [3, WORDS, key]]) {
      const r = await round(v, 'codex', 'openai.chatgpt', n, typed, press);
      check(!!r, `side-plus-official: Codex's side bar shows a new chat's page for round ${n}`, r ? undefined : 'no page with a message box in 60 s');
      if (r) codex.rounds.push(r);
    }
    await shot('side-plus-official-02-codex', { on: v.page, part: SIDE, features: ['side-plus-official'],
      expect: "Codex's own view in the secondary side bar, in a VS Code where only Codex is installed, after New chat was used on a new chat with words typed in the box." });
  } catch (e) {
    check(false, "side-plus-official: every round on Codex's side bar finished without an error", (e && e.stack) || String(e));
  } finally {
    fs.writeFileSync(path.join(dir, 'codex.json'), JSON.stringify(codex, null, 1));
    if (v) await v.close().catch(() => {});
  }
}

/* In a page: the menu Codex's composer has open for "+" or "/", read from its Sketch row: { lines, sketch, icon }, the
   lines of words in the list that holds the row, the row's own words, and whether the row shows an icon (an image or a
   drawing); null while no row shows "Draw a sketch". The row is the largest element around those words no taller
   than 40 pixels, and the list the first one around the row taller than 60. */
function menuRows() {
  const words = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
  const leaf = [...document.querySelectorAll('body *')].find((e) => e.getClientRects().length > 0 && words(e) === 'Draw a sketch');
  if (!leaf) return null;
  let row = leaf;
  while (row.parentElement && row.parentElement.getBoundingClientRect().height <= 40) row = row.parentElement;
  let list = row;
  while (list.parentElement && list.parentElement !== document.body && list.getBoundingClientRect().height <= 60) list = list.parentElement;
  return { lines: (list.innerText || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 40), sketch: words(row), icon: !!row.querySelector('img, svg') };
}

/*
 * Codex's own side bar on a new chat's page, for the step side-sketch-official, in a VS Code with only that extension
 * and its view about 320px wide, as run() has it: its "+" (Add files and more) opened, and "/ske" typed in its box,
 * each with the rows its menu lists and a picture of the side bar, beside those of the chat sidebar's Sketch
 * (lib/side-sketch.js). What was seen goes to <out>/side-sketch-official/codex.json.
 */
async function runSketch(t) {
  const { check, shot, until, sleep, out, instance, note } = t;
  const dir = path.join(out, 'side-sketch-official');
  fs.mkdirSync(dir, { recursive: true });
  let v = null;
  const seen = { extension: cx.official() };
  try {
    const home = path.join(dir, 'codex-home');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.toml'), CONFIG);
    v = await instance('side-sketch-official', { install: [cx.official()], tower: false, extra: { CODEX_HOME: home } });
    seen.version = await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '');
    await v.call('await vscode.commands.executeCommand("chatgpt.openSidebar"); return true;').catch(() => {});
    await cc.internals.sideWidth(v, 320).catch(() => {});
    const f = await until(() => sideFrame(v.page, 'openai.chatgpt'), 60000, 300);
    if (!check(!!f, "side-sketch-official: Codex's side bar shows a new chat's page", f ? undefined : 'no page with a message box in 60 s')) return;
    await cx.dismissDialogs(v.page).catch(() => {});
    await cx.settled(f).catch(() => {});
    const sketchRow = (m) => !!m && /^Sketch\b/.test(m.sketch) && m.icon;
    await f.getByRole('button', { name: 'Add files and more' }).first().click({ timeout: 10000 }).catch(() => {});
    seen.plus = await until(async () => { const r = await f.evaluate(menuRows).catch(() => null); return sketchRow(r) ? r : null; }, 10000) || await f.evaluate(menuRows).catch(() => null);
    check(sketchRow(seen.plus), "side-sketch-official: Codex's \"+\" on its blank page lists Sketch with its icon", seen.plus);
    await shot('side-sketch-official-01-codex', { on: v.page, part: SIDE, features: ['side-sketch-official'],
      expect: "Codex's own view in the secondary side bar, in a VS Code where only Codex is installed, on a new chat's page with the menu of its + open; among its rows Sketch with its icon." });
    await v.page.keyboard.press('Escape').catch(() => {});
    await sleep(300);
    await f.locator(BOX).last().click({ timeout: 8000 }).catch(() => {});
    await v.page.keyboard.type('/ske').catch(() => {});
    seen.slash = await until(async () => { const r = await f.evaluate(menuRows).catch(() => null); return sketchRow(r) ? r : null; }, 10000) || await f.evaluate(menuRows).catch(() => null);
    check(sketchRow(seen.slash), "side-sketch-official: Codex's \"/\" finds Sketch for \"ske\", with its icon", seen.slash);
    await shot('side-sketch-official-02-codex', { on: v.page, part: SIDE, features: ['side-sketch-official'],
      expect: "Codex's own view in the secondary side bar on a new chat's page, \"/ske\" typed in its box and its menu showing Sketch with its icon." });
    note(`side-sketch-official: "+" ${JSON.stringify(seen.plus)}; "/ske" ${JSON.stringify(seen.slash)}`);
  } catch (e) {
    check(false, "side-sketch-official: Codex's side bar was used without an error", (e && e.stack) || String(e));
  } finally {
    fs.writeFileSync(path.join(dir, 'codex.json'), JSON.stringify(seen, null, 1));
    if (v) await v.close().catch(() => {});
  }
}

module.exports = { run, runSketch, CLAUDE };
