// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two lines of Claude Code's own that the chat page draws as Claude Code's panel does: what a command the program ran
 * itself said (/model, /cost), a grey line, and a message a UserPromptSubmit hook blocked, a warning line with the hook
 * and its script under it, whose message goes back into the message box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { colour, resolve } = require('./palette');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const BLOCKED = 'UserPromptSubmit operation blocked by hook:\n  [~/.claude/hooks/no-secrets.sh]: The message names a key\n\nOriginal prompt: deploy with key AKIA';

test('a local command is a line and a blocked message a warning, each in its own style', () => {
  assert.equal(O.otherStyle({ otherKind: 'localCommand' }), 'line');
  assert.equal(O.otherStyle({ otherKind: 'codeRewind' }), 'line', 'so is the engine\'s line once a rewind put the code back');
  assert.equal(O.otherStyle({ otherKind: 'promptBlocked' }), 'blocked');
  assert.deepEqual(O.blockedPrompt({ text: BLOCKED, title: 'A UserPromptSubmit hook blocked this message: The message names a key' }),
    { reason: 'The message names a key', source: 'UserPromptSubmit · ~/.claude/hooks/no-secrets.sh' });
  const two = 'UserPromptSubmit operation blocked by hook:\n  [a.sh]: first\n  [b.sh]: second';
  assert.deepEqual(O.blockedPrompt({ text: two }), { reason: '[a.sh]: first\n  [b.sh]: second', source: 'UserPromptSubmit' }, 'two scripts keep their names in the reason');
  assert.deepEqual(O.blockedPrompt({ text: '', title: 'A UserPromptSubmit hook blocked this message: no tokens' }), { reason: 'no tokens', source: '' });
  assert.deepEqual(O.blockedPrompt({ text: '', title: 'A UserPromptSubmit hook blocked this message.' }), { reason: '', source: '' });
  assert.match(PAGE, /words\.append\(el\('span', 'blocked-title', `A hook blocked the prompt\$\{b\.reason \? ':' : ''\}`\)\);\n\s*if \(b\.reason\) words\.append\(' ', el\('span', 'blocked-reason', b\.reason\)\);/,
    'the title, then the reason in an element of its own');
  assert.match(CSS, /\.notice\.level-local \{[^}]*color: var\(--muted\);/);
  assert.match(CSS, /\.notice\.level-warning \.blocked-source \{/);
});

test('on a Claude Code page a blocked message is three lines, in the inks and the warning colour of the Claude Code panel', () => {
  const rule = (sel) => {
    const at = CSS.indexOf(`${sel} {`);
    assert.ok(at >= 0, `${sel} has a rule`);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  const P = 'body[data-look="panel"] .notice.level-warning';
  assert.match(rule(`${P} .blocked-head .codicon`), /color: var\(--cc-warning-mark, var\(--vscode-editorWarning-foreground\)\);/);
  const title = rule(`${P} .blocked-title`);
  assert.match(title, /color: var\(--at-ink-strong\);/);
  assert.match(title, /font-weight: 500;/);
  const reason = rule(`${P} .blocked-reason`);
  assert.match(reason, /display: block;/, 'the reason under the title');
  assert.match(reason, /color: var\(--at-fg\);/);
  const source = rule(`${P} .blocked-source`);
  assert.match(source, /color: var\(--at-ink-quiet\);/);
  assert.match(source, /font-size: 1em;/, "the hook at the chat's size");
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'command-odd.css'), 'utf8'), /body\[data-look="panel"\] \{[^}]*--cc-warning-mark: #e1c08d;/,
    'the warning colour is defined for these pages');
});

