// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what a Codex conversation's page draws in the parts all three agents' pages share (media/chat.js,
 * media/chat.css, media/goal-bar.js), checked against the official panels: Copy as Markdown in the form Codex's own
 * page copies it; Edit goal and the goal bar as Codex's own page has them; a command picked from the / menu sent at
 * once; an MCP call's result shown under its row; the line that says the messages could not be read; a reply's single
 * line breaks and tables; and the Copy under a reply.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const GB = require('../../media/goal-bar.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The body of the page's function `name`, up to the closing brace at its own indent. */
const body = (name) => {
  const m = new RegExp(`\\n( *)function ${name}\\([^)]*\\) \\{\\n([\\s\\S]*?)\\n\\1\\}\\n`).exec(PAGE);
  assert.ok(m, `function ${name} in chat.js`);
  return m[2];
};
const shell = (command, extra = {}) => ({ kind: 'tool', name: 'shell', state: 'done', result: '', display: { exitCode: 0 }, ...extra,
  input: JSON.stringify({ command, cwd: '/home/me/project', ...(extra.actions ? { commandActions: extra.actions } : {}) }) });

test('Copy as Markdown on a Codex page is the Markdown Codex\'s own page copies: your messages and the folded work quoted, calls summed, one line break at the end', () => {
  const items = [
    { kind: 'user', turn: 1, text: 'Run the shell command `echo HELLO` once, then reply with exactly: DONE' },
    { kind: 'text', turn: 1, phase: 'commentary', text: 'I’ll run the command once.' },
    { kind: 'reasoning', turn: 1, text: 'hidden' },
    { ...shell("/bin/bash -lc 'echo HELLO'", { actions: [{ type: 'unknown', command: 'echo HELLO' }] }), turn: 1, result: 'HELLO\n' },
    { kind: 'text', turn: 1, phase: 'final_answer', text: 'DONE' },
    { kind: 'figures', turn: 1 },
    { kind: 'user', turn: 2, text: 'Now reply with two lines: first line # A heading, second line TWO' },
    { kind: 'text', turn: 2, text: '# A heading\nTWO' },
  ];
  assert.equal(P.codexMarkdown(items, 'Run the shell command echo HELLO once, then reply with ex…'), [
    '# Run the shell command echo HELLO once, then reply with ex…',
    '',
    '> Run the shell command `echo HELLO` once, then reply with exactly: DONE',
    '',
    '<details><summary>2 previous messages</summary>',
    '',
    '> I’ll run the command once.',
    '>',
    '> <details><summary>Ran a command</summary>',
    '>',
    '> - Ran `echo HELLO`',
    '>',
    '> </details>',
    '</details>',
    '',
    'DONE',
    '',
    '> Now reply with two lines: first line # A heading, second line TWO',
    '',
    '# A heading',
    'TWO',
    '',
  ].join('\n'));
});

test('Copy as Markdown on a Codex page: the title\'s spaces and #, the shell taken off a command, and runs of calls summed in Codex\'s order', () => {
  assert.equal(P.codexMarkdown([], '  Fix   #12 \n now '), '# Fix \\#12 now\n');
  assert.equal(P.codexMarkdown([], ''), '# Conversation\n');
  const ran = (calls) => P.codexMarkdown([{ kind: 'user', text: 'Go' }, ...calls, { kind: 'text', text: 'Done.' }], 'T');
  assert.match(ran([shell("/bin/bash -lc 'npm test'")]), /> - Ran `npm test`\n/, 'the shell\'s wrapper taken off without Codex\'s reading');
  assert.match(ran([shell("/bin/bash -lc 'npm ci'"), shell("/bin/bash -lc 'npm test'")]),
    /> <details><summary>Ran 2 commands<\/summary>\n>\n> - Ran `npm ci`\n> - Ran `npm test`\n>\n> <\/details>/);
  const patch = { kind: 'tool', name: 'apply_patch', state: 'done', input: JSON.stringify({ patchText: '*** Begin Patch\n*** Update File: /home/me/project/src/a.js\n@@\n-old\n+new\n*** End Patch' }) };
  assert.match(ran([patch, shell("/bin/bash -lc 'npm test'")]),
    /<details><summary>Edited a file, ran a command<\/summary>\n>\n> - Wrote `\.\/src\/a\.js` \(\+1 -1\)\n> - Ran `npm test`\n/);
  assert.match(ran([shell("/bin/bash -lc 'cat README.md'", { actions: [{ type: 'read', command: 'cat README.md', name: 'README.md', path: '/home/me/project/README.md' }] })]),
    /<details><summary>Explored a file<\/summary>\n>\n> - Read `\.\/README\.md`\n>\n> <\/details>/);
  assert.match(ran([{ kind: 'text', phase: 'commentary', text: 'Open <details> here' }, shell('ls')]), /> Open &lt;details&gt; here\n/, 'a fold\'s tag in the narration is text');
  assert.ok(!ran([shell('ls')]).includes('Success'), 'no status line under a command in a run of calls');
});

test('Edit goal has the goal\'s mark over its title and × at its top right, as Codex\'s own box', () => {
  const box = body('openGoalEdit');
  assert.match(box, /const mark = el\('span', 'goal-edit-mark'\);\n\s*mark\.setAttribute\('aria-hidden', 'true'\);\n\s*mark\.append\(icon\('target'\)\);/);
  assert.match(box, /const shut = el\('button', 'goal-edit-close'\);[\s\S]*?shut\.setAttribute\('aria-label', 'Close'\);\n\s*shut\.append\(icon\('close'\)\);\n\s*box\.prepend\(mark, shut\);/);
  assert.match(box, /shut\.addEventListener\('click', close\);/, '× closes it as Cancel does');
  assert.match(CSS, /\.goal-edit \{\n  position: relative;/);
  assert.match(CSS, /\.goal-edit-close \{\n  position: absolute;\n  top: 16px;\n  right: 16px;/);
  assert.match(CSS, /\.goal-edit-mark \{\n  align-self: flex-start;[\s\S]*?width: 36px;\n  height: 36px;/);
});

test('the goal bar is the row over Work locally, the two one panel over the message box, as in Codex\'s own panel', () => {
  assert.match(body('applyGoal'), /const where = dock\.querySelector\(':scope > \.cx-where'\);\n\s*if \(where && goalBar\.el\.nextElementSibling !== where\) where\.before\(goalBar\.el\);\n\s*goalBar\.update\(goal \|\| null\);/);
  const style = { textContent: '' };
  const doc = { getElementById: () => null, createElement: () => style, head: { appendChild() {} } };
  GB.ensureStyle(doc);
  assert.match(style.textContent, /\.goal-bar \{ display: flex; align-items: center; gap: 8px; margin: 0 12px -1px; padding: 6px 8px 2px 14px; border-radius: 10px 10px 0 0;\n  border: 1px solid var\(--rule, [^)]*\)\); border-bottom: 0;\n  background: var\(--vscode-input-background\);/,
    'a tab joined to the box, as wide as Work locally\'s');
  assert.match(style.textContent, /\.goal-bar:not\(\[hidden\]\) \+ \.cx-where \{ border-top: 0; border-radius: 0; padding-top: 2px; \}/, 'Work locally its lower row');
});

test('on a Codex page a command of the agent\'s own picked from the / menu is sent at once, as Claude Code\'s panel sends it', () => {
  const pick = body('accept');
  assert.match(pick, /if \(menu\.kind === 'slash' && AGENT === 'Codex' && !it\.page && it\.args !== true\) \{\n\s*const rest = \(input\.value\.slice\(0, menu\.token\.start\) \+ input\.value\.slice\(menu\.token\.end\)\.replace\(\/\^ \/, ''\)\)\.trim\(\);\n\s*input\.value = `\/\$\{it\.name\}`;\n\s*closeMenu\(\);\n\s*submit\(\);/);
  assert.ok(pick.indexOf("AGENT === 'Codex' && !it.page && it.args !== true") < pick.indexOf("r = C.insertToken(input.value, menu.token, `/${it.name}`)"), 'before the command would be put in the box');
  assert.ok(pick.indexOf("it.name === 'review' && caps.reviewBranches") < pick.indexOf("AGENT === 'Codex' && !it.page && it.args !== true"), '/review still opens its two ways first');
});

test('an MCP call on a Codex page shows its result under its row once it has one, as the Claude Code panel shows an MCP call\'s', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex' && item\.mcp && item\.state !== 'running' && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/);
});

test('messages that could not be read are a warning line at the top of the log, as the Claude Code panel says it, with Retry after the words', () => {
  const draw = body('applyHistoryFailed');
  assert.match(PAGE, /const LOAD_FAILED = 'Couldn’t load this session’s earlier messages\.';/);
  assert.match(draw, /loadBar = el\('div', 'notice level-local line-warning load-line'\);/);
  assert.match(draw, /loadBar\.append\(icon\('warning'\), el\('b', 'warning-head', lead\), document\.createTextNode\(LOAD_FAILED\.slice\(lead\.length\)\), retry\);/);
  assert.match(draw, /if \(loadBar\.parentElement !== log \|\| log\.firstElementChild !== loadBar\) log\.prepend\(loadBar\);/);
  assert.doesNotMatch(draw, /insertBefore\(loadBar, \$\('middle'\)\)/, 'no bar over the log');
  assert.match(PAGE, /log\.replaceChildren\(\);\n\s*staged\.replaceChildren\(\);\n\s*if \(loadBar && !loadBar\.hidden\) log\.prepend\(loadBar\);/, 'the log drawn anew keeps it');
  assert.equal(P.warningLead('Couldn’t load this session’s earlier messages.'), 'Couldn’t load this session’s earlier messages');
  assert.match(CSS, /\.notice\.load-line \.load-retry \{\n  margin-left: 6px;/);
});

test('a reply\'s single line break is a line break on a Codex page too, and its table is in the Claude Code panel\'s box named Table, without Copy table', () => {
  assert.match(PAGE, /window\.markdownit\(\{ html: false, linkify: true, breaks: true, highlight: codeHtml \}\)/);
  const md = require('markdown-it')({ html: false, linkify: true, breaks: true });
  assert.equal(md.render('one\ntwo'), '<p>one<br>\ntwo</p>\n', 'drawn as the page\'s renderer is set');
  const wrap = body('wrapTables');
  assert.match(wrap, /scroll\.setAttribute\('role', 'group'\);\n\s*scroll\.setAttribute\('aria-label', 'Table'\);/);
  assert.doesNotMatch(PAGE, /Copy table|Scrollable table|table-copy/);
  assert.doesNotMatch(CSS, /table-copy/);
});

test('the Copy under a reply on a Codex page is the Claude Code panel\'s: Copy response, and Copy response to clipboard for a screen reader', () => {
  assert.match(PAGE, /const REPLY_COPY = AGENT === 'Codex' \? 'Copy response' : 'Copy the reply', REPLY_COPY_NAME = AGENT === 'Codex' \? `\$\{REPLY_COPY\} to clipboard` : REPLY_COPY;/);
  assert.match(body('replyActions'), /host\.copyBtn\.setAttribute\('aria-label', REPLY_COPY_NAME\);/);
  assert.match(PAGE, /if \(AGENT !== 'Codex'\) \{ act\.title = 'Copied'; act\.setAttribute\('aria-label', 'Copied'\); \}/, 'its words stay while it shows it copied');
});
