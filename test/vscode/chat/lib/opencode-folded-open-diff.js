// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff in the head of an OpenCode edit's row, and Open in editor in a write's, while the call's own permission
 * request waits with its card folded to its title, for test/vscode/chat/run.js on the run's fake backend
 * (lib/opencode-turns.js), as on a Claude Code page (lib/claude-folded-open-diff.js; chat/media/claude-row-waits.js
 * opensDiff, claude-row-waits.css, chat/media/chat.js, chat/src/host/tool-diff.js). OpenCode's request carries the
 * change as a whole file before and after it (chat/src/opencode/mapper.js diffOf), while the edit's own words are only
 * the line it changes. With the card open the row has no such button; folded, the button is there while the row's head
 * is pointed at: 24px square, its right edge 6px before the count's first figure, in the count's ink. Pressed, it opens
 * the request's change, the request still waiting and the file as it was: the edit's whole file before and after it
 * in a diff, "levels.py (OpenCode’s edit)", the write's text in an editor of its own. The card unfolded holds the row
 * again, with none. The edit in a dark theme, the write in a light one, which is put back, on a page about WIDTH pixels
 * wide beside an empty group, as the layout is put back.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const C = require('./t2-cards');
const { readButton } = require('./claude-folded-open-diff');
const { widthTo } = require('./editor-room');

const LEVELS = Object.freeze({ file: 'oc-levels.py', before: '# Levels of the game.\nLEVEL = 3\nSPEED = 2\nLIVES = 5\n', old: 'LEVEL = 3', new: 'LEVEL = 4' });
const NEW = Object.freeze({ file: 'oc-levels2.py', content: 'BONUS = 1\nSTAGES = 8\n' });
const DONE = 'Raised the level and added the second file.';
const TITLE = `${LEVELS.file} (OpenCode’s edit)`;
/* The page's width: a log 700px wide or more, where the button is drawn only while its box overflows nothing
   (claude-row-look.css position-visibility) and so needs the room below the row that rule gives it; the Claude Code
   page in lib/claude-folded-open-diff.js is narrower. The editor group takes at most 0.9 of the editor area. */
const WIDTH = 800;
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The button there, of no use while the row is not pointed at: hidden from sight and from the pointer. */
const present = (x) => !!x && x.has && !x.hidden && x.display !== 'none';
const shows = (x) => present(x) && x.opacity === 1;
/* Its box as the panel's: 24px square, its right edge 6px before the count's first figure, its middle the state's. */
const placed = (x) => !!x && !!x.button && !!x.state && x.first !== null && Math.abs(x.button.width - 24) <= NEAR && Math.abs(x.button.height - 24) <= NEAR
  && Math.abs(x.first - x.button.right - 6) <= NEAR && Math.abs((x.button.top + x.button.bottom) / 2 - (x.state.top + x.state.bottom) / 2) <= NEAR;
/* What the pointer finds at the middle of the button in the head of the last row of `tool`: the element there, and
   whether it is the button or inside it. */
function hitOf(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  const b = t && t.querySelector(':scope > .tool-head > .tool-open-diff');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const name = (n) => (n ? `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${[...n.classList].map((c) => `.${c}`).join('')}` : null);
  const cs = getComputedStyle(b);
  const box = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)]; };
  /* The same point with the button drawn whatever its box overflows (position-visibility: always). */
  const was = b.style.getPropertyValue('position-visibility');
  b.style.setProperty('position-visibility', 'always');
  const e2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (was) b.style.setProperty('position-visibility', was); else b.style.removeProperty('position-visibility');
  const head = b.parentElement;
  return { at: [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)], button: b === e || b.contains(e), found: name(e), parent: name(e && e.parentElement),
    always: b === e2 || b.contains(e2), pointer: cs.pointerEvents, visibility: cs.visibility, positionVisibility: cs.getPropertyValue('position-visibility'),
    left: cs.left, right: cs.right, justify: cs.justifySelf, box: box(b), head: box(head), lead: box(head.querySelector(':scope > .tool-lead')),
    dir: box(head.querySelector(':scope > .tool-dir:not([hidden]) bdi')), state: box(head.querySelector(':scope > .tool-state')),
    log: (document.getElementById('log') || {}).clientWidth, view: [innerWidth, innerHeight] };
}
/* Moves the pointer onto, or clicks, `sel` in page `f`: true, or what Playwright said when it could not. */
const act = (p) => p.then(() => true, (e) => String((e && e.message) || e).split('\n').slice(0, 6).join(' | '));

