// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Enter with the slash menu open, one rule on every page as in Claude Code's panel: Enter takes the row lit,
 * the one the user moved the highlight to or else the first row when the menu lights it (composer.js slashLit: on a
 * Claude Code or OpenCode page only for a good match of the words typed); with no row lit the text goes as typed. On a
 * page where taking an agent's command only puts it in the box, the agent's command lit and typed in full goes as
 * typed, so that the agent runs it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const COMPOSER = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'composer.js'), 'utf8');

const AGENT_COMMANDS = [{ name: 'compact', description: 'Clear conversation history but keep a summary in context', aliases: ['squash'] },
  { name: 'config', description: 'Set a setting by key' }, { name: 'update-config', description: 'Change settings: hooks, permissions' },
  { name: 'hooks', description: 'Manage hook configurations' }, { name: 'status', description: 'Show Claude Code status' }];
const PAGE_COMMANDS = [{ name: 'new', description: 'Start a new conversation' },
  { name: 'history', description: 'Open another conversation of this folder', aliases: ['resume', 'continue'] },
  { name: 'hooks', description: 'View and edit hooks', over: true }, { name: 'status', description: 'Show version, account, model', over: true },
  { name: 'model', description: 'Choose the model', section: 'Model', trail: 'Opus 5.5' }];

/* What the page does on Enter after the words `query`: the menu's rows, the row it lights (chat.js updateMenu) unless
   the highlight was moved to `moved`, and what slashEnter makes of them, with `fills` as chat.js gives it. */
function enter(agentName, query, moved) {
  const items = C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, query, { agentName });
  const index = moved !== undefined ? moved : C.slashLit(items, query, { agentName }) ? 0 : -1;
  const how = C.slashEnter({ items, index, query, fills: agentName === 'OpenCode' });
  return { how, row: how.pick !== undefined ? `${items[how.pick].page ? 'page' : 'agent'}:${items[how.pick].name}` : null };
}

for (const agentName of ['Claude Code', 'OpenCode']) {
  test(`on ${agentName === 'OpenCode' ? 'an OpenCode' : 'a Claude Code'} page Enter takes the row lit for a command typed in part, as Claude Code's panel does`, () => {
    assert.deepEqual(enter(agentName, 'stat'), { how: { pick: 0 }, row: 'page:status' }, '/stat and Enter open Status');
    assert.deepEqual(enter(agentName, 'hook'), { how: { pick: 0 }, row: 'page:hooks' }, '/hook and Enter open Hooks');
    assert.deepEqual(enter(agentName, 'mode'), { how: { pick: 0 }, row: 'page:model' }, '/mode and Enter open the model picker');
    assert.deepEqual(enter(agentName, 'contin'), { how: { pick: 0 }, row: 'page:history' }, 'by part of another name, Resume session');
    assert.deepEqual(enter(agentName, 'comp'), { how: { pick: 0 }, row: 'agent:compact' }, "an agent's command typed in part is taken");
  });

  test(`on ${agentName === 'OpenCode' ? 'an OpenCode' : 'a Claude Code'} page the text goes as typed with no row lit, and an agent's command typed in full goes to the agent`, () => {
    assert.deepEqual(enter(agentName, 'permissions'), { how: { send: true }, row: null }, 'a match by its description is not lit and not run');
    assert.deepEqual(enter(agentName, 'zzz'), { how: { send: true }, row: null }, 'nor is anything when nothing matches');
    /* An OpenCode page sends the words as typed; a Claude Code page takes the row, and taking it sends the command. */
    const full = agentName === 'OpenCode' ? { how: { send: true }, row: null } : { how: { pick: 0 }, row: 'agent:compact' };
    assert.deepEqual(enter(agentName, 'compact'), full, '/compact and Enter run the agent\'s /compact');
    assert.deepEqual(enter(agentName, 'SQUASH'), full, 'by another of its names, in any case');
    assert.deepEqual(enter(agentName, 'stat', C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, 'stat', { agentName }).length).how, { send: true }, 'a highlight past the list runs nothing');
  });
}

test('on a Codex page Enter takes the row lit, its own commands typed in full included, as Codex\'s composer takes them', () => {
  assert.deepEqual(enter('Codex', 'stat'), { how: { pick: 0 }, row: 'page:status' });
  assert.deepEqual(enter('Codex', 'comp'), { how: { pick: 0 }, row: 'agent:compact' });
  assert.deepEqual(enter('Codex', 'compact'), { how: { pick: 0 }, row: 'agent:compact' }, 'the page sends the command picked');
  assert.deepEqual(enter('Codex', 'permissions').how, { send: true }, 'with no row the words go as typed');
});

