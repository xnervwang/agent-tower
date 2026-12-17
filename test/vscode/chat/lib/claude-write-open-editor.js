// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open in editor on a Claude Code Write's row that shows its whole text, as the Claude Code panel's new look has it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-write-open.js;
 * chat/media/claude-write-open.js, claude-write-open.css, chat/src/host/write-text.js): the button at the row's right
 * is named Open in editor and draws a box with an arrow out of it, not Open diff's icon, while the request waits, once
 * declined, and on the row of a file the Write made; a click opens the text the Write writes in an editor tab of its own
 * titled "Write <file name>" and nothing else (src/host/open-content.js `named`), and no diff. The declined row's text,
 * longer than the row shows, has the same words under its lines, which stand in for the button there and open the text
 * too (claude-diff-fold.js opens); the icon is 16px, in the middle of the 24px button and in its ink, the ink of Open
 * diff's button on the row of a Write that replaced the file, in a dark, a light and a high contrast theme, on the made
 * file's row. That last row keeps Open diff, its icon and its diff. The theme is put back.
 */
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-write-open] Write the plan and the notes.';
const CONTENT_SCHEME = 'agent-tower-content';

/* The `nth` (0-based) row of a Write of `name`, marked for the mouse with data-wo-row (one row at a time): its state's
   words; whether the row is open and whether its call runs; its button's name, what it is called, its class, whether it is hidden, its opacity,
   ink and box; the icons in it that show, each with its tag, classes, box, ink and the lines it is drawn with; the head's
   box; the log's width. Null when there is no such row. */
