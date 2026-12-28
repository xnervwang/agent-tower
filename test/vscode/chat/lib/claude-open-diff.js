// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on a Claude Code page's Edit rows about 346 pixels wide, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js, helper/stand-in-turns/claude-open-diff.js), as the Claude Code panel's new look
 * draws it (chat/media/claude-open-diff.css, chat.js P.opensDiff), in a dark, a light and a high contrast theme:
 *   an Edit that waits   pointed at, no Open diff and no arrow: nothing at the row's end
 *   an Edit done         pointed at, a square button a little bigger than the icon, ending a short gap before the
 *                        counts, on the counts' middle, and in it the mark (a rounded square with a plus over a minus)
 *                        the icon size (--cc-icon), in
 *                        the middle of the button, in the quiet ink (--cc-quiet), the text's colour (--cc-primary)
 *                        under the pointer; no icon font glyph
 *   folded               the done Edit's change folded away: pointed at, no Open diff
 *   an Edit that failed  pointed at, Open diff, as the panel's row of it has; it opens what the edit asked to change,
 *                        its old text against its new, in a diff named "<file> (Claude’s edit, changed parts)", the
 *                        file left as it was
 * and once the waiting Edit is allowed, its row has Open diff the same way.
 * and once the waiting Edit is allowed, its row has Open diff the same way: when its request's diff beside the page has
 * closed with its group and left the page wider than 700px, drawn where it has room before the counts (drawsAt).
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { DONE, FAILED, WAIT, END } = require('../helper/stand-in-turns/claude-open-diff');
const { widthTo } = require('./editor-room');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const WIDTH = 346;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';

/* The Edit row of file name `name` (the last such row): whether it is open, waiting and pointed at; its counts, its
   Open diff with its mark, and its arrows; and the colours the page's quiet ink and text colour resolve to. */
