// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code Read's row that opens nothing, for test/vscode/chat/run.js, on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-read-row.js), as the Claude Code panel's new look draws it
 * (chat/media/claude-read-row.js, claude-read-row.css), in Dark 2026, Light 2026 and Default High Contrast, for a Read of
 * part of a file, of the whole of it, of an empty file, of a file that is not there, of a range, of a file the program
 * cannot open and of a folder:
 *   - the row's head is no button, not in the tab order, says nothing of being open or shut and has no hover title; the
 *     pointer over its words is the page's own, not the hand;
 *   - pointed at, it shows no arrow, before its state words or anywhere else; a click on the call's name changes nothing;
 *   - neither what the call read nor its input is under it; a failed read shows only why: the panel's sentence with the
 *     program's words folded under it, which a click on the sentence shows, or those words in their box, with no OUT
 *     label but for a screen reader and, in high contrast, edged in the error colour; it says Failed at its right in a
 *     pill;
 *   - its file's name is a link in the tab order: Tab from one Read's name goes on to the next one's, its focus ring the
 *     page's (--at-focus-outline) on its own edge with a link's corners, the name underlined; Enter opens the file.
 * Each colour is compared with what the theme's variable gives on the page. The theme and the tab are put back as they
 * were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { rgba } = require('./claude-diff-sides');
const SP = require('./screen-px');
const { FOLDER, SAMPLE, SAMPLE_LINES, EMPTY, READS, textOf, DONE } = require('../helper/stand-in-turns/claude-read-row');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']];
const ROWS = '#log .tool.tl[data-tool="Read"]';
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* One screen pixel in the page's pixels, more than one where the window is zoomed out, where a 1px edge and the ring
   drawn 1px inside an edge are a whole number of screen pixels (screen-px.js). */
let PX = 1;
/* Two inks the same as resolved, whatever form the page gives each in: a link's ink mixed in srgb comes as
   color(srgb …), the theme's as rgb(…). Within a step of a channel. */
const sameInk = (a, b) => { const x = rgba(a), y = rgba(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 1 / 255 + 1e-6); };

/* The page's theme, the page's focus ring and links' ink, and for each Read row what its head says to a screen reader
   and the keyboard, how it is drawn, and what is in sight under it. */
