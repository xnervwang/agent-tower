// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page's rows open a call's result or its file, as the Claude Code panel's new look does,
 * for test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/claude-call-entries.js):
 *   a Grep or a Glob   its count at the row's right ("3 lines", "2 files", "4 files") in the quiet ink, underlined in
 *                      its colour at 75%, a button a screen reader is told opens the full text; a click on it, or Enter
 *                      on it, opens "Grep output" or "Glob output" in an editor, the call's whole result
 *   a NotebookEdit     "Edit notebook cell", then "calc.ipynb:c1" as a link, ":c1" in the quiet ink, and its folder; a
 *                      click opens the notebook; under the row the cell's new source numbered, "1  x = 2", "1 line" at
 *                      the row's right, and no box showing the call's input or the program's sentence about the edit;
 *                      an edit of a notebook that is not there still has the name as a link, says Failed and shows the
 *                      program's words above the source; "1 line" and Failed are each a button with the caret after
 *                      it that folds the source, open, named "1 line, diff" and "Failed, diff"; Open in editor on the
 *                      edited cell's row opens its source in a tab labelled "Notebook cell"
 *   a background Bash  "Started in the background" in its box, its task's id its hover and not written, and Show output
 *                      at the right of the line, named after the command's description, which opens the agent map on
 *                      the task's details; once the command ends Show output is hidden in its room
 *   themes             the same in Dark 2026 and Light 2026
 * Colours are compared with the page's own variables as the page resolves them. The channel setting and the theme are
 * put back.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { programFolder } = require('./windows-text');
const { ENTRIES, searches } = require('../helper/stand-in-turns/claude-call-entries');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-call-entries] Search the books and serve them.';
const HINT = 'Press Enter to open the full text in an editor tab';

/* In the page: the rows of the turn, their parts and how they are drawn, with the page's variables as the log resolves
   them. */
function readEntries() {
  const log = document.getElementById('log');
  const probe = (prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); log.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const s = (e) => getComputedStyle(e);
  const mix = (c) => probe('color', `color-mix(in srgb, ${c} 75%, transparent)`);
  const look = (e) => (e ? { color: s(e).color, deco: s(e).textDecorationLine, decoColor: s(e).textDecorationColor, offset: s(e).textUnderlineOffset, cursor: s(e).cursor, mixed: mix(s(e).color) } : null);
  const counts = [...log.querySelectorAll('.tool[data-tool="Grep"], .tool[data-tool="Glob"]')].map((r) => {
    const st = r.querySelector(':scope > .tool-head > .tool-state');
    return { tool: r.dataset.tool, text: st ? st.textContent : '', role: st && st.getAttribute('role'), hint: st && st.getAttribute('aria-description'), tab: st && st.getAttribute('tabindex'),
      opens: st && st.dataset.opens, ...look(st) };
  });
  const nb = [...log.querySelectorAll('.tool[data-tool="NotebookEdit"]')].pop();
  const sum = nb && nb.querySelector('.tool-summary');
  const cell = sum && sum.querySelector('.tool-cell');
  const notebook = nb && { name: nb.querySelector('.tool-name').textContent, words: sum.textContent, linked: sum.classList.contains('file-link'), path: sum.dataset.path || '',
    color: s(sum).color, cell: cell && { text: cell.textContent, color: s(cell).color }, title: sum.getAttribute('title'), folder: !nb.querySelector('.tool-dir') || nb.querySelector('.tool-dir').hidden ? '' : nb.querySelector('.tool-dir').textContent };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const notebooks = [...log.querySelectorAll('.tool[data-tool="NotebookEdit"]')].map((r) => {
    const out = r.querySelector('.tool-out');
    const st = r.querySelector(':scope > .tool-head > .tool-state');
    const caret = st && st.querySelector(':scope > .ended-caret');
    const fold = st && st.classList.contains('ended-fold') ? { label: st.getAttribute('aria-label'), expanded: st.getAttribute('aria-expanded'), role: st.getAttribute('role'),
      caret: !!caret && caret.getClientRects().length > 0 } : null;
    return { words: r.querySelector('.tool-summary').textContent, linked: r.querySelector('.tool-summary').classList.contains('file-link'), state: st ? st.textContent : '', fold,
      diffShown: shown(r.querySelector('.tool-diff')), inShown: shown(r.querySelector('.tool-in')), out: shown(out) ? out.textContent : '',
      open: r.querySelector('.tool-open-diff') ? { hidden: r.querySelector('.tool-open-diff').hidden, label: r.querySelector('.tool-open-diff').getAttribute('aria-label') } : null,
      lines: [...r.querySelectorAll('.tool-diff .diff-row')].filter(shown).map((x) => [x.querySelector('.diff-n') ? x.querySelector('.diff-n').textContent : '', x.querySelector('.diff-text') ? x.querySelector('.diff-text').textContent : '']) };
  });
  const bg = [...log.querySelectorAll('.tool[data-tool="Bash"]')].pop();
  const pre = bg && bg.querySelector('.tool-out.started-line pre');
  const seen = (n) => (n.nodeType === 3 ? n.data : n.hidden || n.matches('.notice-said, [data-output-link]') ? '' : [...n.childNodes].map(seen).join(''));
  const link = pre && pre.querySelector(':scope > [data-output-link]');
  const a = link && link.querySelector('a');
  const words = pre && pre.querySelector('.opens-said');
  const said = pre && pre.querySelector('.notice-said');
  const background = pre && { line: [...pre.childNodes].map(seen).join(''), wordsTitle: words && words.title, said: said ? said.textContent : '', saidWidth: said ? said.getBoundingClientRect().width : -1,
    link: link && { state: link.getAttribute('data-output-link'), visibility: s(link).visibility, w: link.getBoundingClientRect().width, a: a && { text: a.textContent, label: a.getAttribute('aria-label'), ...look(a) } } };
  return { counts, notebook, notebooks, background, quiet: probe('color', 'var(--cc-quiet)'), primary: probe('color', 'var(--cc-primary)'), link: probe('color', 'var(--vscode-textLink-foreground)'),
    status: document.body.dataset.status || '', theme: document.body.className };
}

