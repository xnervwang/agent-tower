// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the parts of a Codex conversation's page that the shared page draws: keys on an approval card, a form's
 * fields and the sentences that say what is wrong with them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test("the number keys answer a Codex approval card as they answer the other agents' requests", () => {
  assert.match(PAGE, /const entry = openPermission\(document\.activeElement\) \|\| openPermission\(\);\n\s*\/\* The button the key is written on/);
  assert.doesNotMatch(PAGE, /if \(entry && LOOK === 'codex'\) return;/);
});

test('a Codex form says what is wrong in Codex\'s words, checks a format and a least length, and needs Yes or No picked', () => {
  const fields = vm.formFields({
    properties: {
      name: { type: 'string', title: 'Name', minLength: 3 },
      mail: { type: 'string', title: 'Mail', format: 'email' },
      sure: { type: 'boolean', title: 'Sure' },
      n: { type: 'integer', title: 'Count', minimum: 1, maximum: 9 },
      tags: { type: 'array', title: 'Tags', items: { enum: ['x', 'y', 'z'] }, minItems: 2 },
      note: { type: 'string', title: 'Note', maxLength: 1 },
    },
    required: ['name', 'sure', 'n'],
  });
  assert.equal(fields.find((f) => f.key === 'mail').format, 'email');
  const values = { name: 'ab', mail: 'x', sure: '', n: '12', tags: ['x'], note: 'ab' };
  assert.deepEqual(vm.formContent(fields, values, { codex: true }).errors, ['Name: Use at least 3 characters', 'Mail: Use a valid email address',
    'Sure: Check this answer and try again', 'Count: Enter a whole number from 1 to 9', 'Tags: Choose at least 2 items', 'Note: Use up to 1 character']);
  assert.deepEqual(vm.formContent(fields, values).errors, ['Name: at least 3 characters.', 'Mail: not a valid email address.',
    'Count: at most 9.', 'Tags: pick at least 2.', 'Note: at most 1 characters.'], 'the other agents\' forms keep their words, a yes-or-no counts as No');
  const fine = vm.formContent(fields, { name: 'abc', mail: 'a@b.co', sure: 'false', n: '3', tags: ['x', 'y'] }, { codex: true });
  assert.deepEqual(fine, { content: { name: 'abc', mail: 'a@b.co', sure: false, n: 3, tags: ['x', 'y'] }, errors: [] });
  assert.match(PANEL, /vm\.formContent\(item\.fields, msg\.values, \{ codex: !!this\.conversation && this\.conversation\.engine === 'codex' \}\)/);
});