/* Scrolls the log so that the last row of `tool` is in its middle. */
function bringIn(tool) {
  const t = [...document.querySelectorAll(`#log .tool[data-tool="${tool}"]`)].pop();
  if (t) t.scrollIntoView({ block: 'center' });
  return !!t;
}

/* t: { page, call, check, shot, until, folder } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const levels = path.join(folder, LEVELS.file);
  const made = LEVELS.before.replace(LEVELS.old, LEVELS.new);
  fs.writeFileSync(levels, LEVELS.before);
  fs.rmSync(path.join(folder, NEW.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const c = await oc.open(t);
  if (!c) return;
  const { f } = c;
  const read = (tool) => f.evaluate(readButton, tool);
  const when = (tool, pred, ms = 15000) => until(async () => { const x = await read(tool); return pred(x) ? x : null; }, ms, 200);
  const fold = () => C.tap(f, '#log .permission:not(.settled) button.perm-fold');
  const headOf = (tool) => `#log .tool[data-tool="${tool}"] > .tool-head`;
  const buttonOf = (tool) => `${headOf(tool)} > .tool-open-diff`;
  const pointHead = (tool) => f.hover(headOf(tool), { position: { x: 10, y: 6 }, timeout: 5000 }).then(() => true, () => false);
  const pointAway = () => f.hover('#input', { timeout: 5000 }).then(() => true, () => false);
  const card = () => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.length ? r.cards[0] : null; }, 30000, 300);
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
    const dark = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs-dark" && /dark_modern|dark_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (dark) { changedTheme = true; await setTheme(dark); }
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it, laid out
       again after a tab the step opened there is closed, which can close that group with it; each time once the layout
       under the page is done (lib/editor-room.js). */
    const widthNow = () => f.evaluate(() => innerWidth).catch(() => 0);
    const narrow = async () => {
      await widthTo(t, f, WIDTH);
      return widthNow();
    };
    await narrow();
    check(Math.abs((await widthNow()) - WIDTH) <= 2, `the OpenCode page is about ${WIDTH} pixels wide, an empty group beside it`, await widthNow());
    const newPath = path.join(folder, NEW.file);
    await c.play([
      { type: 'toolCall', id: 'fd-e', name: 'edit', input: { filePath: levels, oldString: LEVELS.old, newString: LEVELS.new } },
      { type: 'permission', requestId: 'fd-ask-e', toolId: 'fd-e', request: { kind: 'edit', tool: 'edit', summary: `Edit ${LEVELS.file}`, path: levels, diff: { path: levels, before: LEVELS.before, after: made } } },
      { type: 'toolResult', id: 'fd-e', content: 'Edit applied successfully.', isError: false },
      { type: 'toolCall', id: 'fd-w', name: 'write', input: { filePath: newPath, content: NEW.content } },
      { type: 'permission', requestId: 'fd-ask-w', toolId: 'fd-w', request: { kind: 'write', tool: 'write', summary: `Write ${NEW.file}`, path: newPath, diff: { path: newPath, before: '', after: NEW.content } } },
      { type: 'toolResult', id: 'fd-w', content: 'Wrote file successfully.', isError: false },
    ], DONE, 'Raise the level and add the second file.');
    const edit = await card();
    if (!check(!!edit && !!edit.request, 'the OpenCode edit of the levels file asks with its card', await f.evaluate(C.readCards))) return;

    // OD1. The card open: the row is held and has no Open diff, pointed at or not.
    const held = await when('edit', (x) => !!x && x.held) || await read('edit');
    await pointHead('edit');
    const heldPointed = await read('edit');
    check(!!held && held.held && heldPointed && heldPointed.hidden && !present(heldPointed),
      'with the card open the edit\'s row is held and has no Open diff, pointed at or not', heldPointed);

    // OD2. The card folded to its title: Open diff in the head, shown while the head is pointed at.
    await fold();
    const freed = await when('edit', (x) => !!x && x.freed && x.open && present(x)) || await read('edit');
    check(present(freed) && freed.label === 'Open diff' && freed.title === 'Open diff' && !freed.opensText && freed.waits,
      'with the card folded the OpenCode edit\'s row has Open diff, the request still waiting', freed);
    await pointAway();
    const away = await when('edit', (x) => present(x) && x.opacity === 0) || await read('edit');
    check(present(away) && away.opacity === 0, 'not shown while the row is not pointed at', away && { opacity: away.opacity });
    await f.evaluate(bringIn, 'edit');
    await pointHead('edit');
    const pointed = await when('edit', shows) || await read('edit');
    check(shows(pointed), 'shown while its head is pointed at', pointed && { display: pointed.display, opacity: pointed.opacity });
    check(placed(pointed), '24px square, its right edge 6px before the "+1" of "+1 −1", in the middle of the count\'s height', pointed && { button: pointed.button, state: pointed.state, first: pointed.first, words: pointed.words });
    check(!!pointed && pointed.ink === pointed.wordsInk && pointed.fill === pointed.pageBg, 'in the count\'s quiet ink on the page\'s fill, as the theme resolves them', pointed && { ink: pointed.ink, words: pointed.wordsInk, fill: pointed.fill, page: pointed.pageBg });
    const found = await f.evaluate(hitOf, 'edit');
    check(!!found && found.button, 'the pointer at its middle finds the button, not the row under it', found);
    /* Fails for a button shown only while the head is pointed at, as it was on an OpenCode page: the Claude Code panel
       shows it while the pointer is anywhere on the call, its change's box under the row among it. */
    await pointAway();
    await when('edit', (x) => present(x) && x.opacity === 0);
    const onBody = await act(f.hover(`#log .tool[data-tool="edit"] > .tool-body`, { position: { x: 40, y: 10 }, timeout: 5000 }));
    const bodyPointed = await when('edit', shows) || await read('edit');
    const bodyTakes = await f.evaluate(() => {
      const t = [...document.querySelectorAll('#log .tool[data-tool="edit"]')].pop();
      const b = t && t.querySelector(':scope > .tool-head > .tool-open-diff');
      return { pointer: b ? getComputedStyle(b).pointerEvents : null, headHovered: !!t && t.querySelector(':scope > .tool-head').matches(':hover'), bodyHovered: !!t && !!t.querySelector(':scope > .tool-body:hover') };
    });
    check(onBody === true && shows(bodyPointed) && bodyTakes.pointer === 'auto' && bodyTakes.bodyHovered && !bodyTakes.headHovered,
      'shown too while the pointer is on the change\'s box under the row, not on its head, and takes the pointer there', { hover: onBody, opacity: bodyPointed && bodyPointed.opacity, ...bodyTakes });
    await pointHead('edit');

    const hit = await f.evaluate(hitOf, 'edit');
    const went = await act(f.hover(buttonOf('edit'), { timeout: 5000 }));
    const onIt = await when('edit', (x) => shows(x) && x.ink === x.primary) || await read('edit');
    check(!!onIt && onIt.ink === onIt.primary, 'pointed at itself it is in the text\'s colour', onIt && { ink: onIt.ink, primary: onIt.primary, hover: went, hit });
    await shot('opencode-folded-open-diff-01-edit-dark', { features: ['opencode-folded-open-diff'], part: C.EDITOR,
      expect: `In a dark theme an OpenCode conversation: the edit row of ${LEVELS.file} open, the pointer on a rounded square left of its "+1 −1" with a plus over a minus in it, Open diff, drawn in the text's light colour; under the row its change, LEVEL = 3 removed and LEVEL = 4 added; at the foot of the log the card folded to its title alone. Not: no button left of "+1 −1", the button over the count, or the card's answers drawn.` });

    // OD3. Pressed: the request's change in a diff, the whole file before and after it; the request still waits.
    await closeTabs(TITLE);
    const tapped = await act(f.click(buttonOf('edit'), { timeout: 5000 }));
    check(tapped === true, 'Open diff takes the click', { said: tapped, hit: await f.evaluate(hitOf, 'edit') });
    const opened = await tabWhen(TITLE);
    check(!!opened && opened.length === 1 && opened[0].label === TITLE && opened[0].before === LEVELS.before && opened[0].after === made,
      `it opens "${TITLE}": the request's whole file before the edit against the file with the edit made, not only the line the edit names`, opened);
    const after = await read('edit');
    check(!!after && after.waits && after.freed && C.fileText(folder, LEVELS.file) === LEVELS.before, 'the request still waits and the file is as it was', after && { waits: after.waits, freed: after.freed });
    await closeTabs(TITLE);
    check(Math.abs((await narrow()) - WIDTH) <= 2, `with the diff closed the page is about ${WIDTH} pixels wide again`, await widthNow());

    // OD4. Unfolded, the card holds the row again, with none.
    await fold();
    const again = await when('edit', (x) => !!x && x.held) || await read('edit');
    check(!!again && again.held && again.hidden, 'the card unfolded holds the row again, with no Open diff', again && { held: again.held, hidden: again.hidden });

    // OD5. Allowed, the edit goes on; the write asks.
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${edit.request}"]`);
    const write = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((x) => x.request && x.request !== edit.request) || null; }, 30000, 300);
    if (!check(!!write, `once the edit is allowed the write of ${NEW.file} asks with its card`, await f.evaluate(C.readCards))) return;
    /* Run, the edit's row has Open diff as any change's row, the pointer on its head. */
    const ran = await when('edit', (x) => !!x && !x.running && present(x)) || await read('edit');
    await f.evaluate(bringIn, 'edit');
    await pointHead('edit');
    const ranHit = await f.evaluate(hitOf, 'edit');
    check(!!ran && !ran.running && present(ran) && ran.label === 'Open diff' && !!ranHit && ranHit.button,
      'once run the edit\'s row has Open diff, and pointed at, the pointer finds it there', { ran: ran && { running: ran.running, label: ran.label, opacity: ran.opacity }, hit: ranHit });

    // OD6. A light theme, the write: folded, Open in editor in its head.
    const light = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
    }
    const wHeld = await when('write', (x) => !!x && x.held && (!light || x.light)) || await read('write');
    check(!!wHeld && wHeld.held && wHeld.hidden, 'while its card is open the write\'s row is held and has no button', wHeld);
    await fold();
    const wFreed = await when('write', (x) => !!x && x.freed && x.open && present(x)) || await read('write');
    check(present(wFreed) && wFreed.label === 'Open in editor' && wFreed.opensText, 'with the card folded the write\'s row has Open in editor', wFreed);
    await f.evaluate(bringIn, 'write');
    await pointHead('write');
    const wPointed = await when('write', shows) || await read('write');
    check(shows(wPointed) && placed(wPointed), 'shown while its head is pointed at, 24px square, its right edge 6px before the count\'s first figure', wPointed && { button: wPointed.button, state: wPointed.state, first: wPointed.first, words: wPointed.words });
    await shot('opencode-folded-open-diff-02-write-light', { features: ['opencode-folded-open-diff'], part: C.EDITOR,
      expect: `In a light theme the OpenCode write row of ${NEW.file} open, the pointer on its head, and left of the count at its right a grey box with an arrow out of its corner, Open in editor; under the row its two lines; above it the edit's row; at the foot of the log the card folded to its title. Not: no button left of the count, the button touching it, or the card's answers drawn.` });
    await closeTabs(`Write ${NEW.file}`);
    await pointHead('write');
    await act(f.hover(buttonOf('write'), { timeout: 5000 }));
    const wTapped = await act(f.click(buttonOf('write'), { timeout: 5000 }));
    check(wTapped === true, 'Open in editor takes the click', { said: wTapped, hit: await f.evaluate(hitOf, 'write') });
    /* The tab of the text, named after the call as on a Claude Code page or after the file. */
    const text = await until(async () => { const x = [...(await tabsOf(`Write ${NEW.file}`)), ...(await tabsOf(NEW.file))]; return x.length ? x : null; }, 15000, 200);
    check(!!text && text.length === 1 && text[0].text === NEW.content && !('before' in text[0]), 'it opens the text the write asks to write in an editor of its own', text);
    const wAfter = await read('write');
    check(!!wAfter && wAfter.waits && C.fileText(folder, NEW.file) === null, 'the request still waits and the file is not made', wAfter && { waits: wAfter.waits });
    await closeTabs(`Write ${NEW.file}`).catch(() => 0);
    await closeTabs(NEW.file).catch(() => 0);
    check(Math.abs((await narrow()) - WIDTH) <= 2, `the page is about ${WIDTH} pixels wide again`, await widthNow());

    // OD7. Allowed: the turn ends with its reply.
    await fold();
    await when('write', (x) => !!x && x.held);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${write.request}"]`);
    const ended = await c.ended(DONE, 30000);
    oc.drewCleanly(check, ended, 'the turn of the edit and the write');
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await call(`const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => /^(oc-levels\\.py \\(OpenCode|Write oc-levels2\\.py|oc-levels2\\.py)/.test(x.label));
      await vscode.window.tabGroups.close(all); return true;`).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await c.close();
    fs.rmSync(levels, { force: true });
  }
}

module.exports = { run, hitOf };
