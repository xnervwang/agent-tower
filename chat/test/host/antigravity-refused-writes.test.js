// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command of the Antigravity plugin whose write is refused, as agy's terminal sandbox refuses a write to the folders it
 * does not mount (https://antigravity.google/docs/sandbox): message.js, steward-relay.js and plan-row.js end what they
 * print with the plugin's sentence on why (plan_agent.WRITE_REFUSED), and the Claude Code plugin's copies of the same
 * scripts print what they did before. The refusal is a folder the scripts cannot write in; the system's permission
 * checks do not hold for root, so the tests do not run as root.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const HOOKS = (agent) => path.join(ROOT, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks');
const LEAD = '00000000-0000-4000-8000-0000000000a1';
const TARGET = '00000000-0000-4000-8000-0000000000a2';
const SANDBOX = /agy runs commands in its terminal sandbox/;
const skip = (process.getuid && process.getuid() === 0) ? 'root writes in any folder' : process.platform === 'win32' ? 'folder modes do not refuse writes on Windows' : false;

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `at-refused-${name}-`)));
/* A folder whose files can be read and none written. */
function locked(dir) { fs.chmodSync(dir, 0o500); return dir; }

/* Runs `script` of `agent`'s plugin with `input` as its standard input, from a file: Node hands a child a socket for a
   pipe, which steward-relay.js does not read a here-document from. */
function run(agent, script, args, { env = {}, input = '' } = {}) {
  const home = tmp('home');
  const file = path.join(home, 'stdin.txt');
  fs.writeFileSync(file, input);
  const fd = fs.openSync(file, 'r');
  try {
    const r = cp.spawnSync(process.execPath, [path.join(HOOKS(agent), script), ...args], { stdio: [fd, 'pipe', 'pipe'], encoding: 'utf8', timeout: 30000,
      env: { ...process.env, HOME: home, USERPROFILE: home, AGENT_TOWER_CHAT_HOME: path.join(home, 'chat'), ...env } });
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
  } finally { fs.closeSync(fd); }
}

/* AGENT_WORK_PLAN_HOME holding the supervisors' table that makes LEAD the lead of TARGET, the folder itself read-only. */
function sharedHome(leadKey, targetKey) {
  const shared = tmp('shared');
  const sup = path.join(shared, 'supervisors');
  fs.mkdirSync(sup);
  fs.writeFileSync(path.join(sup, 'stewards.json'), JSON.stringify({ version: 5, stewards: { [leadKey]: { manages: [targetKey], at: Date.now(), title: 'Lead', names: { [targetKey]: 'Target' }, paths: {} } },
    leads: { [targetKey]: { lead: leadKey, term: 1, at: Date.now(), why: 'first' } }, tickets: {} }));
  locked(sup);
  return locked(shared);
}

test('message.js send in the Antigravity plugin says why its request could not be written, and the Claude Code one does not', { skip }, () => {
  const shared = locked(tmp('messages'));
  const agy = run('antigravity', 'message.js', ['send', '--to', `antigravity:${TARGET}`], { input: 'Run the tests.', env: { AGENT_WORK_PLAN_HOME: shared, ANTIGRAVITY_CONVERSATION_ID: LEAD } });
  const claude = run('claude', 'message.js', ['send', '--to', `antigravity:${TARGET}`], { input: 'Run the tests.', env: { AGENT_WORK_PLAN_HOME: shared, CLAUDE_CODE_SESSION_ID: LEAD } });
  assert.equal(agy.code, 1, agy.out);
  assert.match(agy.out, /^Not sent: the request could not be written \(\[Errno 13\][^\n]*\)\. agy runs commands in its terminal sandbox[^\n]*\.\n$/);
  assert.equal(claude.code, 1, claude.out);
  assert.match(claude.out, /^Not sent: the request could not be written \(\[Errno 13\][^\n]*\)\.\n$/);
});

test("steward-relay.js in the Antigravity plugin says why its request could not be written, and the Claude Code one does not", { skip }, () => {
  const agy = run('antigravity', 'steward-relay.js', [`antigravity:${TARGET}`], { input: 'Run the tests.',
    env: { AGENT_WORK_PLAN_HOME: sharedHome(`antigravity:${LEAD}`, `antigravity:${TARGET}`), ANTIGRAVITY_CONVERSATION_ID: LEAD } });
  const claude = run('claude', 'steward-relay.js', [`antigravity:${TARGET}`], { input: 'Run the tests.',
    env: { AGENT_WORK_PLAN_HOME: sharedHome(LEAD, `antigravity:${TARGET}`), CLAUDE_CODE_SESSION_ID: LEAD } });
  assert.equal(agy.code, 1, agy.out);
  assert.match(agy.out, /Not (sent|done): the request could not be written \(\[Errno 13\][^\n]*\)\. agy runs commands in its terminal sandbox[^\n]*\.\n$/);
  assert.equal(claude.code, 1, claude.out);
  assert.match(claude.out, /Not (sent|done): the request could not be written \(\[Errno 13\][^\n]*\)\.\n$/);
  assert.doesNotMatch(claude.out, SANDBOX);
});

test("plan-row.js in the Antigravity plugin says why the plan's lock or folder could not be made, and the Claude Code one does not", { skip }, () => {
  const plans = locked(tmp('plans'));
  const outside = path.join(plans, 'sub');
  const row = (agent, dir) => run(agent, 'plan-row.js', [path.join(dir, `${LEAD}.json`), 'add', 'todo', 'Write the docs']);
  const lock = /^Nothing was written, because the plan's lock could not be taken: could not make [^\n]* \(Permission denied\)\. Run the same command again\./;
  const folder = /^Could not create [^\n]* for the plan \(Permission denied\)\./;
  const said = [row('antigravity', plans), row('claude', plans), row('antigravity', outside), row('claude', outside)];
  assert.deepEqual(said.map((r) => r.code), [1, 1, 1, 1], said.map((r) => r.out).join(''));
  assert.match(said[0].out, new RegExp(`${lock.source} agy runs commands in its terminal sandbox[^\\n]*\\.\\n$`));
  assert.match(said[1].out, new RegExp(`${lock.source}\\n$`));
  assert.match(said[2].out, new RegExp(`${folder.source} agy runs commands in its terminal sandbox[^\\n]*\\.\\n$`));
  assert.match(said[3].out, new RegExp(`${folder.source}\\n$`));
});
