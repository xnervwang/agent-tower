// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, a running subagent's words come from the program's progress messages, as Claude Code's panel
 * takes them (media/claude-subagent-progress.js, the agent map's `progress` of the subagent):
 *
 *   - in the agent map's list, the subagent's row shows its summary, or else its latest step as the panel words it
 *     ("Bash · …" for a command), never a listed subagent's description, with a path after a verb in a bdi (chat.js
 *     subStep, subStepNode);
 *   - its Agent call's row shows that step at its right, a verb and then just the file's name, or nothing before the
 *     first step; a subagent in the foreground shows nothing there, running or ended (claude-running-rows.js agentEnd
 *     with `step` and `fore`);
 *   - its details say Last only after every call the progress counted has arrived, and with no call to name
 *     they say its latest step (chat.js subActivity);
 *   - the agent map lists the subagent's calls, each headed without its folder (chat.js subDetail).
 *
 * The page's own code is cut from chat.js and run alone; the steps are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const SP = require('../../media/claude-subagent-progress.js');
const TN = require('../../media/claude-tool-names.js');
const H = require('../../media/claude-call-head.js');
const CLR = require('../../media/claude-running-rows.js');
const P = require('../../media/chat.js');
const O = require('../../media/agent-own.js');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const FILES = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'page-files.js'), 'utf8');

const p = (step, tool, extra = {}) => ({ step, tool, ...extra });

test('a step is worded as the panel keeps it among a subagent\'s recent tools', () => {
  const CASES = [
    [['Reading src/a.js', 'Read'], 'Reading src/a.js', 'Reading src/a.js'],
    [['Running List files in src directory', 'Bash'], 'Bash \u00b7 List files in src directory', 'List files in src directory'],
    [['Running Get-ChildItem src', 'PowerShell'], 'PowerShell \u00b7 Get-ChildItem src', 'Get-ChildItem src'],
    [['Searching for TODO', 'Grep'], 'Searching for TODO', 'Searching for TODO'],
    [['Grep', 'Grep'], 'Grep', 'Grep'],
    [['TodoWrite', 'TodoWrite'], 'Update todos', 'Update todos'],
    [['AskUserQuestion', 'AskUserQuestion'], 'Question', 'Question'],
    [['CronCreate', 'CronCreate'], 'Schedule', 'Schedule'],
    [['LS', 'LS'], 'LS', 'LS'],
    [['FetchRows', 'FetchRows'], 'FetchRows', 'FetchRows'],
    [['Running a step', 'Read'], 'Running a step', 'Running a step'],
  ];
  for (const [[step, tool], long, short] of CASES) {
    assert.equal(SP.stepWords(step, tool, false, TN), long, `${step} / ${tool}`);
    assert.equal(SP.stepWords(step, tool, true, TN), short, `${step} / ${tool}, short`);
  }
  assert.equal(SP.stepWords('', 'Read', false, TN), '');
  assert.equal(SP.recent(p('Running npm test', 'Bash', { summary: 'Testing' }), TN), 'Bash \u00b7 npm test', 'the details\' words are the latest step, not the summary');
  assert.equal(SP.recent(null, TN), '');
});

test('the agent map\'s list row shows the first line of the summary or of the latest step, with a path after a verb set apart', () => {
  assert.deepEqual(SP.listStep(p('Reading src/a.js', 'Read'), ['Survey the sources'], TN), { text: 'Reading src/a.js', verb: 'Reading ', path: 'src/a.js' });
  assert.deepEqual(SP.listStep(p('Running Run the tests', 'Bash'), [], TN), { text: 'Bash \u00b7 Run the tests', verb: 'Bash \u00b7 Run the tests', path: '' });
  assert.deepEqual(SP.listStep(p('Reading src/a.js', 'Read', { summary: 'Listing the files' }), [], TN).text, 'Listing the files', 'its summary first');
  assert.equal(SP.listStep(p('Survey', 'Survey'), ['Survey'], TN), null, 'not a listed subagent\'s description');
  assert.equal(SP.listStep(p('Fetching https://a.b/c', 'WebFetch'), [], TN).path, '', 'an address is no path');
  assert.equal(SP.listStep(p('Reading //net/a', 'Read'), [], TN).path, '', 'nor a network share');
  assert.equal(SP.listStep(p('  Reading a\tb\nmore', 'Read'), [], TN).text, 'Reading a\u2409b', 'the first line, trimmed, a tab shown');
  const long = SP.listStep(p(`Running ${'x'.repeat(1200)}`, 'Read'), [], TN).text;
  assert.deepEqual([long.length, long.endsWith('\u2026')], [SP.LIST_MOST + 1, true], 'cut at 1000 with an ellipsis');
  assert.equal(SP.listStep(null, [], TN), null);
  assert.equal(SP.listStep(p('', ''), [], TN), null);
});

