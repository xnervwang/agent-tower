// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Claude Code's request card draws a long line of a file's change, as the Claude Code panel's new look draws it,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-card-long-lines.js;
 * chat/media/claude-box-cap.js lines and .css). The card asks to Edit three lines, the second indented 4 spaces and 392
 * characters long, one word in its middle changed:
 *   the page 393px wide   the removed line is cut to what claude-box-cap.js cutRemoved keeps of it, "… " before it and
 *       "… N more characters" after it in the main ink no larger than the chat's; the added line drawn whole, the rows
 *       it wraps onto further in than its indent, the removed line's further in than its first row; both keep their
 *       spaces where they wrap; over the box and close to it "Long lines are cut here." in the read ink no larger than
 *       the chat's with Open in editor in the control fill inside a hairline, its words whole; the box held as any
 *       card's (no data-preview).
 *   Open in editor opens the Edit's own change as text, as the panel's new look does in VS Code: a read-only editor
 *       in front in the group beside the chat, titled Proposed change, the old text each line after "- " over the new
 *       text each line after "+ " (claude-box-cap.js proposedText).
 *   the page 600px wide   the lines all fit as the panel reckons it (cardLines): none is cut, no note, and the box
 *       is marked to hold 20 of the chat's lines (data-preview="long lines"), keeping within its greatest height; at
 *       393px again they are cut again.
 *   light and high contrast   the note, its button and the words after the cut in the theme's inks.
 * Lengths within half a pixel; colours as the theme's tokens resolve on the card. Each width is laid out once the
 * layout under the page is done, with the secondary side bar closed while it runs (lib/editor-room.js). The theme, the
 * layout, the side bar and the tabs are put back, and the request is declined.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const B = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-box-cap.js'));
const L = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'media', 'claude-line-cut.js'));
const { pointerAway } = require('./pointer-away');
const { sideBarAway, widthTo } = require('./editor-room');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const MESSAGE = '[turn:claude-card-long-lines] Change the month in show.js.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
const NARROW = 393;
const WIDE = 600;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the open card's change box, each of its lines (its own text, what a cut added before and after it, its
   indent, the left of its first two rows), the note over the box and its button, the view and fonts the card is laid
   out by, and the inks the theme's tokens give inside the box and on the card. */
