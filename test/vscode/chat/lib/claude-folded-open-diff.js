// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff in the head of a Claude Code Edit's row, and Open in editor in a Write's, while the call's own permission
 * request waits with its card folded to its title, as the Claude Code panel's new look has it then, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-row-folds.js;
 * chat/media/claude-row-waits.js opensDiff, claude-row-waits.css, chat/media/chat.js, chat/src/host/tool-diff.js).
 * With the card open the row has no such button; folded, the button is there while the row's head is pointed at or
 * the change's box holds the focus from the keyboard: square, a little bigger than the count's words, its right edge a
 * short gap before the count's first figure ("+1", "2") and its middle level with the count's, in the count's ink and,
 * pointed at itself, the text's. Pressed, or Enter on the change's box, it opens
 * the request's change, the request still waiting and the file as it was: the Edit's in the dialog over the page, as
 * the panel's head button and box open it (chat/media/claude-diff-preview.js), no editor with it; the Write's text in
 * an editor of its own. The row shut by the user has none; the card unfolded holds the
 * row again, with none. The Edit in a dark theme, the Write in a light one, which is put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const MESSAGE = '[turn:claude-row-folds] Raise the level and add the second file.';
/* How far two lengths may be apart and still be the same, and two middles and still be level. */
const NEAR = 0.5;
const LEVEL = 1;

/* The button in the head of the last row of `tool`, and what it is measured against: whether the row is held, freed
   and open, the button's hidden attribute, display, opacity, names and box, the box of the row's state and the left
   edge of its first figure, the button's ink and fill, the ink of the state's words, the text's colour and the page's
   fill as the theme resolves them, whether a request still waits and the theme's kind. Null when there is no such row. */
function readButton(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (!t) return null;
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const head = t.querySelector(':scope > .tool-head');
  const b = head.querySelector(':scope > .tool-open-diff');
  const state = head.querySelector(':scope > .tool-state');
  let first = null;
  const walk = state ? document.createTreeWalker(state, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) }) : null;
  const node = walk && walk.nextNode();
  if (node) {
    const at = node.textContent.search(/\S/);
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + 1);
    first = r2(range.getBoundingClientRect().left);
  }
  /* The theme's colours as the sheets name them, resolved on an element of the page. */
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (v) => { probe.style.color = v; return getComputedStyle(probe).color; };
  const primary = resolve('var(--cc-primary, var(--vscode-foreground))');
  const pageBg = resolve('var(--page-bg)');
  probe.remove();
  const cs = b ? getComputedStyle(b) : null;
  return {
    held: t.classList.contains('waits-card'), freed: t.classList.contains('waits-folded'), open: t.classList.contains('open'), running: t.classList.contains('state-running'),
    has: !!b, hidden: !!b && b.hidden, display: cs && cs.display, opacity: cs && Number(cs.opacity), label: b && b.getAttribute('aria-label'), title: b && b.getAttribute('title'),
    opensText: !!b && b.classList.contains('opens-text'), button: box(b), state: box(state), first, words: state ? state.textContent.replace(/\s+/g, ' ').trim() : '',
    size: state ? parseFloat(getComputedStyle(state).fontSize) : 0,
    ink: cs && cs.color, fill: cs && cs.backgroundColor, wordsInk: state && getComputedStyle(state).color, primary, pageBg,
    waits: !!document.querySelector('#log .permission:not(.settled)'), light: document.body.classList.contains('vscode-light'),
  };
}
/* Scrolls the log so that the last row of `tool` is in its middle. */
function bringIn(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (t) t.scrollIntoView({ block: 'center' });
  return !!t;
}
/* Whether the change's box of the last row of `tool` holds the focus, from the keyboard. */
function boxFocused(tool) {
  const box = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"] > .tool-body > .tool-diff`)].pop();
  return !!box && document.activeElement === box && box.matches(':focus-visible');
}

/* The button there, of no use while the row is not pointed at: hidden from sight and from the pointer. */
const present = (x) => !!x && x.has && !x.hidden && x.display !== 'none';
const shows = (x) => present(x) && x.opacity === 1;
/* Its box: square, 1.4 to 2.4 times the count's size; ending before the count's first figure by a gap of no more than
   that size, so that it neither covers the count nor stands apart from it; its middle level with the state's. */
