// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a click on a call row's head does on a Claude Code or OpenCode page while the row's state is the button that
 * folds it, for test/vscode/chat/run.js, as the Claude Code panel's new look has it (chat/media/claude-ended-fold.js
 * ignores and headOf, claude-ended-fold.css, chat/media/chat.js): the button alone opens and shuts the row. A click of
 * the pointer on the tool's name, on the file's folder or on the room between the head's words and the button, and a
 * double click on the name, open and shut nothing; the pointer over the head and its words is the page's own (auto),
 * not the hand, while the button and a file's name that is a link have the hand, as the panel's. Enter on the button still folds the row.
 * On the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-row-carets.js), in Dark 2026
 * and Light 2026:
 *   an Edit the user declined   Declined in its pill
 *   an Edit that failed         Failed in its pill
 *   an Edit that went through   its count "+1 −1"
 *   a Write while it writes     its count of lines "3 lines", its head marked the same (no click: it opens on its own)
 *   a command waiting on its request
 *                               Command, the row folded: a click on the head leaves it folded, Command shows the
 *                               command and folds it again
 * and on an OpenCode page, with a made-up turn posted to it the way the extension posts one, an edit's row with its
 * count. Whether a click did nothing is read from the click on the button after it: the row is then open or shut the
 * other way from where it was, which it would not be had any click before it opened or shut it. The theme is put back,
 * the request declined and the turn ended.
 */
const fs = require('fs');
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { DECLINED, FAILED, DONE, WRITING, BASH, END } = require('../helper/stand-in-turns/claude-row-carets');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* The page's own pointer, as the panel's head has it, and the hand, as its button has it. */
const OWN = 'auto';
const HAND = 'pointer';
/* The OpenCode turn's edit. */
const OC_EDIT = Object.freeze({ file: 'limits.js', input: { filePath: '/work/app/limits.js', oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' }, has: 'const LIMIT = 12;' });

/* The view of an OpenCode conversation with one turn that makes OC_EDIT. */
function viewOf(now) {
  const at = (s) => now - 60000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Raise the limit.', at: at(1) },
    { type: 'turnStart', turnId: 'hc1', at: at(1) },
    { type: 'toolCall', id: 'hc-call-1', name: 'edit', input: OC_EDIT.input, at: at(2) },
    { type: 'toolResult', id: 'hc-call-1', content: 'Done.', at: at(3) },
    { type: 'text', delta: 'The limit is 12.', at: at(4) },
    { type: 'turnEnd', turnId: 'hc1', reason: 'endTurn', at: at(5) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* In the page: the theme, and each call row by its tool and its file's name: whether it is open, its state's words,
   role and aria-expanded, whether its head is marked as such a row's head, the pointer over the head, its name, its
   file's name and folder and its state, whether the file's name is a link, and a point on the line of the tool's name
   in the widest room there between the end of the head's words and the button (Open diff, where it takes the pointer,
   left out of it, and the 4px round the button that it takes the pointer in too), with whether the element there is a
   part of the head other than the button and Open diff, its class, and the pointer over it. Lengths in the page's
   pixels. */
function readRows() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rows = [...document.querySelectorAll('#log .tool')].filter((row) => row.querySelector(':scope > .tool-head > .tool-state')).map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head.querySelector(':scope > .tool-state');
    const part = (sel) => head.querySelector(sel);
    const name = part('.tool-name');
    const file = part('.tool-summary');
    const dir = part('.tool-dir');
    const diff = part(':scope > .tool-open-diff');
    const cursor = (e) => (e ? getComputedStyle(e).cursor : null);
    const nb = (name || state).getBoundingClientRect();
    const y = r2(nb.top + nb.height / 2);
    /* The right end of the words of `e` on that line, as their text is drawn rather than their boxes: each text node on
       its own, since a range over an element counts the whole box of each element in it, and the folder's box runs on
       to the state. */
    const textRight = (e) => {
      if (!e) return null;
      let right = null;
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const b of r.getClientRects()) if (b.width > 0 && b.top <= y && b.bottom >= y) right = right === null ? b.right : Math.max(right, b.right);
      }
      return right;
    };
    const from = Math.max(head.getBoundingClientRect().left, ...[name, file, dir].map(textRight).filter((n) => n !== null)) + 2;
    let spans = [[from, state.getBoundingClientRect().left - 6]];
    const db = diff && diff.getClientRects().length && getComputedStyle(diff).pointerEvents !== 'none' ? diff.getBoundingClientRect() : null;
    if (db && db.top <= y && db.bottom >= y) spans = spans.flatMap(([a, b]) => [[a, Math.min(b, db.left - 2)], [Math.max(a, db.right + 2), b]]);
    const wide = spans.filter(([a, b]) => b - a >= 4).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0];
    let room = null;
    if (wide) {
      const x = r2((wide[0] + wide[1]) / 2);
      const at = document.elementFromPoint(x, y);
      room = { x, y, width: r2(wide[1] - wide[0]), head: !!at && head.contains(at) && !state.contains(at) && !(diff && diff.contains(at)),
        at: at ? `${at.tagName.toLowerCase()}${at.className && typeof at.className === 'string' ? `.${at.className.trim().split(/\s+/).join('.')}` : ''}` : null, cursor: cursor(at) };
    }
    return {
      tool: (name || {}).textContent || '', summary: (file || {}).textContent || '', open: row.classList.contains('open'),
      words: state.textContent, role: state.getAttribute('role'), expanded: state.getAttribute('aria-expanded'),
      marked: head.classList.contains('state-folds'), cursor: { head: cursor(head), name: cursor(name), file: cursor(file), dir: cursor(dir), state: cursor(state) },
      link: !!file && file.classList.contains('file-link'), dir: !!dir && dir.getClientRects().length > 0, room,
    };
  });
  const cls = document.body.classList;
  return { agent: document.body.dataset.agent || '', theme: cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark', rows };
}