function readCard() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0);
  const box = card && card.querySelector(':scope > .perm-diff');
  if (!box || box.hidden) return null;
  const rect = (e) => { const r = e.getBoundingClientRect(); return { left: r2(r.left), top: r2(r.top), right: r2(r.right), bottom: r2(r.bottom), width: r2(r.width), height: r2(r.height) }; };
  const ink = (where, prop, expr) => { const p = document.createElement('span'); p.style[prop] = expr; where.appendChild(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const line = box.querySelector('.d-add, .d-del') || box;
  const body = getComputedStyle(document.body);
  /* The left of each row the text of `code` takes, the words a cut added and the indent that takes no room left out. */
  const rowsOf = (code) => {
    const out = [];
    const walk = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement.closest('.diff-cut, .diff-indent')) continue;
      for (let i = 0; i < n.length; i++) {
        const rg = document.createRange();
        rg.setStart(n, i);
        rg.setEnd(n, i + 1);
        const r = rg.getClientRects()[0];
        if (!r || r.width === 0) continue;
        if (!out.some((x) => Math.abs(x.top - r.top) < 2)) out.push({ top: r2(r.top), left: r2(r.left) });
      }
    }
    return out;
  };
  const lines = [...box.querySelectorAll(':scope > .diff-rows > .diff-row')].map((row) => {
    const code = row.querySelector(':scope > .diff-text');
    const s = code ? getComputedStyle(code) : null;
    const own = code ? [...code.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('diff-cut'))).map((n) => n.textContent).join('') : '';
    const end = code && code.querySelector(':scope > .diff-cut-end');
    const front = code && code.querySelector(':scope > .diff-cut:not(.diff-cut-end)');
    const es = end ? getComputedStyle(end) : null;
    return { k: row.classList.contains('d-add') ? '+' : row.classList.contains('d-del') ? '-' : ' ', text: own, front: front ? front.textContent : '',
      end: end ? { words: end.textContent, color: es.color, size: parseFloat(es.fontSize), display: es.display } : null,
      hang: code ? code.style.getPropertyValue('--hang') : '', padding: s ? parseFloat(s.paddingLeft) : 0, indent: s ? parseFloat(s.textIndent) : 0, wraps: s ? s.whiteSpace : '',
      left: code ? r2(code.getBoundingClientRect().left) : 0, rows: code ? rowsOf(code) : [],
      /* The width of one column of the line's code font. */
      ch: s ? (() => { const cx = document.createElement('canvas').getContext('2d'); cx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return r2(cx.measureText('0').width); })() : 0 };
  });
  const bs = getComputedStyle(box);
  const note = card.querySelector(':scope > .cc-cut-note');
  const open = note && note.querySelector('.cc-cut-open');
  const ns = note ? getComputedStyle(note) : null;
  const os = open ? getComputedStyle(open) : null;
  return {
    request: (card.querySelector('button[data-decision="allowOnce"]') || { dataset: {} }).dataset.request || '',
    page: { width: innerWidth, height: innerHeight }, chat: parseFloat(body.getPropertyValue('--vscode-chat-font-size')) || 13,
    code: parseFloat(body.getPropertyValue('--cc-chosen-code-size')) || 0, view: parseFloat(card.style.getPropertyValue('--view')) || 0,
    hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-light'),
    box: { rect: rect(box), preview: box.getAttribute('data-preview'), full: box.hasAttribute('data-full'), max: parseFloat(bs.maxHeight), cap: bs.getPropertyValue('--cap').trim() },
    lines,
    note: note && !note.hidden && note.getClientRects().length > 0 ? {
      text: note.textContent, rect: rect(note), next: note.nextElementSibling === box, color: ns.color, size: parseFloat(ns.fontSize), line: parseFloat(ns.lineHeight),
      open: open && !open.hidden ? { text: open.textContent, rect: rect(open), color: os.color, bg: os.backgroundColor, shadow: os.boxShadow, weight: os.fontWeight, size: parseFloat(os.fontSize),
        padding: os.padding, radius: os.borderTopLeftRadius, border: os.borderTopStyle, cut: open.scrollWidth > open.clientWidth + 1,
        room: parseFloat(os.paddingLeft) > 0 && parseFloat(os.paddingRight) > 0 } : null,
    } : null,
    inks: { primary: ink(line, 'color', 'var(--cc-primary)'), read: ink(card, 'color', 'var(--cc-ink-read)'), fill: ink(card, 'backgroundColor', 'var(--at-fill-control)'),
      hairline: ink(card, 'color', 'var(--at-hairline-strong)') },
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { CARD, BEFORE, DONE } = C.turnOf('claude-card-long-lines');
  C.putFiles(folder, { [CARD.file]: BEFORE });
  /* The rows the card shows: the Edit's own strings, one unchanged line kept beside the change. */
  const ROWS = [{ k: ' ', t: 'function show() {' }, { k: '-', t: CARD.oldLine }, { k: '+', t: CARD.newLine }, { k: ' ', t: '}' }];
  const cut = B.cutRemoved(ROWS).rows[1];
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const putSide = await sideBarAway(t);
  const conv = await C.open(t, { channel: 'Stand-in card long lines' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); await putSide(); return; }
  const { f } = conv;
  const kindOf = (v) => (v.hc ? 'hc' : v.light ? 'light' : 'dark');
  const cardIn = async (want) => (await until(async () => { const v = await f.evaluate(readCard); return v && want(v) ? v : null; }, 20000, 200)) || f.evaluate(readCard);
  /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it, once the
     layout under the page is done. */
  let sized = null;
  const sizeTo = async (px) => {
    sized = await widthTo(t, f, px, { most: 0.8 });
    if (sized.width !== px) console.log(`  note  claude card long lines: the page laid out ${sized.width}px wide of ${px} ${JSON.stringify(sized)}`);
    return sized.width;
  };
  /* The width that counts as `px` when the page is `got` wide: `got` itself if the window is drawn at another scale
     and `got` is within a screen pixel of `px`, else `px`. */
  const standsFor = (got, px) => (sized && sized.scaled && got > 0 && Math.abs(got - px) < sized.screen ? got : px);
  const within = () => (sized && sized.scaled ? ', or within a screen pixel of it' : '');
  /* The pointer off the card, over the top left of the log, once nothing on the card is under it. */
  const away = async () => {
    await f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
    await until(() => f.evaluate(() => !document.querySelector('#log .permission:not(.settled) :hover')), 5000, 50);
  };
  /* The lines `v` shows cut as cardLines cuts them for its view and fonts. */
  const fitOf = (v) => B.fits(ROWS, { width: v.page.width, height: v.page.height, chat: v.chat, code: v.code });
  /* Card `v` at the narrow width: the removed line cut, the added one whole and hung, the note and its button. */
  const judgeCut = (tag, v) => {
    const [, del, add] = v ? v.lines : [];
    check(!!v && !fitOf(v) && v.box.preview === null && v.box.cap !== '20', `${tag}: the lines do not all fit, and the box is held as any card's`, v && { page: v.page, box: v.box });
    check(!!del && del.k === '-' && del.text === cut.t && del.front === '… ' && !!del.end && del.end.words === L.endWords(cut.cut) && del.end.display === 'inline-block',
      `${tag}: the removed line is cut to ${cut.t.length} of its ${CARD.oldLine.length} characters, "… " before it and "${L.endWords(cut.cut)}" after it`,
      del && { text: del.text.length, front: del.front, end: del.end });
    check(!!del && !!del.end && del.end.color === v.inks.primary && del.end.size >= v.chat * 0.75 && del.end.size <= v.chat + 0.05, `${tag}: the words of the cut in the main ink, no larger than the chat's`,
      del && { end: del.end, primary: v.inks.primary, chat: v.chat });
    check(!!add && add.k === '+' && add.text === CARD.newLine && !add.end && !add.front, `${tag}: the added line drawn whole`, add && { text: add.text.length, end: add.end });
    /* A wrapped row starts further in than its line's first row, past the line's own indent, and not so far in that it
       leaves the row little room. */
    const quarter = v ? v.box.rect.width / 4 : 0;
    check(!!add && !!del && del.hang === '0' && add.hang === '4' && add.rows.length >= 2 && near(add.rows[0].left, add.left)
      && add.rows[1].left - add.left > 4 * add.ch + 0.5 && add.rows[1].left - add.left < quarter
      && del.rows.length >= 2 && del.rows[1].left - del.left > 0.5 && del.rows[1].left - del.left < quarter,
      `${tag}: the added line's rows after its first start further in than its indent, the cut line's further in than its first row, neither past a quarter of the box`,
      add && del && { quarter, add: { hang: add.hang, ch: add.ch, left: add.left, rows: add.rows.slice(0, 2) }, del: { hang: del.hang, ch: del.ch, left: del.left, rows: del.rows.slice(0, 2) } });
    check(!!add && !!del && add.wraps === 'break-spaces' && del.wraps === 'break-spaces' && v.lines[0].wraps === 'pre', `${tag}: a changed line keeps its spaces where it wraps, an unchanged one stays on its row`,
      v && v.lines.map((l) => l.wraps));
    const n = v && v.note;
    check(!!n && n.next && n.text === `Long lines are cut here. ${B.OPEN_WORDS}` && n.rect.bottom <= v.box.rect.top + tol(0.5) && v.box.rect.top - n.rect.bottom <= v.chat && n.color === v.inks.read
      && n.size >= v.chat * 0.75 && n.size <= v.chat + 0.05 && n.line >= n.size * 1.15 && n.line <= n.size * 2,
      `${tag}: over the box, clear of it and close to it, "Long lines are cut here. ${B.OPEN_WORDS}" in the read ink, no larger than the chat's, on an even line`, n ? { note: n, box: v.box.rect, read: v.inks.read } : v && v.note);
    const o = n && n.open;
    check(!!o && o.text === B.OPEN_WORDS && o.bg === v.inks.fill && o.shadow.startsWith(v.inks.hairline) && o.shadow.includes('inset') && Number(o.weight) >= 400 && Number(o.weight) <= 600
      && o.room && !o.cut && o.border === 'none' && near(o.size, n.size) && o.rect.height >= o.size && o.rect.height <= o.size * 2.2 && o.rect.right <= v.box.rect.right + tol(0.5),
      `${tag}: ${B.OPEN_WORDS} in the control fill inside a hairline, not bold, at the note's size, its words whole with room at both sides, inside the card's width`, o && { open: o, inks: v.inks });
  };

  try {
    let got = await sizeTo(NARROW);
    check(got === standsFor(got, NARROW), `the chat's page is ${NARROW}px wide${within()}`, got);
    await C.send(f, MESSAGE);
    // CL1. 393px, dark: the removed line cut, the note and Open in editor over the box.
    let v = await cardIn((x) => x.lines.length === 4 && !!x.note && kindOf(x) === 'dark');
    if (!check(!!v && v.lines.length === 4, 'the Edit of show.js asks with its card, its four lines in the box', v)) return;
    judgeCut('393px, dark', v);
    await pointerAway(page, f, until);
    await shot('claude-card-long-lines-01-cut-393', { features: ['claude-card-long-lines'], part: C.EDITOR,
      expect: 'The chat about 393 pixels wide in a dark theme, the change\'s diff open beside it. The card "Make this edit to show.js?" with its folder, then the line "Long lines are cut here." with a small "Open in editor" button on a slightly lighter fill with a thin edge, then the box: "function show() {", the removed line in a red band starting "… CHARLIE DELTA ECHO" over three rows and ending "… 78 more characters" in the text\'s own light colour, then the added line "const message = "alpha bravo…" in a green band, its rows after the first starting further right than its first character, past its indent; "2 more lines" or a similar row under the box. Not: the removed line drawn whole, no note over the box, or the added line\'s wrapped rows starting under its first character.' });

    // CL2. Open in editor opens the Edit's own change as text: a read-only editor titled Proposed change, in front in
    //      the group beside the chat, its old text after "- " over its new text after "+ ", as the panel's new look
    //      opens it in VS Code; the chat's group is brought to the front first.
    const want = B.proposedText({ old_string: CARD.old, new_string: CARD.new });
    const proposed = () => call(`const groups = vscode.window.tabGroups.all;
      const chat = groups.find((g) => g.tabs.some((t) => t.input && typeof t.input.viewType === 'string'));
      for (const g of groups) for (const t of g.tabs) {
        if (t.label.trim() !== arg || !t.input || !t.input.uri) continue;
        const d = vscode.workspace.textDocuments.find((x) => x.uri.toString() === t.input.uri.toString());
        return { label: t.label, active: t.isActive && g.isActive, column: g.viewColumn, chat: chat ? chat.viewColumn : null, scheme: t.input.uri.scheme, text: d ? d.getText() : null };
      }
      return null;`, B.PROPOSED);
    await call('await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;').catch(() => {});
    const none = await until(async () => ((await proposed()) ? null : true), 10000, 200);
    const tapped = await C.tap(f, '#log .permission:not(.settled) > .cc-cut-note > .cc-cut-open');
    const opened = await until(async () => { const x = await proposed(); return x && x.active && x.text !== null ? x : null; }, 15000, 200);
    const diffs = (await C.diffTabs(call)) || [];
    const diff = diffs.find((x) => x.request === v.request) || null;
    check(!!none && tapped && !!opened && opened.text === want && opened.chat !== null && opened.column !== opened.chat && opened.scheme !== 'file' && opened.scheme !== 'untitled'
      && !!diff && opened.column === diff.column,
      `${B.OPEN_WORDS} over the box opens the Edit's change as text titled ${B.PROPOSED}, in front in the group of its diff beside the chat, its old text after "- " over its new after "+ "`,
      { none: !!none, tapped, opened: opened && { ...opened, text: opened.text && opened.text.slice(0, 80), same: opened.text === want }, want: want.slice(0, 80), diffs });
    /* The tab it opened closed again, so that the groups are as they were for the widths after this. */
    await call(`const ts = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.label.trim() === arg && t.input && t.input.uri && t.input.uri.scheme !== 'file');
      await vscode.window.tabGroups.close(ts); return ts.length;`, B.PROPOSED).catch(() => 0);
    await until(async () => ((await proposed()) ? null : true), 10000, 200);
    await away();

    // CL3. 600px: the lines all fit; none cut, no note, the box holds 20 lines. Back at 393px they are cut again.
    got = await sizeTo(WIDE);
    const wide = standsFor(got, WIDE);
    check(got === wide, `the chat's page is ${WIDE}px wide${within()}`, got);
    v = await cardIn((x) => x.page.width === wide && x.box.preview === 'long lines');
    const [, del, add] = v ? v.lines : [];
    check(!!v && fitOf(v), `at ${WIDE}px and ${v ? v.page.height : '?'}px high the lines all fit as the panel reckons it`, v && { page: v.page, chat: v.chat, code: v.code });
    check(!!v && v.box.preview === 'long lines' && v.box.cap === '20' && !v.note && !!del && del.text === CARD.oldLine && !del.end && !del.front && add.text === CARD.newLine,
      'none is cut, no note over the box, and the box is marked to hold 20 of the chat\'s lines', v && { box: v.box, note: v.note, del: del && del.text.length });
    check(!!v && v.view > 0 && v.box.rect.height <= v.box.max + tol(0.5) && v.box.max <= v.view + tol(0.5) && v.box.max >= v.chat * 4,
      'its box keeps within its greatest height, which is a few lines at least and no more than the view',
      v && { max: v.box.max, height: v.box.rect.height, view: v.view, full: v.box.full });
    check(!!del && del.hang === '4' && add.hang === '4' && del.rows.length >= 2 && near(del.rows[1].left - del.left, del.padding) && near(del.padding, add.padding),
      'both lines drawn whole hang their rows as far in as each other', del && { del: { hang: del.hang, padding: del.padding, rows: del.rows.slice(0, 2), left: del.left }, add: add.hang });
    await pointerAway(page, f, until);
    await shot('claude-card-long-lines-02-fit-600', { features: ['claude-card-long-lines'], part: C.EDITOR,
      expect: 'The chat about 600 pixels wide in a dark theme. The card "Make this edit to show.js?" with no "Long lines are cut here." line; its box shows "function show() {", the whole removed line "const message = "alpha bravo charlie…" over about six rows in a red band, the whole added line the same way in green with "april" marked, and "}", all in the box with no row under it; each line\'s rows after its first start further in than its first row. Not: "… N more characters", a note over the box, or the box cut short with a row of more lines under it.' });
    got = await sizeTo(NARROW);
    const narrow = standsFor(got, NARROW);
    await away();
    v = await cardIn((x) => x.page.width === narrow && !!x.note);
    judgeCut('393px again', v);

    // CL4. Light and high contrast: the note, its button and the words of the cut in the theme's inks.
    for (const [kind, name] of THEMES.slice(1)) {
      await theme(name);
      await away();
      const x = await cardIn((y) => kindOf(y) === kind && !!y.note && y.lines.length === 4);
      const d = x && x.lines[1];
      const n = x && x.note;
      check(!!d && !!d.end && d.end.color === x.inks.primary && !!n && n.color === x.inks.read && !!n.open && n.open.color === x.inks.read && n.open.bg === x.inks.fill
        && n.open.shadow.startsWith(x.inks.hairline), `${kind}: the words of the cut in the main ink, the note and ${B.OPEN_WORDS} in the read ink, its fill and hairline the theme's`,
      x && { end: d && d.end, note: n, inks: x.inks });
      if (kind === 'hc') {
        await pointerAway(page, f, until);
        await shot('claude-card-long-lines-03-cut-393-hc', { features: ['claude-card-long-lines'], part: C.EDITOR,
          expect: 'The same card in the high contrast theme, black with light edges: "Long lines are cut here." in white with "Open in editor" in white inside a thin edge of the theme\'s contrast colour and no fill, and in the box the cut removed line ending "… 78 more characters" in white. Not: the words of the cut in grey, or "Open in editor" on a grey fill.' });
      }
    }
    await theme(THEMES[0][1]);
    v = await f.evaluate(readCard);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="deny"][data-request="${v ? v.request : ''}"]`);
    const ended = await until(async () => { const x = await f.evaluate(C.readCards); return x.status === 'idle' && x.log.includes(DONE) ? x : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'declined, the turn ends with its reply, and the page logs no error',
      ended && { broken: ended.broken, errors: ended.errors });
    check(!!ended && !(await f.evaluate(() => !!document.querySelector('#log .cc-cut-note'))), 'the answered card keeps no note', ended && ended.status);
    check(C.fileText(folder, CARD.file) === BEFORE, 'the file is left as it was', C.fileText(folder, CARD.file));
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await conv.close();
    await putSide();
  }
}

module.exports = { run, readCard };
