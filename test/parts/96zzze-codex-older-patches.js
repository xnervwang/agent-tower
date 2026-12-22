// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation an older Codex wrote, replayed with its file changes. That version recorded a change only as the
 * model's call of apply_patch (a custom tool call, a function call, or a command of the shell tool that hands
 * apply_patch a patch) and its output, which thread/read leaves out, so they are read from the rollout
 * (src/engines/codex/older-calls.js) and drawn where they ran, like the file changes thread/read gives: each file with
 * its lines added and removed, and whether Codex applied it. A change thread/read gives is drawn once, a turn a newer
 * Codex wrote has its changes from thread/read alone, and a fork has those of the turns it took over from its source.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const T0 = Date.UTC(2026, 11, 9, 10, 0, 0);
  const iso = (ms) => new Date(ms).toISOString();
  let n = 0;
  const write = (rows, name = 'th') => {
    const f = path.join(tmp(`older-patches-${++n}`), `rollout-2026-12-09T10-00-00-${name}.jsonl`);
    fs.writeFileSync(f, rows.map(([at, type, payload]) => JSON.stringify({ timestamp: iso(T0 + at), type, payload })).join('\n') + '\n');
    return f;
  };
  const say = (at, text) => [[at, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], [at, 'event_msg', { type: 'agent_message', message: text }]];
  const think = (at, text) => [[at, 'response_item', { type: 'reasoning', summary: [{ type: 'summary_text', text }], content: null }], [at, 'event_msg', { type: 'agent_reasoning', text }]];
  const custom = (at, id, patch, end, output) => [[at, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: id, name: 'apply_patch', input: patch }],
    ...(end == null ? [] : [[end, 'response_item', { type: 'custom_tool_call_output', call_id: id, output }]])];
  const turnHead = (id, user, cwd = '/w') => [[0, 'turn_context', { turn_id: id, cwd, model: 'gpt-5.2-codex', effort: 'medium' }], [0, 'event_msg', { type: 'task_started', turn_id: id }],
    [0, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: user }] }], [0, 'event_msg', { type: 'user_message', message: user }]];
  const filesOf = (text) => [...String(text || '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => m[1]).join(',');
  const seq = (evs) => evs.filter((e) => ['userMessage', 'text', 'reasoning', 'toolCall'].includes(e.type))
    .map((e) => (e.type === 'text' ? `T:${e.delta}` : e.type === 'toolCall' ? (e.name === 'apply_patch' ? `P:${filesOf(e.input.patchText)}` : `C:${e.input.command}`)
      : e.type === 'reasoning' ? `R:${e.delta}` : 'U'));
  const user = (id, text) => ({ type: 'userMessage', id, content: [{ type: 'text', text }] });
  const ok = JSON.stringify({ output: 'ok\n', metadata: { exit_code: 0, duration_seconds: 0.2 } });

  const PARSER = ['*** Begin Patch', '*** Update File: src/parser.js', '@@ function parse(input) {', "-  return input.split(',');", '+  return input.match(/("[^"]*"|[^,]+)/g) || [];',
    ' }', '@@', ' // end', '+module.exports = { parse };', '*** End Patch'].join('\n');
  const NOTES = '*** Begin Patch\n*** Add File: notes.md\n+# Notes\n+Quoted commas.\n*** End Patch';
  const MOVE = "cd docs && apply_patch <<'EOF'\n*** Begin Patch\n*** Delete File: old.txt\n*** Update File: a.txt\n*** Move to: b.txt\n@@\n-alpha\n+beta\n*** End Patch\nEOF";
  const rollout = () => write([[0, 'session_meta', { id: 'th', cwd: '/w' }], ...turnHead('t1', 'Fix the parser.'),
    ...think(1000, 'Reading the parser.'),
    ...say(2000, 'The parser splits on every comma.'),
    ...custom(3000, 'call_u', PARSER, 3100, JSON.stringify({ output: 'Success. Updated the following files:\nM src/parser.js\n', metadata: { exit_code: 0, duration_seconds: 0 } })),
    [4000, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', 'npm test'], workdir: '/w' }), call_id: 'call_t' }],
    [4500, 'response_item', { type: 'function_call_output', call_id: 'call_t', output: ok }],
    ...say(5000, 'Tests pass; adding notes.'),
    [6000, 'response_item', { type: 'function_call', name: 'apply_patch', arguments: JSON.stringify({ input: NOTES }), call_id: 'call_a' }],
    [6100, 'response_item', { type: 'function_call_output', call_id: 'call_a', output: 'Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nA notes.md\n' }],
    ...think(6500, 'The old file can go.'),
    [7000, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['bash', '-lc', MOVE], workdir: '/w' }), call_id: 'call_d' }],
    [7100, 'response_item', { type: 'function_call_output', call_id: 'call_d', output: JSON.stringify({ output: 'Success. Updated the following files:\nD old.txt\nM b.txt\n', metadata: { exit_code: 0 } }) }],
    ...say(8000, 'Three more tries.'),
    ...custom(9000, 'call_f', '*** Begin Patch\n*** Update File: missing.js\n@@\n-foo\n+bar\n*** End Patch', 9100, 'apply_patch verification failed: Failed to find expected lines in /w/missing.js:\nfoo'),
    ...custom(9200, 'call_r', '*** Begin Patch\n*** Add File: secret.txt\n+do not write\n*** End Patch', 9300, 'patch rejected by user'),
    ...custom(9400, 'call_n', '*** Begin Patch\n*** Update File: z.js\n@@\n-a\n+b\n*** End Patch', null, null),
    ...say(10000, 'Done.'),
    [11000, 'event_msg', { type: 'task_complete', turn_id: 't1' }]]);
  const items = [user('item-1', 'Fix the parser.'), { type: 'reasoning', id: 'item-2', summary: ['Reading the parser.'], content: [] },
    { type: 'agentMessage', id: 'item-3', text: 'The parser splits on every comma.' }, { type: 'agentMessage', id: 'item-4', text: 'Tests pass; adding notes.' },
    { type: 'reasoning', id: 'item-5', summary: ['The old file can go.'], content: [] }, { type: 'agentMessage', id: 'item-6', text: 'Three more tries.' },
    { type: 'agentMessage', id: 'item-7', text: 'Done.' }];
  const threadOf = (file, its = items) => ({ id: 'th', path: file, cwd: '/w', turns: [{ id: 't1', status: 'completed', startedAt: T0 / 1000, completedAt: (T0 + 11000) / 1000, items: its }] });

  await section('an older Codex\'s file changes', async () => {
    const evs = mapper.historyEvents(threadOf(rollout()));
    eq(seq(evs), ['U', 'R:Reading the parser.', 'T:The parser splits on every comma.', 'P:/w/src/parser.js', "C:bash -lc 'npm test'", 'T:Tests pass; adding notes.',
      'P:/w/notes.md', 'R:The old file can go.', 'P:/w/docs/old.txt,/w/docs/a.txt', 'T:Three more tries.', 'P:/w/missing.js', 'P:/w/secret.txt', 'P:/w/z.js', 'T:Done.'],
    'each file change sits where it ran among the commands, after the reasoning and message before it and before the message after it');
    const calls = evs.filter((e) => e.type === 'toolCall' && e.name === 'apply_patch');
    eq(calls.map((c) => [c.id, c.at, c.input.path]), [['call_u', T0 + 3000, '/w/src/parser.js'], ['call_a', T0 + 6000, '/w/notes.md'], ['call_d', T0 + 7000, '/w/docs/old.txt'],
      ['call_f', T0 + 9000, '/w/missing.js'], ['call_r', T0 + 9200, '/w/secret.txt'], ['call_n', T0 + 9400, '/w/z.js']],
    'each is a call of apply_patch at the time the model made it, naming its first file in the folder it ran in: the custom tool\'s, the function\'s and the one a shell command handed a patch after changing to a folder');
    eq(calls[0].input.patchText, ['*** Begin Patch', '*** Update File: /w/src/parser.js', '@@ function parse(input) {', "-  return input.split(',');", '+  return input.match(/("[^"]*"|[^,]+)/g) || [];',
      ' }', '@@', ' // end', '+module.exports = { parse };', '*** End Patch'].join('\n'), 'an updated file\'s patch keeps its hunks as they are in the model\'s patch');
    eq(calls[2].input.patchText, '*** Begin Patch\n*** Delete File: /w/docs/old.txt\n*** Update File: /w/docs/a.txt\n*** Move to: /w/docs/b.txt\n@@\n-alpha\n+beta\n*** End Patch',
      'a deleted file and a moved one, in the folder the command changed to');
    const results = evs.filter((e) => e.type === 'toolResult' && calls.some((c) => c.id === e.id));
    eq(results.map((r) => [r.id, r.content, r.isError, r.at]), [['call_u', '/w/src/parser.js', false, T0 + 3100], ['call_a', '/w/notes.md', false, T0 + 6100],
      ['call_d', '/w/docs/old.txt\n/w/docs/a.txt', false, T0 + 7100], ['call_f', 'The change could not be written:\n/w/missing.js', true, T0 + 9100],
      ['call_r', 'The change was declined.', true, T0 + 9300], ['call_n', '/w/z.js', false, 0]],
    'each result is applied, failed or declined by what its version of the tool reported (an exit code, the files it updated, a verification failure, a rejection), and a call with no output is still in progress, as in thread/read');
    eq(evs.filter((e) => e.type === 'other' && e.kind === 'turn/diff/updated').length, 0,
      'the turn has no change card for them: its diff opens files at their lines and its Undo puts back the changes Codex keeps, of which an older Codex\'s patch has neither');

    const s = vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    const rows = s.items.filter((it) => it.kind === 'text' || it.kind === 'tool').map((it) => (it.kind === 'tool' ? `tool:${it.name}` : it.text));
    eq(rows, ['The parser splits on every comma.', 'tool:apply_patch', 'tool:shell', 'Tests pass; adding notes.', 'tool:apply_patch', 'tool:apply_patch', 'Three more tries.',
      'tool:apply_patch', 'tool:apply_patch', 'tool:apply_patch', 'Done.'], 'on the page each file change is a call\'s row between the messages');
    const changes = s.items.filter((it) => it.kind === 'tool' && it.name === 'apply_patch').map((it) => [it.change && it.change.added, it.change && it.change.removed,
      it.change && it.change.rows.filter((r) => r.k === 'f').map((r) => r.t)]);
    eq(changes, [[2, 1, ['Update /w/src/parser.js']], [2, 0, ['Add /w/notes.md']], [1, 1, ['Delete /w/docs/old.txt', 'Update /w/docs/a.txt', 'Move to /w/docs/b.txt']],
      [1, 1, ['Update /w/missing.js']], [1, 0, ['Add /w/secret.txt']], [1, 1, ['Update /w/z.js']]],
    'each row\'s change names its files and counts the lines it added and removed');
  });

  await section('the file changes as thread/read gives them', async () => {
    const older = require(path.join(root, 'src', 'engines', 'codex', 'older-calls.js'));
    const got = (older.callsOf(rollout()).get('t1') || []).filter((c) => c.item.type === 'fileChange').map((c) => c.item);
    eq(got.map((i) => [i.id, i.status, i.startedAtMs, i.completedAtMs]), [['call_u', 'completed', T0 + 3000, T0 + 3100], ['call_a', 'completed', T0 + 6000, T0 + 6100],
      ['call_d', 'completed', T0 + 7000, T0 + 7100], ['call_f', 'failed', T0 + 9000, T0 + 9100], ['call_r', 'declined', T0 + 9200, T0 + 9300], ['call_n', 'inProgress', T0 + 9400, null]],
    'each is a fileChange item with its status and times');
    eq(got[2].changes, [{ path: '/w/docs/old.txt', kind: { type: 'delete' }, diff: '' }, { path: '/w/docs/a.txt', kind: { type: 'update', move_path: '/w/docs/b.txt' }, diff: '@@\n-alpha\n+beta\n' }],
      'a deleted file has no lines, since the patch does not hold them, and a moved one has its hunks and where it went');
    eq(got[1].changes, [{ path: '/w/notes.md', kind: { type: 'add' }, diff: '# Notes\nQuoted commas.\n' }], 'an added file\'s diff is its text');
    eq(got[0].changes[0].diff, "@@ function parse(input) {\n-  return input.split(',');\n+  return input.match(/(\"[^\"]*\"|[^,]+)/g) || [];\n }\n@@\n // end\n+module.exports = { parse };\n",
      'an updated file\'s diff is the patch\'s hunks, which give no line numbers');
    const status = (output) => older.patchStatusOf(output);
    eq([status(JSON.stringify({ output: 'Success. Updated the following files:\nM a\n', metadata: { exit_code: 0 } })), status(JSON.stringify({ output: 'Failed to find expected lines in a', metadata: { exit_code: 1 } })),
      status('Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nM a\n'), status('Exit code: 1\nWall time: 0 seconds\nOutput:\nerror: Invalid patch\n'),
      status('Success. Updated the following files:\nA a\n'), status('apply_patch verification failed: Invalid patch: The first line of the patch must be \'*** Begin Patch\''),
      status('patch rejected by user'), status(JSON.stringify({ output: 'exec command rejected by user', metadata: { exit_code: 1 } }))],
    ['completed', 'failed', 'completed', 'failed', 'completed', 'failed', 'declined', 'declined'], 'what became of a patch, from the output of each version of the tool');
    const shells = write([...turnHead('t2', 'Go.', '/x'),
      [100, 'response_item', { type: 'local_shell_call', call_id: 'call_l', status: 'completed', action: { type: 'exec', command: ['apply_patch', '*** Begin Patch\n*** Add File: l.txt\n+l\n*** End Patch'], working_directory: '/y' } }],
      [200, 'response_item', { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: "apply_patch <<\"PATCH\"\n*** Begin Patch\n*** Add File: e.txt\n+e\n*** End Patch\nPATCH" }), call_id: 'call_e' }],
      [300, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['apply_patch', '--help'] }), call_id: 'call_h' }],
      [400, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_0', name: 'apply_patch', input: '*** Begin Patch\n*** End Patch' }],
      [500, 'response_item', { type: 'custom_tool_call', status: 'completed', call_id: 'call_m', name: 'apply_patch', namespace: 'some_server', input: NOTES }],
      [600, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-Command', "apply_patch <<'EOF'\n*** Begin Patch\n*** Add File: p.txt\n+p\n*** End Patch\nEOF"] }), call_id: 'call_p' }],
      [700, 'response_item', { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['pwsh', '-NoProfile', '-Command', "apply_patch <<'EOF'\n*** Begin Patch\n*** Add File: q.txt\n+q\n*** End Patch\nEOF"] }), call_id: 'call_q' }]], 'th2');
    eq((older.callsOf(shells).get('t2') || []).map((c) => [c.item.type, c.item.id, c.item.type === 'fileChange' ? c.item.changes.map((x) => x.path) : c.item.command]),
      [['fileChange', 'call_l', ['/y/l.txt']], ['fileChange', 'call_e', ['/x/e.txt']], ['commandExecution', 'call_h', 'apply_patch --help'], ['fileChange', 'call_p', ['/x/p.txt']], ['fileChange', 'call_q', ['/x/q.txt']]],
      'a command that passes apply_patch a patch, inline or through a script, becomes a file change, and one that passes it anything else stays a command; an empty patch and another server\'s apply_patch give nothing');
    /* Codex reads a patch out of PowerShell's script only when the list is PowerShell, -Command and the script, maybe with
       -NoProfile before -Command, each option in any case (classify_shell() and can_skip_flag() in its apply-patch
       crate). PowerShell started any other way runs the script itself, and a heredoc is not PowerShell's. */
    const psPatch = (f) => `apply_patch <<'EOF'\n*** Begin Patch\n*** Add File: ${f}.txt\n+${f}\n*** End Patch\nEOF`;
    const lists = [['call_pc', ['PowerShell.EXE', '-noprofile', '-COMMAND', psPatch('pc')]], ['call_c', ['pwsh', '-c', psPatch('c')]],
      ['call_nl', ['powershell.exe', '-NoLogo', '-Command', psPatch('nl')]], ['call_lp', ['pwsh', '-NoLogo', '-NoProfile', '-Command', psPatch('lp')]],
      ['call_pp', ['pwsh', '-NoProfile', '-NoProfile', '-Command', psPatch('pp')]], ['call_pn', ['pwsh', '-NoProfile', '-c', psPatch('pn')]]];
    const ps = write([...turnHead('t3', 'Go.', '/x'), ...lists.map(([id, command], i) => [100 * (i + 1), 'response_item',
      { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command }), call_id: id }])], 'th3');
    eq((older.callsOf(ps).get('t3') || []).map((c) => [c.item.type, c.item.id]),
      [['fileChange', 'call_pc'], ['commandExecution', 'call_c'], ['commandExecution', 'call_nl'], ['commandExecution', 'call_lp'], ['commandExecution', 'call_pp'],
        ['commandExecution', 'call_pn']],
      'PowerShell hands apply_patch a patch only from -Command, whatever its case, maybe after -NoProfile; with -c, -NoLogo or another option before -Command it stays a command');
  });

  await section('a change thread/read gives', async () => {
    /* thread/read gives the first change itself, with the call's id: it is drawn once, from thread/read. */
    const given = { type: 'fileChange', id: 'call_u', changes: [{ path: '/w/src/parser.js', kind: { type: 'update', move_path: null }, diff: '@@ -1,1 +1,1 @@\n-x\n+y\n' }], status: 'completed' };
    const its = [...items.slice(0, 3), given, ...items.slice(3)];
    const evs = mapper.historyEvents(threadOf(rollout(), its));
    const calls = evs.filter((e) => e.type === 'toolCall' && e.name === 'apply_patch');
    eq(calls.map((c) => c.id), ['call_u', 'call_a', 'call_d', 'call_f', 'call_r', 'call_n'], 'each change is drawn once');
    eq(calls[0].input.patchText.includes('@@ -1,1 +1,1 @@'), true, 'the change thread/read gives is drawn with its own diff');
  });

  await section('a turn a newer Codex wrote', async () => {
    const file = write([...turnHead('t1', 'Go.'), ...say(1000, 'Editing.'),
      ...custom(2000, 'call_n', NOTES, 2020, 'Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nA notes.md\n'),
      [2020, 'event_msg', { type: 'item_completed', turn_id: 't1', item: { type: 'FileChange', id: 'call_n' } }],
      ...custom(2500, 'call_w', '*** Begin Patch\n*** Add File: w.txt\n+w\n*** End Patch', null, null),
      ...say(3000, 'Edited.')]);
    const item = { type: 'fileChange', id: 'call_n', changes: [{ path: '/w/notes.md', kind: { type: 'add' }, diff: '# Notes\nQuoted commas.\n' }], status: 'completed' };
    const evs = mapper.historyEvents({ id: 'th', path: file, cwd: '/w', turns: [{ id: 't1', status: 'completed', items: [user('u', 'Go.'),
      { type: 'agentMessage', id: 'm1', text: 'Editing.' }, item, { type: 'agentMessage', id: 'm2', text: 'Edited.' }] }] });
    eq(seq(evs), ['U', 'T:Editing.', 'P:/w/notes.md', 'T:Edited.'], 'its change is drawn once, from thread/read, and none of the rollout\'s is added, not even one whose item is not written yet');
    eq(evs.filter((e) => e.type === 'other' && e.kind === 'turn/diff/updated').length, 1, 'and its turn has its change card, from thread/read');
  });

  await section('a fork', async () => {
    /* The fork's first turn came from the source, so that turn's change is in the source's rollout. */
    const source = rollout();
    const fork = write([[0, 'session_meta', { id: 'fk', cwd: '/w', forked_from_id: 'th' }], ...turnHead('t2', 'And the docs.'), ...say(1000, 'Docs too.')], 'fk');
    const evs = mapper.historyEvents({ id: 'fk', path: fork, sourcePath: source, cwd: '/w', turns: [threadOf(source).turns[0],
      { id: 't2', status: 'completed', items: [user('f1', 'And the docs.'), { type: 'agentMessage', id: 'f2', text: 'Docs too.' }] }] });
    eq(evs.filter((e) => e.type === 'toolCall' && e.name === 'apply_patch').map((c) => c.id), ['call_u', 'call_a', 'call_d', 'call_f', 'call_r', 'call_n'],
      'a fork has the changes of the turns it took over, from its source\'s rollout');
  });
};
