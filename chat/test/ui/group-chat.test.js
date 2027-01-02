// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the chat page as a group chat, on each agent's conversation: what the user wrote and what a supervisor
 * passed on for them are the user's messages; another conversation's message, a hand-off, a subagent's report and what a
 * `claude --bg` session handed back are messages of their senders; Agent Tower's and a supervisor's notices and a
 * task's end are lines of the program's, which open to the message as it came. Each agent's events are read live and
 * again as the replay of the saved conversation gives them, and both draw the same.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const messageLine = require('../../../src/message-line');
const supervisorLine = require('../../../src/supervisor-line');
const claudeNotices = require('../../../src/engines/claude/notices');
const { splitEnd } = require('../../src/notices');

const LEAD = 'fa4efa4e-2222-4000-8000-000000000002';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const PEER_CC = 'fa4efa4e-1111-4000-8000-000000000001';
const relay = (text) => `${supervisorLine.firstLine({ title: 'Fleet lead', key: LEAD })}\n${text}`;
const fromDocs = (text) => messageLine.compose({ title: 'Docs pass', sourceId: 'codex', sessionId: CX, text });
const SUP_NOTICE = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
  + '- "Fix the parser" (ses_1) finished its turn.';
const HANDOFF = 'Handoff from "Night desk" (opencode:ses_2), passed on by Agent Tower. It is not a message from the user: that conversation '
  + 'thinks what follows belongs elsewhere and hands it to you. What it wrote:\nPlease look at the build.';

/* Each row the page draws, in a word: whose message it is and its words, or a line of the program's. */
function rows(s) {
  return vm.toView(s).items.filter((i) => !i.hidden).map((i) => {
    if (i.kind === 'user') {
      if (i.supervisor) return `user, relayed by ${i.supervisor.title}: ${i.text}`;
      if (i.sender) return `${i.sender.kind || (i.sender.handoff ? 'handoff' : 'conversation')} ${i.sender.title}: ${i.text}`;
      return `user: ${i.text}`;
    }
    if (i.system) return `program: ${i.kind === 'aside' ? i.label : i.text}`;
    if (i.kind === 'text') return `agent: ${i.text}`;
    return i.kind;
  }).filter((r) => r !== 'figures');
}
const live = (engine, events) => vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), 1000);

test('an OpenCode conversation: the user\'s and the relayed messages are the user\'s, another conversation\'s and a hand-off are theirs, a notice is the program\'s, live and replayed alike', () => {
  const texts = ['Fix the flaky test.', relay('Hold the merge until the nightly run is green.'), fromDocs('The docs build passes.'), HANDOFF, SUP_NOTICE];
  const events = [];
  texts.forEach((text, i) => {
    events.push({ type: 'userMessage', text, at: 10 + i * 10 }, { type: 'turnStart', turnId: `t${i}`, at: 10 + i * 10 },
      { type: 'text', delta: `r${i}`, at: 11 + i * 10 }, { type: 'turnEnd', turnId: `t${i}`, reason: 'endTurn', at: 12 + i * 10 });
  });
  const want = ['user: Fix the flaky test.', 'agent: r0', 'user, relayed by Fleet lead: Hold the merge until the nightly run is green.', 'agent: r1',
    'conversation Docs pass: The docs build passes.', 'agent: r2', 'handoff Night desk: Please look at the build.', 'agent: r3',
    'program: Supervisor notice from Agent Tower', 'agent: r4'];
  const s = live('opencode', events);
  assert.deepEqual(rows(s), want);
  const notice = vm.toView(s).items.find((i) => i.system);
  assert.deepEqual([notice.raw, notice.text.split('\n')[0]], [SUP_NOTICE, '"Fix the parser" (ses_1) finished its turn.'], 'the line opens to the notice as it came');
  const records = texts.flatMap((text, i) => [
    { kind: 'message', at: 10 + i * 10, message: { role: 'user', content: [{ type: 'text', text }] } },
    { kind: 'message', at: 11 + i * 10, message: { role: 'assistant', content: [{ type: 'text', text: `r${i}` }] } },
  ]);
  assert.deepEqual(rows(vm.fromRecords(records)), want, 'reopened from what OpenCode saved, the same');
});

