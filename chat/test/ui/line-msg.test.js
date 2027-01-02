// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a message that is not the user's own words folds to one line (media/line-msg.js), what chat.js does with it, and
 * the rows the view-model gives a supervisor notice relayed from another conversation and an event from outside the
 * conversation (src/ui/view-model.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const LM = require('../../media/line-msg.js');
const P = require('../../media/chat.js');
const VM = require('../../src/ui/view-model.js');
const { fakeEl, fakeDocument, fire } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();
const CSS = chatText.style();

test('a wake-up, another conversation\'s message and a subagent\'s fold to a line; your own and a supervisor\'s passed on do not', () => {
  const wake = LM.lineOf({ kind: 'user', wakeup: true, fired: 'Loop woke up', text: 'Look at the\ndeploy again.' });
  assert.deepEqual([wake.kind, wake.icon, wake.label, wake.preview], ['wake', 'clock', 'Scheduled wake-up', 'Look at the deploy again.']);
  assert.equal(wake.tip, 'Loop woke up · Sent by the wake-up this conversation set, not by you', 'what fired it and who sent it, in the hover');
  assert.equal(LM.lineOf({ kind: 'user', wakeup: true, text: 'x' }, true).label, '定时唤醒');
  const peer = LM.lineOf({ kind: 'user', text: 'The build is green.', origin: 'peer', sender: { sourceId: 'claude-code', sessionId: 's1', title: 'Build helper' } });
  assert.deepEqual([peer.kind, peer.label, peer.preview], ['message', 'Message from Build helper', 'The build is green.']);
  const sub = LM.lineOf({ kind: 'user', text: 'Found it.', origin: 'subagent-message', sender: { kind: 'subagent', title: 'Check save path' } });
  assert.deepEqual([sub.kind, sub.label], ['subagent', 'Message from Check save path']);
  assert.match(sub.tip, /subagent/, 'which says it is a subagent\'s');
  assert.equal(LM.lineOf({ kind: 'user', text: 'Done.', origin: 'subagent-report', sender: { kind: 'subagent', title: 'Check save path' } }).label, 'Report from Check save path');
  assert.equal(LM.lineOf({ kind: 'user', text: 'mine' }), null);
  assert.equal(LM.lineOf({ kind: 'user', text: 'relayed', supervisor: { title: 'Lead' }, sender: { title: 'Lead' } }), null);
  assert.equal(LM.lineOf({ kind: 'text', text: 'reply' }), null);
  assert.equal(LM.lineOf({ kind: 'user', text: 'In the group.', sender: { sourceId: 'claude-code', sessionId: 's2', title: 'Docs pass' } }), null, 'a group chat message that Agent Tower relayed keeps its box');
});

test('a hand-off keeps its box, the one Agent Tower brings and one another conversation passed on alike', () => {
  const relay = require('../../../src/supervisors/relay.js');
  const handoff = relay.handoffText('codex:00000000-0000-4000-8000-0000000000d2', 'Release checks', 'The docs need the new flag before the release.');
  const T = 1700000000000;
  const s = VM.reduceAll([
    { type: 'ui.agent', engine: 'claude' },
    { type: 'userMessage', text: handoff, at: T },
    { type: 'userMessage', text: handoff, at: T + 1000, synthetic: true, origin: 'peer', from: 'Docs pass' },
  ], VM.initialState(), T + 2000);
  const handed = s.items.filter((it) => it.kind === 'user');
  assert.equal(handed.length, 2);
  for (const it of handed) {
    assert.deepEqual([it.sender && it.sender.title, it.sender && it.sender.handoff, it.text], ['Release checks', true, 'The docs need the new flag before the release.']);
    assert.equal(LM.lineOf(it), null, `the hand-off${it.origin ? ' another conversation passed on' : ''} is a message of the conversation that handed it on, not a line`);
  }
  assert.equal(handed[1].origin, 'peer', 'the one passed on still says it came from another conversation');
  assert.ok(LM.lineOf({ ...handed[1], sender: { ...handed[1].sender, handoff: false } }), 'a message from another conversation that is no hand-off still folds');
});

function row() {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const el = fakeEl('div');
  el.className = 'msg user';
  const box = fakeEl('div');
  box.className = 'user-box';
  el.append(box);
  return { doc, entry: { el, box } };
}

test('the line goes in front of the message\'s box and opens and folds it with a click, Enter or Space', () => {
  const { doc, entry } = row();
  const item = { kind: 'user', wakeup: true, fired: 'Loop woke up', text: 'Look at the deploy again.' };
  assert.equal(LM.paint(entry, item, { doc, time: '10:42' }), true);
  const head = entry.el.children[0];
  assert.equal(head, entry.lineHead);
  assert.equal(entry.el.children[1], entry.box);
  assert.match(entry.el.className, /\bline-msg\b/);
  assert.equal(entry.el.dataset.line, 'wake');
  assert.deepEqual([head.getAttribute('role'), head.tabIndex, head.getAttribute('aria-expanded')], ['button', 0, 'false']);
  assert.equal(head.textContent, '10:42Scheduled wake-up: Look at the deploy again.');
  assert.match(head.children[1].className, /\btime\b/, 'its time styled like the times on the program\'s lines');
  fire(head, 'click');
  assert.match(entry.el.className, /\bline-open\b/);
  assert.equal(head.getAttribute('aria-expanded'), 'true');
  fire(head, 'keydown', { key: 'Enter' });
  assert.doesNotMatch(entry.el.className, /\bline-open\b/);
  fire(head, 'keydown', { key: ' ' });
  assert.match(entry.el.className, /\bline-open\b/);
  assert.equal(LM.paint(entry, { kind: 'user', text: 'mine' }, { doc }), false, 'your own message is not folded to a line');
  assert.equal(entry.lineHead, null);
  assert.doesNotMatch(entry.el.className, /line-msg|line-open/);
});

test('the page paints the line each time the row is filled, and the styles give it no box, one line cut at the column, and the box hidden until opened', () => {
  assert.match(PAGE, /paintWakeup\(entry, item\);\n\s*paintLineMsg\(entry, item\);/);
  assert.match(PAGE, /if \(LM\.paint\(entry, item, \{ doc: document, zh, time: item\.at \? stamp\(item\.at\) : '', mark: AGENT === 'Claude Code' \}\)\) entry\.unfolded = true;/);
  assert.match(CSS, /#log \.msg\.user\.line-msg:not\(\.line-open\) > :not\(\.line-head\) \{\s*display: none !important;/);
  assert.match(CSS, /#log \.msg\.user\.line-msg \.line-words \{[^}]*overflow: hidden;\s*text-overflow: ellipsis;/);
  assert.match(CSS, /#log \.msg\.user\.line-msg > \.line-head \{[^}]*white-space: nowrap;/);
});

test("in Focus view messages from another conversation or a subagent fold away; a wake-up message stays", () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't', text: 'mine' },
    { id: 'w', kind: 'user', turn: 'w', wakeup: true, text: 'Look again.' },
    { id: 'p', kind: 'user', turn: 'p', text: 'Green.', origin: 'peer', sender: { title: 'Build helper' } },
    { id: 's', kind: 'user', turn: 'p', text: 'Found it.', origin: 'subagent-message', sender: { kind: 'subagent', title: 'Check' } },
    { id: 'g', kind: 'user', turn: 'g', text: 'In the group.', sender: { title: 'Docs pass' } },
    { id: 'r', kind: 'user', turn: 'r', text: 'Relayed.', supervisor: { title: 'Lead' } },
  ];
  assert.deepEqual([...P.focusHidden(items)], ['p', 's']);
});

const reduceAll = (events) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...events], null, () => 1000);