test("a Claude Code pill says Ultracode while it is on, and the command menu's Model section has Thinking and Switch models with their switches", () => {
  assert.match(PAGE, /const ultra = !loading && \(lastOptions \|\| \[\]\)\.some\(\(o\) => o && o\.id === 'ultracode' && o\.value === 'on'\);/);
  assert.match(PAGE, /\.\.\.\(ultra \? \[el\('span', 'model-ultracode', ' · Ultracode'\)\] : \[\]\)/);
  assert.match(CSS, /\.model-ultracode \{\n\s*color: var\(--vscode-charts-purple, #a855f7\);/);
  assert.match(CSS, /\.switch-track\.on\.ultracode \{\n\s*background: var\(--vscode-charts-purple, #a855f7\);/, "Ultracode's switch in the same colour, as the panel's");
  assert.match(PAGE, /const SLASH_SWITCHES = Object\.freeze\(\{ ultracode: \{ name: 'ultracode', icon: 'rocket' \}, thinking: \{ name: 'thinking', icon: 'lightbulb' \},\n\s*switchModelsOnFlag: \{ name: 'switch-models', icon: 'arrow-swap' \} \}\);/);
  assert.match(PAGE, /if \(AGENT === 'Claude Code'\) \{\n\s*const model = list\.find\(\(c\) => c\.name === 'model'\);\n\s*if \(model\) model\.section = 'Model';\n\s*for \(const o of switchesNow\(\)\.filter\(\(x\) => SLASH_SWITCHES\[x\.id\]\)\) \{/);
  assert.match(PAGE, /run: \(\) => api\.postMessage\(\{ type: 'setOption', id: o\.id, value: on \? 'off' : 'on' \}\) \}\);/);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.section && \(i === 0 \|\| menu\.items\[i - 1\]\.section !== it\.section\)\) rows\.push\(el\('div', `model-group-label panel-section\$\{i > 0 \? ' after' : ''\}`, sectionWords\(it\.section\)\)\);/,
    "a section's name over its first command, drawn as the panel's sections are");
  assert.match(PAGE, /else if \(menu\.kind === 'slash' && typeof it\.toggle === 'boolean'\) \{[\s\S]{0,500}row\.append\(icon\(it\.icon \|\| 'symbol-event'\), matchName\('', it\.label \|\| it\.name, menu\.token\.query\), track\);/);
  assert.match(CSS, /\.menu-item\.menu-switch \.switch-track \{\n\s*flex: none;\n\s*margin-left: auto;/);
  assert.match(PAGE, /return \[\.\.\.list\.filter\(\(c\) => !c\.section\), \.\.\.list\.filter\(\(c\) => c\.section\)\];/, "the section comes after the page's other commands");
});

test("what a command of the program's own said is a line with its time, its inline code drawn as code", () => {
  const P = require('../../media/chat.js');
  assert.deepEqual(P.codeSpans('Set model to `Haiku 4.5` and saved as your default for new sessions'),
    [{ text: 'Set model to ', code: false }, { text: 'Haiku 4.5', code: true }, { text: ' and saved as your default for new sessions', code: false }]);
  assert.deepEqual(P.codeSpans('a `b'), [{ text: 'a `b', code: false }], 'a backtick with no closing one stays');
  assert.deepEqual(P.codeSpans(''), [{ text: '', code: false }]);
  assert.match(PAGE, /entry\.lineTime = el\('span', 'time'\);\n\s*entry\.lineBody = el\('span', 'notice-text'\);\n\s*entry\.el\.append\(entry\.lineTime, entry\.lineBody\);/);
  assert.match(PAGE, /const spans = \(text\) => P\.codeSpans\(text\)\.map\(\(p\) => \(p\.code \? el\('code', '', p\.text\) : document\.createTextNode\(p\.text\)\)\);/);
  assert.match(PAGE, /if \(!rewound\) stampIn\(entry\.lineTime, item\);[\s\S]{0,900}\} else entry\.lineBody\.replaceChildren\(\.\.\.\(CN \? CN\.words\(noted, item, said, spans, el\) : spans\(said\)\)\);/,
    'its time, and its words with their inline code, unless it is the new look\'s line after a code rewind');
  assert.match(CSS, /\.notice\.level-local code \{\n\s*font-family: var\(--mono\);/);
});

test('a model the model box switched to between turns is a line across the log naming it; a /model typed in a turn stays a line', () => {
  const vm = require('../../src/ui/view-model');
  const set = (id) => ({ type: 'other', kind: 'localCommand', id: `local:${id}`, title: 'Set model to us.anthropic.claude-sonnet-4-6',
    text: 'Set model to `us.anthropic.claude-sonnet-4-6`', detail: { command: 'model', args: 'us.anthropic.claude-sonnet-4-6' }, status: 'done', at: 5 });
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 }, set('a')], vm.initialState(), 5);
  const between = s.items.find((it) => it.kind === 'other');
  assert.equal(between.switchedTo, 'us.anthropic.claude-sonnet-4-6');
  assert.equal(O.otherStyle(between), 'switch');
  s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, set('b')], vm.initialState(), 5);
  const typed = s.items.find((it) => it.kind === 'other');
  assert.equal(typed.switchedTo, undefined);
  assert.equal(O.otherStyle(typed), 'line');
  assert.match(PAGE, /if \(style === 'switch'\) \{\n\s*entry\.line = style;\n\s*entry\.el = el\('div', 'switch-line'\);\n\s*entry\.lineLabel = el\('span', 'switch-label'\);\n\s*if \(LOOK === 'panel'\) openableSwitch\(entry\);\n\s*entry\.el\.append\(el\('span', 'switch-wave'\), entry\.lineLabel, el\('span', 'switch-wave'\)\);/);
  assert.match(PAGE, /put\(entry\.lineFull \|\| entry\.lineLabel, `Switched to \$\{named \|\| \(known && listedName\(known\)\) \|\| said \|\| P\.modelLabel\(id\)\}`\);/);
  assert.match(PAGE, /const listedName = \(m\) => \(m\.description \? C\.modelWords\(m\.name, m\.description\)\.name : m\.name\);/, 'named as its row in the model list names it');
  const C = require('../../media/composer.js');
  assert.equal(C.modelWords('Sonnet', 'Sonnet 5.5 · Most efficient for simpler tasks').name, 'Sonnet 5.5');
});

test('the message a hook blocked goes back into the message box, once the page is up', async () => {
  const listeners = new Set();
  const conversation = { engine: 'claude', on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: false, files: false, selection: false }) };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => true });
  panel.fromPage({ type: 'ready' });
  await settle();
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  fire({ type: 'other', kind: 'promptBlocked', id: 'blocked:u1', title: 'A UserPromptSubmit hook blocked this message: The message names a key', text: BLOCKED,
    detail: { reason: 'The message names a key', prompt: 'deploy with key AKIA' }, status: 'failed', at: 5 });
  fire({ type: 'other', kind: 'localCommand', id: 'local:u2', title: 'Set model to Haiku', text: 'Set model to Haiku', status: 'done', at: 6 });
  await settle();
  assert.deepEqual(panel.posted.filter((m) => m.type === 'draft').map((m) => m.text), ['deploy with key AKIA'], 'only the blocked message comes back');
  chat.dispose();
});

