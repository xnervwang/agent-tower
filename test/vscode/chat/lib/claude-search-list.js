// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of the files a Claude Code Grep or Glob found, which its count at the row's right folds under the row, as
 * the Claude Code panel's new look draws it (chat/media/claude-search-count.js, claude-search-count.css), for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-search-list.js):
 *   the counts      "3 files" and "9 files" of two Globs and "2 files" of a Grep's list of files are buttons named by
 *                   their words, not expanded, with the caret after them in the quiet ink and no underline at rest; the
 *                   row's head is no button then. A Grep's "3 lines" stays the link that opens "Grep output".
 *   open            a click on "3 files" opens the row on the list, the count expanded: a row for each file, its name in
 *                   the link colour, then 7px on its folder in the quiet ink, at 12/13 of the chat's size, each row 1.6
 *                   times that high; no input box; Open in editor 11px in from the box's right edge
 *   ways in         a click on a name opens that file; Open in editor opens "Glob output", the whole result; Enter on
 *                   the count folds the row again
 *   more            "9 files" shows six, then "3 more files", which shows the rest and turns into Show less
 *   themes          the same colours in Dark 2026 and Light 2026, as the page's variables resolve them there
 * Sizes may be NEAR apart. The channel setting and the theme are put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { LIST } = require('../helper/stand-in-turns/claude-search-list');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-search-list] List the tests and the books.';
const NEAR = 0.5;

/* In the page: the search rows, their counts and, for an open one, its list, with the page's variables as the log
   resolves them. */
