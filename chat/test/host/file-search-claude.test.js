// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The @ list of a Claude Code or OpenCode page as Claude Code's panel orders it and marks it: the files its index
 * finds for the words, best first, then by name; the entries at the top of a folder without words; the open files
 * whose name starts with the words first; the letters of the words marked one by one in a file's name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { claudeRank, fuzzyFind, nameTier, createFileSearch } = require('../../src/host/file-search');
const { matchIn } = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

const RELS = ['.gitignore', 'README.md', 'pyproject.toml', 'artifacts/october-2026-spending.png', 'artifacts/october-2026-spending.svg',
  'expenses/__init__.py', 'expenses/__main__.py', 'expenses/budgets.py', 'expenses/cli.py', 'expenses/export.py', 'expenses/importer.py',
  'expenses/models.py', 'expenses/report.py', 'expenses/rules.json', 'expenses/rules.py', 'expenses/store.py', 'samples/bank-october.csv',
  'tests/__init__.py', 'tests/test_budgets.py', 'tests/test_export.py', 'tests/test_import.py', 'tests/test_report.py', 'tests/test_rules.py',
  'tests/test_store.py'];
const FOLDERS = ['artifacts', 'expenses', 'samples', 'tests'];
const FILES = [...RELS.map((rel) => ({ path: `/w/${rel}`, rel })), ...FOLDERS.map((rel) => ({ path: `/w/${rel}`, rel, folder: true }))];
const shown = (q, opened) => claudeRank(FILES, q, opened).map((f) => `${f.rel}${f.folder ? '/' : ''}`);

test("with words, the files in the order Claude Code's panel lists them", () => {
  assert.deepEqual(shown('rep'), ['expenses/report.py', 'tests/test_report.py', 'expenses/store.py', 'tests/test_store.py', 'expenses/rules.py',
    'tests/test_rules.py', 'expenses/importer.py', 'artifacts/october-2026-spending.png', 'artifacts/october-2026-spending.svg'],
  'as its list shows @rep: the name that holds them together first, a path with "test" in it after the one without');
  assert.deepEqual(shown('REP'), shown('rep'), 'a capital with no capital in the paths finds nothing more');
  assert.deepEqual(shown('store.py').slice(0, 2), ['expenses/store.py', 'tests/test_store.py'], 'the file of that name first');
  assert.equal(shown('store')[0], 'expenses/store.py', 'or of that name without its extension');
  assert.deepEqual(shown('tst').slice(0, 2), ['tests/', 'tests/__init__.py'], 'a folder is found as a path with a / at its end');
});

test('words before a / name a folder of the list: its entries are searched, or listed when nothing follows', () => {
  assert.deepEqual(shown('expenses/').slice(0, 4), ['expenses/', 'expenses/__init__.py', 'expenses/__main__.py', 'expenses/budgets.py'], 'by name');
  assert.ok(shown('expenses/').every((p) => p.startsWith('expenses/')));
  assert.deepEqual(shown('Expenses/sto'), ['expenses/store.py'], 'the folder in any case');
  assert.deepEqual(shown('ex/st'), ['expenses/store.py'], 'no such folder: the words search the whole path');
});

test('without words the entries at the top of the project by name, after the open files', () => {
  assert.deepEqual(shown(''), ['.gitignore', 'README.md', 'artifacts/', 'expenses/', 'pyproject.toml', 'samples/', 'tests/']);
  const opened = new Map([['/w/tests/test_store.py', 0], ['/w/expenses/store.py', 1]]);
  assert.deepEqual(shown('', opened).slice(0, 3), ['tests/test_store.py', 'expenses/store.py', '.gitignore'], 'the one in front first');
  assert.deepEqual(shown('sto', opened).slice(0, 2), ['expenses/store.py', 'tests/test_store.py'], 'an open file whose name starts with the words first, then by name');
  assert.deepEqual(shown('test_s', new Map([['/w/tests/test_store.py', 0]]))[0], 'tests/test_store.py');
  assert.equal(shown('rep', new Map([['/w/tests/test_store.py', 0]])).indexOf('tests/test_store.py'), 3, 'one whose name does not start with them keeps its place');
});

