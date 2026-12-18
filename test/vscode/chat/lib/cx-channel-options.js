// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The channel button under the message box of a Codex conversation that stays open while
 * agentTower.chat.codex.channels changes, for test/vscode/chat/run.js, on the stand-in app-server
 * (test/fake-codex-app-server.js). Work and Other start the stand-in, each with a log of its own and a log of which of
 * its processes was asked what (test/fake-codex/process-log.js): the window may start an app-server of the first
 * channel of its own besides the conversation's (the work plan's pass), so the conversation's is told by the process
 * that answered its first message. A conversation opened while Work is the only channel answers a message, with no
 * channel button; then, without the conversation's tab being closed or the window reloaded:
 *   Work, Other   the button comes up, reading Work, with Work and Other in its list, and none is started for Other
 *   Work          the button goes; the next message is answered by the process of Work's that answered the first
 * The channel setting is put back as it was, and the tab closes.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../../../lib/jsonl');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PROCESS_LOG = path.join(ROOT, 'test', 'fake-codex', 'process-log.js');
const FIRST = 'Check the channel button';
const LAST = 'And once more';
/* What the stand-in answers a message with. */
const REPLY = 'Running it.';
const EDITOR = '#workbench\\.parts\\.editor';

/* What the page shows of its channel button: whether it is drawn, the channel it reads, the channels of its list; and
   the page's agent, its messages, how many answers it has, and whether a turn runs. */
function readChannel(reply) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const sel = document.getElementById('channel');
  const pick = sel ? sel.closest('.channel-pick') : null;
  const box = pick ? pick.getBoundingClientRect() : null;
  const shown = !!pick && !!sel && !sel.hidden && pick.getClientRects().length > 0 && getComputedStyle(pick).display !== 'none' && box.width > 0;
  const chosen = sel && sel.selectedOptions[0];
  const log = text(document.getElementById('log'));
  const status = document.getElementById('status');
  return { shown, value: sel ? sel.value : '', reads: chosen ? text(chosen) : '', names: sel ? [...sel.options].map((o) => o.value) : [], width: box ? box.width : 0,
    agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '',
    users: [...document.querySelectorAll('#log .msg.user')].map(text), answers: log.split(reply).length - 1, idle: !status || status.hidden };
}

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const work = path.join(out, 'cx-channel-options');
  const home = path.join(work, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const logs = { Work: path.join(work, 'work.jsonl'), Other: path.join(work, 'other.jsonl') };
  const procs = { Work: path.join(work, 'work-processes.jsonl'), Other: path.join(work, 'other-processes.jsonl') };
  const sent = (name, method) => { try { return readJsonLines(logs[name]).filter((r) => r.method === method).map((r) => r.params || {}); } catch (_) { return []; } };
  const textOf = (p) => ((p.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  /* The process of channel `name`'s stand-in that was sent the message `text`, 0 for none; and the processes asked
     anything at all. */
  const answeredBy = (name, text) => { try { return (readJsonLines(procs[name]).find((r) => r.method === 'turn/start' && r.text === text) || {}).pid || 0; } catch (_) { return 0; } };
  const asked = (name) => { try { return [...new Set(readJsonLines(procs[name]).map((r) => r.pid))]; } catch (_) { return []; } };
  const channel = (name) => ({ name, program: process.execPath, args: [FAKE],
    env: { CODEX_HOME: home, FAKE_CODEX_LOG: logs[name], FAKE_CODEX_EXTRA: PROCESS_LOG, FAKE_CODEX_PROCESS_LOG: procs[name] } });
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let id = '';
  let waited = '';
  try {
    await setting('agentTower.chat.codex.channels', [channel('Work')]);

    // CO1. A conversation opened while Work is the only channel answers on it, with no channel button.
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    await sleep(1500);
    const start = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!check(!!start, 'New Codex Conversation opens a Codex chat page')) return;
    /* A new Codex conversation has no thread until its page sends the first message, which starts one in its place. The
       one started takes over the tab, which keeps the resource of the one that waited (chat/src/host/agenttower-source.js
       heirs): the tab is closed by either id. */
    waited = await start.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
    await start.fill('#input', FIRST);
    await start.press('#input', 'Enter');
    const chat = await frameWith(page, 'body[data-agent="Codex"] #log .msg.user', 30000);
    const first = chat && await until(async () => { const r = await chat.evaluate(readChannel, REPLY); return r.idle && r.answers >= 1 ? r : null; }, 30000);
    if (!check(!!first && !first.shown && first.width === 0 && sent('Work', 'turn/start').map(textOf).includes(FIRST),
      'the message goes to the app-server of the Work channel, which answers it, and with one channel the page has no channel button',
      { page: first || (chat && await chat.evaluate(readChannel, REPLY)), turns: sent('Work', 'turn/start').map(textOf) })) return;
    id = first.conversation;
    const conversationPid = answeredBy('Work', FIRST);

    // CO2. A second channel added: the button comes up on Work, and Work's app-server goes on.
    await setting('agentTower.chat.codex.channels', [channel('Work'), channel('Other')]);
    const two = await until(async () => { const r = await chat.evaluate(readChannel, REPLY); return r.shown ? r : null; }, 15000);
    check(!!two && two.value === 'Work' && two.reads === 'Work' && JSON.stringify(two.names) === '["Work","Other"]' && two.width > 0 && !asked('Other').length,
    'with Other added after Work, the open conversation\'s channel button comes up reading Work, with Work and Other in its list, and no app-server is started for Other',
    { page: two || await chat.evaluate(readChannel, REPLY), other: asked('Other') });
    await page.mouse.move(2, 450);
    await shot('cx-channel-options-01-two', { features: ['cx-channel-options'], part: EDITOR,
      expect: `A Codex chat tab with the message "${FIRST}" in its bubble and Codex's answer "${REPLY}" under it. In the row under the message box, a channel button: a plug icon followed by "Work". No sign-in page and no red error card anywhere on the page.` });

    // CO3. One channel left: the button goes, and the next message is answered by Work's app-server.
    await setting('agentTower.chat.codex.channels', [channel('Work')]);
    const one = await until(async () => { const r = await chat.evaluate(readChannel, REPLY); return !r.shown ? r : null; }, 15000);
    check(!!one && !one.shown && one.width === 0, 'with Work the only channel again, the page has no channel button any more', one || await chat.evaluate(readChannel, REPLY));
    await chat.fill('#input', LAST);
    await chat.press('#input', 'Enter');
    const last = await until(async () => { const r = await chat.evaluate(readChannel, REPLY); return r.idle && r.answers >= 2 ? r : null; }, 30000);
    check(!!last && !last.shown && conversationPid > 0 && answeredBy('Work', LAST) === conversationPid && !asked('Other').length,
      'the next message is answered by the app-server Work started first, none going to Other, and still no channel button',
      { page: last || await chat.evaluate(readChannel, REPLY), turns: sent('Work', 'turn/start').map(textOf), first: conversationPid, last: answeredBy('Work', LAST),
        workProcesses: asked('Work'), other: asked('Other') });
  } finally {
    const ids = [id, waited].filter(Boolean);
    if (ids.length) {
      await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => {});
      /* A tab left open here is the page the next step finds first. */
      const left = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path);').catch(() => null);
      check(Array.isArray(left) && !left.some((p) => ids.includes(p.split('/')[1])), 'its tab is closed at the end, the conversation that took it over named by the tab of the one that waited', { ids, tabs: left });
    }
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run };
