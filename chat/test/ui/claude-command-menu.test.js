// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's slash menu laid out as the command menu of Claude Code's panel in its new look: the
 * page's commands that are actions of that panel by their names without a slash, under its sections (Context, Session,
 * Model, Customize, Settings, Support), searched with the slash commands, and a line that says when nothing matches.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const PAGE_JS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const how = { agentName: 'Claude Code' };
const AGENT = [{ name: 'compact', description: 'Clear conversation history but keep a summary in context' },
  { name: 'config', description: 'Set a setting by key' }, { name: 'update-config', description: 'Change settings: hooks, permissions' },
  { name: 'hooks', description: 'Manage hook configurations' }, { name: 'status', description: 'Show Claude Code status' }];
const PAGE = [{ name: 'new', description: 'Start a new Claude Code conversation' }, { name: 'history', description: 'Open another conversation of this folder' },
  { name: 'fork', description: 'Continue this session in a copy of it' }, { name: 'archive', description: 'Archive this conversation' },
  { name: 'hooks', description: 'View and edit hooks', over: true }, { name: 'status', description: 'Show version, account, model', over: true },
  { name: 'extension-settings', description: "Open Agent Tower's settings" }, { name: 'docs', description: "Open Agent Tower's help" },
  { name: 'export', description: 'Save this conversation as Markdown', over: true }, { name: 'model', description: 'Choose the model', section: 'Model', trail: 'Opus 5.5' },
  { name: 'thinking', label: 'Thinking', toggle: true, section: 'Model', description: 'Think before replying' },
  { name: 'attach', description: 'Attach files or images' }, { name: 'focus', label: 'Focus view', toggle: false, description: 'Show only your messages' }];
const shown = (q) => C.slashItems(AGENT, PAGE, q, how).map((c) => `${c.section}:${c.action ? c.label : `/${c.name}`}`);

test("with no words the panel's actions come under its sections, then the slash commands by name; New and Resume session wait for words", () => {
  assert.deepEqual(shown(''), ['Context:Attach file', 'Session:Export session', 'Model:Switch model', 'Model:Thinking', 'Customize:Hooks',
    'Settings:Extension settings', 'Settings:Focus view', 'Slash Commands:/archive', 'Slash Commands:/compact', 'Slash Commands:/config',
    'Slash Commands:/fork', 'Slash Commands:/update-config', 'Support:Status', 'Support:View help docs']);
  assert.deepEqual(shown('new'), ['Session:New session']);
  assert.deepEqual(shown('resume'), ['Session:Resume session']);
});

test('the words find the actions by their names and descriptions with the slash commands, each section where its best match is', () => {
  assert.deepEqual(shown('conf'), ['Slash Commands:/config', 'Slash Commands:/update-config', 'Settings:Extension settings', 'Customize:Hooks'],
    'as Claude Code\'s panel lists /conf');
  assert.deepEqual(shown('cmpct'), [], 'nothing near enough: the menu says so');
  const items = C.slashItems(AGENT, PAGE, 'general', how);
  assert.deepEqual(items.map((c) => [c.label, c.action, c.page]), [['Extension settings', 'general-config', true]], 'by its other name, General config');
  const exp = C.slashItems(AGENT, PAGE, 'export', how)[0];
  assert.deepEqual([exp.label, exp.note, exp.panel, exp.name], ['Export session', 'Copy or save as text', true, 'export'], 'the words beside it, and the page command it runs');
});

test("the page draws the panel's rows: section names with a line between, no icons, the model at the right, and No matching commands", () => {
  assert.match(PAGE_JS, /if \(it\.panel\) \{ rows\.push\(\.\.\.panelRow\(it, i\)\); return; \}/);
  assert.match(PAGE_JS, /if \(!prev \|\| prev\.section !== it\.section\) out\.push\(el\('div', `model-group-label panel-section\$\{prev \? ' after' : ''\}`, it\.section\)\);/);
  assert.match(PAGE_JS, /row\.append\(matchName\('', it\.label, q\), it\.trail \? el\('span', 'menu-trail', it\.trail\) : matchDesc\(it\.label, it\.note \|\| '', q\)\);/);
  assert.match(PAGE_JS, /if \(!items\.length && !NEW_LOOK\) \{ closeMenu\(\); return; \}/);
  assert.match(PAGE_JS, /if \(!rows\.length && menu\.kind === 'slash' && NEW_LOOK\) rows\.push\(el\('div', 'menu-empty', menu\.token\.query \? 'No matching commands' : 'No slash commands available'\)\);/);
  assert.match(PAGE_JS, /if \(model\) model\.trail = \(modelSel\.textContent \|\| ''\)\.trim\(\);/);
  assert.match(PAGE_JS, /if \(focus\) Object\.assign\(focus, \{ toggle: !!view\.focus, label: 'Focus view' \}\);/);
});

