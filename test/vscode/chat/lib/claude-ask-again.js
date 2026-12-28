// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question that waits while its page goes away, on the stand-in claude program (its ask turn,
 * helper/stand-in-turns/cc-probe.js, with its transcript), for test/vscode/chat/run.js:
 *   AA1 with no conversation host (agentTower.chat.runInBackground off): the tab closed while the question of two waits;
 *       the program is stopped without an answer or an interrupt, so the transcript keeps the call unanswered. Opened
 *       again, the page shows the question's card in place of the call (no row of its input), the conversation not
 *       waiting; answered there, the answers go to the program as a message in Claude Code's panel's words ("Answering
 *       your earlier questions:" and a line each), which starts a turn, and the question's row says Answered;
 *   AA2 with the conversation host on (the window reloaded for it): the tab closed while the question waits and opened
 *       again 20 s on, then answered; and the window reloaded while another waits, then answered: each time the working
 *       line counts the turn's time without the wait, as Claude Code's panel does: a few seconds, not the time it waited.
 * The window is put back as it was: the channels, the engine and runInBackground off.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers } = require('./window');
const { ASKROWS } = require('../helper/stand-in-turns/cc-probe');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const QCARD = '.question.cc-ask.docked:not(.settled)';
const WAIT = ASKROWS.cases.wait;
const EARLIER = ['Answering your earlier questions:', ...WAIT.map((q, i) => `- "${q.question}": ${q.options[0].label}`)].join('\n');

/* In the page: the card waiting (its words), the question rows with what they say, the rows of AskUserQuestion's
   calls that show their input, the working line's words and time, and the page's status. */
function readAgain(card) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const c = document.querySelector(card);
  const st = document.getElementById('status');
  const time = st && st.querySelector('.st-time');
  return {
    card: shown(c) ? tidy(c.innerText).slice(0, 300) : '',
    rows: [...document.querySelectorAll('#log .question.cc-ask:not(.docked)')].filter(shown).map((q) => tidy((q.querySelector('.q-state') || {}).textContent)),
    raw: [...document.querySelectorAll('#log .tool')].filter((r) => shown(r) && /AskUserQuestion/.test(r.textContent)).length,
    line: st ? { shown: shown(st), text: tidy(st.innerText), time: time && shown(time) ? tidy(time.textContent) : '' } : null,
    status: document.body.dataset.status || '',
    text: tidy((document.getElementById('log') || document.body).innerText).slice(-400),
  };
}
/* In the page: marks with data-aa-hit the control of the waiting card that `spec` names (`tab`, a question's header;
   `label`, an option of the question shown; `submit`, its Submit button) and says whether it found it. */
