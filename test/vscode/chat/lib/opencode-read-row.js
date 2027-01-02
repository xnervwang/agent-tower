// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode read's row that opens nothing, for test/vscode/chat/run.js, on the run's fake backend
 * (lib/opencode-turns.js), drawn as a Claude Code Read's row is (lib/claude-read-row.js; chat/media/claude-read-row.js,
 * claude-read-row.css), in Dark 2026 and Light 2026, for a read of part of a file, of the whole of it, of a range and
 * of a file that is not there:
 *   - a read of part of the file says at its right the lines it got ("lines 1-5"), a read of the whole file nothing;
 *   - the row's head is no button, not in the tab order, says nothing of being open or shut and has no hover title; the
 *     pointer over its words is the page's own, not the hand;
 *   - pointed at, it shows no arrow; a click on the call's name changes nothing;
 *   - neither what the call read nor its input is under it; the failed read shows only the program's words, in their
 *     box, opened once it failed;
 *   - its file's name is a link in the tab order: Tab from one read's name goes on to the next one's, its focus ring the
 *     page's (--at-focus-outline) on its own edge with a link's corners, the name underlined; Enter opens the file.
 * A bash call's row on the same page keeps its head a button with its arrow. The theme and the tab are put back as they
 * were.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const { readRows } = require('./claude-read-row');
const SP = require('./screen-px');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
const ROWS = '#log .tool[data-tool="read"]';
const FOLDER = 'oc-notes';
const SAMPLE = 'sample.txt';
const MISSING = 'missing.txt';
const SAMPLE_LINES = 40;
const DONE = 'Read the notes every way.';
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
const lineOf = (n) => `Line ${n} of the sample file, with some words to read.`;
const textOf = (count) => `${Array.from({ length: count }, (_, i) => lineOf(i + 1)).join('\n')}\n`;
/* Lines `from` to `to` of SAMPLE as OpenCode's read gives them to the model. */
const numbered = (file, from, to) => `<file>\n${Array.from({ length: to - from + 1 }, (_, i) => `${String(from + i).padStart(5, '0')}| ${lineOf(from + i)}`).join('\n')}\n</file>`;
/* Each read: its file under FOLDER, its input past the file's path, the lines it gives [first, last] or its error, and
   the words at its row's right: the lines a read of part of the file got, none for a whole one. */
const READS = Object.freeze([
  Object.freeze({ file: SAMPLE, input: { limit: 5 }, lines: [1, 5], end: 'lines 1-5' }),
  Object.freeze({ file: SAMPLE, input: {}, lines: [1, SAMPLE_LINES], end: '' }),
  Object.freeze({ file: SAMPLE, input: { offset: 10, limit: 4 }, lines: [11, 14], end: 'lines 11-14' }),
  Object.freeze({ file: MISSING, input: {}, error: (file) => `File not found: ${file}` }),
]);

/* Whether colours `a` and `b`, as getComputedStyle writes them (rgb(), or color(srgb …) for a colour the page mixed),
   are the same within one of a channel. */
function sameInk(a, b) {
  const of = (c) => {
    const s = String(c || '');
    let m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(s);
    if (m) return m.slice(1, 4).map((x) => Number(x) * 255);
    m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(s);
    return m ? m.slice(1, 4).map(Number) : null;
  };
  const x = of(a), y = of(b);
  return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 1);
}

/* The head of the bash row: its role, its place in the tab order and whether its arrow is drawn. */
function readBash() {
  const head = document.querySelector('#log .tool[data-tool="bash"] > .tool-head');
  if (!head) return null;
  const chev = head.querySelector(':scope > .chev');
  return { role: head.getAttribute('role'), tabindex: head.getAttribute('tabindex'), arrow: !!chev && !chev.hidden && getComputedStyle(chev).display !== 'none',
    readRow: head.parentElement.classList.contains('read-row') };
}