test("an MCP server's form on a Codex page is drawn as the Claude Code panel draws one, and an email, URL or date box is of its own kind", () => {
  assert.match(PAGE, /const look = !!entry\.formLook;/);
  assert.match(PAGE, /if \(!f\.required\) head\.append\(el\('span', 'q-optional', ' \(optional\)'\)\);/, '(optional) after the name of a field that need not be filled');
  assert.match(PAGE, /if \(look && f\.type === 'choice'\) \{\n\s*const pick = el\('select', 'q-select'\);[\s\S]{0,160}const none = el\('option', '', 'Choose\\u2026'\);/, 'one choice of several a list, Choose… at first');
  assert.match(PAGE, /label\.append\(i, el\('span', null, look \? f\.title : 'Yes'\)\);/, 'a yes or no a box to tick beside the field\'s name');
  assert.match(PAGE, /f\.type === 'boolean' && f\.required && hook\('yesNoChoices'\) && !look\) \{/, 'Yes and No only where a question asks it, not on a form');
  assert.match(PAGE, /if \(look && desc\) box\.append\(desc\);/, 'what a field is for under it');
  assert.match(PAGE, /out\[f\.key\] = \(own\.find\(\(i\) => i\.tagName === 'SELECT' \|\| i\.checked\) \|\| \{\}\)\.value \|\| '';/, 'the list\'s pick is the answer');
  assert.match(PAGE, /const cxKind = hook\('textKind'\);\n\s*const kind = cxKind \? cxKind\(f\.format\) : false;/);
  assert.match(PAGE, /function textKind\(format\) \{\n\s*return \{ email: 'email', uri: 'url', date: 'date' \}\[format\];/);
});

const R = require('../../media/context-ring.js');
const CSS = chatText.style();

test('a Codex conversation takes no /compact while a turn runs: the note says so, nothing is sent', () => {
  assert.match(PAGE, /if \(AGENT === 'Codex' && head && head\.status !== 'idle' && \/\^\\\/compact\(\\s\|\$\)\/\.test\(text\.trim\(\)\)\) \{\n\s*closeMenu\(\);\n\s*showNote\('Compact is disabled while a chat is in progress'\);\n\s*return;/);
});

test('a Codex conversation\'s ring: its label, no warning colour, an outline from 80% of the window, 1px out with corners of 4px', () => {
  assert.match(PAGE, /`Context: \$\{pct\}% of the window in use\.\$\{caps\.compact === true \? ' Click to compact this conversation now\.' : ''\}`/);
  /* Only the other pages' ring changes colour, once the window is full, as the Claude Code panel's new look draws its ring. */
  assert.match(PAGE, /ring\.classList\.toggle\('full', LOOK === 'panel' && pct != null && Math\.round\(pct\) >= 100\);/);
  assert.match(PAGE, /const early = LOOK === 'codex' \? R\.lowAt\(pct\) : R\.lowBeforeCompact\(h\);/);
  assert.equal(R.lowAt(79), false);
  assert.equal(R.lowAt(80), true);
  assert.equal(R.lowAt(null), false);
  /* Where Codex compacts at 60% of the window the old rule outlined from 45%. */
  assert.equal(R.lowBeforeCompact({ compactAt: 60000, contextWindow: 100000, contextUsed: 46000 }), true, 'the others\' rule as before');
  assert.match(CSS, /body\[data-look="codex"\] \.ring\.low \{\n\s*outline-offset: 1px;\n\s*border-radius: 4px;\n\}/);
});

test('a window Codex cut to what the model allows says Codex\'s maximum', () => {
  assert.equal(R.windowNote({ kind: 'setting', value: 272000, asked: 1000000 }, 'gpt-5.5'), "95% of 272.0k, Codex's maximum · agentTower.chat.codex.contextWindow for gpt-5.5, 1.0M");
  assert.equal(R.windowNote({ kind: 'config', value: 272000, most: true }, ''), "95% of 272.0k, Codex's maximum · model_context_window in config.toml");
  assert.equal(R.windowNote({ kind: 'setting', value: 400000, asked: 400000 }, ''), '95% of 400.0k · agentTower.chat.codex.contextWindow, 400.0k');
});

test('a Codex conversation\'s meter box opens after the pointer rests 300 ms, ends at the meter\'s right 6px above it, and asks for the work plan every 15 s', () => {
  assert.match(PAGE, /const CTX_OPEN_MS = 300;/);
  assert.match(PAGE, /if \(LOOK === 'panel'\) \{ openCtxBox\(false\); return; \}[\s\S]{0,200}ctxOpenTimer = setTimeout\(\(\) => \{ ctxOpenTimer = 0; if \(ring\.matches\(':hover'\)\) openCtxBox\(false\); \}, CTX_OPEN_MS\);/);
  assert.match(PAGE, /ring\.addEventListener\('mouseleave', \(\) => \{ clearTimeout\(ctxOpenTimer\); ctxOpenTimer = 0; leaveCtxBox\(\); \}\);/);
  assert.match(PAGE, /const over = codex \? r\.top - 6 : Math\.min\(r\.top - 4, c\.top - \(window\.innerWidth < 340 \? 6 : 8\)\);\n\s*ctxBox\.style\.bottom = `\$\{Math\.round\(d\.bottom - over\)\}px`;\n\s*if \(codex\) \{\n\s*ctxBox\.style\.left = `\$\{Math\.round\(Math\.max\(0, Math\.min\(r\.right - d\.left - ctxBox\.offsetWidth, d\.width - ctxBox\.offsetWidth\)\)\)\}px`;/);
  assert.match(PAGE, /const METER_INFO_MS = LOOK === 'codex' \? 15000 : 30000;/);
});

test('a Codex conversation\'s / list has of the page\'s buttons only Plan mode and IDE context, with no group headings, and the / button as on the other pages', () => {
  assert.match(PAGE, /const button = \(name, description, iconName, btn, over\) => \{\n\s*if \(LOOK === 'codex' && name !== 'plan' && name !== 'ide'\) return;/);
  assert.match(PAGE, /const grouped = menu\.kind === 'slash' && LOOK === 'panel' && menu\.items\.some/);
  assert.match(PAGE, /slashBtn\.hidden = !anyCommand;/);
});

test('a failed file search reaches the @ list as its error, and a Codex $ list with no match stays open and says so', () => {
  assert.match(PAGE, /\.\.\.\(typeof m\.error === 'string' && m\.error \? \{ error: m\.error \} : \{\}\) \};/);
  assert.match(PAGE, /menu\.loading \? 'Looking for files…' : menu\.error \? 'Unable to search files' : \(LOOK === 'codex' \? 'No file matches' : 'No files found'\)/);
  assert.match(PAGE, /if \(!got\.items\.length && !got\.loading && !got\.error && LOOK === 'panel'\) \{ closeMenu\(\); return; \}/);
  assert.match(PAGE, /if \(!rows\.length && menu\.kind === 'skill'\) rows\.push\(el\('div', 'menu-empty', 'No skills or apps found'\)\);/);
  assert.match(PAGE, /if \(!rows\.length && menu\.kind === 'slash' && CH\) rows\.push\(el\('div', 'menu-empty', 'No commands'\)\);/,
    'a Codex page\'s / menu with nothing matching says No commands, as Codex\'s composer says (composer.slashCommands.noResults), and does not close');
  const slashUpdate = /const slash = C\.slashToken\(text, caret(?:, \{[^}]*\})?\);\n    if \(slash\) \{([\s\S]*?)renderMenu\(\);/.exec(PAGE);
  assert.ok(slashUpdate && !/closeMenu\(\)/.test(slashUpdate[1]), 'and the / menu is not closed for having nothing that matches, on any page, so that the line is drawn');
  assert.match(PANEL, /this\.post\(\{ type: 'files', seq, query, items: \[\], error: \(err && err\.message\) \|\| String\(err\) \}\)/, 'the panel sends the error');
});

test('with Codex\'s IDE context switch off nothing of the editor goes with a message and no pill shows', () => {
  assert.match(PAGE, /function ctxNow\(\) \{\n\s*if \(!caps\.selection && !caps\.files\) return null;\n(\s*\/\*[\s\S]*?\*\/\n)?\s*if \(ideState\.shown\) return null;/);
});

test('a Codex page\'s + says Add files and more with its key, and an image chip\'s × reads as on the other pages', () => {
  assert.match(PAGE, /if \(CX\) \{ attachBtn\.title = 'Add files and more \(@\)'; attachBtn\.setAttribute\('aria-label', 'Add files and more'\); \}/);
  assert.match(PAGE, /x\.title = 'Remove attachment';\n\s*x\.setAttribute\('aria-label', `Remove attachment \$\{imageLabel\(img\)\}`\);\n\s*x\.dataset\.remove = `img:\$\{img\.id\}`;/);
});

test('every page has ℹ and ♪ after the spacer, at the right, as the Claude Code panel has them', () => {
  const { ChatPanel } = require('../../src/ui/chat-panel');
  const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const html = (engine) => {
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
    try { return panel.webview.html; } finally { chat.dispose(); }
  };
  const order = (h) => ['id="attach"', 'id="infoBtn"', 'id="sound"', 'id="slashBtn"', 'class="spacer"'].map((k) => h.indexOf(k));
  for (const engine of ['codex', 'opencode']) {
    const o = order(html(engine));
    assert.ok(o.every((x) => x > 0) && o[1] > o[4] && o[2] > o[4] && o[3] < o[4], `${engine}: ${o}`);
  }
});

test('a Codex conversation\'s plan switch is read out as Plan and, while on, is plain grey words', () => {
  assert.match(PAGE, /planBtn\.title = p\.title;\n\s*\/\*[^*]*\*\/\n\s*if \(LOOK === 'codex'\) planBtn\.setAttribute\('aria-label', 'Plan'\);/);
  assert.match(CSS, /body\[data-look="codex"\] #tools #planToggle\.turn-toggle\.on \{\n\s*background: transparent;\n\s*color: var\(--vscode-descriptionForeground\);\n\s*box-shadow: none;\n\}/);
});

test('the handbook says which features work only on Linux, and that a Codex conversation is not told when a detached command ends elsewhere', () => {
  const doc = (f) => fs.readFileSync(path.join(ROOT, '..', 'docs', f), 'utf8');
  assert.match(doc('getting-started.md'), /A few features work only on Linux, such as finding the commands a conversation left running detached: see \[Known limits\]\(known-limits\.md#only-on-linux\)\./);
  assert.match(doc('known-limits.md'), /## Only on Linux\n\n[^\n]*`\/proc`[^\n]*\n\n- The Agent map does not list[^\n]*\n- A Codex conversation is not told when one of its detached commands ends\./);
  assert.match(doc('chat.md'), /and a Codex conversation is not told when one of them ends\./);
});
