// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations (src/messages.js, src/message-line.js).
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const line = require(path.join(root, 'src', 'message-line.js'));
  const messages = require(path.join(root, 'src', 'messages.js'));
  const marks = require(path.join(root, 'src', 'title-marks.js'));
  const CHANNEL = 'claude-code-send-message';

  /* ── The first line ── */
  {
    eq(line.firstLine({ title: 'Release notes', sourceId: 'codex', sessionId: 'abc-1' }),
      'Message from "Release notes" (codex:abc-1), not from the user:', 'the first line names the sender\'s title and key');
    eq([line.cleanTitle('Fix "the" parser\nnow\u{1F451} \u{1F4E9}\uFE0F'), line.cleanTitle(' \u23F3 Temp\ttitle  '), line.cleanTitle('', 'ses_1'),
      line.cleanTitle('\u{1F451}', 'ses_2'), Array.from(line.cleanTitle('\u4E2D'.repeat(250))).length, line.cleanTitle(`${'x'.repeat(199)} y`)],
    ["Fix 'the' parser now", 'Temp title', 'ses_1', 'ses_2', 200, 'x'.repeat(199)],
    'the title loses its marks, line breaks and tabs become spaces, " becomes \', it is cut to 200 code points and trimmed, and an empty one gives the session id');
    eq(['Crowned \u{1F451}', '\u23F3 Temporary', 'Unread \u2709\uFE0E', 'Rung \u{1F514}\uFE0F now'].map((t) => line.cleanTitle(t)),
      ['Crowned \u{1F451}', '\u23F3 Temporary', 'Unread \u2709\uFE0E', 'Rung \u{1F514}\uFE0F now'].map((t) => marks.withoutMarks(t)), 'the marks taken out are the ones src/title-marks.js draws');
    eq([line.firstLine({ title: 't', sourceId: 'has space', sessionId: 'x' }), line.firstLine({ title: 't', sourceId: 'codex', sessionId: ' x' }),
      line.firstLine({ title: 't', sourceId: 'codex', sessionId: 'a\nb' }), line.firstLine({ title: 't', sourceId: 'codex', sessionId: 'y'.repeat(201) })],
    ['', '', '', ''], 'no first line for a source id or a session id it cannot carry');
    const made = line.compose({ title: 'A', sourceId: 'opencode-plus', sessionId: 'ses_X1', text: 'line one\nline two' });
    const got = line.messageFrom(made);
    eq([got && got.key, got && got.title, got && got.body, line.isMessage(made)], ['opencode-plus:ses_X1', 'A', 'line one\nline two', true],
      'a composed message is read back with its sender and its text');
    const notOnes = ['Message from "A" (codex:x), not from the user', 'Message from "A" (codex:x), not from the user: and more',
      'Message from me: hello', ' Message from "A" (codex:x), not from the user:', 'Message from "A "B" (codex:x), not from the user:',
      'Message from "A" (codex x), not from the user:', 'Message from "A" (:x), not from the user:', 'Message from "A" (codex:), not from the user:',
      `Message from "${'t'.repeat(201)}" (codex:x), not from the user:`, 'Message from "A" codex:x, not from the user:', ''];
    eq(notOnes.map((t) => line.isMessage(t)), notOnes.map(() => false),
      'only the whole line counts');
    eq([line.isMessage('Message from "A" (codex:x), not from the user:\r\nbody'), line.parse('Message from "" (codex:x), not from the user:').title,
      line.messagesIn('hi\nMessage from "A" (codex:x), not from the user:\nok\nMessage from "B" (claude-code:y), not from the user:').map((m) => m.key)],
    [true, '', ['codex:x', 'claude-code:y']], 'a trailing CR, an empty title, and several first lines in one text are all read');
  }

  /* ── Which channel ── */
  {
    const src = (id, messaging, more = {}) => Object.assign({ protocol: 1, id, label: id, features: ['messages'], messaging,
      canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) }, more);
    const native = (address) => ({ generic: true, channels: [{ id: CHANNEL, send: true, receive: true, reach: 'machine' }],
      addressOf: (c, id) => (c === CHANNEL ? address(id) : ''), instructionFor: (c, a) => `Send it with SendMessage to "${a}".` });
    const p = (source, sessionId) => ({ sourceId: source ? source.id : 'gone', sessionId, source, label: source ? source.label : 'Gone' });
    const cc = src('claude-code', native((id) => (id === 'off' ? '' : `name-${id}`)));
    eq(messages.route(p(cc, 'a'), p(cc, 'b')), { channel: CHANNEL, address: 'name-b', instruction: 'Send it with SendMessage to "name-b".' },
      'two conversations of one agent that share a native channel use it, with the receiver\'s address and the sender\'s instruction');
    eq(messages.route(p(cc, 'a'), p(cc, 'off')), { channel: 'agent-tower' }, 'a receiver with no address there now falls back to Agent Tower\'s channel');
    const codex = src('codex', { generic: true, channels: [] });
    eq([messages.route(p(cc, 'a'), p(codex, 'c')), messages.route(p(codex, 'c'), p(cc, 'a'))], [{ channel: 'agent-tower' }, { channel: 'agent-tower' }],
      'agents with no channel in common use Agent Tower\'s, both ways');
    const remote = src('claude-code', { generic: false, channels: [{ id: 'far', send: true, receive: true, reach: 'remote' }], addressOf: () => 'x', instructionFor: () => 'y' });
    eq(messages.route(p(remote, 'a'), p(remote, 'b')).channel, '', 'a channel that reaches other machines is not chosen in this version');
    const order = src('x', { generic: true, channels: [{ id: 'one', send: true, receive: true, reach: 'machine' }, { id: 'two', send: true, receive: true, reach: 'machine' }],
      addressOf: (c) => (c === 'one' ? '' : 'there'), instructionFor: (c, a) => `${c} to ${a}` });
    eq(messages.route(p(order, 'a'), p(order, 'b')), { channel: 'two', address: 'there', instruction: 'two to there' },
      'channels are tried in the sender\'s order, skipping one the receiver gives no address on');
    const sendOnly = src('x', { generic: false, channels: [{ id: 'one', send: true, receive: false, reach: 'machine' }], addressOf: () => 'a', instructionFor: () => 'i' });
    const noWords = src('x', { generic: false, channels: [{ id: 'one', send: true, receive: true, reach: 'machine' }], addressOf: () => 'a', instructionFor: () => '' });
    eq([messages.route(p(sendOnly, 'a'), p(sendOnly, 'b')).channel, messages.route(p(noWords, 'a'), p(noWords, 'b')).channel], ['', ''],
      'not where the receiver does not receive on the channel, nor where the sender gives no instruction for it');
    const quiet = src('quiet', { generic: false, channels: [] });
    const r1 = messages.route(p(quiet, 'a'), p(codex, 'c'));
    eq([r1.channel, /does not support sending messages through Agent Tower/.test(r1.reason)], ['', true], 'a sender without the shared command and no channel in common cannot send, and is told why');
    const old = { protocol: 1, id: 'old', label: 'Old Plus', canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) };
    const r2 = messages.route(p(codex, 'c'), p(old, 'o'));
    eq([r2.channel, /Old Plus's extension does not take messages/.test(r2.reason)], ['', true],
      'a receiver whose extension does not list \'messages\' gets nothing, even though it can be typed into');
    eq(messages.route(p(codex, 'c'), p(null, 'z')), { channel: 'agent-tower' }, 'a receiver whose extension is not registered in this window goes on Agent Tower\'s channel');
    const r3 = messages.route(p(old, 'o'), p(codex, 'c'));
    eq([r3.channel, /does not send messages/.test(r3.reason)], ['', true], 'a sender whose extension does not list \'messages\' cannot send');
    const throwing = src('t', { get generic() { throw new Error('no'); }, get channels() { throw new Error('no'); },
      addressOf() { throw new Error('no'); }, instructionFor() { throw new Error('no'); } });
    const badGetter = Object.defineProperty(src('b', null), 'messaging', { get() { throw new Error('no'); } });
    eq([messages.messagingOf(throwing), messages.messagingOf(badGetter), messages.route(p(badGetter, 'a'), p(codex, 'c')).channel],
      [{ generic: false, channels: [], addressOf: messages.messagingOf(throwing).addressOf, instructionFor: messages.messagingOf(throwing).instructionFor }, null, ''],
      'a part of messaging that throws when read or called counts as absent');
    eq([messages.messagingOf(throwing).addressOf(CHANNEL, 'x'), messages.messagingOf(src('w', { channels: [{ id: 'agent-tower', send: true, receive: true, reach: 'machine' },
      { id: 'k', send: true, receive: true, reach: 'nowhere' }, { id: 'k', send: true, receive: true, reach: 'machine' }, { id: 'k', send: false, receive: true, reach: 'machine' }] })).channels],
    ['', [{ id: 'k', send: true, receive: true, reach: 'machine' }]], 'channels named agent-tower, with an unknown reach, or given twice are left out');
  }

  /* ── The messages of each pair in ten minutes ── */
  {
    const home = tmp('pairs-home');
    const W = messages.WINDOW_MS, T = 1.9e12;
    const titles = { 'codex:a': 'Alpha', 'claude-code:b': 'Beta' };
    const n = [];
    for (let i = 0; i < 31; i++) n.push(await messages.countMessage(home, 'codex:a', 'claude-code:b', T + i * 1000, titles));
    eq([messages.DEFAULT_MAX, n.slice(0, 30).every((x, i) => x.counted && x.n === i + 1), [n[30].counted, n[30].n, n[30].max, n[30].retryAt]],
      [30, true, [false, 30, 30, T + W]],
      'with the default limit of 30, thirty messages in ten minutes are counted and the 31st is refused, with the time when the first of them turns ten minutes old');
    const back = await messages.countMessage(home, 'claude-code:b', 'codex:a', T + 60000);
    eq([back.counted, back.retryAt], [false, T + W], 'messages in both directions count toward the same pair');
    eq((await messages.countMessage(home, 'codex:a', 'codex:c', T + 60000)).counted, true, 'another pair is counted on its own');
    const later = await messages.countMessage(home, 'codex:a', 'claude-code:b', T + W);
    eq([later.counted, later.n], [true, 30], 'once the first message is ten minutes old the next one is sent, and the last ten minutes again hold thirty');
    const again = await messages.countMessage(home, 'claude-code:b', 'codex:a', T + W + 500);
    eq([again.counted, again.retryAt], [false, T + 1000 + W], 'the message after it waits until the second message is ten minutes old');
    eq(messages.limitNotices(home), [{ id: 'claude-code:b codex:a', a: 'codex:a', b: 'claude-code:b', at: T + 30000, n: 30, until: T + W, from: 'codex:a',
      titles: { 'codex:a': 'Alpha', 'claude-code:b': 'Beta' } }],
    'the first refusal leaves a record (the pair, the time, the count, when it can send again, the sender and both titles); later refusals within ten minutes of it leave none');
    {
      const two = tmp('pairs-two');
      await messages.writeMax(two, 2);
      const at = async (ms, from = 'codex:a', to = 'codex:b') => (await messages.countMessage(two, from, to, T + ms)).counted;
      const got = [await at(0), await at(1), await at(2), await at(5, 'codex:b', 'codex:a'), messages.limitNotices(two).map((x) => [x.at - T, x.from])];
      const later = [await at(W + 2), await at(W + 3), await at(W + 4, 'codex:b', 'codex:a'), messages.limitNotices(two).map((x) => [x.at - T, x.from])];
      eq([got, later], [[true, true, false, false, [[2, 'codex:a']]], [true, true, false, [[W + 4, 'codex:b']]]],
        'once a pair is reported it is not reported again for ten minutes; its first refusal after that replaces the record');
    }
    const quiet = await messages.countMessage(home, 'codex:a', 'claude-code:b', T + 3 * W);
    eq([quiet.counted, quiet.n, messages.limitNotices(home)], [true, 1, []], 'with no message in the last ten minutes the pair starts again, and the old record is gone');
    eq([await messages.giveBack(home, 'claude-code:b', 'codex:a', T + 3 * W), await messages.giveBack(home, 'codex:a', 'claude-code:b', T + 3 * W),
      messages.readPairs(home).pairs.find((p) => p.a === 'codex:a' && p.b === 'claude-code:b').sent], [true, false, []],
    'giveBack takes back the message counted at that time, once');
    await messages.writeMax(home, 2);
    eq([messages.readPairs(home).max, (await messages.countMessage(home, 'codex:a', 'codex:d', T + 3 * W)).max], [2, 2], 'the limit is written to the file and used from it');
    await messages.writeMax(home, 0);
    const free = [];
    for (let i = 0; i < 40; i++) free.push((await messages.countMessage(home, 'codex:e', 'codex:f', T + 3 * W + i)).counted);
    eq([messages.readPairs(home).max, free.every(Boolean)], [0, true], 'with the limit at 0 nothing is refused');
    fs.writeFileSync(path.join(home, messages.DIR, messages.PAIRS), JSON.stringify({ format: 1, max: 5, pairs: [{ a: 'codex:a', b: 'codex:b', n: 5, reset: 0, at: T }] }));
    eq(messages.readPairs(home), { max: messages.DEFAULT_MAX, pairs: [] }, 'a file of another format reads as empty');
    const lockDir = path.join(home, messages.DIR, `${messages.PAIRS}.lock`);
    fs.mkdirSync(lockDir);
    const stale = new Date(Date.now() - 60000);
    fs.utimesSync(lockDir, stale, stale);
    eq([(await messages.countMessage(home, 'codex:a', 'codex:d', T)).counted, fs.existsSync(lockDir)], [true, false], 'a lock left by a dead process is cleared');
    eq(messages.limitReason(30, 30, 'Other', 7 * 60000 - 2000), 'this conversation and "Other" have sent each other 30 messages in the last 10 minutes, '
      + 'the most the agentTower.messages.maxPerTenMinutes setting allows (now 30). They can message each other again in about 7 minutes',
    'the refusal names the count, the setting and how long until the two can message each other again');
    eq([1, 999, 1000, 59001, 60000, 60001, W].map(messages.waitWords),
      ['in 1 second', 'in 1 second', 'in 1 second', 'in 60 seconds', 'in about 1 minute', 'in about 2 minutes', 'in about 10 minutes'].map((x, i) => (i === 3 ? 'in about 1 minute' : x)),
      'the wait is in seconds under a minute and in whole minutes, rounded up, after that');
    eq([messages.moveClock(5000), (() => { const was = process.env.AGENT_TOWER_CHAT_TEST_CONTROL; process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
      try { const moved = messages.moveClock(60000); const ahead = messages.clock() - Date.now(); messages.moveClock(0); return [moved, ahead >= 59000 && ahead <= 60000]; }
      finally { if (was === undefined) delete process.env.AGENT_TOWER_CHAT_TEST_CONTROL; else process.env.AGENT_TOWER_CHAT_TEST_CONTROL = was; } })()],
    [false, [true, true]], 'the clock used for the pairs is moved ahead only in the window tests');
  }

  /* ── Requests, through a window ── */
  const viewOptions = { listWaitMs: 40, slowMs: 1e9, refreshMs: 1e9, answerPollMs: 25, messagePollMs: 30, messageClaimLaterMs: 300, messageVerifyMs: 300,
    attentionMs: 50 };
  const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let v; while (!(v = fn()) && Date.now() < end) await wait(20); return v; };
  /* Reads an answer once and removes it, as messaging.py does. */
  const answerOf = (home, key) => {
    const f = path.join(home, messages.DIR, `${key}.result.json`);
    let got = null;
    try { got = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; }
    try { fs.unlinkSync(f); } catch (_) { /* read once is enough */ }
    return got;
  };
  const ask = async (b, request, ms) => {
    const key = messages.writeRequest(b.home, request);
    return until(() => answerOf(b.home, key), ms);
  };
  const made = [];
  const typed = [];
  const conv = (sessionId, title, more = {}) => Object.assign({ sessionId, title, state: 'idle', activity: 'stopped', running: true, lastActiveAt: Date.now(), cwd: '/' }, more);
  const sourceA = (over = {}) => Object.assign({ protocol: 1, id: 'codex', label: 'Codex', features: ['messages'],
    messaging: { generic: true, channels: [] },
    madeRequest: async (id, kind, text, extra) => { made.push([id, kind, text, extra && extra.to]); return id !== 'liar'; },
    isFocused: (id) => id === 'ses-a' || id === 'liar',
    listConversations: async () => [conv('ses-a', 'Sender \u{1F4E9}'), conv('liar', 'Liar'), conv('slow', 'Slow')],
    canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) }, over);
  let answer = { outcome: 'submitted' };
  /* With takesAny, OpenCode's source takes a session id it does not list, as one would that has every engine's
     conversations in its window and does not tell them apart. */
  let takesAny = false;
  const sourceB = { protocol: 1, id: 'opencode-plus', label: 'OpenCode', features: ['messages'], messaging: { generic: true, channels: [] },
    listConversations: async () => [conv('ses_B1', 'Receiver "B"')],
    canDeliver: (id) => id === 'ses_B1' || takesAny, deliverAnswer: async (id, text) => { typed.push([id, text]); return answer; } };
  const sourceOld = { protocol: 1, id: 'old', label: 'Old Plus', listConversations: async () => [conv('o1', 'Old one')],
    canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) };
  /* The clock the window uses to count the pairs' messages. */
  let clockAt = 1.9e12;
  const b = boot(root, tmp, { viewOptions: Object.assign({ messageNow: () => clockAt }, viewOptions), config: { 'agentTower.messages.maxPerTenMinutes': 2 } });
  b.api.registerSource(sourceA());
  b.api.registerSource(sourceB);
  b.api.registerSource(sourceOld);
  await wait(150);
  const send = (from, to, text = 'Please run the tests.') => ask(b, { kind: 'send', from: { sourceId: 'codex', sessionId: from }, to, text });

  const r1 = await send('ses-a', 'opencode-plus:ses_B1');
  eq([r1 && r1.outcome, r1 && r1.count, r1 && r1.max, r1 && r1.title, typed[0]],
    ['submitted', 1, 2, "Receiver 'B'", ['ses_B1', 'Message from "Sender" (codex:ses-a), not from the user:\nPlease run the tests.']],
    'a message goes to the conversation through deliver(), its first line naming the sender, and the answer gives the outcome and the count against the limit');
  eq([made[0], fs.readdirSync(path.join(b.home, messages.DIR)).filter((n) => !n.startsWith(messages.PAIRS))], [['ses-a', 'send', 'Please run the tests.', 'opencode-plus:ses_B1'], []],
    'the sender\'s extension was asked whether the conversation made the request, with its text and target; the folder then holds only the count');
  const r2 = await send('ses-a', 'opencode-plus:ses_B1', 'Second.');
  const r3 = await send('ses-a', 'opencode-plus:ses_B1', 'Third.');
  eq([r2 && r2.outcome, r3 && r3.outcome, r3 && r3.reason, r3 && [r3.count, r3.max, r3.retryAt], typed.length],
    ['submitted', 'refused', 'this conversation and "Receiver \'B\'" have sent each other 2 messages in the last 10 minutes, the most the '
      + 'agentTower.messages.maxPerTenMinutes setting allows (now 2). They can message each other again in about 10 minutes', [2, 2, clockAt + messages.WINDOW_MS], 2],
    'with the setting at 2, the third message in ten minutes is refused, giving the count, the setting and when the two can message each other again, and is not typed');
  eq(messages.limitNotices(b.home).map((x) => [x.from, x.titles]), [['codex:ses-a', { 'codex:ses-a': 'Sender', 'opencode-plus:ses_B1': "Receiver 'B'" }]],
    'the refusal leaves the record the supervisors of either conversation are notified from, with the titles the window has');
  clockAt += messages.WINDOW_MS;
  const r4 = await send('ses-a', 'opencode-plus:ses_B1', 'Ten minutes later.');
  eq([r4 && r4.outcome, r4 && r4.count], ['submitted', 1], 'ten minutes later the two can message each other again, without the user writing in either');
  answer = { outcome: 'notReceived', reason: 'it is waiting for approval of bash in its window' };
  const r5 = await send('ses-a', 'opencode-plus:ses_B1', 'Not taken.');
  eq([r5 && r5.outcome, r5 && r5.reason, r5 && r5.count, messages.readPairs(b.home).pairs.find((p) => p.a === 'codex:ses-a').sent.length],
    ['notReceived', 'it is waiting for approval of bash in its window', 1, 1], 'for a message the receiver did not take, the answer gives its reason and the count is given back');
  answer = { outcome: 'drafted' };
  eq((await send('ses-a', 'opencode-plus:ses_B1', 'Drafted.')).outcome, 'drafted', 'a drafted outcome from the receiver comes back as it is');
  answer = { outcome: 'submitted' };
  const other = await send('ses-a', 'opencode:ses_B1', 'By the new id.');
  eq([other && other.outcome, other && other.to, other && /have sent each other 2 messages in the last 10 minutes/.test(other.reason)], ['refused', 'opencode-plus:ses_B1', true],
    'a key with OpenCode\'s other id names the conversation of the source registered as opencode-plus: the answer names it by the registered id, and its messages count as the same pair\'s');

  const liar = await send('liar', 'opencode-plus:ses_B1');
  eq([liar && liar.outcome, liar && /found no record that this conversation asked/.test(liar.reason)], ['refused', true],
    'a request the sender\'s extension does not confirm is refused');
  const refusals = await Promise.all([
    send('ses-a', 'opencode-plus:ses_B1', '   '),
    send('ses-a', 'nonsense'),
    send('ses-a', 'codex:ses-a'),
    send('ses-a', 'opencode-plus:ses_B1', 'x'.repeat(messages.MAX_TEXT + 1)),
    send('ses-a', 'old:o1'),
  ]);
  eq(refusals.map((r) => r && r.outcome), ['refused', 'refused', 'refused', 'refused', 'refused'],
    'an empty message, a target that is not a key, a message to itself, one too long, and one to an extension that does not take messages are refused');
  eq(/Old Plus's extension does not take messages/.test(refusals[4] && refusals[4].reason), true, 'the refusal of the last one names the extension');

  /* The sender's extension is slow to confirm. */
  const slow = Object.assign(sourceA({ id: 'slowsrc', label: 'Slow', madeRequest: () => new Promise(() => {}), isFocused: () => true }));
  b.api.registerSource(slow);
  await wait(100);
  const late = await ask(b, { kind: 'send', from: { sourceId: 'slowsrc', sessionId: 's1' }, to: 'opencode-plus:ses_B1', text: 'x' });
  eq([late && late.outcome, late && /found no record/.test(late.reason)], ['refused', true], 'a request whose confirmation does not come in time is refused');
  const noCheck = Object.assign(sourceA({ id: 'nocheck', label: 'No Check', madeRequest: undefined, isFocused: () => true }));
  b.api.registerSource(noCheck);
  await wait(100);
  const unchecked = await ask(b, { kind: 'send', from: { sourceId: 'nocheck', sessionId: 'n1' }, to: 'opencode-plus:ses_B1', text: 'x' });
  eq([unchecked && unchecked.outcome, unchecked && /cannot confirm that this conversation asked/.test(unchecked.reason)], ['refused', true],
    'an extension without madeRequest cannot send');

  /* Native channel between two conversations of one agent. */
  const cc = { protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['messages'], isFocused: () => true,
    messaging: { generic: true, channels: [{ id: CHANNEL, send: true, receive: true, reach: 'machine' }], addressOf: (c, id) => `name-${id}`,
      instructionFor: (c, a) => `Send it with SendMessage to "${a}".` },
    madeRequest: async () => true, listConversations: async () => [conv('c1', 'One'), conv('c2', 'Two')], canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) };
  b.api.registerSource(cc);
  await wait(150);
  const nat = await ask(b, { kind: 'send', from: { sourceId: 'claude-code', sessionId: 'c1' }, to: 'claude-code:c2', text: 'hi' });
  eq([nat && nat.outcome, nat && nat.channel, nat && nat.instruction], ['native', CHANNEL, 'Send it with SendMessage to "name-c2".'],
    'a message that has a native channel is not sent here: the answer gives the channel and how to send on it');

  const list = await ask(b, { kind: 'list', from: { sourceId: 'claude-code', sessionId: 'c1' } });
  const byKey = new Map(((list && list.conversations) || []).map((c) => [c.key, c]));
  eq([list && list.outcome, byKey.has('claude-code:c1'), byKey.get('claude-code:c2') && byKey.get('claude-code:c2').channel,
    byKey.get('claude-code:c2') && byKey.get('claude-code:c2').instruction, byKey.get('opencode-plus:ses_B1') && byKey.get('opencode-plus:ses_B1').channel,
    byKey.get('opencode-plus:ses_B1') && byKey.get('opencode-plus:ses_B1').agent, byKey.get('codex:ses-a') && byKey.get('codex:ses-a').open,
    byKey.get('old:o1') && byKey.get('old:o1').channel, list && list.max],
  ['listed', false, CHANNEL, 'Send it with SendMessage to "name-c2".', 'agent-tower', 'OpenCode', true, '', 2],
  'the list leaves out the sender and says for each conversation which agent it is, whether a window shows it, and how a message would go');

  /* A key that names one agent's source with the session id of another agent's conversation in the list. */
  {
    takesAny = true;
    const before = typed.length;
    const wrong = [];
    for (const to of ['opencode-plus:c2', 'opencode:c2']) wrong.push(await send('ses-a', to, 'Run the deploy.'));
    const said = '"Two" is Claude Code\'s conversation: send to claude-code:c2, the key the list gives';
    eq([wrong.map((r) => r && r.outcome), wrong.map((r) => r && r.reason), typed.length - before], [['refused', 'refused'], [said, said], 0],
      'is refused, under either of OpenCode\'s ids, with the key the list gives, and nothing reaches the source the key names');
    takesAny = false;
  }

  /* Who takes a request. */
  {
    const key = messages.writeRequest(b.home, { kind: 'send', from: { sourceId: 'unknown', sessionId: 'u1' }, to: 'codex:ses-a', text: 'x' });
    await wait(600);
    eq([answerOf(b.home, key), fs.existsSync(path.join(b.home, messages.DIR, `${key}.json`))], [null, true],
      'a request from an agent whose extension is not registered here is left for a window that has it');
    const away = sourceA({ id: 'away', label: 'Away', isFocused: () => false, listConversations: async () => [conv('w1', 'Away one')] });
    b.api.registerSource(away);
    await wait(100);
    const start = Date.now();
    const k2 = messages.writeRequest(b.home, { kind: 'list', from: { sourceId: 'away', sessionId: 'w1' } });
    const got = await until(() => answerOf(b.home, k2));
    eq([got && got.outcome, Date.now() - start >= viewOptions.messageClaimLaterMs], ['listed', true],
      'a window that does not show the sender waits before it takes the request');
    const old = messages.writeRequest(b.home, { kind: 'list', from: { sourceId: 'codex', sessionId: 'ses-a' } }, Date.now() - messages.LATE_MS - 1000);
    await wait(300);
    eq([answerOf(b.home, old), fs.readdirSync(path.join(b.home, messages.DIR)).filter((n) => n.startsWith(old))], [null, []],
      'a request given up on long ago is removed without an answer');
  }
  b.close();

  {
    const r = boot(root, tmp, { viewOptions, trusted: false });
    r.api.registerSource(sourceA());
    await wait(150);
    const key = messages.writeRequest(r.home, { kind: 'list', from: { sourceId: 'codex', sessionId: 'ses-a' } });
    await wait(500);
    eq(answerOf(r.home, key), null, 'in Restricted Mode a window takes no request');
    r.close();
  }

  {
    const answers = require(path.join(root, 'src', 'answers.js'));
    const got = [];
    const old = { protocol: 1, id: 'old', label: 'Old Plus', canDeliver: () => true, deliverAnswer: async (id, text) => { got.push(text); return { outcome: 'submitted' }; } };
    const via = answers.throughSources((id) => (id === 'old' ? old : null));
    let report = null;
    via.hand({ sourceId: 'old', sessionId: 'o1', text: 'x', id: 'k', message: true }, (r) => { report = r; });
    await until(() => report);
    let plain = null;
    via.hand({ sourceId: 'old', sessionId: 'o1', text: 'y', id: 'k2' }, (r) => { plain = r; });
    await until(() => plain);
    eq([report && report.outcome, report && /Old Plus in the window that has it open does not take messages/.test(report.reason), plain && plain.outcome, got],
      ['notReceived', true, 'submitted', ['y']], 'a record marked as a message is not typed into a source that does not list \'messages\'; any other record is');
  }
};