/* t: { page, call, check, shot, until, folder, root, frameWith } */
async function run(t) {
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    n === undefined ? null : n);
  try {
    await claudePage(t, theme);
    await openCodePage(t, theme);
  } finally {
    await theme(themeWas).catch(() => {});
  }
}

/* The checks of one row `r` as read, `what` naming it: its head marked, the page's own pointer over the head and its
   words, the hand over the button and a linked file's name, and the room between the words and the button the head's
   own, under the page's pointer too. */
function pointerChecks(check, r, what) {
  check(!!r && r.marked && r.role === 'button', `${what}: its state is the row's button and its head is marked as that row's`, r && { marked: r.marked, role: r.role, words: r.words });
  if (!r) return;
  const c = r.cursor;
  check(c.head === OWN && c.name === OWN && (c.dir === null || c.dir === OWN),
    `${what}: the pointer over the head, the tool's name and the folder is the page's own (${OWN}), not the hand`, c);
  check(c.state === HAND, `${what}: over the button it is the hand`, c);
  if (r.link) check(c.file === HAND, `${what}: the file's name, a link, keeps the hand`, c);
  check(!!r.room && r.room.head && r.room.cursor === OWN, `${what}: the room between the head's words and its button is a part of the head other than the button, the page's own pointer over it`, r.room);
}