/* t: { page, call, check, shot, until, folder } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  /* The size of one screen pixel in page pixels. A zoomed-out window, as on a macOS runner, draws the ring's 1px
     offset as one screen pixel, -1.44px at level -2 (lib/screen-px.js). */
  const PX = await SP.screenPx(page);
  const dir = path.join(folder, FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, SAMPLE), textOf(SAMPLE_LINES));
  fs.rmSync(path.join(dir, MISSING), { force: true });
  const sample = path.join(dir, SAMPLE);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const fileTabs = () => call(`const want = vscode.Uri.file(arg).fsPath.toLowerCase();
    return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === want).length;`, sample);
  const closeFile = () => call(`const want = vscode.Uri.file(arg).fsPath.toLowerCase();
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.toLowerCase() === want)); return true;`, sample).catch(() => false);
  const c = await oc.open(t);
  if (!c) return;
  try {
    const steps = [{ type: 'text', delta: 'I will read the notes one way after another.', replyId: 'msg_or_a' }];
    READS.forEach((r, i) => {
      const file = path.join(dir, r.file);
      steps.push({ type: 'toolCall', id: `or-${i + 1}`, name: 'read', input: { filePath: file, ...r.input }, replyId: 'msg_or_a' });
      steps.push(r.error ? { type: 'toolResult', id: `or-${i + 1}`, content: r.error(file), isError: true }
        : { type: 'toolResult', id: `or-${i + 1}`, content: numbered(file, r.lines[0], r.lines[1]), isError: false });
    });
    steps.push({ type: 'toolCall', id: 'or-sh', name: 'bash', input: { command: `ls ${FOLDER}`, description: 'List the notes' }, replyId: 'msg_or_b' },
      { type: 'toolResult', id: 'or-sh', content: SAMPLE, isError: false });
    await c.play(steps, DONE, 'Read the notes one way after another.');
    const ended = await c.ended(DONE);
    check(!!ended, `the turn of ${READS.length} reads and a command ends`, ended && ended.log.slice(-400));
    oc.drewCleanly(check, ended, 'the read rows');
    const near = (a, b) => Math.abs(parseFloat(a) - parseFloat(b)) <= NEAR;
    const rows = () => c.f.locator(ROWS);

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const read = () => c.f.evaluate(readRows, ROWS);
      const got = await until(async () => { const v = await read(); return v.theme === tag && v.rows.length === READS.length ? v : null; }, 20000, 300) || await read();
      if (!check(got.theme === tag && got.rows.length === READS.length, `${name}: the OpenCode page is in the theme, with a row for each of the ${READS.length} reads`, { theme: got.theme, rows: got.rows.length })) continue;

      for (const [i, w] of READS.entries()) {
        const what = `${name}: the OpenCode read of ${FOLDER}/${w.file} with ${JSON.stringify(w.input)}`;
        const before = got.rows[i];
        check(before.role === null && before.tabindex === null && before.expanded === null && before.title === null,
          `${what}: its head is no button, out of the tab order, neither open nor shut to a screen reader, with no hover title`, before);
        check(before.cursor === 'auto' && before.nameCursor === 'auto', `${what}: the pointer over its head is the page's own, not the hand`, { cursor: before.cursor, name: before.nameCursor });
        check(!before.input, `${what}: the call's input is not under it`, before);
        if (w.error) {
          check(before.open && before.body && !!before.output && before.output.includes('File not found'), `${what}: once failed it is open on the program's words in their box ("File not found: …")`, before);
        } else {
          check(!before.body && before.why === null, `${what}: nothing under it, neither what it read nor its input`, before);
          check(before.state === w.end, `${what}: at its right ${w.end ? `"${w.end}", the lines it got` : 'nothing, as it read the whole file'}`, { state: before.state });
        }
        check(before.link.role === 'link' && before.link.tabindex === '0', `${what}: its file's name is a link in the tab order`, before.link);

        /* Pointed at, then clicked on the call's name. */
        const head = rows().nth(i).locator(':scope > .tool-head');
        await head.locator('.tool-name').hover();
        const hovered = (await read()).rows[i];
        check(!hovered.arrow && hovered.arrowBefore === 'none', `${what}: pointed at, it shows no arrow`, hovered);
        await head.locator('.tool-name').click();
        const clicked = (await read()).rows[i];
        check(clicked.open === before.open && clicked.body === before.body && clicked.input === before.input && clicked.output === before.output && near(clicked.height, before.height),
          `${what}: a click on its name changes nothing`, { before, clicked });
      }
      const bash = await c.f.evaluate(readBash);
      check(!!bash && bash.role === 'button' && bash.tabindex === '0' && bash.arrow && !bash.readRow, `${name}: the bash call's row on the same page keeps its head a button with its arrow`, bash);

      /* The keyboard: the first read's name takes the focus, Tab goes on to the next read's name. */
      await rows().nth(0).locator(':scope > .tool-head .tool-summary').evaluate((e) => e.focus());
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const focused = await read();
      const ring = focused.rows[0].link;
      check(ring.focused && ring.visible, `${name}: Tab comes to the first read's file name`, ring);
      check(ring.outline.color === focused.ring.color && ring.outline.width === focused.ring.width && ring.outline.style === focused.ring.style
        && SP.isEdge(-parseFloat(ring.outline.offset), 1, PX) && ring.radius === '4px' && ring.deco === 'underline' && sameInk(ring.color, focused.link),
      `${name}: the name's ring is the page's focus ring (${focused.ring.width} ${focused.ring.style}) on its own edge with 4px corners, the name underlined in the links' ink`, { ring, page: focused.ring, link: focused.link });
      await rows().nth(1).locator(':scope > .tool-head .tool-name').hover();
      const opts = { features: ['opencode-read-row'], part: oc.EDITOR,
        expect: `An OpenCode conversation in ${name}. In the log, under the message "Read the notes one way after another." (its last line, the turn it plays, folded under Show more) and "I will read the notes one way after another.", four read rows of files in "${FOLDER}": the first, of sample.txt, its file name "sample.txt" in a thin blue focus ring with small round corners and underlined, "lines 1-5" at its right; the second of sample.txt with nothing at its right; the third of sample.txt with "lines 11-14" at its right; the fourth, of missing.txt, with a box under it of the words "File not found: …/${FOLDER}/${MISSING}"; then a bash row "ls ${FOLDER}" and the reply "${DONE}". The pointer is over the second row. Not: an arrow at the right of a read row; a box with "IN" or the input of a call; the lines of sample.txt under a read row.` };
      if (tag === 'dark') await shot('opencode-read-row-01-dark', opts);
      else await shot('opencode-read-row-02-light', opts);
      await page.keyboard.press('Tab');
      const next = await read();
      check(next.rows[1].link.focused, `${name}: Tab from it goes on to the second read's file name, past the row's head`, next.rows.map((r) => r.link.focused));
      /* Last, as the file opens beside the conversation with the focus. */
      if (tag === THEMES[THEMES.length - 1][1]) {
        await closeFile();
        await page.keyboard.press('Enter');
        const opened = await until(async () => ((await fileTabs()) > 0 ? true : null), 15000, 200);
        check(!!opened, `${name}: Enter on the second read's file name opens ${FOLDER}/${SAMPLE} in an editor`, await fileTabs());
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

module.exports = { run };
