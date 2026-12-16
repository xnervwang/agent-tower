// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's command menu on a Claude Code page: Ultracode in its Model section before Thinking, a switch that
 * leaves the menu open when flipped, and /help and /workflows, which show once words are typed after the slash.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('Ultracode is a switch of the Model section, before Thinking', () => {
  assert.match(PAGE, /const SLASH_SWITCHES = Object\.freeze\(\{ ultracode: \{ name: 'ultracode', icon: 'rocket' \}, thinking: \{ name: 'thinking', icon: 'lightbulb' \},/);
  assert.match(PAGE, /const SWITCH_IDS = Object\.freeze\(\['ultracode', 'thinking', 'switchModelsOnFlag'\]\);/, 'in that order');
});

test('a switch flipped in the menu leaves it open, and the menu shows its new state', () => {
  assert.match(PAGE, /if \(menu\.kind === 'slash' && it\.page && typeof it\.toggle === 'boolean'\) \{\n\s*it\.run\(\);\n\s*keepSlashOpen = true;\n\s*return;\n\s*\}/);
  assert.match(PAGE, /if \(keepSlashOpen && menu && menu\.kind === 'slash'\) updateMenu\(\);/);
});

test('/help and /workflows show once words are typed; /help opens the Slash commands dialog', () => {
  const page = [{ name: 'help', description: 'Browse slash commands', filterOnly: true, over: true, run() {} }, { name: 'workflows', description: 'View running workflows', filterOnly: true, over: true, run() {} },
    { name: 'copy', description: 'Copy', run() {} }];
  const names = (q, agent = []) => C.slashItems(agent, page, q, { agentName: 'Claude Code' }).map((c) => `${c.page ? '' : '>'}${c.name}`);
  assert.deepEqual(names(''), ['copy'], 'not in the list with nothing typed');
  assert.ok(names('he').includes('help'));
  assert.ok(names('work').includes('workflows'));
  assert.deepEqual(names('help', [{ name: 'help', description: 'the program\'s' }]).filter((n) => /help/.test(n)), ['help'], "the page's /help stands in for the program's");
  assert.deepEqual(names('workflows', [{ name: 'workflows', description: 'the program\'s' }]).filter((n) => /workflows/.test(n)), ['workflows'], "the page's /workflows stands in for the program's, as on Claude Code's panel");
  assert.match(PAGE, /run: \(\) => \{ if \(SD\) \{ SD\.open\(\); return; \} input\.value = '\/'; input\.setSelectionRange\(1, 1\); input\.focus\(\); updateMenu\(\); \} \}\);/);
  assert.match(PAGE, /run: \(\) => openAfterPick\(\(\) => \{ if \(bgEl\.hidden\) showNote\(NO_TASKS\); else bgEl\.open = true; \}\) \}\);/);
});
