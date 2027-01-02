// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The background pill's words for the subagents of a Codex and an OpenCode conversation (media/composer.js
 * mapSummary), read against the agent map that folds the same subagents into its one card of ended work
 * (media/agent-map-graph.js): the pill counts only those still running, as a Claude Code page's does, so the count
 * under the message box and the map agree. A Codex sub-agent whose dot is stopped has finished its work, like an
 * OpenCode subagent that ended; with nothing else left the pill names them without a count, in the page's own word.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/composer');
const G = require('../../media/agent-map-graph');

const map = (o) => ({ type: 'agentMap', shown: true, me: { title: 'T', dot: 'stopped' }, background: [], detached: [], runs: [], subagents: [], ...o });
const codexSub = (dot, o = {}) => ({ key: `subagent:cx-${dot}`, kind: 'subagent', id: `cx-${dot}`, title: 'Dirac', dot, startMs: 1000, ...o });
const openSub = (o = {}) => ({ key: 'subagent:oc-1', kind: 'subagent', id: 'oc-1', title: 'Count the notes', startMs: 1000, ...o });
const ended = (o = {}) => openSub({ key: 'subagent:oc-2', id: 'oc-2', ended: true, status: 'done', summary: 'notes.txt has one line.', endMs: 2000, ...o });

test('a Codex pill counts the sub-agents still at work, not those whose dot is stopped', () => {
  assert.equal(C.mapSummary(map({ subagents: [codexSub('stopped', { unseen: true })] }), 'Codex'), 'Agents', 'a finished one alone: named, not counted');
  assert.equal(C.mapSummary(map({ subagents: [codexSub('working'), codexSub('stopped')] }), 'Codex'), '1 agent');
  assert.equal(C.mapSummary(map({ subagents: [codexSub('waiting'), codexSub('background')] }), 'Codex'), '2 agents', 'waiting and in the background both still run');
  assert.equal(C.mapSummary(map({ subagents: [codexSub('stopped')], background: [{}] }), 'Codex'), '1 terminal', 'a finished one beside a terminal left running');
  assert.equal(C.mapDot(map({ subagents: [codexSub('stopped')] }), 0, 0, 'Codex'), 'idle', 'its dot stays grey');
});

test('an OpenCode pill counts the subagents still running, not those that ended', () => {
  assert.equal(C.mapSummary(map({ subagents: [ended()] }), 'OpenCode'), 'Subagents', 'an ended one alone: named, not counted');
  assert.equal(C.mapSummary(map({ subagents: [openSub(), ended()] }), 'OpenCode'), '1 subagent');
  assert.equal(C.mapSummary(map({ subagents: [ended()], detached: [{}] }), 'OpenCode'), '1 detached');
  assert.equal(C.mapSummary(map({ subagents: [openSub(), openSub({ key: 'subagent:oc-3', id: 'oc-3' })] }), 'OpenCode'), '2 subagents');
  assert.equal(C.mapDot(map({ subagents: [ended()] }), 0, 0, 'OpenCode'), 'idle');
});

test('what the pill counts is what the map does not fold into its card of ended work', () => {
  for (const [agent, subs] of [['Codex', [codexSub('working'), codexSub('stopped', { key: 'subagent:cx-s2', id: 'cx-s2', title: 'Hume' })]],
    ['OpenCode', [openSub(), ended()]]]) {
    const m = map({ subagents: subs });
    const drawn = G.build({ map: m, now: 5000 });
    const cards = Object.values(drawn.nodes).filter((n) => n && n.kind === 'sub').length;
    assert.equal(C.mapSummary(m, agent), `1 ${agent === 'Codex' ? 'agent' : 'subagent'}`, `${agent}: the pill counts one`);
    assert.equal(cards, 1, `${agent}: the map draws one subagent's card, the other folded as ended`);
  }
});