test("a supervisor notice relayed from another conversation shows as the notice, not as that conversation's message", () => {
  const notice = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n- "Release notes" (claude:00000000-0000-4000-8000-0000000000aa) finished its turn.';
  const env = `Another Claude session sent a message:\n<cross-session-message from="uds:/run/x.sock" from-name="Agent Tower" from-mode="prompting">\n${notice}\n</cross-session-message>`;
  const s = reduceAll([{ type: 'userMessage', text: env, at: 1000, synthetic: true, origin: 'peer', from: 'Agent Tower' }]);
  const it = s.items.find((x) => x.kind === 'aside' || x.kind === 'user');
  assert.equal(it.kind, 'aside');
  assert.equal(it.system, true);
  assert.equal(it.label, 'Supervisor notice from Agent Tower');
  assert.match(it.text, /"Release notes" .* finished its turn\./);
  assert.ok(!s.items.some((x) => x.kind === 'user' && x.sender), 'no message from "Agent Tower"');
});

test('an event from outside the conversation is a line of the program\'s without its <channel> tags', () => {
  const s = reduceAll([{ type: 'userMessage', text: '<channel source="ci">The nightly build failed on main.</channel>', at: 1000, synthetic: true, origin: 'event' }]);
  const it = s.items.find((x) => x.kind === 'aside');
  /* A channel's message, named as the Claude Code panel names it: "Message from channel @ci". */
  assert.deepEqual([it.label, it.text, it.system], ['Message from channel @ci', 'The nightly build failed on main.', true]);
  /* Two channels' messages at once, or words from no channel, keep the line of an outside event, each source before its words. */
  const two = reduceAll([{ type: 'userMessage', text: '<channel source="ci">Build 12 failed.</channel>\n<channel source="pager">Disk full.</channel>', at: 1000, synthetic: true, origin: 'event' }]).items.find((x) => x.kind === 'aside');
  assert.deepEqual([two.label, two.text], ['Event from outside the conversation', 'ci: Build 12 failed.\n\npager: Disk full.']);
  const none = reduceAll([{ type: 'userMessage', text: 'A periodic check-in.', at: 1000, synthetic: true, origin: 'event' }]).items.find((x) => x.kind === 'aside');
  assert.deepEqual([none.label, none.text], ['Event from outside the conversation', 'A periodic check-in.']);
  assert.ok(!P.focusHidden(s.items).has(it.id), 'Focus view keeps the event in view');
});