async function claudePage(t, theme) {
  const { page, check, shot, until, folder } = t;
  for (const e of [DECLINED, FAILED, DONE]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  for (const f of [WRITING.file, WRITING.release]) fs.rmSync(path.join(folder, f), { force: true });
  const c = await common.open(t, 'head-click');
  if (!c) return;
  const name = (e) => path.basename(e.file);
  const rowOf = (v, e) => v.rows.find((r) => (e === BASH ? r.tool === 'Bash' : r.summary === name(e))) || null;
  const read = () => c.f.evaluate(readRows);
  const readWhen = async (pred, ms = 5000) => (await until(async () => { const v = await read(); return pred(v) ? v : null; }, ms, 100)) || read();
  const head = (e) => c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator(e === BASH ? '.tool-name' : '.tool-summary', { hasText: e === BASH ? 'Bash' : name(e) }) }).first();
  const away = () => pointerAway(page, c.f, until);
  const clear = () => c.f.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  /* Clicks on row `e`'s head, off its button, as read in `r`: its tool's name, a double click on it, its folder, and
     the room between its words and the button, pointed at first so that a button drawn only then is drawn. */
  const offButton = async (e) => {
    const h = head(e);
    await h.locator('.tool-name').hover();
    const pointed = rowOf(await read(), e);
    await h.locator('.tool-name').click();
    await h.locator('.tool-name').dblclick();
    if (pointed && pointed.dir) await h.locator('.tool-dir').click();
    if (pointed && pointed.room && pointed.room.head) await c.f.locator('body').click({ position: { x: pointed.room.x, y: pointed.room.y } });
    await clear();
    return pointed;
  };
  try {
    await c.send('[turn:claude-row-carets]');
    /* The Write's row, caught while the file is written: no click on it, which opens on its own after a while. */
    const writing = await readWhen((v) => { const r = rowOf(v, WRITING); return !!r && r.words === '3 lines'; }, 30000);
    const w = rowOf(writing, WRITING);
    check(!!w && w.marked && w.role === 'button' && w.cursor.head === OWN && w.cursor.name === OWN && w.cursor.state === HAND,
      'while a Write writes its file its count of lines is the row\'s button, its head marked, the page\'s own pointer over the head and the hand over the count', w);

    for (const [themeName, tag] of THEMES) {
      await theme(themeName);
      await c.again();
      await clear();
      await away();
      const got = await until(async () => { const v = await read(); return v.theme === tag && rowOf(v, DECLINED) && rowOf(v, FAILED) && rowOf(v, DONE) ? v : null; }, 20000, 300) || await read();
      check(got.theme === tag, `${themeName}: the page is in the theme`, got.theme);
      check([DECLINED, FAILED, DONE].every((e) => { const r = rowOf(got, e); return !!r && r.open; }), `${themeName}: the three Edit rows are open on their changes before any click`,
        [DECLINED, FAILED, DONE].map((e) => { const r = rowOf(got, e); return r && { file: r.summary, open: r.open }; }));
      for (const [e, words] of [[DECLINED, 'Declined'], [FAILED, 'Failed'], [DONE, '+1 −1']]) {
        const what = `${themeName}: the Edit of ${name(e)} (${words})`;
        const r = rowOf(got, e);
        check(!!r && r.words.replace(/\s+/g, ' ').trim() === words, `${what}: its state says ${words}`, r && r.words);
        pointerChecks(check, r, what);
        if (!r) continue;
        const was = r.open;
        const pointed = await offButton(e);
        check(!!pointed && pointed.cursor.head === OWN && !!pointed.room && pointed.room.head,
          `${what}: pointed at, the head still has the page's own pointer and the room before the button is its own`, pointed && { cursor: pointed.cursor, room: pointed.room });
        if (tag === 'dark' && e === DONE) {
          await away();
          await shot('claude-head-click-01-dark', { features: ['claude-head-click'], part: common.EDITOR,
            expect: `A Claude Code conversation in a dark theme after clicks on the words and the empty room of each Edit row's head: the rows "Edit ${name(DECLINED)}" ending in a "Declined" pill, "Edit ${name(FAILED)}" ending in a reddish "Failed" pill and "Edit ${name(DONE)}" ending in "+1 −1", each still open as it was, its changed lines under it. Not: a row folded to its head alone, or a red error card.` });
        }
        await head(e).locator(':scope > .tool-state').click();
        const toggled = await readWhen((v) => { const x = rowOf(v, e); return !!x && x.open === !was; });
        const tr = rowOf(toggled, e);
        check(!!tr && tr.open === !was && tr.expanded === String(!was),
          `${what}: a click on the tool's name, a double click on it, a click on the folder and one on the room before the button open and shut nothing; the click on the button after them ${was ? 'folds' : 'opens'} the row`, tr && { open: tr.open, was, expanded: tr.expanded });
        /* Enter on the button puts the row back. */
        await head(e).locator(':scope > .tool-state').focus();
        await page.keyboard.press('Enter');
        const back = await readWhen((v) => { const x = rowOf(v, e); return !!x && x.open === was; });
        const br = rowOf(back, e);
        check(!!br && br.open === was, `${what}: Enter on the button ${was ? 'opens' : 'folds'} it again`, br && { open: br.open, was });
        await clear();
        await away();
      }
      if (tag === 'light') {
        await shot('claude-head-click-02-light', { features: ['claude-head-click'], part: common.EDITOR,
          expect: `The same Claude Code conversation in a light theme: the rows "Edit ${name(DECLINED)}" with its "Declined" pill, "Edit ${name(FAILED)}" with its "Failed" pill and "Edit ${name(DONE)}" with "+1 −1", each open on its changed lines as before the clicks. Not: a row folded, or a red error card.` });
      }
    }
    await theme('Dark 2026');
    await c.again();

    /* The Write let go, the command's request comes, its row folded with Command at its right. */
    fs.writeFileSync(path.join(folder, WRITING.release), '');
    const waits = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && x.words === 'Command'; }, 30000);
    const b = rowOf(waits, BASH);
    check(!!b && b.words === 'Command' && !b.open && b.expanded === 'false', 'a command waiting on its request: its row folded, Command its button', b);
    pointerChecks(check, b, 'the command waiting on its request');
    if (b) {
      const h = head(BASH);
      await h.locator('.tool-name').click();
      if (b.summary) await h.locator('.tool-summary').click();
      if (b.room && b.room.head) await c.f.locator('body').click({ position: { x: b.room.x, y: b.room.y } });
      await clear();
      await away();
      await shot('claude-head-click-03-command', { features: ['claude-head-click'], part: common.EDITOR,
        expect: 'A Claude Code conversation in a dark theme, a request card for a Bash command open at its foot. Above it the row "Bash" folded to its head, "Command" at its right with a thin caret pointing right after it, the command not shown under the row, after clicks on its name, its words and the room between them. Not: the row open on the command, or a red error card.' });
      await h.locator(':scope > .tool-state').click();
      const shown = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && x.open; });
      const s = rowOf(shown, BASH);
      check(!!s && s.open && s.expanded === 'true', 'a click on the command\'s name, its words and the room after them shows nothing; the click on Command after them shows the command', s && { open: s.open, expanded: s.expanded });
      await h.locator(':scope > .tool-state').click();
      const folded = await readWhen((v) => { const x = rowOf(v, BASH); return !!x && !x.open; });
      check(!rowOf(folded, BASH).open, 'and a second click on Command folds it again', rowOf(folded, BASH));
      await away();
    }
    await c.f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const ended = await c.ended(END);
    check(!!ended, 'the request declined, the turn ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows after the clicks on their heads');
  } finally {
    await c.close();
  }
}

