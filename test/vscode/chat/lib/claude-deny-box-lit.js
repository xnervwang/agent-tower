// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box for another answer on Claude Code's request card, once it has the focus or holds words, as the Claude Code
 * panel's new look treats it (media/claude-request-card.js, media/chat.js, media/claude-look.css), for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-deny-box-lit.js), in Dark
 * Modern, Light Modern and Default High Contrast:
 *   lit     the focus on the second answer lights it; the focus in the box, empty or holding words, lights the box and
 *           none of the three answers. Holding words, the box shows "Enter" at its right, or "Enter to send" on a page
 *           wider than 35em, in the quiet ink no larger than the words, inside the box, its words kept clear of it, and No
 *           says "Esc to cancel" in its quiet ink; the 4 before the box is hidden
 *   left    left holding words for another part of the window, the box stays lit, its edge in the control border (the
 *           focus colour in high contrast), No says "Esc" again; back, the focus is in the box
 *   reset   the focus on the second answer, then in the empty box, then another part of the window: Yes is lit from that
 *           moment, and a click on the tab gives the focus back to Yes, not to the second answer
 * In Dark Modern and Light Modern the lit Yes keeps its fill and its ring under the pointer. In Dark Modern also: a
 * page narrower than 35em writes "Enter" and keeps less room; "Enter to send" is written exactly where the page is
 * wider than 35em of the chat's size (edgeCases()); Enter from the empty message box with the box lit denies with its
 * words; Esc in the box declines the request by stopping the turn and moves the box's words, with the focus, into the
 * message box after the draft there. Colours are compared as the card resolves the theme's variables, within one of
 * each channel; lengths within half a pixel. The theme, the chat's font size, the editor's layout and the channel
 * setting are restored afterwards.
 */
const common = require('./t3-replies-common');
const room = require('./editor-room');
const SP = require('./screen-px');
const { LIT } = require('../helper/stand-in-turns/claude-deny-box-lit');
const { pointerAway } = require('./pointer-away');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
const CARD = '.permission:not(.settled)';
const BOX = `${CARD} .perm-deny-row .perm-deny`;
const ANSWER = `${CARD} .perm-actions > button[data-decision]`;
const WORDS = 'use another dir';

/* In the page: the open request card's state, or { settled: true } once none is open. */
function readCard() {
  const card = document.querySelector('.permission:not(.settled)');
  if (!card) return { settled: true, input: document.getElementById('input').value, inInput: document.activeElement === document.getElementById('input'), status: document.body.dataset.status || '' };
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = (prop, value) => { const p = document.createElement('span'); p.style[prop] = value; card.appendChild(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const ink = (value) => rgba(probe('color', value));
  const answers = [...card.querySelectorAll('.perm-actions > button[data-decision]')];
  const row = card.querySelector('.perm-deny-row');
  const box = row.querySelector('.perm-deny');
  const no = answers.find((b) => b.dataset.decision === 'deny');
  const a = document.activeElement;
  const rs = getComputedStyle(row), after = getComputedStyle(row, '::after'), noAfter = getComputedStyle(no, '::after');
  const middle = document.getElementById('middle');
  /* The width the box's key words take in their font, the first of the words its ::after writes. */
  const said = /^"([^"]*)"/.exec(after.content);
  const wordsWidth = said ? (() => { const x = document.createElement('canvas').getContext('2d'); x.font = `${after.fontStyle} ${after.fontWeight} ${after.fontSize} ${after.fontFamily}`; return x.measureText(said[1]).width; })() : 0;
  return {
    settled: false,
    at: a === box ? 'box' : a === document.getElementById('input') ? 'message box' : a && a.dataset && a.dataset.decision ? `answer ${a.dataset.decision}` : a === document.body || !a ? 'body' : 'elsewhere',
    lit: answers.filter((b) => b.classList.contains('primary')).map((b) => b.dataset.decision),
    rowLit: row.hasAttribute('data-lit'),
    fills: answers.map((b) => rgba(getComputedStyle(b).backgroundColor)),
    value: box.value,
    num: getComputedStyle(row.querySelector('.perm-key')).visibility,
    after: { content: after.content, right: after.right, bottom: after.bottom, color: rgba(after.color), opacity: Number(after.opacity), size: parseFloat(after.fontSize), line: parseFloat(after.lineHeight), events: after.pointerEvents, width: wordsWidth },
    padRight: parseFloat(getComputedStyle(box).paddingRight), boxSize: parseFloat(getComputedStyle(box).fontSize),
    no: { content: noAfter.content, color: rgba(noAfter.color) },
    border: rgba(rs.borderTopColor),
    want: { quiet: ink('var(--cc-quiet)'), primary: ink('var(--cc-primary)'), control: ink('var(--cc-control-border)'), focus: ink('var(--vscode-focusBorder)'), fill: ink('var(--at-main-button-fill)') },
    wide: middle.getBoundingClientRect().width > 35 * parseFloat(getComputedStyle(middle).fontSize),
    input: document.getElementById('input').value,
    hasFocus: document.hasFocus(),
  };
}

