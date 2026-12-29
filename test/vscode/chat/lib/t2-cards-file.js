// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's request cards for a file and their diffs, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t2-cards.js, helper/stand-in-turns/t2-cards-file.js), as Claude Code's panel's new look has them.
 *
 * A Write of a file the folder holds asks "Allow write to <file>?", the file's name in a bold monospace font, the
 * file's folder and "Overwrites the file. +2 −2" under it; its change keeps one line with text beside each of its two
 * changes, folds the four lines between them to "2 unchanged lines", keeps a line longer than the card on one row cut
 * off with "…", and marks a removed line with "−". Its diff opens by itself beside the conversation, named
 * "<file> · Claude Code", with Accept Proposed Changes and Reject Proposed Changes in its title bar. Reject this change
 * on the first change's bar makes the card say "You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the
 * rest.", count only what is left (+1 −1) and offer Show Claude's version, which shows Claude's change again, without
 * colour, and turns into Hide Claude's version; Yes then writes the file with the rest only.
 *
 * A second Write changes a line and removes two. Accept this change on the first change's bar draws a green border
 * 2px wide down the left of its line and a green check in the line number gutter, and the mouse on the words of that
 * line shows the hover "Accepted" (VS Code gives the check no hover of its own); once the removal is accepted too, its
 * line ends in "Accepted · 2 lines removed". Yes writes the file.
 *
 * Then an Edit asks "Make this edit to <file>?", with its folder and the lines it adds and removes on the line under
 * it, its change only the removed and the added lines, with no line numbers; Yes runs it. The folder line of every card
 * is at 12/13 of the chat's text size (12px at 13px). A second Edit, of a file in a folder path of 411 characters,
 * shows the folder cut in its
 * middle to "…" at its slashes, wraps it after its slashes only, over two lines or more, and keeps "+1 −1" at the
 * right end of the folder's first line; the folder's box is four lines and three quarters high at most, fading out at
 * its top. Cut, the box can be focused; then it shows the whole folder in the height it had and Down scrolls it,
 * the whole folder being taller than that height in the narrower font of Windows too;
 * without it, the folder is cut again; a click on it does not focus it. A third Edit, of a file in a folder whose name
 * holds characters that turn the direction of the text and one that draws nothing, shows them as <U+202E>, <U+2066>,
 * <U+2069> and <U+200F> in the folder and in its hover, the whole path, and names the file in its question as it is.
 * Once the turn has ended,
 * Open diff on the second Write's row opens a diff whose left side is the file as it was before the write, not an
 * empty one, so that only the changed lines are marked; on the first Write's row, whose change was partly rejected,
 * it shows what was written, as Claude Code's panel shows the change a call made.
 */
const { NEW_IN_SIDEBAR, pendingFrame } = require('./window');
const path = require('path');
const C = require('./t2-cards');
const { sideLeftAsFound } = require('./editor-room');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const MESSAGE = '[turn:t2-cards-file] Update the settings, the list and the notes.';
const MINUS = '−';
const near = (a, b, d) => Math.abs(a - b) <= d;
/* The stand-in names each file by its whole path in this system's form (path.join), and the card writes the folder as
   it is given, as Claude Code's panel does: with backslashes on Windows. `sys` writes a path of the turn's so. */
const SEP = process.platform === 'win32' ? '\\' : '/';
const sys = (p) => p.split('/').join(SEP);

/* How the open request `request` draws its folder line: the line's and the folder's font size and line height, the
   chat's text size, the folder's lines (from where each of its letters is drawn) with the letter each ends in, the
   pieces between its breaks that are split over two lines, and where the counts are against the folder's first line
   and the line's right end. */
