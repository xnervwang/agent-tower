// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* test/vscode/lib/corpus.js: a conversation corpus copied into a run's home folder, its paths rewritten for the new
   place. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const corpus = require('../lib/corpus');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-test-'));

/* A corpus written for home `from`: one Claude Code transcript in folder work/a, one Codex rollout, a binary file that
   holds the path, and the manifest. */
function make(dir, from) {
  const cwd = path.join(from, 'work', 'a');
  const proj = path.join(dir, '.claude', 'projects', corpus.projectName(cwd));
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.join(dir, 'work', 'a'), { recursive: true });
  const file = path.join(proj, 's1.jsonl');
  fs.writeFileSync(file, `${JSON.stringify({ type: 'user', cwd, message: { role: 'user', content: `read ${cwd}/notes.txt` } })}\n`);
  fs.utimesSync(file, new Date('2026-11-01T00:00:00Z'), new Date('2026-11-01T00:00:00Z'));
  fs.mkdirSync(path.join(dir, '.codex', 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.codex', 'sessions', 'r.jsonl'), `${JSON.stringify({ payload: { cwd } })}\n`);
  fs.writeFileSync(path.join(dir, 'blob.bin'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(cwd)]));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ format: 1, seed: 7, home: from, folders: [cwd, '/elsewhere-not-made'.replace('/elsewhere-not-made', path.join(dir, '..', 'outside-folder'))],
    counts: { claude: 1, codex: 1, opencode: 0 }, shapes: { plain: { claude: ['s1'], codex: ['r'] } }, listed: { [cwd]: { claude: 1 } } }));
  return { cwd, file };
}

test('given() takes --corpus out of the arguments before AGENT_TOWER_TEST_CORPUS', () => {
  const argv = ['--out', 'x', '--corpus', '/c1'];
  assert.strictEqual(corpus.given(argv, { AGENT_TOWER_TEST_CORPUS: '/c2' }), path.resolve('/c1'));
  assert.deepStrictEqual(argv, ['--out', 'x']);
  assert.strictEqual(corpus.given([], { AGENT_TOWER_TEST_CORPUS: '/c2' }), path.resolve('/c2'));
  assert.strictEqual(corpus.given([], {}), '');
  assert.throws(() => corpus.given(['--corpus'], {}), /needs a folder/);
});

test('install() copies the corpus to the new home, leaves the original folder unchanged and rewrites every path', () => {
  const root = tmp();
  const dir = path.join(root, 'corpus'), home = path.join(root, 'run', 'home');
  const from = '/home/somebody/corpus-home';
  const { cwd } = make(dir, from);
  const before = fs.readFileSync(path.join(dir, '.codex', 'sessions', 'r.jsonl'), 'utf8');
  const c = corpus.install(dir, home);
  assert.strictEqual(fs.readFileSync(path.join(dir, '.codex', 'sessions', 'r.jsonl'), 'utf8'), before, 'the corpus folder is not changed');
  assert.ok(!fs.existsSync(path.join(home, 'manifest.json')), 'the manifest stays out of the home folder');
  const moved = path.join(home, 'work', 'a');
  assert.deepStrictEqual(c.folders[0], moved);
  assert.ok(fs.existsSync(moved));
  const proj = path.join(home, '.claude', 'projects', corpus.projectName(moved));
  assert.ok(fs.existsSync(path.join(proj, 's1.jsonl')), 'the project folder\'s name follows the new folder path');
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'projects', corpus.projectName(cwd))));
  const line = JSON.parse(fs.readFileSync(path.join(proj, 's1.jsonl'), 'utf8'));
  assert.strictEqual(line.cwd, moved);
  assert.ok(line.message.content.includes(`${moved}/notes.txt`));
  assert.strictEqual(fs.statSync(path.join(proj, 's1.jsonl')).mtime.toISOString(), '2026-11-01T00:00:00.000Z', 'its time is kept');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(home, '.codex', 'sessions', 'r.jsonl'), 'utf8')).payload.cwd, moved);
  assert.ok(fs.readFileSync(path.join(home, 'blob.bin')).includes(Buffer.from(from)), 'a binary file is left as it is');
  assert.strictEqual(c.binary, 1);
  assert.ok(c.rewritten >= 2 && c.renamed >= 1);
  assert.deepStrictEqual(corpus.listedIn(c, moved), { claude: 1 });
  assert.match(corpus.said(dir, c), /1 claude, 1 codex, 0 opencode, seed 7/);
});

test('install() refuses a home that overlaps the corpus or is not empty, and refuses a manifest of another format', () => {
  const root = tmp();
  const dir = path.join(root, 'corpus');
  make(dir, '/h');
  assert.throws(() => corpus.install(dir, path.join(dir, 'home')), /overlap/);
  const full = path.join(root, 'full');
  fs.mkdirSync(full);
  fs.writeFileSync(path.join(full, 'x'), '');
  assert.throws(() => corpus.install(dir, full), /not empty/);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ format: 2 }));
  assert.throws(() => corpus.install(dir, path.join(root, 'h2')), /format 2/);
});

test('a folder without a manifest is copied unchanged as a home folder', () => {
  const root = tmp();
  const dir = path.join(root, 'plain');
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'x.json'), '{"a":"/somewhere"}');
  const c = corpus.install(dir, path.join(root, 'home'));
  assert.strictEqual(c.manifest, null);
  assert.deepStrictEqual(c.folders, []);
  assert.strictEqual(fs.readFileSync(path.join(root, 'home', '.claude', 'x.json'), 'utf8'), '{"a":"/somewhere"}');
});

test('envOf() points every folder into the home and leaves Claude Code\'s variable unset, as a user has it', () => {
  const e = corpus.envOf('/r/home', 'linux');
  assert.strictEqual(e.set.HOME, '/r/home');
  assert.strictEqual(e.set.CODEX_HOME, '/r/home/.codex');
  assert.strictEqual(e.set.XDG_DATA_HOME, '/r/home/.local/share');
  assert.ok(e.unset.includes('CLAUDE_CONFIG_DIR') && e.unset.includes('AGENT_TOWER_CHAT_HOME'));
  assert.deepStrictEqual(corpus.idsOf({ shapes: { empty: { claude: ['a', '', 3] } } }, 'empty', 'claude'), ['a']);
  assert.deepStrictEqual(corpus.idsOf(null, 'empty', 'claude'), []);
});