const placed = (x) => !!x && !!x.button && !!x.state && x.first !== null && Math.abs(x.button.width - x.button.height) <= tol(NEAR)
  && x.button.width >= x.size * 1.4 && x.button.width <= x.size * 2.4 && x.first - x.button.right >= 0 && x.first - x.button.right <= x.size
  && Math.abs((x.button.top + x.button.bottom) / 2 - (x.state.top + x.state.bottom) / 2) <= LEVEL;

/* In the page: the dialog of a change open over it, its title and its lines' words; null while none is open. */
function dialogOf() {
  const d = document.querySelector('.cc-preview-dim [role="dialog"]');
  if (!d) return null;
  const title = document.getElementById(d.getAttribute('aria-labelledby'));
  return { title: title ? title.textContent : '', lines: [...d.querySelectorAll('.diff-text')].map((x) => x.textContent).join('\n') };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder } = t;
  const { LEVELS, NEW, DONE } = C.turnOf('claude-row-folds');
  C.putFiles(folder, { [LEVELS.file]: LEVELS.before });
  fs.rmSync(path.join(folder, NEW.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in folded open diff' });
  if (!conv) return;
  const { f } = conv;
  const read = (tool) => f.evaluate(readButton, tool);
  const when = (tool, pred, ms = 15000) => until(async () => { const x = await read(tool); return pred(x) ? x : null; }, ms, 200);
  const fold = () => C.tap(f, '#log .permission:not(.settled) button.perm-fold');
  const headOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head`;
  const buttonOf = (tool) => `${headOf(tool)} > .tool-open-diff`;
  const pointHead = (tool) => f.hover(headOf(tool), { position: { x: 10, y: 6 }, timeout: 5000 }).then(() => true, () => false);
  const pointAway = () => f.hover('#input', { timeout: 5000 }).then(() => true, () => false);
  const cardFor = (re) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => re.test(`${x.label} ${x.tool}`)) || null; }, 30000, 300);
  /* The editor tabs whose label starts with `start`, with the texts they show: a diff's two sides, or a text's. */
  const tabsOf = (start) => call(`const out = [];
    for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) {
      if (!x.label.startsWith(arg)) continue;
      const text = async (u) => (await vscode.workspace.openTextDocument(u)).getText();
      if (x.input instanceof vscode.TabInputTextDiff) out.push({ label: x.label, before: await text(x.input.original), after: await text(x.input.modified) });
      else if (x.input && x.input.uri) out.push({ label: x.label, text: await text(x.input.uri) });
    }
    return out;`, start);
  const closeTabs = (start) => call(`const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label.startsWith(arg));
    await vscode.window.tabGroups.close(all); return all.length;`, start);
  const tabWhen = (start) => until(async () => { const x = await tabsOf(start); return x && x.length ? x : null; }, 15000, 200);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const edit = await cardFor(/Make this edit to levels\.py\?/);
    if (!check(!!edit, 'the Edit of levels.py asks with its card', await f.evaluate(C.readCards))) return;

    // FD1. The card open: the row is held and has no Open diff, pointed at or not.
    const held = await when('Edit', (x) => !!x && x.held) || await read('Edit');
    await pointHead('Edit');
    const heldPointed = await read('Edit');
    check(!!held && held.held && !held.light && heldPointed && heldPointed.hidden && !present(heldPointed),
      'in a dark theme, with the card open the Edit\'s row is held and has no Open diff, pointed at or not', heldPointed);

    // FD2. The card folded to its title: Open diff in the head, shown while the head is pointed at.
    await fold();
    const freed = await when('Edit', (x) => !!x && x.freed && x.open && present(x)) || await read('Edit');
    check(present(freed) && freed.label === 'Open diff' && freed.title === 'Open diff' && !freed.opensText && freed.waits,
      'with the card folded the row has Open diff, the request still waiting', freed);
    await pointAway();
    const away = await when('Edit', (x) => present(x) && x.opacity === 0) || await read('Edit');
    check(present(away) && away.opacity === 0, 'not shown while the row is not pointed at', away && { opacity: away.opacity });
    await f.evaluate(bringIn, 'Edit');
    await pointHead('Edit');
    const pointed = await when('Edit', shows) || await read('Edit');
    check(shows(pointed), 'shown while its head is pointed at', pointed && { display: pointed.display, opacity: pointed.opacity });
    check(placed(pointed), 'square, a short gap before the "+1" of "+1 −1" and clear of it, level with the count', pointed && { button: pointed.button, state: pointed.state, first: pointed.first, size: pointed.size, words: pointed.words });
    check(!!pointed && pointed.ink === pointed.wordsInk && pointed.fill === pointed.pageBg, 'in the count\'s quiet ink on the page\'s fill, as the theme resolves them', pointed && { ink: pointed.ink, words: pointed.wordsInk, fill: pointed.fill, page: pointed.pageBg });
    await shot('claude-folded-open-diff-01-edit-dark', { features: ['claude-folded-open-diff'], part: C.EDITOR,
      expect: 'In a dark theme the row "Edit levels.py" open, the pointer on its head, and left of its "+1 −1" a grey rounded square with a plus over a minus in it, Open diff; under the row its change, LEVEL = 3 removed and LEVEL = 4 added; at the foot of the log the card folded to its title "Make this edit to levels.py?" alone. Not: no button left of "+1 −1", the button over the count, or the card\'s answers drawn.' });
    await f.hover(buttonOf('Edit'), { timeout: 5000 }).catch(() => {});
    const onIt = await when('Edit', (x) => shows(x) && x.ink === x.primary) || await read('Edit');
    check(!!onIt && onIt.ink === onIt.primary, 'pointed at itself it is in the text\'s colour', onIt && { ink: onIt.ink, primary: onIt.primary });

    // FD3. Pressed: the request's change in the dialog over the page, no editor with it; the request still waits.
    await closeTabs('levels.py (Claude');
    check(await C.tap(f, buttonOf('Edit')), 'Open diff takes the click', null);
    const opened = await until(() => f.evaluate(dialogOf), 15000, 200);
    check(!!opened && opened.title.startsWith('levels.py') && opened.lines.includes(LEVELS.old) && opened.lines.includes(LEVELS.new) && !(await tabsOf('levels.py (Claude')).length,
      'it opens the dialog of the change, "levels.py" with LEVEL = 3 removed and LEVEL = 4 added, and no editor tab', opened);
    await page.keyboard.press('Escape');
    check(!!(await until(async () => ((await f.evaluate(dialogOf)) ? null : true), 5000, 100)), 'Escape closes the dialog', null);
    const after = await read('Edit');
    check(!!after && after.waits && after.freed && C.fileText(folder, LEVELS.file) === LEVELS.before, 'the request still waits and the file is as it was', after && { waits: after.waits, freed: after.freed });

    // FD4. From the keyboard: the change's box with the focus shows the button, and Enter on it opens the same.
    await closeTabs('levels.py (Claude');
    await pointAway();
    await f.focus(`${headOf('Edit')} > .tool-state`).catch(() => {});
    await page.keyboard.press('Tab');
    const focused = await until(async () => ((await f.evaluate(boxFocused, 'Edit')) ? true : null), 5000, 100);
    const byKeys = await read('Edit');
    check(!!focused && shows(byKeys), 'with the change\'s box holding the focus from the keyboard, Open diff shows', byKeys && { focused: !!focused, opacity: byKeys.opacity, display: byKeys.display });
    await page.keyboard.press('Enter');
    const keyed = await until(() => f.evaluate(dialogOf), 15000, 200);
    check(!!keyed && keyed.title.startsWith('levels.py') && !(await tabsOf('levels.py (Claude')).length, 'Enter on the box opens that dialog too', keyed);
    await page.keyboard.press('Escape');
    await until(async () => ((await f.evaluate(dialogOf)) ? null : true), 5000, 100);
    check(!!(await read('Edit')).waits && C.fileText(folder, LEVELS.file) === LEVELS.before, 'the request still waits', null);

    // FD5. Shut by the user the row has none; unfolded, the card holds the row, with none.
    /* The row folds by its count alone (claude-ended-fold.js), as the panel's. */
    await C.tap(f, `${headOf('Edit')} > .tool-state`);
    const shutRow = await when('Edit', (x) => !!x && x.freed && !x.open) || await read('Edit');
    await pointHead('Edit');
    const shutPointed = await read('Edit');
    check(!!shutRow && !shutRow.open && !!shutPointed && shutPointed.display === 'none', 'the row shut by a click on its count has no Open diff, pointed at or not', shutPointed && { open: shutPointed.open, display: shutPointed.display });
    await C.tap(f, `${headOf('Edit')} > .tool-state`);
    await when('Edit', (x) => !!x && x.freed && x.open);
    await fold();
    const again = await when('Edit', (x) => !!x && x.held) || await read('Edit');
    check(!!again && again.held && again.hidden, 'the card unfolded holds the row again, with no Open diff', again && { held: again.held, hidden: again.hidden });

    // FD6. Allowed, the Edit runs: its row keeps Open diff as any change's row; the Write asks.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${edit.request}"]`);
    const write = await cardFor(/levels2\.py/);
    if (!check(!!write, 'once the Edit is allowed the Write of levels2.py asks with its card', await f.evaluate(C.readCards))) return;
    const ran = await when('Edit', (x) => !!x && !x.running && present(x)) || await read('Edit');
    check(!!ran && !ran.running && present(ran) && ran.label === 'Open diff', 'once run the Edit\'s row has Open diff, as before', ran && { running: ran.running, hidden: ran.hidden, label: ran.label });

    // FD7. A light theme, the Write: folded, Open in editor in its head, just before "2 lines".
    const light = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
    }
    const wHeld = await when('Write', (x) => !!x && x.held && (!light || x.light)) || await read('Write');
    check(!!wHeld && wHeld.held && wHeld.hidden && wHeld.words === '2 lines', 'while its card is open the Write\'s row is held, "2 lines" at its right and no button', wHeld);
    await fold();
    const wFreed = await when('Write', (x) => !!x && x.freed && x.open && present(x)) || await read('Write');
    check(present(wFreed) && wFreed.label === 'Open in editor' && wFreed.opensText && wFreed.words === '2 lines', 'with the card folded the Write\'s row has Open in editor', wFreed);
    await f.evaluate(bringIn, 'Write');
    await pointHead('Write');
    const wPointed = await when('Write', shows) || await read('Write');
    check(shows(wPointed) && placed(wPointed), 'shown while its head is pointed at, square, a short gap before the "2" of "2 lines" and clear of it, level with it', wPointed && { button: wPointed.button, state: wPointed.state, first: wPointed.first, size: wPointed.size });
    check(!!wPointed && wPointed.light && wPointed.ink === wPointed.wordsInk && wPointed.fill === wPointed.pageBg, 'in the light theme\'s quiet ink of the count, on the page\'s fill', wPointed && { ink: wPointed.ink, words: wPointed.wordsInk, fill: wPointed.fill, page: wPointed.pageBg });
    await shot('claude-folded-open-diff-02-write-light', { features: ['claude-folded-open-diff'], part: C.EDITOR,
      expect: 'In a light theme the row "Write levels2.py" open, the pointer on its head, and left of its "2 lines" a grey box with an arrow out of its corner, Open in editor; under the row its two lines numbered 1 and 2; above it the Edit\'s row "+1 −1"; at the foot of the log the card folded to its title. Not: no button left of "2 lines", the button touching "2 lines", or the card\'s answers drawn.' });
    await closeTabs('Write levels2.py');
    check(await C.tap(f, buttonOf('Write')), 'Open in editor takes the click', null);
    const text = await tabWhen('Write levels2.py');
    check(!!text && text.length === 1 && text[0].text === NEW.content, 'it opens the text the Write asks to write in an editor of its own', text);
    const wAfter = await read('Write');
    check(!!wAfter && wAfter.waits && C.fileText(folder, NEW.file) === null, 'the request still waits and the file is not made', wAfter && { waits: wAfter.waits });

    // FD8. Allowed: the turn ends with its reply.
    await fold();
    await when('Write', (x) => !!x && x.held);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${write.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, NEW.file) === NEW.content, 'the Write was made', C.fileText(folder, NEW.file));
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await call(`const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^(levels\\.py \\(Claude|Write levels2\\.py)/.test(x.label));
      await vscode.window.tabGroups.close(all); return true;`).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readButton };
