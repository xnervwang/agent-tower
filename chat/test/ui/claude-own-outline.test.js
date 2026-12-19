// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of your messages beside the log (the rail's outline) on a Claude Code page lists only the messages the user
 * typed, while the conversation runs and once it is drawn again from its transcript: none a supervisor passed on, none
 * another conversation, a subagent or a `claude --bg` session sent, and no scheduled prompt. The Codex and OpenCode
 * pages list as before. A scheduled prompt the program fired without giving its words is, on a Claude Code page, a line
 * that says what fired it and opens nothing, not an empty message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const LM = require('../../media/line-msg.js');
const VM = require('../../src/ui/view-model.js');
const H = require('../../../src/engines/claude/history.js');
const M = require('../../../src/engines/claude/mapper.js');
const { fakeEl, fakeDocument, fire } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const SUP = '0c0ffee0-0000-4000-8000-00000000a001';
const OTHER = '0c0ffee0-0000-4000-8000-00000000a002';
const SESSION = '0c0ffee0-0000-4000-8000-00000000a003';
const SUP_LINE = `Sent by the supervisor "Lead planner" (${SUP}) for the user:`;
const OTHER_LINE = `Message from "Build helper" (claude-code:${OTHER}), not from the user:`;
const JOB_NOTICE = 'Agent Tower notice, not a message from the user: News of a `claude --bg` session this conversation started.\n'
  + '- "Docs pass" (j1a2b3c4) finished. Its result: The docs build is green.';
const ENVELOPE = 'Another Claude session sent a message:\n<cross-session-message from="uds:/run/peer.sock" from-name="Peer chat" from-mode="prompting">\n'
  + 'The upload client passes again.\n</cross-session-message>';
const users = (rows) => rows.filter((r) => r.kind === 'user').map((r) => r.label);

test('with `own` the outline lists only the messages the user typed, numbered among themselves; without it every message is a row', () => {
  const items = [
    { id: 'a', kind: 'user', text: 'Fix the loader.', at: 1 },
    { id: 'b', kind: 'user', text: 'Run the tests.', at: 2, supervisor: { sessionId: SUP, title: 'Lead planner' } },
    { id: 'c', kind: 'user', text: 'Green on main.', at: 3, sender: { sourceId: 'claude-code', sessionId: OTHER, title: 'Build helper' } },
    { id: 'd', kind: 'user', text: 'Passes again.', at: 4, origin: 'peer', sender: { sourceId: '', sessionId: '', title: 'Peer chat' } },
    { id: 'e', kind: 'user', text: 'The docs build is green.', at: 5, sender: { kind: 'job', sourceId: '', sessionId: '', title: 'Docs pass', job: 'j1a2b3c4' } },
    { id: 'f', kind: 'user', text: 'Found it.', at: 6, origin: 'subagent-report', sender: { kind: 'subagent', title: 'Check save path' } },
    { id: 'g', kind: 'user', text: 'Look at the deploy again.', at: 7, wakeup: true, fired: 'Scheduled task started' },
    { id: 'h', kind: 'user', text: '', at: 8, wakeup: true, fired: 'Scheduled task started' },
    { id: 'i', kind: 'user', text: 'Handed on.', at: 9, sender: { sourceId: 'claude-code', sessionId: OTHER, title: 'Build helper', handoff: true } },
    { id: 'j', kind: 'user', text: 'A note.', at: 10, synthetic: true },
    { id: 'k', kind: 'compaction', status: 'completed', at: 11 },
    { id: 'l', kind: 'user', text: '/review now', at: 12, command: true },
    { id: 'm', kind: 'user', text: 'Withdrawn.', at: 13, hidden: true },
  ];
  const own = C.outlineRows(items, null, { own: true });
  assert.deepEqual(own.map((r) => [r.kind, r.label, r.n]), [['user', 'Fix the loader.', 1], ['compaction', 'Compacted', undefined], ['user', '/review now', 2]]);
  assert.ok(!own.some((r) => r.label === '(no text)' || r.supervisor || r.sender), 'no empty row, no compass and no sender');
  assert.equal(users(C.outlineRows(items, null)).length, 11, 'the Codex and OpenCode pages give no `own` and list every message shown');
});

const claude = (events) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...events], null, 1000);

test('while a Claude Code conversation runs, the outline leaves out what nobody typed, a scheduled prompt fired without its words too', () => {
  const m = M.createMapper({ now: () => 5000, durable: () => [] });
  const fired = m.feed({ type: 'command_lifecycle', command_uuid: 'fire-1', state: 'started', wakeup_source: 'schedule_wakeup', session_id: SESSION });
  const said = fired.find((e) => e.type === 'userMessage');
  assert.deepEqual([said && said.text, said && said.origin], ['', 'scheduled'], 'the program does not repeat the prompt of a schedule set before it started');
  const s = claude([
    { type: 'userMessage', text: 'Fix the loader.', at: 1000, messageId: 'u1' },
    { type: 'userMessage', text: `${SUP_LINE}\nRun the tests.`, at: 2000, messageId: 'u2' },
    { type: 'userMessage', text: `${OTHER_LINE}\nGreen on main.`, at: 3000, messageId: 'u3' },
    { type: 'userMessage', text: ENVELOPE, at: 4000, synthetic: true, origin: 'peer', from: 'Peer chat', messageId: 'u4' },
    { type: 'userMessage', text: JOB_NOTICE, at: 4500, synthetic: true },
    ...fired,
  ]);
  const shown = s.items.filter((it) => it.kind === 'user' && !it.hidden);
  assert.equal(shown.length, 6, 'each of them is a message in the log');
  assert.deepEqual(users(C.outlineRows(s.items, null, { own: true })), ['Fix the loader.']);
});

