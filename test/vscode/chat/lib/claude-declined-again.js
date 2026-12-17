// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Leaving a Claude Code request card that waits, as Claude Code's panel does, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-stopped-request.js, with its profile, its transcript and its
 * log of the answers it got):
 *   - Stop as soon as the card and the change's diff tab are up, the diff tab in front of the active group and the
 *     page not taking the focus: the turn stops, the diff tab closes, and the focus comes back to the message box of
 *     the page without a click (chat-panel.js focusAfterDiff);
 *   - Esc in the card's box and No: the program is told the user declined it (decisionClassification user_reject), with
 *     Esc also byEscape, and records the call as refused; Stop tells it neither;
 *   - the row that ends each turn but the stopped one says Interrupted at 12/13 of the chat's size, its line 1.5 of
 *     that, its hollow dot on the middle of the line in the panel's quiet ink, the line from above ending half a line
 *     down the row (claude-interrupted.css), in a dark and a light theme; the stopped turn, whose Edit row already ends
 *     in Interrupted, has none, as on the panel (media/chat.js stoppedCallEnds);
 *   - in the conversation host (agentTower.chat.runInBackground), the tab of a conversation whose turn was stopped
 *     while its request waited, closed and opened again while the host still holds the conversation: the call ends in
 *     Declined, as the panel reads it from the transcript (host/claude-drawn-again.js), not Interrupted.
 * Sizes within half a pixel; colours as the page resolves the panel's variables. The theme, the channels, the host
 * setting and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { pointerAway } = require('./pointer-away');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const MESSAGE = '[turn:claude-stopped-request] Count each item in the total.';
const BOX = '#log .permission:not(.settled) input.perm-deny';
const SLACK = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= SLACK;

/* In the page: each Edit row's end word, and each Interrupted row's type, line, height, dot and the line down to it,
   with what the panel's variables give (want). */
