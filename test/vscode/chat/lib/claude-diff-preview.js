// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dialog of the change a Claude Code call proposes while its request waits with its card folded to its title, as
 * the Claude Code panel's new look has it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-row-folds.js; chat/media/claude-diff-preview.js and .css): with the card folded, the
 * Edit's box under its row takes the focus and says "Press Enter to open the diff.", and the row's Open diff shows; a
 * click on the box opens a dialog over the page's dim, no editor tab with it: named by the file's name, its counts and
 * Close in its head, the change's lines under them; inside the page with as much room at its left as at its right,
 * clear of its top, its corners rounded, in the editor's background with the floating edge, Close a square inside its
 * head at its right end, clear of the name and the counts;
 * the focus on Close, Tab going to the change and back to Close; Escape closes it and gives the focus back to the box;
 * Enter on the box opens it again and a click on the dim closes it. Unfolded, the box takes no focus and the dialog does
 * not open. In Dark Modern, Light Modern and Default High Contrast; colours as the page resolves its variables, positions
 * within half a pixel. The theme and the tabs are put back. In a zoomed-out window (screen-px.js) lengths may be off by
 * one screen pixel.
 */
const C = require('./t2-cards');
const SP = require('./screen-px');

const CHANNEL = 'Stand-in diff preview';
const HINT = 'Press Enter to open the diff.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* A size that is not laid on screen pixels (a font's), within d as it is. */
const sizeNear = (a, b, d) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* In the page: the Edit's box under its row, the row's Open diff, the dialog when one is open (its boxes, colours, the
   words of its head, where the focus is), and the colours the page's variables resolve to. */