function readRows(sel) {
  const probe = document.createElement('span');
  probe.style.outline = 'var(--at-focus-outline)';
  probe.style.color = 'var(--vscode-textLink-foreground)';
  document.body.append(probe);
  const ps = getComputedStyle(probe);
  const ring = { color: ps.outlineColor, width: ps.outlineWidth, style: ps.outlineStyle };
  const link = ps.color;
  probe.style.color = 'var(--cc-error-text)';
  const errorInk = getComputedStyle(probe).color;
  probe.remove();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const before = (e) => (e ? getComputedStyle(e, '::before').content : null);
  const cls = document.body.classList;
  const active = document.activeElement;
  return { theme: cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark', ring, link, errorInk,
    rows: [...document.querySelectorAll(sel)].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const name = head.querySelector(':scope .tool-summary');
      const chev = head.querySelector(':scope > .chev');
      const state = head.querySelector(':scope > .tool-state');
      const body = row.querySelector(':scope > .tool-body');
      const why = row.querySelector(':scope > .cn-why');
      const inBox = body && body.querySelector(':scope > .tool-in');
      const outBox = body && body.querySelector(':scope > .tool-out');
      const ns = getComputedStyle(name);
      return {
        height: Math.round(row.getBoundingClientRect().height * 100) / 100, open: row.classList.contains('open'),
        role: head.getAttribute('role'), tabindex: head.getAttribute('tabindex'), expanded: head.getAttribute('aria-expanded'), title: head.getAttribute('title'),
        cursor: getComputedStyle(head).cursor, nameCursor: getComputedStyle(head.querySelector('.tool-name')).cursor,
        arrow: shown(chev), arrowBefore: chev && shown(chev) ? before(chev) : 'none', stateBefore: before(state), state: state ? state.textContent : '',
        file: name.textContent, link: { role: name.getAttribute('role'), tabindex: name.getAttribute('tabindex'), focused: active === name,
          visible: name.matches(':focus-visible'), outline: { color: ns.outlineColor, width: ns.outlineWidth, style: ns.outlineStyle, offset: ns.outlineOffset },
          radius: ns.borderTopLeftRadius, height: name.getBoundingClientRect().height, deco: ns.textDecorationLine, color: ns.color },
        body: shown(body), input: shown(inBox), output: shown(outBox) ? outBox.textContent.replace(/\s+/g, ' ').trim() : null,
        label: (() => { const l = outBox && outBox.querySelector(':scope > .tool-row-label'); if (!l) return null; const r = l.getBoundingClientRect(); return { text: l.textContent, w: r.width, h: r.height }; })(),
        edge: body ? getComputedStyle(body).borderTopColor : null, pill: state ? getComputedStyle(state).borderTopLeftRadius !== '0px' && state.classList.contains('ef-word') : false,
        why: shown(why) ? why.textContent.trim() : null, whyOpen: why ? (why.querySelector('button') || { getAttribute: () => null }).getAttribute('aria-expanded') : null,
      };
    }) };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  PX = await SP.screenPx(page);
  const dir = path.join(folder, FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, SAMPLE), textOf(SAMPLE_LINES));
  fs.writeFileSync(path.join(dir, EMPTY), '');
  const sample = path.join(dir, SAMPLE);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* The editor tabs of file `arg`, by its path as VS Code writes it, a drive letter in any case. */
  const fileTabs = () => call(`const want = vscode.Uri.file(arg).fsPath.toLowerCase();
    return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === want).length;`, sample);
  const closeFile = () => call(`const want = vscode.Uri.file(arg).fsPath.toLowerCase();
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === want)); return true;`, sample).catch(() => false);
  const c = await common.open(t, 'read-row');
  if (!c) return;
  try {
    await c.send('[turn:claude-read-row]');
    const ended = await c.ended(DONE);
    check(!!ended, `the turn of ${READS.length} Reads ends`, ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the Read rows');
    const near = (a, b) => Math.abs(parseFloat(a) - parseFloat(b)) <= NEAR;
    const rows = () => c.f.locator(ROWS);

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const read = () => c.f.evaluate(readRows, ROWS);
      const got = await until(async () => { const v = await read(); return v.theme === tag && v.rows.length === READS.length ? v : null; }, 20000, 300) || await read();
      if (!check(got.theme === tag && got.rows.length === READS.length, `${name}: the page is in the theme, with a row for each of the ${READS.length} Reads`, { theme: got.theme, rows: got.rows.length })) continue;

      for (const [i, w] of READS.entries()) {
        const what = `${name}: the Read of ${w.file ? `${FOLDER}/${w.file}` : `the folder ${FOLDER}`} with ${JSON.stringify(w.input)}`;
        const before = got.rows[i];
        check(before.role === null && before.tabindex === null && before.expanded === null && before.title === null,
          `${what}: its head is no button, out of the tab order, neither open nor shut to a screen reader, with no hover title`, before);
        check(before.cursor === 'auto' && before.nameCursor === 'auto', `${what}: the pointer over its head is the page's own, not the hand`, { cursor: before.cursor, name: before.nameCursor });
        check(!before.input, `${what}: the call's input is not under it`, before);
        if (w.error) {
          check(before.open, `${what}: the page shows why it failed under it`, before);
          if (w.sentence) {
            check(before.why === w.sentence && before.whyOpen === 'false', `${what}: under it the panel's sentence "${w.sentence}", its words folded under it`, before);
            check(!before.body && before.output === null, `${what}: nothing else under it while the words are folded`, before);
          } else {
            check(before.why === null && before.body && !!before.output && before.output.includes(w.shows), `${what}: under it the program's words in their box ("${w.shows}…"), and no sentence`, before);
          }
        } else {
          check(!before.body && before.why === null, `${what}: nothing under it, neither what it read nor its input`, before);
        }
        const end = w.error ? 'Failed' : w.end;
        check(before.state === end && before.pill === !!w.error, `${what}: ${end ? `"${end}" at its right${w.error ? ', in a pill' : ''}` : 'no words at its right'}`, { state: before.state, pill: before.pill });
        if (w.error && before.output !== null) {
          check(!!before.label && before.label.w <= 1 && before.label.h <= 1, `${what}: the box of its words shows no OUT label, which is for a screen reader only`, before.label);
          if (tag === 'high-contrast') check(before.edge === got.errorInk, `${what}: in high contrast the box's edge is the error colour`, { edge: before.edge, error: got.errorInk });
        }
        check(before.link.role === 'link' && before.link.tabindex === '0', `${what}: its file's name is a link in the tab order`, before.link);

        /* Pointed at, then clicked on the call's name. */
        const head = rows().nth(i).locator(':scope > .tool-head');
        await head.locator('.tool-name').hover();
        const hovered = (await read()).rows[i];
        check(!hovered.arrow && hovered.arrowBefore === 'none' && hovered.stateBefore === 'none', `${what}: pointed at, it shows no arrow, before its words or anywhere else`, hovered);
        await head.locator('.tool-name').click();
        const clicked = (await read()).rows[i];
        check(clicked.open === before.open && clicked.body === before.body && clicked.input === before.input && clicked.output === before.output && near(clicked.height, before.height),
          `${what}: a click on its name changes nothing`, { before, clicked });
      }

      /* A failure's sentence shows the program's words under it, and only them, and folds them again. */
      const missing = READS.findIndex((w) => w.sentence);
      await rows().nth(missing).locator(':scope > .cn-why button').click();
      const unfolded = (await read()).rows[missing];
      check(unfolded.whyOpen === 'true' && !!unfolded.output && unfolded.output.includes(READS[missing].shows) && !unfolded.input,
        `${name}: a click on "${READS[missing].sentence}" shows the program's words under it, without the call's input`, unfolded);
      if (tag === 'dark') {
        await shot('claude-read-row-04-unfolded-dark', { features: ['claude-read-row'], part: common.EDITOR,
          expect: `A Claude Code conversation in ${name}, in its log seven Read rows of files in "${FOLDER}". On the fourth, "Read missing.txt", the line "${READS[missing].sentence}" under it with its arrow turned down, and under that a box of the program's words "File does not exist. Note: your current working directory is …". Not: a box with "IN" or the file's path as the call's input, on this row or on any other; any box under the first three Reads or the fifth.` });
      }
      await rows().nth(missing).locator(':scope > .cn-why button').click();
      const folded = (await read()).rows[missing];
      check(folded.whyOpen === 'false' && folded.output === null, `${name}: a second click folds them again`, folded);

      /* The keyboard: the first Read's name takes the focus, Tab goes on to the next Read's name. */
      await rows().nth(0).locator(':scope > .tool-head .tool-summary').evaluate((e) => e.focus());
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const focused = await read();
      const ring = focused.rows[0].link;
      check(ring.focused && ring.visible, `${name}: Tab comes to the first Read's file name`, ring);
      /* On its own edge: drawn inside the name's box, by no more than its own width, so that it neither runs over the
         words beside it nor into the name's words. */
      const offset = parseFloat(ring.outline.offset), radius = parseFloat(ring.radius);
      check(ring.outline.color === focused.ring.color && ring.outline.width === focused.ring.width && ring.outline.style === focused.ring.style
        && offset <= 0.02 && -offset <= parseFloat(ring.outline.width) + PX && radius > 0 && radius <= ring.height / 2 && ring.deco === 'underline' && sameInk(ring.color, focused.link),
      `${name}: the name's ring is the page's focus ring (${focused.ring.width} ${focused.ring.style}) on its own edge with round corners, the name underlined in the links' ink`, { ring, page: focused.ring, link: focused.link });
      /* Pointed at the second row while the first name has the focus, for the picture. */
      await rows().nth(1).locator(':scope > .tool-head .tool-name').hover();
      const opts = { features: ['claude-read-row'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log seven rows: "Read sample.txt ${FOLDER}" with "lines 1-5" at its right end, its file name "sample.txt" in a thin ${tag === 'high-contrast' ? 'orange' : 'blue'} focus ring with small round corners and underlined; "Read sample.txt ${FOLDER}" with nothing at its right; "Read empty.txt ${FOLDER}" with "Empty file" at its right; "Read missing.txt ${FOLDER}" with "Failed" in a small red pill at its right end and "The file doesn’t exist." and a small arrow pointing right under it; "Read sample.txt (lines 10-13) ${FOLDER}"; "Read locked.txt ${FOLDER}" with "Failed" in a red pill at its right end and a box under it of the words "EACCES: permission denied, open '…/${FOLDER}/locked.txt'" with no "OUT" in it${tag === 'high-contrast' ? ', the box edged in the error colour' : ''}; "Read ${FOLDER}" with "Failed" at its right and "This is a folder, not a file." and its arrow under it; then the reply "${DONE}". The pointer is over the second row. Not: an arrow at the right of any row or before "lines 1-5" or "Empty file"; a box with "IN" or the input of a call; the lines of sample.txt under a row.` };
      if (tag === 'dark') await shot('claude-read-row-01-dark', opts);
      else if (tag === 'light') await shot('claude-read-row-02-light', opts);
      else await shot('claude-read-row-03-high-contrast', opts);
      await page.keyboard.press('Tab');
      const next = await read();
      check(next.rows[1].link.focused, `${name}: Tab from it goes on to the second Read's file name, past the row's head`, next.rows.map((r) => r.link.focused));
      /* Last, as the file opens beside the conversation with the focus. */
      if (tag === THEMES[THEMES.length - 1][1]) {
        await closeFile();
        await page.keyboard.press('Enter');
        const opened = await until(async () => ((await fileTabs()) > 0 ? true : null), 15000, 200);
        check(!!opened, `${name}: Enter on the second Read's file name opens ${FOLDER}/${SAMPLE} in an editor`, await fileTabs());
        const after = (await read()).rows[1];
        check(!after.open && !after.body, `${name}: and leaves its row as it was`, after);
        await closeFile();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await closeFile();
    await c.close();
  }
}

module.exports = { run, readRows };
