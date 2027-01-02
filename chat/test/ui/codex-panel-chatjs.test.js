// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
const chatText = require('./page-text');
const CXP = require('../../media/codex-chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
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
  assert.equal(CXP.codexMarkdown(items, 'Run the shell command echo HELLO once, then reply with ex…'), [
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
  assert.equal(CXP.codexMarkdown([], '  Fix   #12 \n now '), '# Fix \\#12 now\n');
  assert.equal(CXP.codexMarkdown([], ''), '# Conversation\n');
  const ran = (calls) => CXP.codexMarkdown([{ kind: 'user', text: 'Go' }, ...calls, { kind: 'text', text: 'Done.' }], 'T');
  assert.match(ran([shell("/bin/bash -lc 'npm test'")]), /> - Ran `npm test`\n/, 'the shell\'s wrapper taken off without Codex\'s reading');
  assert.match(ran([shell(String.raw`"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'Get-ChildItem src'`)]), /> - Ran `Get-ChildItem src`\n/,
    'and PowerShell\'s, as Codex reports a command on Windows');
  assert.match(ran([shell(`/bin/bash -lc 'echo $HOME && echo '"'it'"`)]), /> - Ran `echo \$HOME && echo 'it'`\n/, 'a script shlex quoted in chunks is read whole');
  assert.match(ran([shell('x', { actions: [{ type: 'unknown', command: "/bin/bash -lc 'git status'" }] })]), /> - Ran `git status`\n/,
    'as is the whole line Codex gives as its one reading of a command its review looked at');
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
  assert.match(style.textContent, /\.goal-bar \{ display: flex; align-items: center; gap: 8px; margin: 0 5px -1px; padding: 2px 10px; border-radius: 16px 16px 0 0;\n  border: 1px solid transparent; border-bottom: 0;\n  background: var\(--vscode-input-background\);/,
    'a tab joined to the box, as wide as Work locally\'s');
  assert.match(style.textContent, /\.goal-bar:not\(\[hidden\]\) \+ \.cx-where \{ border-top: 0; border-radius: 0; padding-top: 2px; padding-bottom: 18px; \}/, 'Work locally its lower row, its sides, clear edges and running on under the box its own (codex-chrome.css .cx-where)');
});

test('on a Codex page a command of the agent\'s own picked from the / menu is sent at once, as Claude Code\'s panel sends it', () => {
  const pick = body('accept');
  assert.match(pick, /const sendsPick = menu\.kind === 'slash' && !it\.page && it\.args !== true\n\s*&& \(LOOK === 'codex' \|\| /);
  assert.match(pick, /if \(sendsPick\) \{\n\s*const rest = \(input\.value\.slice\(0, menu\.token\.start\) \+ input\.value\.slice\(menu\.token\.end\)\.replace\(\/\^ \/, ''\)\)\.trim\(\);\n\s*closeMenu\(\);\n\s*sendPicked\(`\/\$\{it\.name\}`, rest, AGENT === 'Claude Code'\);/);
  assert.match(body('sendPicked'), /input\.value = command;\n(?:\s*\/\*[^*]*\*\/\n)?\s*const sent = submit\(\) === true \|\| !input\.value;/);
  assert.ok(pick.indexOf('const sendsPick') < pick.indexOf("r = C.insertToken(input.value, menu.token, `/${it.name}`)"), 'before the command would be put in the box');
  assert.ok(pick.indexOf("it.name === 'review' && caps.reviewBranches") < pick.indexOf('const sendsPick'), '/review still opens its two ways first');
});

test('an MCP call on a Codex page shows its result under its row once it has one, as the Claude Code panel shows an MCP call\'s', () => {
  assert.match(PAGE, /const cxMcp = hook\('showsMcpResult'\);\n\s*if \(\(cxMcp \? cxMcp\(\) : false\) && item\.mcp && item\.state !== 'running' && !entry\.shownOnce && prompt == null && !asking\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/);
});

test('messages that could not be read are a warning line at the top of the log, as the Claude Code panel says it, with Retry after the words', () => {
  const draw = body('applyHistoryFailed');
  assert.match(PAGE, /const LOAD_FAILED = 'Couldn’t load this session’s earlier messages\.';/);
  assert.match(draw, /loadBar = el\('div', 'notice level-local line-warning load-line'\);/);
  assert.match(draw, /loadBar\.append\(icon\('warning'\), el\('b', 'warning-head', lead\), document\.createTextNode\(LOAD_FAILED\.slice\(lead\.length\)\), retry\);/);
  assert.match(draw, /if \(loadBar\.parentElement !== log \|\| log\.firstElementChild !== loadBar\) log\.prepend\(loadBar\);/);
  assert.doesNotMatch(draw, /insertBefore\(loadBar, \$\('middle'\)\)/, 'no bar over the log');
  assert.match(PAGE, /log\.replaceChildren\(\);\n\s*if \(loadBar && !loadBar\.hidden\) log\.prepend\(loadBar\);/, 'the log drawn anew keeps it');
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
  assert.match(PAGE, /const replyCopy = hook\('replyCopy'\);\n\s*const REPLY_COPY = replyCopy \? replyCopy\(\) : 'Copy response', REPLY_COPY_NAME = replyCopy \? REPLY_COPY : `\$\{REPLY_COPY\} to clipboard`;/);
  assert.equal(typeof CXP.create({ AGENT: 'Codex', LOOK: 'codex', P }).replyCopy, 'undefined', 'a Codex page has the shared words');
  assert.match(body('replyActions'), /host\.copyBtn\.setAttribute\('aria-label', REPLY_COPY_NAME\);/);
  assert.match(PAGE, /if \(AGENT === 'OpenCode'\) \{ act\.title = 'Copied'; act\.setAttribute\('aria-label', 'Copied'\); \}/, 'its words stay while it shows it copied');
});

/* An element as P.enterAnswers reads one: its tag, what it is in, its text and the controls round it. */
function node(tagName, parent = null, value = '') {
  return {
    tagName, parent, value, isContentEditable: false,
    contains(x) { for (let y = x; y; y = y.parent) if (y === this) return true; return false; },
    closest(sel) {
      const tags = sel.split(',').map((s) => s.trim()).filter((s) => /^[a-z]+$/.test(s)).map((s) => s.toUpperCase());
      for (let y = this; y; y = y.parent) if (tags.includes(y.tagName)) return y;
      return null;
    },
  };
}

test('Enter answers a waiting request with its first answer from the empty message box or with the focus on the card, as the official panels do', () => {
  const page = node('BODY');
  const box = node('TEXTAREA', page);
  const card = node('DIV', page);
  const words = node('PRE', card);
  const allow = node('BUTTON', card);
  const inner = node('SPAN', allow);
  const deny = node('INPUT', card);
  assert.equal(P.enterAnswers(box, box, card, false), true, 'the empty message box');
  assert.equal(P.enterAnswers(Object.assign(node('TEXTAREA', page), { value: '  ' }), null, card, false), false, 'another text field');
  box.value = '  \n';
  assert.equal(P.enterAnswers(box, box, card, false), true, 'a box of white space is empty');
  box.value = 'fix it';
  assert.equal(P.enterAnswers(box, box, card, false), false, 'words in the box: Enter sends them');
  box.value = '';
  assert.equal(P.enterAnswers(box, box, card, true), false, 'a list over the box takes Enter');
  assert.equal(P.enterAnswers(card, box, card, false), true, 'the card itself, where the keyboard can put the focus');
  assert.equal(P.enterAnswers(words, box, card, false), true, 'what the card says');
  assert.equal(P.enterAnswers(allow, box, card, false), false, 'a button of the card presses itself');
  assert.equal(P.enterAnswers(inner, box, card, false), false, 'and so it does from inside it');
  assert.equal(P.enterAnswers(deny, box, card, false), false, 'the box for the words to deny with');
  assert.equal(P.enterAnswers(page, box, card, false), false, 'focus elsewhere on the page');
  assert.equal(P.enterAnswers(box, box, null, false), false, 'no request');
  assert.equal(P.enterAnswers(null, box, card, false), false);
});

test('the page wires Enter to the request: from the empty box before it is sent, on the card with the focus on it, its first answer that can be pressed', () => {
  assert.match(body('openPermission'), /if \(at && !\(e\.el && e\.el\.contains\(at\)\)\) continue;/, 'the request whose card holds the focus');
  assert.match(body('answerFirst'), /const first = \(entry\.decide \|\| \[\]\)\.find\(\(b\) => !b\.hidden && !b\.disabled\);\n\s*if \(!first\) return false;\n\s*answer\(entry, first\.dataset\.decision\);/);
  assert.match(PAGE, /if \(e\.key === 'Enter' && !composing && !e\.shiftKey && !e\.ctrlKey && !e\.metaKey && !e\.altKey && !attached\(\)\) \{\n\s*const waiting = keyRequest\(\);\n\s*if \(waiting && P\.enterAnswers\(input, input, waiting\.el, !!\(menu && menu\.items\.length\)\) && answerFirst\(waiting\)\) \{ e\.preventDefault\(\); return; \}\n(?:[^\n]*\n){5}\s*\}\n\s*if \(!\(menu && menu\.items\.length\) && T\.reverseKey\(/,
    'in the box, before Enter would send or queue');
  assert.match(PAGE, /if \(e\.key === 'Enter' && !e\.shiftKey && !e\.ctrlKey && !e\.metaKey && !e\.altKey && document\.activeElement !== input\) \{\n\s*const at = document\.activeElement;\n\s*const on = at === log \? keyRequest\(\) : openPermission\(at\);\n\s*if \(on && \(at === log \? !menu && !on\.el\.classList\.contains\('folded'\) : P\.enterAnswers\(at, input, on\.el, !!menu\)\) && answerFirst\(on\)\) \{ e\.preventDefault\(\); return; \}/,
    'on the card, or on the log as on Codex\'s panel');
  assert.match(PAGE, /entry\.el = el\('div', 'permission'\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*entry\.el\.tabIndex = -1;/, 'a permission request\'s card can take the focus');
  assert.match(PAGE, /entry\.el = el\('div', 'permission q-approval'\);\n\s*entry\.el\.tabIndex = -1;/, 'and an approval\'s');
  assert.match(CSS, /\n\.permission:focus \{\n  outline: none;\n\}/);
});