test("the slash menu's plan and editor commands name the conversation's agent", () => {
  assert.match(PAGE, /`Turn plan mode on: \$\{AGENT\} works out a plan with you before it changes anything`/);
  assert.match(PAGE, /`Stop telling \$\{AGENT\} the state of the editor with each message`/);
  assert.doesNotMatch(PAGE, /'Turn plan mode on: Codex works out/);
});

test("a Claude Code conversation's program starts once its page is up, once; other agents' do not", async () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  const make = (engine) => {
    const c = { engine, started: 0, on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, dispose() {},
      attachments: () => ({ images: false, files: false, selection: false }), start: async () => { c.started++; } };
    return c;
  };
  const open = async (conversation) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => true });
    panel.fromPage({ type: 'ready' });
    panel.fromPage({ type: 'ready' });
    await settle();
    chat.dispose();
  };
  const claude = make('claude');
  await open(withModelChoice(claude, { choose: async () => null }));
  assert.equal(claude.started, 1, 'started once, though the page came up twice');
  const codex = make('codex');
  await open(withModelChoice(codex, { choose: async () => null }));
  assert.equal(codex.started, 0, "another agent's start() is not this");
  const bare = make('claude');
  await open(bare);
  assert.equal(bare.started, 0, 'only the facade names the program start: a conversation\'s own start() may mean something else');
});