function markAgain([card, spec]) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  for (const x of document.querySelectorAll('[data-aa-hit]')) x.removeAttribute('data-aa-hit');
  const c = document.querySelector(card);
  if (!c) return false;
  let el = null;
  if (spec.tab) el = [...c.querySelectorAll('button.q-tab')].find((b) => shown(b) && tidy((b.querySelector('.q-tab-label') || b).textContent) === spec.tab);
  else if (spec.submit) el = [...c.querySelectorAll('button.q-submit')].find((b) => shown(b) && !b.disabled);
  else el = [...c.querySelectorAll('.q-field:not([hidden]) label.q-option')].find((r) => shown(r) && [...r.querySelectorAll('input')].some((i) => i.value === spec.label));
  if (!el) return false;
  el.setAttribute('data-aa-hit', '');
  return true;
}
/* Seconds in a working line's time: 8s, 2m 5s, 1h 3m; 0 for none. */
const secondsOf = (t) => {
  const m = /^(?:(\d+)h )?(?:(\d+)m ?)?(?:(\d+)s)?$/.exec(String(t || '').trim());
  return m ? (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0) : 0;
};

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, folder, root } = t;
  const { setting } = helpers(call);
  const LOG = path.join(root, 'claude-ask-again.jsonl');
  const gates = path.join(root, 'claude-ask-again-gates');
  fs.mkdirSync(gates, { recursive: true });
  const gate = path.join(gates, ASKROWS.gate);
  const shut = () => { try { fs.unlinkSync(gate); } catch (_) { /* shut */ } };
  const open = () => fs.writeFileSync(gate, 'go');
  const received = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => typeof l.received === 'string').map((l) => l.received); } catch (_) { return []; } };
  const was = {
    channels: await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;'),
    host: await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;'),
  };
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")'
    + '.map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));');
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const openTab = (uri) => call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: vscode.ViewColumn.One }); return true;', uri);
  const read = (f) => f.evaluate(readAgain, QCARD);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);').catch(() => false), 60000); };
  /* A new Claude Code conversation in a tab: { id, uri, f }. */
  const fresh = async () => {
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    const tab = await until(async () => ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)) || null, 30000);
    const f = tab ? await frameWith(page, '#input', 30000, tab.id) : null;
    return { id: tab ? tab.id : '', uri: tab ? tab.uri : '', f };
  };
  /* Clicks, as the pointer does, the card's control `spec` names: a question's header, an option of the question
     shown, or the Submit button; resolves to whether it was there. */
  const hit = async (f, spec) => {
    const there = await f.evaluate(markAgain, [QCARD, spec]).catch(() => false);
    if (there) await f.click('[data-aa-hit]', { timeout: 5000 }).catch(() => {});
    await sleep(450);
    return there;
  };
  /* Picks the first option of each question of the card, by its header, and sends the answers. */
  const answer = async (f) => {
    for (const q of WAIT) {
      await hit(f, { tab: q.header });
      await hit(f, { label: q.options[0].label });
    }
    return hit(f, { submit: true });
  };
  const channel = (env) => setting('agentTower.chat.claude.channels', [{ name: 'Stand-in ask again', program: process.execPath, args: [STAND_IN],
    env: { CLAUDE_STAND_IN_LOG: LOG, CLAUDE_STAND_IN_PROFILE: 'cc-probe', CLAUDE_STAND_IN_TRANSCRIPT: '1', T7_BG_GATES: gates, ...env } }]);
  let id = '';
  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await channel({});
    const trusted = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower");'
      + 'return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;', folder);
    check(trusted === true, 'claude-ask-again: the folder is trusted for Claude Code', trusted);

    // AA1. No conversation host: closed while the question waits, opened again, answered.
    if (await ext('return api.test.usesHost();') !== false) { await setting('agentTower.chat.runInBackground', false); await reloaded(); }
    shut();
    let c = await fresh();
    id = c.id;
    if (!check(!!c.f, 'AA1: a new Claude Code conversation opens in a tab', c)) return;
    await C.send(c.f, '[turn:cc-probe] ask wait');
    const asked = await until(async () => { const v = await read(c.f); return v.card ? v : null; }, 30000, 200);
    if (!check(!!asked, 'AA1: its turn asks the question of two', await read(c.f))) return;
    await closeTab(id);
    await sleep(3000);
    await openTab(c.uri);
    c.f = await frameWith(page, '#input', 30000, id);
    const again = c.f ? await until(async () => { const v = await read(c.f); return v.card ? v : null; }, 20000, 300) || await read(c.f) : null;
    check(!!again && !!again.card && again.raw === 0 && again.status === 'idle',
      'AA1: closed with no host to keep it and opened again, the page shows the question\'s card again, in place of its call (no row of its input), the conversation not waiting, as Claude Code\'s panel does', again);
    await shot('claude-ask-again-01-offered', { features: ['claude-ask-again'], part: C.EDITOR,
      expect: 'The conversation opened again: the message "[turn:cc-probe] ask wait", the line "I will check the branch first.", the command\'s row, and the card of the two questions over the message box. Not: a row "AskUserQuestion" with IN and OUT.' });
    if (again && again.card) {
      const before = received().length;
      await answer(c.f);
      const sent = await until(() => received().slice(before).find((x) => x === EARLIER) || null, 20000, 200);
      check(sent === EARLIER, 'AA1: answered, the answers go to the program as a message in the words of Claude Code\'s panel', { sent: received().slice(before), want: EARLIER });
      const after = await until(async () => { const v = await read(c.f); return v.status === 'idle' && /All three calls ran\./.test(v.text) ? v : null; }, 30000, 300) || await read(c.f);
      check(after.rows[after.rows.length - 1] === 'Answered' && !after.card && /All three calls ran\./.test(after.text),
        'AA1: which starts a turn, and the question\'s row says Answered', after);
      await shot('claude-ask-again-02-answered', { features: ['claude-ask-again'], part: C.EDITOR,
        expect: `The question's row "2 questions" ending in "Answered", then the message "${EARLIER.split('\n')[0]}" with a line for each question, and the turn it started ending in "All three calls ran."` });
    }
    await closeTab(id);
    id = '';

    // AA2. The conversation host on: the working line's time once a question that waited is answered.
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    check(await ext('return api.test.usesHost();') === true, 'AA2: with agentTower.chat.runInBackground on, the pages use the conversation host');
    for (const how of ['closed', 'reloaded']) {
      shut();
      c = await fresh();
      id = c.id;
      if (!check(!!c.f, `AA2 ${how}: a new conversation opens`, c)) continue;
      await C.send(c.f, '[turn:cc-probe] ask wait');
      if (!check(!!(await until(async () => ((await read(c.f)).card ? true : null), 30000, 200)), `AA2 ${how}: its question waits`, await read(c.f))) continue;
      await sleep(20000);
      if (how === 'closed') { await closeTab(id); await sleep(3000); await openTab(c.uri); } else { await reloaded(); await openTab(c.uri); }
      c.f = await frameWith(page, '#input', 30000, id);
      const back = c.f ? await until(async () => { const v = await read(c.f); return v.card ? v : null; }, 20000, 300) : null;
      if (!check(!!back, `AA2 ${how}: the question still waits on the page opened again`, c.f ? await read(c.f) : null)) continue;
      await answer(c.f);
      await sleep(6500);
      const timed = await read(c.f);
      const secs = secondsOf(timed.line && timed.line.time);
      check(!!timed.line && timed.line.shown && secs >= 5 && secs < 15,
        `AA2 ${how}: answered after waiting more than 20 s, the working line counts the turn's time without the wait, as Claude Code's panel does (a few seconds)`, { line: timed.line, secs });
      const timedLook = { features: ['claude-ask-again'], part: C.EDITOR,
        expect: 'The question\'s row ending in "Answered", the command after it running, and the working line under the log saying how long the turn has worked: a few seconds, not the twenty and more the question waited.' };
      if (how === 'closed') await shot('claude-ask-again-03-closed', timedLook);
      else await shot('claude-ask-again-04-reloaded', timedLook);
      open();
      await until(async () => ((await read(c.f)).status === 'idle' ? true : null), 20000, 300);
      await closeTab(id);
      id = '';
    }
  } finally {
    open();
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', was.channels === undefined ? null : was.channels).catch(() => {});
    await setting('agentTower.chat.runInBackground', was.host === undefined ? null : was.host).catch(() => {});
    if (await ext('return api.test.usesHost();').catch(() => null) === true && was.host !== true) await reloaded().catch(() => {});
  }
}

module.exports = { run, secondsOf, EARLIER };
