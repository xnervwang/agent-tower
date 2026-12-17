// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a selection of a change's lines takes and copies on a Claude Code page, how a Python parameter's self is
 * coloured, and how the lines read laid out for a screen reader, as the Claude Code panel's new look has them, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-diff-copy.js;
 * chat/media/claude-diff-copy.js and .css, claude-diff-spoken.js and .css, claude-code-kinds.js):
 *   on the Edit's request card, a selection of all its lines copies the unchanged ones and the added one, not the
 *       removed one; after a press on the removed line's words the box is marked as taking the text before the change
 *       and the same selection copies the removed line and the unchanged ones, not the added one;
 *   on an Edit's row, a selection dragged from its first line to its last copies the unchanged lines and the added one;
 *       one dragged from the removed line copies it and the unchanged line under it;
 *   with VS Code's accessibility support on, the card's and the rows' lines are paragraphs, an added or removed line's
 *       number and sign one part "<number> <sign> " that ends where the line's text starts, as every line's text starts
 *       in the same column, and the code shows as text alone; with it off again, the lines as they were drawn;
 *   a selection from the line above a Write's row to the line below copies the text it wrote in place of its box, the
 *       lines its row leaves out too, for a new file and one written over; one of two of its lines copies those lines;
 *       an Edit's box copies its lines; nothing is left in the box after the copy;
 *   each copy's line ends CRLF on Windows, where the browser writes a copied text's line ends so, and LF elsewhere; the
 *       copies are compared with their lines as the page wrote them (lib/windows-text.js asCopied);
 *   the self of `def grow(self, size):` coloured as the self of `self.width = size`, unlike the name size, in a dark and
 *       a light theme.
 * The theme, the accessibility support, the clipboard and the layout are put back. In a zoomed-out window (screen-px.js)
 * the columns may be off by one screen pixel.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { CARD, ROWS, REPORT, TABLE, DONE } = require('../helper/stand-in-turns/claude-diff-copy');
const { pointerAway } = require('./pointer-away');
const { asCopied, crlfOnly } = require('./windows-text');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-diff-copy] Double the area, change the factor and write the report and the table.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const NOTHING = 'nothing copied yet';
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the lines of the open request card's change (`where` 'card') or of the row whose change has `has`, { kind, role, number, sign, joined, text, left, signRight, coloured }, `left` the left of
   the line's text on screen, `signRight` the right of its sign, `coloured` whether its code is in pieces of
   its kinds; with the box's marks, whether its lines are a whole file's, whether it folds some of them away and the
   body's classes. Null when it does not show. */
function readBox(o) {
  const boxIn = ({ where, has }) => {
    const shown = (d) => !d.hidden && d.getClientRects().length > 0;
    return where === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) > .perm-diff')].find(shown) || null
      : [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(has)) || null;
  };
  const box = boxIn(o);
  if (!box) return null;
  const list = box.querySelector(':scope > .diff-rows');
  const lines = [...(list ? list.querySelectorAll(':scope > .diff-row, :scope > .diff-split > .diff-cell') : [])]
    .filter((r) => /\bd-(?:add|del|ctx)\b/.test(r.className)).map((r) => {
      const n = r.querySelector(':scope > .diff-n');
      const s = r.querySelector(':scope > .diff-sign');
      const t = r.querySelector(':scope > .diff-text');
      return {
        kind: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx', role: r.getAttribute('role'),
        number: n ? n.textContent : null, sign: s ? s.textContent : null, joined: !!s && s.classList.contains('diff-n-sign'),
        text: t ? t.textContent : '', left: t ? t.getBoundingClientRect().left : 0, signRight: s ? s.getBoundingClientRect().right : 0,
        coloured: !!t && !!t.querySelector('[class^="cc-code-"], [class*=" cc-code-"]'),
      };
    });
  return { lines, before: box.hasAttribute('data-selects-before'), copied: box.hasAttribute('data-copied'), pre: !!box.querySelector('pre[data-copy]'),
    whole: !!list && list.classList.contains('whole-file'), folded: !!box.querySelector(':scope > .diff-foot > .diff-fold-more'),
    spoken: document.body.classList.contains('vscode-using-screen-reader') };
}

/* In the page: a point on line `index` of that box's lines, at the left of its text (`end` false) or at its right
   end, half a row down, in the frame's coordinates, the line scrolled into view. */
