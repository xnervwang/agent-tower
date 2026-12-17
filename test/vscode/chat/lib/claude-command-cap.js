// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long command held in its box on Claude Code's command card, as the Claude Code panel's new look holds one, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-cap.js), its page about 393
 * pixels wide. The card's view is worked out here from the page: the log's height and the 35px over it, at most the
 * page's, less the blocks the bar under the log shows (not the bar's fade over the log or the space under its box) and
 * the panel's 26px for its button to the latest message (lib/claude-command-view.js).
 *   a long run of letters  the card at most its room (the larger of 70% of the view and 36 lines, those at most the view
 *       less 118px, inside its 10px padding and 1px edge); the box held to 40% of the view (data-full), scrolling with
 *       an 8px gutter and no padding at its right; the row right under it with its edge and well: "More" with a ↳ and an
 *       arrow down, "End of command" at its right, the command's end under them; in Dark Modern, Light Modern and
 *       Default High Contrast, the inks those the theme's tokens give, a high contrast theme drawing the row's top edge
 *       and underlining the button. The button scrolls the box by what shows over the row less a line, to the start of a
 *       line; at the box's end it says "Show more above" with an arrow up and goes back to the top; Down on it scrolls by
 *       a line at most.
 *   42 lines of one row    "N more lines", N the lines that reach under the box, worked out from its line height.
 *   a run of letters between 40% of the view and 1.85 lines more and half the view and 39px, made to fit that band
 *       from the first card's measures   shown whole once the card gives it room (data-command-takes "room"): the box at
 *       most half the view and 1.85 lines, no row.
 * Every length within half a pixel. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { CAP } = require('../helper/stand-in-turns/claude-command-cap');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-cap]';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
/* A run of letters this long is taller than half of any view here. */
const TALL = 3000;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open command card, its view as the page gives it, its box and the row under it, and the inks the
   theme's tokens give on the card. */
