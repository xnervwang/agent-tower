// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent that asks to run a command once the turn of the parent that started it is over, on the parent's
 * page: the request card names the sub-agent in its question, in Codex's words and with no tag after it, and the
 * background agents panel is put away under it; answered, the panel lists the sub-agent again, with Stop all, and the
 * parent shows no turn at work (no Working line, the send button);
 * after Stop all the panel goes away with the stopped sub-agent, the parent still runs nothing, and the message box
 * stops asking to tag an agent, which it does only while the panel shows one. Then a sub-agent that asks
 * while its parent's turn runs, and the turn ends: the card stays open after that turn, with its answers, and answered,
 * the panel is back and the parent runs nothing. The events are those the Codex engine gives for each order on the
 * stand-in app-server (test/fake-codex/cxbgstop.js, "bgask spawn" and "bgask inturn").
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
/* The request as the engine gives it while the parent's turn runs, before the turn's reply and its end. */
const ASK_IN_TURN = { type: 'permission', requestId: '1000', toolId: 'cmd-sleep', subagent: { childId: CHILD, title: 'Sleep task' },
  request: { kind: 'command', tool: 'Bash', summary: 'sleep 40', command: 'sleep 40', detail: 'Sleep for 40 seconds', heading: 'Terminal', title: 'Sleep for 40 seconds', cwd: '/w',
    choices: [{ id: 'accept', label: 'Allow once' }, { id: 'decline', label: 'Deny' }, { id: 'cancel', label: 'Deny and stop the turn' }] } };
const IN_TURN = [...SPAWN.slice(0, -2), ASK_IN_TURN, ...SPAWN.slice(-2)];
const ANSWERED_IN_TURN = { type: 'permissionSettled', requestId: '1000', decision: 'allowOnce', choice: 'accept' };
/* A sub-agent's request asks in Codex's words that name it, with no "#from subagent" tag after the question
   (codex-timeline.js askWords). */
const ASK_WORDS = 'Do you want Sleep task to run this command?';
/* The message box's placeholder, Codex's composer's: while a sub-agent shows over it how to tag one, and once none does a
   follow-up's (codex-chrome.js placeholderOf). */
const TAG_WORDS = 'Ask for follow up changes or @ to tag an agent';
const IDLE_WORDS = 'Ask for follow-up changes';
const agents = (active) => ({ type: 'codexAgents', canStop: true, agents: [{ id: CHILD, name: 'Hume', status: active ? 'active' : 'done' }] });

/* What the parent's page shows: the open request card's question, whether a sub-agent's tag shows on it and its answers,
   the panel (its line, whether it is open, its rows and Stop all), the Working line shown while a turn runs, whether the
   message box shows send or stop, and the message box's placeholder. */