test('the right of the Agent call\'s row says the step, a verb then a file\'s name, or nothing', () => {
  assert.deepEqual(SP.rowEnd(p('Reading src/lib/a.js', 'Read'), 'Survey', TN), { verb: 'Reading ', words: 'a.js', tip: 'Reading src/lib/a.js' });
  assert.deepEqual(SP.rowEnd(p('Finding **/*.md', 'Glob'), 'Survey', TN), { verb: 'Finding ', words: '*.md', tip: 'Finding **/*.md' });
  assert.deepEqual(SP.rowEnd(p('Fetching https://a.b/c', 'WebFetch'), 'Survey', TN).words, 'https://a.b/c', 'an address whole');
  assert.deepEqual(SP.rowEnd(p('Running Run the tests', 'Bash'), 'Survey', TN), { verb: '', words: 'Bash \u00b7 Run the tests', tip: 'Bash \u00b7 Run the tests' });
  assert.deepEqual(SP.rowEnd(p('x', 'Read', { summary: 'Survey' }), 'Survey', TN).words, '', 'nothing where it is the subagent\'s own description');
  assert.deepEqual(SP.rowEnd(null, 'Survey', TN), { verb: '', words: '', tip: '' }, 'and nothing before any progress came');
  const long = SP.rowEnd(p(`Running ${'y '.repeat(100)}`, 'Read'), '', TN).words;
  assert.deepEqual([Array.from(long).length, long.endsWith('\u2026')], [SP.ROW_MOST, true], '119 characters and an ellipsis');
  assert.equal(SP.rowEnd(p(`Running ${'y'.repeat(200)}`, 'Read'), '', TN).verb, 'Running ', 'a single long word after the verb is still set apart');

  const running = { status: 'running', entries: [{ kind: 'tool', name: 'Bash', summary: 'old words' }] };
  assert.deepEqual(CLR.agentEnd(running, false, false, '', { verb: 'Reading ', words: 'a.js', tip: 'Reading src/a.js' }),
    { words: 'a.js', verb: 'Reading ', pill: false, failed: false, tip: 'Reading src/a.js' }, 'the row takes the step it is given');
  assert.deepEqual(CLR.agentEnd(running, false, false, '', { verb: '', words: '', tip: '' }), { words: '', verb: '', pill: false, failed: false, tip: '' }, 'and says nothing when there is no step, keeping its place');
  assert.equal(CLR.agentEnd(running, true, false, '', { verb: '', words: 'x', tip: 'x' }).words, 'Needs input', 'Needs input still first');
  assert.equal(CLR.agentEnd(running).words, 'Bash \u00b7 old words', 'without a step: its last call');
  const step = { verb: 'Reading ', words: 'a.js', tip: 'Reading src/a.js' };
  assert.equal(CLR.agentEnd(running, false, false, '', step, true), null, 'nothing for a subagent in the foreground while it runs');
  assert.equal(CLR.agentEnd(running, true, false, '', step, true), null, 'not even Needs input, as the panel\'s row says nothing at its right then');
  assert.equal(CLR.agentEnd({ status: 'done', since: 1000, ended: 6000 }, false, false, '', step, true), null, 'nor once it ended: the panel shows a step there only for a background subagent');
  assert.equal(CLR.agentEnd({ status: 'done', since: 1000, ended: 6000 }, false, false, '', step).words, '5s', 'a background subagent that ended shows how long it took');
});