/* In the page: the box's "Enter" with the page `px` wide, the page's own width put back after: { content, padRight, wide }. */
async function narrowed(px) {
  const was = document.body.style.width;
  document.body.style.width = `${px}px`;
  await new Promise((r) => requestAnimationFrame(() => r()));
  const row = document.querySelector('.permission:not(.settled) .perm-deny-row');
  const middle = document.getElementById('middle');
  const after = getComputedStyle(row, '::after');
  const said = /^"([^"]*)"/.exec(after.content);
  const x = document.createElement('canvas').getContext('2d');
  x.font = `${after.fontStyle} ${after.fontWeight} ${after.fontSize} ${after.fontFamily}`;
  const out = { content: after.content, width: said ? x.measureText(said[1]).width : 0, right: parseFloat(after.right) || 0, padRight: parseFloat(getComputedStyle(row.querySelector('.perm-deny')).paddingRight),
    size: parseFloat(getComputedStyle(row.querySelector('.perm-deny')).fontSize), wide: middle.getBoundingClientRect().width > 35 * parseFloat(getComputedStyle(middle).fontSize) };
  document.body.style.width = was;
  await new Promise((r) => requestAnimationFrame(() => r()));
  return out;
}

/* In the page: sets the page's body to each width in `widths` in turn and reads the box, which holds words and has
   the focus, as narrowed() does: the width and font size of the page's middle, the viewport's width, the box's own
   font size, how much narrower than the middle the box's text area is, and the key words at the box's right with the
   width they take and how far in from the right they are. Restores the body's width afterwards. */
async function edges(widths) {
  const was = document.body.style.width;
  const row = document.querySelector('.permission:not(.settled) .perm-deny-row');
  const box = row.querySelector('.perm-deny');
  const middle = document.getElementById('middle');
  const pen = document.createElement('canvas').getContext('2d');
  const out = [];
  for (const px of widths) {
    document.body.style.width = `${px}px`;
    await new Promise((r) => requestAnimationFrame(() => r()));
    const m = middle.getBoundingClientRect().width, size = parseFloat(getComputedStyle(middle).fontSize);
    const rs = getComputedStyle(row), after = getComputedStyle(row, '::after');
    const said = /^"([^"]*)"/.exec(after.content);
    pen.font = `${after.fontStyle} ${after.fontWeight} ${after.fontSize} ${after.fontFamily}`;
    const words = row.getBoundingClientRect().width - ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((a, k) => a + parseFloat(rs[k]), 0);
    out.push({ px, middle: m, size, viewport: innerWidth, rowSize: parseFloat(rs.fontSize), boxSize: parseFloat(getComputedStyle(box).fontSize),
      less: Math.round((m - words) * 100) / 100, content: after.content, width: said ? pen.measureText(said[1]).width : 0, right: parseFloat(after.right) || 0,
      padRight: parseFloat(getComputedStyle(box).paddingRight), focused: document.activeElement === box, wide: m > 35 * size });
  }
  document.body.style.width = was;
  await new Promise((r) => requestAnimationFrame(() => r()));
  return out;
}

