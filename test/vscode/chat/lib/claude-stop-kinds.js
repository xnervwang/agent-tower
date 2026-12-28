// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ways of leaving a Claude Code request card that waits, as Claude Code's panel ends each, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-stopped-request.js, with its
 * profile and its transcript):
 *   - Stop with words in the card's box for other words: the turn is stopped, the request withdrawn before it ran, the
 *     row ends in Interrupted, and the words go to the message box with the focus there;
 *   - Esc in that box with words in it: the request is answered no without the words, which ends the turn, the row
 *     ends in Declined, and the words go to the message box with the focus there, not into the call's result;
 *   - Esc in the empty box: Declined too.
 * Each turn ends in an Interrupted row, but for one whose Edit row already ends in Interrupted, as on the panel. The end words are pills in the reading ink of the theme on 17% of it (the
 * strong ink on 15% in a light theme), read in a dark and a light theme; once the tab is closed and the conversation
 * opened from its transcript, all three rows end in Declined, as on the panel. The theme, the channels and the tabs are
 * put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { pointerAway } = require('./pointer-away');
const LP = require('./log-place');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const MESSAGE = '[turn:claude-stopped-request] Count each item in the total.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const BOX = '#log .permission:not(.settled) input.perm-deny';
const WORDS = { stop: 'use t2 instead', esc: 'put it in notes/t3' };
const LIVE = ['Interrupted', 'Declined', 'Declined'];
const AGAIN = ['Declined', 'Declined', 'Declined'];

/* The Edit rows: the word at each one's end, its colour and fill, and the same worked out from the theme's variables;
   whether a card is open, the theme's kind, the page's status, how many turn-end Interrupted rows it draws, the message
   box's text and whether it has the focus, and the log's text. */
function readRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const light = document.body.classList.contains('vscode-light');
  const probe = document.createElement('span');
  const ink = light ? 'var(--cc-ink-strong, var(--at-ink-strong))' : 'var(--cc-ink-read, var(--at-ink-read))';
  probe.style.color = ink;
  probe.style.background = `color-mix(in srgb, ${ink} ${light ? 15 : 17}%, transparent)`;
  const log = document.getElementById('log');
  log.append(probe);
  const ps = getComputedStyle(probe);
  const want = { color: ps.color, background: ps.backgroundColor };
  probe.remove();
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].filter((r) => text(r.querySelector('.tool-name')) === 'Edit').map((r) => {
    const st = r.querySelector('.tool-head > .tool-state');
    const s = st ? getComputedStyle(st) : null;
    return { state: text(st), color: s && s.color, background: s && s.backgroundColor };
  });
  const input = document.getElementById('input');
  return { rows, want, cards: document.querySelectorAll('#log .permission:not(.settled)').length, light, status: document.body.dataset.status || '',
    ended: document.querySelectorAll('#log .interrupted-row').length, input: input.value, inInput: document.activeElement === input, log: log.textContent };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, home } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder, root } = t;
  const { setting } = helpers(call);
  const { EDIT, OPENING } = C.turnOf('claude-stopped-request');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  let id = '';
  try {
    await theme(DARK);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    // SK1. The stand-in with its profile and its transcript, the folder trusted, and a new Claude Code conversation.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in stop kinds', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'claude-stop-kinds.jsonl'), CLAUDE_STAND_IN_PROFILE: 'claude-stopped-request', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && await f.evaluate(() => document.body.dataset.agent || '') === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat tab on the stand-in channel', { id })) return;
    const read = () => f.evaluate(readRows);
    const cardWith = () => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`) || null; }, 30000, 300);
    /* Reads the rows until `n` calls have ended and the turn is over, in theme `kind`. */
    const settled = async (n, kind) => (await until(async () => {
      const v = await read();
      const done = v.rows.filter((r) => r.state && r.state !== 'Running…');
      return v.status === 'idle' && v.cards === 0 && done.length >= n && v.light === (kind === 'light') ? v : null;
    }, 30000, 300)) || read();
    /* Sends the message and waits for the Edit's card; true once it waits. */
    const asks = async (tag) => {
      await f.fill('#input', '');
      await C.send(f, MESSAGE);
      return check(!!(await cardWith()), `${tag}: the Edit of total.js asks with its card`, await f.evaluate(C.readCards));
    };
    const typeInBox = async (words) => {
      await C.tap(f, BOX);
      if (words) await page.keyboard.type(words);
      return !!(await until(() => f.evaluate(([sel, w]) => { const b = document.querySelector(sel); return !!b && document.activeElement === b && b.value === w; }, [BOX, words]), 10000, 100));
    };

    // SK2. Stop pressed while the card waits with words in its box.
    if (!(await asks('Stop'))) return;
    check(await typeInBox(WORDS.stop), 'Stop: the words are typed in the card\'s box for other words');
    await C.tap(f, '#stop');
    const one = await settled(1, 'dark');
    check(one.rows.length === 1 && one.rows[0].state === 'Interrupted', 'Stop: the Edit ends in Interrupted', one.rows);
    check(one.input === WORDS.stop && one.inInput, 'Stop: the box\'s words are in the message box, the focus there', { input: one.input, inInput: one.inInput });

    // SK3. Esc in the box with words in it.
    if (!(await asks('Esc with words'))) return;
    check(await typeInBox(WORDS.esc), 'Esc with words: the words are typed in the box');
    await page.keyboard.press('Escape');
    const two = await settled(2, 'dark');
    check(two.rows.length === 2 && two.rows[1].state === 'Declined', 'Esc with words: the Edit ends in Declined', two.rows);
    check(two.input === WORDS.esc && two.inInput, 'Esc with words: the words are in the message box, the focus there', { input: two.input, inInput: two.inInput });
    check(!two.log.includes(WORDS.esc), 'Esc with words: the words are not in the call\'s result: the request was answered no without them', two.log.slice(-400));

    // SK4. Esc in the empty box.
    if (!(await asks('Esc, the box empty'))) return;
    check(await typeInBox(''), 'Esc, the box empty: the focus is in the box');
    await page.keyboard.press('Escape');

    /* The three rows' words and their pills' look, in a theme. */
    const judge = async (tag, kind, want) => {
      const v = await settled(3, kind);
      check(JSON.stringify(v.rows.map((r) => r.state)) === JSON.stringify(want), `${tag}: the Edit rows end in ${want.join(', ')}`, v.rows);
      check(v.rows.length === 3 && v.rows.every((r) => r.color === v.want.color && r.background === v.want.background),
        `${tag}: each end word is in the theme's ${kind === 'light' ? 'strong ink on 15%' : 'reading ink on 17%'} of it`, { rows: v.rows, want: v.want });
      const ends = want.filter((w) => w !== 'Interrupted').length;
      check(v.ended === ends, `${tag}: each turn whose Edit row does not end in Interrupted ends with an Interrupted row`, { ended: v.ended, ends });
      return v;
    };
    await judge('dark', 'dark', LIVE);
    check(C.fileText(folder, EDIT.file) === EDIT.before, 'total.js is as it was', C.fileText(folder, EDIT.file));
    const cards = await f.evaluate(C.readCards);
    check(!cards.broken.length && !C.BROKEN.test(cards.log) && !cards.errors.length && cards.log.includes(OPENING), 'the page draws the three turns and logs no error', { broken: cards.broken, errors: cards.errors });
    await f.fill('#input', '');
    await pointerAway(page, f, until);
    /* The three turns are taller than the page: the pictures are of the log at its top, the first two turns in view. */
    await LP.logAt(f, 'top');
    await shot('stop-kinds-01-dark', { features: ['claude-stop-kinds'], part: C.EDITOR,
      expect: 'The log at its top, the first two of three turns in view, each the message "[turn:claude-stopped-request] Count each item in the total.", the line "I will count each item in the total." and a row "Edit total.js" with its lines. The first Edit row ends in a pill "Interrupted" with no row under it in its turn, the second in a pill "Declined" and is followed by a turn-end row "Interrupted", the two pills drawn alike; the third turn, the same as the second, is below them, in part or out of view, the round jump-to-end button over the message box. The message box is empty. Not: a card still open, the words "put it in notes/t3" anywhere in the log, "Stopped" at a row\'s end, a turn-end row "Interrupted" under the first Edit row, or "Declined" on the first row.' });
    await theme(LIGHT);
    await judge('light', 'light', LIVE);
    await pointerAway(page, f, until);
    await LP.logAt(f, 'top');
    await shot('stop-kinds-02-light', { features: ['claude-stop-kinds'], part: C.EDITOR,
      expect: 'The same turns in the light theme, on white, the log at its top: the first "Edit total.js" ends in a pill "Interrupted", the second in a pill "Declined", the pills in a dark ink on a light grey fill. Not: a card still open, the words "put it in notes/t3" in the log, or "Declined" on the first row.' });
    await theme(DARK);

    // SK5. The tab closed and the conversation opened again: the rows come from its transcript.
    const uri = ((await chatTabs()) || []).find((x) => x.id === id);
    await closeTab(id);
    const gone = await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    check(!!gone && !!uri, 'the tab closes', { uri });
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', uri.uri);
    f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'the conversation opens again in a tab of its own', { id })) return;
    await judge('opened again, dark', 'dark', AGAIN);
    await pointerAway(page, f, until);
    await LP.logAt(f, 'top');
    await shot('stop-kinds-03-reopened', { features: ['claude-stop-kinds'], part: C.EDITOR,
      expect: 'The conversation opened again from its transcript, in the dark theme, the log at its top: the first two of its three turns, each "Edit total.js" row ending in a pill "Declined", each turn ending in a row "Interrupted". Not: "Interrupted" at the end of an Edit row, "Stopped", or a card.' });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
  }
}

module.exports = { run, readRows };