/* In the page: the agent map as it shows now. */
function readMap() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  return { open: !!bg && !bg.hidden && bg.open, title: dlg ? text(dlg.querySelector('.map-top .map-title')) : '', detail: dlg ? text(dlg.querySelector('.map-task-detail')) : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (idOf) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', idOf);
  const gates = path.join(root, 'claude-call-entries-gates');
  fs.mkdirSync(gates, { recursive: true });
  const log = path.join(gates, 'stand-in.jsonl');
  const tabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  const editorText = () => call('return vscode.window.visibleTextEditors.map((e) => e.document.getText());');
  const closeTabs = (re) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => new RegExp(arg).test(x.label)); await vscode.window.tabGroups.close(t); return t.length;`, re).catch(() => 0);
  /* The results as the program gives them, its paths in the folder it works in (windows-text.js programFolder). */
  const want = searches(`${programFolder(folder)}/${ENTRIES.folder}`);
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in entries', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '', T7_BG_GATES: gates } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await theme('Dark 2026');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-call-entries]'))), 'the message goes to the stand-in program', sentIn(log));
    const read = () => f.evaluate(readEntries);
    /* The rows drawn in theme `kind`, the turn ended, the notebook linked and the command's Show output live. */
    const drawn = (kind) => until(async () => {
      const x = await read();
      return x.theme.split(/\s+/).includes(kind) && x.status === 'idle' && x.counts.length === 3 && x.notebook && x.notebook.linked && x.background && x.background.link && x.background.link.state === '' ? x : null;
    }, 30000, 200);

    // CE1. A Grep's and a Glob's count: the panel's words at the row's right, a button in the quiet ink underlined at 75%.
    await pointerAway(page, f, until);
    const dark = await drawn('vscode-dark');
    if (!check(!!dark, 'the turn ends with its Grep, Glob, NotebookEdit and background Bash rows drawn', dark || await read())) return;
    check(JSON.stringify(dark.counts.map((r) => [r.tool, r.text])) === JSON.stringify([['Grep', want.lines.words], ['Grep', want.files.words], ['Glob', want.glob.words]]),
      'the rows end in "3 lines", "2 files" and "4 files"', dark.counts);
    for (const r of dark.counts) {
      check(r.role === 'button' && r.hint === HINT && r.tab === '0' && r.opens === 'output', `${r.tool} "${r.text}" is a button that says Enter opens the full text, and Tab reaches it`, r);
      check(r.color === dark.quiet && r.deco === 'underline' && r.decoColor === r.mixed && (r.offset === 'auto' || parseFloat(r.offset) >= 0) && r.cursor === 'pointer',
        `${r.tool} "${r.text}" is in the quiet ink, underlined under its words (not through them) in its colour at 75%`, { r, quiet: dark.quiet });
    }

    // CE2. A click on "3 lines" opens "Grep output", the call's whole result; Enter on "4 files" opens "Glob output".
    await f.locator('#log .tool[data-tool="Grep"] > .tool-head > .tool-state').first().click();
    const grepOpen = await until(async () => ((await tabs()) || []).some((l) => l.trim() === 'Grep output') && ((await editorText()) || []).includes(want.lines.text) || null, 15000, 200);
    check(!!grepOpen, 'a click on "3 lines" opens a tab labelled "Grep output" alone, holding the Grep\'s whole result', { tabs: await tabs(), texts: await editorText(), want: want.lines.text });
    const stillOne = (await read()).counts[0];
    check(stillOne.text === want.lines.words, 'the row is as it was', stillOne);
    await closeTabs('^Grep output');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');
    await f.locator('#log .tool[data-tool="Glob"] > .tool-head > .tool-state').last().focus();
    await page.keyboard.press('Enter');
    const globOpen = await until(async () => ((await tabs()) || []).some((l) => l.trim() === 'Glob output') && ((await editorText()) || []).includes(want.glob.text) || null, 15000, 200);
    check(!!globOpen, 'Enter on "4 files" opens a tab labelled "Glob output" alone, holding the Glob\'s whole result', { tabs: await tabs(), texts: await editorText(), want: want.glob.text });
    await closeTabs('^Glob output');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');

    // CE3. A NotebookEdit: "Edit notebook cell", "calc.ipynb:c1" a link, ":c1" in the quiet ink, no folder; a click opens the notebook.
    const nb = dark.notebook;
    check(nb.name === 'Edit notebook cell' && nb.words === `calc.ipynb:${ENTRIES.cell}` && nb.folder === ENTRIES.folder, 'the NotebookEdit row reads "Edit notebook cell calc.ipynb:c1", then its folder', nb);
    check(nb.linked && nb.path.replace(/\\/g, '/').endsWith(ENTRIES.notebook) && nb.title === '', 'its words are a link to the notebook, with no hover', nb);
    check(!!nb.cell && nb.cell.text === `:${ENTRIES.cell}` && nb.cell.color === dark.quiet && nb.color !== dark.quiet, 'the cell\'s id in the quiet ink, the notebook\'s name in the link\'s', { nb, quiet: dark.quiet });
    const [gone, edited] = dark.notebooks;
    check(dark.notebooks.length === 2 && edited.state === '1 line' && edited.diffShown && JSON.stringify(edited.lines) === JSON.stringify([['1', 'x = 2']]) && !edited.inShown && !edited.out,
      'under the row the cell\'s new source, "1  x = 2", "1 line" at its right, and no box of the call\'s input or of the program\'s sentence', dark.notebooks);
    check(!!gone && gone.words === `gone.ipynb:${ENTRIES.cell}` && gone.linked && gone.state === 'Failed' && gone.out.includes(ENTRIES.goneSaid) && gone.diffShown
      && JSON.stringify(gone.lines) === JSON.stringify([['1', ENTRIES.goneSource]]) && !gone.inShown,
      'an edit of a notebook that is not there still has its name as a link, says Failed and shows the program\'s words above the cell\'s source, with no box of the call\'s input', gone);
    const folds = (n, label) => !!n && !!n.fold && n.fold.role === 'button' && n.fold.label === label && n.fold.expanded === 'true' && n.fold.caret;
    check(folds(edited, '1 line, diff') && folds(gone, 'Failed, diff'),
      'each row\'s end, "1 line" and Failed, is a button with the caret after it that folds the cell\'s source, open, as the panel draws both', dark.notebooks);
    check(!!edited.open && !edited.open.hidden && edited.open.label === 'Open in editor', 'the row has Open in editor, as the panel\'s card of a cell', edited.open);
    await f.locator('#log .tool[data-tool="NotebookEdit"]').last().hover();
    await f.locator('#log .tool[data-tool="NotebookEdit"] .tool-open-diff').last().click();
    const cellOpen = await until(async () => ((await tabs()) || []).some((l) => l.trim() === 'Notebook cell') && ((await editorText()) || []).includes('x = 2') || null, 15000, 200);
    check(!!cellOpen, 'Open in editor opens the cell\'s new source in a tab labelled "Notebook cell"', { tabs: await tabs(), texts: await editorText() });
    await closeTabs('^Notebook cell');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');
    await pointerAway(page, f, until);
    await f.locator('#log .tool[data-tool="NotebookEdit"] .tool-summary').last().click();
    const nbOpen = await until(async () => ((await tabs()) || []).find((l) => /^calc\.ipynb\b/.test(l.trim())) || null, 15000, 200);
    check(!!nbOpen, 'a click on the link opens the notebook in a tab of its own', { tabs: await tabs() });
    await closeTabs('^calc\\.ipynb');
    await call('return vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup");');
    await pointerAway(page, f, until);

    // CE4. A background Bash: "Started in the background", its id its hover, Show output at the right in the quiet ink.
    const bg = (await drawn('vscode-dark')).background;
    check(bg.line === 'Started in the background', 'the command\'s box reads "Started in the background", not what the program said, nor the task\'s id', bg);
    check(bg.wordsTitle === `ID: ${ENTRIES.task}` && bg.said.trim().startsWith(`Command running in background with ID: ${ENTRIES.task}`) && bg.saidWidth <= 1,
      'the id is the words\' hover; what the program said is kept out of sight for a screen reader', bg);
    check(bg.link.visibility === 'visible' && bg.link.a.text === 'Show output' && bg.link.a.label === `Show output: ${ENTRIES.serve.description}`,
      'Show output at the right of the line, named "Show output: Serve the books folder"', bg.link);
    check(bg.link.a.color === dark.quiet && bg.link.a.deco === 'underline' && bg.link.a.decoColor === bg.link.a.mixed, 'in the quiet ink, underlined in its colour at 75%', { a: bg.link.a, quiet: dark.quiet });
    await shot('claude-call-entries-01-dark', { features: ['claude-call-entries'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026: rows "Grep \\"total\\" (in entries/books)" ending in "3 lines" and "2 files", "Glob \\"*\\" (in entries/books)" ending in "4 files", each count grey and underlined at the row\'s right; "Edit notebook cell gone.ipynb:c1 entries/books" with gone.ipynb in the link colour, "Failed" at its right, and under it a box with "Notebook file does not exist." above a numbered line "1 plot(sizes)"; "Edit notebook cell calc.ipynb:c1 entries/books" with calc.ipynb in the link colour, ":c1" and the folder grey, "1 line" at its right and under it a numbered line "1 x = 2"; "Bash  Serve the books folder" with a box holding "$ python3 -m http.server 8765" and under it "Started in the background" with "Show output" underlined at the right. Not: "Command running in background with ID" in the box, nor the task id b4wq7n2kx written, nor "NotebookEdit" as a row name, nor an IN box listing notebook_path, cell_id and new_source.' });

    // CE5. Show output opens the agent map on the task's details.
    await f.locator('#log .tool[data-tool="Bash"] [data-output-link] > a').last().click();
    const map = await until(async () => { const m = await f.evaluate(readMap); return m.open && m.title === ENTRIES.serve.description && /^Running\b/.test(m.detail) && m.detail.includes(ENTRIES.printed.trim()) ? m : null; }, 10000, 200);
    check(!!map, 'a click on Show output opens the agent map on the task\'s details: its title, Running and what it printed so far', map || await f.evaluate(readMap));
    await f.click('#background .map-close').catch(() => {});
    await until(async () => !(await f.evaluate(readMap)).open || null, 5000, 100);
    await pointerAway(page, f, until);

    // CE6. The same in Light 2026.
    await theme('Light 2026');
    const light = await drawn('vscode-light');
    if (check(!!light, '(Light 2026) the rows are drawn again', light || await read())) {
      check(light.counts.every((r) => r.color === light.quiet && r.deco === 'underline' && r.decoColor === r.mixed), '(Light 2026) the counts in the quiet ink, underlined at 75%', { counts: light.counts, quiet: light.quiet });
      check(!!light.notebook.cell && light.notebook.cell.color === light.quiet, '(Light 2026) the cell\'s id in the quiet ink', light.notebook);
      check(light.background.line === 'Started in the background' && light.background.link.a.color === light.quiet, '(Light 2026) the line, and Show output in the quiet ink', light.background);
      await shot('claude-call-entries-02-light', { features: ['claude-call-entries'], part: EDITOR,
        expect: 'The same rows in Light 2026: "3 lines", "2 files" and "4 files" grey and underlined at the rows\' right; "Edit notebook cell calc.ipynb:c1" with ":c1" grey; "Started in the background" with "Show output" underlined in grey at its right. Not: a count in black or in the link colour, nor the program\'s own sentence in the Bash box.' });
    }
    await theme('Dark 2026');
    await drawn('vscode-dark');

    // CE7. Once the command ends, Show output is hidden in its room.
    fs.writeFileSync(path.join(gates, ENTRIES.end), 'completed');
    const ended = await until(async () => { const x = await read(); return x.background && x.background.link && x.background.link.state === 'gone' ? x.background : null; }, 30000, 200);
    check(!!ended && ended.link.visibility === 'hidden' && ended.link.w > 0 && ended.link.a.label === null && ended.line === 'Started in the background',
      'once the command ends Show output is hidden, keeps its room and has no name; the words stay', ended || (await read()).background);
  } finally {
    await closeTabs('^(Grep output|Glob output|calc\\.ipynb|Notebook cell)');
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readEntries };
