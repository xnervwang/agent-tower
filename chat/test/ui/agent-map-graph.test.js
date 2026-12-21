// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map view's picture (media/agent-map-graph.js): what it draws from the agent map and the links, and the
   node ids the view takes clicks by. */
const test = require('node:test');
const assert = require('node:assert');
const G = require('../../media/agent-map-graph.js');

const links = () => ({
  key: 'claude-code:aaaa1111', title: 'Main',
  supervisors: [
    { key: 'claude-code:bbbb2222', sourceId: 'claude-code', sessionId: 'bbbb2222', title: 'Lead supervisor', lead: true, where: { kind: 'window', label: 'proj' } },
    { key: 'codex:t-obs', sourceId: 'codex', sessionId: 't-obs', title: 'Observer', lead: false, where: { kind: 'background' } },
  ],
  manages: [{ key: 'opencode:ses_x', sourceId: 'opencode', sessionId: 'ses_x', title: 'Managed one', lead: true, where: { kind: 'here' }, waitsUser: 2, doing: 1 }],
  rows: [
    { number: '1', title: 'Doing this', state: 'doing', waitingOn: '' },
    { number: '2', title: 'Ask the user', state: 'waiting', waitingOn: 'user', question: 'Ship it now?' },
    { number: '3', title: 'Wait for Codex', state: 'waiting', waitingOn: 'session', awaits: { kind: 'session', key: 'codex:t1', sourceId: 'codex', sessionId: 't1', title: 'Codex dev', mutual: true } },
    { number: '4', title: 'Wait for someone', state: 'waiting', waitingOn: 'session' },
    { number: '5', title: 'Wait for row 1', state: 'waiting', waitingOn: 'other', awaits: { kind: 'row', row: '1', title: 'Doing this', state: '' } },
    { number: '6', title: 'Not drawn', state: 'discussing', waitingOn: 'user', question: 'Later?' },
  ],
  waitedBy: [{ key: 'codex:t1', sourceId: 'codex', sessionId: 't1', title: 'Codex dev', rows: [{ number: '2', title: 'x' }, { number: '3', title: 'y' }] }],
  relays: [{ key: 'claude-code:bbbb2222', sourceId: 'claude-code', sessionId: 'bbbb2222', title: 'Lead supervisor', direction: 'in', count: 3 }],
  talks: [],
});

const byKind = (nodes, kind) => Object.entries(nodes).filter(([, n]) => n.kind === kind);

test('this conversation is one node, and each other conversation one node however it is linked', () => {
  const { code, nodes } = G.build({ links: links(), me: { title: 'Main', dot: 'working' } });
  assert.ok(code.split('\n').includes('flowchart LR'));
  assert.strictEqual(byKind(nodes, 'me').length, 1);
  const convs = byKind(nodes, 'conv').map(([, n]) => n.key).sort();
  assert.deepStrictEqual(convs, ['claude-code:bbbb2222', 'codex:t-obs', 'codex:t1', 'opencode:ses_x']);
  const lead = byKind(nodes, 'conv').find(([, n]) => n.key === 'claude-code:bbbb2222');
  assert.strictEqual(lead[1].sourceId, 'claude-code');
  assert.strictEqual(lead[1].sessionId, 'bbbb2222');
});

test('only doing and waiting rows are drawn, each waiting row joined to what it waits on', () => {
  const { code, nodes } = G.build({ links: links(), me: { title: 'Main' } });
  const rows = byKind(nodes, 'row').map(([, n]) => n.row).sort();
  assert.deepStrictEqual(rows, ['1', '2', '3', '4', '5']);
  assert.strictEqual(byKind(nodes, 'you').length, 1, 'one node for the user');
  assert.match(byKind(nodes, 'you')[0][1].tip, /Ship it now\?/);
  assert.doesNotMatch(code, /Later\?/);
  assert.strictEqual(byKind(nodes, 'unknown').length, 1, 'a row waiting on a conversation it does not name waits on ?');
  assert.match(code, /\|waits · each other\|/);
});