function readEnds() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const probe = document.createElement('span');
  document.getElementById('log').append(probe);
  probe.style.fontSize = 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)';
  probe.style.color = 'var(--cc-quiet)';
  const ps = getComputedStyle(probe);
  const want = { font: parseFloat(ps.fontSize), dot: ps.color };
  probe.remove();
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].filter((r) => text(r.querySelector('.tool-name')) === 'Edit').map((r) => text(r.querySelector('.tool-head > .tool-state')));
  const ends = [...document.querySelectorAll('#log .interrupted-row')].map((r) => {
    const s = getComputedStyle(r);
    const b = getComputedStyle(r, '::before');
    const a = getComputedStyle(r, '::after');
    return { font: parseFloat(getComputedStyle(r.querySelector('.interrupted-words')).fontSize), line: parseFloat(s.lineHeight), height: r.getBoundingClientRect().height,
      dotTop: parseFloat(b.top), dot: b.borderTopColor, steps: r.dataset.steps || '', rail: a.display === 'none' ? null : parseFloat(a.height) };
  });
  const input = document.getElementById('input');
  return { rows, ends, want, light: document.body.classList.contains('vscode-light'), status: document.body.dataset.status || '',
    cards: document.querySelectorAll('#log .permission:not(.settled)').length, inInput: document.activeElement === input && document.hasFocus() };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, reload, folder, root } = t;
  const { setting } = helpers(call);
  const { EDIT } = C.turnOf('claude-stopped-request');
  const log = path.join(root, 'claude-declined-again.jsonl');
  const answers = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.answered !== undefined).map((x) => x.answered); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  /* A new conversation on the stand-in, and its page. */
  const start = async () => {
    C.putFiles(folder, { [EDIT.file]: EDIT.before });
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    const id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    return { id, f };
  };
  const cardUp = (f) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to') || null; }, 30000, 200);
  const settled = (f, n, light) => until(async () => { const v = await f.evaluate(readEnds); return v.status === 'idle' && v.cards === 0 && v.rows.filter((r) => r && r !== 'Running…').length >= n && v.light === light ? v : null; }, 30000, 300);
  let id = '';
  try {
    await theme('Dark 2026');
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in declined again', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: 'claude-stopped-request', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    let s = await start();
    id = s.id;
    let f = s.f;
    if (!check(!!f, 'New Claude Code Conversation opens a Claude Code chat tab on the stand-in channel', { id })) return;

    // DA1. Stop as soon as the diff tab is in front of the active group: the focus comes back.
    await C.send(f, MESSAGE);
    check(!!(await cardUp(f)), 'Stop at once: the Edit of total.js asks with its card', await f.evaluate(C.readCards));
    const front = await until(async () => call(`const g = vscode.window.tabGroups.activeTabGroup; const t = g && g.activeTab;
      return t && t.input instanceof vscode.TabInputTextDiff && t.label.includes(arg) ? true : null;`, path.basename(EDIT.file)), 15000, 100);
    check(!!front, 'Stop at once: the change\'s diff tab opens in front of the active group', await C.diffTabs(call));
    const before = answers().length;
    /* Stop pressed on the page without its taking the focus, as a key does while the diff tab has it. */
    await f.evaluate(() => document.getElementById('stop').click());
    let v = await settled(f, 1, false);
    check(!!v && v.rows[0] === 'Interrupted', 'Stop at once: the turn stops, its Edit ending in Interrupted', v);
    const shut = await until(async () => (((await C.diffTabs(call)) || []).length ? null : true), 15000, 200);
    check(!!shut, 'Stop at once: the diff tab closes', await C.diffTabs(call));
    const back = await until(() => f.evaluate(() => (document.activeElement === document.getElementById('input') && document.hasFocus()) || null), 10000, 100);
    check(!!back, 'Stop at once: the focus is back in the message box, with no click',
      await f.evaluate(() => { const a = document.activeElement; return { active: a ? `${a.tagName}#${a.id}` : null, hasFocus: document.hasFocus() }; }));
    const chatInFront = await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return !!t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat";');
    check(chatInFront === true, 'Stop at once: the conversation\'s tab is in front of the active group', chatInFront);
    const stopAnswer = answers().slice(before);
    check(stopAnswer.every((a) => !a || (a.decisionClassification === undefined && a.byEscape === undefined)), 'Stop: the program is not told the user declined it', stopAnswer);

    // DA2. Esc in the card's box: declined, said with Esc and by the user.
    await f.fill('#input', '');
    await C.send(f, MESSAGE);
    check(!!(await cardUp(f)), 'Esc in the box: the card asks', await f.evaluate(C.readCards));
    await until(async () => ((await C.diffTabs(call)) || []).length > 0 || null, 15000, 200);
    await C.tap(f, BOX);
    const n2 = answers().length;
    await page.keyboard.press('Escape');
    v = await settled(f, 2, false);
    check(!!v && v.rows[1] === 'Declined', 'Esc in the box: the Edit ends in Declined', v);
    const esc = answers().slice(n2);
    check(esc.length === 1 && esc[0].behavior === 'deny' && esc[0].decisionClassification === 'user_reject' && esc[0].byEscape === true && esc[0].interrupt === true,
      'Esc in the box: the program is told the user declined it with Esc', esc);

    // DA3. No: declined, by the user, not with Esc.
    await f.fill('#input', '');
    await C.send(f, MESSAGE);
    check(!!(await cardUp(f)), 'No: the card asks', await f.evaluate(C.readCards));
    await until(async () => ((await C.diffTabs(call)) || []).length > 0 || null, 15000, 200);
    const n3 = answers().length;
    await C.tap(f, '#log .permission:not(.settled) button[data-decision="deny"]');
    v = await settled(f, 3, false);
    check(!!v && v.rows[2] === 'Declined', 'No: the Edit ends in Declined', v);
    const no = answers().slice(n3);
    check(no.length === 1 && no[0].decisionClassification === 'user_reject' && no[0].byEscape === undefined, 'No: the program is told the user declined it, not with Esc', no);
    const projects = path.join(t.home || '', '.claude', 'projects');
    let ended = [];
    try {
      for (const d of fs.readdirSync(projects)) {
        const file = path.join(projects, d, `${id}.jsonl`);
        if (fs.existsSync(file)) ended = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.toolDenialKind).map((r) => r.toolCallEnded || '');
      }
    } catch (_) { /* none */ }
    if (t.home) check(JSON.stringify(ended) === JSON.stringify(['stopped_before_run', 'refused', 'refused']), 'the transcript records the stop as such and the two answers as refused', ended);

    // DA4. The Interrupted rows, dark and light.
    for (const [name, light] of [['Dark 2026', false], ['Light 2026', true]]) {
      await theme(name);
      const w = await settled(f, 3, light) || await f.evaluate(readEnds);
      check(w.ends.length === 2, `${name}: the two declined turns end in an Interrupted row, the stopped one, its Edit row ending in Interrupted, in none`, w.ends.length);
      for (const [i, e] of w.ends.entries()) {
        check(near(e.font, w.want.font) && near(w.want.font, 12) && near(e.line, e.font * 1.5) && near(e.height, e.line + 10),
          `${name}: Interrupted ${i + 1} is at 12/13 of the chat's size, its line 1.5 of it, the row its line and 10px`, { e, want: w.want });
        check(near(e.dotTop, 5 + e.line / 2 - 3.5) && e.dot === w.want.dot, `${name}: its dot is on the middle of its line, in the panel's quiet ink`, { e, want: w.want });
        if (e.steps === 'last') check(near(e.rail, e.line / 2), `${name}: the line from the step above ends half a line down it`, e);
      }
      await pointerAway(page, f, until);
      if (!light) await shot('claude-declined-again-01-dark', { features: ['claude-declined-again'], part: C.EDITOR,
        expect: 'Three turns, each the message "[turn:claude-stopped-request] Count each item in the total.", the line "I will count each item in the total." and a row "Edit total.js" with its lines. The first Edit row ends in a pill "Interrupted" with no row under it in its turn; the second and third end in a pill "Declined", each followed by a smaller "Interrupted" row with a hollow dot. The message box is empty; no diff tab is open. Not: a card still open, a turn-end "Interrupted" row under the first Edit row, or an Interrupted row in the size of the reply text.' });
      else await shot('claude-declined-again-02-light', { features: ['claude-declined-again'], part: C.EDITOR,
        expect: 'The same three turns in the light theme: the first "Edit total.js" ends in "Interrupted" with no row under it, the second and third in "Declined", each of those two turns ending in a small "Interrupted" row with a grey hollow dot. Not: a card still open, or a turn-end "Interrupted" row under the first Edit row.' });
    }
    await theme('Dark 2026');
    await closeTab(id);
    id = '';

    // DA5. In the conversation host: stopped while the request waited, the tab closed and opened again.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, the chat pages use the conversation host');
    s = await start();
    id = s.id;
    f = s.f;
    if (!check(!!f, 'in the host: a new conversation on the stand-in opens', { id })) return;
    await C.send(f, MESSAGE);
    check(!!(await cardUp(f)), 'in the host: the card asks', await f.evaluate(C.readCards));
    await until(async () => ((await C.diffTabs(call)) || []).length > 0 || null, 15000, 200);
    await C.tap(f, '#stop');
    v = await settled(f, 1, false);
    check(!!v && v.rows[0] === 'Interrupted', 'in the host: Stop ends the Edit in Interrupted while the page sees it', v);
    const uri = ((await chatTabs()) || []).find((x) => x.id === id);
    await closeTab(id);
    await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    const held = await ext('return api.test.usesHost();');
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: 1 }); return true;', uri.uri);
    f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f && held === true, 'in the host: the conversation opens again in a tab of its own', { id, held })) return;
    v = await until(async () => { const x = await f.evaluate(readEnds); return x.rows.length === 1 && x.rows[0] !== 'Running…' ? x : null; }, 30000, 300) || await f.evaluate(readEnds);
    check(v.rows.length === 1 && v.rows[0] === 'Declined', 'in the host: opened again, the Edit stopped while its request waited ends in Declined, as the panel reads it from the transcript', v.rows);
    await pointerAway(page, f, until);
    await shot('claude-declined-again-03-reopened', { features: ['claude-declined-again'], part: C.EDITOR,
      expect: 'The conversation opened again while the conversation host still holds it: one turn, the message "[turn:claude-stopped-request] Count each item in the total.", its "Edit total.js" row ending in a pill "Declined", then a small "Interrupted" row. Not: "Interrupted" at the end of the Edit row, or a card.' });
  } finally {
    if (id) await closeTab(id);
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
    if (await ext('return api.test.usesHost();').catch(() => false)) {
      await setting('agentTower.chat.runInBackground', false).catch(() => {});
      await reloaded().catch(() => {});
    }
  }
}

module.exports = { run, readEnds };
