// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much of a change Claude Code's request card and the call's row show, as the Claude Code panel's new look holds
 * them, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-diff-cap.js;
 * chat/media/claude-box-cap.js and .css, claude-diff-fold.js and .css). The most a card's view can be is the page less
 * the blocks the bar under the log shows in its flow.
 *   the Write of a new file of 24 lines, its card   the change's box, a long one, held to a few lines at least and well
 *       under the page (data-full), scrolling, a row joined under it saying "N more lines" with an arrow down, N the
 *       lines that reach under the box, its button whole inside it; the box takes the focus, its edge and an outline
 *       inside it the focus ring from the keyboard (the contrast border in high contrast), the ring down the row's
 *       sides; Down on it scrolls a line at most; the row's button pages the box down
 *       to its end, says "N more lines" with an arrow up there and goes back to the top; in Dark Modern, Light Modern
 *       and Default High Contrast, the inks those the theme's tokens give.
 *   its row once allowed   the first 6 of the file's lines, "18 more lines" with a chevron under them in the quiet ink,
 *       the other 18 lines' text in the row hidden until found; the button shows them all and says Show less, which
 *       shows the 6 again; the lines never scroll.
 *   the Edit that puts 20 lines for one   its card's box held the same way; its row, in a box at least 448px wide, the
 *       first 10 lines and "N more lines" for the rest; in a box under 448px, once the page narrows, the first 6.
 *   the WebFetch of a 1,990-character address   the card, which has no command, at most its room, no taller than its
 *       view and a fair part of it, its view no taller than the page less the blocks under the log, the address's box
 *       under the card's room; on a page narrowed so that the address does not fit, its box held to a part of the view
 *       (data-full), its padding inside that, scrolling.
 * Positions within half a pixel. The theme, the layout and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-diff-cap] Write the list, grow the plan and fetch the page.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['hc', 'Default High Contrast']]);
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
/* Whether a computed outline is a solid one drawn at all, in colour `color`. */
const outlineIs = (o, color) => { const m = /^([0-9.]+)px solid (.+)$/.exec(String(o || '')); return !!m && Number(m[1]) > 0 && m[2] === color; };
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const NARROW = 393;

/* In the page: the open request card, its view as the page works it out and as the card has it, its room, the change's
   box with the lines in it and the row under it, the address's box, and the inks the theme's tokens give on the card. */