/* chat.js callHeadInto and subActivity on a Claude Code page. */
function activityOf() {
  const make = (tag) => {
    const node = { tagName: tag, kids: [], className: '', dataset: {}, title: '', href: '',
      append(...more) { this.kids.push(...more); },
      get textContent() { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join('') || this._t || ''; },
      set textContent(v) { this._t = String(v); } };
    return node;
  };
  const el = (tag, cls, text) => { const n = make(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const D = {
    name: (tool, step) => TN.stepName(tool, null, step), relative: (x) => String(x).replace(/^\/w\/proj\//, ''), cwd: (x) => x === '/w/proj',
    parts: (x) => P.pathParts(x), mcpHead: (n, input) => O.mcpHead(n, input), notebookHead: () => null, readWords: () => '',
    known: (tool) => TN.TOOLS.includes(tool),
  };
  const ctx = { CALLHEAD: H, callHeadOf: D, SPROG: SP, TN, nodes: new Map(), el };
  const from = PAGE.indexOf('  /* Writes call head `h` (CALLHEAD.head) into `words`');
  const to = PAGE.indexOf("  /* The kinds of subagent the Claude Code panel's details leave unnamed.", from);
  assert.ok(from > 0 && to > from, 'chat.js has callHeadInto and subActivity');
  vmod.runInNewContext(`${PAGE.slice(from, to)}\nthis.subActivity = subActivity;`, ctx);
  return (e, child) => { const line = ctx.subActivity(e, child); return line ? line.textContent : null; };
}

test('the details show Last and a call only after all the calls the progress counted have arrived, and before that the latest step', () => {
  const at = activityOf();
  const read = { kind: 'tool', id: 'r', name: 'Read', state: 'done', result: '', head: { file_path: '/w/proj/src/a.js' } };
  const plain = { kind: 'tool', id: 'b', name: 'Bash', state: 'done', result: '', head: { command: 'git status' } };
  const child = (entries, dropped = 0) => ({ childId: 'c1', entries, dropped, last: 'Its own words.' });
  const sub = (progress) => ({ id: 'c1', ended: false, ...(progress ? { progress } : {}) });
  assert.equal(at(sub({ step: 'Reading src/a.js', tool: 'Read', toolUses: 1 }), child([read])), 'LastRead a.js', 'as many calls as counted: Last');
  assert.equal(at(sub({ step: 'Searching for TODO', tool: 'Grep', toolUses: 2 }), child([read])), 'Searching for TODO', 'one call counted that has not come yet: its latest step');
  assert.equal(at(sub({ step: 'Searching for TODO', tool: 'Grep', toolUses: 2 }), child([read], 1)), 'LastRead a.js', 'a call dropped from the list counts as having come');
  assert.equal(at(sub({ step: 'Running git status', tool: 'Bash', toolUses: 2 }), child([read, plain])), 'Bash \u00b7 git status', 'a last call of a command with no description: the step');
  assert.equal(at(sub(null), child([{ kind: 'text', text: 'Looking.' }])), null, 'before any progress, nothing, not its words');
  assert.equal(at(sub({ summary: 'Looking around' }), child([])), null, 'nor a summary');
});

test('the page wires the progress\'s words into the list row, the call\'s row and the list of calls, on a Claude Code page only', () => {
  assert.match(PAGE, /const SPROG = AGENT === 'Claude Code' && TN && window\.ClaudeSubagentProgress \? window\.ClaudeSubagentProgress : null;/);
  assert.match(PAGE, /function subStep\(e\) \{\n\s*if \(SPROG\) \{ const s = listedStep\(e\); return s \? s\.text : ''; \}/, 'the list row\'s step from the progress');
  assert.match(PAGE, /const node = SPROG && !subWaiting\(e\) \? subStepNode\(e\) : null;\n\s*if \(node\) parts\[0\] = node;/, 'drawn with its path apart');
  assert.match(PAGE, /node\.append\(el\('span', 'map-step-verb', s\.verb\)\);[\s\S]{0,120}where\.append\(el\('bdi', '', s\.path\)\);/, 'the path in a bdi');
  assert.match(PAGE, /step: SPROG \? SPROG\.rowEnd\(sub \? sub\.progress : null, String\(\(sub && sub\.title\) \|\| \(child && child\.title\) \|\| ''\), TN\) : null,\n\s*fore: !!SPROG && !away,/,
    'the call\'s row, which says nothing for a subagent in the foreground');
  assert.match(PAGE, /li\.append\(el\('span', 'map-tool-dot'\), callHeadInto\(words, h, false\)\);/, 'the list of calls heads each without its folder, as the panel\'s header() does');
  assert.match(FILES, /\['media', 'claude-subagent-progress\.js'\],/, 'the page loads the module');
  assert.ok(FILES.indexOf("'claude-subagent-progress.js'") < FILES.indexOf("['media', 'chat.js']"), 'before chat.js');
});
