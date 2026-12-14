// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The user stopping a Codex conversation (abort() and stopAllBackground() of src/engines/codex/conversation.js), against
 * the stand-in app-server with test/fake-codex/stop.js, which does what Codex 0.177.4 does, and checked against what
 * Codex's own panel sends: a turn that runs is interrupted and its commands go on as background work; with no turn
 * running, every command the conversation left running is stopped; the requests that wait are answered as that panel
 * answers them before the turn is interrupted; the sub-agents still at work are stopped after.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'stop.js');
  const log = path.join(tmp('codex-stop'), 'requests.jsonl');
  const requests = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const until = async (test) => { for (let i = 0; i < 200 && !test(); i++) await wait(10); return test(); };
  /* A turn that does not end resolves nothing: the check gives up on it rather than wait for ever. */
  const within = (p) => Promise.race([p, wait(3000).then(() => null)]);
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  const open = async () => {
    const conv = await engine.createSession('/w', {});
    const events = [];
    conv.on((ev) => events.push(ev));
    return { conv, events };
  };
  const of = (conv, method) => requests().filter((r) => r.method === method && r.params && r.params.threadId === conv.id).map((r) => r.params);
  try {
    /* ── a turn that runs a command ── */
    const { conv, events } = await open();
    const sent = conv.send('stop: command');
    await until(() => events.some((e) => e.type === 'toolCall' && e.name === 'shell'));
    const call = events.find((e) => e.type === 'toolCall' && e.name === 'shell');
    const turn = (events.find((e) => e.type === 'turnStart') || {}).turnId;
    await conv.abort();
    const end = await within(sent);
    eq([end && end.reason, of(conv, 'turn/interrupt'), of(conv, 'thread/backgroundTerminals/clean').length,
      events.filter((e) => e.type === 'background').map((e) => [e.id, e.status]), conv.backgroundWork().map((w) => w.id)],
    ['aborted', [{ threadId: conv.id, turnId: turn }], 0, [[call && call.id, 'running']], [call && call.id]],
    'stopping a turn that runs a command interrupts the turn, and the command goes on as background work, as Codex leaves it');

    /* ── no turn running: every command left running is stopped ── */
    events.length = 0;
    await conv.abort();
    await until(() => events.some((e) => e.type === 'toolResult'));
    const result = events.find((e) => e.type === 'toolResult');
    eq([of(conv, 'thread/backgroundTerminals/clean'), events.filter((e) => e.type === 'background').map((e) => [e.id, e.status]), result && [result.id, result.isError],
      conv.backgroundWork(), events.some((e) => e.type === 'toolCall'), of(conv, 'turn/interrupt').length],
    [[{ threadId: conv.id }], [[call && call.id, 'done']], [call && call.id, true], [], false, 1],
    'stopped with no turn running, Codex stops every command the conversation left running (thread/backgroundTerminals/clean): each ends with a failed result, and no new call');

    /* ── requests that wait are answered as Codex's panel answers them, before the turn is interrupted ── */
    const two = await open();
    const sent2 = two.conv.send('stop: requests');
    await until(() => two.events.filter((e) => e.type === 'permission' || e.type === 'question').length === 4);
    await two.conv.abort();
    await within(sent2);
    const order = (await two.conv._server.request('test/stopLog', {})).order.filter((o) => (o.threadId || o.interrupt || o.clean) === two.conv.id);
    eq(order.map((o) => (o.answer ? [o.answer, o.result] : o.interrupt ? ['turn/interrupt'] : ['clean'])), [
      ['item/commandExecution/requestApproval', { decision: 'decline' }],
      ['item/permissions/requestApproval', { permissions: {}, scope: 'turn' }],
      ['item/tool/requestUserInput', { answers: {} }],
      ['mcpServer/elicitation/request', { action: 'decline', content: null, _meta: null }],
      ['turn/interrupt'],
    ], 'a stop answers the approval with decline, the permissions with none, the input with no answers and the MCP form with decline, then interrupts the turn');
    eq(two.events.filter((e) => e.type === 'permissionSettled' || e.type === 'questionSettled').map((e) => [e.type, e.decision || e.action]),
      [['permissionSettled', 'deny'], ['permissionSettled', 'deny'], ['questionSettled', 'decline'], ['questionSettled', 'decline']],
      'and the page is told each was settled: the approvals denied, the questions declined');

    /* ── the sub-agents still at work are stopped after ── */
    const three = await open();
    const kid = (k) => `01a2cccc-0000-7000-8000-00000000000${k}`;
    await three.conv._server.request('test/stopChildren', { parent: three.conv.id,
      listed: [{ id: kid(1), active: true, turn: { id: 'ta', status: 'inProgress' } }, { id: kid(2), active: false, turn: { id: 'tb', status: 'inProgress' } },
        { id: kid(3), active: true, turn: { id: 'tg', status: 'inProgress' } }, { id: kid(4), active: true, turn: { id: 'td', status: 'completed' } }],
      known: [{ id: kid(5), turn: { id: 'tk', status: 'inProgress' } }] });
    const sent3 = three.conv.send('stop: agents');
    await until(() => three.events.some((e) => e.type === 'subagent' && e.childId === kid(5)));
    await three.conv.abort();
    await within(sent3);
    const kids = new Set([1, 2, 3, 4, 5].map(kid));
    const listing = requests().filter((r) => r.method === 'thread/list' && r.params.ancestorThreadId === three.conv.id
      && JSON.stringify(r.params.sourceKinds) === JSON.stringify(['subAgentThreadSpawn']));
    eq([listing.length, requests().filter((r) => r.method === 'turn/interrupt' && kids.has(r.params.threadId)).map((r) => [r.params.threadId, r.params.turnId]).sort()],
      [1, [[kid(1), 'ta'], [kid(3), 'tg'], [kid(5), 'tk']]],
      'after the stop, each sub-agent Codex lists as spawned under it and active, and each it started that Codex does not list, gets turn/interrupt when its latest turn is in progress; an idle one and one whose turn is over do not');
    const stops = (await three.conv._server.request('test/stopLog', {})).order.filter((o) => kids.has(o.clean || o.interrupt));
    const at = (k, what) => stops.findIndex((o) => o[what] === k);
    eq([stops.filter((o) => o.clean).map((o) => o.clean).sort(), [1, 3, 5].map(kid).every((k) => at(k, 'clean') >= 0 && at(k, 'clean') < at(k, 'interrupt'))],
      [[kid(1), kid(3), kid(4), kid(5)], true],
      'and each of those sub-agents is first stopped of the commands it left running (thread/backgroundTerminals/clean), its turn interrupted after, as Codex\'s panel stops a sub-agent: an interrupted turn leaves its commands running');

    /* ── a stop before Codex has answered turn/start ── */
    const four = await open();
    const sent4 = four.conv.send('stop: slow');
    await until(() => of(four.conv, 'turn/start').length === 1);
    const stopping = four.conv.abort();
    await four.conv._server.request('test/stopRelease', {});
    const end4 = await within(sent4);
    await stopping;
    eq([end4 && end4.reason, of(four.conv, 'turn/interrupt').length, of(four.conv, 'thread/backgroundTerminals/clean').length], ['aborted', 1, 0],
      'a stop while the turn is starting stops that turn once Codex names it, and stops no background command');
    if (!end4) {
      const t = (four.events.find((e) => e.type === 'turnStart') || {}).turnId;
      if (t) await four.conv._server.request('turn/interrupt', { threadId: four.conv.id, turnId: t });
    }

    /* ── stopping every background command at once ── */
    const five = await open();
    for (let i = 0; i < 2; i++) {
      const s = five.conv.send('stop: command');
      await until(() => five.events.filter((e) => e.type === 'toolCall' && e.name === 'shell').length === i + 1);
      await five.conv.abort();
      await within(s);
    }
    const two5 = five.conv.backgroundWork().map((w) => w.id);
    const all = typeof five.conv.stopAllBackground === 'function' ? await five.conv.stopAllBackground() : null;
    await until(() => five.events.filter((e) => e.type === 'toolResult').length === 2);
    eq([two5.length, all, of(five.conv, 'thread/backgroundTerminals/clean'), five.conv.backgroundWork(),
      five.events.filter((e) => e.type === 'background' && e.status === 'done').map((e) => e.id).sort(), (five.conv.remoteCalls || []).includes('stopAllBackground')],
    [2, { ok: true, said: '' }, [{ threadId: five.conv.id }], [], two5.slice().sort(), true],
    'stopAllBackground() stops every command left running with one clean, as Codex\'s panel\'s "Stop all background terminals" does, and a window reaches it through the host');
    await five.conv._server.request('test/stopNoClean', { on: true });
    const s5 = five.conv.send('stop: command');
    await until(() => five.events.filter((e) => e.type === 'toolCall' && e.name === 'shell').length === 3);
    await five.conv.abort();
    await within(s5);
    const refused = typeof five.conv.stopAllBackground === 'function' ? await five.conv.stopAllBackground() : null;
    eq([refused, five.conv.backgroundWork().length], [{ ok: false, said: 'This Codex cannot stop the commands it left running.' }, 1],
      'a Codex without the clean says so, and the command is still listed');
    await five.conv._server.request('test/stopNoClean', { on: false });

    /* ── opened again, a stopped command's late end is still its call's result ── */
    const id5 = five.conv.id;
    five.conv.dispose();
    const again = await engine.session(id5, { cwd: '/w' });
    const later = [];
    again.on((ev) => later.push(ev));
    await again.history();
    await until(() => later.some((e) => e.type === 'background' && e.status === 'running'));
    const left5 = again.backgroundWork().map((w) => w.id);
    const cleanedAgain = typeof again.stopAllBackground === 'function' ? await again.stopAllBackground() : null;
    await until(() => later.some((e) => e.type === 'toolResult'));
    eq([left5.length, cleanedAgain, later.filter((e) => e.type === 'toolResult').map((e) => [e.id, e.isError]), later.filter((e) => e.type === 'toolCall').length,
      later.filter((e) => e.type === 'background').map((e) => e.status)],
    [1, { ok: true, said: '' }, [[left5[0], true]], 0, ['running', 'done']],
    'in a conversation opened again, a command the clean stopped ends with its call\'s result after the list no longer has it, and no new call');
    again.dispose();
    for (const c of [conv, two.conv, three.conv, four.conv]) c.dispose();
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }
};