async function openCodePage(t, theme) {
  const { page, call, check, shot, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
  const chat = await frameWith(page, '#input', 30000, id);
  if (!check(!!chat, 'its page loads')) return;
  try {
    await theme('Dark 2026');
    await chat.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), viewOf(Date.now()));
    const rowOf = (v) => v.rows.find((r) => r.summary === OC_EDIT.file || r.summary.endsWith(`/${OC_EDIT.file}`)) || null;
    const read = () => chat.evaluate(readRows);
    const readWhen = async (pred, ms = 15000) => (await until(async () => { const v = await read(); return pred(v) ? v : null; }, ms, 200)) || read();
    const drawn = await readWhen((v) => { const r = rowOf(v); return v.agent === 'OpenCode' && v.theme === 'dark' && !!r && r.role === 'button'; });
    const r = rowOf(drawn);
    if (!check(drawn.agent === 'OpenCode' && !!r, 'the OpenCode page draws the edit\'s row with its count', { agent: drawn.agent, row: r })) return;
    pointerChecks(check, r, 'OpenCode: the edit\'s row');
    const was = r.open;
    const h = chat.locator('#log .tool > .tool-head').filter({ has: chat.locator('.tool-summary', { hasText: OC_EDIT.file }) }).first();
    await h.locator('.tool-name').hover();
    const pointed = rowOf(await read());
    await h.locator('.tool-name').click();
    if (pointed && pointed.dir) await h.locator('.tool-dir').click();
    if (pointed && pointed.room && pointed.room.head) await chat.locator('body').click({ position: { x: pointed.room.x, y: pointed.room.y } });
    await chat.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); });
    await pointerAway(page, chat, until);
    await shot('claude-head-click-04-opencode', { features: ['claude-head-click'], part: common.EDITOR,
      expect: `An OpenCode conversation in a dark theme: the row of the edit of ${OC_EDIT.file} ending in "+1 −1" with a thin caret after it, ${was ? 'open on its change, "const LIMIT = 10;" removed and "const LIMIT = 12;" added' : 'folded to its head'}, as it was before clicks on its name and the room after its words; then the reply "The limit is 12.". Not: the row ${was ? 'folded' : 'open'}, or a red error card.` });
    await h.locator(':scope > .tool-state').click();
    const toggled = await readWhen((v) => { const x = rowOf(v); return !!x && x.open === !was; }, 5000);
    const tr = rowOf(toggled);
    check(!!tr && tr.open === !was, `OpenCode: a click on the edit's name, its folder and the room before its count open and shut nothing; the click on the count after them ${was ? 'folds' : 'opens'} the row`, tr && { open: tr.open, was });
  } finally {
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, readRows, viewOf, OWN, HAND };