test("Agent Tower's notice to a supervisor says in one line which conversations and what happened to them", () => {
  const head = 'Conversations you manage changed:\n';
  assert.equal(P.towerSummary(`- "Release notes" (claude:00000000-0000-4000-8000-0000000000a1) finished its turn. Its reply begins: Drafted.`), '"Release notes" finished its turn');
  assert.equal(P.towerSummary(`"Docs pass" (claude:a2) is waiting for the user.\n"Plan review" (claude:a3) no longer asks the user this question, which you were told of: "Ship?".`),
    '"Docs pass" is waiting for the user · "Plan review" no longer asks the user this question', 'each conversation the notice mentions, without its id');
  assert.equal(P.towerSummary(`${head}Something else happened. And more.`), 'Conversations you manage changed: Something else happened.', 'else its first sentence');
  assert.ok(P.TOWER_NOTICE.test('Supervisor notice from Agent Tower') && P.TOWER_NOTICE.test('Steward notice from Agent Tower'));
  assert.ok(!P.TOWER_NOTICE.test('Agent Tower notice'), "Agent Tower's notice of work left running is no notice to a supervisor");
  assert.ok(P.TOWER_CARD.test('Agent Tower notice') && P.TOWER_CARD.test('Supervisor notice from Agent Tower'), 'both are drawn as Agent Tower\'s card');
  assert.ok(!P.TOWER_CARD.test('Hook feedback') && !P.TOWER_CARD.test('Event from outside the conversation'), "the program's other lines keep their style");
  assert.match(PAGE, /const tower = item\.system === true && P\.TOWER_CARD\.test\(String\(item\.label \|\| ''\)\);\n\s*entry\.el\.classList\.toggle\('sys-line', item\.system === true && !tower\);/);
  assert.match(PAGE, /const tpl = \$\('towerMark'\);/, "the mark from the page's template");
  assert.match(CSS, /#log details\.aside\.tower-notice \.tn-words \{[^}]*overflow: hidden;\s*text-overflow: ellipsis;\s*white-space: nowrap;/);
});

test("a notice line whose words after the id start a sentence of their own keeps the colon before them in the summary", () => {
  const head = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n';
  const stop = '- "Release notes" (claude-code:00000000-0000-4000-8000-0000000000c1): Agent Tower stopped its process pid 7096, started 2026-03-01 09:12 UTC, '
    + 'in an extension host whose window is gone, as it was idle and its window was gone.';
  const failed = '- "Fix CI" (codex:00000000-0000-4000-8000-0000000000c2): its last turn ended with an error at 10:00, 3 minutes ago, and no turn has started since: "timeout".';
  const ended = '- "Docs pass" (claude-code:00000000-0000-4000-8000-0000000000c3) finished its turn.';
  const card = P.noticeCard(`${head}${stop}\n${failed}\n${ended}\n[End of this Agent Tower notice.]`);
  assert.equal(card.summary, '"Release notes": Agent Tower stopped its process pid 7096 · "Fix CI": its last turn ended with an error at 10:00 · "Docs pass" finished its turn',
    'the title and a sentence with its own subject are not run together; a status that goes on from the title stays after a space');
  assert.deepEqual(card.rows.map((r) => r.status.slice(0, 24)), ['Agent Tower stopped its ', 'its last turn ended with', 'finished its turn'], 'the opened rows keep their words as they were');
  assert.equal(P.towerSummary(`"Release notes" (claude:a1): Agent Tower stopped its process pid 7096, started 2026-03-01 09:12 UTC.`), '"Release notes": Agent Tower stopped its process pid 7096');
  assert.equal(P.towerSummary(`- "Release notes" (claude:a1) finished its turn.`), '"Release notes" finished its turn');
});

test("the summary line of the notice of a stop to a lead supervisor says what Agent Tower resumed", () => {
  const NA = require('../../src/notices.js');
  const RN = require('../../../src/agent-host/resume-notice.js');
  const line = (text) => P.noticeCard(NA.noticeParts(text).text).summary;
  const stop = { cause: 'update', at: Date.UTC(2026, 11, 20, 2, 31), from: '2.30.1', to: '2.30.2' };
  const a = { key: 'claude:00000000-0000-4000-8000-0000000000d1', title: 'Docs pass' };
  const b = { key: 'codex:00000000-0000-4000-8000-0000000000d2', title: 'Fix CI', reason: 'its tab could not be opened' };
  assert.equal(line(RN.leadText(stop, { resumed: [a] })),
    'An Agent Tower update from 2.30.1 to 2.30.2 at 2026-12-20 02:31 UTC stopped the turn of a conversation you lead, and Agent Tower resumed it.');
  assert.equal(line(RN.leadText(stop, { resumed: [a, a] })),
    'An Agent Tower update from 2.30.1 to 2.30.2 at 2026-12-20 02:31 UTC stopped the turns of 2 conversations you lead, and Agent Tower resumed them.');
  assert.equal(line(RN.leadText(stop, { failed: [b] })),
    'An Agent Tower update from 2.30.1 to 2.30.2 at 2026-12-20 02:31 UTC stopped the turn of a conversation you lead, and Agent Tower could not resume it.');
  assert.equal(line(RN.leadText(stop, { resumed: [a, a], failed: [b] })),
    'An Agent Tower update from 2.30.1 to 2.30.2 at 2026-12-20 02:31 UTC stopped the turns of 3 conversations you lead; Agent Tower resumed 2 and could not resume 1.');
  assert.equal(line(RN.leadText({ cause: 'restart', bootAt: Date.UTC(2026, 11, 20, 3, 0) }, { resumed: [a], failed: [b] })),
    'A machine restart stopped the turns of 2 conversations you lead; Agent Tower resumed 1 and could not resume 1.',
    'the folded card says whether they go on without opening it, after a restart too');
});

test('the summary line of the notice of a detached command that ended names the command, on every page', () => {
  /* The page gives the card the notice as it came (item.raw). */
  const line = (text) => P.noticeCard(text).summary;
  const at = Date.UTC(2026, 11, 20, 2, 31);
  const one = [{ pid: 4242, command: 'bash watch-build.sh', startedAt: at - 600000, goneAt: at, endedAt: at }];
  const two = one.concat([{ pid: 4243, command: 'npm run serve', startedAt: at - 300000, goneAt: at + 1000, endedAt: at + 1000 }]);
  const opencode = require('../../src/host/detached-ends.js').noticeText;
  const claude = require('../../../src/engines/claude/notices.js').noticeText;
  const codex = require('../../../src/engines/codex/background.js').noticeText;
  assert.equal(line(opencode(one)), 'No longer running: bash watch-build.sh', 'OpenCode');
  assert.equal(line(claude(one.map((e) => Object.assign({ type: 'detached' }, e)))), 'No longer running: bash watch-build.sh', 'Claude Code');
  assert.equal(line(codex(one)), 'No longer running: bash watch-build.sh', 'Codex');
  assert.equal(line(opencode(two)), 'No longer running: bash watch-build.sh, npm run serve', 'each command, in the order they ended');
  /* A notice worded as they were before they began with what happened, as a conversation's log may still hold. */
  const before = 'Agent Tower notice, not a message from the user: A command this conversation left running detached is no longer running. '
    + 'Its exit code cannot be known; look at its output if you need the result.\n- `bash watch-build.sh` (pid 4242, found gone 02:31)';
  assert.equal(line(before), 'A command this conversation left running detached is no longer running: bash watch-build.sh',
    'an older notice names the command after its first sentence');
});

test("the summary line of Agent Tower's notice to a new lead supervisor names the conversation without its id", () => {
  const NA = require('../../src/notices.js');
  const line = (raw) => P.towerSummary(NA.noticeParts(NA.withEnd(raw)).text);
  const head = 'Supervisor notice from Agent Tower, not a message from the user: ';
  const after = ' Before you go on with what the user asked, send it a message with steward-relay.py; Agent Tower starts that message with a line saying how you came to lead it.';
  assert.equal(line(`${head}you now lead "Docs pass" (claude:00000000-0000-4000-8000-0000000000b1), as the user chose you in the Supervisor panel.${after}`),
    'you now lead "Docs pass", as the user chose you in the Supervisor panel.', 'the name stays, its id in brackets goes');
  assert.equal(line(`${head}you now lead "Docs pass" (claude:00000000-0000-4000-8000-0000000000b1), "Fix CI" (codex:00000000-0000-4000-8000-0000000000b2), as the user asked "Lead" (claude:00000000-0000-4000-8000-0000000000b3) to move them to you.${after}`),
    'you now lead "Docs pass", "Fix CI", as the user asked "Lead" to move them to you.', 'every conversation the sentence names, the asker too');
  assert.equal(line(`${head}you now lead opencode:ses_0Ab1Cd2Ef3, as it had no lead supervisor.${after}`),
    'you now lead a conversation, as it had no lead supervisor.', 'a conversation named by its id alone');
  for (const raw of [`${head}you now lead "Docs pass" (claude:00000000-0000-4000-8000-0000000000b1), as it was moved to you.`, `${head}you now lead claude:00000000-0000-4000-8000-0000000000b1, as it was moved to you.`]) {
    assert.ok(!/0000000000b1/.test(line(raw)), `no id in ${JSON.stringify(line(raw))}`);
  }
});