function pointOn({ where, has, index, end }) {
  const boxIn = ({ where, has }) => {
    const shown = (d) => !d.hidden && d.getClientRects().length > 0;
    return where === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) > .perm-diff')].find(shown) || null
      : [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(has)) || null;
  };
  const box = boxIn({ where, has });
  const t = box ? [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')][index] : null;
  if (!t) return null;
  t.scrollIntoView({ block: 'nearest' });
  const r = document.createRange();
  r.selectNodeContents(t);
  const rects = [...r.getClientRects()].filter((x) => x.width > 0);
  const b = t.getBoundingClientRect();
  const at = end ? rects[rects.length - 1] : rects[0];
  if (!at) return null;
  return { x: end ? at.right - 1 : b.left + 1, y: at.top + at.height / 2 };
}

/* In the page: the middle of the first word of line `index` of that box, in the frame's coordinates; null for none. */
function wordOn({ where, has, index }) {
  const boxIn = ({ where: w, has: h }) => {
    const shown = (d) => !d.hidden && d.getClientRects().length > 0;
    return w === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) > .perm-diff')].find(shown) || null
      : [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(h)) || null;
  };
  const box = boxIn({ where, has });
  const t = box ? [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')][index] : null;
  if (!t) return null;
  const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const at = n.nodeValue.search(/\S/);
    if (at < 0) continue;
    const r = document.createRange();
    r.setStart(n, at);
    r.setEnd(n, at + 1);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }
  return null;
}

/* In the page: selects lines `from` to `to` of that box (`to` -1 for its last), or, given `around`, from the start of
   the last line of the box of the row whose change has `around[0]` to the end of the first line of the one with
   `around[1]` ('' for the reply after the rows, the turn's last words); what it selected, and whether the selection
   holds the box of `o.has` whole. */
