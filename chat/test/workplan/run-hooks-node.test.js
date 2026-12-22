// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * run-hooks.js, the Node form of run-hooks.py, with stand-ins for the hook scripts: which names it runs (the .py names
 * the plugin gives and their .js names, for the same module), the arguments, standard input and environment each
 * script gets, how an answer becomes its text, and what a script that fails or says nothing gives, run in this process
 * and started as a program.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { sandbox } = require('./node-script-sandbox');

const PLANS = process.platform === 'win32' ? 'C:\\home\\plans' : '/home/plans';
/* A hook script that records its load and each run, and writes `text`. */
const hook = (name, text, extra = '') => `record('load', '${name}');
exports.main = (argv, io) => { record('main', '${name}', argv, io.stdin()); ${extra} io.out(${text}); };`;
const answer = (said) => `JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: ${said} } }) + '\\n'`;
const STANDS = {
  'inject-work-plan.js': hook('inject-work-plan', answer("'PLAN'")),
  'tell-time-zone.js': hook('tell-time-zone', `'  \\n' + ${answer("'ZONE'")} + '\\n\\n'`),
  'tell-reply-images.js': hook('tell-reply-images', "''", "throw new Error('boom');"),
  'tell-message-from.js': hook('tell-message-from', "''", `io.out(${answer("'FROM'")}); throw new (require('./pycompat').SystemExit)(0);`),
  'tell-skill-search.js': hook('tell-skill-search', "'not an answer\\n'"),
  'resume-work-plan.js': hook('resume-work-plan', 'io.env.FAKE_RESUME'),
  'steward.js': hook('steward', "'\\n  You lead 1 conversation.\\n'"),
  'plan-row.js': hook('plan-row', answer("'ROW'")),
};

test('each named script runs on the event with the plans folder, and its additionalContext is its text', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  const payload = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'ses_x', prompt: 'héllo 😀' });
  const names = ['inject-work-plan.py', 'tell-time-zone.js', 'tell-skill-search.py', 'no-such.py', '../plan-row.py', 'plan-row.js', 'steward.py'];
  const r = b.run([PLANS, ...names], payload);
  assert.equal(r.code, 0);
  assert.equal(r.err, '');
  assert.deepEqual(JSON.parse(r.out), { texts: {
    'inject-work-plan.py': 'PLAN', 'tell-time-zone.js': 'ZONE', 'tell-skill-search.py': '', 'no-such.py': '', '../plan-row.py': '', 'plan-row.js': '', 'steward.py': '',
  } });
  assert.equal(r.out.split('\n').length, 2, 'one line');
  assert.deepEqual(b.calls(), [
    ['load', 'inject-work-plan'], ['main', 'inject-work-plan', [PLANS], payload],
    ['load', 'tell-time-zone'], ['main', 'tell-time-zone', [PLANS], payload],
    ['load', 'tell-skill-search'], ['main', 'tell-skill-search', [PLANS], payload],
  ], 'only the listed hook scripts are run; steward.py only with --key');
});

test('a script is loaded afresh each time it is named, as Python loaded it', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  const r = b.run([PLANS, 'inject-work-plan.py', 'inject-work-plan.js', 'inject-work-plan.py'], '{}');
  assert.deepEqual(JSON.parse(r.out), { texts: { 'inject-work-plan.py': 'PLAN', 'inject-work-plan.js': 'PLAN' } });
  assert.deepEqual(b.calls().map((c) => c[0]), ['load', 'main', 'load', 'main', 'load', 'main']);
});

test('a script that fails gives "" and says so on standard error; one that exits keeps what it wrote', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  const r = b.run([PLANS, 'tell-reply-images.py', 'tell-message-from.py'], '{}');
  assert.deepEqual(JSON.parse(r.out), { texts: { 'tell-reply-images.py': '', 'tell-message-from.py': 'FROM' } });
  assert.equal(r.err, 'tell-reply-images.py failed: boom\n');
});

test('an answer that is not a hook answer with a string additionalContext gives ""; the script gets this environment', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  t.after(() => { delete process.env.FAKE_RESUME; });
  for (const [written, text] of [
    ['{"hookSpecificOutput": {"additionalContext": "R"}}', 'R'],
    ['{"hookSpecificOutput": {"additionalContext": 5}}', ''],
    ['{"hookSpecificOutput": {"additionalContext": null}}', ''],
    ['{"hookSpecificOutput": null}', ''],
    ['{"hookSpecificOutput": []}', ''],
    ['{"other": 1}', ''],
    ['[1]', ''],
    ['"R"', ''],
    ['', ''],
    [' \x1c\n', ''],
  ]) {
    process.env.FAKE_RESUME = written;
    const r = b.run([PLANS, 'resume-work-plan.py'], '{}');
    assert.deepEqual(JSON.parse(r.out), { texts: { 'resume-work-plan.py': text } }, written);
  }
});

test('steward runs with --key as `--key <key> <plans>` and gives its words as they are, stripped', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  const r = b.run([PLANS, '--key', 'opencode:ses_x', 'steward.py', 'steward.js', 'inject-work-plan.py'], 'E');
  assert.deepEqual(JSON.parse(r.out), { texts: { 'steward.py': 'You lead 1 conversation.', 'steward.js': 'You lead 1 conversation.', 'inject-work-plan.py': 'PLAN' } });
  assert.deepEqual(b.calls().filter((c) => c[0] === 'main').map((c) => c.slice(1)), [
    ['steward', ['--key', 'opencode:ses_x', PLANS], 'E'], ['steward', ['--key', 'opencode:ses_x', PLANS], 'E'], ['inject-work-plan', [PLANS], 'E'],
  ]);
  /* --key with nothing after it names no script. */
  assert.deepEqual(JSON.parse(b.run([PLANS, '--key'], 'E').out), { texts: {} });
  assert.deepEqual(JSON.parse(b.run([PLANS, '--key', '', 'steward.py'], 'E').out), { texts: { 'steward.py': '' } });
  assert.deepEqual(b.calls(), []);
});

test('without a plans folder it exits 2 and writes nothing', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  assert.deepEqual(b.run([], '{}'), { code: 2, out: '', err: '' });
  assert.deepEqual(b.run([PLANS], '{}'), { code: 0, out: '{"texts": {}}\n', err: '' });
});

test('started as a program it writes only the texts, and the failures on standard error', (t) => {
  const b = sandbox(t, 'run-hooks.js', STANDS);
  const r = b.spawn([PLANS, 'inject-work-plan.py', 'tell-reply-images.py', 'tell-time-zone.py'], '{"prompt": "hi"}');
  assert.deepEqual(r, { code: 0, out: '{"texts": {"inject-work-plan.py": "PLAN", "tell-reply-images.py": "", "tell-time-zone.py": "ZONE"}}\n',
    err: 'tell-reply-images.py failed: boom\n' });
  assert.equal(b.calls().filter((c) => c[0] === 'main').every((c) => c[3] === '{"prompt": "hi"}'), true);
  assert.deepEqual(b.spawn([], ''), { code: 2, out: '', err: '' });
});
