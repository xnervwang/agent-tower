// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

// Checks rename.js and check.sh on strings and on small throwaway repositories.
//
//   node build/to-agent-tower/rename.test.js
//
// Not part of test/parts: the tools only live on this branch.
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { renamed } = require('./rename');

const RENAME = path.join(__dirname, 'rename.js');
const CHECK = path.join(__dirname, 'check.sh');
const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid',
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
};

let failed = 0;
function check(name, fn) {
  try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.replace(/\n/g, '\n     ')}`); }
}

const temps = [];
function repo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-test-'));
  temps.push(dir);
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { env: ENV, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  return { dir, git, read: (f) => fs.readFileSync(path.join(dir, f)) };
}
const run = (file, args) => spawnSync(file, args, { env: ENV, encoding: 'utf8' });

// The rule on its own.
const cases = [
  ['agentPlus', 'agentTower'],
  ['Agent Plus', 'Agent Tower'],
  ['agent-plus', 'agent-tower'],
  ['AGENT_PLUS_HOST_HOME', 'AGENT_TOWER_HOST_HOME'],
  ['agentpluschat-session', 'agenttowerchat-session'],
  ['agent_plus', 'agent_tower'],
  ['isAgentPlus', 'isAgentTower'],
  ['Agent-Plus', 'Agent-Tower'],
  ['.agent-plus-chat', '.agent-tower-chat'],
  ['xnervwang.agent-plus', 'xnervwang.agent-tower'],
  ['AGENTPlus', 'AGENTTower'],
  ['"""Agent\n    Plus keeps', '"""Agent\n    Tower keeps'],
  ['// Agent\n// Plus', '// Agent\n// Tower'],
  ['  * Agent\n  * Plus', '  * Agent\n  * Tower'],
  ['# agent\n# plus', '# agent\n# tower'],
  ['-- Agent\n-- Plus', '-- Agent\n-- Tower'],
  ['<!-- Agent\n<!-- Plus', '<!-- Agent\n<!-- Tower'],
  ['Agent\r\nPlus', 'Agent\r\nTower'],
  ['OpenCode Agent Plus', 'OpenCode Agent Plus'],
  ['opencode-agent-plus', 'opencode-agent-plus'],
  ['opencodeAgentPlus', 'opencodeAgentPlus'],
  ['OPENCODE_AGENT_PLUS_HOME', 'OPENCODE_AGENT_PLUS_HOME'],
  ['OpenCode agentPlus', 'OpenCode agentPlus'],
  ['OpenCode, agentPlus', 'OpenCode, agentTower'],
  ['agents plus', 'agents plus'],
  ['agent  plus', 'agent  plus'],
  ['agent\n\nplus', 'agent\n\nplus'],
  ['Agent Plusses', 'Agent Towerses'],
];
check('the rule maps each spelling, keeps separators and leaves the other extension alone', () => {
  for (const [from, to] of cases) assert.strictEqual(renamed(from), to, JSON.stringify(from));
});
check('the rule stops on a case it has no answer for', () => {
  assert.throws(() => renamed('agentpLuS'), /unexpected case/);
  assert.throws(() => renamed('Agent PLus'), /unexpected case/);
});
check('the rule changes nothing the second time', () => {
  const all = cases.map((c) => c[0]).join('\n');
  assert.strictEqual(renamed(renamed(all)), renamed(all));
});

// The tool on a repository.
const LATIN1 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0x0d, ...Buffer.from('agentPlus')]);
function sample() {
  return repo({
    'a.js': "const agentPlus = 'agent-plus'; // not OpenCode Agent Plus\n",
    'doc.py': '"""Talks to Agent\n    Plus."""\n',
    'img.png': PNG,
    'latin.txt': Buffer.concat([LATIN1, Buffer.from('agent-plus\n')]),
    'wide.md': '\u4e2d\u6587 Agent Plus \u4e2d\u6587\n',
    'src/agentplus-source.js': "require('./agentplus-source');\n" + 'const kept = 1;\n'.repeat(20),
    'build/to-agent-tower/x.js': 'agentPlus\n',
    'clean.js': 'nothing here\n',
  });
}

check('rename.js renames contents and paths, stages it all and removes its own folder', () => {
  const r = sample();
  fs.writeFileSync(path.join(r.dir, 'untracked.js'), 'agentPlus\n');
  const out = run(process.execPath, [RENAME, '--tree', r.dir]);
  assert.strictEqual(out.status, 0, out.stderr);
  assert.strictEqual(r.read('a.js').toString(), "const agentTower = 'agent-tower'; // not OpenCode Agent Plus\n");
  assert.strictEqual(r.read('doc.py').toString(), '"""Talks to Agent\n    Tower."""\n');
  assert.ok(r.read('img.png').equals(PNG), 'a binary file is left as it was');
  assert.ok(r.read('latin.txt').equals(Buffer.concat([LATIN1, Buffer.from('agent-tower\n')])), 'bytes outside the name are kept');
  assert.strictEqual(r.read('wide.md').toString(), '\u4e2d\u6587 Agent Tower \u4e2d\u6587\n');
  assert.strictEqual(r.read('src/agenttower-source.js').toString(), "require('./agenttower-source');\n" + 'const kept = 1;\n'.repeat(20));
  assert.strictEqual(r.read('untracked.js').toString(), 'agentPlus\n', 'an untracked file is not touched');
  assert.ok(!fs.existsSync(path.join(r.dir, 'build/to-agent-tower')));
  const status = r.git('status', '--porcelain').split('\n').filter(Boolean).sort();
  assert.deepStrictEqual(status, [
    '?? untracked.js', 'D  build/to-agent-tower/x.js', 'M  a.js', 'M  doc.py', 'M  latin.txt', 'M  wide.md',
    'R  src/agentplus-source.js -> src/agenttower-source.js',
  ]);
  assert.match(out.stdout, /renamed 7 matches in 5 files/);
  assert.match(out.stdout, /across a line break/);
  // What is left is the other extension's name.
  assert.match(out.stderr, /old name: 1 lines, 0 files with it split across a line break, 0 paths/);
});

check('rename.js changes nothing on a second run', () => {
  const r = sample();
  assert.strictEqual(run(process.execPath, [RENAME, '--tree', r.dir]).status, 0);
  r.git('commit', '-q', '-m', 'renamed');
  const out = run(process.execPath, [RENAME, '--tree', r.dir]);
  assert.strictEqual(out.status, 0, out.stderr);
  assert.match(out.stdout, /renamed 0 matches in 0 files/);
  assert.strictEqual(r.git('status', '--porcelain'), '');
});

check('rename.js gives the same tree for the same input', () => {
  const a = sample();
  const b = sample();
  run(process.execPath, [RENAME, '--tree', a.dir]);
  run(process.execPath, [RENAME, '--tree', b.dir]);
  assert.strictEqual(a.git('write-tree'), b.git('write-tree'));
});

check('rename.js lists a case the rule does not cover and writes nothing', () => {
  const r = repo({ 'a.js': 'agentPlus\n', 'b.js': 'see agentpLuS\n', 'agentPlus.txt': 'x\n' });
  const out = run(process.execPath, [RENAME, '--tree', r.dir]);
  assert.strictEqual(out.status, 1);
  assert.match(out.stderr, /b\.js: "agentpLuS"/);
  assert.strictEqual(r.git('status', '--porcelain'), '');
  assert.strictEqual(r.read('a.js').toString(), 'agentPlus\n');
});

check('rename.js --dry-run reports and writes nothing', () => {
  const r = sample();
  const out = run(process.execPath, [RENAME, '--tree', r.dir, '--dry-run']);
  assert.strictEqual(out.status, 0, out.stderr);
  assert.match(out.stdout, /would rename 7 matches in 5 files/);
  assert.strictEqual(r.git('status', '--porcelain'), '');
});

// check.sh.
check('check.sh passes a clean tree and fails each of the three kinds of finding', () => {
  const clean = repo({ 'a.js': 'agent tower\n' });
  const ok = run(CHECK, [clean.dir]);
  assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr);
  assert.strictEqual(ok.stdout, '');
  const bad = repo({ 'a.js': 'x\nAGENT_PLUS\n', 'b.py': '# Agent\n# Plus\n', 'agent-plus.md': 'x\n' });
  const out = run(CHECK, [bad.dir]);
  assert.strictEqual(out.status, 1);
  assert.match(out.stdout, /^a\.js:2:AGENT_PLUS$/m);
  assert.match(out.stdout, /^split across a line break: b\.py$/m);
  assert.match(out.stdout, /^name: agent-plus\.md$/m);
  assert.match(out.stderr, /old name: 1 lines, 1 files with it split across a line break, 1 paths/);
  const summary = run(CHECK, ['--summary', bad.dir]);
  assert.strictEqual(summary.stdout, 'old name: 1 lines, 1 files with it split across a line break, 1 paths\n');
});

check('check.sh --compare prints only what the second tree adds, without line numbers', () => {
  const r = repo({ 'a.js': 'OpenCode Agent Plus\n' });
  // A commit on one side and the work tree on the other; the old line moves down, a new one comes.
  fs.writeFileSync(path.join(r.dir, 'a.js'), 'top\nOpenCode Agent Plus\nnew agentPlus\n');
  const out = run(CHECK, ['--compare', 'HEAD', r.dir]);
  assert.strictEqual(out.status, 1, out.stderr);
  assert.strictEqual(out.stdout, 'content a.js:new agentPlus\n');
  const same = run(CHECK, ['--compare', r.dir, r.dir]);
  assert.strictEqual(same.status, 0);
  assert.strictEqual(r.git('worktree', 'list').split('\n').filter(Boolean).length, 1, 'the temporary checkout is gone');
});

for (const t of temps) fs.rmSync(t, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
