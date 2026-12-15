// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The turns an active goal makes Codex start, and how a goal ends (src/engines/codex/goals.js, mapper.js, pending.js):
 * each next turn of a goal is a turn of its own that Codex began, live and replayed, though Codex names the turn that
 * began the chain as its root; a goal the model marks complete is cleared, with what it achieved kept for the page; a
 * goal that spent its budget offers no Resume; a goal the user sets with words of its own is shown as the user's message
 * marked as a goal; and the pending list follows the goal as it changes.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const goals = require(path.join(dir, 'goals.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'goals.js');
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await wait(10); return f(); };
  const starts = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => `${e.turnId}${e.unsolicited ? ':unsolicited' : ''}`);

  /* ── live: the next turn of a goal, and a review's own turn ── */
  {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5, solicited: (tid) => tid === 'u1' || tid === 'rv' });
    const turn = (id, rootId, status = 'inProgress') => ({ id, rootTurnId: rootId, items: [], status, error: null });
    m.handle('turn/started', { threadId: 'th', turn: turn('u1', 'u1') });
    m.handle('item/completed', { threadId: 'th', turnId: 'u1', item: { type: 'agentMessage', id: 'a1', text: 'Goal set.' } });
    m.handle('turn/completed', { threadId: 'th', turn: turn('u1', 'u1', 'completed') });
    m.handle('turn/started', { threadId: 'th', turn: turn('g2', 'u1') });
    m.handle('turn/completed', { threadId: 'th', turn: turn('g2', 'u1', 'completed') });
    m.handle('turn/started', { threadId: 'th', turn: turn('g3', 'u1') });
    m.handle('turn/completed', { threadId: 'th', turn: turn('g3', 'u1', 'completed') });
    /* A review: Codex names the turn that asked for it on that turn's items, then starts the review's own turn. */
    m.handle('item/started', { threadId: 'th', turnId: 'rv', item: { type: 'enteredReviewMode', id: 'e1', review: 'changes' } });
    m.handle('turn/started', { threadId: 'th', turn: turn('ri', 'rv') });
    eq(starts(got), ['u1', 'g2:unsolicited', 'g3:unsolicited', 'ri'],
      'live, a turn whose chain\'s first turn has ended, as the next turn of a goal, is one Codex began itself; a review\'s own turn, which starts while the turn that asked for it runs, is not');
  }

  /* ── replayed: the same turns ── */
  {
    const said = (id, text) => ({ type: 'agentMessage', id, text });
    const evs = mapper.historyEvents({ id: 'th', turns: [
      { id: 'u1', rootTurnId: 'u1', status: 'completed', startedAt: 1797000000, completedAt: 1797000001, items: [
        { type: 'userMessage', id: 'm1', content: [{ type: 'text', text: 'Set a goal' }] }, said('a1', 'Goal set.')] },
      { id: 'g2', rootTurnId: 'u1', status: 'completed', startedAt: 1797000001, completedAt: 1797000002, items: [said('a2', 'One test still red.')] },
      { id: 'g3', rootTurnId: 'u1', status: 'completed', startedAt: 1797000002, completedAt: 1797000003, items: [said('a3', 'All green.')] },
      { id: 'ri', rootTurnId: 'rv', status: 'interrupted', items: [{ type: 'userMessage', id: 'm2', content: [{ type: 'text', text: 'Review the changes' }] }] },
      { id: 'rv', rootTurnId: 'rv', status: 'completed', items: [{ type: 'enteredReviewMode', id: 'e1', review: 'changes' }, said('a4', 'Looks fine.')] },
    ] });
    eq(evs.filter((e) => ['turnStart', 'turnEnd', 'text', 'userMessage'].includes(e.type)).map((e) => (e.type === 'turnStart' ? `start:${starts([e])[0]}` : e.type === 'turnEnd' ? `end:${e.turnId}` : e.type === 'text' ? `text:${e.delta}` : `user:${e.text}`)),
      ['start:u1', 'user:Set a goal', 'text:Goal set.', 'end:u1', 'start:g2:unsolicited', 'text:One test still red.', 'end:g2', 'start:g3:unsolicited', 'text:All green.', 'end:g3',
        'start:rv', 'text:Looks fine.', 'end:rv'],
      'replayed, each next turn of a goal is a turn of its own that Codex began, after the turn that began the chain; a review\'s own turn, kept before the turn that asked for it, still replays inside that one');
    const begun = mapper.historyEvents({ id: 'th', turns: [
      { id: 'u1', rootTurnId: 'u1', status: 'completed', items: [{ type: 'userMessage', id: 'm1', content: [{ type: 'text', text: '/goal Keep it green' }] }] },
      { id: 'u2', rootTurnId: 'u2', status: 'completed', items: [{ type: 'userMessage', id: 'm2', content: [{ type: 'text', text: '/goalie is a word' }] }] },
    ] });
    eq(begun.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.goal === true]), [['Keep it green', true], ['/goalie is a word', false]],
      'replayed, the "/goal <objective>" message that began a goal is the objective marked as the goal, and no other message is');
  }

  /* ── what the user can do to a goal Codex stopped ── */
  eq(goals.STATUSES.map((s) => [s, goals.actionsOf(s)]),
    [['active', ['pause', 'clear']], ['paused', ['resume', 'clear']], ['blocked', ['resume', 'clear']], ['usageLimited', ['resume', 'clear']],
      ['budgetLimited', ['clear']], ['complete', ['clear']]],
    'a goal that spent its token budget offers no Resume, since Codex keeps it stopped; a blocked one or one stopped at the usage limit does');

  const goalsFile = path.join(tmp('codex-goal-turns'), 'goals.json');
  fs.writeFileSync(goalsFile, '{}');
  const log = path.join(tmp('codex-goal-turns-log'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_GOALS: goalsFile, FAKE_CODEX_LOG: log } }],
    env: process.env, pendingCheckMs: 600000 });
  try {
    /* ── a goal Codex works toward until the model marks it complete ── */
    const conv = await engine.createSession('/w');
    const evs = [];
    conv.on((ev) => evs.push(ev));
    await engine.setGoal(conv.id, { objective: 'Keep the import tests green', status: 'active' });
    eq(evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.goal, e.synthetic === true]), [['Keep the import tests green', true, false]],
      'a goal the user sets with words of its own is the user\'s message, marked as a goal, before the turn Codex starts toward it');
    eq(conv.achievedGoal(), null, 'a conversation has achieved no goal before the model marks one complete');
    await conv.send('goal chain 2');
    await until(() => evs.filter((e) => e.type === 'turnEnd').length >= 3 && evs.some((e) => e.type === 'goal' && e.goal === null)
      && evs.some((e, i) => e.type === 'pending' && !e.items.length && i > evs.findIndex((x) => x.achieved)));
    const ids = evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
    eq(starts(evs).map((s) => s.endsWith(':unsolicited')), [false, true, true], 'the turn the message began is the user\'s, and the two Codex starts after it for the goal are its own');
    const done = evs.find((e) => e.type === 'goal' && e.achieved);
    eq(done && [done.goal.status, done.achieved], ['complete', { objective: 'Keep the import tests green', tokensUsed: 300, tokenBudget: null, timeUsedSeconds: 3, at: done.achieved.at, turnId: ids[2] }],
      'when the model marks the goal complete, the goal event says what was achieved: the objective, the tokens and time it took, and the turn it was marked in');
    const cleared = requests().filter((r) => r.method === 'thread/goal/clear');
    eq([cleared.length, cleared[0] && cleared[0].params, conv.goal(), evs.filter((e) => e.type === 'goal').pop().goal],
      [1, { threadId: conv.id }, null, null], 'then the goal is cleared, as Codex\'s panel clears a goal it hears is complete, and the conversation hears it is gone');
    eq(conv.achievedGoal(), done.achieved, 'achievedGoal() still gives what was achieved, for the turn it labels');
    const pend = evs.filter((e) => e.type === 'pending');
    eq(pend.length > 0 && pend[pend.length - 1].items, [], 'once the goal is achieved the conversation waits for nothing, so its host may close it');

    /* ── the pending list follows a goal changed while the conversation is idle ── */
    const mark = evs.length;
    await engine.setGoal(conv.id, { objective: 'Tidy the categories', status: 'paused' });
    await conv.resumeGoal();
    eq(evs.slice(mark).filter((e) => e.type === 'userMessage').length, 0, 'a goal set paused, or resumed, is no message of the user\'s');
    const heard = await until(() => evs.slice(mark).some((e) => e.type === 'pending' && e.items.some((i) => i.kind === 'goal')));
    await conv.pauseGoal();
    const emptied = await until(() => { const p = evs.slice(mark).filter((e) => e.type === 'pending'); return p.length > 0 && p[p.length - 1].items.length === 0; });
    eq([heard, emptied], [true, true], 'an idle conversation\'s pending list gains its goal when it is resumed and loses it when it is paused, without waiting for the next look');

    /* ── a goal that spent its token budget ── */
    await engine.setGoal(conv.id, { status: 'budgetLimited' });
    eq(conv.goal().actions, ['clear'], 'a goal that spent its budget can only be cleared');
    const refused = await conv.resumeGoal().then(() => null, (e) => [e.name, e.code, e.message]);
    eq([refused, conv.goal().status], [['EngineError', 'unsupported', 'Not resumed: its goal has spent its token budget, and Codex keeps it stopped. Clear it and set a new goal.'], 'budgetLimited'],
      'Resume on it is refused with the reason, since Codex answers with the goal still stopped');
    await conv.clearGoal();

    /* ── an edited goal adds no message ── */
    const em = evs.length;
    await engine.setGoal(conv.id, { objective: 'Keep the docs current', status: 'active' });
    await engine.setGoal(conv.id, { objective: 'Keep the docs current and short', status: 'active', edit: true });
    eq(evs.slice(em).filter((e) => e.type === 'userMessage').map((e) => [e.text, e.goal === true]), [['Keep the docs current', true]],
      'a goal set is the user\'s message, and the same goal edited afterwards is none');
    await conv.clearGoal();
    conv.dispose();

    /* ── a conversation begun with "/goal <objective>" ── */
    const fresh = await engine.createSession('/w');
    const fev = [];
    fresh.on((ev) => fev.push(ev));
    await fresh.send('/goal Keep it green');
    await engine.setGoal(fresh.id, { objective: 'Keep it green', status: 'active' });
    eq(fev.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.goal === true]), [['Keep it green', true]],
      'a conversation begun with "/goal <objective>" shows that message once, as the objective marked as the goal');
    await fresh.clearGoal();
    fresh.dispose();
  } catch (e) {
    bad(`the goal turn checks failed: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
