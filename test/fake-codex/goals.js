// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * thread/goal/get, thread/goal/set and thread/goal/clear for test/fake-codex-app-server.js, answered as Codex answers
 * them (src/engines/codex/goals.js). Codex keeps goals in a database of its own that every process reads, so the goals
 * here live in the JSON file FAKE_CODEX_GOALS names ({ <thread id>: goal }), read again for each request: a check
 * changes one there as another process would, with no notification. A change made through the fake gives
 * thread/goal/updated or thread/goal/cleared, as Codex's does.
 *
 *   FAKE_CODEX_GOAL_HELD   a thread whose goal is not changed, with the error Codex gives when another process holds it
 *   FAKE_CODEX_NO_GOALS    when set, thread/goal/* gets the answer of a Codex that has no goals
 *   FAKE_CODEX_NO_THREAD_FEATURES   when set, experimentalFeature/list for a thread is left to the others, as for a
 *                          Codex that does not answer it
 *
 * experimentalFeature/list with a threadId answers for that thread, as Codex computes it from the thread's config: goals
 * is off when its thread/start asked for features.goals false (the dotted key, or goals in a features table), on
 * otherwise. Without a threadId it is left to the others. thread/goal/* answers the same whatever the thread's goals
 * feature, as Codex's app-server checks only its own configuration there.
 *
 * A turn whose message is "goal <status>" is one in which the model sets the conversation's goal to that status and
 * spends 100 tokens on it, which Codex reports with thread/goal/updated carrying the turn's id. One whose message is
 * "goal chain <n>" ends, and then Codex starts n more turns of the same chain by itself, as it does for an active goal,
 * each after the one before it ended and naming the first as its rootTurnId; the model marks the goal complete in the
 * last of them.
 *
 * As Codex does, a goal that spent its token budget stays budgetLimited when it is set active.
 */
const fs = require('fs');

const file = process.env.FAKE_CODEX_GOALS || '';
const held = process.env.FAKE_CODEX_GOAL_HELD || '';
let kept = {};
const read = () => {
  if (!file) return kept;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; }
};
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (all) => {
  kept = all;
  if (file) { const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all)); fs.renameSync(tmp, file); }
};
const seconds = () => Math.floor(Date.now() / 1000);

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (method === 'experimentalFeature/list' && id && !process.env.FAKE_CODEX_NO_THREAD_FEATURES) {
    const c = typeof fake.startConfigOf === 'function' ? fake.startConfigOf(id) : null;
    const off = !!c && (c['features.goals'] === false || !!(c.features && typeof c.features === 'object' && c.features.goals === false));
    fake.reply({ data: [{ name: 'goals', stage: 'stable', displayName: null, description: null, announcement: null, enabled: !off, defaultEnabled: true }], nextCursor: null });
    return true;
  }
  if (method.startsWith('thread/goal/') && process.env.FAKE_CODEX_NO_GOALS) {
    fake.fail(`Invalid request: unknown variant \`${method}\`, expected one of \`initialize\`, \`thread/start\``);
    return true;
  }
  if (method === 'thread/goal/get') {
    fake.reply({ goal: read()[id] || null });
    return true;
  }
  if (method === 'thread/goal/set' || method === 'thread/goal/clear') {
    if (id === held) {
      fake.fail(`failed to record goal instruction: thread ${id} already has an active writer`);
      return true;
    }
    const all = read();
    if (method === 'thread/goal/clear') {
      const had = !!all[id];
      delete all[id];
      write(all);
      if (had) fake.send({ method: 'thread/goal/cleared', params: { threadId: id } });
      fake.reply({ cleared: had });
      return true;
    }
    const was = all[id];
    if (!was && !params.objective) {
      fake.fail('a goal needs an objective');
      return true;
    }
    const goal = {
      threadId: id,
      objective: params.objective != null ? String(params.objective) : was.objective,
      status: params.status === 'active' && was && was.status === 'budgetLimited' ? 'budgetLimited'
        : params.status != null ? params.status : (was ? was.status : 'active'),
      tokenBudget: params.tokenBudget !== undefined ? params.tokenBudget : (was ? was.tokenBudget : null),
      tokensUsed: was ? was.tokensUsed : 0,
      timeUsedSeconds: was ? was.timeUsedSeconds : 0,
      createdAt: was ? was.createdAt : seconds(),
      updatedAt: seconds(),
    };
    all[id] = goal;
    write(all);
    fake.send({ method: 'thread/goal/updated', params: { threadId: id, turnId: null, goal } });
    fake.reply({ goal });
    return true;
  }
  if (method === 'turn/start') {
    const text = ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
    const chain = /^goal chain (\d+)$/.exec(text);
    if (chain) {
      const first = `turn-${fake.uuid()}`;
      fake.reply({ turn: { id: first, rootTurnId: first, items: [], status: 'inProgress', error: null } });
      const n = (name, p) => fake.send({ method: name, params: { threadId: id, ...p } });
      const turn = (tid, status) => ({ id: tid, rootTurnId: first, items: [], status, error: null });
      const run = (tid, k) => {
        n('turn/started', { turn: turn(tid, 'inProgress') });
        n('item/completed', { turnId: tid, item: { type: 'agentMessage', id: `msg-${tid}`, text: `Step ${k} of the goal.` } });
        const all = read();
        const was = all[id];
        if (was) {
          const goal = { ...was, status: k === Number(chain[1]) ? 'complete' : was.status, tokensUsed: (was.tokensUsed || 0) + 100, timeUsedSeconds: (was.timeUsedSeconds || 0) + 1, updatedAt: seconds() };
          all[id] = goal;
          write(all);
          n('thread/goal/updated', { turnId: tid, goal });
        }
        n('turn/completed', { turn: turn(tid, 'completed') });
        if (k < Number(chain[1])) setImmediate(() => run(`turn-${fake.uuid()}`, k + 1));
      };
      setImmediate(() => run(first, 0));
      return true;
    }
    const m = /^goal (\w+)$/.exec(text);
    if (!m) return false;
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const n = (name, p) => fake.send({ method: name, params: { threadId: id, ...p } });
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      const all = read();
      const was = all[id];
      if (was) {
        const goal = { ...was, status: m[1], tokensUsed: (was.tokensUsed || 0) + 100, updatedAt: seconds() };
        all[id] = goal;
        write(all);
        n('thread/goal/updated', { turnId, goal });
      }
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  return false;
}

module.exports = { handle };
