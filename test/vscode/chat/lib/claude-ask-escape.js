// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Esc on a waiting Claude Code question card, as Claude Code's panel takes it, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-ask-escape.js, with its profile and its transcript). Each way
 * is a turn of its own: the focus on the card's first option, or in its Other box (a click on Other), on a card of one
 * question and of two. Esc gives the program the panel's answer: a denial in the panel's words that asks to
 * interrupt and says the user rejected it, with no interrupt request besides, and the question's row says Declined.
 * The program decides how the turn then ends: one that goes on after the denial ends the turn with its reply and no
 * Interrupted row, and one that stops there ends it with one Interrupted row. Once the tab is closed and the
 * conversation opened again from its transcript, its turns end as they did. Then, in a new conversation in the
 * secondary side bar, Esc with the focus on the first option of a one-question card, the program going on: the same
 * answer and no Interrupted row. The theme, the channels, the engine for new conversations, the tabs and the side bar
 * are put back as they were.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { pointerAway } = require('./pointer-away');
const { sideLeftAsFound } = require('./editor-room');
const { ASK } = require('../helper/stand-in-turns/claude-ask-escape');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const DARK = 'Default Dark Modern';
const QCARD = '.question.cc-ask.docked:not(.settled)';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
/* What Claude Code's panel tells the program when the user cancels a question on its card: a denial in the words it
   gives a denied call the user gave no reason for, asking the program to interrupt, marked as the user's rejection. */