function selectIn(o) {
  const boxIn = ({ where, has }) => {
    const shown = (d) => !d.hidden && d.getClientRects().length > 0;
    return where === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) > .perm-diff')].find(shown) || null
      : [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(has)) || null;
  };
  const codes = (b) => (b ? [...b.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')] : []);
  const r = document.createRange();
  if (o.around) {
    const a = codes(boxIn({ where: 'row', has: o.around[0] })).filter((c) => c.textContent).pop();
    const z = o.around[1] ? codes(boxIn({ where: 'row', has: o.around[1] }))[0]
      : [...document.querySelectorAll('#log .md p')].filter((p) => p.textContent.includes(o.done)).pop();
    if (!a || !z) return null;
    r.setStart(a, 0);
    r.setEnd(z, z.childNodes.length);
  } else {
    const list = codes(boxIn(o));
    const to = o.to < 0 ? list.length - 1 : o.to;
    if (!list[o.from] || !list[to]) return null;
    r.setStart(list[o.from], 0);
    r.setEnd(list[to], list[to].childNodes.length);
  }
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  const box = o.has ? boxIn({ where: 'row', has: o.has }) : null;
  return { text: s.toString(), holds: !!box && s.containsNode(box, false) };
}

/* In the page: the colours of the self, the size and the other self of the Write's row whose change has `has`, each
   with its class; null until the row's code is coloured. */
function selfColours(has) {
  const boxIn = ({ where, has }) => {
    const shown = (d) => !d.hidden && d.getClientRects().length > 0;
    return where === 'card'
      ? [...document.querySelectorAll('#log .permission:not(.settled) > .perm-diff')].find(shown) || null
      : [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => shown(d) && d.textContent.includes(has)) || null;
  };
  const box = boxIn({ where: 'row', has });
  if (!box || !box.querySelector('[class^="cc-code-"]')) return null;
  const rows = [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')];
  const piece = (line, word) => {
    const row = rows.find((r) => r.textContent.includes(line));
    const e = row ? [...row.querySelectorAll('[class^="cc-code-"]')].find((x) => x.textContent === word) : null;
    return e ? { cls: e.className, color: getComputedStyle(e).color } : null;
  };
  return { param: piece('def grow(self, size):', 'self'), size: piece('def grow(self, size):', 'size'), member: piece('self.width = size', 'self'),
    light: document.body.classList.contains('vscode-light') };
}

/* Scrolls the log so that the row whose change has `has` is in its middle. */
function bringIn(has) {
  const d = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((x) => !x.hidden && x.textContent.includes(has));
  if (d) d.closest('.tool').scrollIntoView({ block: 'center' });
  return !!d;
}

/* The non-blank lines of `text`. */
const linesOf = (text) => String(text || '').split('\n').filter((l) => l.trim());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  PX = await SP.screenPx(page);
  C.putFiles(folder, { [CARD.file]: CARD.before, [ROWS.file]: ROWS.before, [TABLE.file]: TABLE.before });
  fs.rmSync(path.join(folder, REPORT.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const readerWas = await call('return vscode.workspace.getConfiguration().inspect("editor.accessibilitySupport").globalValue;');
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* VS Code's accessibility support set to `v`; VS Code then asks in a dialog to restart, which the step declines, the
     page following the setting without a restart. */
  const reader = async (v) => {
    await call('await vscode.workspace.getConfiguration().update("editor.accessibilitySupport", arg, vscode.ConfigurationTarget.Global); return true;', v);
    const cancel = page.locator('.monaco-dialog-box a.monaco-button', { hasText: 'Cancel' }).first();
    if (await until(async () => ((await cancel.count().catch(() => 0)) ? true : null), 3000, 100)) await cancel.click({ timeout: 3000 }).catch(() => {});
  };
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in diff copy' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const key = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
  const read = (o) => f.evaluate(readBox, o);
  const readWhen = async (o, want, ms = 20000) => (await until(async () => { const v = await read(o); return v && want(v) ? v : null; }, ms, 200)) || read(o);
  /* What the clipboard holds once a copy has put something there, Ctrl+C (Cmd+C) pressed after `before`, its line ends
     as the page wrote them (windows-text.js asCopied); null when nothing came. The clipboard is set to NOTHING first and
     read back until it holds it, so that what an earlier copy left there is not taken for this one's, as when that
     write has not taken yet. Each copy as the clipboard held it is kept in `raw`. */
  const raw = [];
  const copied = async (before) => {
    const clear = async () => (await call('return await vscode.env.clipboard.readText();')) === NOTHING
      || call('await vscode.env.clipboard.writeText(arg); return null;', NOTHING);
    if (!(await until(clear, 10000, 100))) return null;
    await before();
    await page.keyboard.press(key);
    const got = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();'); return v !== NOTHING ? v : null; }, 10000, 100);
    if (typeof got === 'string') raw.push(got);
    return asCopied(got);
  };
  /* Where the frame's point `p` is on the window's page. */
  const onPage = async (p) => {
    const fe = await f.frameElement().catch(() => null);
    const fb = fe ? await fe.boundingBox() : null;
    return fb && p ? { x: fb.x + p.x, y: fb.y + p.y } : null;
  };
  /* A drag with the main button from line `from` (its text's left) to line `to` (its right end) of the box. */
  const drag = async (o, from, to) => {
    const a = await onPage(await f.evaluate(pointOn, { ...o, index: from, end: false }));
    const b = await onPage(await f.evaluate(pointOn, { ...o, index: to, end: true }));
    if (!a || !b) return false;
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await page.mouse.up();
    return true;
  };
  /* A selection made in the page, after a click on the reply (`focus`), which gives the page the focus without touching
     a box, or else with the focus taken off the message box, whose own selection a copy would take. */
  let selection = null;
  const selected = (o, focus = true) => async () => {
    if (focus) await f.getByText(DONE, { exact: true }).last().click().catch(() => {});
    else await f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    selection = await f.evaluate(selectIn, o);
  };
  /* The lines' parts laid out for a screen reader, `v` read with it on and `was` laid out otherwise. */
  const spokenAs = (tag, v, was) => {
    const lines = v ? v.lines : [];
    check(lines.length > 0 && lines.every((l) => l.role === 'paragraph'), `${tag}: each line is a paragraph`, lines.map((l) => [l.kind, l.role]));
    const changed = lines.filter((l) => l.kind !== 'ctx');
    const before = (was ? was.lines : []).filter((l) => l.kind !== 'ctx');
    check(changed.length > 0 && changed.length === before.length && changed.every((l, i) => (before[i].number
      ? l.joined && l.number === null && l.sign === `${before[i].number} ${before[i].sign} ` : !l.joined && l.sign === `${before[i].sign} `)),
    `${tag}: an added or removed line's number and sign are one part, "<number> <sign> ", its sign with a space after it where it has no number`,
    { now: changed.map((l) => [l.kind, l.number, l.sign, l.joined]), was: before.map((l) => [l.kind, l.number, l.sign]) });
    const unchanged = lines.filter((l) => l.kind === 'ctx');
    check(unchanged.every((l) => !l.joined && (!l.number || /\S $/.test(l.number))), `${tag}: an unchanged line's number has a space after it`, unchanged.map((l) => [l.number, l.sign]));
    check(lines.every((l) => near(l.left, lines[0].left)) && changed.filter((l) => l.joined).every((l) => near(l.signRight, l.left)),
      `${tag}: every line's text starts in the same column, the joined part ending where it starts`, lines.map((l) => [l.kind, l.left, l.signRight]));
    check(lines.every((l) => !l.coloured), `${tag}: the code shows as text alone, not in the colours of its kinds`, lines.map((l) => [l.kind, l.coloured]));
  };
  try {
    await C.send(f, MESSAGE);
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(CARD.file)}?`) || null; }, 30000, 300);
    if (!check(!!card, 'the Edit of card.py asks with its card', await f.evaluate(C.readCards))) return;
    const onCard = { where: 'card' };
    const drawn = await readWhen(onCard, (v) => v.lines.some((l) => l.kind === 'del') && v.lines.some((l) => l.kind === 'add'));
    const kinds = drawn ? drawn.lines.map((l) => l.kind) : [];
    check(kinds.includes('del') && kinds.includes('add'), 'the card draws the removed and the added line', drawn && drawn.lines);
    const shownAs = (kind) => (drawn ? drawn.lines.filter((l) => kind.includes(l.kind)).map((l) => l.text) : []);

    // DC1. On the card: all its lines selected copy the text after the change; after a press on the removed line, the text before it.
    const after = await copied(selected({ ...onCard, from: 0, to: -1 }, false));
    check(same(linesOf(after), linesOf(shownAs(['ctx', 'add']).join('\n'))) && !linesOf(after).includes(CARD.old),
      "all the card's lines selected copy the unchanged ones and the added one, not the removed one", { copied: after, selected: selection });
    /* A press on the removed line's first word, as a hand would make it: on its words, not on the room of its indent,
       which the page takes for the log's empty room. */
    const del = await onPage(await f.evaluate(wordOn, { ...onCard, index: kinds.indexOf('del') }));
    if (del) await page.mouse.click(del.x, del.y);
    const marked = await read(onCard);
    check(!!marked && marked.before, 'a press on the removed line marks the card as taking the text before the change', marked && marked.before);
    const old = await copied(selected({ ...onCard, from: 0, to: -1 }, false));
    check(same(linesOf(old), linesOf(shownAs(['ctx', 'del']).join('\n'))) && !linesOf(old).includes(CARD.new),
      'then the same selection copies the removed line and the unchanged ones, not the added one', { copied: old, selected: selection });
    await shot('claude-diff-copy-01-card-dark', { features: ['claude-diff-copy'], part: C.EDITOR,
      expect: 'The card "Make this edit to card.py?" in a dark theme, its red line "total = width * height" selected, and any unchanged line around it; the green line "total = width * height * 2" not selected. Not: the green line highlighted.' });
    await f.evaluate(() => getSelection().removeAllRanges());

    // DC2. The card's lines laid out for a screen reader.
    await reader('on');
    const spokenCard = await readWhen(onCard, (v) => v.spoken && v.lines.every((l) => l.role === 'paragraph'));
    check(!!spokenCard && spokenCard.spoken, 'with accessibility support on the page is laid out for a screen reader', spokenCard && spokenCard.spoken);
    spokenAs('the card', spokenCard, drawn);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${card.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });

    // DC3. The rows drawn while laid out for a screen reader, and as drawn once it is off.
    const onRows = { where: 'row', has: ROWS.new.trim() };
    const spokenRows = await readWhen(onRows, (v) => v.lines.length === 4 && v.lines.every((l) => l.role === 'paragraph'));
    await f.evaluate(bringIn, ROWS.new.trim());
    await pointerAway(page, f, until);
    await shot('claude-diff-copy-02-spoken-dark', { features: ['claude-diff-copy'], part: C.EDITOR,
      expect: 'The row "Edit rows.py" open in a dark theme: four numbered lines, the red and the green line each with its number and sign together at the left, "2 −" and "2 +", the text of all four lines starting in one column, in plain text without the colours of their code. Not: a line\'s text pushed right of the others.' });
    await reader(readerWas === undefined ? null : readerWas);
    const backRows = await readWhen(onRows, (v) => !v.spoken && v.lines.every((l) => l.role === null && !l.joined && l.coloured));
    check(!!backRows && !backRows.spoken && backRows.lines.every((l) => l.role === null && !l.joined && /^\d+$/.test(String(l.number)) && l.coloured),
      "with it off again the rows' lines are as drawn: no paragraphs, number and sign apart, the number alone, the code in colour",
      backRows && backRows.lines.map((l) => [l.kind, l.role, l.number, l.sign, l.coloured]));
    spokenAs("the Edit's row", spokenRows, backRows);

    // DC4. On the Edit's row: a drag over its lines, and one from its removed line.
    await f.evaluate(bringIn, ROWS.new.trim());
    const rowAfter = await copied(() => drag(onRows, 0, 3));
    check(same(linesOf(rowAfter), ['def scale(value):', ROWS.new, '    return value * factor']),
      "a drag over the row's four lines copies the unchanged ones and the added one", { copied: rowAfter });
    const rowOld = await copied(() => drag(onRows, 1, 3));
    check(same(linesOf(rowOld), [ROWS.old, '    return value * factor']), 'one from the removed line copies it and the line below', { copied: rowOld });
    const rowMarked = await read(onRows);
    check(!!rowMarked && rowMarked.before, 'the row is marked as taking the text before the change meanwhile', rowMarked && rowMarked.before);
    await f.evaluate(() => getSelection().removeAllRanges());

    // DC5. Around a Write's box: the text it wrote in place of its box; an Edit's lines as they are.
    const report = await readWhen({ where: 'row', has: 'def area(self):' }, (v) => v.whole && v.folded);
    check(!!report && report.whole && report.folded, "the new file's row shows its first lines, the rest under its button", report && { whole: report.whole, folded: report.folded, lines: report.lines.length });
    await f.evaluate(bringIn, 'def area(self):');
    const whole = await copied(selected({ around: [ROWS.new.trim(), 'COLS = 5'], has: 'def area(self):' }));
    check(!!selection && selection.holds && !!whole && whole.includes(REPORT.text),
      "a selection from the line above the new file's row to the line below copies the text it wrote, the lines its row leaves out too", { copied: whole, selection });
    const gone = await until(async () => { const v = await read({ where: 'row', has: 'def area(self):' }); return v && !v.pre && !v.copied ? v : null; }, 5000, 50);
    check(!!gone, 'nothing is left in the box after the copy', gone);
    const two = await copied(selected({ where: 'row', has: 'def area(self):', from: 0, to: 1 }));
    check(same(linesOf(two), ['class Box:', '    def grow(self, size):']), 'two of its lines selected copy those lines', { copied: two });
    await f.evaluate(bringIn, 'COLS = 5');
    const table = await copied(selected({ around: ['def area(self):', ''], has: 'COLS = 5', done: DONE }));
    check(!!selection && selection.holds && !!table && table.includes(TABLE.after),
      'one around the row of the Write over table.py copies the text it wrote, its lines further down too', { copied: table, selection });
    await f.evaluate(bringIn, ROWS.new.trim());
    const edit = await copied(selected({ around: [CARD.new.trim(), 'def area(self):'], has: ROWS.new.trim() }));
    check(!!selection && selection.holds && !!edit && edit.includes(`def scale(value):\n${ROWS.new}\n    return value * factor`) && !edit.includes(ROWS.old),
      "one around the Edit's row copies its lines, the removed one left out", { copied: edit, selection });
    /* The copies above are compared with their CRLF line ends as LF on Windows alone, where the browser writes every
       copied text's line ends so; elsewhere a CR in a copy fails. */
    const windows = process.platform === 'win32';
    check(raw.length > 0 && raw.every((v) => (windows ? crlfOnly(v) : !v.includes('\r'))),
      `each copy's line ends are ${windows ? 'CRLF, as the browser writes a copied text on Windows' : 'LF, with no CR'}`, raw.map((v) => JSON.stringify(v).slice(0, 120)));
    await f.evaluate(() => getSelection().removeAllRanges());

    // DC6. The self of a parameter coloured as every other self.
    for (const [name, tag] of [[DARK, 'dark'], [LIGHT, 'light']]) {
      await theme(name);
      const c = await until(async () => { const v = await f.evaluate(selfColours, 'def area(self):'); return v && v.param && v.member && v.size && v.light === (tag === 'light') ? v : null; }, 20000, 200)
        || await f.evaluate(selfColours, 'def area(self):');
      check(!!c && !!c.param && /\bcc-code-self\b/.test(c.param.cls) && c.param.color === c.member.color && c.param.color !== c.size.color,
        `${tag}: the self of "def grow(self, size):" is coloured as the self of "self.width = size", unlike size`, c);
      if (tag === 'light') {
        await f.evaluate(bringIn, 'def area(self):');
        await pointerAway(page, f, until);
        await shot('claude-diff-copy-03-self-light', { features: ['claude-diff-copy'], part: C.EDITOR,
          expect: 'The row "Write report.py" open in a light theme on its first lines: in "def grow(self, size):" the word self the same blue as the self of "self.width = size" below it, and size a darker navy. Not: the first self black like the brackets.' });
      }
    }
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await reader(readerWas === undefined ? null : readerWas).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readBox, selfColours };