function readCap() {
  const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!box || !box.getClientRects().length) return null;
  const card = box.closest('.permission');
  const next = box.nextElementSibling;
  const row = next && next.classList.contains('cmd-row') && next.getClientRects().length ? next : null;
  const log = document.getElementById('log');
  const bar = document.getElementById('bottom');
  const c = getComputedStyle(box);
  const k = getComputedStyle(card);
  const rect = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const ink = (expr) => { const p = document.createElement('span'); p.style.color = expr; card.appendChild(p); const v = getComputedStyle(p).color; p.remove(); return v; };
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  box.appendChild(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const pad = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat);
  /* The page at most its body's height when that is more, as the panel takes its root's; the panel's button to the
     latest message 28px high inside a 1px edge, which a zoomed-out window draws on one screen pixel (screen-px.js). */
  const onePx = 1 / window.devicePixelRatio;
  const edge = onePx > 1 ? onePx : 1;
  const out = {
    innerHeight, chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    view: Math.max(0, Math.min(log.clientHeight + 35, Math.max(innerHeight, document.body.offsetHeight)) - [...bar.children].filter((e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed'; })
      .reduce((n, e) => n + e.clientHeight, 0) - (28 - 2 * edge)), viewSet: parseFloat(card.style.getPropertyValue('--view')),
    bar: { offset: bar.offsetHeight, pad: [parseFloat(getComputedStyle(bar).paddingTop), parseFloat(getComputedStyle(bar).paddingBottom)] },
    takes: card.dataset.commandTakes || '', cardMax: parseFloat(k.maxHeight), card: rect(card),
    text: box.textContent, box: rect(box), full: box.hasAttribute('data-full'), max: parseFloat(c.maxHeight),
    scroll: { top: box.scrollTop, height: box.scrollHeight, client: box.clientHeight }, pad, clientTop: box.clientTop,
    gutter: box.offsetWidth - box.clientWidth - parseFloat(c.borderLeftWidth) - parseFloat(c.borderRightWidth),
    overflow: c.overflowY, scrollbarGutter: c.scrollbarGutter, line: parseFloat(c.lineHeight), font: parseFloat(c.fontSize),
    footRadius: [c.borderBottomLeftRadius, c.borderBottomRightRadius].map(parseFloat), ch, perRow: Math.floor((box.clientWidth - pad[1] - pad[3]) / ch),
    row: null,
  };
  if (row) {
    const r = getComputedStyle(row);
    const more = row.querySelector('.cmd-more');
    const m = getComputedStyle(more);
    const label = row.querySelector('.cmd-end-label');
    const arrow = more.querySelector('.cmd-more-arrow');
    out.row = { rect: rect(row), below: row.hasAttribute('data-below'), goesOn: row.hasAttribute('data-goes-on'), right: row.getBoundingClientRect().right - parseFloat(r.borderRightWidth),
      top: r.borderTopColor, side: r.borderLeftColor, foot: r.borderBottomColor, footRadius: [r.borderBottomLeftRadius, r.borderBottomRightRadius].map(parseFloat),
      fadeBelow: getComputedStyle(row, '::before').display, words: more.innerText.trim(), label: more.getAttribute('aria-label'), disabled: more.getAttribute('aria-disabled'),
      arrow: arrow && !arrow.hidden ? arrow.className : '', more: { rect: rect(more), size: parseFloat(m.fontSize), weight: m.fontWeight, color: m.color, decoration: m.textDecorationLine },
      endLabel: { text: label.textContent, rect: rect(label), color: getComputedStyle(label).color },
      ends: [...row.querySelectorAll('.cmd-end')].map((e) => ({ text: e.textContent, color: getComputedStyle(e).color, size: parseFloat(getComputedStyle(e).fontSize) })),
      inks: { read: ink('var(--cc-ink-read)'), quiet: ink('var(--cc-quiet)'), strong: ink('var(--at-ink-strong)'), edge: ink('var(--at-box-border)'), contrast: ink('var(--vscode-contrastBorder, transparent)') } };
  }
  return out;
}
/* In the page: presses the open card's row button, or with `key` presses that key with the focus on it. */
function press(key) {
  const b = document.querySelector('.permission:not(.settled) .cmd-row .cmd-more');
  if (!b) return false;
  if (!key) { b.click(); return true; }
  b.focus();
  b.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  return true;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A slack of `d` pixels, or one screen pixel where that is more, as the box scrolls by whole screen pixels in a window
   that is zoomed out. */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
/* How near its scroll height less its height the box's end is: a pixel, and a screen pixel more where the window is
   zoomed out. */
const atEnd = (x) => x.scroll.top + x.scroll.client >= x.scroll.height - (PX > 1 ? 1 + PX : 1);
/* How far into its line box `x`'s top is: a line box of the box's text starts at the top of its padding. */
const intoLine = (x) => { const v = (x.scroll.top - x.pad[0]) % x.line; return Math.min(Math.abs(v), Math.abs(x.line - Math.abs(v))); };

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-cap.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command cap', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    const went = await k.send(f, log, `${TURN} tall=${TALL} many`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    const capped = (x) => x && x.row && x.full && x.text.includes(CAP.tallFile) ? x : null;
    const first = await until(async () => capped(await f.evaluate(readCap)), 30000, 300);
    if (!check(!!first, 'the turn asks to run a long run of letters, and the card holds it in its box with a row under it', first || await f.evaluate(readCap))) return;
    const x = first;
    const room = Math.max(x.view * 0.7, Math.min(36 * x.chat, x.view - 118));
    check(near(x.viewSet, x.view), `the card's view is the log's height and 35px, at most the page's, less the blocks of the bar under the log and not the bar's own room, and 26px for the button to the latest message (${x.view}px)`, { set: x.viewSet, view: x.view, innerHeight: x.innerHeight, bar: x.bar });
    check(near(x.cardMax, room + 22) && x.card.height <= x.cardMax + 0.5, `the card is at most its room, ${Math.round(room * 100) / 100}px inside its 10px padding and 1px edge`, { max: x.cardMax, height: x.card.height });
    check(near(x.max, x.view * 0.4) && x.box.height <= x.max + 0.5 && x.scroll.height > x.scroll.client + 1, `the box is held to 40% of the view (${Math.round(x.view * 40) / 100}px) and scrolls`, { max: x.max, box: x.box, scroll: x.scroll });
    check(x.overflow === 'auto' && x.scrollbarGutter === 'stable' && near(x.gutter, 8) && near(x.pad[1], 0) && near(x.pad[3], 8),
      'the box keeps an 8px gutter at its right for its scrollbar and no padding there, 8px of padding at its left', { overflow: x.overflow, gutter: x.gutter, pad: x.pad, scrollbarGutter: x.scrollbarGutter });
    const r = x.row;
    check(near(r.rect.top, x.box.bottom - 1) && near(r.rect.left, x.box.left) && near(r.rect.width, x.box.width) && x.footRadius.every((v) => v === 0) && r.footRadius.every((v) => near(v, 8)),
      'the row is right under the box, as wide, their edges meeting: the box has no corners at its foot, the row corners of 8px', { row: r.rect, box: x.box, footRadius: [x.footRadius, r.footRadius] });
    check(r.words === 'More' && r.label === 'Show more below' && /codicon-arrow-down/.test(r.arrow) && r.below && r.goesOn,
      'the row\'s button says "More" with an arrow down, as the one line under the box is taller than two rows, and a ↳ before it as that line goes on', { words: r.words, label: r.label, arrow: r.arrow, below: r.below, goesOn: r.goesOn });
    const metaSize = x.chat * 0.85;
    check(near(r.more.size, metaSize) && r.more.weight === '500' && near(r.more.rect.left - r.rect.left, 1 + 2 + 1.4 * metaSize),
      'the button is in the meta size in a medium weight, its words lined up with the command\'s after "$ "', { more: r.more, left: r.more.rect.left - r.rect.left });
    check(r.endLabel.text === 'End of command' && near(r.endLabel.rect.right, r.right - 10), '"End of command" is at the row\'s right, 10px in', { label: r.endLabel, right: r.right });
    check(r.ends.length === 1 && r.ends[0].text.startsWith('\u2026\u2060') && r.ends[0].text.endsWith(` > ${CAP.tallFile}`) && near(r.ends[0].size, x.font),
      'under them the end of the command\'s line, cut at its start after "…", in the box\'s size', r.ends);

    /* The button: by what shows over the row less a line, to the start of a line, at each press, until the box's end. */
    let at = x;
    let steps = 0;
    const presses = [];
    while (at.row && at.row.below && steps < 40) {
      const over = at.row.rect.top - at.box.top;
      const before = at.scroll.top;
      await f.evaluate(press);
      steps++;
      const after = await until(async () => { const y = await f.evaluate(readCap); return y && y.row && y.scroll.top !== before ? y : null; }, 5000, 100);
      if (!after) break;
      const by = after.scroll.top - before;
      presses.push({ by, over, into: intoLine(after) });
      at = after;
      if (!atEnd(at)) {
        if (!check(by <= over - at.line + tol(0.5) && by > over - 2 * at.line - tol(0.5) && intoLine(at) <= tol(0.5),
          `the button scrolls by what shows over the row less a line, to the start of a line (press ${steps})`, { by, over, line: at.line, into: intoLine(at) })) break;
      }
    }
    const end = at;
    check(!!end.row && !end.row.below && atEnd(end), `the box reaches its end in ${steps} presses`, { scroll: end.scroll, presses });
    check(end.row.words === 'More' && end.row.label === 'Show more above' && /codicon-arrow-up/.test(end.row.arrow),
      'at its end the button says "More" with an arrow up, for the lines above', { words: end.row.words, label: end.row.label, arrow: end.row.arrow });
    await shot('claude-command-cap-02-end', { features: ['claude-command-cap'], part: EDITOR,
      expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Dark Modern with the card "Allow this bash command?" over the message box. Its command box shows the end of a long run of the letters abcdefghij, its last line "... > ${CAP.tallFile}", with a thin scrollbar at its far right near the bottom of its track. Under the box, joined to it, a row in the same dark well: at its left "More" with a small arrow pointing up, at its right "End of command" in grey, and under both the end of the command after "…". The row's edge is faint at its sides and foot, with rounded corners at the foot only.` });
    await f.evaluate(press);
    const top = await until(async () => { const y = await f.evaluate(readCap); return y && y.scroll.top === 0 ? y : null; }, 5000, 100);
    check(!!top && top.row.label === 'Show more below', 'from the end the button goes back to the top of the box', top && { scroll: top.scroll, label: top.row.label });
    await f.evaluate(press, 'ArrowDown');
    const down = await until(async () => { const y = await f.evaluate(readCap); return y && y.scroll.top > 0 ? y : null; }, 5000, 100);
    check(!!down && down.scroll.top <= down.line + tol(0.5), 'Down on the button scrolls the box by a line at most', down && { top: down.scroll.top, line: down.line });
    /* Back at the top with the focus off the button, as a card first shows. */
    await f.evaluate(() => { const b = document.querySelector('.permission:not(.settled) .perm-what.mono'); b.scrollTop = 0; if (document.activeElement) document.activeElement.blur(); });
    await until(async () => { const y = await f.evaluate(readCap); return y && y.scroll.top === 0 && y.row.label === 'Show more below' ? y : null; }, 5000, 100);

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((cls) => document.body.classList.contains(cls), kind)) || null, 15000, 200);
      await sleep(400);
      const y = await f.evaluate(readCap);
      const w = y && y.row;
      if (!check(!!w, `the row is under the box (${name})`, y)) continue;
      const hc = kind === 'vscode-high-contrast';
      check(w.more.color === w.inks.read && w.endLabel.color === w.inks.quiet && w.ends.every((e) => e.color === w.inks.strong),
        `the row's inks (${name}): the button the read ink, "End of command" the quiet ink, the command's end the strong ink`, { more: w.more.color, label: w.endLabel.color, ends: w.ends.map((e) => e.color), inks: w.inks });
      check(w.side === w.inks.edge && w.foot === w.inks.edge && (hc ? w.top === w.inks.contrast : w.top === 'rgba(0, 0, 0, 0)'),
        `the row's edge (${name}): the box edge's colour at its sides and foot, ${hc ? 'the contrast border at its top' : 'none at its top'}`, { top: w.top, side: w.side, foot: w.foot, inks: w.inks });
      check(hc ? (w.more.decoration === 'underline' && w.fadeBelow === 'none') : (w.more.decoration === 'none' && w.fadeBelow === 'block'),
        `the button (${name}): ${hc ? 'underlined, and no fade over the row' : 'not underlined, the line over the row fading into it'}`, { decoration: w.more.decoration, fadeBelow: w.fadeBelow });
      const look = { features: ['claude-command-cap'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'} with the card "Allow this bash command?" over the message box. Its command box starts with a grey "$", "echo" and then a long run of the letters abcdefghij over many lines, cut off at the box's foot, ${name === 'dark' ? 'the last line shown fading into the row under it, ' : ''}with a thin scrollbar at the box's far right near the top of its track. Under the box, joined to it, a row: at its left a small ↳, "More" ${name === 'dark' ? '' : 'underlined '}and a small arrow pointing down, at its right "End of command" in a quieter ink, and under both the end of the command after "…", ending "> ${CAP.tallFile}". ${name === 'dark' ? 'The row is the same dark well as the box, its edge faint at its sides and foot with rounded corners at the foot.' : 'The row and the box are drawn with a thin bright edge, a line of it between them.'} The card is not taller than about two thirds of the tab, its answers 1 to 4 in view under the row.` };
      if (name === 'dark') await shot('claude-command-cap-01-dark', look);
      else if (hc) await shot('claude-command-cap-03-high-contrast', look);
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    /* The heredoc: the lines that reach under the box, from its line height. */
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const many = await until(async () => { const y = await f.evaluate(readCap); return y && y.row && y.text.includes(CAP.manyFile) ? y : null; }, 30000, 300);
    if (!check(!!many, 'the next request is the heredoc of 42 lines, held with a row under it', await f.evaluate(readCap))) return;
    const textTop = many.box.top + many.clientTop + many.pad[0];
    const firstUnder = Math.ceil((many.box.bottom + 1 - textTop) / many.line - 1 - 1e-6);
    const under = CAP.lines - firstUnder;
    check(many.row.words === `${under} more lines` && many.row.label === `Show ${under} more lines below` && !many.row.goesOn,
      `the row counts the ${under} lines that reach under the box, and no ↳ as the line it cuts is one row`, { words: many.row.words, label: many.row.label, box: many.box, line: many.line });
    check(many.row.ends.length === 1 && many.row.ends[0].text === 'END', 'the end shown is the heredoc\'s last line, END', many.row.ends);

    /* Between 40% and its spare and half the view and 39px: shown whole once the card gives it room. */
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!idle, 'the turn ends once both are denied', await f.evaluate(() => document.body.innerText.slice(-300)));
    const low = x.view * 0.4 + 1.85 * x.chat;
    const high = x.view / 2 + 39;
    const rows = Math.round((low + 0.35 * (high - low) - x.pad[0] - x.pad[2] - 2) / x.line);
    const mid = Math.max(10, (rows - 1) * x.perRow - Math.ceil(x.perRow / 2) - ` > ${CAP.midFile}`.length);
    const went2 = await k.send(f, log, `${TURN} mid=${mid}`);
    check(went2, 'the second message goes to the stand-in program', sentIn(log));
    const whole = await until(async () => { const y = await f.evaluate(readCap); return y && y.text.includes(CAP.midFile) && y.takes ? y : null; }, 30000, 300);
    if (!check(!!whole, `a run of ${mid} letters, ${rows} lines, is given more room by its card`, await f.evaluate(readCap))) return;
    check(/\broom\b/.test(whole.takes) && !whole.full && !whole.row && whole.scroll.height <= whole.scroll.client + 1 && whole.scroll.height > low && whole.scroll.height <= high,
      `the command ${Math.round(whole.scroll.height)}px high, over the 40% and its spare (${Math.round(low)}px) and under half the view and 39px (${Math.round(high)}px), shows whole with no row`,
      { takes: whole.takes, full: whole.full, row: !!whole.row, scroll: whole.scroll });
    check(whole.takes.includes('whole') || near(whole.max, whole.view * 0.5 + 1.85 * whole.chat), 'given room, the box is at most half the view and 1.85 lines', { max: whole.max, view: whole.view, takes: whole.takes });
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the second turn ends once its command is denied', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readCap };
