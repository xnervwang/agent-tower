// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When an edit's row draws its change side by side and when in one column, as the Claude Code panel's new look decides
 * it by the width of the row's box (media/claude-row-sides.js), for test/vscode/chat/run.js on the stand-in claude
 * program (lib/t2-cards.js, the turn of helper/stand-in-turns/claude-row-diff.js: an Edit of pyproject.toml allowed, a
 * Write of a new total.js allowed, an Edit of total.js declined).
 *
 * The side bars closed and the chat alone in the window: the box of each row is 1200 pixels wide or more, and the two
 * Edits, which add a line and remove one, are drawn side by side, the removed line on the left and the added one on the
 * right, the two columns of the same width; the Write, which only adds, in one column. With a file open beside the chat
 * and the chat's group half the editor area, the boxes are under 1200 pixels and the Edits are drawn in one column: the
 * removed line, then the added one, each as wide as the box's lines, on the same fills, with the same marks and signs as
 * side by side. With the window zoomed so that the box is a little over 1200 pixels the Edit is side by side; zoomed in
 * a little more, the box under 1200 by less than 32 pixels, in one column; zoomed back, side by side again. In a light
 * theme the same, in that theme's fills. The side bars, the zoom and the theme are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';
/* Side by side from this width of the row's box, as on the Claude Code panel (media/claude-row-sides.js WIDE). */
const WIDE = 1200;
/* Box widths the window is zoomed for around WIDE: over it, then under it by less than the 32 pixels a width must
   change by to be followed when the page itself does not change width; each reached to within FIT pixels. */
const OVER = 1214;
const UNDER = 1190;
const FIT = 3;
/* How far two lengths that should be the same may differ, in pixels. */
const NEAR = 0.5;

/* The box of the row whose change has a line with `has`, as drawn: its width inside its edges (what the panel compares
   with WIDE), the page's width, the width of its lines' list, whether it is side by side, each pair's width with its two
   cells', and each line ({ k, side, t, bg, sign, width, marks: [{ tag, text, bg }] }). Null when no row shows such a
   change. */
function readBox(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(has)));
  if (!diff) return null;
  const cs = getComputedStyle(diff);
  const r = diff.getBoundingClientRect();
  const px = (v) => parseFloat(v) || 0;
  const inner = r.width - px(cs.borderLeftWidth) - px(cs.borderRightWidth) - px(cs.paddingLeft) - px(cs.paddingRight);
  const list = diff.querySelector('.diff-rows');
  const pairs = [...diff.querySelectorAll('.diff-split')].map((p) => ({ width: p.getBoundingClientRect().width,
    left: p.children[0].getBoundingClientRect().width, right: p.children[1].getBoundingClientRect().width }));
  const rows = [...diff.querySelectorAll('.diff-row')].filter((x) => !x.classList.contains('d-none')).map((x) => {
    const pair = x.closest('.diff-split');
    const text = x.querySelector('.diff-text');
    return {
      k: x.classList.contains('d-add') ? 'add' : x.classList.contains('d-del') ? 'del' : 'ctx',
      side: pair ? (pair.firstElementChild === x ? 'left' : 'right') : '',
      t: text ? text.textContent : x.textContent.trim(), bg: getComputedStyle(x).backgroundColor,
      sign: (x.querySelector('.diff-sign') || {}).textContent || '', width: x.getBoundingClientRect().width,
      marks: text ? [...text.querySelectorAll('.cc-word')].map((w) => ({ tag: w.tagName.toLowerCase(), text: w.textContent, bg: getComputedStyle(w).backgroundColor })) : [],
    };
  });
  return { inner, page: window.innerWidth, list: list ? list.getBoundingClientRect().width : 0, split: pairs.length > 0, pairs, rows,
    coloured: diff.querySelectorAll('[class^="cc-code-"]').length > 0, light: document.body.classList.contains('vscode-light') };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* Closes the window's side bars that are open, so that a chat alone in the window is as wide as it can be; gives what
   opens them again. `page` is the window's page, `call` runs code in the extension host. */
async function roomFor(page, call) {
  const open = await page.evaluate(() => ['sidebar', 'auxiliarybar'].filter((p) => {
    const e = document.getElementById(`workbench.parts.${p}`);
    return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  })).catch(() => []);
  const COMMANDS = { sidebar: ['workbench.action.closeSidebar', 'workbench.action.toggleSidebarVisibility'], auxiliarybar: ['workbench.action.closeAuxiliaryBar', 'workbench.action.toggleAuxiliaryBar'] };
  for (const p of open) await call('await vscode.commands.executeCommand(arg); return true;', COMMANDS[p][0]).catch(() => false);
  return async () => { for (const p of open) await call('await vscode.commands.executeCommand(arg); return true;', COMMANDS[p][1]).catch(() => false); };
}