test('a Codex conversation: a message from another conversation through Agent Tower is that conversation\'s, a notice of work left running the program\'s, live and replayed alike', () => {
  const left = 'Agent Tower notice, not a message from the user: No longer running: a command this conversation left running detached. '
    + 'Its exit code cannot be known; look at its output if you need the result.';
  /* Codex gives a turn's message before the turn starts; a replay marks the notice it finds synthetic, as it was live
     (src/engines/codex/conversation.js markNotices). */
  const events = [
    { type: 'userMessage', text: relay('Run the tests again.'), at: 10 }, { type: 'turnStart', turnId: 'c1', at: 10 },
    { type: 'text', delta: 'Ran them.', at: 11 }, { type: 'turnEnd', turnId: 'c1', reason: 'endTurn', at: 12 },
    { type: 'userMessage', text: fromDocs('The docs build passes with the new flag.'), at: 20 }, { type: 'turnStart', turnId: 'c2', at: 20 },
    { type: 'text', delta: 'Noted.', at: 21 }, { type: 'turnEnd', turnId: 'c2', reason: 'endTurn', at: 22 },
    { type: 'userMessage', text: left, synthetic: true, at: 30 }, { type: 'turnStart', turnId: 'c3', at: 30, unsolicited: true },
    { type: 'text', delta: 'Checked its output.', at: 31 }, { type: 'turnEnd', turnId: 'c3', reason: 'endTurn', at: 32 },
  ];
  const want = ['user, relayed by Fleet lead: Run the tests again.', 'agent: Ran them.', 'conversation Docs pass: The docs build passes with the new flag.', 'agent: Noted.',
    'program: Agent Tower notice', 'agent: Checked its output.'];
  const s = live('codex', events);
  assert.deepEqual(rows(s), want);
  const peer = vm.toView(s).items.find((i) => i.sender);
  assert.deepEqual(peer.sender, { sourceId: 'codex', sessionId: CX, title: 'Docs pass' }, 'named by the line Agent Tower put before it, which it no longer shows');
  assert.equal(vm.toView(s).items.find((i) => i.system).raw, left);
  assert.equal(vm.head(s).byMessage, true, 'the turn the notice began is not the user\'s');
  assert.deepEqual(rows(live('codex', events.map((e) => ({ ...e })))), want, 'replayed from the rollout, the same');
});