function readPreview() {
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const row = [...document.querySelectorAll('#log .tool[data-tool="Edit"]')].pop();
  const box = row && row.querySelector(':scope > .tool-body > .tool-diff');
  const act = row && row.querySelector(':scope > .tool-head > .tool-open-diff');
  const dim = document.querySelector('.cc-preview-dim');
  const dialog = dim && dim.querySelector('[role="dialog"]');
  const probe = document.createElement('span');
  document.body.appendChild(probe);
  const resolve = (prop, v) => { probe.style[prop] = v; const out = getComputedStyle(probe)[prop]; probe.style[prop] = ''; return out; };
  const vars = { scrim: resolve('backgroundColor', 'var(--cc-scrim)'), bg: resolve('backgroundColor', 'var(--vscode-editor-background)'), edge: resolve('borderTopColor', 'var(--at-float-border)'),
    strong: resolve('color', 'var(--cc-ink-strong)'), added: resolve('color', 'var(--cc-added-text)'), removed: resolve('color', 'var(--cc-removed-text)'),
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    editorSize: (() => { probe.style.fontSize = 'var(--vscode-editor-font-size, 12px)'; const v = parseFloat(getComputedStyle(probe).fontSize); probe.style.fontSize = ''; return v; })(), shadow: (() => { probe.style.boxShadow = 'var(--at-float-shadow)'; const v = getComputedStyle(probe).boxShadow; probe.style.boxShadow = ''; return v; })() };
  probe.remove();
  const at = document.activeElement;
  const out = { box: box ? { shown: vis(box), tabindex: box.getAttribute('tabindex'), hint: box.getAttribute('aria-description'), focused: at === box } : null,
    act: act ? { hidden: act.hidden, label: act.getAttribute('aria-label') } : null, vars, width: innerWidth, height: innerHeight };
  if (!dialog) return out;
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  const ds = getComputedStyle(dialog);
  const head = dialog.querySelector('.cc-preview-head');
  const title = dialog.querySelector('.cc-preview-title');
  const close = dialog.querySelector('.cc-preview-close');
  const ts = getComputedStyle(title);
  out.dialog = {
    rect: r(dialog), dim: getComputedStyle(dim).backgroundColor, dimRect: r(dim), bg: ds.backgroundColor, edge: ds.borderTopColor, edgeWidth: ds.borderTopWidth, radius: ds.borderTopLeftRadius,
    shadow: ds.boxShadow, label: (document.getElementById(dialog.getAttribute('aria-labelledby')) || {}).textContent || '', modal: dialog.getAttribute('aria-modal'),
    head: r(head), title: title.textContent, titleSize: ts.fontSize, titleWeight: ts.fontWeight, titleColor: ts.color, titleRect: r(title), titleCut: title.scrollWidth > title.clientWidth + 1,
    countsRect: dialog.querySelector('.cc-preview-counts') ? r(dialog.querySelector('.cc-preview-counts')) : null,
    counts: [...dialog.querySelectorAll('.cc-preview-counts > span')].map((s) => s.textContent), said: (dialog.querySelector('.cc-preview-counts') || { getAttribute: () => '' }).getAttribute('aria-label'),
    close: r(close), closeLabel: close.getAttribute('aria-label'), closeRadius: getComputedStyle(close).borderTopLeftRadius,
    lines: [...dialog.querySelectorAll('.cc-preview-body .diff-text')].map((d) => d.textContent),
    rows: [...dialog.querySelectorAll('.cc-preview-body .diff-row')].map((d) => { const st = getComputedStyle(d); return { h: d.getBoundingClientRect().height, size: parseFloat(st.fontSize), line: parseFloat(st.lineHeight) }; }),
    countInks: [...dialog.querySelectorAll('.cc-preview-counts > span')].map((c) => getComputedStyle(c).color),
    focus: at === close ? 'close' : at && at.classList.contains('cc-preview-body') ? 'body' : at ? at.tagName.toLowerCase() : '',
  };
  return out;
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const { LEVELS, NEW } = C.turnOf('claude-row-folds');
  C.putFiles(folder, { [LEVELS.file]: LEVELS.before });
  await theme(THEMES[0][1]);
  const conv = await C.open(t, { channel: CHANNEL });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const read = () => f.evaluate(readPreview).catch(() => null);
  const when = (ok, ms = 15000) => until(async () => { const x = await read(); return x && ok(x) ? x : null; }, ms, 100);
  const editorTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  try {
    await C.send(f, '[turn:claude-row-folds] Raise the level and add the second file.');
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => /Make this edit to levels\.py\?/.test(`${x.label} ${x.tool}`)) || null; }, 30000, 300);
    if (!check(!!card, 'the Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;
    let x = await read();
    check(!!x && !!x.box && !x.box.shown && !!x.act && x.act.hidden, 'while the card is open the row has neither its change nor Open diff', x);
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    x = await when((y) => !!y.box && y.box.shown && y.box.tabindex === '0');
    check(!!x && x.box.hint === HINT && !x.act.hidden && x.act.label === 'Open diff', 'folded, the box takes the focus, says what Enter does, and the row has Open diff', x);
    const before = await editorTabs();
    for (const [name, label, kind] of THEMES) {
      await theme(label);
      await until(() => f.evaluate((k) => document.body.classList.contains(k) || null, kind), 15000, 100);
      await f.locator('#log .tool[data-tool="Edit"] > .tool-body > .tool-diff .diff-text').first().click();
      x = await when((y) => !!y.dialog);
      const d = x && x.dialog;
      if (!check(!!d, `${name}: a click on the box opens the dialog`, x)) continue;
      check(d.label.startsWith('levels.py') && d.modal === 'true' && d.counts.join(' ') === '+1 −1' && d.said === '1 line added, 1 removed' && d.closeLabel === 'Close',
        `${name}: named by the file, its counts "+1 −1" and Close in its head`, d);
      check(d.lines.join('|').includes(LEVELS.old) && d.lines.join('|').includes(LEVELS.new), `${name}: the change's lines under them`, d.lines);
      check(d.rows.length > 0 && d.rows.every((r) => sizeNear(r.size, x.vars.editorSize, 0.05) && r.line >= r.size * 1.15 && r.line <= r.size * 2 && r.h >= r.line - tol(0.5)) && d.countInks.join('|') === [x.vars.added, x.vars.removed].join('|'),
        `${name}: the lines at the editor's size on even lines, the counts in the card's green and red`, { rows: d.rows, inks: d.countInks, vars: x.vars });
      const right = x.width - (d.rect.x + d.rect.w);
      check(d.rect.x > 0 && right > 0 && near(d.rect.x, right, 1) && d.rect.y > 0 && d.rect.y + d.rect.h <= x.height + tol(0.5) && parseFloat(d.radius) > 0 && parseFloat(d.edgeWidth) > 0,
        `${name}: inside the page with room at both sides, as much at the left as at the right, clear of the top, its corners rounded`, { rect: d.rect, width: x.width, height: x.height, radius: d.radius });
      check(d.dim === x.vars.scrim && near(d.dimRect.w, x.width) && near(d.dimRect.h, x.height) && d.bg === x.vars.bg && d.edge === x.vars.edge && d.shadow === x.vars.shadow,
        `${name}: over the page's dim, in the editor's background with the floating edge and shadow`, { d, vars: x.vars });
      const apart = (a, b) => !a || !b || a.x + a.w <= b.x + tol(0.5) || b.x + b.w <= a.x + tol(0.5);
      check(near(d.close.w, d.close.h, 1) && d.close.h <= d.head.h + tol(0.5) && d.close.y >= d.head.y - tol(0.5) && d.close.y + d.close.h <= d.head.y + d.head.h + tol(0.5)
        && d.close.x + d.close.w <= d.rect.x + d.rect.w + tol(0.5) && d.close.x + d.close.w >= d.rect.x + d.rect.w - d.head.h && apart(d.close, d.titleRect) && apart(d.close, d.countsRect),
        `${name}: Close a square inside its head at the dialog's right end, clear of the file's name and the counts`, { head: d.head, close: d.close, title: d.titleRect, counts: d.countsRect, rect: d.rect });
      check(parseFloat(d.titleSize) >= x.vars.chat * 0.9 && parseFloat(d.titleSize) <= x.vars.chat * 1.4 && Number(d.titleWeight) >= 600 && !d.titleCut && d.titleColor === x.vars.strong,
        `${name}: the file's name whole, in bold at about the chat's size in the strong ink`, d);
      check(d.focus === 'close', `${name}: the focus on Close`, d.focus);
      check(JSON.stringify(await editorTabs()) === JSON.stringify(before), `${name}: no editor tab opens with it`, await editorTabs());
      if (name === 'dark') {
        await shot('claude-diff-preview-01-dark', { features: ['claude-diff-preview'], part: C.EDITOR,
          expect: 'A Claude Code chat tab in Dark Modern dimmed, with a dialog at its top: "levels.py" in bold, "+1 −1" in green and red and a Close X at the right of its head; under a thin line the change: "- LEVEL = 3" on red and "+ LEVEL = 4" on green, with no line numbers. Under the dim the folded card "Make this edit to levels.py?". Not wanted: a new editor tab, or the dialog over the whole page height.' });
        await page.keyboard.press('Tab');
        x = await when((y) => !!y.dialog && y.dialog.focus === 'body');
        check(!!x, 'Tab goes from Close to the change', x && x.dialog && x.dialog.focus);
        await page.keyboard.press('Tab');
        x = await when((y) => !!y.dialog && y.dialog.focus === 'close');
        check(!!x, 'and Tab again back to Close, the focus staying in the dialog', x && x.dialog && x.dialog.focus);
        await page.keyboard.press('Escape');
        x = await when((y) => !y.dialog);
        check(!!x && x.box.focused, 'Escape closes it, and the focus is back on the box', x && x.box);
        await page.keyboard.press('Enter');
        x = await when((y) => !!y.dialog);
        check(!!x, 'Enter on the box opens it again', x && x.box);
        await page.mouse.click(Math.max(4, x.width - 6), Math.max(4, x.height - 6));
        x = await when((y) => !y.dialog);
        check(!!x, 'a click on the dim closes it', x);
      } else {
        if (name === 'light') await shot('claude-diff-preview-02-light', { features: ['claude-diff-preview'], part: C.EDITOR, expect: 'The same dialog in Light Modern: white with a faint edge and shadow over a grey dim, "levels.py" in bold, the counts and Close in its head, the two changed lines under it.' });
        else await shot('claude-diff-preview-03-hc', { features: ['claude-diff-preview'], part: C.EDITOR, expect: 'The same dialog in Default High Contrast: black with a thin light blue edge and no shadow, over a dark dim.' });
        await page.keyboard.press('Escape');
        x = await when((y) => !y.dialog);
        check(!!x, `${name}: Escape closes it`, x);
      }
    }
    await theme(THEMES[0][1]);
    /* Unfolded, it takes no focus and does not open. */
    await C.tap(f, '#log .permission:not(.settled) button.perm-fold');
    x = await when((y) => !!y.box && !y.box.shown);
    check(!!x && x.box.tabindex === null && x.act.hidden && !x.dialog, 'unfolded again, the row has neither its change nor Open diff, and no dialog', x);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${card.request}"]`);
    const write = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((y) => new RegExp(NEW.file.split('/').pop().replace('.', '\\.')).test(`${y.label} ${y.tool}`)) || null; }, 30000, 300);
    if (write) await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${write.request}"]`);
    const end = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' ? r : null; }, 30000, 300);
    check(!!end, 'the turn ends once the two are allowed', end && end.status);
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    await conv.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readPreview };