const CLEAR = 'rgba(0, 0, 0, 0)';
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const line = (box, k) => (box ? box.rows.find((r) => r.k === k) || null : null);
const markOf = (r) => (r && r.marks.length === 1 ? r.marks[0] : null);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith, folder } = t;
  const { EDIT, WRITE, DENIED } = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const note = path.join(folder, 'rows', 'sides-note.txt');
  fs.writeFileSync(note, 'A file beside the conversation.\n');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const zoomWas = await call('return vscode.workspace.getConfiguration("window").inspect("zoomLevel").globalValue;');
  const update = (section, key, value) => call(`await vscode.workspace.getConfiguration(arg[0]).update(arg[1], arg[2] === null ? undefined : arg[2], vscode.ConfigurationTarget.Global);
    return true;`, [section, key, value === undefined ? null : value]);
  const setTheme = (id) => update('workbench', 'colorTheme', id);
  const conv = await C.open(t, { channel: 'Stand-in sides' });
  if (!conv) return;
  let { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const boxOf = (has) => f.evaluate(readBox, has);
  const layout = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
  const beside = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false, preserveFocus: true }); return true;`, note);
  /* The file's tab closed and its group with it: the chat alone again. */
  const alone = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath);
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, note).catch(() => false);
  /* The Edit's box once the page has changed width from `from` and two reads 300 ms apart agree. */
  const settledFrom = async (from) => {
    f = await frameWith(page, '#input', 20000, conv.id) || f;
    let last = null;
    const got = await until(async () => {
      const b = await boxOf(EDIT.new);
      const same = !!b && !!last && b.page !== from && b.inner === last.inner && b.page === last.page && b.split === last.split;
      last = b;
      return same ? b : null;
    }, 15000, 300);
    return got || last;
  };
  const pageNow = async () => (await boxOf(EDIT.new) || {}).page;
  /* After `change` has run, the Edit's box once it has settled. */
  const after = async (change) => { const from = await pageNow(); await change(); return settledFrom(from); };
  const zoomed = (z) => after(() => update('window', 'zoomLevel', z));
  /* The zoom level between `lo` (where the box is wider than `px`) and `hi` (narrower) that leaves the box `px` wide, to
     within FIT, found by halving: { z, box }. */
  const zoomFor = async (px, lo, hi) => {
    let z = lo;
    let box = null;
    for (let i = 0; i < 10; i++) {
      z = (lo + hi) / 2;
      box = await zoomed(z);
      if (!box || Math.abs(box.inner - px) <= FIT) break;
      if (box.inner > px) lo = z; else hi = z;
    }
    return { z, box };
  };
  let changedTheme = false;
  let changedZoom = false;
  let reopen = null;
  try {
    await C.send(f, MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    await answer(e.request, 'allowOnce');
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await answer(w.request, 'allowOnce');
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'total.js?');
    if (!check(!!d, 'the second Edit, of total.js, asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { errors: ended.errors });

    // TS1. The side bars closed, the chat alone: its boxes 1200 pixels or wider, the Edits side by side, the Write in one column.
    const from0 = await pageNow();
    reopen = await roomFor(page, call);
    const wide = await settledFrom(from0);
    await f.evaluate(bringIn, EDIT.new);
    const shown = await until(async () => { const b = await boxOf(EDIT.new); return b && b.coloured && b.rows.some((r) => r.marks.length) ? b : null; }, 15000, 300) || wide;
    const [wDel, wAdd] = [line(shown, 'del'), line(shown, 'add')];
    check(!!shown && shown.inner >= WIDE && shown.split && !!wDel && !!wAdd && wDel.side === 'left' && wAdd.side === 'right' && wDel.t === EDIT.old && wAdd.t === EDIT.new,
      `with the side bars closed and the chat alone in the window the Edit's box is ${WIDE} pixels wide or more and its change is side by side, the removed line on the left, the added one on the right`,
      shown && { inner: shown.inner, page: shown.page, rows: shown.rows.map((r) => `${r.side}:${r.k}:${r.t}`) });
    check(!!shown && shown.pairs.length > 0 && shown.pairs.every((p) => near(p.left, p.right) && near(p.left + p.right + 1, p.width)),
      'its two columns are of the same width and fill the box between them and the 1px gap that parts them', shown && shown.pairs);
    const [wd, wa] = [markOf(wDel), markOf(wAdd)];
    check(!!wDel && !!wAdd && wDel.sign === '−' && wAdd.sign === '+' && wDel.bg !== CLEAR && wAdd.bg !== CLEAR && wDel.bg !== wAdd.bg
      && !!wd && wd.text === '4' && !!wa && wa.text === '5',
    'the removed line marked − on its red, the added one + on its green, only 4 and 5 marked', { del: wDel, add: wAdd });
    const write = await boxOf('function total(items) {');
    check(!!write && write.inner >= WIDE && !write.split && write.rows.length > 0 && write.rows.every((r) => r.k === 'add' && r.side === ''),
      "the Write's change, which only adds lines, is in one column however wide its box", write && { inner: write.inner, split: write.split, rows: write.rows.length });
    const declined = await boxOf(DENIED.new);
    check(!!declined && declined.split, "the declined Edit's change, which adds a line and removes one, is side by side too", declined && { split: declined.split, inner: declined.inner });
    await f.evaluate(bringIn, EDIT.new);
    await shot('two-sides-01-wide', { features: ['claude-two-sides'], part: C.EDITOR,
      expect: 'The conversation alone in the window, no side bar. The Edit row of pyproject.toml, open: its change in two columns of the same width with a thin line between them, the left column with "name = "expense-tracker"", "version = "0.4.0"" on a red line marked with a minus sign and "requires-python = ">=3.9"", the right column the same with "version = "0.5.0"" on a green line marked +, one unchanged line kept on each side of the change, so not "[project]" over them; only the 4 on the left and the 5 on the right on a stronger patch. The Write row of total.js under it in one column, every line green. Not: the Edit in one column, or its two lines one above the other.' });

    // TS2. A file beside the chat, the chat's group half the editor area: the boxes under 1200 pixels, the Edits in one column.
    await beside();
    const narrow = await after(() => layout(0.5));
    const [nDel, nAdd] = [line(narrow, 'del'), line(narrow, 'add')];
    const order = narrow ? narrow.rows.map((r) => r.k).join(' ') : '';
    check(!!narrow && narrow.inner < WIDE && !narrow.split && narrow.rows.every((r) => r.side === '') && /del add/.test(order)
      && !!nDel && !!nAdd && nDel.t === EDIT.old && nAdd.t === EDIT.new,
    `with the chat's group half the editor area the Edit's box is under ${WIDE} pixels and its change is in one column, the removed line above the added one`,
    narrow && { inner: narrow.inner, page: narrow.page, rows: narrow.rows.map((r) => `${r.side}:${r.k}:${r.t}`) });
    check(!!narrow && narrow.rows.every((r) => near(r.width, narrow.list)), "each line as wide as the box's lines", narrow && { list: narrow.list, widths: narrow.rows.map((r) => r.width) });
    check(!!nDel && !!wDel && !!nAdd && !!wAdd && nDel.bg === wDel.bg && nAdd.bg === wAdd.bg && nDel.sign === wDel.sign && nAdd.sign === wAdd.sign,
      'each line on the same fill and with the same sign as side by side', { narrow: [nDel, nAdd], wide: [wDel, wAdd] });
    const [nd, na] = [markOf(nDel), markOf(nAdd)];
    check(!!nd && !!na && !!wd && !!wa && nd.text === '4' && na.text === '5' && nd.bg === wd.bg && na.bg === wa.bg,
      'and only 4 and 5 marked, on the same stronger fills', { narrow: [nd, na], wide: [wd, wa] });
    const declinedN = await boxOf(DENIED.new);
    check(!!declinedN && !declinedN.split, "the declined Edit's change in one column as well", declinedN && { split: declinedN.split, inner: declinedN.inner });
    await f.evaluate(bringIn, EDIT.new);
    await shot('two-sides-02-narrow', { features: ['claude-two-sides'], part: C.EDITOR,
      expect: 'Two editor groups: the conversation on the left, half the editor area, sides-note.txt on the right. The Edit row of pyproject.toml, open: its change in one column, "name = "expense-tracker"", then "version = "0.4.0"" on a red line marked with a minus sign, "version = "0.5.0"" under it on a green line marked +, then "requires-python = ">=3.9""; only the 4 and the 5 on a stronger patch. Not: two columns, or a line cut short.' });

    // TS3. The chat alone again, the window zoomed: a box a little over 1200 pixels side by side, a little under in one column.
    const back = await after(alone);
    if (check(!!back && back.split && back.inner > OVER + FIT, "with the file's group closed the chat is alone and its Edit side by side again", back && { inner: back.inner, split: back.split })) {
      const base = typeof zoomWas === 'number' ? zoomWas : 0;
      changedZoom = true;
      const at = await zoomFor(OVER, base, base + 1);
      const below = await zoomFor(UNDER, at.z, base + 1);
      const fitted = !!at.box && !!below.box && Math.abs(at.box.inner - OVER) <= FIT && Math.abs(below.box.inner - UNDER) <= FIT;
      if (check(fitted, `the window can be zoomed to leave the box about ${OVER} and about ${UNDER} pixels wide`, { over: at.box && at.box.inner, under: below.box && below.box.inner, z: [at.z, below.z] })) {
        const over = await zoomed(at.z);
        check(!!over && over.inner >= WIDE && over.split, `with the box ${OVER} pixels or so wide the change is side by side`, over && { inner: over.inner, page: over.page, split: over.split });
        const under = await zoomed(below.z);
        check(!!over && !!under && under.inner < WIDE && over.inner - under.inner <= 32 && under.page !== over.page && !under.split,
          `zoomed in a little, the box under ${WIDE} pixels by less than 32, the change is in one column`, under && { inner: under.inner, page: under.page, was: over && over.inner, split: under.split });
        const again = await zoomed(at.z);
        check(!!again && again.inner >= WIDE && again.split, 'zoomed back, side by side again', again && { inner: again.inner, split: again.split });
      }
      await zoomed(zoomWas === undefined ? null : zoomWas);
      changedZoom = false;
    }

    // TS4. A light theme: one column under 1200 pixels and side by side over it, in its fills.
    const light = await call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
      .find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || ""));
      return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const lightFill = (b) => { const x = line(b, 'del'); const y = line(b, 'add'); return !!x && !!y && !!nDel && !!nAdd && (x.bg !== nDel.bg || y.bg !== nAdd.bg); };
      const lw = await until(async () => { const b = await boxOf(EDIT.new); return b && b.light && b.split && lightFill(b) ? b : null; }, 20000, 300) || await boxOf(EDIT.new);
      await beside();
      await after(() => layout(0.5));
      const ln = await until(async () => { const b = await boxOf(EDIT.new); return b && b.light && !b.split && lightFill(b) ? b : null; }, 20000, 300) || await boxOf(EDIT.new);
      const [lnDel, lnAdd, lwDel, lwAdd] = [line(ln, 'del'), line(ln, 'add'), line(lw, 'del'), line(lw, 'add')];
      check(!!ln && ln.light && !ln.split && ln.inner < WIDE && !!lw && lw.light && lw.split && lw.inner >= WIDE,
        `in the light theme ${light} too, side by side over ${WIDE} pixels and one column under it`, { narrow: ln && { inner: ln.inner, split: ln.split }, wide: lw && { inner: lw.inner, split: lw.split } });
      check(!!lnDel && !!lwDel && !!lnAdd && !!lwAdd && lnDel.bg === lwDel.bg && lnAdd.bg === lwAdd.bg && lnDel.bg !== CLEAR && lnAdd.bg !== CLEAR && lightFill(ln),
        "on that theme's fills, the same in one column and side by side, not all of them the dark theme's",
        { narrow: [lnDel && lnDel.bg, lnAdd && lnAdd.bg], wide: [lwDel && lwDel.bg, lwAdd && lwAdd.bg], dark: [nDel && nDel.bg, nAdd && nAdd.bg] });
      await f.evaluate(bringIn, EDIT.new);
      await shot('two-sides-03-light-narrow', { features: ['claude-two-sides'], part: C.EDITOR,
        expect: 'The window in a light theme, the conversation on the left, half the editor area, sides-note.txt on the right. The Edit row of pyproject.toml in one column: "version = "0.4.0"" on a pale red line marked with a minus sign, "version = "0.5.0"" under it on a pale green line marked +, the 4 and the 5 each on a stronger patch. Not: two columns, or the dark theme\'s fills on the light page.' });
      await setTheme(themeWas);
      changedTheme = false;
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    if (changedZoom) await update('window', 'zoomLevel', zoomWas).catch(() => {});
    await alone();
    /* A tab of the note left open would go with the next step's messages as the editor's file. */
    const left = await call(`return { tabs: vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath).length,
      groups: vscode.window.tabGroups.all.length };`, note).catch(() => null);
    check(!!left && left.tabs === 0 && left.groups === 1, 'at its end no tab of sides-note.txt is left open, and the editor area is one group again', left);
    if (reopen) await reopen();
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readBox, roomFor };