test('a Claude Code conversation: SendMessage\'s message, a subagent\'s report and a claude --bg session\'s result are their senders\', a task\'s end and the rest of a notice the program\'s, live and replayed alike', () => {
  const bg = claudeNotices.noticeText([
    { type: 'session', kind: 'done', job: 'a1b2c3d4', name: 'Nightly soak', result: 'All 40 runs passed.', endedAt: 0, goneAt: 1 },
    { type: 'session', kind: 'blocked', job: 'e5f6a7b8', name: 'Deploy check', needs: 'a permission for Bash', goneAt: 2 },
  ]);
  const ended = '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_9</tool-use-id>\n<status>completed</status>\n<summary>Agent "Count files" finished</summary>\n<result>17 files.</result>\n</task-notification>';
  const envelope = `<cross-session-message from="uds:/run/x.sock" from-name="Release desk" from-mode="prompting">\nShip it once green.\n</cross-session-message>`;
  const events = [
    { type: 'userMessage', text: 'Count the files with a subagent.', at: 10 }, { type: 'turnStart', turnId: 'r1', at: 10 },
    { type: 'toolCall', id: 'toolu_9', name: 'Agent', input: { description: 'Count files', prompt: 'Count the files.', run_in_background: true }, at: 11 },
    { type: 'toolResult', id: 'toolu_9', content: 'Started.', isError: false, at: 12 },
    { type: 'text', delta: 'Started a subagent.', at: 13 }, { type: 'turnEnd', turnId: 'r1', reason: 'endTurn', at: 14 },
    { type: 'turnStart', turnId: 'r2', at: 20, unsolicited: true, origin: 'subagent-report' },
    { type: 'userMessage', text: 'Halfway: 9 so far.', at: 20, synthetic: true, origin: 'subagent-report', from: 'Count files' },
    { type: 'text', delta: 'Waiting for the rest.', at: 21 }, { type: 'turnEnd', turnId: 'r2', reason: 'endTurn', at: 22 },
    { type: 'turnStart', turnId: 'r3', at: 30, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: ended, at: 30, synthetic: true, origin: 'task-notification' },
    { type: 'text', delta: '17 in all.', at: 31 }, { type: 'turnEnd', turnId: 'r3', reason: 'endTurn', at: 32 },
    { type: 'turnStart', turnId: 'r4', at: 40, unsolicited: true, origin: 'peer' },
    { type: 'userMessage', text: 'Ship it once green.', at: 40, synthetic: true, origin: 'peer', from: 'Release desk', fromSession: PEER_CC },
    { type: 'text', delta: 'Will do.', at: 41 }, { type: 'turnEnd', turnId: 'r4', reason: 'endTurn', at: 42 },
    { type: 'userMessage', text: bg, synthetic: true, at: 50 }, { type: 'turnStart', turnId: 'r5', at: 50, unsolicited: true },
    { type: 'text', delta: 'Soak passed; answering the deploy check.', at: 51 }, { type: 'turnEnd', turnId: 'r5', reason: 'endTurn', at: 52 },
    { type: 'userMessage', text: relay('Merge it now.'), at: 60 }, { type: 'turnStart', turnId: 'r6', at: 60 },
    { type: 'text', delta: 'Merged.', at: 61 }, { type: 'turnEnd', turnId: 'r6', reason: 'endTurn', at: 62 },
  ];
  const want = ['user: Count the files with a subagent.', 'tool', 'agent: Started a subagent.',
    'subagent Count files: Halfway: 9 so far.', 'agent: Waiting for the rest.',
    'program: Agent "Count files" finished', 'agent: 17 in all.',
    'conversation Release desk: Ship it once green.', 'agent: Will do.',
    'job Nightly soak: All 40 runs passed.', 'program: Agent Tower notice', 'agent: Soak passed; answering the deploy check.',
    'user, relayed by Fleet lead: Merge it now.', 'agent: Merged.'];
  const s = live('claude', events);
  assert.deepEqual(rows(s), want);
  const items = vm.toView(s).items;
  assert.equal(items.some((i) => i.sender && i.text === '17 files.'), false, 'the task\'s end is its line alone, as Claude Code\'s panel draws a notice: no message of the report it brings');
  assert.deepEqual(items.find((i) => i.sender && i.sender.kind === 'job').sender, { kind: 'job', sourceId: '', sessionId: '', title: 'Nightly soak', job: 'a1b2c3d4' });
  const rest = items.find((i) => i.system && i.kind === 'aside');
  assert.equal(rest.raw, splitEnd(bg)[0], 'the notice also tells of a session waiting, and opens to all of it, without its end line');
  assert.equal(rest.text, '"Deploy check" (e5f6a7b8) is waiting for an answer: a permission for Bash', 'its line says what else it tells of');
  assert.equal(items.find((i) => i.sender && i.sender.sessionId === PEER_CC).sender.nameOnly, true, 'SendMessage\'s sender, named in the list by its session');
  /* A transcript the engine replays without its marks (an older one) brings the envelope and the task's end as text, and
     its turns name nothing that began them. */
  const plain = events.map((e) => (e.origin === 'peer' && e.type === 'userMessage' ? { type: 'userMessage', text: envelope, at: e.at }
    : e.origin === 'task-notification' && e.type === 'userMessage' ? { type: 'userMessage', text: ended, at: e.at }
      : e.type === 'turnStart' && (e.origin === 'peer' || e.origin === 'task-notification') ? { type: 'turnStart', turnId: e.turnId, at: e.at } : e));
  assert.deepEqual(rows(live('claude', plain)).map((r) => r.replace(/^conversation @Release desk/, 'conversation Release desk')), want, 'replayed without the marks, the same');
});

test('only a notice that tells of nothing but a session\'s result is left out as a line: the result is the session\'s message', () => {
  const only = claudeNotices.noticeText([{ type: 'session', kind: 'done', job: 'a1b2c3d4', name: 'Nightly soak', result: 'All passed.', endedAt: 0, goneAt: 1 }]);
  const s = live('claude', [{ type: 'userMessage', text: only, synthetic: true, at: 1 }, { type: 'turnStart', turnId: 'r1', at: 1, unsolicited: true }]);
  assert.deepEqual(rows(s), ['job Nightly soak: All passed.']);
  assert.deepEqual(vm.jobResults(only), { jobs: [{ job: 'a1b2c3d4', title: 'Nightly soak', result: 'All passed.' }], other: false, rest: [] });
  const failed = claudeNotices.noticeText([{ type: 'session', kind: 'failed', job: 'a1b2c3d4', name: 'Nightly soak', result: 'Out of memory.', endedAt: 0, goneAt: 1 }]);
  assert.deepEqual(vm.jobResults(failed), { jobs: [], other: true, rest: ['"Nightly soak" (a1b2c3d4) failed: Out of memory.'] }, 'a session that failed is news, not a result');
});