test('drawn again from its transcript, the outline of a Claude Code conversation lists the messages typed and the slash command, nothing else', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-outline-'));
  let n = 0;
  let parent = null;
  const recs = [];
  const rec = (r) => { n += 1; const uuid = `0c0ffee0-0000-4000-8000-${String(n).padStart(12, '0')}`; recs.push({ parentUuid: parent, isSidechain: false, sessionId: SESSION, uuid, timestamp: new Date(Date.UTC(2026, 0, 5, 10, n)).toISOString(), ...r }); parent = uuid; };
  const user = (content, more = {}) => rec({ type: 'user', message: { role: 'user', content }, ...more });
  const reply = (text) => rec({ type: 'assistant', message: { id: `msg_${n}`, type: 'message', role: 'assistant', model: 'claude-stand-in', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } });
  user('Fix the loader.', { origin: { kind: 'human' } }); reply('Fixed.');
  user([{ type: 'text', text: `${SUP_LINE}\nRun the tests.` }], { origin: { kind: 'human' } }); reply('They pass.');
  user(`${OTHER_LINE}\nGreen on main.`); reply('Good.');
  user(ENVELOPE, { isMeta: true, origin: { kind: 'peer', from: 'uds:/run/peer.sock', name: 'Peer chat' }, turnOrigin: 'peer' }); reply('Noted.');
  user(JOB_NOTICE); reply('Read it.');
  user('Look at the deploy again.', { isMeta: true, wakeupSource: 'schedule_wakeup', wakeupText: 'as_scheduled', promptSource: 'system', turnOrigin: 'scheduled' }); reply('Deployed.');
  user('<command-name>/review</command-name>\n<command-message>review</command-message>\n<command-args>now</command-args>'); reply('Reviewed.');
  const file = path.join(dir, `${SESSION}.jsonl`);
  fs.writeFileSync(file, `${recs.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const s = claude(await H.historyOf(file, {}));
  const shown = s.items.filter((it) => it.kind === 'user' && !it.hidden);
  assert.ok(shown.length >= 7, `every message is in the log (${shown.length})`);
  assert.deepEqual(users(C.outlineRows(s.items, null, { own: true })), ['Fix the loader.', '/review now']);
});

test('the Claude Code page asks for its own messages alone; the rail still counts every message', () => {
  assert.match(PAGE, /AGENT === 'Codex' \? \{ rules: true, clock: [^\n]*\} : AGENT === 'Claude Code' \? \{ own: true \} : undefined\);/);
  assert.match(PAGE, /const users = entries\.filter\(\(e\) => e\.item && e\.item\.kind === 'user' && e\.item\.hidden !== true\)\.length;\n\s*rail\.hidden = !users;/);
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

test('on a Claude Code page a scheduled prompt fired without its words is a line saying what fired it, with nothing to open', () => {
  const empty = { kind: 'user', wakeup: true, fired: 'Scheduled task started', text: '' };
  const line = LM.lineOf(empty, false, true);
  assert.deepEqual([line.kind, line.icon, line.label, line.preview, line.mark], ['wake', 'clock', 'Scheduled task started', '', true]);
  assert.equal(LM.lineOf(empty, true, true).label, '定时唤醒', 'in the badges\' language');
  assert.equal(LM.lineOf({ ...empty, fired: '' }, false, true).label, 'Scheduled wake-up');
  assert.equal(LM.lineOf({ ...empty, text: 'Look again.' }, false, true), null, 'a prompt with words keeps its box on a Claude Code page');
  assert.equal(LM.lineOf({ ...empty, text: 'Look again.' }).mark, undefined, 'and folds to a line on the other pages, as before');
  assert.equal(LM.lineOf(empty).mark, undefined, 'without `mark`, as on the other pages, as before');
  const { doc, entry } = row();
  assert.equal(LM.paint(entry, empty, { doc, time: '10:42', mark: true }), true);
  const head = entry.lineHead;
  assert.equal(head.textContent, '10:42Scheduled task started');
  assert.deepEqual([head.getAttribute('role'), head.getAttribute('aria-expanded'), head.chev.hidden], [null, null, true]);
  assert.match(entry.el.className, /\bline-mark\b/);
  fire(head, 'click');
  fire(head, 'keydown', { key: 'Enter' });
  assert.doesNotMatch(entry.el.className, /\bline-open\b/, 'a click or Enter opens no empty box');
  assert.equal(LM.paint(entry, { ...empty, text: 'Look again.' }, { doc, time: '10:42', mark: true }), false, 'once it has words its line goes');
  assert.equal(entry.lineHead, null);
  assert.doesNotMatch(entry.el.className, /\bline-(?:msg|mark|open)\b/, 'and the row is the prompt\'s box again');
  assert.match(PAGE, /LM\.paint\(entry, item, \{ doc: document, zh, time: item\.at \? stamp\(item\.at\) : '', mark: AGENT === 'Claude Code' \}\)/);
  assert.match(CSS, /#log \.msg\.user\.line-msg\.line-mark > \.line-head \{\s*cursor: default;/);
});
