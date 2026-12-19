// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code subagent's call ended, in the word the Claude Code panel writes among the subagent's tool calls
 * (src/engines/claude/call-end.js), and how mapper.js puts that word on the subagent's result events (`end`) when it
 * is not Done. The results and their tool_result_meta entries are shaped like those of Claude Code 2.1.352, with
 * made-up ids.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { callEnd, notDelivered } = require(path.join(root, 'src', 'engines', 'claude', 'call-end.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const STOP = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const SAID_NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: not now';
  const end = (tool, text, isError, entry = null) => callEnd({ tool, text, isError, entry });

  eq([end('Bash', 'ok', false), end('SendMessage', '{"success":false}', false), end('SendMessage', '{"success":false,"delivery":"queued"}', false),
    end('SendMessage', '{"success":true}', false)], ['Done', 'Not delivered', 'Done', 'Done'],
  'a result that is not an error is Done, except a SendMessage the program could not deliver');
  eq([end('Read', 'Read ran, and a plugin withheld its result: secrets', true), end('Bash', 'Bash ran, and a plugin withheld its result: x', true)],
    ['Withheld', 'Failed'], 'a plugin withheld the result of one of its tools');
  eq([end('Edit', SAID_NO, true, { id: 't', non_execution_kind: 'user-rejected' }), end('Edit', STOP, true, { id: 't', non_execution_kind: 'user-rejected' }),
    end('Edit', SAID_NO, true), end('Edit', SAID_NO, true, { id: 't', non_execution_kind: 'user-rejected', call_ended: 'stopped_while_running' })],
  ['Stopped', 'Stopped', 'Failed', 'Stopped'], 'a call the user turned down that the page did not refuse itself is Stopped; one with no kind, Failed');
  eq([end('Bash', 'x', true, { id: 't', non_execution_kind: 'interrupted' }), end('Bash', '[Request interrupted by user for tool use]', true),
    end('Bash', 'x', true, { id: 't', non_execution_kind: 'unanswered' }), end('Bash', 'x', true, { id: 't', non_execution_kind: 'cut' })],
  ['Stopped', 'Failed', 'Stopped', 'Interrupted'], 'a call interrupted or left unanswered is Stopped and one cut off Interrupted; the stop line alone is Failed');
  eq([end('Bash', 'Blocked: wait', true, { id: 't', non_execution_kind: 'blocked', remedy: { long_sleep: true } }),
    end('Write', 'x', true, { id: 't', non_execution_kind: 'automode-unavailable', remedy: { kind: 'check_failed', check_failure: 'timed_out' } }),
    end('Grep', 'x', true, { id: 't', non_execution_kind: 'blocked', remedy: { long_sleep: true } })],
  ['Not run', 'Not run', 'Blocked'], 'a long wait the program refused and a call auto mode could not check both did not run; long_sleep counts only for a shell');
  eq([end('Write', 'x', true, { id: 't', non_execution_kind: 'automode-blocked' }), end('Bash', 'x', true, { id: 't', non_execution_kind: 'permission-rule' }),
    end('Bash', 'denied by hook', true, { id: 't', refused_by: 'hook' }), end('Read', 'File is in a directory that is denied by your permission settings.', true),
    end('Bash', '<tool_use_error>Blocked: sleep 600 is not allowed; use run_in_background to work around this block.</tool_use_error>', true)],
  ['Blocked', 'Blocked', 'Failed', 'Blocked', 'Blocked'], 'auto mode, a rule, a deny rule on the file and the long-wait block make a call Blocked; refused_by without a kind makes it Failed');
  eq([end('Bash', '<tool_use_error>Cancelled: parallel tool call Bash(ls) errored</tool_use_error>', true), end('Bash', 'Exit code 1', true)],
    ['Failed', 'Failed'], 'cancelled when a call running alongside it failed, with no kind, and anything else that failed is Failed');
  eq([notDelivered('not json'), notDelivered('[]')], [false, false], 'only SendMessage\'s own answer says it was not delivered');

  /* mapper.js: a subagent's call that did not run has `end` set to Not run on its result event; one that ran has no
     `end`. */
  let clock = Date.parse('2026-12-17T10:00:00.000Z');
  const m = M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '', transcript: () => '' });
  const S = 'f6a7b8c9-d0e1-4f2a-8b3c-4d5e6f7a8b92';
  const feed = (msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const asked = (id, name, input, parent) => ({ type: 'assistant', parent_tool_use_id: parent, message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const answer = (id, content, isError, parent, meta) => ({ type: 'user', parent_tool_use_id: parent, ...(meta ? { tool_result_meta: meta } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });
  m.startTurn('t1');
  const evs = feed([{ type: 'system', subtype: 'init', session_id: S, cwd: '/work', model: 'claude-x', tools: [] },
    asked('tu-a', 'Agent', { description: 'Look around', prompt: 'Look.' }, null),
    asked('tu-s', 'Bash', { command: 'sleep 600' }, 'tu-a'),
    answer('tu-s', 'Blocked: this wait is refused.', true, 'tu-a', [{ id: 'tu-s', non_execution_kind: 'blocked', remedy: { long_sleep: true } }]),
    asked('tu-l', 'Bash', { command: 'ls' }, 'tu-a'),
    answer('tu-l', 'README.md', false, 'tu-a')]);
  const ends = evs.filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult').map((e) => [e.event.id, e.event.end]);
  eq(ends, [['tu-s', 'Not run'], ['tu-l', undefined]], 'mapper.js sets `end` on a subagent\'s result when it is not Done');
};
