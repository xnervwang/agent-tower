// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which calls stay in view in Focus view on a Claude Code page, as in Claude Code's panel: the panel draws each message
 * the program sends (each record of a transcript) as one row, and Focus view keeps a row whole when it holds words of
 * the model's, with each call in it, and folds the rows that hold none. The program sends each block of a model call as
 * a message of its own, so a call stays in view only when a message holds both words and the call (the besideWords flag
 * of src/engines/contract.js toolCall, set live by src/engines/claude/mapper.js and in a replay by history.js;
 * chat/src/ui/view-model.js; chat/media/chat.js focusHidden). A few calls stay in view whatever message they are in
 * (chat.js focusKept). Messages and records are shaped like those of Claude Code 2.1.35x; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const { historyOf } = require(path.join(C, 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const P = require(path.join(root, 'chat', 'media', 'chat.js'));
  const T0 = Date.parse('2026-12-18T09:00:00.000Z');
  const iso = (s) => new Date(T0 + s * 1000).toISOString();
  let n = 0;
  const EDIT = { file_path: '/w/a.js', old_string: 'a', new_string: 'b' };
  const READ = { file_path: '/w/a.js' };
  const MCP = { id: 'T-1' };

  /* Live: the program's assistant messages, one model call's blocks in one message or each in its own. */
  const reply = (id, content, { parent = null } = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content,
    stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: parent, session_id: SID, uuid: `as-${++n}`, timestamp: iso(n) });
  const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
  m.startTurn('turn-1');
  const live = [
    reply('msg_fake_1', [{ type: 'text', text: 'I will fix it.' }, { type: 'tool_use', id: 'toolu_fake_edit', name: 'Edit', input: EDIT }]),
    reply('msg_fake_2', [{ type: 'text', text: 'Reading it first.' }]),
    reply('msg_fake_2', [{ type: 'tool_use', id: 'toolu_fake_read', name: 'Read', input: READ }]),
    reply('msg_fake_3', [{ type: 'text', text: '(no content)' }, { type: 'tool_use', id: 'toolu_fake_bash', name: 'Bash', input: { command: 'ls' } }]),
    reply('msg_fake_4', [{ type: 'text', text: 'Looking up the issue.' }, { type: 'tool_use', id: 'toolu_fake_mcp', name: 'mcp__tracker__get_issue', input: MCP },
      { type: 'tool_use', id: 'toolu_fake_mcp2', name: 'mcp__tracker__get_issue', input: MCP }]),
  ].flatMap((msg) => m.feed(msg));
  const calls = (evs) => evs.filter((e) => e.type === 'toolCall').map((e) => [e.id, e.besideWords === true]);
  eq(calls(live), [['toolu_fake_edit', true], ['toolu_fake_read', false], ['toolu_fake_bash', false], ['toolu_fake_mcp', true], ['toolu_fake_mcp2', true]],
    'live: a call in the same message as words is marked besideWords; one in a message of its own, or next to "(no content)", is not');
  const sub = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
  sub.startTurn('turn-1');
  const subEvs = [
    reply('msg_fake_5', [{ type: 'tool_use', id: 'toolu_fake_agent', name: 'Agent', input: { description: 'Look', prompt: 'Look' } }]),
    reply('msg_fake_6', [{ type: 'text', text: 'Found it.' }, { type: 'tool_use', id: 'toolu_fake_glob', name: 'Glob', input: { pattern: '*' } }], { parent: 'toolu_fake_agent' }),
  ].flatMap((msg) => sub.feed(msg));
  const subCall = subEvs.map((e) => (e.type === 'subagent' && e.event ? e.event : e)).find((e) => e.type === 'toolCall' && e.id === 'toolu_fake_glob');
  eq(!!subCall && subCall.besideWords === undefined, true, 'a subagent\'s call is not marked: Focus view folds a subagent\'s steps');

  /* Replayed: an edit beside words and a read on its own, from the transcript's records. */
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'claude-vscode', cwd: '/w', sessionId: SID, version: '2.1.352', gitBranch: 'main', ...o })}\n`;
  const ID = (k) => `00000000-7777-4777-8777-${String(k).padStart(12, '0')}`;
  const kept = (k, id, content, s) => rec({ parentUuid: ID(k - 1), type: 'assistant', uuid: ID(k), timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 5 } } });
  const done = (k, id, s) => rec({ parentUuid: ID(k - 1), type: 'user', uuid: ID(k), timestamp: iso(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  const file = path.join(tmp('beside-words'), `${SID}.jsonl`);
  fs.writeFileSync(file, [
    rec({ parentUuid: null, type: 'user', uuid: ID(1), timestamp: iso(0), message: { role: 'user', content: 'Fix a.js.' } }),
    kept(2, 'msg_fake_1', [{ type: 'text', text: 'I will fix it.' }, { type: 'tool_use', id: 'toolu_fake_edit', name: 'Edit', input: EDIT }], 2),
    done(3, 'toolu_fake_edit', 3),
    kept(4, 'msg_fake_2', [{ type: 'text', text: 'Reading it first.' }], 4),
    kept(5, 'msg_fake_2', [{ type: 'tool_use', id: 'toolu_fake_read', name: 'Read', input: READ }], 5),
    done(6, 'toolu_fake_read', 6),
    kept(7, 'msg_fake_3', [{ type: 'text', text: 'Done.' }], 7),
  ].join(''));
  const replayed = await historyOf(file);
  eq(calls(replayed), [['toolu_fake_edit', true], ['toolu_fake_read', false]], 'replayed: a call in a record that also has words is marked besideWords; one in a record of its own is not');

  /* What Focus view shows of these calls on a page. */
  const items = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...replayed], null, undefined).items;
  const tool = (id) => items.find((it) => it.kind === 'tool' && it.toolId === id);
  eq([tool('toolu_fake_edit').besideWords, tool('toolu_fake_read').besideWords], [true, undefined], 'the page\'s row for a call beside words carries besideWords too');
  const hidden = P.focusHidden(items);
  eq([hidden.has(tool('toolu_fake_edit').id), hidden.has(tool('toolu_fake_read').id)], [false, true],
    'Focus view keeps the edit written beside the model\'s words, card and all, and folds the read in a message of its own');
  const lines = [...P.focusLines(items, hidden).values()];
  eq(lines.map((l) => l.ids), [[tool('toolu_fake_read').id]], 'the folded read gets a line, and the kept edit gets none');
  eq(P.focusHidden([{ id: 'x', kind: 'tool', turn: 't', name: 'Edit', state: 'done', besideWords: true, subagent: { childId: 's' } }]).has('x'), true,
    'a subagent\'s call stays folded beside words too');

  /* The calls Claude Code's panel keeps whatever came with them. */
  const one = (o) => !P.focusHidden([{ id: 'x', kind: 'tool', turn: 't', state: 'done', ...o }]).has('x');
  eq([one({ name: 'SendUserFile' }), one({ name: 'SendUserFile', state: 'running' }), one({ name: 'mcp__claude-vscode__suggestSession', state: 'running' })], [true, true, true],
    'the rows of a file sent to you and of a suggested session stay in view, also while their calls run');
  eq([one({ name: 'mcp__easel__chart' }), one({ name: 'mcp__easel__chart', state: 'error' })], [true, false], 'a drawn chart stays; a failed one folds');
  const findings = { findings: [], display: { written_findings: [] } };
  eq([one({ name: 'ReportFindings', input: JSON.stringify(findings) }), one({ name: 'ReportFindings', input: JSON.stringify({ findings: [] }) }),
    one({ name: 'ReportFindings', state: 'error', input: JSON.stringify(findings) })], [true, false, false], 'reported findings with a `display` field stay; findings without one, or a failed report, fold');
  eq([one({ name: 'Edit' }), one({ name: 'Bash' }), one({ name: 'mcp__tracker__get_issue' })], [false, false, false], 'any other call in a message of its own folds');
};
