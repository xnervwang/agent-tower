// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the agent map's details show each call of a subagent with the head the Claude Code panel gives
 * the call's row (media/claude-call-head.js): a file's name, what follows it and its folder relative to the
 * conversation's folder; a command's description, else the panel's summary of a plain command, else nothing; a search's
 * pattern in quotes with the folder searched; the tool's own words for the others, and the name alone for a tool
 * Claude Code does not have. A Claude Code subagent's step keeps the short fields of its call's input
 * (view-model childStep), and only a Claude Code page names its calls this way (chat.js). The calls and their expected
 * names are those of a made-up subagent laid side by side with the panel's transcript of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('../../media/claude-call-head.js');
const TN = require('../../media/claude-tool-names.js');
const O = require('../../media/agent-own.js');
const NB = require('../../media/claude-notebook-row.js');
const RL = require('../../media/claude-read-lines.js');
const vm = require('../../src/ui/view-model.js');

const CHAT = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '../../media/claude-map-look.css'), 'utf8');
const CWD = '/w/proj';
const inFolder = (p) => String(p).replace(new RegExp(`(^|[\\s'"(=])${CWD.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\\\/]`, 'g'), '$1');
const parts = (p) => {
  const t = String(p || '').replace(/[\\/]+$/, '');
  const i = Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\'));
  return i < 0 ? { name: t, dir: '' } : { name: t.slice(i + 1), dir: t.slice(0, i) || t.slice(0, 1) };
};
/* What chat.js gives the module, with the page's own helpers. */
const D = {
  name: (tool, step) => TN.stepName(tool, null, step),
  relative: inFolder,
  cwd: (p) => inFolder(`${String(p).replace(/[\\/]+$/, '')}/`) === '',
  parts,
  mcpHead: (n, input) => O.mcpHead(n, input),
  notebookHead: (input) => NB.head(input),
  readWords: (item) => RL.headWords(item),
  known: (tool) => TN.TOOLS.includes(tool) || TN.toolName(tool) !== tool || TN.OWN_ROWS.has(tool) || Object.prototype.hasOwnProperty.call(TN.CALLED, tool),
};
/* A head as one line of text, as the details show it. */
const line = (h) => [h.name, h.file ? `${h.label}${h.after}` : '', h.dir, h.words].filter(Boolean).join(' ').replace(/\u00a0/g, ' ');
const step = (name, head, more = {}) => ({ kind: 'tool', id: 't', name, summary: '', state: 'done', head, ...more });

test("each subagent call in the details reads as the head of its row in the panel's transcript", () => {
  const CASES = [
    [step('Read', { file_path: `${CWD}/src/a.js` }), 'Read a.js src'],
    [step('Read', { file_path: `${CWD}/src/lib/deep/c.js`, offset: 10, limit: 5 }), 'Read c.js (lines 10-14) src/lib/deep'],
    [step('Write', { file_path: `${CWD}/src/b.js`, content: 'module.exports = 2;\n' }), 'Write b.js src'],
    [step('Edit', { file_path: `${CWD}/src/a.js`, old_string: 'return 1;', new_string: 'return 2;' }), 'Edit a.js src'],
    [step('Edit', { file_path: '/etc/subdeny.conf', old_string: 'x = 1', new_string: 'x = 2' }), 'Edit subdeny.conf /etc'],
    [step('Edit', { file_path: `${CWD}/README.md`, old_string: 'old', new_string: 'new', replace_all: true }), 'Edit README.md'],
    [step('Bash', { command: 'npm test', description: 'Run the tests' }), 'Bash Run the tests'],
    [step('Bash', { command: 'ls -la src' }), 'Bash List src'],
    [step('Grep', { pattern: 'return \\d', path: `${CWD}/src` }), 'Grep "return \\d" (in src)'],
    [step('Grep', { pattern: 'TODO', output_mode: 'content' }), 'Grep "TODO"'],
    [step('Glob', { pattern: '**/*.js', path: `${CWD}/src` }), 'Glob "**/*.js" (in src)'],
    [step('Glob', { pattern: '*.md' }), 'Glob "*.md"'],
    [step('WebFetch', { url: 'https://example.com/docs/page', prompt: 'Summarize the page.' }), 'Web fetch https://example.com/docs/page'],
    [step('WebSearch', { query: 'subdeny example query' }), 'Web search subdeny example query'],
    [step('mcp__importer__import_details', { source: 'items.csv' }), 'Importer MCP import details'],
    [step('TodoWrite', null, { summary: '1 of 2 done' }), 'Update todos'],
    [step('NotebookEdit', { notebook_path: `${CWD}/nb/analysis.ipynb`, cell_id: 'cell-3', new_source: 'print(1)', edit_mode: 'replace' }), 'Edit notebook cell analysis.ipynb:cell-3 nb'],
    [step('Skill', { skill: 'pdf' }), 'Skill pdf'],
    [step('LS', { path: `${CWD}/src` }, { summary: `${CWD}/src` }), 'LS'],
    [step('TaskCreate', { subject: 'Write the docs', description: 'Write the docs.' }, { summary: 'Write the docs' }), 'Create task Write the docs'],
  ];
  for (const [s, want] of CASES) assert.equal(line(H.head(s, D)), want, `${s.name} ${JSON.stringify(s.head)}`);
});