function readCard() {
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => !c.hidden && c.getClientRects().length > 0);
  if (!card) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  /* Within one screen pixel where the window is zoomed out (screen-px.js), else half a pixel. */
  const onePx = 1 / window.devicePixelRatio;
  const near = (a, b) => Math.abs(a - b) <= (onePx > 1 ? onePx : 0.5);
  const rect = (e) => { const r = e.getBoundingClientRect(); return { left: r2(r.left), top: r2(r.top), right: r2(r.right), bottom: r2(r.bottom), width: r2(r.width), height: r2(r.height) }; };
  const ink = (prop, expr) => { const p = document.createElement('span'); p.style[prop] = expr; card.appendChild(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const log = document.getElementById('log');
  const bar = document.getElementById('bottom');
  const inFlow = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.position !== 'absolute' && c.position !== 'fixed'; };
  /* The blocks of the bar under the log in its flow; the page at most its body's height when that is more. */
  const under = bar ? [...bar.children].filter(inFlow).reduce((a, e) => a + e.clientHeight, 0) : 0;
  const k = getComputedStyle(card);
  const out = {
    label: text(card.querySelector('.perm-title .perm-label')),
    request: (card.querySelector('button[data-decision="allowOnce"]') || {}).dataset ? card.querySelector('button[data-decision="allowOnce"]').dataset.request : '',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    /* The most a card's view can be: the page less the blocks under the log. */
    limit: Math.max(0, Math.max(innerHeight, document.body.offsetHeight) - under), log: log.clientHeight,
    viewSet: parseFloat(card.style.getPropertyValue('--view')),
    cardMax: parseFloat(k.maxHeight), cardOverflow: k.overflowY, card: rect(card),
    hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-light'),
    inks: { accent: ink('color', 'var(--at-accent)'), edge: ink('color', 'var(--at-box-border)'), contrast: ink('color', 'var(--vscode-contrastBorder)'),
      read: ink('color', 'var(--cc-ink-read)'), quiet: ink('color', 'var(--cc-quiet)'), raised: ink('backgroundColor', 'var(--at-raised)') },
    diff: null, row: null, address: null, active: document.activeElement === card.querySelector(':scope > .perm-diff'),
  };
  const box = card.querySelector(':scope > .perm-diff');
  if (box && !box.hidden && box.getClientRects().length) {
    const s = getComputedStyle(box);
    const b = box.getBoundingClientRect();
    const lines = [...box.querySelectorAll(':scope > .diff-rows > [data-line]')];
    const cut = lines.findIndex((l) => l.getBoundingClientRect().bottom >= b.bottom - box.clientTop + 1);
    const over = lines.filter((l) => l.getBoundingClientRect().top < b.top + box.clientTop - 1).length;
    const top = b.top + box.clientTop;
    out.diff = {
      rect: rect(box), max: parseFloat(s.maxHeight), overflowY: s.overflowY, long: box.hasAttribute('data-long'), full: box.hasAttribute('data-full'),
      tabIndex: box.getAttribute('tabindex'), focusVisible: box.matches(':focus-visible'), lines: lines.length, below: cut < 0 ? 0 : lines.length - cut, above: over,
      lineAtTop: lines.some((l) => near(l.getBoundingClientRect().top + (parseFloat(getComputedStyle(l).paddingTop) || 0), top) || near(l.getBoundingClientRect().top, top)),
      scroll: { top: box.scrollTop, height: box.scrollHeight, client: box.clientHeight },
      border: s.borderLeftColor, outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`, outlineOffset: s.outlineOffset,
      footRadius: [s.borderBottomLeftRadius, s.borderBottomRightRadius].map(parseFloat),
      lineH: lines.length ? lines[0].getBoundingClientRect().height : 0,
    };
    const next = box.nextElementSibling;
    if (next && next.classList.contains('box-row') && !next.hidden && next.getClientRects().length) {
      const rs = getComputedStyle(next);
      const more = next.querySelector('.box-more');
      const ms = getComputedStyle(more);
      const arrow = next.querySelector('.box-more-arrow');
      out.row = {
        rect: rect(next), words: text(next.querySelector('.box-more-words')), label: more.getAttribute('aria-label') || '', arrow: arrow && !arrow.hidden ? arrow.className : '',
        below: next.hasAttribute('data-below'), bg: rs.backgroundColor, side: rs.borderLeftColor, top: rs.borderTopColor, shadow: rs.boxShadow,
        footRadius: [rs.borderBottomLeftRadius, rs.borderBottomRightRadius].map(parseFloat),
        more: { color: ms.color, size: parseFloat(ms.fontSize), weight: ms.fontWeight, decoration: ms.textDecorationLine, rect: rect(more),
          /* Cut where its words reach past its own box (its ::after, a larger target, is not its words). */
          cut: (() => { const rg = document.createRange(); rg.selectNodeContents(more); const w = rg.getBoundingClientRect(), b = more.getBoundingClientRect(); return w.left < b.left - (onePx > 1 ? onePx : 0.5) || w.right > b.right + (onePx > 1 ? onePx : 0.5); })() },
      };
    }
  }
  const words = card.querySelector('.perm-box-text');
  if (words && words.getClientRects().length) {
    const s = getComputedStyle(words);
    out.address = { max: parseFloat(s.maxHeight), overflowY: s.overflowY, height: r2(words.getBoundingClientRect().height), full: words.hasAttribute('data-full'),
      sizing: s.boxSizing, scroll: { height: words.scrollHeight, client: words.clientHeight } };
  }
  return out;
}

/* In the page: the row whose change has a line with `has`, marked `mark` for the test to click in: its box's width, its
   lines and whether they scroll, the buttons under them and the text of the rest; the quiet and the text inks there. */
function readRow({ has, mark }) {
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.textContent.includes(has));
  if (!box) return null;
  box.dataset.testCap = mark;
  const list = box.querySelector(':scope > .diff-rows');
  const ls = list ? getComputedStyle(list) : null;
  const ink = (expr) => { const p = document.createElement('span'); p.style.color = expr; box.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  const rest = box.querySelector(':scope > .diff-rest');
  return {
    width: box.clientWidth,
    rows: list ? list.querySelectorAll(':scope > .diff-row, :scope > .diff-split').length : 0,
    first: list && list.firstElementChild ? list.firstElementChild.textContent : '',
    lines: ls ? { max: ls.maxHeight, overflowY: ls.overflowY, scrolls: list.scrollHeight > list.clientHeight + 1 } : null,
    buttons: [...box.querySelectorAll(':scope > .diff-foot > .diff-fold-more')].map((b) => {
      const s = getComputedStyle(b);
      /* The new look's caret after the words, and which way it points (claude-diff-fold.css). */
      const i = b.querySelector(':scope > svg.diff-fold-caret');
      return { text: b.textContent.trim(), icon: i ? `caret ${getComputedStyle(i).rotate}` : '', color: s.color, size: parseFloat(s.fontSize), padding: s.padding, radius: s.borderTopLeftRadius,
        line: parseFloat(s.lineHeight), bg: s.backgroundColor, decoration: s.textDecorationLine, room: parseFloat(s.paddingLeft) > 0 && parseFloat(s.paddingRight) > 0,
        cut: b.scrollWidth > b.clientWidth + 1 };
    }),
    rest: rest ? { hidden: rest.getAttribute('hidden'), lines: rest.textContent.split('\n').length, shown: rest.getClientRects().length > 0 } : null,
    quiet: ink('var(--cc-quiet)'), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    hc: document.body.classList.contains('vscode-high-contrast'), light: document.body.classList.contains('vscode-light'),
  };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { CAP, DONE } = C.turnOf('claude-diff-cap');
  fs.rmSync(path.join(folder, CAP.list), { force: true });
  fs.mkdirSync(path.dirname(path.join(folder, CAP.plan)), { recursive: true });
  fs.writeFileSync(path.join(folder, CAP.plan), CAP.planBefore);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  await theme(THEMES[0][1]);
  const conv = await C.open(t, { channel: 'Stand-in diff cap' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const CARD = '#log .permission:not(.settled)';
  const cardIn = async (kind, want) => (await until(async () => {
    const v = await f.evaluate(readCard);
    return v && want(v) && v.light === (kind === 'light') && v.hc === (kind === 'hc') ? v : null;
  }, 20000, 300)) || f.evaluate(readCard);
  const rowOf = (has, mark) => f.evaluate(readRow, { has, mark });
  const rowIn = async (has, mark, want) => (await until(async () => { const v = await rowOf(has, mark); return v && want(v) ? v : null; }, 20000, 300)) || rowOf(has, mark);

  /* The change's box of card `v` held to its cap, a row joined under it; `tag` names the card. */
  const judgeBox = (tag, v) => {
    const d = v && v.diff;
    check(!!d && d.long && d.full && d.rect.height <= d.max + tol(0.5) && d.max >= v.chat * 4 && d.max <= v.limit * 0.6 && d.scroll.height > d.scroll.client + 1 && d.overflowY === 'auto',
      `${tag}: the long change's box is held to a few lines at least and well under the page, and scrolls`, d && { max: d.max, height: d.rect.height, long: d.long, full: d.full, scroll: d.scroll, limit: v.limit, chat: v.chat });
    check(!!d && d.tabIndex === '0', `${tag}: the box takes the focus`, d && d.tabIndex);
    const r = v && v.row;
    check(!!r && near(r.rect.top, d.rect.bottom - 1) && near(r.rect.left, d.rect.left) && near(r.rect.width, d.rect.width) && d.footRadius.every((x) => x === 0)
      && r.footRadius[0] > 0 && near(r.footRadius[1], r.footRadius[0]),
      `${tag}: a row right under the box, as wide, their edges meeting`, r && { row: r.rect, box: d.rect, radius: [d.footRadius, r.footRadius] });
    return r;
  };
  /* Its row's inks and words, with `below` the lines under the box. */
  const judgeRow = (tag, v) => {
    const r = v && v.row;
    const d = v && v.diff;
    const want = d ? `${d.below} more ${d.below === 1 ? 'line' : 'lines'}` : '';
    check(!!r && d.below > 0 && r.words === want && r.label === `Show ${want} below` && /\bcc-arrow-down\b/.test(r.arrow) && r.below,
      `${tag}: the row's button says "${want}" with an arrow down, the lines that reach under the box`, r && { words: r.words, label: r.label, arrow: r.arrow, below: d.below });
    check(!!r && r.side === v.inks.edge && r.top === (v.hc ? v.inks.contrast : 'rgba(0, 0, 0, 0)') && r.bg === v.inks.raised,
      `${tag}: the row's edge is the box edge's colour at its sides and foot, ${v && v.hc ? 'the contrast border' : 'clear'} at its top, on the card's ground`, r && { side: r.side, top: r.top, bg: r.bg, inks: v.inks });
    check(!!r && r.more.color === v.inks.read && r.more.size >= v.chat * 0.75 && r.more.size <= v.chat + 0.05 && Number(r.more.weight) >= 400 && Number(r.more.weight) <= 600
      && r.more.decoration === (v.hc ? 'underline' : 'none'),
      `${tag}: the button in the read ink, no larger than the chat's words and not bold${v && v.hc ? ', underlined' : ''}`, r && { more: r.more, inks: v.inks });
    /* One line: the button whole inside the row, the row no taller than a few of the chat's lines. */
    const m = r && r.more.rect;
    check(!!r && !r.more.cut && m.left >= r.rect.left - tol(0.5) && m.right <= r.rect.right + tol(0.5) && m.top >= r.rect.top - tol(0.5) && m.bottom <= r.rect.bottom + tol(0.5) && r.rect.height <= 3 * v.chat,
      `${tag}: the row one line high, the button whole inside it`, r && { row: r.rect, more: r.more.rect, chat: v.chat });
  };

  try {
    await C.send(f, MESSAGE);
    // DC1. The Write's card: the box held, its row, its focus, its button; dark, light, high contrast.
    const isList = (v) => v.label === 'Allow write to' && !!v.diff && !!v.row;
    let v = await cardIn('dark', isList);
    if (!check(!!v && isList(v), 'the Write of list.txt asks with its card, its change held in its box with a row under it', v)) return;
    const listReq = v.request;
    judgeBox('the Write, dark', v);
    judgeRow('the Write, dark', v);
    await pointerAway(page, f, until);
    await shot('claude-diff-cap-01-card-dark', { features: ['claude-diff-cap'], part: C.EDITOR,
      expect: 'The card "Allow write to list.txt?" with "Creates the file." under it, then a box of the new file\'s lines, "item 1" to about "item 8" with their numbers, darker than the card and no taller than about 11 lines, cut at its foot; right under it, joined to it, a row of the same dark well with a light grey edge at its sides and its rounded foot: "16 more lines" (or about that many) in a medium weight with a small arrow down at its left. Then the answers. Not: the box showing all 24 lines, a box scrolled inside the box with no row, or a gap between the box and the row.' });
    /* The focus from the keyboard: Shift+Tab from the row's button. */
    const focused = await C.key(f, `${CARD} .box-more`, 'Shift+Tab');
    v = await cardIn('dark', (x) => isList(x) && x.active && x.diff.focusVisible);
    const d0 = v && v.diff;
    check(focused && !!d0 && d0.focusVisible && d0.border === v.inks.accent && outlineIs(d0.outline, v.inks.accent) && parseFloat(d0.outlineOffset) < 0,
      'the box, focused from the keyboard, has the focus ring for its edge and an outline of it inside', d0 && { border: d0.border, outline: d0.outline, offset: d0.outlineOffset, accent: v.inks.accent });
    check(!!v && !!v.row && v.row.shadow.includes(v.inks.accent) && v.row.top === 'rgba(0, 0, 0, 0)', 'the ring goes on down the row\'s sides and foot, its top edge clear', v && v.row && { shadow: v.row.shadow, top: v.row.top });
    const was = d0 ? d0.scroll.top : 0;
    await C.key(f, `${CARD} > .perm-diff`, 'ArrowDown');
    const down = await until(async () => { const x = await f.evaluate(readCard); return x && x.diff && x.diff.scroll.top > was ? x : null; }, 5000, 100);
    check(!!down && down.diff.lineH > 0 && down.diff.scroll.top - was <= down.diff.lineH + tol(0.5), 'Down on the box scrolls it by a line at most', down && { from: was, to: down.diff.scroll.top, line: down.diff.lineH });
    await f.evaluate(() => { const b = document.querySelector('#log .permission:not(.settled) > .perm-diff'); if (b) b.scrollTop = 0; });
    /* The button: down a page at a time to the end, then back to the top. */
    let at = await cardIn('dark', (x) => isList(x) && x.diff.scroll.top === 0 && x.row.below);
    const presses = [];
    for (let i = 0; i < 12 && at && at.row && at.row.below; i++) {
      const before = at.diff.scroll.top;
      const shown = at.row.rect.top - Math.max(at.diff.rect.top, at.card.top);
      await C.tap(f, `${CARD} .box-more`);
      const next = await until(async () => { const x = await f.evaluate(readCard); return x && x.diff && x.diff.scroll.top !== before ? x : null; }, 5000, 100);
      if (!next) break;
      presses.push({ by: next.diff.scroll.top - before, shown, lineAtTop: next.diff.lineAtTop, end: next.diff.scroll.top + next.diff.scroll.client >= next.diff.scroll.height - 1 });
      at = next;
    }
    check(presses.length > 0 && presses.every((p) => p.by > 0 && p.by <= p.shown + Math.max(0.5, PX > 1 ? PX : 0) && (p.end || p.lineAtTop)),
      'the row\'s button pages the box down by what shows over the row at most, stopping at the start of a line, to its end', presses);
    const up = at && at.row;
    check(!!up && !up.below && /\bcc-arrow-up\b/.test(up.arrow) && up.words === `${at.diff.above} more ${at.diff.above === 1 ? 'line' : 'lines'}` && up.label.endsWith(' above'),
      'at the box\'s end the button counts the lines over it, with an arrow up', up && { words: up.words, label: up.label, arrow: up.arrow, above: at.diff.above });
    await C.tap(f, `${CARD} .box-more`);
    const back = await until(async () => { const x = await f.evaluate(readCard); return x && x.diff && x.diff.scroll.top === 0 && x.row && x.row.below ? x : null; }, 5000, 100);
    check(!!back, 'and pressed there it goes back to the top', back && back.diff.scroll);
    for (const [kind, name] of THEMES.slice(1)) {
      await theme(name);
      const x = await cardIn(kind, isList);
      judgeRow(`the Write, ${kind}`, x);
      if (kind === 'hc') {
        await C.key(f, `${CARD} .box-more`, 'Shift+Tab');
        const h = await cardIn('hc', (y) => isList(y) && y.active && y.diff.focusVisible);
        check(!!h && h.diff.border === h.inks.contrast && outlineIs(h.diff.outline, h.inks.accent), 'in high contrast the focused box keeps the contrast border, the outline of the ring inside it',
          h && { border: h.diff.border, outline: h.diff.outline, inks: h.inks });
        await pointerAway(page, f, until);
        await shot('claude-diff-cap-02-card-focus-hc', { features: ['claude-diff-cap'], part: C.EDITOR,
          expect: 'The window in the high contrast theme, black with white edges. The card "Allow write to list.txt?", its box of the file\'s lines with a focus ring of the theme\'s focus colour drawn inside its white edge, and the row under it, its sides and foot in the focus colour, "N more lines" underlined with a small arrow down. Not: the box with no ring, or a coloured fill behind the lines.' });
      }
    }
    await theme(THEMES[0][1]);
    await C.tap(f, `${CARD} button[data-decision="allowOnce"][data-request="${listReq}"]`);

    // DC2. The Write's row: its first 6 lines, the button for the rest, Show less.
    const isGrow = (x) => x.label === 'Make this edit to' && !!x.diff;
    const grow = await cardIn('dark', isGrow);
    check(!!grow, 'the Edit of plan.txt asks with its card', grow || await f.evaluate(readCard));
    if (grow) judgeBox('the Edit', grow);
    await f.evaluate(bringIn, 'item 1');
    let r = await rowIn('item 1', 'list', (x) => x.buttons.length === 1);
    check(!!r && r.rows === 6 && r.buttons.length === 1 && r.buttons[0].text === '18 more lines' && r.buttons[0].icon === 'caret 90deg',
      'the Write\'s row shows the first 6 of the file\'s 24 lines, "18 more lines" with the new look\'s caret turned down under them', r && { rows: r.rows, buttons: r.buttons });
    check(!!r && !!r.lines && r.lines.max === 'none' && r.lines.overflowY === 'visible' && !r.lines.scrolls, 'its lines do not scroll', r && r.lines);
    const b = r && r.buttons[0];
    check(!!b && b.color === r.quiet && b.size >= r.chat * 0.75 && b.size <= r.chat + 0.05 && b.room && !b.cut && b.line >= b.size * 1.15 && b.line <= b.size * 2 && b.bg === 'rgba(0, 0, 0, 0)',
      'the button in the quiet ink, no larger than the chat\'s words, its words whole with room at both sides on an even line, on no fill', b && { button: b, quiet: r.quiet, chat: r.chat });
    check(!!r && !!r.rest && r.rest.hidden === 'until-found' && r.rest.lines === 18 && !r.rest.shown, 'the 18 lines left out are in the row, hidden until the page\'s find reveals them', r && r.rest);
    await C.tap(f, '[data-test-cap="list"] > .diff-foot > .diff-fold-more');
    r = await rowIn('item 1', 'list', (x) => x.rows === 24);
    check(!!r && r.rows === 24 && r.buttons.map((x) => x.text).join() === 'Show less' && r.buttons[0].icon === 'caret -90deg' && !r.rest,
      'pressed, it shows all 24 lines and says Show less with a chevron up', r && { rows: r.rows, buttons: r.buttons, rest: r.rest });
    await C.tap(f, '[data-test-cap="list"] > .diff-foot > .diff-fold-more');
    r = await rowIn('item 1', 'list', (x) => x.rows === 6);
    check(!!r && r.rows === 6 && r.buttons[0].text === '18 more lines', 'Show less shows the first 6 again', r && { rows: r.rows, buttons: r.buttons });
    if (grow) await C.tap(f, `${CARD} button[data-decision="allowOnce"][data-request="${grow.request}"]`);

    // DC3. The address's card: the card's room and view, the box held to 40% of the view.
    /* Read once the page has given the card its view: the address shows before the view is worked out, on a frame after. */
    const isFetch = (x) => !!x.address && Number.isFinite(x.viewSet) && x.viewSet > 0;
    const fetch = await cardIn('dark', isFetch);
    if (check(!!fetch, 'the WebFetch asks with its card, the address in a box', fetch || await f.evaluate(readCard))) {
      check(fetch.viewSet <= fetch.limit + tol(0.5), `the card, with no command, has a view no taller than the page less the blocks under the log (${fetch.viewSet}px)`, { set: fetch.viewSet, limit: fetch.limit });
      check(fetch.cardMax <= fetch.viewSet + tol(0.5) && fetch.cardMax >= fetch.viewSet * 0.5 && fetch.cardOverflow === 'auto' && fetch.card.height <= fetch.cardMax + tol(0.5),
        'the card is at most its room, which is no taller than its view and a fair part of it', { max: fetch.cardMax, view: fetch.viewSet, overflow: fetch.cardOverflow, height: fetch.card.height });
      const fits = fetch.address;
      check(fits.max > 0 && fits.max < fetch.cardMax && fits.height <= fits.max + tol(0.5),
        'the address\'s box is held under the card\'s room', { address: fits, card: fetch.cardMax });
      const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, C.EDITOR);
      await layout(area > 0 ? Math.min(0.8, Math.max(0.15, NARROW / area)) : 0.3);
      /* Read once the card has the narrow page's view too, which it is given after its width. */
      const held = await cardIn('dark', (x) => !!x.address && x.address.full && x.card.width < 450 && Number.isFinite(x.viewSet) && x.viewSet > 0);
      const a = held && held.address;
      check(!!a && a.full && a.max <= held.viewSet * 0.6 && a.max >= held.chat * 3 && a.height <= a.max + tol(0.5) && a.sizing === 'border-box' && a.overflowY === 'auto' && a.scroll.height > a.scroll.client + 1,
        'on a narrow page the address is held to a part of the view, with its padding, and scrolls', held ? { address: a, view: held.viewSet } : await f.evaluate(readCard));
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      await C.tap(f, `${CARD} button[data-decision="deny"][data-request="${fetch.request}"]`);
    }
    const ended = await until(async () => { const x = await f.evaluate(C.readCards); return x.status === 'idle' && x.log.includes(DONE) ? x : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    await f.evaluate(bringIn, 'item 1');
    await rowIn('item 1', 'list', (x) => x.rows === 6);
    await pointerAway(page, f, until);
    await shot('claude-diff-cap-03-row-dark', { features: ['claude-diff-cap'], part: C.EDITOR,
      expect: 'In the conversation the row "Write list.txt" with "+24" at its right, open: six lines "item 1" to "item 6" with their numbers 1 to 6 at the left, and under them, small and grey, "18 more lines" with a chevron pointing down and "Open diff" underlined at the far right; under it the row "Edit plan.txt" open to its first lines ("step two", the removed "step three", then "part 1" onward) and "N more lines" under them. Not: all 24 lines of the list, a scroll bar beside the lines, or the other lines\' text showing.' });

    // DC4. The Edit's row: 10 lines in a wide box, all of them on the button, 6 once the page narrows.
    await f.evaluate(bringIn, 'part 1');
    let g = await rowIn('part 1', 'plan', (x) => x.buttons.length > 0);
    const wide = !!g && g.width >= 448;
    const firstCut = wide ? 10 : 6;
    await C.tap(f, '[data-test-cap="plan"] > .diff-foot > .diff-fold-more');
    const all = await rowIn('part 1', 'plan', (x) => x.buttons.length === 1 && x.buttons[0].text === 'Show less');
    const total = all ? all.rows : 0;
    check(!!g && g.rows === firstCut && g.buttons[0].text === `${total - firstCut} more lines` && total > 13,
      `the Edit's row in a box ${g ? g.width : '?'}px wide shows its first ${firstCut} lines and "N more lines" for the other ${total - firstCut}`, g && { width: g.width, rows: g.rows, buttons: g.buttons, total });
    await C.tap(f, '[data-test-cap="plan"] > .diff-foot > .diff-fold-more');
    g = await rowIn('part 1', 'plan', (x) => x.rows === firstCut);
    if (wide) {
      const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, C.EDITOR);
      await layout(area > 0 ? Math.min(0.8, Math.max(0.15, NARROW / area)) : 0.3);
      await f.evaluate(bringIn, 'part 1');
      const n = await rowIn('part 1', 'plan', (x) => x.width < 448 && x.rows === 6);
      check(!!n && n.rows === 6 && n.buttons[0].text === `${total - 6} more lines`, 'once the page narrows the box under 448px, the row shows its first 6 lines', n && { width: n.width, rows: n.rows, buttons: n.buttons });
      await pointerAway(page, f, until);
      await shot('claude-diff-cap-04-row-narrow', { features: ['claude-diff-cap'], part: C.EDITOR,
        expect: `The chat narrowed beside an empty editor group. The row "Edit plan.txt", open: six lines, the removed "step three" and "part 1" to "part 5" added, and under them, small and grey, "${total - 6} more lines" with a chevron down and "Open diff" underlined at the right. Not: more than six lines, or a scroll bar beside them.` });
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readCard, readRow };