function readFolderLine(request) {
  const yes = document.querySelector(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const card = yes && yes.closest('.permission');
  const line = card && card.querySelector('.cc-file-line');
  const dir = line && line.querySelector('.cc-file-dir');
  const effect = line && line.querySelector('.cc-file-effect');
  if (!dir || !effect) return null;
  const words = dir.querySelector('.cc-file-words') || dir;
  const range = document.createRange();
  /* Each letter of text node `n` with the top of the line it is drawn on. */
  const letters = (n) => [...n.textContent].map((c, i) => { range.setStart(n, i); range.setEnd(n, i + 1); const r = range.getBoundingClientRect(); return { c, top: Math.round(r.top) }; });
  const pieces = [...words.childNodes].filter((n) => n.nodeType === 3).map((n) => { const l = letters(n); return { t: n.textContent, l, tops: [...new Set(l.map((x) => x.top))] }; });
  const drawn = pieces.flatMap((x) => x.l);
  const all = [...new Set(drawn.map((x) => x.top))].sort((a, b) => a - b);
  const d = dir.getBoundingClientRect(), e = effect.getBoundingClientRect(), l = line.getBoundingClientRect();
  const s = getComputedStyle(dir);
  return {
    folder: dir.textContent, effect: effect.textContent.replace(/\s+/g, ' ').trim(), breaks: dir.querySelectorAll('wbr').length,
    box: { maxHeight: s.maxHeight, mask: s.maskImage || s.webkitMaskImage || '', cut: dir.hasAttribute('data-cut'), open: dir.hasAttribute('data-open'), tabIndex: dir.getAttribute('tabindex'),
      height: Math.round(d.height * 10) / 10, scroll: dir.scrollHeight, client: dir.clientHeight, top: dir.scrollTop, focused: document.activeElement === dir, title: dir.title, role: dir.getAttribute('role') },
    size: { line: getComputedStyle(line).fontSize, dir: s.fontSize, effect: getComputedStyle(effect).fontSize, chat: getComputedStyle(document.documentElement).getPropertyValue('--vscode-chat-font-size').trim() || '13px' },
    lineHeight: parseFloat(s.lineHeight), lines: all.length, splitPiece: pieces.filter((x) => x.tops.length > 1).map((x) => x.t),
    lineEnds: all.map((top) => { const on = drawn.filter((x) => x.top === top); return on.length ? on[on.length - 1].c : ''; }),
    effectTop: Math.round(e.top - d.top), effectRight: Math.round(l.right - e.right), dirRight: Math.round(d.right), effectLeft: Math.round(e.left),
  };
}

/* In the page: whether the message box has the focus, the page having it, and what the box holds. */
function readFocus() {
  const input = document.getElementById('input');
  return { box: document.activeElement === input, page: document.hasFocus(), value: input ? input.value : null, active: document.activeElement ? document.activeElement.tagName : '' };
}

/* t: { page, until }. The frame of the Claude Code page of conversation `id` that VS Code shows over the secondary side
   bar, or null after `ms`. Only that conversation's page counts: as the side bar opens it shows a page for a new
   conversation of its own, and a conversation opened there afterwards takes the view's webview from it, VS Code
   keeping that page on the screen until the next one has loaded and then removing its frame. A frame VS Code is still
   loading a page into (pending-frame) is passed over as well. */
function sidePage({ page, until }, id, ms = 30000) {
  return until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area || !id) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input'))) continue;
        const own = await fr.evaluate(() => ({ id: document.body.dataset.conversation || '', agent: document.body.dataset.agent || '' }));
        if (own.id !== id || own.agent !== 'Claude Code' || (await pendingFrame(fr))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
}

/*
 * The diffs of a conversation in the secondary side bar on the stand-in's claude-card-diff turn, an Edit then a Write
 * of the folder's files, each answered No with 3 in the message box: each opens by itself in the active editor group,
 * its title bar having Accept Proposed Changes and Reject Proposed Changes, the focus left in the page's message box,
 * where a letter typed goes. The engine for new conversations and the channels are put back as they were.
 */
async function sideBar(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const { setting } = require('./window').helpers(call);
  const { EDIT, WRITE } = C.turnOf('claude-card-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before, [WRITE.file]: WRITE.before });
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, 't2-cards-side-bar.jsonl');
  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setting('agentTower.chat.engine', 'claude');
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in side bar cards', program: process.execPath, args: [C.STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
    await call('await vscode.commands.executeCommand("agentTower.chat.sidebarSecondary.focus"); return true;').catch(() => {});
    const id = (await call(NEW_IN_SIDEBAR)) || '';
    const f = id ? await sidePage(t, id) : null;
    if (!check(!!f, 'New Conversation in Side Bar shows a Claude Code conversation in the secondary side bar', { id, found: !!f })) return;
    const went = await C.send(f, '[turn:claude-card-diff] Raise the version and count the items.');
    if (!check(went, "the message is sent from that conversation's page in the side bar", { id, went })) return;
    /* Each request in turn: its diff open by itself, where it is, the focus and the title bar. */
    for (const [file, name] of [[EDIT.file, 'Edit'], [WRITE.file, 'Write']]) {
      const label = `${path.basename(file)}${C.CLAUDE_TAB}`;
      const opened = await until(async () => { const d = await C.diffTabs(call); return d && d.some((x) => x.label === label) ? d : null; }, 30000, 300);
      const diff = (opened || []).find((x) => x.label === label);
      const kept = await f.evaluate(readFocus);
      check(!!diff && diff.active && kept.box && kept.page, `in the side bar, the ${name}'s diff opens by itself in the active editor group, the focus left in the message box`, { diffs: opened || await C.diffTabs(call), focus: kept });
      const buttons = diff ? await until(async () => { const b = await C.titleButtons(page); return b.includes('Accept Proposed Changes') ? b : null; }, 10000) : null;
      check(!!buttons && buttons.includes('Accept Proposed Changes') && buttons.includes('Reject Proposed Changes'), `the ${name}'s diff has Accept Proposed Changes and Reject Proposed Changes in its title bar`, buttons || await C.titleButtons(page));
      await page.keyboard.type('z');
      const typed = await until(async () => { const x = await f.evaluate(readFocus); return x.value === 'z' ? x : null; }, 5000, 100);
      check(!!typed && typed.box, `a letter typed while the ${name}'s card waits goes into the message box`, typed || await f.evaluate(readFocus));
      if (name === 'Edit') {
        await shot('cards-file-10-side-bar-edit', { features: ['claude-diff-focus'],
          expect: 'The secondary side bar holds a Claude Code conversation whose card "Make this edit to pyproject.toml?" waits over the message box, which holds "z" with its caret and has the focus ring; in the editor area the diff tab "pyproject.toml · Claude Code" is in front, a check and a reverting arrow among the buttons at the right end of its tab row. Not: the message box without its focus ring, or no diff open.' });
      }
      await page.keyboard.press('Backspace');
      await until(async () => ((await f.evaluate(readFocus)).value === '' ? true : null), 5000, 100);
      /* 3 in the empty box answers No, the focus staying in the box. */
      await page.keyboard.press('3');
      await until(async () => (((await C.diffTabs(call)) || []).some((x) => x.label === label) ? null : true), 15000, 300);
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && !r.cards.length ? r : null; }, 20000, 300);
    check(!!ended && C.fileText(folder, EDIT.file) === EDIT.before && C.fileText(folder, WRITE.file) === WRITE.before, 'both answered No, the turn ends with the two files as they were', { ended: !!ended, edit: C.fileText(folder, EDIT.file) === EDIT.before, write: C.fileText(folder, WRITE.file) === WRITE.before });
  } finally {
    await call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && x.input.modified.scheme === "agenttowerchat-diff")); return true;`).catch(() => false);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
    await setting('agentTower.chat.engine', engineWas === undefined ? null : engineWas).catch(() => {});
    await sleep(300);
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const { viaUi } = require('./window').helpers(call);
  const { WRITE, LIST, EDIT, DEEP, BIDI, DONE } = C.turnOf('t2-cards-file');
  C.putFiles(folder, { [WRITE.file]: WRITE.before, [LIST.file]: LIST.before, [EDIT.file]: EDIT.before, [DEEP.file]: DEEP.before, [BIDI.file]: BIDI.before });
  const conv = await C.open(t, { channel: 'Stand-in cards' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) ? r.cards.find(pred) : null; }, 30000, 300);
  const now = (request) => f.evaluate(C.readCards).then((r) => r.cards.find((c) => c.request === request) || null);
  const yes = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const shortCut = (s) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
  try {
    await C.send(f, MESSAGE);

    // TF1. The first write's card.
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'settings.ini?');
    if (!check(!!w, 'a Write of a file the folder holds asks with a card headed "Allow write to settings.ini?"', await f.evaluate(C.readCards))) return;
    check(w.folder === 'cards' && w.effect === 'Overwrites the file. +2 −2', 'the card has the file\'s folder and "Overwrites the file. +2 −2" on the line under the question', w);
    const rows = w.rows.map((r) => `${r.k}:${r.t}`);
    check(JSON.stringify(rows) === JSON.stringify([`ctx:${WRITE.long.replace(/\s+/g, ' ')}`, 'del:port = 8080', 'add:port = 9090', 'ctx:timeout = 30', 'gap:2 unchanged lines', 'ctx:cache = on', 'del:mode = dev', 'add:mode = prod']),
      'its change keeps one unchanged line beside each change and folds the two lines between them to "2 unchanged lines", the first line of the file left out', rows.map(shortCut));
    check(w.answers.map((a) => `${a.key} ${a.text}`).join(' | ') === '1 Yes | 2 Yes, allow all edits and deletes this session | 3 No' && w.answers[0].primary,
      'its answers are 1 Yes, highlighted, 2 Yes, allow all edits and deletes this session, and 3 No', w.answers);
    check(!!w.toolFont && w.toolFont.mono && w.toolFont.weight >= 600, "the file's name in the question is drawn in a bold monospace font", w.toolFont);
    const wLine = await f.evaluate(readFolderLine, w.request);
    check(!!wLine && wLine.size.line === '12px' && wLine.size.dir === '12px' && wLine.size.effect === '12px',
      "the line under the question, folder and words, is at 12px for the chat's 13px text, as the panel draws it", wLine && wLine.size);
    const long = w.rows[0] || {};
    const short = w.rows.find((r) => r.k === 'ctx' && r.t === 'timeout = 30') || {};
    check(long.cut && long.height > 0 && long.height <= short.height + 2, 'a line longer than the card stays on one row, as high as a short one, and is cut off at its end with an ellipsis',
      { long: { height: long.height, cut: long.cut }, short: short.height });
    const minus = w.rows.filter((r) => r.k === 'del').map((r) => r.sign);
    check(minus.length === 2 && minus.every((s) => s === MINUS), 'a removed line is marked with the minus sign −, not a hyphen', minus);

    // TF2. Its diff beside the conversation, named and with its answers in the title bar.
    const opened = await until(async () => { const d = await C.diffTabs(call); return d && d.length === 1 && d[0].label === `settings.ini${C.CLAUDE_TAB}` ? d : null; }, 15000, 300);
    check(!!opened && opened[0].column === 2 && opened[0].request === w.request, `the write's diff opens by itself beside the conversation, named "settings.ini${C.CLAUDE_TAB}"`, opened || await C.diffTabs(call));
    const buttons = opened ? await until(async () => { const b = await C.titleButtons(page); return b.includes('Accept Proposed Changes') ? b : null; }, 10000) : null;
    check(!!buttons && buttons.includes('Accept Proposed Changes') && buttons.includes('Reject Proposed Changes') && !buttons.includes('Allow Once') && !buttons.includes('Deny'),
      "its title bar has Accept Proposed Changes and Reject Proposed Changes, and not the other agents' Allow Once and Deny", buttons || await C.titleButtons(page));
    /* As Claude Code's panel opens it, the diff leaves the focus in the message box the message was sent from, its
       group the active one all the same: a letter typed then goes into the box. */
    /* The diff's group is made the active one as it opens, and again a moment later if VS Code makes the conversation
       the active editor while the diff opens (chat-panel.js keepDiffAhead()). */
    const ahead = opened ? await until(async () => { const d = await C.diffTabs(call); return d && d.length === 1 && d[0].active ? d : null; }, 5000, 200) : null;
    const kept = await f.evaluate(readFocus);
    check(!!ahead && kept.box && kept.page, 'the diff opening by itself makes its group the active one and leaves the focus in the message box', { diff: ahead || await C.diffTabs(call), focus: kept });
    await page.keyboard.type('z');
    const typed = await until(async () => { const x = await f.evaluate(readFocus); return x.value === 'z' ? x : null; }, 5000, 100);
    check(!!typed && typed.box, 'a letter typed while the card waits goes into the message box', typed || await f.evaluate(readFocus));
    await f.fill('#input', '').catch(() => {});
    await shot('cards-file-01-write', { features: ['claude-file-cards', 'claude-diff-queue'],
      expect: 'Left, the Claude Code chat tab; over its message box a card headed "Allow write to settings.ini?", "settings.ini?" in a bold monospace font; under it a grey line "cards" and, on the same line, "Overwrites the file. +2 −2" with +2 in green and −2 in red; then a box whose first row "host = localhost   # the address the server listens on; …" is one row cut off with "…" at the card\'s right edge, then "port = 8080" on red with a − sign, "port = 9090" on green, "timeout = 30", a grey row "2 unchanged lines", "cache = on", "mode = dev" on red with a − sign and "mode = prod" on green, no "[server]" line; under it the answers "1 Yes" filled in Claude\'s deeper orange with white words, a thin ring of the theme\'s blue focus colour at its edge, "2 Yes, allow all edits and deletes this session", "3 No" and a box "4 Tell Claude what to do instead". Right, in a second editor group, a diff tab named "settings.ini · Claude Code", among the buttons at the right end of its tab row a check and a reverting arrow, and under the first change of the right side a bar "Accept or reject change 1 of 2".' });

    // TF3. One of the two changes rejected in the diff.
    const reject = page.locator(`${C.EDITOR} [aria-label="Reject this change"]`).first();
    const barShown = await reject.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check(barShown, "the diff's first change has its bar with Reject this change", barShown);
    if (barShown) await viaUi('agentTower.chat.rejectChange', () => reject.click());
    const NOTE = 'You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the rest.';
    const after = await until(async () => { const c = await now(w.request); return c && c.note === NOTE ? c : null; }, 15000, 300);
    const rest = after ? after.rows.map((r) => `${r.k}:${r.t}`) : [];
    check(!!after && after.effect === 'Overwrites the file. +1 −1' && after.version === 'Show Claude’s version' && !rest.some((r) => r.includes('port')) && rest.includes('add:mode = prod'),
      `the card says at once "${NOTE}", counts what is left (+1 −1), shows only the change left and offers Show Claude’s version`, after || await now(w.request));
    await shot('cards-file-02-rejected-one', { features: ['claude-diff-review-card'],
      expect: 'The card "Allow write to settings.ini?" now has "cards" and "Overwrites the file. +1 −1" under its question, then "You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the rest." and under it a small button "Show Claude’s version"; its box shows only "cache = on", "mode = dev" on red and "mode = prod" on green, nothing about port. In the diff on the right, the right side has "port = 8080" back and one bar left, "Accept or reject this change", under the mode line.' });

    // TF4. Show Claude's version, then Yes applies the rest.
    if (after) await C.tap(f, '#log .permission:not(.settled) .cc-file-version');
    const theirs = after ? await until(async () => { const c = await now(w.request); return c && c.version === 'Hide Claude’s version' ? c : null; }, 10000, 300) : null;
    check(!!theirs && theirs.plain && theirs.rows.some((r) => r.t === 'port = 9090') && theirs.note === NOTE,
      'Show Claude’s version shows the change Claude asked for, without colour, and turns into Hide Claude’s version', theirs);
    await shot('cards-file-03-claudes-version', { features: ['claude-diff-review-card'],
      expect: 'The same card with the button now "Hide Claude’s version"; its box shows Claude’s whole change again ("port = 8080", "port = 9090", "2 unchanged lines", "mode = dev", "mode = prod") all in the plain colour of the text, no red or green backgrounds.' });
    await yes(w.request);
    const written = await until(() => { const x = C.fileText(folder, WRITE.file); return x && x !== WRITE.before ? x : null; }, 15000, 300);
    check(written === WRITE.before.replace('mode = dev', 'mode = prod'), 'Yes then writes the file with the change left only: the rejected one is not applied', written);
    const closed = await until(async () => (((await C.diffTabs(call)) || []).every((x) => x.request !== w.request) ? true : null), 10000, 300);
    check(!!closed, "the write's diff closes once it is answered", await C.diffTabs(call));

    // TF5. The second write: changes accepted in its diff are marked there.
    const l = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'list.txt?');
    check(!!l, 'the second Write asks with its card', await f.evaluate(C.readCards));
    const listTab = l ? await until(async () => { const d = await C.diffTabs(call); return (d || []).find((x) => x.request === l.request) || null; }, 15000, 300) : null;
    const accept = page.locator(`${C.EDITOR} [aria-label="Accept this change"]`).first();
    const canAccept = !!listTab && await accept.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check(canAccept, "its diff opens by itself and its first change has Accept this change", { listTab, canAccept });
    if (canAccept) {
      await viaUi('agentTower.chat.acceptChange', () => accept.click());
      const one = await until(async () => { const a = await page.evaluate(C.readAccepted, C.MODIFIED); return a && a.borders.length && a.icons.length ? a : null; }, 10000, 300) || await page.evaluate(C.readAccepted, C.MODIFIED);
      const lineOf = (top) => ((one && one.lines) || []).find((x) => Math.abs(x.top - top) <= 3) || null;
      const marked = one ? one.borders.map((b) => (lineOf(b) || {}).text) : [];
      check(JSON.stringify(marked) === JSON.stringify(['TWO']), 'once the first change is accepted, its line on the right has a green border 2px wide down its left', one && { marked, borders: one.borders });
      const icon = one && one.icons.find((i) => lineOf(i.top) && lineOf(i.top).text === 'TWO');
      check(!!icon, "and a mark in the line number gutter of that line", one && one.icons);
      /* The mark's hover is the line's: VS Code shows the hover an extension gives a decoration over the text it
         decorates, here the whole line, and none over its icon in the gutter, as with Claude Code's own mark. */
      const tip = icon ? await C.lineHoverOf(page, C.MODIFIED, 'TWO') : '';
      check(tip === 'Accepted', 'with the mouse on the words of that line, its hover says "Accepted"', tip);
      const next = page.locator(`${C.EDITOR} [aria-label="Accept this change"]`).first();
      if (await next.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)) await viaUi('agentTower.chat.acceptChange', () => next.click());
      const both = await until(async () => { const a = await page.evaluate(C.readAccepted, C.MODIFIED); return a && a.words.length ? a : null; }, 10000, 300) || await page.evaluate(C.readAccepted, C.MODIFIED);
      check(!!both && both.words.includes('Accepted · 2 lines removed'), 'once the removal of two lines is accepted too, its line ends in "Accepted · 2 lines removed"', both && both.words);
      await shot('cards-file-05-accepted', { features: ['claude-diff-review-card'], part: C.EDITOR,
        expect: 'The diff "list.txt · Claude Code" on the right with both of its changes accepted: the line "TWO" on the right side has a thin green line down its left edge and a small green check in the line number gutter beside it; at the end of the line where "six" and "seven" were removed, italic text "Accepted · 2 lines removed". No bar "Accept or reject change" is left.' });
    }
    if (l && await now(l.request)) await yes(l.request);
    const listed = await until(() => (C.fileText(folder, LIST.file) === LIST.after ? true : null), 15000, 300);
    check(!!listed, 'Yes writes the second file whole', C.fileText(folder, LIST.file));

    // TF6. The edit's card.
    const e = await cardWith((c) => c.label === 'Make this edit to');
    check(!!e && e.tool === 'notes.md?' && e.folder === 'cards' && e.effect === '+2 −1',
      'an Edit asks "Make this edit to <file>?", with its folder and the lines it adds and removes (+2 −1) on the line under the question', e || await f.evaluate(C.readCards));
    const edRows = e ? e.rows.map((r) => `${r.k}:${r.t}`) : [];
    check(!!e && JSON.stringify(edRows) === JSON.stringify(['del:- second item', 'add:- second item, revised', 'add:- third item']) && !e.rows.some((r) => r.numbered),
      "the Edit's card lists only the removed and the added lines, with no line numbers and no unchanged line around them", e && e.rows);
    await shot('cards-file-04-edit', { features: ['claude-file-cards'],
      expect: 'The card over the message box is headed "Make this edit to notes.md?", "notes.md?" in a bold monospace font; under it the grey folder "cards" on the left and "+2 −1" at the right end of the same line, +2 green and −1 red; its box has three rows only, "− - second item" on red, "- second item, revised" and "- third item" on green, with no line numbers and no "- first item". No "Overwrites the file." on an edit. The diff "notes.md · Claude Code" is open on the right.' });
    const eLine = e ? await f.evaluate(readFolderLine, e.request) : null;
    check(!!eLine && eLine.size.dir === '12px' && eLine.size.effect === '12px' && eLine.lines === 1 && eLine.effectTop < eLine.lineHeight && eLine.effectRight <= 1,
      'its folder line is at 12px, and "+2 −1" is on the folder\'s line at its right end', eLine);
    if (e) await yes(e.request);

    // TF6b. An edit of a file in a folder longer than the card is wide: the folder wraps after its slashes, the counts stay.
    const deep = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'deep.md?');
    const folderOf = sys(DEEP.file.slice(0, DEEP.file.lastIndexOf('/')));
    const CUT = sys('cards/deep/the_first_level_of_a_long_folder/…/the_seventh_level_of_it/the_eighth_level_of_it/the_ninth_level_of_it');
    check(!!deep && deep.folder === CUT && deep.effect === '+1 −1',
      `an Edit of a file in a folder of ${folderOf.length} letters shows it cut in its middle at its slashes, "${CUT}", and "+1 −1" on its line`, deep || await f.evaluate(C.readCards));
    const dLine = deep ? await f.evaluate(readFolderLine, deep.request) : null;
    check(!!dLine && dLine.breaks === CUT.split(SEP).length - 1 && dLine.folder === CUT,
      'the folder is drawn with a place to wrap after each of its slashes, its words as they are', dLine && { breaks: dLine.breaks, folder: shortCut(dLine.folder) });
    check(!!dLine && dLine.box.maxHeight === '81px' && /linear-gradient/.test(dLine.box.mask) && dLine.box.cut && dLine.box.tabIndex === '0' && dLine.box.role === 'note' && dLine.box.title.endsWith(`${SEP}${sys(DEEP.file)}`),
      "its box is 81px high at most, four lines 18px high and three quarters of one, faded at its top; cut, it takes the focus, and its hover is the file's whole path", dLine && dLine.box);
    check(!!dLine && dLine.lines >= 2 && !dLine.splitPiece.length && dLine.lineEnds.slice(0, -1).every((c) => c === SEP),
      'too long for one line, the folder wraps over two lines or more, each line but the last ending in a slash: no name between two slashes is cut in two', dLine && { lines: dLine.lines, ends: dLine.lineEnds, split: dLine.splitPiece });
    check(!!dLine && dLine.effectTop < dLine.lineHeight && dLine.effectRight <= 1 && dLine.effectLeft >= dLine.dirRight,
      '"+1 −1" stays at the right end of the folder\'s first line, beside it, not moved under it', dLine && { effectTop: dLine.effectTop, lineHeight: dLine.lineHeight, effectRight: dLine.effectRight, effectLeft: dLine.effectLeft, dirRight: dLine.dirRight });
    await shot('cards-file-07-long-folder', { features: ['claude-file-card-folder-line'],
      expect: `The card over the message box is headed "Make this edit to deep.md?"; under it the grey folder "${sys('cards/deep/the_first_level_of_a_long_folder/the_second_level_of_it/…/the_ninth_level_of_it')}" in smaller text than the question, over two or three lines, each line but the last ending in "${SEP}" and no name between two slashes cut in two; "+1 −1" (+1 green, −1 red) at the right end of the folder\'s first line, level with it. Not: "+1 −1" alone on a line under the folder. Its box has "− depth = 9" on red and "depth = 10" on green.` });
    const DIR = '#log .permission:not(.settled) .cc-file-line .cc-file-dir';
    if (deep) await f.locator(DIR).first().focus().catch(() => {});
    const boxOpen = deep ? await until(async () => { const r = await f.evaluate(readFolderLine, deep.request); return r && r.box.open ? r : null; }, 5000, 100) : null;
    check(!!boxOpen && boxOpen.folder === folderOf && boxOpen.box.focused && near(boxOpen.box.height, dLine.box.height, 1) && boxOpen.box.scroll > boxOpen.box.client + 4 && boxOpen.box.top === 0,
      'with the focus the box shows the whole folder, in the height it had, and scrolls to show the rest', boxOpen && { folder: shortCut(boxOpen.folder), box: boxOpen.box, before: dLine.box.height });
    if (boxOpen) await f.press(DIR, 'ArrowDown').catch(() => {});
    const boxDown = boxOpen ? await until(async () => { const r = await f.evaluate(readFolderLine, deep.request); return r && r.box.top > 0 ? r : null; }, 5000, 100) : null;
    check(!!boxDown && boxDown.box.top > 0 && boxDown.box.open, 'Down scrolls the open folder by a line', boxDown ? boxDown.box : await f.evaluate(readFolderLine, deep.request));
    await shot('cards-file-08-folder-open', { features: ['claude-file-card-folder-open'],
      expect: 'The same card "Make this edit to deep.md?" with its folder box focused: a thin blue ring round the grey folder, which now has no "…": it shows the whole folder, scrolled boxDown by a line, so that its first words are above the box; the box is as high as it was, two or three lines, with a scroll bar at its right. "+1 −1" still at the right end of the line.' });
    await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    const boxShut = deep ? await until(async () => { const r = await f.evaluate(readFolderLine, deep.request); return r && !r.box.open ? r : null; }, 5000, 100) : null;
    check(!!boxShut && boxShut.folder === CUT && !boxShut.box.focused, 'without the focus the folder is cut again', boxShut && { folder: shortCut(boxShut.folder), box: boxShut.box });
    if (boxShut) await f.click(DIR).catch(() => {});
    const boxClicked = boxShut ? await until(async () => { const r = await f.evaluate(readFolderLine, deep.request); return r && r.box.tabIndex === '0' ? r : null; }, 5000, 100) : null;
    check(!!boxClicked && !boxClicked.box.focused && !boxClicked.box.open && boxClicked.folder === CUT, 'a click on the folder does not focus it, so that its words can be selected, and it still takes the focus from the keyboard', boxClicked && boxClicked.box);
    if (deep) await yes(deep.request);

    // TF6c. An edit of a file in a folder named with characters that turn the direction of the text: shown by their code.
    const bidi = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'bidi.md?');
    check(!!bidi && bidi.folder === sys(BIDI.shown) && bidi.effect === '+1 −1',
      `an Edit of a file in a folder named with a right-to-left override, an isolate and a mark shows them by their code: "${sys(BIDI.shown)}"`, bidi || await f.evaluate(C.readCards));
    const bLine = bidi ? await f.evaluate(readFolderLine, bidi.request) : null;
    const RAW = /[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069]/;
    check(!!bLine && !RAW.test(bLine.folder) && bLine.box.title.endsWith(`${SEP}${sys(BIDI.shown)}${SEP}bidi.md`) && !RAW.test(bLine.box.title) && !bLine.box.cut,
      'none of those characters is left in the folder or in its hover, which is the whole path with them by their code; short, the folder is not cut', bLine && { folder: bLine.folder, title: bLine.box.title, cut: bLine.box.cut });
    await shot('cards-file-09-bidi-folder', { features: ['claude-file-card-folder-codes'],
      expect: `The card over the message box is headed "Make this edit to bidi.md?"; under it the grey folder reads, left to right in this order, "${sys('cards/abc<U+202E>def<U+2066>ghi<U+2069><U+200F>jkl')}", the codes written out as text, and "+1 −1" at the right end of the line. Not: the letters "def", "ghi" or "jkl" drawn backwards or moved before "abc". Its box has "− side = left" on red and "side = right" on green.` });
    if (bidi) await yes(bidi.request);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && C.fileText(folder, EDIT.file) === EDIT.before.replace(EDIT.old, EDIT.new) && C.fileText(folder, DEEP.file) === DEEP.before.replace(DEEP.old, DEEP.new)
      && C.fileText(folder, BIDI.file) === BIDI.before.replace(BIDI.old, BIDI.new),
    'Yes runs the three edits, and the turn ends', { file: C.fileText(folder, EDIT.file), deep: C.fileText(folder, DEEP.file), bidi: C.fileText(folder, BIDI.file), page: !!ended });

    // TF7. Open diff on a write's row: the file before the write against the file as written. With notes.md in front of
    // a second group, the active one, the diff opens there as a preview tab, as Claude Code's panel picks its group
    // (chat/src/host/diff-group.js), and not beside that group in a third.
    const notesOpen = await call(`const d = await vscode.workspace.openTextDocument(vscode.Uri.file(require("path").join(arg.folder, arg.file)));
      await vscode.window.showTextDocument(d, { viewColumn: 2, preview: false });
      return vscode.window.tabGroups.all.map((g) => ({ active: g.isActive, front: g.activeTab ? g.activeTab.label : '' }));`, { folder, file: EDIT.file });
    check(!!notesOpen && notesOpen.length === 2 && notesOpen[1].active && notesOpen[1].front === 'notes.md', 'before Open diff, notes.md in front of a second group, the active one', notesOpen);
    /* The group of the diff Open diff opened, whether it is a preview tab, and how many groups there are. */
    const placeOf = () => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputTextDiff && /\\/edit-before\\//.test(x.input.original.path));
      return t ? { column: t.group.viewColumn, preview: t.isPreview, front: t.group.activeTab === t, groups: vscode.window.tabGroups.all.length } : null;`);
    /* Clicks Open diff on the Write row of `name` and gives the two sides of the diff it opens: { label, before, after }. */
    const openDiffOf = async (name) => {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff && /\\/edit-before\\//.test(x.input.original.path))); return true;').catch(() => false);
      const hit = await f.evaluate((n) => {
        const r = [...document.querySelectorAll('#log .tool:not(.other)')].find((x) => (x.querySelector('.tool-name') || {}).textContent === 'Write' && x.textContent.includes(n));
        const b = r && r.querySelector('.tool-open-diff');
        if (!b || b.hidden) return false;
        b.click();
        return true;
      }, name);
      if (!hit) return null;
      return until(() => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputTextDiff && /\\/edit-before\\//.test(x.input.original.path));
        if (!t) return null;
        const [a, b] = await Promise.all([t.input.original, t.input.modified].map((u) => vscode.workspace.openTextDocument(u)));
        return { label: t.label, before: a.getText(), after: b.getText() };`), 15000, 300);
    };
    const whole = await openDiffOf('list.txt');
    check(!!whole && whole.before === LIST.before && whole.after === LIST.after,
      "Open diff on the row of a Write that replaced a file has the file as it was before the write on its left, not an empty document, and the file as written on its right",
      whole && { label: whole.label, before: shortCut(whole.before), after: shortCut(whole.after) });
    const placed = await placeOf();
    check(!!placed && placed.column === 2 && placed.preview && placed.front && placed.groups === 2,
      'it opens as a preview tab in front of notes.md in the second group, and no third group is added', placed);
    await shot('cards-file-06-open-diff', { features: ['claude-write-open-diff', 'claude-diff-group'], part: C.EDITOR,
      expect: 'Two editor groups: the conversation on the left, and on the right the group that had notes.md in front, now with a diff of list.txt in front, opened from the Write row\'s Open diff, its tab name "list.txt (Claude’s edit)" in italics (a preview tab) after the tab notes.md. The group is narrow, so the diff is drawn inline, with the old and the new line numbers side by side: all of "one" to "nine" are there, "two" on red followed by "TWO" on green, "six" and "seven" on red, every other line unmarked. Not every line is green, as it would be against an empty file. No third editor group.' });
    const partial = await openDiffOf('settings.ini');
    check(!!partial && partial.before === WRITE.before && partial.after === written,
      "on the row of a Write whose change was partly rejected in its diff, Open diff shows what was written: the rejected change is on neither side",
      partial && { label: partial.label, before: shortCut(partial.before), after: partial.after.split('\n').filter((x) => /port|mode/.test(x)) });
    const again = await placeOf();
    check(!!again && again.column === 2 && again.preview && again.groups === 2, 'in the second group again', again);
    const page2 = await f.evaluate(C.readCards);
    check(!page2.broken.length && !C.BROKEN.test(page2.log) && !page2.errors.length, 'no part of the conversation is drawn as one that could not be shown, and the page logs no error', { broken: page2.broken, errors: page2.errors });
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && /\\/cards\\/notes\\.md$/.test(x.input.uri.path))); return true;').catch(() => false);
    await conv.close();
    await sleep(300);
  }
  /* The secondary side bar left shown or closed as this part found it (lib/editor-room.js). */
  await sideLeftAsFound(sideBar)(t);
}

module.exports = { run, sidePage };