test("the index's scores: letters together and at a word's start count more, the shorter path more; capitals match as typed", () => {
  const order = (paths, q) => fuzzyFind(paths, q, 10).map((x) => paths[x.index]);
  assert.deepEqual(order(['a/x-report.py', 'a/rxexp.py', 'a/report.py'], 'rep'), ['a/report.py', 'a/x-report.py', 'a/rxexp.py']);
  assert.deepEqual(order(['src/MyFile.js', 'src/myfile.js'], 'MF'), ['src/MyFile.js'], 'a capital is matched as typed');
  assert.deepEqual(order(['zz/abc', 'abc', 'q/xabc'], 'abc'), ['abc', 'zz/abc', 'q/xabc'], 'at the start, then after a /');
  const many = Array.from({ length: 30 }, (_, i) => `d${i}/file${i}.js`);
  assert.equal(fuzzyFind(many, 'file', 5).length, 5, 'at most the number asked for');
  assert.deepEqual(fuzzyFind(['a', 'b'], 'zz', 5), [], 'none that lacks a letter');
  const [plain, tested] = fuzzyFind(['ab/x.js', 'test/x.js'], 'x', 2);
  assert.deepEqual([plain.score, tested.score], [0, 0.525], 'its place over their number, a path with "test" 5% further down');
  assert.equal(nameTier('tests/store.py', 'expenses/STORE.PY'), 0);
  assert.equal(nameTier('tests/store.py', 'store'), 0);
  assert.equal(nameTier('tests/store.py', 'store.p'), 2);
  assert.equal(nameTier('tests/store.py.bak', 'store.py'), 1);
});

test('the search orders by Claude Code\'s panel when asked, else as before', async () => {
  const uris = FILES.filter((f) => !f.folder).map((f) => ({ scheme: 'file', fsPath: f.path, rel: f.rel }));
  const vscode = {
    workspace: { findFiles: async () => uris, asRelativePath: (u) => u.rel || u.fsPath, getConfiguration: () => ({ get: () => undefined }),
      workspaceFolders: [{ uri: { scheme: 'file', fsPath: '/w' } }] },
    window: { activeTextEditor: null, visibleTextEditors: [], tabGroups: { all: [] } },
    Uri: { file: (p) => ({ scheme: 'file', fsPath: p }) },
  };
  const search = createFileSearch({ vscode, ignoreGit: () => false });
  assert.deepEqual((await search.search('rep', undefined, { order: 'claude' })).slice(0, 3).map((f) => f.rel),
    ['expenses/report.py', 'tests/test_report.py', 'expenses/store.py']);
  assert.deepEqual((await search.search('rep')).slice(0, 3).map((f) => f.rel), ['expenses/report.py', 'tests/test_report.py', 'expenses/rules.py'],
    'the other order: names that start with the words, hold them, then the shorter path');
});

test("a file's name marks the letters one by one where they do not stand together; a command's only where they do", () => {
  assert.deepEqual(matchIn('report.py', 'rep', true), [0, 1, 2]);
  assert.deepEqual(matchIn('store.py', 'rep', true), [3, 4, 6], 'sto|re|.|p|y');
  assert.deepEqual(matchIn('store.py', 'rep'), [], 'not for a command');
  assert.deepEqual(matchIn('store.py', 'rez', true), [], 'none when a letter is missing');
  assert.deepEqual(matchIn('Café.md', 'cafe'), [0, 1, 2, 3], 'accents aside');
  assert.deepEqual(matchIn('İx', 'x'), [1], 'a letter outside ASCII counts as its letter without the accent');
  assert.deepEqual(matchIn('naïve.md', 'iv', true), [2, 3], 'and is marked as the character it came from');
  assert.match(PAGE, /const at = C\.matchIn\(n, q, apart\);/);
  assert.match(PAGE, /box\.append\(`\$\{i \? '' : lead\}\$\{n\.slice\(from, at\[i\]\)\}`, el\('b', 'menu-match', n\.slice\(at\[i\], at\[j\] \+ 1\)\)\);/, 'a run each together');
  assert.match(PAGE, /const typed = String\(menu\.token\.query \|\| ''\)\.replace\(\/\^\.\*\[\/\\\\:\]\/, ''\);/, 'the words after a folder typed');
  assert.match(PAGE, /if \(AGENT === 'Codex'\) \{\n\s*const at = q \? n\.toLowerCase\(\)\.indexOf\(q\) : -1;/, "a Codex page's rows as before");
});

test('a Claude Code or OpenCode page asks for that order, which the panel passes on', () => {
  assert.match(PAGE, /api\.postMessage\(\{ type: 'findFiles', query: at\.query, seq, \.\.\.\(AGENT !== 'Codex' \? \{ order: 'claude' \} : \{\}\) \}\)/);
  assert.match(PANEL, /const how = msg\.order === 'claude' \? \{ order: 'claude' \} : \{\};\n\s*Promise\.resolve\(\)\.then\(\(\) => this\.findFiles\(query, how\)\)/);
  assert.match(INDEX, /\(query, how\) => files\.search\(query, undefined, how\)/);
});