function readRow(name) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), width: r2(b.width), height: r2(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const size = (value) => { const p = document.createElement('span'); p.style.width = value; p.style.display = 'block'; document.body.append(p); const w = p.getBoundingClientRect().width; p.remove(); return w; };
  const heads = [...document.querySelectorAll('#log .tool.tl > .tool-head')].filter((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  const head = heads[heads.length - 1];
  if (!head) return null;
  const row = head.parentElement;
  const state = head.querySelector(':scope > .tool-state');
  const counts = state && state.querySelector(':scope > .n-add');
  const button = head.querySelector(':scope > .tool-open-diff');
  const mark = button && button.querySelector('.codicon');
  const bs = button && getComputedStyle(button);
  const ms = mark && getComputedStyle(mark);
  /* Whether what the pointer finds at the middle of `e` is `e` itself or within it. */
  const onTop = (e) => { const r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!at && e.contains(at); };
  const lead = head.querySelector(':scope > .tool-lead');
  const dir = head.querySelector(':scope > .tool-dir');
  const words = dir && !dir.hidden ? dir.querySelector('bdi') : null;
  /* What the pointer finds at the middle of the button: which part of the row it is in. */
  const found = (e) => {
    const r = e.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!at) return null;
    const part = e.contains(at) ? 'button' : dir && dir.contains(at) ? 'folder' : lead && lead.contains(at) ? 'name' : state && state.contains(at) ? 'state' : at === head ? 'row' : 'other';
    return { part, tag: at.tagName, cls: String(at.className && at.className.baseVal !== undefined ? at.className.baseVal : at.className).slice(0, 60) };
  };
  /* The room the button has on a log 700px wide or wider (claude-row-look.css): from the right of the file's name or its
     folder's words to the state's left, less the button's 2px margin; and whether the log is that wide, its content box
     being the container the rule asks of. */
  const logEl = document.getElementById('log');
  const ls = getComputedStyle(logEl);
  const wide = logEl.clientWidth - parseFloat(ls.paddingLeft) - parseFloat(ls.paddingRight) >= 700;
  const from = Math.max(lead ? lead.getBoundingClientRect().right : 0, words ? words.getBoundingClientRect().right : 0);
  const room = state ? r2(state.getBoundingClientRect().left - 2 - from) : null;
  const arrow = (e) => { if (!e) return null; const c = getComputedStyle(e, '::before'); return c.display === 'none' || c.content === 'none' || c.content === 'normal' ? null : { content: c.content, opacity: c.opacity }; };
  return { width: innerWidth, theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark',
    open: row.classList.contains('open'), waiting: row.classList.contains('waiting'), over: head.matches(':hover'),
    state: state ? { text: state.textContent, box: box(state) } : null, counts: box(counts), wide, room,
    button: button ? { hidden: button.hidden, display: bs.display, opacity: bs.opacity, box: box(button), title: button.title, onTop: onTop(button), found: found(button) } : null,
    mark: mark ? { box: box(mark), fill: ms.backgroundColor, mask: ms.maskImage, glyph: getComputedStyle(mark, '::before').content } : null,
    arrows: { chev: arrow(head.querySelector(':scope > .chev')), state: arrow(state) },
    quiet: colour('var(--cc-quiet)'), primary: colour('var(--cc-primary)'), icon: size('var(--cc-icon)') };
}

/* Whether the panel draws Open diff on row `r` (readRow): always on a log under 700px wide, over the row's words; on a
   wider one only where the button has its 24px between the file's name or its folder's words and the state. */
function drawsAt(r) {
  return !!r && (!r.wide || (typeof r.room === 'number' && r.room >= 24 - NEAR));
}

/* The tip the page draws for the Open diff button of the Edit row for file `name` (chat/media/claude-page-tip.js):
   whether it shows; its words; its box and the button's box; the button's title and data-tip; and its colours with the
   ones the panel's variables resolve to. */
function readTip(name) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width) }; };
  const resolve = (prop, value) => { const p = document.createElement('div'); p.style[prop] = value; document.body.append(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; };
  const heads = [...document.querySelectorAll('#log .tool.tl > .tool-head')].filter((h) => (h.querySelector('.tool-summary') || {}).textContent === name);
  const button = heads.length ? heads[heads.length - 1].querySelector(':scope > .tool-open-diff') : null;
  const tip = document.querySelector('body > .cc-page-tip');
  const ts = tip && getComputedStyle(tip);
  const font = tip ? parseFloat(ts.fontSize) : 0;
  return { button: button ? { box: box(button), title: button.getAttribute('title'), tip: button.getAttribute('data-tip') } : null,
    tip: tip ? { shown: !tip.hidden && ts.display !== 'none', words: tip.textContent, box: box(tip), color: ts.color, background: ts.backgroundColor, border: ts.borderTopColor,
      radius: ts.borderTopLeftRadius, pad: `${ts.paddingTop} ${ts.paddingLeft}`, events: ts.pointerEvents, h: tip.getBoundingClientRect().height, font,
      cut: tip.scrollWidth > tip.clientWidth + 1 || tip.scrollHeight > tip.clientHeight + 1 } : null,
    want: { color: resolve('color', 'var(--cc-ink-read)'), background: resolve('backgroundColor', 'var(--at-raised)'), border: resolve('color', 'var(--cc-control-border)') },
    width: innerWidth };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  for (const e of [DONE, FAILED, WAIT]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  const doneName = path.basename(DONE.file);
  const waitName = path.basename(WAIT.file);
  const failedName = path.basename(FAILED.file);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'open-diff');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the layout under the page is done (lib/editor-room.js). */
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };
    const near = (a, b) => SP.near(a, b, PX, NEAR);
    const headOf = (name) => c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: name }) }).last();
    /* The pointer onto the log's empty corner, until no row is pointed at: a page left by the pointer outside its frame
       keeps what it last pointed at as pointed at. */
    const away = async () => {
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      await until(() => c.f.evaluate(() => !document.querySelector('#log .tool-head:hover')), 5000, 50);
    };
    /* The row of file `name` read with the pointer on its name's left end; null when the page has no such row. */
    const pointAt = async (name) => {
      await away();
      await headOf(name).hover({ position: { x: 10, y: 8 } });
      return until(() => c.f.evaluate(readRow, name).then((v) => (v && v.over ? v : null)), 5000, 100);
    };
    /* A done Edit's Open diff: shown, square, the icon's size and a little more to twice it, ending before the counts by
       no more than the icon's size, on their middle; its mark the icon size in its middle, the page's quiet ink, no
       glyph of the icon font. */
    /* As the panel's: on a log under 700px wide the button is drawn over the row's words; on a wider one it is drawn
       where it has its 24px between the file's name or folder and the state, and the pointer there finds the button;
       where it has not, it is not drawn, and the pointer finds the row's words, as on the panel. */
    const checkButton = (tag, what, r) => {
      const b = r && r.button, m = r && r.mark;
      check(!!b && !b.hidden && b.display !== 'none' && b.opacity === '1' && b.title === 'Open diff' && near(b.box.width, b.box.height) && b.box.width > r.icon && b.box.width <= r.icon * 2,
        `${tag}: pointed at, ${what} shows Open diff, a square button a little bigger than the icon`, r && { button: b, icon: r.icon });
      if (drawsAt(r)) check(!!b && b.onTop && b.found && b.found.part === 'button', `${tag}: the pointer at ${what}'s Open diff finds the button, not the row's words`, r && { button: b, wide: r.wide, room: r.room, width: r.width });
      else check(!!b && !!b.found && (b.found.part === 'folder' || b.found.part === 'name'), `${tag}: with no room for it, ${what}'s Open diff is not drawn and the pointer there finds the row's words`, r && { button: b, wide: r.wide, room: r.room, width: r.width });
      const gap = b && r.counts ? r.counts.left - b.box.right : null;
      check(!!b && !!r.counts && gap >= -tol(NEAR) && gap <= r.icon && near(b.box.top + b.box.height / 2, r.state.box.top + r.state.box.height / 2),
        `${tag}: ${what}'s Open diff ends a short gap before its counts, clear of them, on their middle`, r && { button: b && b.box, counts: r.counts, state: r.state });
      check(!!m && !!b && near(m.box.width, r.icon) && near(m.box.height, r.icon) && near(m.box.left - b.box.left, (b.box.width - r.icon) / 2) && near(m.box.top - b.box.top, (b.box.height - r.icon) / 2),
        `${tag}: ${what}'s mark is the icon size, ${r && r.icon}px, in the button's middle`, r && { mark: m && m.box, button: b && b.box, icon: r.icon });
      check(!!m && /^url\("data:image\/svg\+xml,/.test(m.mask) && m.glyph === 'none' && m.fill === r.quiet,
        `${tag}: ${what}'s mark is drawn in lines, no icon font glyph, in the page's quiet ink`, r && { mark: m, quiet: r.quiet });
    };

    const got = await sizeTo(WIDTH);
    check(Math.abs(got - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide`, got);
    await c.send('[turn:claude-open-diff]');
    const asking = await until(() => c.f.evaluate((s) => !!document.querySelector(s), ALLOW), 60000, 300);
    check(!!asking, 'the second Edit waits for its answer', asking);

    for (const [name, tag] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate((x) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === x, tag), 20000, 200);
      const wait = await pointAt(waitName);
      check(!!wait && wait.waiting && !!wait.button && wait.button.hidden && wait.button.display === 'none' && !wait.arrows.chev && !wait.arrows.state,
        `${tag}: pointed at, the Edit that waits for its answer shows no Open diff and no arrow`, wait);
      const done = await pointAt(doneName);
      check(!!done && done.open && /^\+1 −1$/.test(done.state.text), `${tag}: the done Edit's row is open, its counts "+1 −1"`, done && { open: done.open, state: done.state });
      checkButton(tag, 'the done Edit', done);
      await headOf(doneName).locator(':scope > .tool-open-diff').hover();
      const lit = await until(() => c.f.evaluate(readRow, doneName).then((v) => (v && v.mark && v.mark.fill === v.primary ? v : null)), 5000, 100);
      check(!!lit, `${tag}: under the pointer the mark is in the text's colour`, lit || await c.f.evaluate(readRow, doneName));
      /* Its tip is the page's, as the panel's: the title moved to data-tip, the words just under the button. */
      const tipped = await until(() => c.f.evaluate(readTip, doneName).then((v) => (v && v.tip && v.tip.shown ? v : null)), 5000, 100);
      check(!!tipped && tipped.button.title === '' && tipped.button.tip === 'Open diff' && tipped.tip.words === 'Open diff',
        `${tag}: pointing at Open diff shows the page's tip "Open diff" and leaves the button no title for the browser's own`, tipped || await c.f.evaluate(readTip, doneName));
      if (tipped) {
        const b = tipped.button.box, p = tipped.tip.box;
        /* Under the button by no more than its words' size, inside the page, its middle at the button's within a pixel
           unless the page's edge holds it in. */
        const under = p.top - b.bottom;
        const centred = Math.abs((p.left + p.right) / 2 - (b.left + b.right) / 2) <= tol(1);
        check(under >= -tol(NEAR) && under <= tipped.tip.font && p.left >= -tol(NEAR) && p.right <= tipped.width + tol(NEAR) && (centred || p.left <= 16 || tipped.width - p.right <= 16),
          `${tag}: the tip is just under the button, its middle at the button's, inside the page`, { button: b, tip: p, under, centred });
        const pad = tipped.tip.pad.split(' ').map(parseFloat);
        check(tipped.tip.color === tipped.want.color && tipped.tip.background === tipped.want.background && tipped.tip.border === tipped.want.border
          && parseFloat(tipped.tip.radius) > 0 && parseFloat(tipped.tip.radius) < tipped.tip.h / 2 && pad.every((x) => x > 0) && !tipped.tip.cut && tipped.tip.events === 'none',
          `${tag}: the tip in the read ink on the raised surface inside the control's edge, rounded, padded and whole`, tipped.tip);
        if (tag === 'dark') await shot('claude-open-diff-04-tip-dark', { features: ['claude-open-diff-tip'], part: common.EDITOR,
          expect: `A Claude Code conversation in a dark theme, its page about ${WIDTH} pixels wide on the left. The pointer is on the small rounded square just before "+1 −1" on the row "Edit ${doneName} expenses", and just under it a small box with rounded corners and a thin edge reads "Open diff" in light text on a raised dark surface; not the browser's yellow or system tooltip, and not two tips at once.` });
      }
      await pointAt(doneName);
      const opts = { features: ['claude-open-diff'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page about ${WIDTH} pixels wide on the left. The pointer is on the row "Edit ${doneName} expenses": just before its "+1 −1" a small square with rounded corners and a tiny plus over a minus inside it, in grey, on the page's background; not two side-by-side panels and not a bare icon-font glyph. Below, the row "Edit ${failedName} expenses" that failed, and the row "Edit ${waitName} expenses" whose request card waits, with nothing at its right end.` };
      if (tag === 'dark') await shot('claude-open-diff-01-dark', opts);
      else if (tag === 'light') await shot('claude-open-diff-02-light', opts);
      else await shot('claude-open-diff-03-high-contrast', opts);
    }

    /* Folded away, the done Edit's change takes Open diff with it; opened again, it is back. */
    await away();
    await headOf(doneName).locator(':scope > .tool-state').click();
    const shut = await until(() => c.f.evaluate(readRow, doneName).then((v) => (v && !v.open ? v : null)), 5000, 100);
    check(!!shut, 'a click on the counts folds the done Edit\'s change away', shut);
    const folded = await pointAt(doneName);
    check(!!folded && !folded.open && !!folded.button && folded.button.display === 'none', 'pointed at, the folded Edit shows no Open diff', folded);
    await away();
    await headOf(doneName).locator(':scope > .tool-state').click();
    const again = await pointAt(doneName);
    check(!!again && again.open, 'a second click opens it again', again && again.open);
    checkButton('opened again', 'the done Edit', again);

    /* Allowed, the Edit that waited has Open diff the same way. */
    await away();
    await c.f.locator(ALLOW).first().click();
    const ended = await c.ended(END);
    check(!!ended, 'the turn ends once the second Edit is allowed', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the Edit rows with Open diff');
    const allowed = await until(async () => { const v = await pointAt(waitName); return v && v.open && v.counts ? v : null; }, 10000, 300);
    check(!!allowed && !allowed.waiting, 'the Edit allowed is done and open', allowed && { open: allowed.open, waiting: allowed.waiting });
    /* The page may be wider than 700px here, once the request's diff beside it has closed with its group. */
    checkButton('allowed', 'the Edit allowed', allowed);
    await away();

    /* The Edit that failed has Open diff, which opens what it asked to change, as the panel's row of it does: on the
       page about WIDTH wide again, where the button is drawn over the row's words. */
    const narrow = await sizeTo(WIDTH);
    check(Math.abs(narrow - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide again`, narrow);
    const failedRow = await pointAt(failedName);
    const fb = failedRow && failedRow.button;
    check(!!failedRow && failedRow.open && !failedRow.waiting && !!fb && !fb.hidden && fb.display !== 'none' && fb.opacity === '1' && fb.title === 'Open diff' && fb.onTop,
      'pointed at, the open row of the Edit that failed shows Open diff, which the pointer finds', failedRow && { open: failedRow.open, state: failedRow.state, button: fb });
    const diffLabel = `${failedName} (Claude\u2019s edit, changed parts)`;
    const sidesOf = () => call(`for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) {
        if (x.label !== arg || !(x.input instanceof vscode.TabInputTextDiff)) continue;
        const text = async (u) => (await vscode.workspace.openTextDocument(u)).getText();
        return { before: await text(x.input.original), after: await text(x.input.modified) };
      }
      return null;`, diffLabel);
    await headOf(failedName).locator(':scope > .tool-open-diff').click();
    const sides = await until(sidesOf, 15000, 200);
    check(!!sides && sides.before === FAILED.old && sides.after === FAILED.new,
      `its Open diff opens "${diffLabel}": the text it was to replace against the text it was to put there`, sides);
    check(fs.readFileSync(path.join(folder, FAILED.file), 'utf8') === FAILED.before, 'the file the Edit failed on is as it was', fs.readFileSync(path.join(folder, FAILED.file), 'utf8'));
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === arg)); return true;', diffLabel).catch(() => {});
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRow, drawsAt };