test('two conversations waiting on each other get a red edge; a plain wait the wait colour', () => {
  const palette = { red: '#ff0000', wait: '#ffaa00' };
  const { code } = G.build({ links: links(), me: {}, palette });
  assert.match(code, /linkStyle \d+ stroke:#ff0000,stroke-width:2\.5px/);
  assert.match(code, /linkStyle \d+ stroke:#ffaa00/);
});

test('supervisors: a lead thick, an observer dotted, and relays dashed with their count', () => {
  const { code } = G.build({ links: links(), me: {} });
  assert.match(code, /==>\|supervises\| n0/);
  assert.match(code, /-->\|observes\| n0/);
  assert.match(code, /-\.->\|relayed ×3\| n0/);
});

test('running work is drawn, ended work folded into one node unless all is shown, same titles once with ×n', () => {
  const map = {
    shown: true,
    subagents: [
      { key: 's1', kind: 'subagent', title: 'Explore' }, { key: 's2', kind: 'subagent', title: 'Explore' },
      { key: 's3', kind: 'subagent', title: 'Old one', ended: true, status: 'completed' },
    ],
    background: [{ key: 'b1', kind: 'command', command: 'npm test' }],
    sessions: [{ key: 'g1', kind: 'session', task: 'Done job', state: 'done' }],
    schedules: [{ key: 'schedule:1', kind: 'schedule', name: 'Nightly' }],
  };
  const folded = G.build({ map, me: {} });
  const subs = byKind(folded.nodes, 'sub');
  assert.strictEqual(subs.length, 1);
  assert.deepStrictEqual(subs[0][1].keys, ['s1', 's2']);
  assert.match(folded.code, /Explore ×2/);
  assert.strictEqual(byKind(folded.nodes, 'ended').length, 1);
  assert.match(folded.code, /"2 ended"/);
  assert.strictEqual(byKind(folded.nodes, 'timer').length, 1);
  const all = G.build({ map, me: {}, showAll: true });
  assert.match(all.code, /Old one/);
  assert.match(all.code, /Hide ended/);
});

test('a Codex subagent keeps the ids that open it in its tab', () => {
  const { nodes } = G.build({ map: { subagents: [{ key: 'x', kind: 'subagent', title: 'Worker', dot: 'working', source: 'codex', id: 'thread-9' }] }, me: {} });
  const [, sub] = byKind(nodes, 'sub')[0];
  assert.strictEqual(sub.sourceId, 'codex');
  assert.strictEqual(sub.sessionId, 'thread-9');
});

test('labels cannot break out of their quotes, and long titles are cut', () => {
  const { code } = G.build({ me: { title: 'A "quoted" <b>title</b> | pipe #1 that runs on for a long while' } });
  const line = code.split('\n').find((x) => x.startsWith('  n0'));
  /* <br> is the one piece of markup, between a node's lines. */
  assert.doesNotMatch(line.slice(line.indexOf('"') + 1, line.lastIndexOf('"')).replace(/<br>/g, ''), /["<>|]/);
  assert.match(line, /#quot;/);
  assert.match(line, /…/);
});

test('more conversations than MAX_CONVS are one node that counts the rest', () => {
  const many = Array.from({ length: G.MAX_CONVS + 3 }, (_, i) => ({ key: `codex:t${i}`, sourceId: 'codex', sessionId: `t${i}`, title: `Waiter ${i}`, rows: [{ number: '1', title: 'w' }] }));
  const { nodes } = G.build({ links: { waitedBy: many }, me: {} });
  assert.strictEqual(byKind(nodes, 'conv').length, G.MAX_CONVS);
  const more = byKind(nodes, 'more');
  assert.strictEqual(more.length, 1);
  assert.match(more[0][1].tip, /^3 more/);
});

test('nodeIdOf reads mermaid\'s element ids', () => {
  assert.strictEqual(G.nodeIdOf('agent-tower-map-3-flowchart-n12-5'), 'n12');
  assert.strictEqual(G.nodeIdOf('flowchart-n0-0'), 'n0');
  assert.strictEqual(G.nodeIdOf('flowchart-other-1'), '');
  assert.strictEqual(G.nodeIdOf(''), '');
});

test('without links the map part alone is drawn', () => {
  const { nodes } = G.build({ map: { subagents: [{ key: 's', kind: 'subagent', title: 'One' }] }, links: null, me: { title: 'T' } });
  assert.strictEqual(byKind(nodes, 'conv').length, 0);
  assert.strictEqual(byKind(nodes, 'sub').length, 1);
});