/* The words the box may write with the page's middle `middle` pixels wide at a chat font size of `size`, one screen
   pixel being `px` page pixels: "Enter to send" over 35em, else "Enter". The page reads 35em from the box's own text
   area (claude-look.css cc-deny). A window zoomed out (px over 1) draws the card's and the box's 1px edges a screen
   pixel each and places the box on whole screen pixels, so that text area is narrower against the middle by more
   than a page pixel than at level 0, and the words change a little past 35em. There either is right within a screen
   pixel of 35em. */
function sendWords(middle, size, px = 1) {
  const e = 35 * size;
  if (px > 1 && Math.abs(middle - e) <= px + 1e-6) return [ENTER(false), ENTER(true)];
  return [ENTER(middle > e)];
}

/* Whether each reading of edges() in `xs` is as edgeCases() expects, one screen pixel being `px` page pixels: the
   words sendWords() allows, the words typed clear of them, more room kept where the box writes "Enter to send" than
   where it writes "Enter", and the text area as much narrower than the page's middle as at the first width. */
function edgeVerdicts(xs, px = 1) {
  const plain = Math.max(0, ...xs.filter((x) => x.content === ENTER(false)).map((x) => x.padRight));
  return xs.map((x) => !!(x.focused && x.rowSize === x.size && x.less > 0 && SP.near(x.less, xs[0].less, px) && sendWords(x.middle, x.size, px).includes(x.content)
    && x.width > 0 && x.padRight >= x.width + x.right - (px > 1 ? Math.max(0.5, px) : 0.5) && (x.content !== ENTER(true) || x.padRight > plain)));
}

/* The chat font sizes at which edgeCases() checks the box with the page as wide as the editor makes it (EDGE_SIZES),
   and those it checks on a page NARROW_PAGE wide (NARROW_SIZES). That page is under 400px, the width from which the
   card's sides get wider (claude-look.css), and at these sizes 35em is narrower than it. */
const EDGE_SIZES = Object.freeze([13, 16, 20]);
const NARROW_PAGE = 380;
const NARROW_SIZES = Object.freeze([10]);

/*
 * Checks the box, holding words and with the focus, at each chat font size in EDGE_SIZES and NARROW_SIZES
 * (chat.fontSize), with the page's body set a pixel narrower than 35em at that size, exactly 35em, and half a pixel
 * and a pixel wider (edges()). The box shows "Enter to send" exactly when the page's middle is wider than 35em at the
 * page's font size, and otherwise "Enter", as it did when the page's middle was the measured container; in a zoomed-out
 * window either within a screen pixel of 35em (sendWords()). Either way the words typed keep clear of it, and the box
 * keeps more room for "Enter to send" than for "Enter". The box has the page's font size, and its text area is inside
 * the page's middle and as much narrower than it at each of the four widths, within a screen pixel in a zoomed-out
 * window (lib/screen-px.js). EDGE_SIZES are checked with the page as wide as the editor lays it out, and NARROW_SIZES
 * at NARROW_PAGE, with the chat's editor group resized to give that width (lib/editor-room.js).
 */