test('the page names each sender, says what it is to the conversation and what a click on its name does', () => {
  const titles = new Map([[`claude-code:${PEER_CC}`, 'Release work']]);
  assert.equal(P.senderName({ kind: 'subagent', sourceId: '', sessionId: '', title: 'Count files' }, titles), 'Count files', 'a subagent by its name, no @');
  assert.equal(P.senderName({ kind: 'job', sourceId: '', sessionId: '', title: 'Nightly soak', job: 'a1b2c3d4' }, titles), 'Nightly soak');
  assert.equal(P.senderName({ sourceId: 'claude-code', sessionId: PEER_CC, title: 'Release desk', nameOnly: true }, titles), 'Release work', 'a conversation by its title in the list');
  assert.deepEqual(['en', 'zh', 'zh-tw'].map((l) => P.speakerTag(l, { kind: 'subagent' }, false)), ['subagent', '子 agent', '子代理']);
  assert.deepEqual(['en', 'zh', 'zh-tw'].map((l) => P.speakerTag(l, { kind: 'job' }, false)), ['background job', '后台作业', '背景作業']);
  assert.deepEqual(['en', 'zh'].map((l) => P.speakerTag(l, { sourceId: 'claude-code', sessionId: LEAD }, true)), ['supervisor · not from you', '主管 · 不是你的话']);
  assert.deepEqual(['en', 'zh'].map((l) => P.speakerTag(l, { sourceId: 'opencode', sessionId: 'ses_2', handoff: true }, false)), ['handoff', '转交']);
  assert.equal(P.speakerTag('en', { sourceId: 'codex', sessionId: CX }, false), '', 'another conversation needs no word: its name says it');
  assert.equal(P.speakerTip('en', { kind: 'subagent' }, false), 'Click to show its card.');
  assert.equal(P.speakerTip('en', { kind: 'job' }, false), 'Click to show it on the agent map.');
  assert.equal(P.speakerTip('en', { sourceId: 'codex', sessionId: CX }, false), "Click to open the sender's conversation.");
  assert.equal(P.speakerTip('en', { sourceId: 'claude-code', sessionId: '' }, false), 'Sent from another Claude Code session with SendMessage');
  assert.deepEqual(['Docs pass', '@helper-a4', '  构建主管', '', '…'].map(P.speakerInitial), ['D', 'H', '构', '?', '?']);
});

test('a message a claude --bg session sends with SendMessage is named by the session, once the agent map has its session id', () => {
  const { mapOf } = require('../../src/host/agent-map');
  const SES = 'fa4efa4e-0000-4000-8000-000000000013';
  const m = mapOf({ sessionId: 'ses_a', title: 'T', activity: 'background', detached: 0, background: [
    { kind: 'session', id: 'c00adc6b', title: 'Nightly soak', pid: 0, since: 1, state: 'working', sessionId: SES },
    { kind: 'session', id: 'aa11bb22', title: 'Older', pid: 0, since: 1, state: 'working' },
  ] }, {}, {});
  assert.deepEqual(m.sessions.map((x) => [x.id, x.sessionId]), [['aa11bb22', undefined], ['c00adc6b', SES]].sort(), 'the map carries the session id the engine gave');
  const PAGE = require('./page-text').script();
  const MANAGER = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'src', 'host', 'session-manager.js'), 'utf8');
  assert.match(MANAGER, /if \(text\(ev\.sessionId, 200\)\) out\.sessionId = text\(ev\.sessionId, 200\);/, 'the session manager keeps it from the background event');
  assert.match(PAGE, /const job = listOf\(agentMap\.sessions\)\.find\(\(x\) => x && typeof x\.sessionId === 'string' && x\.sessionId\.toLowerCase\(\) === sid\);\n\s*return job \? \{ kind: 'job', sourceId: '', sessionId: '', title: String\(job\.title \|\| job\.id\), job: String\(job\.id\) \} : s;/,
    'the page names its sender by the session on the map');
  assert.match(PAGE, /const s = speakerOf\(entry\.item && entry\.item\.sender\);/);
});

