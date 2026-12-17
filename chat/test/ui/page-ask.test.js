// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A rewind's question asked as the Claude Code panel's new look asks it: in a box at the top of the page that quotes
   the message, its answers numbered (chat.js showAsk, ChatPanel ask, index.js askRewind); and a Claude Code fork named
   with " (fork)" after the conversation's title. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('a conversation holds work while its turn runs or waits, or while what its background pill counts runs; ended and stopped work does not count', () => {
  const C = require('../../media/composer.js');
  const map = (over) => ({ type: 'agentMap', shown: true, me: { title: 'T', dot: 'idle' }, background: [], detached: [], runs: [], subagents: [], ...over });
  assert.equal(C.holdsWork(null, { status: 'idle' }), false);
  assert.equal(C.holdsWork(null, { status: 'working' }), true, 'its turn runs');
  assert.equal(C.holdsWork(null, { status: 'waiting' }), true, 'it waits for the user');
  assert.equal(C.holdsWork(null, { status: 'idle', runningInTurn: 2 }), true, 'commands its turn runs');
  for (const k of ['background', 'detached', 'runs', 'codexExec', 'workers', 'sessions', 'subagents']) {
    assert.equal(C.holdsWork(map({ [k]: [{ key: `${k}:1` }] }), { status: 'idle' }), true, `a running entry of ${k}`);
  }
  assert.equal(C.holdsWork(map({ subagents: [{ key: 's', ended: true }], sessions: [{ key: 'b', dot: 'stopped' }] }), { status: 'idle' }), false, 'ended or stopped work');
  assert.equal(C.holdsWork(map({ wakeups: [{ key: 'w' }], scheduled: [{ key: 'x', armed: true }] }), { status: 'idle' }), false, 'a timer is no work in the process');
});

test("the host asks the background pill's map whether a conversation holds work, and goes on beside it in a fork when it does", () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  let snap = { title: 'T', activity: 'stopped', background: [] };
  const conversation = { engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, dispose() {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation, snapshot: () => snap });
  assert.equal(chat.holdsWork(), false);
  snap = { ...snap, background: [{ kind: 'command', id: 'call_1', title: 'npm test', pid: 4321, since: 100 }] };
  assert.equal(chat.holdsWork(), true, 'a command it moved to the background');
  chat.dispose();
  assert.equal(chat.holdsWork(), false, 'nothing once disposed');
  assert.match(HOST, /const held = !first && holdsWork\(chat\);/);
  assert.match(HOST, /rewinding\.choicePage\(\{ modes, staged, error, cwd, first, held \}\)/);
  assert.match(HOST, /return rewound\(id, e, chat, target, mid, chosen\.mode, staged, false, first \|\| held\);/);
  assert.match(HOST, /'conversation', await backend\.rewindStage\(id, mid, \{ mode: 'conversation' \}\), false, holdsWork\(chat\)\);/, 'Rewind session to here, should work start by then');
  assert.match(HOST, /if \(beside\) \{\n\s*await nameFork\(id, r\.id, mid, target\);\n\s*await openSession\(r\.id, 'tab'\);/, 'a tab of its own, this one left as it is');
  assert.match(PAGE, /!first && !\(NEW_LOOK && C\.holdsWork\(agentMap, head\)\)\) rewinds\.push\(\{ act: 'rewind-session', label: 'Rewind session to here' \}\);/,
    'no Rewind session to here in the message menu meanwhile');
});