async function edgeCases(t, c, box) {
  const { call, check, until } = t;
  PX = await SP.screenPx(c.f);
  const was = await call('return vscode.workspace.getConfiguration().inspect("chat.fontSize").globalValue;').catch(() => undefined);
  const size = (n) => call('await vscode.workspace.getConfiguration().update("chat.fontSize", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', n);
  const took = async (n) => {
    await size(n);
    return until(async () => ((await c.f.evaluate(() => parseFloat(getComputedStyle(document.getElementById('middle')).fontSize)).catch(() => 0)) === n ? true : null), 15000, 200);
  };
  const judge = async (where, n) => {
    if (!check(!!(await took(n)), `${where}: the page uses a chat font size of ${n}px`)) return;
    await box.click();
    await until(async () => ((await c.f.evaluate(() => document.activeElement && document.activeElement.classList.contains('perm-deny') && document.hasFocus())) ? true : null), 5000, 100);
    const e = 35 * n;
    const xs = await c.f.evaluate(edges, [e - 1, e, e + 0.5, e + 1]);
    const plain = Math.max(0, ...xs.filter((x) => x.content === ENTER(false)).map((x) => x.padRight));
    const ok = edgeVerdicts(xs, PX);
    for (const [i, x] of xs.entries()) {
      const either = sendWords(x.middle, n, PX).length > 1;
      const said = either ? '"Enter" or "Enter to send", a screen pixel or less from 35em,' : `"${x.wide ? 'Enter to send' : 'Enter'}"`;
      check(ok[i],
        `${where}, at a chat font size of ${n}px with the page's middle ${x.middle}px wide (${x.wide ? 'over' : 'not over'} 35em): the box shows ${said} with its words clear of it${x.wide && !either ? ', more room kept than for "Enter"' : ''}, its text area inside the page's middle and as much narrower than it as at ${xs[0].px}px`,
        { ...x, lessAtFirst: xs[0].less, roomForEnter: plain });
    }
  };
  try {
    for (const n of EDGE_SIZES) await judge('on the page as wide as the editor gives it', n);
    const w = (await room.widthTo(t, c.f, NARROW_PAGE, { most: 0.85, least: 0.12 })).width;
    if (check(w > 0 && w < 400 && w > 35 * Math.max(...NARROW_SIZES) + 1, `the chat's page is laid out ${NARROW_PAGE}px wide, under 400px`, w)) {
      for (const n of NARROW_SIZES) await judge(`on a page ${w}px wide`, n);
    }
  } finally {
    await size(was === undefined ? null : was).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await took(was === undefined ? 13 : Number(was)).catch(() => {});
  }
}

/* In the page: counts the times the page's own handling of the focus coming back (media/chat.js focusBack) has run
   while the page held the system's focus, for the step to read the card only once that handling is done. VS Code gives
   the page the focus a moment after a click on the tab or Focus Active Editor Group, and the page has nothing focused
   until then; a focus event whose handling ran while the page had lost the focus again moves nothing. A listener put
   after the page's starts its task after the page's, and counts the event when no blur and no other focus came between
   it and that task and the page has the focus then. Put once. */
function heldBacks() {
  if (window.__heldBacks !== undefined) return;
  window.__heldBacks = 0;
  let last = 0;
  window.addEventListener('blur', () => { last++; });
  window.addEventListener('focus', () => {
    const mine = ++last;
    setTimeout(() => { if (mine === last && document.hasFocus()) window.__heldBacks++; }, 0);
  });
}