test("an OpenCode conversation's menu is laid out as a Claude Code one's, in its own words for its AGENTS.md; a Codex one has Codex's own under Codex", () => {
  const oc = C.slashItems(AGENT, PAGE, '', { agentName: 'OpenCode' });
  assert.ok(oc.length && oc.every((c) => c.panel), 'the panel layout');
  assert.deepEqual(oc.map((c) => c.section), C.slashItems(AGENT, PAGE, '', how).map((c) => c.section), 'the same sections in the same order');
  const page = PAGE.concat([{ name: 'instructions', description: "Open this folder's AGENTS.md, made empty if there is none" }]);
  const note = (agentName) => C.slashItems(AGENT, page, 'instructions', { agentName }).map((c) => [c.section, c.label, c.note]);
  assert.deepEqual(note('OpenCode'), [['Customize', 'Instructions', 'AGENTS.md files']]);
  assert.deepEqual(note('Claude Code'), [['Customize', 'Instructions', 'CLAUDE.md files']]);
  assert.deepEqual(C.slashItems(AGENT, page, 'agents.md', { agentName: 'OpenCode' }).map((c) => c.label), ['Instructions'], 'found by the words of its own');
  const oc1 = (q) => C.slashItems(AGENT, PAGE, q, { agentName: 'OpenCode' });
  assert.equal(oc1('history')[0].label, 'Resume session', "an OpenCode page's action is found by its command's name too, as its own menu found it");
  assert.deepEqual(C.slashEnter({ items: oc1('history'), index: -1, query: 'history', moved: false }), { pick: 0 }, 'so /history and Enter opens the list');
  const cx = C.slashItems(AGENT, PAGE, '', { agentName: 'Codex' });
  assert.ok(cx.filter((c) => c.section === 'Codex').length && cx.filter((c) => c.section === 'Codex').every((c) => !c.panel), "a Codex page's own commands under Codex, as Codex draws them");
  assert.ok(cx.filter((c) => c.section !== 'Codex').every((c) => c.panel), "the panel's actions it shares as the panel's rows (codex-shared-menus.test.js)");
  assert.match(PAGE_JS, /\/\* As Claude Code's panel lists them, on an OpenCode page too: [^*]*\*\/\n\s*if \(AGENT !== 'Codex'\) \{\n\s*const model = list\.find/,
    'Switch model with the model at its right and Focus view as a switch on an OpenCode page too');
});

test("Mention file from this project comes under Context after Attach file, as on Claude Code's panel, and puts an @ at the start of the box", () => {
  const page = PAGE.concat([{ name: 'mention', description: 'Add a file from this project to your message' }]);
  const listed = C.slashItems(AGENT, page, '', how).filter((c) => c.section === 'Context').map((c) => [c.label, c.action]);
  assert.deepEqual(listed, [['Attach file', 'attach-file'], ['Mention file from this project', 'mention-file']]);
  assert.deepEqual(C.slashItems(AGENT, page, 'mention', how).map((c) => c.label), ['Mention file from this project'], 'found by its name');
  assert.match(PAGE_JS, /if \(AGENT === 'Claude Code' && caps\.files\) \{\n\s*list\.push\(\{ name: 'mention', description: 'Add a file from this project to your message', icon: 'mention',\n\s*run: \(\) => \{ input\.value = `@\$\{input\.value\}`; input\.setSelectionRange\(1, 1\); input\.focus\(\); updateMenu\(\); \} \}\);/);
});