test('while a turn runs the Fork or rewind button stays, its menu the forks and Rewind code to here, as the Claude Code panel has it', () => {
  const show = /function showRewind\(entry\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(show, /if \(entry\.menuBtn\) entry\.menuBtn\.hidden = !msgMenuRows\(entry\)\.some\(\(r\) => r\.act\);/, 'the new look shows the button whenever its menu has a row');
  const rows = /function msgMenuRows\(entry\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(rows, /const idle = !!head && head\.status === 'idle';/);
  assert.match(rows, /if \(caps\.rewind && caps\.codeRewind === 'menu'\) \{\n\s*rewinds\.push\(\{ act: 'rewind-code'/, 'Rewind code to here and the fork with the code whatever the turn');
  assert.match(rows, /if \(caps\.rewind && idle && modes\.includes\('conversation'\)/, 'Rewind session to here only once the turn ends');
  assert.match(rows, /if \(caps\.rewind && idle && !rewinds\.length && NEW_LOOK\) rewinds\.push\(\{ act: 'rewind'/, "and OpenCode's rewind of the files and the conversation too");
  assert.match(rows, /const rows = caps\.forkFrom \? \[\{ act: 'fork', label: 'Fork session from here' \}\] : \[\];/, 'Fork session from here whatever the turn');
  assert.match(PAGE, /if \(msgMenu && !msgMenu\.hidden && \(NEW_LOOK \? menuActs\(msgMenu\.entry\) !== msgMenu\.acts : /, 'an open menu closes once what it offers changes');
  assert.match(PANEL, /if \(this\.state\.status !== 'idle' && !\(how && how\.mode === 'code' && this\.busyRewinds\(\)\)\)/, 'the panel takes Rewind code to here during a turn');
  assert.match(PANEL, /if \(this\.state\.status !== 'idle' && !this\.busyRewinds\(\)\) \{ this\.showError\(new Error\('Stop the turn or wait for it to end before forking\.'\)\)/, 'and the forks');
});

test('the page draws the question at its top: the title, the message quoted, the counts coloured, the files and the warning apart, the answers numbered', () => {
  const show = /function showAsk\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(show, /if \(pageAsk\) answerPageAsk\(''\);/, 'a second question cancels the first');
  assert.match(show, /box\.append\(el\('div', 'ask-title', String\(m\.title \|\| ''\)\)\);/);
  assert.match(show, /if \(typeof m\.quote === 'string' && m\.quote\.trim\(\)\) box\.append\(el\('div', 'ask-quote', m\.quote\)\);/);
  assert.match(show, /\{ label: 'Cancel', cancel: true \}\]/, 'Cancel is the last answer');
  assert.match(show, /row\.dataset\.key = String\(i \+ 1\);/, 'each answer numbered');
  assert.match(show, /row\.disabled = b\.disabled === true;/, 'an answer the program cannot take is greyed out');
  assert.match(show, /answerPageAsk\(b\.cancel \? '' : picked \? picked\.dataset\.label : b\.label\);/, 'with a list, Rewind answers with the choice picked');
  assert.match(show, /list\.setAttribute\('role', 'radiogroup'\);/, 'the choices a list to pick one of');
  assert.match(show, /m\.note\.kind === 'error' \? 'ask-note ask-error' : 'ask-note ask-said'/, "the program's words in a red or a grey box");
  assert.match(show, /log\.before\(box\);/);
  const detail = /function askDetail\(detail\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(detail, /if \(\/\^ \{2\}\\S\/\.test\(line\)\)/, 'an indented line is a file');
  assert.match(detail, /if \(ASK_WARNING\.test\(line\)\) \{ blocks\.push\(el\('div', 'ask-warn ask-code', line\)\); continue; \}/);
  assert.match(detail, /el\('span', 'n-del', m\[1\]\)[\s\S]*el\('span', 'n-add', m\[2\]\)/, 'the lines removed in red and added in green');
  assert.match(PAGE, /const code = !picked \|\| picked\.dataset\.code === 'true';\n\s*for \(const b of box\.querySelectorAll\('\.ask-code'\)\) b\.hidden = !code;/, 'a choice that leaves the code says nothing of the files');
  assert.match(PAGE, /const row = n \? rows\[n - 1\] : e\.key === 'Escape' \? rows\[rows\.length - 1\] : e\.key === 'Enter'/, 'keys 1 to 9, Esc and Enter');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'askAnswer', id, pick \}\);/);
  assert.match(CSS, /\.page-ask \{\n\s*position: absolute;\n\s*top: 8px;/);
  assert.match(CSS, /\.page-ask \.ask-answer::before \{\n\s*content: attr\(data-key\);/);
});

test('with no file to put back, what a rewind never undoes is a grey block with an info sign, and Cancel the main answer, as in the Claude Code panel', () => {
  const rewinding = require('../../src/host/rewind');
  const page = rewinding.codePage({ messageId: 'm1', tracked: true, files: [], modes: ['conversation'] });
  assert.deepEqual([page.detail.split('\n'), page.buttons], [['No edits can be undone from here.', 'Changes by commands and agents aren\u2019t undone.'], [{ label: 'Rewind', disabled: true }]]);
  const ASK_INFO = new RegExp(/const ASK_INFO = \/(.*)\/;/.exec(PAGE)[1].replace(/\\\\/g, '\\'));
  assert.ok(ASK_INFO.test(page.detail.split('\n')[1]) && !ASK_INFO.test(page.detail.split('\n')[0]), "the page knows the core's second line, and only it");
  const detail = /function askDetail\(detail\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(detail, /if \(ASK_INFO\.test\(line\)\) \{ blocks\.push\(el\('div', 'ask-info ask-code', line\)\); continue; \}/);
  const show = /function showAsk\(m\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(show, /const main = list\[0\] && !list\[0\]\.disabled \? 0 : list\.length - 1;/, 'Cancel is the main answer where the first cannot be picked');
  assert.match(show, /const row = el\('button', i === main \? 'ask-answer primary' : 'ask-answer'\);/);
  assert.match(show, /\(answers\.querySelector\('\.ask-answer:not\(:disabled\)'\) \|\| answers\.lastChild\)\.focus\(\);/, 'and has the focus');
  assert.match(CSS, /\.page-ask \.ask-info \{[^}]*border-radius: 6px;[^}]*background: var\(--at-fill\);/, 'grey, with the warning block\'s shape');
  assert.match(CSS, /\.page-ask \.ask-info::before \{\n\s*content: '\\ea74';/, 'and the info sign');
});

test('the host asks on the page only where the page can show it, and in a modal of the window otherwise', () => {
  assert.match(PANEL, /if \(this\.disposed \|\| !this\.ready \|\| !list\.length \|\| \(this\.panel && this\.panel\.visible === false\)\) return Promise\.resolve\(null\);/,
    'a Codex conversation\'s page asks too, as the other agents\' do');
  assert.match(PANEL, /const can = new Set\(options\.length \? options\.map\(\(c\) => c\.label\) : list\.filter\(\(b\) => !b\.disabled\)\.map\(\(b\) => b\.label\)\);/, 'only a choice offered, or a button not greyed, is an answer');
  assert.match(PANEL, /case 'askAnswer': \{/);
  assert.match(HOST, /if \(asked === null\) return showModal\('warning', message, detail, \.\.\.buttons\.map/, 'a page that cannot ask leaves it to a modal');
  assert.ok(HOST.includes('askRewind(chat, target, ask.message, ask.detail, [REWIND])'), "OpenCode's one confirmation");
  assert.match(HOST, /const page = rewinding\.codePage\(staged, \{ fork, cwd \}\);/, 'Rewind code and Fork and rewind');
  assert.match(HOST, /const page = rewinding\.choicePage\(\{ modes, staged, error, cwd, first, held \}\);/, 'the choice');
  assert.match(HOST, /rewinding\.choiceConfirmation\(\{ modes, staged, error, cwd, subject: \(target && target\.text\) \|\| '', first, held \}\)/, 'the modal quotes the message too');
});

test('on the first message the copy opens beside the conversation, which stays as it is', () => {
  assert.match(HOST, /return rewound\(id, e, chat, target, mid, chosen\.mode, staged, true, first \|\| held\);/);
  assert.match(HOST, /if \(beside\) \{\n\s*await nameFork\(id, r\.id, mid, target\);\n\s*await openSession\(r\.id, 'tab'\);/, 'a fork of it, named before it opens');
  assert.match(HOST, /async function firstMessage\(id, mid, target\) \{/);
  assert.match(HOST, /return \(users\[0\]\.id \|\| users\[0\]\.messageId\) === mid;/, "by OpenCode's id or Claude Code's messageId");
});

test('with words in the box the / button still opens the commands', () => {
  assert.match(PAGE, /if \(NEW_LOOK && !input\.value\.startsWith\('\/'\)\) \{\n\s*const items = slashCommands\(''\);[\s\S]*?menu = \{ kind: 'slash', items, index: AGENT === 'Codex' \? 0 : -1, token: \{ start: 0, end: 0, query: '' \} \};/);
});

test("the line once the code went back: no time, a dash, or a warning sign and its first words standing out", () => {
  assert.match(PAGE, /const rewound = NEW_LOOK && item\.otherKind === 'codeRewind';[\s\S]{0,900}?entry\.lineTime\.hidden = rewound \|\| noted;\n\s*if \(noted\) \{[^\n]*\}\n\s*else if \(!rewound\) stampIn\(entry\.lineTime, item\);/);
  assert.match(PAGE, /const skipped = \/\^Code rewind completed\/\.exec\(said\);/);
  assert.match(PAGE, /entry\.el\.replaceChildren\(entry\.lineTime, skipped \? icon\('warning'\) : el\('span', 'cr-dash', '–'\), words\);/);
});

test('a Claude Code conversation without a title is "Claude Code" on its tab', () => {
  const EDITOR = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-editor.js'), 'utf8');
  assert.match(EDITOR, /engine === 'claude' && untitled \? \{ \.\.\.s, title: CLAUDE_NO_TITLE \} : s;/);
  assert.match(EDITOR, /const CLAUDE_NO_TITLE = 'Claude Code';/);
});

test('a Claude Code fork is named after the conversation, with " (fork)"', () => {
  assert.match(HOST, /const from = backend\.engineOf\(id\) === 'claude' && [^\n]* \? plainTitle\(titleOf\(id\)\) : '';\n\s*if \(from\) await renameConversation\(copyId, \/ \\\(fork\\\)\$\/\.test\(from\) \? from : `\$\{from\} \(fork\)`\)/);
  const fork = /async function forkFromMessage\(id, target, chat = null\) \{([\s\S]*?)\n  \}\n/.exec(HOST)[1];
  assert.ok(fork.indexOf('await nameFork(id, f.id, mid, target);') >= 0 && fork.indexOf('await nameFork(') < fork.indexOf('await openSession(f.id)'), 'Fork from here names its copy before it opens');
});

test('a Claude Code fork from the first message is a new conversation, left untitled as the panel leaves it', () => {
  const name = /async function nameFork\(id, copyId, mid, target\) \{([\s\S]*?)\n  \}\n/.exec(HOST)[1];
  assert.match(name, /const from = backend\.engineOf\(id\) === 'claude' && !\(await firstMessage\(id, mid, target\)\) \? plainTitle\(titleOf\(id\)\) : '';/,
    'no " (fork)" name for the copy made from before the first message');
  assert.ok(name.indexOf('firstMessage(id, mid, target)') < name.indexOf('renameConversation('), 'decided before the copy is named');
});

test('a Codex conversation\'s page asks its rewind question itself, with its list and keys, rather than a modal', async () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'codex';
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await new Promise((r) => setTimeout(r, 20));
    const asked = chat.ask({ title: 'Rewind to here?', choices: [{ label: 'Code only' }, { label: 'Conversation only', picked: true }], buttons: ['Rewind'] });
    await new Promise((r) => setTimeout(r, 20));
    const q = panel.posted.filter((m) => m.type === 'ask').pop();
    assert.ok(q, 'the page is asked');
    assert.deepEqual(q.choices.map((c) => c.label), ['Code only', 'Conversation only']);
    panel.fromPage({ type: 'askAnswer', id: q.id, pick: 'Conversation only' });
    assert.equal(await asked, 'Conversation only');
  } finally { chat.dispose(); }
});

test('once the code alone went back, its line takes the log to its end, as the Claude Code panel\'s new look does; a fork does not', () => {
  const answer = /function answerPageAsk\(pick\) \{([\s\S]*?)\n  \}\n/.exec(PAGE)[1];
  assert.match(answer, /if \(\(title === 'Rewind code' && pick === 'Rewind'\) \|\| \(title === 'Rewind' && pick === 'Code only'\)\) codeRewindAt = Date\.now\(\);/,
    'Rewind code to here and Code only, not Fork and rewind nor Code and conversation');
  assert.match(PAGE, /if \(rewound\) \{\n\s*if \(codeRewindAt && Date\.now\(\) - codeRewindAt < 60000\) \{ codeRewindAt = 0; stick = true; scheduleEnd\(\); \}/, 'the line it brings, once');
});