const TOLD = Object.freeze({ behavior: 'deny', interrupt: true, decisionClassification: 'user_reject',
  message: 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.' });
const WAYS = Object.freeze([
  { key: 'option', how: 'goes on', focus: 'option', what: 'the focus on the first option of a card of one question, the program going on' },
  { key: 'other', how: 'stops', focus: 'other', what: 'the focus in the Other box of a card of one question, the program stopping' },
  { key: 'two-other', how: 'two goes on', focus: 'other', what: 'the focus in the Other box of a card of two questions, the program going on' },
  { key: 'two-option', how: 'two stops', focus: 'option', what: 'the focus on the first option of a card of two questions, the program stopping' },
]);
const sameAnswer = (a) => !!a && Object.keys(a).sort().join() === Object.keys(TOLD).sort().join() && Object.keys(TOLD).every((k) => a[k] === TOLD[k]);

/* In the page: whether a question card waits, where the focus is, the Interrupted rows, the question rows' words, how
   often the program's reply after a denial shows, and the page's status. */
function readAsk([card, refused]) {
  const ae = document.activeElement;
  const log = document.getElementById('log');
  const text = log ? log.textContent.replace(/\s+/g, ' ') : '';
  return {
    open: !!document.querySelector(card), status: document.body.dataset.status || '', hasFocus: document.hasFocus(),
    focus: ae ? `${ae.tagName}.${String(ae.className || '').split(' ')[0]}${ae.type ? `[${ae.type}]` : ''}` : '',
    inCard: !!ae && !!ae.closest && !!ae.closest(card),
    ended: document.querySelectorAll('#log .interrupted-row').length,
    questions: [...document.querySelectorAll('.question.cc-ask:not(.docked)')]
      .map((q) => { const s = q.querySelector('.q-state'); return s ? s.textContent.replace(/\s+/g, ' ').trim() : ''; }),
    refused: text.split(refused).length - 1,
    seen: (window.__askEsc || []).slice(),
    tail: text.slice(-240),
  };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith, folder, root } = t;
  const { setting } = helpers(call);
  const LOG = path.join(root, 'claude-ask-escape.jsonl');
  const lines = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const asked = () => lines().filter((l) => l.ask);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")'
    + '.map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));');
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  /* The frame of the page of conversation `id` that VS Code shows over the side bar. A webview keeps a page it is given
     in a hidden frame of its own, beside the page it shows, until it shows the new page in place of that one; a page
     in that hidden frame is not on the screen and gets none of the extension's messages, and the page made in its
     place when it never comes forward (chat/src/ui/page-rebuild.js) is in another frame. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        const own = fr.parentFrame() ? await fr.frameElement() : null;
        if (own && !(await own.isVisible())) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  const watchEsc = (f) => f.evaluate(() => {
    if (window.__askEsc) return;
    window.__askEsc = [];
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__askEsc.push({ prevented: e.defaultPrevented }); });
  });
  const read = (f) => f.evaluate(readAsk, [QCARD, ASK.refused]);

  /* One way on page `f`: Esc on the card the turn shows; then what the program was told and how the turn ended. */
  const escapes = async (f, w, tag) => {
    await f.fill('#input', '');
    const before = await read(f);
    const had = asked().length;
    await C.send(f, `[turn:claude-ask-escape] ${w.how}`);
    const open = await until(async () => { const v = await read(f); return v.open ? v : null; }, 30000, 200);
    if (!check(!!open, `${tag}: the turn asks with its question card over the message box`, await read(f))) return null;
    await C.tap(f, '#input');
    if (w.focus === 'option') {
      await f.evaluate((s) => { const r = document.querySelector(s); if (r) r.focus(); }, `${QCARD} .q-field:not([hidden]) input[type="radio"]`);
    } else {
      await C.tap(f, `${QCARD} .q-field:not([hidden]) label.q-other-row`);
      const typed = await until(() => f.evaluate((s) => document.activeElement === document.querySelector(s) || null, `${QCARD} .q-field:not([hidden]) input.q-other`), 3000, 100);
      if (!typed) await C.tap(f, `${QCARD} .q-field:not([hidden]) input.q-other`);
    }
    const where = (v) => (w.focus === 'option' ? v.focus.startsWith('INPUT.') && v.focus.endsWith('[radio]') : v.focus.startsWith('INPUT.q-other'));
    const placed = await until(async () => { const v = await read(f); return v.inCard && v.hasFocus && where(v) ? v : null; }, 5000, 100);
    check(!!placed, `${tag}: the focus is ${w.focus === 'option' ? 'on the card\'s first option' : 'in its Other box'}`, await read(f));
    const seen = (await read(f)).seen.length;
    await page.keyboard.press('Escape');
    const got = await until(() => (asked().slice(had).some((l) => 'answered' in l) ? true : null), 8000, 100);
    const after = await until(async () => { const v = await read(f); return !v.open && v.status === 'idle' && v.questions.length > before.questions.length ? v : null; }, 20000, 200) || await read(f);
    const heard = asked().slice(had);
    const answer = (heard.find((l) => 'answered' in l) || {}).answered || null;
    const esc = after.seen.slice(seen);
    check(esc.length === 1 && esc[0].prevented === true, `${tag}: the page takes the Esc`, esc);
    check(!!got && sameAnswer(answer), `${tag}: the program is told no in the panel's words, to interrupt, as the user's rejection, as Claude Code's panel tells it`, { answer, want: TOLD });
    check(!heard.some((l) => l.interrupt) && !heard.some((l) => l.interruptedBefore), `${tag}: and is sent no interrupt request besides`, heard);
    check(after.questions[after.questions.length - 1] === 'Declined', `${tag}: the question's row says Declined`, after.questions);
    if (/stops/.test(w.how)) {
      check(after.ended - before.ended === 1 && after.refused === before.refused, `${tag}: the program stopped the turn there, so the turn ends with one Interrupted row`, { before: before.ended, after: after.ended, tail: after.tail });
    } else {
      check(after.ended === before.ended && after.refused === before.refused + 1, `${tag}: the program went on with its reply, and the turn ends with no Interrupted row`, { before: before.ended, after: after.ended, tail: after.tail });
    }
    console.log(`  note  claude-ask-escape ${w.key}: ${JSON.stringify({ focus: placed && placed.focus, answer, heard: heard.length, ended: after.ended - before.ended, questions: after.questions.slice(-1) })}`);
    return after;
  };

  let id = '';
  try {
    await theme(DARK);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    // AE1. The stand-in with its profile and its transcript, the folder trusted, and a new Claude Code conversation.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in question Esc', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: LOG, CLAUDE_STAND_IN_PROFILE: 'claude-ask-escape', CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const trusted = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower");'
      + 'return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;', folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    let f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f && await f.evaluate(() => document.body.dataset.agent || '') === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat tab on the stand-in channel', { id })) return;
    await watchEsc(f);

    // AE2. The four ways, a turn each.
    for (const w of WAYS) await escapes(f, w, w.what);
    const live = await read(f);
    check(live.ended === 2 && live.refused === 2 && live.questions.length === 4 && live.questions.every((q) => q === 'Declined'),
      'the tab: four questions declined, two turns ending in an Interrupted row and two with the program\'s reply', live);
    await f.fill('#input', '');
    await pointerAway(page, f, until);
    await shot('claude-ask-escape-01-tab', { features: ['claude-ask-escape'], part: C.EDITOR,
      expect: `Four turns, each the message "[turn:claude-ask-escape] …", the line "${ASK.opening}" and a Question row ending in a pill "Declined". The first and third turns end with the reply "${ASK.refused}" and no row "Interrupted"; the second and fourth end in a row "Interrupted" and no reply. Not: a question card still open, or "Interrupted" under the first or third turn.` });

    // AE3. The tab closed and the conversation opened again.
    const uri = ((await chatTabs()) || []).find((x) => x.id === id);
    await closeTab(id);
    const gone = await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    check(!!gone && !!uri, 'the tab closes', { uri });
    await call('await vscode.commands.executeCommand("workbench.action.closeAllGroups"); return true;').catch(() => {});
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: vscode.ViewColumn.One }); return true;', uri.uri);
    f = await frameWith(page, '#input', 30000, id);
    if (check(!!f, 'the conversation opens again in a tab of its own', { id })) {
      const again = await until(async () => { const v = await read(f); return v.questions.length >= 4 && v.refused >= 2 ? v : null; }, 20000, 300) || await read(f);
      check(again.ended === live.ended && again.refused === live.refused && JSON.stringify(again.questions) === JSON.stringify(live.questions),
        'opened again, its four questions are still declined, with the Interrupted rows and replies it had while it ran', { again, live });
      await pointerAway(page, f, until);
      await shot('claude-ask-escape-02-reopened', { features: ['claude-ask-escape'], part: C.EDITOR,
        expect: `The conversation opened again from its transcript: the same four turns, each Question row ending in "Declined", the first and third with the reply "${ASK.refused}" and no "Interrupted", the second and fourth ending in a row "Interrupted".` });
    }
    if (id) await closeTab(id);
    id = '';

    // AE4. A new conversation in the secondary side bar.
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const sideBefore = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call(NEW_IN_SIDEBAR);
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== sideBefore ? s.current : null; }, 30000);
    const s = side ? await inSide(side, 30000) : null;
    if (check(!!s && (await s.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) {
      await watchEsc(s);
      await escapes(s, WAYS[0], `side bar, ${WAYS[0].what}`);
      await s.fill('#input', '');
      await pointerAway(page, s, until);
      await shot('claude-ask-escape-03-side', { features: ['claude-ask-escape'], part: SIDE,
        expect: `In the secondary side bar: the message "[turn:claude-ask-escape] goes on", the line "${ASK.opening}", a Question row ending in a pill "Declined" and the reply "${ASK.refused}". Not: a row "Interrupted" or a question card still open.` });
    }
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await closeTab(id);
    await engine(engineWas === undefined ? null : engineWas).catch(() => {});
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run) };