test('a call on a file links its whole path, and calls without a file or on a notebook are named as the panel names them', () => {
  const h = H.head(step('Edit', { file_path: `${CWD}/src/a.js` }), D);
  assert.deepEqual([h.file, h.label, h.dir, h.words], [`${CWD}/src/a.js`, 'a.js', 'src', '']);
  const read = H.head(step('Read', null, { path: '/work/notes/README.md' }), D);
  assert.deepEqual([read.file, read.label, read.dir], ['/work/notes/README.md', 'README.md', '/work/notes'], 'a Read whose step keeps only its path still links it');
  assert.equal(line(H.head(step('Edit', {}), D)), 'Edit file');
  assert.equal(line(H.head(step('Write', null), D)), 'Write file');
  assert.equal(line(H.head(step('Read', {}), D)), 'Read');
  assert.equal(line(H.head(step('NotebookEdit', { notebook_path: `${CWD}/nb/a.ipynb`, cell_id: 'c1', edit_mode: 'insert', new_source: 'x' }), D)), 'Insert notebook cell a.ipynb after c1 nb');
  assert.equal(line(H.head(step('Write', { file_path: '/home/u/.claude/plans/tidy-plan.md' }), D)), 'Write plan', "Claude's plan file is \"plan\"");
  assert.equal(line(H.head(step('Grep', { pattern: 'x', path: CWD, glob: '*.js', type: 'js' }), D)), 'Grep "x" (glob: *.js, type: js)', 'the conversation\'s own folder is not named');
  assert.equal(line(H.head(step('Grep', { pattern: 'x', path: '/var/log' }), D)), 'Grep "x" (in /var/log)');
  assert.equal(line(H.head(step('SubagentHandback', { report: 'done' }, { summary: 'done' }), D)), 'Send report');
  assert.equal(line(H.head(step('Task', { description: 'Look around', prompt: 'p' }, { summary: 'Look around' }), D)), 'Agent Look around', 'Task, the older name of Agent, is a tool Claude Code has');
  assert.equal(H.head({ kind: 'text', text: 'x' }, D), null);
});

test("a command without a description is named in the panel's words for it, or not at all", () => {
  const W = [
    ['ls -la src', 'List src'], ['ls', 'List files'], ['ls -l', 'List files'], ['cat a.txt', 'Read a.txt'], ['head -n 20 a.txt', 'Read a.txt'],
    ['tail -5 log/app.log', 'Read log/app.log'], ['wc -l a.txt', 'Read a.txt'], ['sed -n 1,20p a.txt', 'Read a.txt'],
    ['grep -rn foo src', 'Search for foo in src'], ['grep foo', 'Search for foo'], ['rg foo ~', undefined], ['npm test', 'Run tests'],
    ['pytest -q tests/unit', 'Run tests'], ['git status', 'Check for changes'], ['git diff --stat', 'Read the diff'], ['git log --oneline -5', 'Read the commit history'],
    ['cd src && ls', 'List files'], ['npm test && git status', 'Run tests and check for changes'], ['npm test && git status && ls src', 'Run tests, check for changes, and 1 more'],
    ['ls src | wc -l', 'List src'], ['ls src | grep x', undefined], ['echo hi', undefined], ['rm -rf build', undefined], ['cat .env', undefined],
    ['cat /etc/hosts', undefined], ['cat a.txt > b.txt', undefined], ['cat "a b"', undefined], ['cd .. && ls', undefined], ['cat token.txt', undefined],
  ];
  for (const [c, want] of W) assert.equal(H.commandWords(c), want, c);
  assert.equal(H.commandWords('Get-ChildItem src', 'powershell'), 'List src');
  assert.equal(H.commandWords('gc a.txt; pwd', 'powershell'), 'Read a.txt');
  assert.equal(H.commandWords('Remove-Item x', 'powershell'), undefined);
  assert.equal(line(H.head(step('Bash', { command: 'rm -rf build' }, { summary: 'rm -rf build' }), D)), 'Bash', 'a command the panel has no summary for shows the tool name alone');
  assert.equal(line(H.head(step('PowerShell', { command: 'Get-Content a.txt' }), D)), 'PowerShell Read a.txt');
});

test("a Claude Code subagent's step keeps the short fields of its call's input; another agent's step keeps none", () => {
  const begin = (engine) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 10 }, { type: 'userMessage', text: 'go', at: 10 },
    { type: 'toolCall', id: 'call_sub', name: 'Agent', input: { description: 'Tidy' }, at: 11 }], vm.initialState(), 10);
  const sub = (extra) => ({ type: 'subagent', childId: 'c1', title: 'Tidy', status: 'running', toolId: 'call_sub', ...extra });
  const big = 'x'.repeat(5000);
  const steps = (engine) => {
    const s = vm.reduceAll([sub(), sub({ event: { type: 'toolCall', id: 'c1:e', name: 'Edit', input: { file_path: '/w/a.js', old_string: big, new_string: 'y', replace_all: false, nested: { a: 1 } } } })], begin(engine), 12);
    return s.items.find((it) => it.kind === 'tool' && it.toolId === 'call_sub').child.entries;
  };
  assert.deepEqual(steps('claude')[0].head, { file_path: '/w/a.js', new_string: 'y', replace_all: false }, 'only words, numbers and flags short enough are kept');
  assert.equal(steps('opencode')[0].head, undefined);
});

test('only a Claude Code page names its calls this way, with the folder and the lines after the name in the quiet ink', () => {
  assert.match(CHAT, /const CALLHEAD = AGENT === 'Claude Code' && TN && window\.ClaudeCallHead \? window\.ClaudeCallHead : null;/);
  const card = CHAT.slice(CHAT.indexOf("const words = el('span', 'map-tool-words');"));
  assert.ok(card.indexOf('CALLHEAD.head(t, callHeadOf)') >= 0 && card.indexOf('CALLHEAD.head(t, callHeadOf)') < card.indexOf('ML.callName(t.name)'),
    'the details try the panel\'s head first, and keep their own names on another page');
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.map-calls :is\(\.map-tool-dir, \.map-tool-after\) \{\s*color: var\(--cc-dialog-quiet, var\(--cc-quiet\)\);\s*font-weight: 400;/);
});
