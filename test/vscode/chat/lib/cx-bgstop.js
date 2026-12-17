// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent that asks to run a command once the turn of the parent that started it is over, on the parent's
 * page: the request card names the sub-agent and the background agents panel is put away under it; answered, the panel
 * lists the sub-agent again, with Stop all, and the parent shows no turn at work (no Working line, the send button);
 * after Stop all the panel goes with the stopped sub-agent and the parent still runs nothing. The events are those the
 * Codex engine gives for that order on the stand-in app-server (test/fake-codex/cxbgstop.js).
 */
const CTR = require('./cx-timeline-rows');

const post = (chat, v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
const say = (chat, m) => chat.evaluate((x) => window.postMessage(x, '*'), m);
const closeTab = (call, uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
  if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);

const CHILD = '01a2bbbb-0000-7000-8000-0000000000c7';
const TURN = 'turn-bgask-1';
const SPAWN = [
  { type: 'userMessage', text: 'Start a sub-agent that sleeps for 40 seconds, then says done.' },
  { type: 'turnStart', turnId: TURN, modelId: 'codex/gpt-test', effort: 'medium' },
  { type: 'toolCall', id: 'collab-bg', name: 'task', input: { description: 'Sleep for 40 seconds, then say done.', prompt: 'Sleep for 40 seconds, then say done.' } },
  { type: 'subagent', childId: CHILD, title: 'Sleep for 40 seconds, then say done.', status: 'running', toolId: 'collab-bg' },
  { type: 'toolResult', id: 'collab-bg', content: CHILD, isError: false },
  { type: 'subagent', childId: CHILD, title: 'Sleep task', status: 'running' },
  { type: 'text', delta: 'A sub-agent is sleeping.' },
  { type: 'turnEnd', turnId: TURN, reason: 'endTurn' },
];
const ASK = { type: 'permission', requestId: '1000', subagent: { childId: CHILD, title: 'Sleep task' },
  request: { kind: 'command', tool: 'Bash', summary: 'sleep 40', command: 'sleep 40', detail: 'Sleep for 40 seconds', cwd: '/w' } };
const ANSWERED = { type: 'permissionSettled', requestId: '1000', decision: 'allowOnce' };
const STOPPED = { type: 'subagent', childId: CHILD, title: 'Sleep task', status: 'stopped', noLine: true };
const agents = (active) => ({ type: 'codexAgents', canStop: true, agents: [{ id: CHILD, name: 'Hume', status: active ? 'active' : 'done' }] });

/* What the parent's page shows: the request card's tag, the panel (its line, whether it is open, its rows and Stop all),
   the Working line of a turn at work, and which of send and stop the message box shows. */
function readPage() {
  const vis = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = document.querySelector('.cx-agents');
  const from = [...document.querySelectorAll('.from-sub')].filter(vis).map(t);
  return {
    from,
    panel: vis(box),
    line: box ? t(box.querySelector('.cx-agents-title')) : '',
    open: !!box && !!box.querySelector('.cx-agents-toggle[aria-expanded="true"]'),
    rows: box ? [...box.querySelectorAll('.cx-agents-row')].filter(vis).map((r) => [r.querySelector('.cx-agents-name'), r.querySelector('.cx-agents-state')].map(t).join(' ')) : [],
    stopAll: !!box && vis(box.querySelector('.cx-agents-stop')),
    working: [...document.querySelectorAll('#log .working')].some(vis),
    send: vis(document.getElementById('send')),
    stop: vis(document.getElementById('stop')),
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const opened = await CTR.codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for a sub-agent that asks after its parent\'s turn')) { await CTR.dropStandIn(call); return; }
  const { chat } = opened;
  const now = Date.now();
  const at = (i) => now - 60000 + i * 1000;
  const view = (events) => CTR.viewOf(events.map((e, i) => ({ ...e, at: at(i) })), now);
  const editor = '#workbench\\.parts\\.editor';
  try {
    /* ── the request waits ── */
    await post(chat, view([...SPAWN, ASK]));
    await say(chat, agents(true));
    const asked = await until(() => chat.evaluate(readPage).then((r) => (r.from.length ? r : null)), 10000) || await chat.evaluate(readPage);
    check(asked.from.some((s) => s === 'from subagent Sleep task'), 'the request card says the sub-agent it came from', asked.from);
    check(!asked.panel && !asked.working, 'the panel is put away under the card, and the parent shows no Working line of its own', asked);

    /* ── answered: Allow once ── */
    await post(chat, view([...SPAWN, ASK, ANSWERED]));
    await say(chat, agents(true));
    const back = await until(() => chat.evaluate(readPage).then((r) => (r.panel ? r : null)), 10000) || await chat.evaluate(readPage);
    check(back.panel && back.line === '1 background agent' && back.stopAll, 'answered, the panel is back: 1 background agent, with Stop all', back);
    await chat.click('.cx-agents-toggle', { timeout: 5000 }).catch(() => {});
    const open = await until(() => chat.evaluate(readPage).then((r) => (r.open && r.rows.length ? r : null)), 5000) || await chat.evaluate(readPage);
    check(open.open && open.rows.length === 1 && /^Hume is working/.test(open.rows[0]) && open.line === '1 background agent (@ to tag agents)',
      'opened, it lists the sub-agent: Hume is working', open);
    check(!open.working && open.send && !open.stop, 'and the parent shows no turn at work: no Working line, the send button, not the stop button', open);
    await CTR.pointerAway(chat);
    await shot('cx-bgstop-1-answered', { features: ['codex-subagent-ask-panel'], part: editor, settle: 300,
      expect: 'A Codex conversation: the message "Start a sub-agent that sleeps for 40 seconds, then says done.", the sub-agent\'s row and the reply "A sub-agent is sleeping."; over the message box the panel opened, "1 background agent (@ to tag agents)" with a square stop button at its right, and one row under it: a mark, Hume and "is working". No Working line in the log, and the message box shows the send arrow, not a stop button.' });

    /* ── Stop all ── */
    await chat.click('.cx-agents-stop', { timeout: 5000 }).catch(() => {});
    await sleep(300);
    await post(chat, view([...SPAWN, ASK, ANSWERED, STOPPED]));
    await say(chat, agents(false));
    const gone = await until(() => chat.evaluate(readPage).then((r) => (!r.panel ? r : null)), 10000) || await chat.evaluate(readPage);
    check(!gone.panel, 'after Stop all the panel goes with the stopped sub-agent', gone);
    check(!gone.working && gone.send && !gone.stop, 'and the parent still runs nothing: no Working line, the send button', gone);
    await CTR.pointerAway(chat);
    await shot('cx-bgstop-2-stopped', { features: ['codex-subagent-ask-panel'], part: editor, settle: 300,
      expect: 'The same Codex conversation after Stop all: no background agents panel over the message box, no Working line in the log, and the message box shows the send arrow, not a stop button.' });
  } finally {
    await closeTab(call, opened.uri);
    await CTR.dropStandIn(call);
  }
}

module.exports = { run, readPage };
