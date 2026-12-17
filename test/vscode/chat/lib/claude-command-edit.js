// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command the user changes on Claude Code's command card before allowing it, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-command-edit.js), its page about 393 pixels wide, as the Claude
 * Code panel's new look lets one be changed (media/claude-command-edit.js, media/claude-command-edit.css):
 *   the box      a text box of several lines named by the card's question, plaintext-only; the strong hairline round it
 *                under the pointer, and with the focus a ring of the page's accent 1px inside its edge (2px in a high
 *                contrast theme), "Tab to leave the command" at the right of No
 *   typing       a digit and Enter go into the box and answer nothing, Esc declines nothing; once changed the box is
 *                marked, its lines laid out as typed 2ch past the "$" with no arrow, the second answer, whose rule was
 *                the call's own command, gone and No and the box for other words numbered 2 and 3; the call's row open
 *   the answer   Yes runs the command as changed, and the call's row then says "Claude’s request, before it was changed"
 *   a long one   a press on the row under the box puts the caret after the command's last word with the box at its end,
 *                and the row says More once the command is changed
 *   hidden       a command with a character that turns the direction of the text shows it as «U+202E», takes the
 *                focus but no typing, and a line under the box says why
 * Every length within half a pixel; colours as the page resolves the theme's tokens. The channel setting, the theme,
 * the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { EDIT } = require('../helper/stand-in-turns/claude-command-edit');
const SP = require('./screen-px');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;
/* The keys the step presses on `platform` (a process.platform value): to put the caret at the end of the text being
   edited, Ctrl+End, or Cmd+Down on macOS, where Ctrl+End only scrolls; to select all of the box's text, Ctrl+A, or Cmd+A
   on macOS, where Ctrl+A moves the caret to the start of the line. */
function keysOf(platform) {
  const mac = platform === 'darwin';
  return Object.freeze({ toEnd: mac ? 'Meta+ArrowDown' : 'Control+End', selectAll: mac ? 'Meta+a' : 'Control+a' });
}
const KEYS = keysOf(process.platform);
const TO_END = KEYS.toEnd;
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const WIDTH = 393;
const BOX = '.permission:not(.settled) .perm-what.mono';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
const CHANGED_LINE = 'Claude’s request, before it was changed';

/* In the page: the open card's command box, its answers and the row under it. */
function readEdit() {
  const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!e || !e.getClientRects().length) return null;
  const card = e.closest('.permission');
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  const resolve = (v) => { const p = document.createElement('span'); p.style.backgroundColor = `var(${v})`; card.append(p); const out = getComputedStyle(p).backgroundColor; p.remove(); return paint(out); };
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  e.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const c = getComputedStyle(e);
  const attrs = {};
  for (const a of e.attributes) if (!['class', 'style', 'id'].includes(a.name)) attrs[a.name] = a.value;
  const label = document.getElementById(e.getAttribute('aria-labelledby') || '');
  const described = (e.getAttribute('aria-describedby') || '').split(' ').filter(Boolean).map((id) => { const n = document.getElementById(id); return n ? n.textContent : null; });
  const answers = [...card.querySelectorAll('.perm-actions > button[data-decision]')].map((b) => ({ decision: b.dataset.decision, hidden: b.hidden || !b.getClientRects().length,
    key: getComputedStyle(b, '::before').content, esc: getComputedStyle(b, '::after').content }));
  const denyKey = card.querySelector('.perm-deny-row .perm-key');
  const row = e.nextElementSibling && e.nextElementSibling.classList.contains('cmd-row') && !e.nextElementSibling.hidden ? e.nextElementSibling : null;
  const rc = row ? getComputedStyle(row) : null;
  const note = card.querySelector(':scope > .perm-cmd-note');
  const sel = getSelection();
  return {
    attrs, label: label ? label.textContent : null, described, editable: e.isContentEditable, focused: document.activeElement === e, tabIndex: e.tabIndex,
    text: e.textContent, ch, lh: parseFloat(c.lineHeight),
    look: { space: c.whiteSpace, padLeft: parseFloat(c.paddingLeft), border: paint(c.borderTopColor), outline: `${c.outlineStyle} ${c.outlineWidth} ${c.outlineOffset}`, outlineColour: paint(c.outlineColor),
      lines: [...e.children].map((d) => ({ padLeft: parseFloat(getComputedStyle(d).paddingLeft), position: getComputedStyle(d).position, after: getComputedStyle(d, '::after').content })),
      words: [...new Set([...e.querySelectorAll('.cmd-word')].map((w) => getComputedStyle(w).whiteSpace))] },
    answers, denyKey: denyKey ? denyKey.textContent : null,
    row: row ? { words: row.querySelector('.cmd-more-words').textContent, sides: [paint(rc.borderLeftColor), paint(rc.borderBottomColor)], top: paint(rc.borderTopColor), shadow: rc.boxShadow } : null,
    scroll: { top: e.scrollTop, max: e.scrollHeight - e.clientHeight },
    caret: sel && sel.rangeCount && e.contains(sel.anchorNode) ? { atEnd: sel.anchorNode.nodeType === 3 && sel.anchorOffset === sel.anchorNode.data.trimEnd().length, last: (() => {
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let last = null; for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim()) last = n; return last === sel.anchorNode; })() } : null,
    note: note && !note.hidden ? { text: note.textContent, colour: paint(getComputedStyle(note).color), afterBox: !!(e.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
    tokens: { hairline: resolve('--at-hairline-strong'), accent: resolve('--at-accent'), read: resolve('--at-ink-read') },
    hc: document.body.classList.contains('vscode-high-contrast'),
  };
}
/* In the page: the call's row of the open or last card, and what its line and its box say. */
function readRow() {
  const rows = [...document.querySelectorAll('#log .tool.cc-shell')];
  const r = rows[rows.length - 1];
  if (!r) return null;
  const line = r.querySelector(':scope > .tool-changed');
  const pre = r.querySelector('.tool-out pre');
  const inPre = r.querySelector('.tool-in pre');
  return { open: r.classList.contains('open'), state: (r.querySelector('.tool-head .tool-state') || {}).textContent || '', line: line && line.getClientRects().length ? line.textContent : null,
    out: pre ? pre.textContent : '', in: inPre ? inPre.textContent : '' };
}