test('a highlight moved to a row is the row Enter takes; with none lit, a page command named in full still runs here', () => {
  const items = C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, 'hook', { agentName: 'Claude Code' });
  assert.deepEqual(items.slice(0, 3).map((c) => [c.name, c.page]), [['hooks', true], ['hooks', false], ['update-config', false]], "Hooks, then the program's /hooks beside it");
  assert.deepEqual(C.slashEnter({ items, index: 2, query: 'hook', fills: true }), { pick: 2 }, 'the row the arrow keys lit');
  const page = C.slashItems([], [{ name: 'Fork', description: 'Fork it' }], 'fork', { agentName: 'Claude Code' });
  assert.deepEqual(C.slashEnter({ items: page, index: -1, query: 'FORK', fills: true }), { pick: 0 }, 'a page command typed in full');
  assert.deepEqual(C.slashEnter({ items: [], index: 0, query: 'x', fills: true }), { send: true });
});

test('with no row lit and no words after the slash, Enter does nothing and the menu stays, as on Claude Code\'s panel', () => {
  for (const agentName of ['Claude Code', 'OpenCode']) {
    const items = C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, '', { agentName });
    assert.equal(C.slashLit(items, '', { agentName }), false, `${agentName}: no row lit for "/" alone`);
    assert.deepEqual(C.slashEnter({ items, index: -1, query: '', fills: true }), { stay: true }, `${agentName}: "/" and Enter send nothing`);
  }
  assert.deepEqual(enter('Codex', ''), { how: { pick: 0 }, row: `${C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, '', { agentName: 'Codex' })[0].page ? 'page' : 'agent'}:${C.slashItems(AGENT_COMMANDS, PAGE_COMMANDS, '', { agentName: 'Codex' })[0].name}` },
    "a Codex page's menu lights its first row and Enter takes it, as Codex's composer does");
  assert.match(PAGE, /if \(how\.stay\) return;\n\s*if \(how\.send\) \{ closeMenu\(\); submit\(\); return; \}/);
});

test('the / button opens the menu over words in the box with no row lit outside a Codex page, as Claude Code\'s panel opens it', () => {
  assert.match(PAGE, /if \(NEW_LOOK && !input\.value\.startsWith\('\/'\)\) \{\n\s*const items = slashCommands\(''\);[\s\S]*?menu = \{ kind: 'slash', items, index: LOOK === 'codex' \? 0 : -1, token: \{ start: 0, end: 0, query: '' \} \};/);
});

test('the page gives slashEnter the row lit and whether taking an agent\'s command fills the box, and keeps no mark of a moved highlight', () => {
  assert.match(PAGE, /if \(menu\.kind === 'slash' && e\.key === 'Enter'\) \{\n\s*\/\* Taking an agent's command only puts it in the box where its commands are ACP's, which take what is typed\n\s*after them \(CAPS acpCommands: an OpenCode or Antigravity conversation; accept\)\. \*\/\n\s*const how = C\.slashEnter\(\{ items: menu\.items, index: menu\.index, query: menu\.token\.query, fills: CAPS\.has\('acpCommands'\), around: !!menu\.around \}\);\n\s*if \(how\.stay\) return;\n\s*if \(how\.send\) \{ closeMenu\(\); submit\(\); return; \}\n\s*accept\(how\.pick\);/);
  assert.match(PAGE, /const index = kept >= 0 \? kept : C\.slashLit\(items, slash\.query, \{ agentName: AGENT, around \}\) \? 0 : -1;\n\s*menu = \{ kind: 'slash', items, index, token: slash, around \};/,
    'typing more lets the highlight go, and lights the first row for a good match');
  assert.match(PAGE, /menu\.index = menu\.index < 0 \? \(e\.key === 'ArrowDown' \? 0 : n - 1\) : \(menu\.index \+ \(e\.key === 'ArrowDown' \? 1 : n - 1\)\) % n;\n\s*renderMenu\(\);/,
    'with no row lit, Down lights the first and Up the last');
  assert.doesNotMatch(PAGE, /menu\.moved|moved: (?:false|menu)/);
  assert.doesNotMatch(COMPOSER, /litEnter/, 'no mark on the rows of one agent\'s menu');
  assert.equal(C.enterAction({ key: 'Tab', menu: true }), 'accept');
  assert.match(PAGE, /accept\(menu\.index >= 0 \? menu\.index : menu\.kind === 'slash' && first && typeof first\.toggle !== 'boolean' && !first\.action \? 0 : -1\);\n\s*return;\n\s*\}/,
    'Tab, and Enter in the other menus, take the highlighted item, Tab the first slash command with none lit');
});