function readList() {
  const log = document.getElementById('log');
  const probe = (prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); log.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const s = (e) => getComputedStyle(e);
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  const dark = document.body.classList.contains('vscode-dark');
  const rows = [...log.querySelectorAll('.tool[data-tool="Grep"], .tool[data-tool="Glob"]')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const st = head.querySelector(':scope > .tool-state');
    const caret = st.querySelector('svg');
    const body = r.querySelector(':scope > .tool-body');
    const out = body.querySelector(':scope > .tool-out');
    const shown = r.classList.contains('open') && body.offsetHeight > 0;
    const files = shown ? [...out.querySelectorAll('.search-file')].filter((x) => x.offsetHeight > 0).map((x) => {
      const n = x.querySelector('.search-name');
      const p = x.querySelector('.search-place');
      return { name: n.textContent, link: n.tagName === 'A', path: n.getAttribute('data-path') || '', color: s(n).color, size: parseFloat(s(n).fontSize), height: box(x).height,
        place: p ? { text: p.textContent, color: s(p).color, gap: box(p).left - (box(n).right - parseFloat(s(n).paddingRight)) } : null };
    }) : [];
    const open = out.querySelector('.out-open');
    const more = out.querySelector('.search-more');
    return { tool: r.dataset.tool, words: st.textContent, role: st.getAttribute('role'), label: st.getAttribute('aria-label'), expanded: st.getAttribute('aria-expanded'),
      opens: st.dataset.opens || '', hint: st.getAttribute('aria-description'), deco: s(st).textDecorationColor, color: s(st).color,
      caret: caret ? { stroke: s(caret).stroke, shown: caret.getBoundingClientRect().width > 0 } : null, headButton: head.getAttribute('role'), open: shown,
      inShown: shown && !body.querySelector(':scope > .tool-in').hidden, files,
      box: shown ? { ...box(body), bg: s(body).backgroundColor, edge: s(body).borderTopColor } : null,
      openInEditor: shown && open && !open.hidden ? { ...box(open), text: open.textContent } : null,
      more: shown && more && !more.hidden ? { text: more.textContent, less: more.classList.contains('less') } : null };
  });
  return { rows, theme: document.body.className, status: document.body.dataset.status || '', quiet: probe('color', 'var(--cc-quiet)'),
    link: probe('color', dark ? 'rgb(from color-mix(in srgb, var(--vscode-textLink-foreground), var(--cc-lift)) r g b / calc(alpha * 2))' : 'var(--vscode-textLink-foreground)'),
    size: parseFloat(probe('font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)')), well: probe('background-color', 'var(--cc-well)'), edge: probe('color', 'var(--cc-well-border)') };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (idOf) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', idOf);
  const work = path.join(root, 'claude-search-list');
  fs.mkdirSync(work, { recursive: true });
  const log = path.join(work, 'stand-in.jsonl');
  const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  const editorText = () => call('return vscode.window.visibleTextEditors.map((e) => e.document.getText());');
  const closeTabs = (re) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => new RegExp(arg).test(x.label)); await vscode.window.tabGroups.close(t); return t.length;`, re).catch(() => 0);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in lists', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '' } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Dark 2026');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-search-list]'))), 'the message goes to the stand-in program', sentIn(log));
    const read = () => f.evaluate(readList);
    const drawn = (kind, test = () => true) => until(async () => { const x = await read(); return x.theme.split(/\s+/).includes(kind) && x.status === 'idle' && x.rows.length === 4 && test(x) ? x : null; }, 30000, 200);
    const row = (x, words) => x.rows.find((r) => r.words === words);

    // SL1. The counts of files are buttons that fold a list, named by their words; "3 lines" still opens its result.
    await pointerAway(page, f, until);
    const dark = await drawn('vscode-dark');
    if (!check(!!dark, 'the turn ends with its two Globs and two Greps drawn', dark || await read())) return;
    check(JSON.stringify(dark.rows.map((r) => [r.tool, r.words])) === JSON.stringify([['Glob', '3 files'], ['Glob', '9 files'], ['Grep', '2 files'], ['Grep', '3 lines']]),
      'the rows end in "3 files", "9 files", "2 files" and "3 lines"', dark.rows.map((r) => [r.tool, r.words]));
    for (const w of ['3 files', '9 files', '2 files']) {
      const r = row(dark, w);
      check(!!r && r.role === 'button' && r.label === w && r.expanded === 'false' && !r.opens && !r.hint && r.headButton === null,
        `"${w}" is a button named "${w}" that folds the row, not expanded, and the row's head is no button`, r);
      check(!!r && !!r.caret && r.caret.shown && r.caret.stroke === dark.quiet && r.color === dark.quiet && r.deco === 'rgba(0, 0, 0, 0)',
        `"${w}" in the quiet ink with the caret after it, no underline at rest`, { r, quiet: dark.quiet });
    }
    const lines = row(dark, '3 lines');
    check(!!lines && lines.opens === 'output' && lines.role === 'button' && !lines.caret && lines.expanded === null, '"3 lines" is still the button that opens the result, with no caret', lines);

    // SL2. A click on "3 files" opens the row on the list of the files.
    await f.locator('#log .tool[data-tool="Glob"] > .tool-head > .tool-state').first().click();
    const opened = await drawn('vscode-dark', (x) => row(x, '3 files').open && row(x, '3 files').files.length === 3);
    if (!check(!!opened, 'a click on "3 files" opens the row on its three files', opened || await read())) return;
    const three = row(opened, '3 files');
    check(three.expanded === 'true' && !three.inShown, 'the count is expanded and the row shows no input box', three);
    const want = LIST.three.map((p) => ({ name: path.posix.basename(p), place: path.posix.dirname(p) }));
    check(JSON.stringify(three.files.map((x) => [x.name, x.place && x.place.text])) === JSON.stringify(want.map((x) => [x.name, x.place])),
      'each file\'s row names the file, then its folder as the program wrote it', three.files);
    check(three.files.every((x) => x.link && x.color === opened.link && near(x.size, opened.size) && near(x.height, Math.round(opened.size * 1.6))),
      'each name is a link in the link colour at 12/13 of the chat\'s size, each row 1.6 times that high', { files: three.files, link: opened.link, size: opened.size });
    check(three.files.every((x) => x.place && x.place.color === opened.quiet && near(x.place.gap, 7)), 'each folder in the quiet ink, 7px after the name\'s words', { files: three.files, quiet: opened.quiet });
    check(three.box.bg === opened.well && three.box.edge === opened.edge, 'the box on the page\'s well, in a call\'s edge', { box: three.box, well: opened.well, edge: opened.edge });
    check(!!three.openInEditor && three.openInEditor.text === 'Open in editor' && near(three.box.right - three.openInEditor.right, 11),
      'Open in editor under the list, 11px in from the box\'s right edge', { open: three.openInEditor, box: three.box });
    check(!three.more, 'three files need no button for the rest', three.more);
    await pointerAway(page, f, until);
    await shot('claude-search-list-01-dark', { features: ['claude-search-list'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026: \'Glob "shelf/tests/*"\' ending in "3 files" with a caret pointing down at the right, and under it a box listing "test_a.py shelf/tests", "test_b.py shelf/tests" and "README.md shelf", each name in the link colour and its folder grey, with "Open in editor" underlined at the box\'s lower right; then \'Glob "shelf/books/*.py"\' ending in "9 files ›", \'Grep "def total"\' ending in "2 files ›" and \'Grep "def total"\' ending in "3 lines" underlined. Not: an IN or OUT box with the pattern or the paths in a monospaced font, nor "3 files" underlined.' });

    // SL3. A click on a name opens the file; Open in editor opens "Glob output", the whole result.
    await f.locator('#log .tool[data-tool="Glob"] a.search-name').first().click();
    const fileOpen = await until(async () => ((await tabs()) || []).find((l) => l.trim() === 'test_a.py') || null, 15000, 200);
    check(!!fileOpen, 'a click on "test_a.py" opens that file in a tab of its own', { tabs: await tabs() });
    await closeTabs('^test_a\\.py');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');
    await f.locator('#log .tool[data-tool="Glob"] .out-open').first().click();
    const globOpen = await until(async () => ((await tabs()) || []).some((l) => l.trim() === 'Glob output') && ((await editorText()) || []).includes(LIST.three.join('\n')) || null, 15000, 200);
    check(!!globOpen, 'Open in editor opens a tab labelled "Glob output" holding the Glob\'s whole result', { tabs: await tabs(), texts: await editorText() });
    await closeTabs('^Glob output');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');

    // SL4. Enter on the count folds the row again.
    await f.locator('#log .tool[data-tool="Glob"] > .tool-head > .tool-state').first().focus();
    await page.keyboard.press('Enter');
    const shut = await drawn('vscode-dark', (x) => !row(x, '3 files').open && row(x, '3 files').expanded === 'false');
    check(!!shut, 'Enter on "3 files" folds the row, the count no longer expanded', shut ? row(shut, '3 files') : row(await read(), '3 files'));

    // SL5. "9 files" shows six, then "3 more files", which shows the rest and turns into Show less.
    await f.locator('#log .tool[data-tool="Glob"] > .tool-head > .tool-state').nth(1).click();
    const nine = await drawn('vscode-dark', (x) => row(x, '9 files').open && !!row(x, '9 files').more);
    check(!!nine && row(nine, '9 files').files.length === 6 && row(nine, '9 files').more.text === '3 more files' && !row(nine, '9 files').more.less,
      '"9 files" opens on six files with "3 more files" under them', nine ? row(nine, '9 files') : row(await read(), '9 files'));
    await f.locator('#log .tool[data-tool="Glob"] .search-more:not([hidden])').first().click();
    const all = await drawn('vscode-dark', (x) => row(x, '9 files').files.length === 9);
    check(!!all && row(all, '9 files').more.text === 'Show less' && row(all, '9 files').more.less, '"3 more files" shows all nine and turns into Show less', all ? row(all, '9 files') : row(await read(), '9 files'));
    await f.locator('#log .tool[data-tool="Glob"] .search-more:not([hidden])').first().click();
    const back = await drawn('vscode-dark', (x) => row(x, '9 files').files.length === 6);
    check(!!back && row(back, '9 files').more.text === '3 more files', 'Show less folds the rest again', back ? row(back, '9 files') : row(await read(), '9 files'));

    // SL6. The same colours in Light 2026.
    await pointerAway(page, f, until);
    await theme('Light 2026');
    const light = await drawn('vscode-light', (x) => row(x, '9 files').open);
    if (check(!!light, '(Light 2026) the rows are drawn again, "9 files" open', light || await read())) {
      const n = row(light, '9 files');
      check(['3 files', '9 files', '2 files'].every((w) => row(light, w).color === light.quiet && row(light, w).caret.stroke === light.quiet), '(Light 2026) the counts and their carets in the quiet ink', light.rows);
      check(n.files.every((x) => x.color === light.link && x.place.color === light.quiet), '(Light 2026) the names in the link colour, the folders in the quiet ink', { files: n.files, link: light.link, quiet: light.quiet });
      check(n.box.bg === light.well && n.box.edge === light.edge, '(Light 2026) the box on the page\'s well, in a call\'s edge', { box: n.box, well: light.well, edge: light.edge });
      await shot('claude-search-list-02-light', { features: ['claude-search-list'], part: EDITOR,
        expect: 'The same rows in Light 2026, \'Glob "shelf/books/*.py"\' open: "9 files" with its caret pointing down, a box listing vol1.py to vol6.py each with "shelf/books" grey after it, then "3 more files" with a caret pointing down at the left and "Open in editor" at the right under them. Not: the names in black, the folders in the link colour, nor all nine files shown.' });
    }
  } finally {
    await closeTabs('^(Glob output|Grep output|test_a\\.py)');
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readList };