test("a Claude Code question is Claude Code's card: above the message box while it waits, numbered, Submit answer", () => {
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| \(AGENT === 'Codex' && !cxOwn\)\) ccAskCard\(entry\);/);
  assert.match(PAGE, /dockAsk\(entry, !decided\);/, 'it stays above the box until answered, then goes back to the log');
  assert.match(PAGE, /dock\.insertBefore\(entry\.el, over \|\| form\);/, "right over the message box, or over Codex's Work locally there");
  assert.match(PAGE, /if \(entry\.askSlot && entry\.askSlot\.parentElement\) entry\.askSlot\.replaceWith\(entry\.el\);/);
  assert.match(PAGE, /put\(entry\.submit, many \? 'Submit answers' : 'Submit answer'\);/);
  assert.match(PAGE, /put\(entry\.hint, 'Esc to cancel'\);/);
  assert.match(PAGE, /if \(cc\) label\.append\(el\('span', 'q-num', String\(n \+ 1\)\)\);/, 'its answers are numbered');
  assert.match(PAGE, /other\.placeholder = 'Other';/, 'its own answer is the last numbered row');
  assert.match(PAGE, /if \(resetDock\) resetDock\.before\(m\.items\);/, 'a reset takes the docked card away with the log (reset-dock.js)');
  assert.match(CSS, /\.question\.cc-ask\.docked \{/);
  assert.match(CSS, /\.question\.cc-ask\.q-folded > :not\(\.q-card-head\) \{\n\s*display: none;/);
});

test('a message a hook blocked shows as the user\'s message before the warning, once', () => {
  const vm = require('../../src/ui/view-model');
  const blocked = { type: 'other', kind: 'promptBlocked', id: 'blocked:u1', title: 'A UserPromptSubmit hook blocked this message: The message names a key', text: BLOCKED,
    detail: { reason: 'The message names a key', prompt: 'deploy with key AKIA' }, status: 'failed', at: 3 };
  let s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 2 }, blocked, blocked], vm.initialState(), 3);
  assert.deepEqual(s.items.filter((it) => it.kind === 'user' || it.kind === 'other').map((it) => [it.kind, it.kind === 'user' ? it.text : it.otherKind]),
    [['user', 'deploy with key AKIA'], ['other', 'promptBlocked']]);
  s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 2 }, { type: 'userMessage', text: 'deploy with key AKIA', at: 2 }, blocked], vm.initialState(), 3);
  assert.equal(s.items.filter((it) => it.kind === 'user').length, 1, 'one the program showed already is not drawn twice');
});

test("a Claude Code conversation's modes are named as Claude Code names them, each with its line, Bypass permissions whenever the engine lists it", () => {
  const C = require('../../media/composer.js');
  const values = ['default', 'acceptEdits', 'plan', 'auto'].map((value) => ({ value, name: value }));
  assert.deepEqual(C.claudeModes(values, 'default').map((m) => `${m.name}: ${m.description}`), [
    'Manual: Asks before edits and most commands',
    'Accept edits: Edits and deletes project files without asking',
    'Plan: Explores and presents a plan before editing',
    'Auto: Runs what it judges lower-risk, blocks the rest, rarely asks',
  ]);
  const allowed = [...values, { value: 'bypassPermissions', name: 'bypassPermissions' }];
  assert.deepEqual(C.claudeModes(allowed, 'default').map((m) => m.value), ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'],
    'listed while it is not the mode, so the menu and Shift+Tab reach it and come back to it');
  assert.equal(C.claudeModes(allowed, 'bypassPermissions').pop().name, 'Bypass permissions');
  assert.deepEqual(C.claudeModes([{ value: 'other', name: 'Other mode' }], 'other'), [{ value: 'other', name: 'Other mode' }], 'a mode it does not know keeps its name');
  assert.match(PAGE, /id === 'mode' && AGENT === 'Claude Code' && o \? C\.claudeModes\(o\.values, o\.value\)/);
});