const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
/* Whether outline `o` ("style width offset", as readEdit() gives it) is a solid ring `w` pixels wide and `inside` pixels
   inside the box, as a window that may be zoomed out draws it (an edge of whole screen pixels, screen-px.js). */
const ringed = (o, w, inside) => {
  const [style, width, offset] = String(o).split(' ');
  return style === 'solid' && SP.isEdge(width, w, PX) && parseFloat(offset) < 0 && SP.isEdge(-parseFloat(offset), inside, PX);
};
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const themed = async (f, kind) => !!await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-edit.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command edit', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    await themed(f, 'vscode-dark');
    const box = f.locator(BOX);
    const ask = async (words, what) => {
      const went = await k.send(f, log, `[turn:claude-command-edit] ${words}`);
      check(went && !!(await k.readIn(log, (w) => w.startsWith(`[turn:claude-command-edit] ${words}`))), `the message for ${what} goes to the stand-in program`, sentIn(log));
      return until(async () => { const x = await f.evaluate(readEdit); return x && x.attrs.role === 'textbox' ? x : null; }, 30000, 300);
    };
    const idle = () => until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);

    /* ---------- a short command, changed and allowed ---------- */
    const first = await ask('short', 'a short command');
    if (!check(!!first, 'the turn asks to run a command, shown in the card\'s command box as a text box', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;
    check(first.attrs.contenteditable === 'plaintext-only' && first.attrs['aria-multiline'] === 'true' && first.attrs.spellcheck === 'false'
      && first.label === 'Allow this bash command?' && first.described.includes(EDIT.description) && first.text === EDIT.short,
      'the box takes plain typed text, is a text box of several lines named by the card\'s question and described by what the command does, and holds the command as the call has it', first);
    check(JSON.stringify(first.answers.map((a) => [a.decision, a.hidden, a.key])) === JSON.stringify([['allowOnce', false, '"1"'], ['allowSession', false, '"2"'], ['deny', false, '"3"']]) && first.denyKey === '4',
      'before it is changed, the card offers its three answers numbered 1 to 3 and the box for other words 4', { answers: first.answers, denyKey: first.denyKey });
    const shut = await f.evaluate(readRow);
    check(!!shut && !shut.open && shut.state === 'Command', 'the call\'s row is closed with "Command" at its right while the card shows the same command', shut);

    await box.hover();
    const hovered = await f.evaluate(readEdit);
    check(sameColour(hovered.look.border, hovered.tokens.hairline), `under the pointer the box's edge is the strong hairline (${hovered.tokens.hairline.join(',')})`, { border: hovered.look.border, hairline: hovered.tokens.hairline });
    await box.click({ position: { x: 300, y: 12 } });
    await pointerAway(page, f, until);
    const focused = await until(async () => { const x = await f.evaluate(readEdit); return x && x.focused ? x : null; }, 5000, 100);
    check(!!focused && sameColour(focused.look.border, focused.tokens.accent) && sameColour(focused.look.outlineColour, focused.tokens.accent) && ringed(focused.look.outline, 1, 1)
      && focused.answers[2].esc === '"Tab to leave the command"',
      `with the focus in it, the box is ringed 1px inside its edge in the page's accent (${focused ? focused.tokens.accent.join(',') : ''}), and the right of No says "Tab to leave the command"`, focused && { look: focused.look, esc: focused.answers[2].esc });

    /* A digit, Enter and Esc are the box's: they type, break the line and do nothing. */
    await page.keyboard.press(TO_END);
    await until(async () => { const z = await f.evaluate(readEdit); return z && z.caret && z.caret.atEnd && z.caret.last ? z : null; }, 5000, 100);
    await page.keyboard.press('1');
    const typedDigit = await until(async () => { const x = await f.evaluate(readEdit); return x && x.text.endsWith('1') ? x : null; }, 5000, 100);
    check(!!typedDigit && typedDigit.attrs['data-edited'] === '', 'a digit typed in the box goes into it, answering nothing, and marks the box changed', typedDigit && { text: typedDigit.text, attrs: typedDigit.attrs });
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    const kept = await f.evaluate(readEdit);
    check(!!kept && kept.focused && kept.text === EDIT.short, 'Esc in the box declines nothing and leaves the focus there', kept && { focused: kept.focused, text: kept.text });
    await page.keyboard.press('Enter');
    await page.keyboard.type('echo second');
    const two = await until(async () => { const x = await f.evaluate(readEdit); return x && x.text === `${EDIT.short}\necho second` ? x : null; }, 5000, 100);
    check(!!two, 'Enter breaks the line in the box, and what follows goes on the new line', two ? two.text : await f.evaluate(() => (document.querySelector('.permission:not(.settled) .perm-what.mono') || {}).textContent));
    const x = two || await f.evaluate(readEdit);
    check(x.look.space === 'break-spaces' && near(x.look.padLeft, 8 + 2 * x.ch) && x.look.lines.every((l) => near(l.padLeft, 0) && l.position === 'static' && l.after === 'none')
      && x.look.words.every((w) => w === 'break-spaces'),
      `changed, the box lays its lines out as typed: its words ${8 + 2 * x.ch}px in (8px and 2ch), no line indented, no arrow, no word kept whole`, x.look);
    check(JSON.stringify(x.answers.map((a) => [a.decision, a.hidden, a.key])) === JSON.stringify([['allowOnce', false, '"1"'], ['allowSession', true, '"2"'], ['deny', false, '"2"']]) && x.denyKey === '3',
      'the second answer, whose rule was the call\'s own command, is gone; No is 2 and the box for other words 3', { answers: x.answers, denyKey: x.denyKey });
    const opened = await until(async () => { const r = await f.evaluate(readRow); return r && r.open ? r : null; }, 5000, 100);
    check(!!opened && opened.in.includes(EDIT.short), 'the call\'s row opens on its own command once the card shows another', opened);
    await shot('claude-command-edit-01-dark-changed', { features: ['claude-command-edit'], part: EDITOR,
      expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Dark Modern. Above, the "Bash" row is open on its box with "$ printf 'first-try\\n' > edit-check.txt && cat edit-check.txt". Below it, the card "Allow this bash command?" whose command box has a blue ring 1px inside its edge and holds two lines: "printf 'first-try\\n' > edit-check.txt && cat edit-check.txt" after a grey "$", its second row starting under its first row's words with no hooked arrow, and "echo second" on a line of its own. Under it the answers "1 Yes", "2 No" with "Tab to leave the command" in grey at No's right, and "3 Tell Claude what to do instead". There is no answer "Yes, allow … for this project", and no "Esc" at No's right.` });

    for (const [name, idOf, kind] of THEMES.slice(1)) {
      await theme(idOf);
      await themed(f, kind);
      await box.click({ position: { x: 40, y: 12 } });
      await pointerAway(page, f, until);
      const y = await until(async () => { const z = await f.evaluate(readEdit); return z && z.focused && z.hc === (kind === 'vscode-high-contrast') ? z : null; }, 5000, 100);
      check(!!y && sameColour(y.look.border, y.tokens.accent) && sameColour(y.look.outlineColour, y.tokens.accent) && ringed(y.look.outline, y.hc ? 2 : 1, 1),
        `${name}: the box with the focus is ringed in the theme's accent (${y ? y.tokens.accent.join(',') : ''}), ${y && y.hc ? '2px' : '1px'} inside its edge`, y && { look: y.look, accent: y.tokens.accent });
      if (kind === 'vscode-high-contrast') await shot('claude-command-edit-02-high-contrast', { features: ['claude-command-edit'], part: EDITOR,
        expect: 'The same card in Default High Contrast: the command box holds the two changed lines, ringed 2px in the high contrast orange focus colour; the answers "1 Yes" and "2 No" with "Tab to leave the command" at No\'s right, then "3 Tell Claude what to do instead". No answer to allow it for the project.' });
    }
    await theme('Default Dark Modern');
    await themed(f, 'vscode-dark');

    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').click();
    await idle();
    const ran = await until(async () => { const r = await f.evaluate(readRow); return r && r.out === `ran: ${EDIT.short}\necho second` ? r : null; }, 15000, 200);
    check(!!ran && ran.line === CHANGED_LINE && ran.in.includes(EDIT.short),
      `Yes runs the command as changed, and the call's row then says "${CHANGED_LINE}" over its box, which shows the call's own command`, ran || await f.evaluate(readRow));
    await shot('claude-command-edit-03-ran', { features: ['claude-command-edit'], part: EDITOR,
      expect: `The "Bash" row of the call, open: under its name a grey line "${CHANGED_LINE}", then its box with "$ printf 'first-try\\n' > edit-check.txt && cat edit-check.txt" and under it the output "ran: printf 'first-try\\n' > edit-check.txt && cat edit-check.txt" and "echo second" on the next line. The turn ends with "The command ran."; no card is left.` });

    /* ---------- a long command: the row under the box ---------- */
    const long = await ask('long', 'a long command');
    const rowShown = await until(async () => { const z = await f.evaluate(readEdit); return z && z.row ? z : null; }, 10000, 200);
    if (check(!!long && !!rowShown, 'a command longer than the box holds scrolls in its box with a row under it', rowShown || long)) {
      await f.locator('.permission:not(.settled) .cmd-end-label').click({ position: { x: 3, y: 3 } });
      const atEnd = await until(async () => { const z = await f.evaluate(readEdit); return z && z.focused && z.caret && z.caret.atEnd && z.caret.last && SP.near(z.scroll.top, z.scroll.max, PX, 1) ? z : null; }, 5000, 100);
      check(!!atEnd, 'a press on the row but on its button puts the caret after the command\'s last word, the box scrolled to its end', atEnd || await f.evaluate(readEdit));
      const ring = atEnd ? atEnd.tokens.accent : null;
      check(!!atEnd && atEnd.row.sides.every((s) => sameColour(s, [ring[0], ring[1], ring[2], Math.round(ring[3] * 0.99)])) && /inset/.test(atEnd.row.shadow),
        'with the focus in the box, the row under it is ringed in the accent at its sides and foot', atEnd && { row: atEnd.row, accent: ring });
      await page.keyboard.type('Z');
      const more = await until(async () => { const z = await f.evaluate(readEdit); return z && z.attrs['data-edited'] === '' && z.row && z.row.words === 'More' ? z : null; }, 5000, 100);
      check(!!more, 'changed, the row counts no lines: it says "More"', more ? more.row : await f.evaluate(readEdit));
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').click();
      await idle();
    }

    /* ---------- a command with a hidden character ---------- */
    const hidden = await ask('hidden', 'a command with a hidden character');
    if (check(!!hidden, 'the turn asks to run a command with a character that turns the direction of the text', hidden)) {
      check(hidden.text === "echo 'ab«U+202E»cd' > bidi.txt" && !hidden.editable && hidden.tabIndex === 0 && hidden.attrs['aria-readonly'] === 'true' && !('contenteditable' in hidden.attrs),
        'the box shows the character as «U+202E» and takes the focus but no typing', { text: hidden.text, attrs: hidden.attrs, tabIndex: hidden.tabIndex });
      check(!!hidden.note && hidden.note.afterBox && hidden.note.text === 'This command has hidden characters, so it can’t be edited here. To change it, tell Claude what to do instead.'
        && sameColour(hidden.note.colour, hidden.tokens.read) && hidden.described[0] === hidden.note.text,
        'a line under the box says why it cannot be changed, in the read ink, and describes the box first', { note: hidden.note, described: hidden.described });
      await box.focus();
      await page.keyboard.press(KEYS.selectAll);
      const all = await f.evaluate(() => getSelection().toString());
      check(all === "echo 'ab«U+202E»cd' > bidi.txt", `${KEYS.selectAll} in the box selects its text`, all);
      await shot('claude-command-edit-04-hidden', { features: ['claude-command-edit'], part: EDITOR,
        expect: 'The card "Allow this bash command?" with the command "echo \'ab«U+202E»cd\' > bidi.txt" in its box, its text selected, the box ringed in blue. Right under the box the sentence "This command has hidden characters, so it can’t be edited here. To change it, tell Claude what to do instead." in the card\'s text colour, then "Write a line to a file and print it" in grey, then the answers. In the box the command reads left to right as written, no letters reversed, and there is no caret in it.' });
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').click();
      await idle();
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readEdit, readRow, keysOf };