function readRow([name, nth]) {
  for (const x of document.querySelectorAll('[data-wo-row]')) x.removeAttribute('data-wo-row');
  const tool = [...document.querySelectorAll('#log .tool')].filter((t) => { const h = t.querySelector('.tool-head'); return h && /Write/.test(h.textContent) && h.textContent.includes(name); })[nth];
  if (!tool) return null;
  tool.setAttribute('data-wo-row', '');
  const head = tool.querySelector('.tool-head');
  const b = head.querySelector(':scope > .tool-open-diff');
  const box = (n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const st = tool.querySelector('.tool-state');
  const lines = (i) => { const p = i.querySelector('path'); const c = p ? getComputedStyle(p) : null; return c ? { stroke: c.stroke, width: parseFloat(c.strokeWidth), cap: c.strokeLinecap, fill: c.fill } : null; };
  const icons = b ? [...b.children].filter((i) => getComputedStyle(i).display !== 'none').map((i) => ({ tag: i.tagName.toLowerCase(), cls: [...i.classList].join(' '), box: box(i), color: getComputedStyle(i).color, lines: lines(i) })) : [];
  return {
    state: st ? st.textContent.trim() : '', open: tool.classList.contains('open'), running: tool.classList.contains('state-running'), whole: !!tool.querySelector('.tool-diff .diff-rows.whole-file'),
    button: b ? { title: b.title, aria: b.getAttribute('aria-label') || '', text: b.classList.contains('opens-text'), hidden: b.hidden, opacity: getComputedStyle(b).opacity,
      color: getComputedStyle(b).color, box: box(b), hovered: head.matches(':hover'), display: getComputedStyle(b).display } : null,
    words: (() => { const w = tool.querySelector(':scope > .tool-body > .tool-diff > .diff-foot > .diff-foot-open'); return w ? { text: w.textContent, display: getComputedStyle(w).display } : null; })(),
    log: document.querySelector('#log') ? document.querySelector('#log').getBoundingClientRect().width : 0,
    icons, head: box(head), light: document.body.classList.contains('vscode-light'), contrast: document.body.classList.contains('vscode-high-contrast'),
  };
}

/* Scrolls the log so that the marked row is in its middle. */
function bringIn() {
  const tool = document.querySelector('[data-wo-row]');
  if (!tool) return false;
  tool.scrollIntoView({ block: 'center' });
  return true;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { PLAN, NEW, DONE } = C.turnOf('claude-write-open');
  C.putFiles(folder, { [PLAN.file]: PLAN.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  /* The editor tabs Open in editor opened: [{ label, text, language, active }]. */
  const textTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.scheme === ${JSON.stringify(CONTENT_SCHEME)})
    .map((x) => { const d = vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === x.input.uri.toString()); return { label: x.label, text: d ? d.getText() : null, language: d ? d.languageId : "", active: x.isActive }; });`);
  const closeTextTabs = () => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.scheme === ${JSON.stringify(CONTENT_SCHEME)})); return true;`);
  const conv = await C.open(t, { channel: 'Stand-in write open' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const rowOf = (name, nth) => f.evaluate(readRow, [name, nth]);
  /* The row with the mouse on its head, once its button shows; the mouse at the head's left, off the button. */
  const hovered = async (name, nth) => {
    const at = await rowOf(name, nth);
    if (!at) return null;
    /* The row brought in and the mouse put on its head again each time: the log lays its rows out again while the
       editors beside it open, and a row moved from under the mouse is no longer hovered. */
    const onIt = async () => {
      await f.evaluate(bringIn);
      await f.locator('[data-wo-row] > .tool-head').hover({ position: { x: 10, y: 8 }, timeout: 3000 }).catch(() => {});
      const x = await rowOf(name, nth);
      return x && x.button && x.button.hovered && x.button.opacity === '1' ? x : null;
    };
    return (await until(onIt, 15000, 300)) || rowOf(name, nth);
  };
  /* A click on the row's button, the mouse brought onto the row again first: the button takes the mouse only while its
     row is under it, and a row moves when the editors beside the conversation open or close. */
  const clickButton = async (name, nth) => {
    await hovered(name, nth);
    await f.click('[data-wo-row] > .tool-head > .tool-open-diff', { timeout: 5000 }).catch(() => {});
  };
  const away = () => pointerAway(t.page, f, until);
  /* The diff Open diff opens for a call of `name`, which VS Code names "<name> (Claude’s edit)"; not a request's. */
  const toolDiff = async (name) => ((await C.diffTabs(call)) || []).find((x) => x.label.startsWith(`${name} (`)) || null;
  /* The ink and box of Open in editor's icon, as the button's: 16px, in the middle of the 24px button, its lines in its ink. */
  const inksOf = (x) => !!x && !!x.button && x.icons.length === 1 && near(x.icons[0].box.w, 16) && near(x.icons[0].box.h, 16)
    && near(x.button.box.w, 24) && near(x.button.box.h, 24) && near(x.icons[0].box.x - x.button.box.x, 4) && near(x.icons[0].box.y - x.button.box.y, 4) && x.icons[0].color === x.button.color
    && !!x.icons[0].lines && x.icons[0].lines.stroke === x.button.color;
  /* Open in editor's own drawing: lines 1.25px wide with round ends, not filled. */
  const editorIcon = (x) => !!x && x.icons.length === 1 && x.icons[0].tag === 'svg' && /\bopen-text-icon\b/.test(x.icons[0].cls)
    && !!x.icons[0].lines && near(x.icons[0].lines.width, 1.25) && x.icons[0].lines.cap === 'round' && x.icons[0].lines.fill === 'none';
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const first = await cardWith((x) => x.label === 'Allow write to' && x.tool === 'plan.txt?');
    if (!check(!!first, 'the Write of plan.txt asks with its card', await f.evaluate(C.readCards))) return;

    // WOE1. While the request waits the row's button is Open in editor, whether or not it shows then.
    const waiting = await until(async () => { const x = await rowOf('plan.txt', 0); return x && x.whole && x.button && x.button.text ? x : null; }, 15000, 300) || await rowOf('plan.txt', 0);
    check(!!waiting && !!waiting.button && waiting.button.title === 'Open in editor' && waiting.button.aria === 'Open in editor' && waiting.button.text,
      'while its request waits the row of the Write, showing the text it writes, has Open in editor for its button, not Open diff', waiting && waiting.button);

    // WOE2. Declined: Open in editor is there, the words under the lines standing in for it, and opens the text the Write would have written.
    await answer(first.request, 'deny');
    const declined = await until(async () => { const x = await rowOf('plan.txt', 0); return x && x.state === 'Declined' ? x : null; }, 15000, 300) || await rowOf('plan.txt', 0);
    check(!!declined && declined.state === 'Declined' && declined.whole && !!declined.button && !declined.button.hidden && declined.button.title === 'Open in editor',
      'once declined the row still shows the text and has Open in editor, which Open diff was not there for', declined && { state: declined.state, whole: declined.whole, button: declined.button });
    /* Its text longer than the row shows: the words under its lines stand in for the button, as on the panel. */
    const pointed = await rowOf('plan.txt', 0);
    await f.evaluate(bringIn);
    await f.locator('[data-wo-row] > .tool-head').hover({ position: { x: 10, y: 8 } }).catch(() => {});
    const under = await until(async () => { const x = await rowOf('plan.txt', 0); return x && x.button && x.button.hovered ? x : null; }, 10000, 200) || pointed;
    check(!!under && !!under.words && !!under.button && under.words.text === 'Open in editor' && under.words.display !== 'none' && under.button.display === 'none',
      'with the mouse on the row its button gives way to the words "Open in editor" under its lines', under && { words: under.words, button: under.button });
    await shot('claude-write-open-01-declined-dark', { features: ['claude-write-open-editor'], part: C.EDITOR,
      expect: 'The row "Write plan.txt" marked Declined, open on its text with lines numbered from 1, the mouse on the row; under its lines "16 more lines" at the left and the words "Open in editor" underlined at the right; no icon at the row\'s right before "Declined". Not: the icon of two columns side by side, or "Open diff" under the lines.' });
    await f.click('[data-wo-row] > .tool-body > .tool-diff > .diff-foot > .diff-foot-open', { timeout: 5000 }).catch(() => {});
    const opened = await until(async () => { const tabs = await textTabs(); return (tabs || []).find((x) => /^Write plan\.txt\b/.test(x.label) && x.text === PLAN.after) || null; }, 15000, 300);
    check(!!opened && opened.active, 'a click opens the text the Write would have written in an editor tab of its own, in front, titled "Write plan.txt"', { opened, tabs: await textTabs() });
    check(!await toolDiff('plan.txt'), 'and no diff', await C.diffTabs(call));
    check(!!opened && opened.label.trimEnd() === 'Write plan.txt' && opened.language !== 'markdown',
      'the tab is labelled "Write plan.txt" and nothing else, as the panel\'s new look labels it, its text plain', opened && { label: opened.label, language: opened.language });
    await away();
    await shot('claude-write-open-02-editor', { features: ['claude-write-open-editor'], part: C.EDITOR,
      expect: 'An editor tab titled "Write plan.txt", nothing after the name, in front, holding twenty lines "step 01: item number 1" to "step 20: item number 20", line 10 reading "item number ten". Not: a diff with two sides, the file plan.txt itself, or letters in brackets after the name.' });
    await closeTextTabs();

    // WOE3. A file the Write made: Open in editor, with its icon, opening what it wrote.
    const second = await cardWith((x) => x.label === 'Allow write to' && x.tool === 'notes.md?');
    if (!check(!!second, 'the Write of notes.md asks with its card', await f.evaluate(C.readCards))) return;
    await answer(second.request, 'allowOnce');
    const made = await until(async () => { const x = await rowOf('notes.md', 0); return x && x.button && !x.button.hidden && !x.running && x.whole ? x : null; }, 15000, 300) || await rowOf('notes.md', 0);
    check(C.fileText(folder, NEW.file) === NEW.content, 'the Write made notes.md', C.fileText(folder, NEW.file));
    check(!!made && made.whole && !!made.button && made.button.title === 'Open in editor' && made.button.text, 'the row of the file it made shows its text and has Open in editor', made && { state: made.state, whole: made.whole, button: made.button });
    const dark = await hovered('notes.md', 0);
    check(!!dark && !!dark.button && dark.button.opacity === '1' && editorIcon(dark), 'with the mouse on the row the button shows a box with an arrow out of it, the only icon in it: not Open diff\'s', dark && { button: dark.button, icons: dark.icons });
    check(inksOf(dark), 'the icon is 16px, in the middle of the 24px button, in the button\'s ink', dark && { button: dark.button.box, color: dark.button.color, icons: dark.icons });
    // WOE4. A light and a high contrast theme: the icon in the button's ink there, on the made file's row.
    const themes = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const pick = (ui, re) => { const x = all.find((e) => e.uiTheme === ui && re.test(e.path || "")); return x ? (x.id || x.label) : null; };
      return { light: pick("vs", /light_modern|light_plus/), contrast: pick("hc-black", /hc_black/) };`);
    if (check(!!themes && !!themes.light && !!themes.contrast, 'VS Code has its light and its high contrast theme to pick', themes)) {
      for (const which of ['light', 'contrast']) {
        changedTheme = true;
        await setTheme(themes[which]);
        await away();
        await until(async () => { const v = await rowOf('notes.md', 0); return v && (which === 'light' ? v.light : v.contrast) ? v : null; }, 20000, 300);
        const x = await hovered('notes.md', 0);
        check(editorIcon(x) && inksOf(x) && x.button.color !== dark.button.color,
          `with the ${which} theme ${themes[which]} the icon is Open in editor's, 16px in the middle of the button, in that theme's ink for the button`, x && { color: x.button.color, icons: x.icons });
        if (which === 'light') {
          await shot('claude-write-open-03-light', { features: ['claude-write-open-editor'], part: C.EDITOR,
            expect: 'The window in a light theme. The row "Write notes.md" with the mouse on it, at its right a mid-grey square with an arrow out of its corner. Not: the two-column icon, or no icon.' });
        } else {
          await shot('claude-write-open-04-high-contrast', { features: ['claude-write-open-editor'], part: C.EDITOR,
            expect: 'The window in the high contrast theme, black. The row "Write notes.md" with the mouse on it, at its right a light square with an arrow out of its corner. Not: the two-column icon, or no icon.' });
        }
      }
      await setTheme(themeWas);
      changedTheme = false;
      await away();
      await until(async () => { const v = await rowOf('notes.md', 0); return v && !v.light && !v.contrast ? v : null; }, 20000, 300);
    }

    await clickButton('notes.md', 0);
    const openedNew = await until(async () => { const tabs = await textTabs(); return (tabs || []).find((x) => /^Write notes\.md\b/.test(x.label) && x.text === NEW.content) || null; }, 15000, 300);
    check(!!openedNew && openedNew.active, 'a click opens what it wrote in an editor tab titled "Write notes.md"', { openedNew, tabs: await textTabs() });
    check(!!openedNew && openedNew.label.trimEnd() === 'Write notes.md' && openedNew.language !== 'markdown',
      'the tab of the file it made is labelled "Write notes.md" alone, its text not taken for Markdown', openedNew && { label: openedNew.label, language: openedNew.language });
    await away();
    await closeTextTabs();

    // WOE5. A Write that replaced the file: its row shows the lines it changed and keeps Open diff.
    const third = await cardWith((x) => x.label === 'Allow write to' && x.tool === 'plan.txt?' && x.request !== first.request);
    if (!check(!!third, 'the second Write of plan.txt asks with its card', await f.evaluate(C.readCards))) return;
    await answer(third.request, 'allowOnce');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    /* The requests' diffs beside the conversation close once they are answered, and the conversation takes their room;
       the file opened beside it, as those diffs were, keeps the log under 700px wide, where the button is drawn at the
       row's end as on the rows above. */
    await until(async () => (((await C.diffTabs(call)) || []).some((x) => x.label.endsWith(C.CLAUDE_TAB)) ? null : true), 15000, 300);
    await call('await vscode.window.showTextDocument(vscode.Uri.file(arg), { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: true }); return true;', path.join(folder, PLAN.file));
    const narrow = await until(async () => { const x = await rowOf('plan.txt', 1); return x && x.log > 0 && x.log < 700 ? x : null; }, 15000, 300);
    check(!!narrow, 'with the file open beside it the log is under 700px wide', narrow && narrow.log);
    const replaced = await until(async () => { const x = await rowOf('plan.txt', 1); return x && !x.whole && x.button && !x.button.hidden ? x : null; }, 15000, 300) || await rowOf('plan.txt', 1);
    check(!!replaced && !replaced.whole && replaced.button.title === 'Open diff' && replaced.button.aria === 'Open diff' && !replaced.button.text,
      'the row of the Write that replaced the file, with the lines it changed, keeps Open diff', replaced && { whole: replaced.whole, button: replaced.button });
    const diffHover = await hovered('plan.txt', 1);
    check(!!diffHover && diffHover.icons.length === 1 && !/\bopen-text-icon\b/.test(diffHover.icons[0].cls) && diffHover.button.color === dark.button.color,
      "with Open diff's own icon, the only one in it, the button in the ink of Open in editor's", diffHover && { button: diffHover.button, icons: diffHover.icons });
    await shot('claude-write-open-05-replaced', { features: ['claude-write-open-editor'], part: C.EDITOR,
      expect: 'The second row "Write plan.txt" with "+1 −1", open on lines 9 to 11 of the file with line 10 removed and added, the mouse on it; at its right Open diff\'s icon, not the square with an arrow out of it.' });
    await clickButton('plan.txt', 1);
    const diff = await until(() => toolDiff('plan.txt'), 15000, 300);
    check(!!diff && ((await textTabs()) || []).length === 0, 'a click on it opens the diff of the change, not a text', { diff, text: await textTabs(), tabs: await C.diffTabs(call) });
    await away();
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await closeTextTabs().catch(() => {});
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath === vscode.Uri.file(arg).fsPath)); return true;', path.join(folder, PLAN.file)).catch(() => {});
    await away().catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