test("a Claude Code reply's figures: cost to three places below a dollar, the model without claude- or a prefix like global.anthropic., the effort as the engine gives it", () => {
  const vm = require('../../src/ui/view-model');
  const run = (engine, modelId) => {
    const s = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1000, modelId, effort: 'medium' }, { type: 'text', delta: 'hi', at: 1000 },
      { type: 'usage', input: 10, output: 5, contextUsed: 15, contextWindow: 1000, costUsd: 0.1 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 14000 }], vm.initialState(), 14000);
    return s.items.find((it) => it.kind === 'figures').text;
  };
  assert.equal(run('claude', 'claude/claude-opus-5-5'), '13s · ctx 2% · cost $0.100 · opus-5-5 medium');
  assert.equal(run('claude', 'claude/global.anthropic.claude-sonnet-5-5'), '13s · ctx 2% · cost $0.100 · sonnet-5-5 medium');
  assert.equal(run('opencode', 'amazon-bedrock/global.anthropic.claude-sonnet-5-5'), '13s · ctx 2% · cost $0.10 · sonnet-5-5 medium', 'an OpenCode reply names its model as the Claude Code panel does, its cost its own');
});

test("a Claude Code call's row as Claude Code's panel draws it: a blue dot while it waits, its name unbolded, a shell call as $ command, a new file as +N", () => {
  assert.match(CSS, /body\[data-look="panel"\] \.tl\.state-running\.waiting::before, body\[data-look="panel"\] \.tool\.asking::before \{\n\s*background: var\(--cc-waiting-mark\);/);
  assert.match(CSS, /body\[data-agent="Claude Code"\] \.tool-head \.tool-name \{\n\s*font-weight: 400;/);
  assert.match(CSS, /\.tool\.cc-shell \.tool-in pre::before \{\n\s*content: '\$ ';/);
  assert.match(PAGE, /const ccShell = P\.isShell\(item\.name\) && prompt == null;/, 'on an OpenCode and a Codex page too');
  assert.match(PAGE, /const cxWrite = change\.kind === 'write' && typeof hook === 'function' \? hook\('writeLabel'\) : null;/, "a new file's row is +N in Claude Code's words, also on an OpenCode page, its line count on a Codex page");
});

test("a Claude Code turn in progress reads as one of Claude Code's verbs, or of the words the settings list, picked again as the turn goes on", () => {
  assert.ok(PAGE.includes('if (verbsOwn) return claudeVerb(head.turnStartedAt, slot, verbsOwn.listed, verbsOwn.mode === \'replace\');'),
    "the listed words alone in replace mode, added to Claude Code's own in append mode");
  assert.ok(PAGE.includes('return listed ? `${word}…` : claudeVerb(head.turnStartedAt, slot);'), 'a host that sends the words only combined');
  assert.ok(PAGE.includes("const lead = compacting ? 'Compacting…' : AGENT === 'Claude Code' ? ccLead() : `${word}…`;\n      /* While Claude Code thinks without showing it, the panel adds \"thinking · N tokens\" after the time. */\n      const thinking = AGENT === 'Claude Code' && Number.isInteger(head.thinkingTokens) ? P.thinkingWords(head.thinkingTokens) : '';\n      paintWorking(lead, [P.workedWords(worked.ms), thinking].filter(Boolean).join(' · '), tail);"),
    'an OpenCode turn has its word with "…", and every such page the time it has worked');
  assert.match(PAGE, /const compacting = lastEntry\(\(e\) => e\.item && e\.item\.kind === 'compaction' && e\.item\.status === 'running'\);/,
    'while the conversation is compacted, the new look says "Compacting…", on every agent\'s page');
  assert.ok(PAGE.includes("const pool = only && extra.length ? extra : extra.length ? [...new Set([...CLAUDE_VERBS, ...extra])] : CLAUDE_VERBS;"));
  const verbs = /const CLAUDE_VERBS = \[([^\]]+)\]/.exec(PAGE)[1].split(',').map((v) => v.trim().replace(/^'|'$/g, '')).filter(Boolean);
  assert.equal(verbs.length, 82);
  assert.ok(verbs.includes('Pontificating') && verbs.includes('Clauding'));
  assert.ok(PAGE.includes('if (verbTurn !== turnAt || verbSlotNow !== slot || !verbWord) {'), 'a verb for each stretch of the turn');
  assert.ok(!PAGE.includes("const lead = head.turnStartedAt ? `${word} · ${seconds(hostNow() - head.turnStartedAt)}` : word;"),
    "a Codex page's line is the new look's too: no line of its own with the word and the turn's time after a dot");
});

test("the working line counts the turn's time as the new look does: its waits for you left out, written from 5 s on, the verb picked again 2 s, 5 s and every 5 s in", () => {
  const P = require('../../media/chat.js');
  let w = P.turnWorked(null, 1000, false, 4000);
  assert.equal(w.ms, 3000);
  w = P.turnWorked(w.kept, 1000, true, 6000);
  assert.equal(w.ms, 5000, 'a wait starts');
  w = P.turnWorked(w.kept, 1000, true, 20000);
  assert.equal(w.ms, 5000, 'and the clock stands while it lasts');
  w = P.turnWorked(w.kept, 1000, false, 21000);
  assert.equal(w.ms, 5000, 'then goes on from where it stood');
  w = P.turnWorked(w.kept, 1000, false, 22000);
  assert.equal(w.ms, 6000);
  assert.equal(P.turnWorked(w.kept, 30000, false, 31000).ms, 1000, 'a new turn counts from its own start');
  assert.deepEqual(P.turnWorked(w.kept, undefined, false, 31000), { kept: null, ms: 0 });
  assert.deepEqual([4999, 5000, 59999, 60000, 125000, 3599000, 3600000, 3780000].map(P.workedWords), ['', '5s', '59s', '1m 0s', '2m 5s', '59m 59s', '1h 0m', '1h 3m']);
  assert.deepEqual([0, 1999, 2000, 4999, 5000, 9999, 10000, 15000].map(P.verbSlot), [0, 0, 1, 1, 2, 2, 3, 4]);
  /* With the waits the head says the turn had (view-model.js head turnWaitedMs, turnWaitingSince), those count, not
     what this page saw: a page opened while a question waits, or after one, counts the waits from before it. */
  assert.equal(P.turnWorked(null, 1000, true, 90000, { turnWaitedMs: 0, turnWaitingSince: 3000 }).ms, 2000, 'a page opened long into a wait');
  assert.equal(P.turnWorked(null, 1000, false, 95000, { turnWaitedMs: 87000, turnWaitingSince: null }).ms, 7000, 'and once it is answered');
  assert.equal(P.turnWorked(null, 1000, false, 4000, { turnWaitedMs: 0, turnWaitingSince: null }).ms, 3000);
  assert.ok(PAGE.includes("worked = P.turnWorked(worked.kept, head.turnStartedAt, head.status === 'waiting', hostNow(), head);"));
  assert.ok(PAGE.includes("if (w.dots.parentNode !== statusEl) {\n      statusEl.replaceChildren(w.dots, w.word, w.time, w.tail);"), 'the dots are made once and swell on');
  assert.match(CSS, /\nbody #status\.working::before \{\n\s*content: none;/, 'no spinner but the dots, on every agent\'s page');
  assert.match(CSS, /#status \.st-dots i \{[^}]*animation: st-dot 1\.44s ease-in-out infinite;/);
  assert.equal(resolve((/\nbody #status\.working \{[^}]*--st-dots: ([^;]+);/.exec(CSS) || [])[1]), colour('claude-code', 'icon'), "in the icon's orange");
});

test("once a Claude Code conversation's program runs, the model it applies names the pill before the first message; a described model has its line", async () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  let model = '';
  const inner = { engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    attachments: () => ({ images: false, files: false, selection: false }), getModel: () => model, start: async () => { model = 'claude/claude-haiku-5-5'; } };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: withModelChoice(inner, { choose: async () => null }),
    listModels: async () => [{ id: 'claude/claude-haiku-5-5', name: 'Haiku 5.5', vendor: 'Anthropic', contextWindow: 200000, description: 'Fastest for quick answers' }], respond: () => true });
  panel.fromPage({ type: 'ready' });
  await settle(60);
  const last = panel.posted.filter((m) => m.type === 'models').pop();
  assert.equal(last && last.current, 'claude/claude-haiku-5-5', 'the pill names the model the program applies');
  assert.equal(last.models[0].description, 'Fastest for quick answers', 'the description reaches the page');
  chat.dispose();
  const C = require('../../media/composer.js');
  const fams = C.modelFamilies([{ id: 'claude/claude-haiku-5-5', name: 'Haiku 5.5', description: 'Fastest for quick answers' }], () => 'Anthropic');
  assert.equal(fams[0].families[0].variants[0].description, 'Fastest for quick answers');
  assert.match(PAGE, /const words = v\.description \? C\.modelWords\(f\.name, v\.description\) : \{ name: f\.name, details: v\.geo \? v\.label : '' \};\s*box\.append\(modelRow\(`model-row\$\{v\.description \? ' described' : ''\}`, words\.name, words\.details/);
  assert.match(CSS, /\.menu-item\.model-row\.described \.menu-desc \{[^}]*flex-basis: 100%;/);
});

test("the effort on a Claude Code reply's figures is the program's level, xhigh as it is", () => {
  const vm = require('../../src/ui/view-model');
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/claude-opus-5-5', effort: 'xhigh' },
    { type: 'text', delta: 'hi', at: 1000 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3000 }], vm.initialState(), 3000);
  assert.equal(s.items.find((it) => it.kind === 'figures').text, '2s · opus-5-5 xhigh');
});

test("the question card's own classes are put back after the row's class is written anew", () => {
  const fill = /entry\.el\.className = `question\$\{decided[\s\S]*?const unpicked/.exec(PAGE);
  assert.ok(fill, 'the class is written first');
  assert.match(fill[0], /entry\.el\.classList\.add\('cc-ask'\);[\s\S]*entry\.el\.classList\.toggle\('q-folded', !decided && !!entry\.askFolded\);[\s\S]*dockAsk\(entry, !decided\);/);
  assert.match(PAGE, /if \(on\) \{\n\s*entry\.el\.classList\.add\('docked'\);/);
});

test("the panel sends the listed words apart with their mode, which a Claude Code page adds to Claude Code's own in append mode", () => {
  const panel = createFakePanel();
  const conversation = { engine: 'claude', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {}, dispose() {}, attachments: () => ({ images: false, files: false, selection: false }) };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => true,
    view: { focus: () => false, pin: () => true, workingVerbs: () => ['Working', 'Herding'], workingList: () => ({ mode: 'append', verbs: ['Herding', 3, ''] }) } });
  panel.fromPage({ type: 'ready' });
  chat.postView();
  const sent = panel.posted.filter((m) => m.type === 'verbs').map(({ now, ...m }) => m).pop();
  assert.deepEqual(sent, { type: 'verbs', verbs: ['Working', 'Herding'], mode: 'append', listed: ['Herding'] });
  chat.dispose();
  assert.match(PAGE, /verbsOwn = \(m\.mode === 'append' \|\| m\.mode === 'replace'\) && listed\.length \? \{ mode: m\.mode, listed \} : null;/);
});

test("the Other row of Claude Code's question card is a text box, and once it is the answer the answered card keeps it", () => {
  assert.match(CSS, /\.q-option input:not\(\.q-other\) \{\s*appearance: none;/, 'the round and square boxes leave the own-answer box alone');
  assert.match(CSS, /\.question\.settled:not\(\.q-all\) \.q-option:has\(input:not\(:checked\):not\(\[data-bool\]\):not\(\.q-other\)\) \{\s*display: none;/);
  assert.match(CSS, /\.question\.settled \.q-other-row:has\(input:checked\) \.q-other \{\s*opacity: 1;\s*font-weight: 600;/);
  assert.match(PAGE, /entry\.form\.querySelectorAll\('\.q-option input:not\(:checked\):not\(\.q-other\)'\)\.length/, 'Show all options counts the choices left out, not the box');
});

test("an answered Claude Code question folds the choices left out behind Show all options only from two of them, its Other row not counted, as the panel's does", () => {
  assert.match(PAGE, /const unpicked = decided \? entry\.form\.querySelectorAll\('\.q-option input:not\(:checked\):not\(\[data-bool\]\):not\(\[data-other\]\):not\(\.q-other\)'\)\.length : 0;/,
    'the Other row\'s own pick is no choice: a question of two options with one picked shows both, as the Claude Code panel does');
  assert.match(PAGE, /function paintAllOptions\(entry, decided, unpicked\) \{\n\s*const folds = unpicked > 1;/, 'folded from two left out');
  assert.match(CSS, /body \.question\.settled \.q-other-row:not\(:has\(input:checked\)\) \{/, 'and an Other row not picked stays hidden when every choice shows');
});

test("an answered Claude Code question whose answer is words of the user's own shows its Other row picked", () => {
  assert.match(PAGE, /pick\.dataset\.other = f\.otherKey;/);
  assert.match(PAGE, /Object\.assign\(i, A\.answeredInput\(i, item\.answer, item\.requestId\)\)/, 'the form is filled as media/asks.js says');
  const A = require('../../media/asks.js');
  const other = { name: 'r1:q0', type: 'radio', value: '', dataset: { other: 'q0_custom' } };
  assert.deepEqual(A.answeredInput(other, { q0_custom: 'Mint tea' }, 'r1'), { checked: true });
  assert.deepEqual(A.answeredInput(other, { q0: 'Tea', q0_custom: '  ' }, 'r1'), { checked: false }, 'only words of the user\'s own pick it');
});

test("a Claude Code question whose options have previews shows the picked one's beside the options, below them on a narrow page, its header kept, as the panel's card does", () => {
  assert.match(PAGE, /if \(cc && f\.options\.some\(\(o\) => o\.preview\)\) \{/, 'a field with previews gets the pane');
  assert.match(PAGE, /box\.classList\.add\('q-has-preview'\);/);
  /* The card's classes are written anew at each fill (className), so the header's cut reads the field's class. */
  assert.match(PAGE, /const open = !!entry\.askOneTab && !entry\.askFolded && !card\.querySelector\('\.q-field\.q-has-preview'\)/, 'its one header is not cut away');
  assert.doesNotMatch(PAGE, /entry\.el\.classList\.add\('q-has-preview'\)/, 'no class on the card, which its next fill would take away');
  const LOOK_CSS = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'claude-look.css'), 'utf8');
  assert.match(LOOK_CSS, /\.question\.cc-ask \.q-field\.q-has-preview \{\s*display: flex;\s*flex-direction: column;/, 'on a narrow page one column, the preview under the options');
  assert.match(LOOK_CSS, /@media \(min-width: 576px\) \{\s*body\[data-look="panel"\] \.question\.cc-ask \.q-field\.q-has-preview \{\s*display: grid;\s*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 3fr\);\s*column-gap: 12px;/, 'from 576px two columns, two fifths for the question and its options, three for the preview, as the panel lays them');
  assert.match(LOOK_CSS, /\.q-field\.q-has-preview > legend \{\s*float: left;/, 'the question floated into the grid, so that it stands in the first column');
  assert.match(LOOK_CSS, /\.question\.cc-ask \.q-preview \{[^}]*border: 1px solid var\(--vscode-editorWidget-border, transparent\);[^}]*background: var\(--vscode-textCodeBlock-background/, 'the preview a box of its own, as the panel draws it');
  assert.match(LOOK_CSS, /\.question\.settled \.q-preview \{\s*display: none;/, 'and the answered row shows the answer alone, as the panel\'s does');
});