const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* No's own "Esc", written from its data-esc. */
const ESC = (content) => content === '"Esc"' || content === 'attr(data-esc)';
const ENTER = (wide) => (wide ? '"Enter to send" / "Enter to send"' : '"Enter" / "Enter to send"');
/* The state without the colours wanted, for a check's details. */
const brief = (x) => x && (x.settled ? x : { at: x.at, hasFocus: x.hasFocus, lit: x.lit, rowLit: x.rowLit, num: x.num, value: x.value, after: x.after.content, padRight: x.padRight, no: x.no.content, border: x.border });

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const exec = (command) => call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`);
  const c = await common.open(t, 'deny-box-lit');
  if (!c) return;
  const EDITOR = common.EDITOR;
  try {
    const follow = async (id, kind) => {
      await theme(id);
      return until(async () => (await c.f.evaluate((k) => document.body.classList.contains(k), kind)) || null, 15000, 200);
    };
    const read = (want, ms = 20000) => until(async () => { const r = await c.f.evaluate(readCard); return r && want(r) ? r : null; }, ms, 150);
    const rest = () => c.f.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
    const box = c.f.locator(BOX).first();
    const answer = (i) => c.f.locator(ANSWER).nth(i);
    /* Another part of the window takes the focus: the card as it is then. */
    const leave = async () => {
      await c.f.evaluate(heldBacks);
      await exec('workbench.action.focusActivityBar');
      const left = await until(async () => (!(await c.f.evaluate(() => document.hasFocus())) ? await c.f.evaluate(readCard) : null), 5000, 100);
      return { left };
    };
    /* The page has the focus back, by `how` ('group' or 'tab'), once its own handling of it has run with the page
       holding the focus, counted from just before `how` (heldBacks): the card then. On Windows, late in a long run,
       VS Code now and then takes the click or the command without giving the page the system's focus at all: the
       page's document.hasFocus() stays false and no focus event comes, so the page has had nothing to hand on. Then
       another part of the window takes the focus and `how` is done once more, which a note says. Either way the card
       is read only once the page holds the focus, its own handling of it having run: where the focus lands is what
       the checks judge, and a page that never got the focus back has had no chance to place it. */
    const comeBack = async (how) => {
      const once = async () => {
        const before = await c.f.evaluate(() => window.__heldBacks);
        if (how === 'tab') await page.locator('.tabs-container .tab.active').first().click();
        else await exec('workbench.action.focusActiveEditorGroup');
        return until(async () => ((await c.f.evaluate(() => window.__heldBacks)) > before ? true : null), 15000, 100);
      };
      let held = await once();
      if (!held && !(await c.f.evaluate(() => document.hasFocus()))) {
        console.log(`  note  claude-deny-box-lit: ${how === 'tab' ? 'a click on the tab' : 'Focus Active Editor Group'} left the page without the system's focus; done once more`);
        await leave();
        held = await once();
      }
      return read((r) => r.hasFocus, held ? 5000 : 15000);
    };
    /* Whether VS Code's window has the system's focus, and the element of the workbench that has the keyboard's, for a
       failed check's details. */
    const windowFocus = async () => ({ focused: await call('return vscode.window.state.focused;').catch((e) => String(e)),
      workbench: await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}.${a.className}`.slice(0, 120) : ''; }).catch((e) => String(e)) });
    const noneFilled = (x) => x.lit.length === 0 && x.fills.every((f) => !same(f, x.want.fill));

    await pointerAway(page, c.f, until);
    await c.send(`[turn:claude-deny-box-lit] Read the problems.`);
    const asked = await read((r) => !r.settled, 30000);
    if (!check(!!asked, `the turn asks to call ${LIT.tool}, its card with the box for other words`, asked || await c.f.evaluate(() => document.body.innerText.slice(-400)))) return;
    for (const [name, id, kind] of THEMES) {
      if (!check(!!(await follow(id, kind)), `the page follows ${id}`, await c.f.evaluate(() => document.body.className))) continue;
      const hc = name === 'hc';
      await rest();
      await answer(1).focus();
      const second = await read((r) => r.at === 'answer allowSession');
      check(!!second && second.lit.join() === 'allowSession' && !second.rowLit && ESC(second.no.content), `${name}: the second answer with the focus is lit, No says Esc`, brief(second));

      /* The focus in the empty box: the box lit, no answer. */
      await box.click();
      await pointerAway(page, c.f, until);
      const empty = await read((r) => r.at === 'box');
      if (!check(!!empty, `${name}: a click puts the focus in the box`, brief(empty))) continue;
      check(noneFilled(empty) && empty.rowLit, `${name}: with the focus in the empty box none of the three answers is lit, the box is`, { ...brief(empty), fills: empty.fills, fill: empty.want.fill });
      check(empty.no.content === '"Esc to cancel"' && same(empty.no.color, empty.want.quiet), `${name}: No says "Esc to cancel", in the quiet ink`, { no: empty.no, quiet: empty.want.quiet });
      check(empty.after.content === 'none' && empty.num === 'hidden', `${name}: the empty box writes no key, and its 4 is hidden`, brief(empty));

      /* Words in it. */
      await page.keyboard.type(WORDS);
      const typed = await read((r) => r.value === WORDS);
      if (!check(!!typed, `${name}: the words go into the box`, brief(typed))) continue;
      check(noneFilled(typed) && typed.rowLit && typed.num === 'hidden' && typed.no.content === '"Esc to cancel"', `${name}: holding words, the box lit, no answer, the 4 hidden, No "Esc to cancel"`, brief(typed));
      const a = typed.after;
      check(a.content === ENTER(typed.wide) && parseFloat(a.right) >= 0 && parseFloat(a.bottom) >= 0 && a.events === 'none' && a.size >= typed.boxSize * 0.7 && a.size <= typed.boxSize + 0.05 && a.line >= a.size,
        `${name}: "${typed.wide ? 'Enter to send' : 'Enter'}" at the box's right, inside it, no larger than the box's words, on a line no lower than its words`, { after: a, wide: typed.wide, box: typed.boxSize });
      check(hc ? same(a.color, typed.want.primary) && near(a.opacity, 0.7, 0.01) : same(a.color, typed.want.quiet) && near(a.opacity, 1, 0.01),
        `${name}: in the ${hc ? "theme's text colour at .7" : 'quiet ink'}`, { color: a.color, opacity: a.opacity, want: hc ? typed.want.primary : typed.want.quiet });
      check(a.width > 0 && typed.padRight >= a.width + parseFloat(a.right) - tol(0.5), `${name}: the words keep clear of "${typed.wide ? 'Enter to send' : 'Enter'}", the box's room at its right at least as wide as it`, { padRight: typed.padRight, words: a.width, right: a.right });
      if (name === 'dark') {
        await shot('claude-deny-box-lit-01-words-dark', { features: ['claude-deny-box-lit'], part: EDITOR,
          expect: `A Claude Code chat tab in Dark Modern, its request card for getDiagnostics over the message box: the answers "1 Yes", "2 Yes, allow ..." and "3 No", none of them filled in Claude's orange; at the right of No the grey words "Esc to cancel"; under them the box for other words ringed in blue with "${WORDS}" in it and the grey words "Enter to send" at its right end. No 4 at the box's left. Not: an orange "1 Yes", "Esc" alone at No's right, or a 4 before the words.` });
        const thin = await c.f.evaluate(narrowed, 420);
        check(!thin.wide && thin.content === ENTER(false) && thin.width > 0 && thin.padRight >= thin.width + thin.right - tol(0.5) && thin.padRight < typed.padRight,
          'on a page 420px wide, narrower than 35em, the box writes "Enter" and keeps less room, its words still clear of it', { thin, wide: typed.padRight });
        await edgeCases(t, c, box);
        await box.click();
        await pointerAway(page, c.f, until);
        check(!!(await read((r) => r.at === 'box' && r.value === WORDS)), 'dark: after the font size and width checks, the focus is back in the box with its words');
      } else if (hc) {
        await shot('claude-deny-box-lit-03-words-high-contrast', { features: ['claude-deny-box-lit'], part: EDITOR,
          expect: `The same card in Default High Contrast on a black page: none of the three answers filled white, "Esc to cancel" at No's right, the box with the theme's focus ring holding "${WORDS}" and "Enter to send" at its right in white a little dimmed. Not: a white-filled answer, or "Esc" alone at No's right.` });
      }

      /* Left holding words, and back. */
      const away = await leave();
      const kept = away.left;
      check(!!kept && kept.rowLit && noneFilled(kept) && same(kept.border, hc ? kept.want.focus : kept.want.control) && ESC(kept.no.content) && kept.after.content === 'none' && kept.num === 'visible',
        `${name}: the focus gone with words in the box, the box stays lit, its edge in the ${hc ? 'focus colour' : 'control border'}, No says Esc, the 4 back`, kept && { ...brief(kept), want: hc ? kept.want.focus : kept.want.control });
      const back = await comeBack('group');
      check(!!back && back.at === 'box' && back.rowLit && back.value === WORDS, `${name}: the focus back, it is in the box holding the words`, brief(back));

      /* Emptied, then the second answer, the empty box and away: Yes from that moment, and back on Yes. */
      await box.fill('');
      await answer(1).focus();
      await read((r) => r.at === 'answer allowSession');
      await box.click();
      await pointerAway(page, c.f, until);
      const inEmpty = await read((r) => r.at === 'box' && r.value === '');
      check(!!inEmpty && inEmpty.rowLit && noneFilled(inEmpty), `${name}: from the second answer into the empty box, the box lit`, brief(inEmpty));
      const gone = await leave();
      check(!!gone.left && gone.left.lit.join() === 'allowOnce' && !gone.left.rowLit, `${name}: the empty box left for another part of the window, Yes is lit at once, not the second answer`, brief(gone.left));
      const tab = await comeBack('tab');
      check(!!tab && tab.at === 'answer allowOnce' && tab.lit.join() === 'allowOnce', `${name}: a click on the tab gives the focus back to Yes`,
        tab && tab.at === 'answer allowOnce' ? brief(tab) : { ...brief(tab), window: await windowFocus() });
      /* The lit Yes keeps its fill and its ring under the pointer, as the panel's lit answer does; a high contrast
         theme draws its lit answer its own way. */
      if (!hc) {
        const YES = `${ANSWER}[data-decision="allowOnce"]`;
        const paint = () => c.f.evaluate((sel) => { const b = document.querySelector(sel); const x = getComputedStyle(b); return { bg: x.backgroundColor, ring: x.boxShadow, lit: b.classList.contains('primary'), over: b.matches(':hover') }; }, YES);
        const still = await paint();
        await c.f.locator(YES).first().hover();
        const hovered = await until(async () => { const p = await paint(); return p.over ? p : null; }, 5000, 100);
        check(!!hovered && still.lit && !still.over && hovered.bg === still.bg && hovered.ring === still.ring,
          `${name}: with the pointer over it, the lit Yes keeps its fill and its ring`, { still, hovered });
        if (name === 'dark') {
          await shot('claude-deny-box-lit-04-lit-hover-dark', { features: ['claude-lit-hover'], part: EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern, its request card for getDiagnostics: the pointer over "1 Yes", which is filled in Claude\'s deeper orange with a thin ring of the theme\'s blue focus colour inside its edge, the same orange as without the pointer. Not: Yes a lighter or darker orange under the pointer, or its ring gone.' });
        }
        await pointerAway(page, c.f, until);
      }
      if (name === 'light') {
        await shot('claude-deny-box-lit-02-back-light', { features: ['claude-deny-box-lit'], part: EDITOR,
          expect: 'A Claude Code chat tab in Light Modern, the request card for getDiagnostics: "1 Yes" filled in Claude\'s deeper orange with the focus on it, "2 Yes, allow ..." and "3 No" not filled, "Esc" alone at the right of No, and under them the empty box for other words with a 4 before its grey placeholder "Tell Claude what to do instead", no blue ring. Not: the second answer filled, the focus in the box, or "Esc to cancel".' });
      }
      await rest();
    }

    await follow('Default Dark Modern', 'vscode-dark');
    /* Enter from the empty message box with the box lit: a denial with its words. */
    await box.click();
    await page.keyboard.type('use t7');
    await c.f.locator('#input').focus();
    const lit = await read((r) => r.at === 'message box' && r.value === 'use t7');
    check(!!lit && lit.rowLit && noneFilled(lit), 'the box left holding words for the message box stays lit', brief(lit));
    await c.f.press('#input', 'Enter');
    const denied = await c.ended(LIT.done);
    check(!!denied && /denied with the words .*use t7/.test(denied.log), 'Enter in the empty message box denies the request with the box\'s words', denied && denied.log.slice(-300));

    /* Esc in the box: declined by stopping the turn, the words after the draft in the message box. */
    await c.send(`[turn:claude-deny-box-lit] Read them once more.`);
    const again = await read((r) => !r.settled, 30000);
    if (check(!!again, 'the turn asks again', brief(again))) {
      await c.f.fill('#input', 'draft words');
      await box.click();
      await page.keyboard.type('put it in notes/t2');
      await read((r) => r.at === 'box' && r.value === 'put it in notes/t2');
      await page.keyboard.press('Escape');
      const after = await read((r) => r.settled, 20000);
      check(!!after && after.input === 'draft words\nput it in notes/t2' && after.inInput, 'Esc in the box declines the request, its words in the message box on a line after the draft, the focus there', after);
      const stopped = await until(async () => { const s = await c.state(); return s && s.status === 'idle' ? s : null; }, 30000, 300);
      check(!!stopped && !stopped.log.includes(`${LIT.done} allowed`) && !stopped.log.includes('put it in notes/t2'), 'the turn ends without the call allowed and without the words sent', stopped && stopped.log.slice(-300));
      await c.f.fill('#input', '');
      common.drewCleanly(check, stopped, 'the box for other words lit');
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCard, edgeVerdicts, sendWords };
