// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's own /effort, /bookmarks, /mention and /help (media/chat.js pageCommands), as a Claude Code page
 * has them: none stands in for a command of OpenCode's own, so a command OpenCode lists by one of these names keeps its
 * place in the menu and still runs when typed in full; /effort opens the model menu at its effort levels, which set the
 * conversation's effort option, and /help the Slash commands dialog with the page's commands and OpenCode's, without
 * skills (opencode-help-dialog.test.js), or the / button's menu where the page has no such dialog.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
/* The block of the page's commands of an ACP program's page, an OpenCode one's among them. */
const BLOCK = (() => {
  const i = PAGE.indexOf("    if (CAPS.has('acpCommands')) {\n      if (!modelSel.hidden && !modelSel.disabled && effortNow()) {");
  return i < 0 ? '' : PAGE.slice(i, PAGE.indexOf('\n    }\n', i));
})();
/* The page's four commands as it defines them, and a list of OpenCode's own commands. */
const OWN = Object.freeze([
  { name: 'effort', description: 'Set how hard the model tries', icon: 'dashboard' },
  { name: 'bookmarks', description: 'Show your bookmarked responses beside the session', icon: 'bookmark' },
  { name: 'mention', description: 'Add a file from this project to your message', icon: 'mention' },
  { name: 'help', description: 'Browse slash commands', icon: 'question', filterOnly: true },
]);
const OPENCODE = Object.freeze([{ name: 'compact', description: 'Compact the session' }, { name: 'init', description: 'Write AGENTS.md' }, { name: 'review', description: 'Review changes' }]);
const how = { agentName: 'OpenCode' };

test("an OpenCode page lists the four, none of them replacing one of OpenCode's own commands", () => {
  assert.ok(BLOCK, 'the block of the OpenCode page commands');
  for (const name of ['effort', 'bookmarks', 'mention', 'help']) assert.match(BLOCK, new RegExp(`own\\(\\{ name: '${name}'`), name);
  assert.doesNotMatch(BLOCK, /over: true/, 'none replaces an OpenCode command of the same name');
  assert.match(BLOCK, /if \(caps\.files\) \{/, '/mention while files can be mentioned');
  assert.match(BLOCK, /if \(modelMenu\.hidden\) openModels\(\);\n\s*const step = effortBox\.hidden \? null : effortBox\.querySelector\('\[role="slider"\]'\) \|\| effortBox\.querySelector\('\.effort-step\.current'\)/, '/effort opens the model menu at its effort levels');
  assert.match(BLOCK, /own\(\{ name: 'help', description: 'Browse slash commands', icon: 'question', filterOnly: true,\n\s*run: \(\) => \{ if \(SD\) \{ SD\.open\(\); return; \} input\.value = '\/'; input\.setSelectionRange\(1, 1\); input\.focus\(\); updateMenu\(\); \} \}\);/,
    '/help opens the Slash commands dialog, else the same menu as typing / in the box');
  assert.ok(C.slashItems(OPENCODE, OWN, '', how).some((c) => c.name === 'compact' && c.section === 'Slash Commands'), "which lists OpenCode's own commands");
  assert.match(BLOCK, /run: \(\) => openAfterPick\(\(\) => \{ if \(!outlineOpen\) toggleOutline\(\); \}\)/, '/bookmarks opens the list of your messages and bookmarks');
  assert.match(PAGE, /const pickEffort = \(value\) => \(CH \? CH\.pickEffort\(value\) : api\.postMessage\(\{ type: 'setOption', id: 'effort', value \}\)\);/,
    "an effort picked there sets the conversation's effort option");
});

test("in the menu they take their places as on a Claude Code page, and an OpenCode command with the same name hides the page's", () => {
  const all = C.slashItems(OPENCODE, OWN, '', how);
  const by = (label) => all.find((c) => c.label === label);
  assert.equal(by('Bookmarks').section, 'Session');
  assert.equal(by('Mention file from this project').section, 'Context');
  assert.ok(all.some((c) => c.name === 'effort' && c.page && c.section === 'Slash Commands'), "/effort among the slash commands: the Effort row with its levels belongs to Claude Code pages");
  assert.ok(!all.some((c) => c.name === 'help'), '/help shows once words are typed');
  assert.ok(C.slashItems(OPENCODE, OWN, 'help', how).some((c) => c.name === 'help' && c.page), 'and then it does');
  assert.ok(['compact', 'init', 'review'].every((n) => all.some((c) => c.name === n && !c.page)), "OpenCode's own are listed beside them");
  for (const name of ['help', 'bookmarks', 'mention', 'effort']) {
    const theirs = [...OPENCODE, { name, description: "OpenCode's own" }];
    const rows = C.slashItems(theirs, OWN, name, how).filter((c) => c.name === name);
    assert.deepEqual(rows.map((c) => [c.page === true, c.description]), [[false, "OpenCode's own"]], `OpenCode's own /${name} keeps its place`);
    assert.equal(P.bareOver(`/${name}`, OWN), null, `the page leaves /${name} typed in full to OpenCode`);
  }
});