test('what a subagent sends while it runs is the subagent\'s message without its envelope, put where the model read it, and a turn it begins is not the user\'s', () => {
  const mid = live('claude', [
    { type: 'userMessage', text: 'Check the build with a subagent.', at: 100 }, { type: 'turnStart', turnId: 'r1', at: 100 },
    { type: 'toolCall', id: 'toolu_x1', name: 'Agent', input: { description: 'Check the build', prompt: 'Check the build.' }, at: 101 },
    { type: 'toolResult', id: 'toolu_x1', content: 'The build passes.', isError: false, at: 140 },
    /* It came while the call ran, so its time is before the call's result: the order is the one the events came in. */
    { type: 'userMessage', text: '<agent-message from="a1b2c3">\nSUB-MID\n</agent-message>', at: 110, synthetic: true, origin: 'subagent-message', messageId: 'q-sub-1', from: 'Check the build', agentId: 'toolu_x1' },
    { type: 'text', delta: 'Done.', at: 141 }, { type: 'turnEnd', turnId: 'r1', reason: 'endTurn', at: 142 },
  ]);
  assert.deepEqual(rows(mid), ['user: Check the build with a subagent.', 'tool', 'subagent Check the build: SUB-MID', 'agent: Done.']);
  const said = vm.toView(mid).items.find((i) => i.sender);
  assert.deepEqual([said.sender.toolId, said.at, said.origin], ['toolu_x1', 110, 'subagent-message'], 'named by the call that started it, its own time kept');
  assert.equal(vm.head(mid).byMessage, false, 'in the user\'s turn the turn stays the user\'s');
  const idle = live('claude', [
    { type: 'turnStart', turnId: 'r2', at: 200, unsolicited: true, origin: 'subagent-message' },
    { type: 'userMessage', text: 'Another Claude session sent a message:\n<agent-message from="a1b2c3">\nThe soak finished.\n</agent-message>\n\nThis came from a subagent of yours.', at: 200, synthetic: true, origin: 'subagent-message', from: 'Soak', agentId: 'toolu_x2' },
    { type: 'text', delta: 'Noted.', at: 201 }, { type: 'turnEnd', turnId: 'r2', reason: 'endTurn', at: 202 },
  ]);
  assert.deepEqual(rows(idle), ['subagent Soak: The soak finished.', 'agent: Noted.'], 'the turn\'s own line gives way to it, and only the envelope\'s words are drawn');
  assert.equal(vm.head(idle).byMessage, true, 'a turn it begins is not the user\'s');
  assert.equal(vm.toView(live('claude', [{ type: 'turnStart', turnId: 'r3', at: 1, unsolicited: true, origin: 'subagent-message' }])).items[0].text,
    'Claude Code started this turn on its own, for a message from one of its subagents.', 'before its message comes, the turn says what began it');
  assert.equal(vm.agentMessageOf('no envelope'), 'no envelope');
  const report = live('claude', [{ type: 'turnStart', turnId: 'r4', at: 1 }, { type: 'userMessage', text: 'Report', at: 1, synthetic: true, origin: 'subagent-report', from: 'Soak', agentId: 'toolu_x3' }]);
  assert.equal(vm.toView(report).items.find((i) => i.sender).sender.toolId, 'toolu_x3', 'a report names it too');
});

test("on a Codex page the hover of a conversation's name, a supervisor's included, is Codex's Open this conversation", () => {
  const peer = { sourceId: 'codex', sessionId: CX };
  assert.deepEqual([P.speakerTip('en', peer, false, 'codex'), P.speakerTip('en', peer, true, 'codex'), P.speakerTip('zh', peer, true, 'codex'), P.speakerTip('zh-tw', peer, false, 'codex')],
    ['Open this conversation', 'Open this conversation', '打开这个对话', '打開這個對話']);
  assert.equal(P.speakerTip('en', peer, false, 'panel'), "Click to open the sender's conversation.");
  assert.equal(P.speakerTip('en', { kind: 'subagent' }, false, 'codex'), 'Click to show its card.', 'a subagent is no conversation');
  assert.deepEqual([P.relayWords('en', 'Fleet lead', 'codex').tip, P.relayWords('zh', 'Fleet lead', 'codex').tip, P.relayWords('en', 'Fleet lead', 'panel').tip],
    ['Open this conversation', '打开这个对话', "Click to open the supervisor's conversation."]);
  const PAGE = require('./page-text').script();
  assert.match(PAGE, /P\.fillSender\(entry\.peer, s, \{ title: senderTitle\(s\), sup: supervises\(s\), lang, langTag: LANG_TAGS\[lang\], look: LOOK \}\);/);
  assert.match(PAGE, /setPart\(p\.name, 'title', speakerTip\(lang, s, sup, look\)\);/);
  assert.match(PAGE, /P\.fillRelay\(entry\.sup, sup, \{ name: relayTitle\(sup\), lang, langTag: LANG_TAGS\[lang\], look: LOOK \}\);/);
  assert.match(PAGE, /const w = relayWords\(lang, name, look\);/);
});