function readPage() {
  const vis = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = document.querySelector('.cx-agents');
  const open = [...document.querySelectorAll('#log .permission:not(.settled)')].filter(vis).pop();
  return {
    ask: open ? t(open.querySelector('.perm-title .perm-label')) : '',
    tag: !!open && [...open.querySelectorAll('.from-sub')].some(vis),
    card: open ? [...open.querySelectorAll('.perm-actions button[data-decision]')].filter((b) => vis(b) && !b.disabled).map(t) : [],
    panel: vis(box),
    line: box ? t(box.querySelector('.cx-agents-title')) : '',
    open: !!box && !!box.querySelector('.cx-agents-toggle[aria-expanded="true"]'),
    rows: box ? [...box.querySelectorAll('.cx-agents-row')].filter(vis).map((r) => [r.querySelector('.cx-agents-name'), r.querySelector('.cx-agents-state')].map(t).join(' ')) : [],
    stopAll: !!box && vis(box.querySelector('.cx-agents-stop')),
    working: [...document.querySelectorAll('#log .working')].some(vis),
    send: vis(document.getElementById('send')),
    stop: vis(document.getElementById('stop')),
    placeholder: document.getElementById('input') ? document.getElementById('input').placeholder : '',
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
    const asked = await until(() => chat.evaluate(readPage).then((r) => (r.ask ? r : null)), 10000) || await chat.evaluate(readPage);
    check(asked.ask === ASK_WORDS && !asked.tag, `the request card names the sub-agent it came from in its question, "${ASK_WORDS}", with no tag after it`, asked);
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
    check(open.placeholder === TAG_WORDS, `while the panel shows the sub-agent the message box says "${TAG_WORDS}"`, open.placeholder);
    await CTR.pointerAway(chat);
    await shot('cx-bgstop-1-answered', { features: ['codex-subagent-ask-panel'], part: editor, settle: 300,
      expect: 'A Codex conversation: the message "Start a sub-agent that sleeps for 40 seconds, then says done.", the sub-agent\'s row and the reply "A sub-agent is sleeping."; over the message box the panel opened, "1 background agent (@ to tag agents)" with a square stop button at its right, and one row under it: a mark, Hume and "is working". No Working line in the log, and the empty message box reads "Ask for follow up changes or @ to tag an agent" and shows the send arrow, not a stop button.' });

    /* ── Stop all ── */
    await chat.click('.cx-agents-stop', { timeout: 5000 }).catch(() => {});
    await sleep(300);
    await post(chat, view([...SPAWN, ASK, ANSWERED, STOPPED]));
    await say(chat, agents(false));
    const gone = await until(() => chat.evaluate(readPage).then((r) => (!r.panel ? r : null)), 10000) || await chat.evaluate(readPage);
    check(!gone.panel, 'after Stop all the panel goes with the stopped sub-agent', gone);
    check(!gone.working && gone.send && !gone.stop, 'and the parent still runs nothing: no Working line, the send button', gone);
    const said = await until(() => chat.evaluate(readPage).then((r) => (r.placeholder === IDLE_WORDS ? r : null)), 5000) || await chat.evaluate(readPage);
    check(said.placeholder === IDLE_WORDS, `with the panel gone the message box stops asking to tag an agent and says "${IDLE_WORDS}"`, said.placeholder);
    await CTR.pointerAway(chat);
    await shot('cx-bgstop-2-stopped', { features: ['codex-subagent-ask-panel'], part: editor, settle: 300,
      expect: 'The same Codex conversation after Stop all: no background agents panel over the message box, no Working line in the log, and the empty message box reads "Ask for follow-up changes" and shows the send arrow, not a stop button.' });

    /* ── asked while the parent's turn runs, which then ends ── */
    await post(chat, view(IN_TURN));
    await say(chat, agents(true));
    const kept = await until(() => chat.evaluate(readPage).then((r) => (r.card.length ? r : null)), 10000) || await chat.evaluate(readPage);
    check(kept.ask === ASK_WORDS && !kept.tag && kept.card.includes('Allow once') && kept.card.includes('Deny'),
      `asked while the parent's turn ran, the card stays open once that turn is over: "${ASK_WORDS}", with Allow once and Deny`, kept);
    check(!kept.panel && !kept.working, 'the panel is put away under it, and the parent shows no Working line', kept);
    await CTR.pointerAway(chat);
    await shot('cx-bgstop-3-asked-in-turn', { features: ['codex-subagent-ask-panel'], part: editor, settle: 300,
      expect: 'A Codex conversation: the message "Start a sub-agent that sleeps for 40 seconds, then says done.", the sub-agent\'s row, and the reply "A sub-agent is sleeping." with the turn over; a request card for the command sleep 40 that asks "Do you want Sleep task to run this command?", with no "#from subagent" tag after it, and the buttons Allow once, Deny and Deny and stop the turn; the message box not shown while it waits. No background agents panel at the foot of the page and no Working line in the log.' });
    await post(chat, view([...IN_TURN, ANSWERED_IN_TURN]));
    await say(chat, agents(true));
    const after = await until(() => chat.evaluate(readPage).then((r) => (r.panel ? r : null)), 10000) || await chat.evaluate(readPage);
    check(after.panel && /^1 background agent/.test(after.line) && after.stopAll && !after.card.length, 'answered, the card is no longer open and the panel is back, with Stop all', after);
    check(!after.working && after.send && !after.stop, 'and the parent shows no turn at work: no Working line, the send button', after);
  } finally {
    await closeTab(call, opened.uri);
    await CTR.dropStandIn(call);
  }
}

module.exports = { run, readPage };
