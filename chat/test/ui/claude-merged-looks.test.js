// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of a Claude Code page that more than one sheet or script draws, and what the window steps that measure them
 * read there:
 *   - a waiting request card's shadow is the card's own, then the page's ground grown by the gap and moved down by it
 *     (media/claude-card-gap.css), which the request cards' look step expects (test/vscode/chat/lib/claude-styleset.js);
 *   - a slash command you sent has its name drawn once, by userWords (media/chat.js), its name without the slash in
 *     data-command-name, and nothing draws the message's words over it again (lib/claude-sent-fork.js);
 *   - on a Claude Code page the dot of a call whose background command failed is in the panel's error mark, a colour
 *     worked out in oklch rather than rgb, which the background row step resolves before it compares
 *     (lib/t7-bg-ring.js);
 *   - the plan link's tip is a box on the page's body, made as the page starts, and the menu of places' tip a box in the
 *     menu's cover, both in the page's tip look (.cc-place-tip); the place tip step reads the one in the cover
 *     (lib/claude-place-tip.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const PL = require('../../media/claude-plan-link.js');
const { el, findAll, fakeDocument } = require('./codex-fake-page');

const CHAT = path.join(__dirname, '..', '..');
const STEPS = path.join(CHAT, '..', 'test', 'vscode', 'chat', 'lib');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

test('a waiting request card\'s shadow is its own and then the page\'s ground in the gap, as the look step expects', () => {
  const sheet = read(CHAT, 'media', 'claude-card-gap.css');
  assert.match(sheet, /--cc-card-gap: 6px;/);
  assert.match(sheet, /#log > \.permission:not\(\.settled\) \{[^}]*box-shadow: var\(--cc-card-shadow\), 0 var\(--cc-card-gap\) 0 var\(--cc-card-gap\) var\(--page-bg\);/);
  const step = read(STEPS, 'claude-styleset.js');
  assert.match(step, /const CARD_GAP = 6;/, 'the step\'s gap is the sheet\'s');
  assert.match(step, /probe\.style\.color = 'var\(--page-bg\)';\n {2}out\.ground = getComputedStyle\(probe\)\.color;/, 'the ground is the page\'s, read in the page');
  assert.match(step, /const shadow = `\$\{want\.shadow\}, \$\{want\.ground\} 0px \$\{CARD_GAP\}px 0px \$\{CARD_GAP\}px`;/, 'the card\'s own shadow first, the ground last');
});

test('a slash command you sent has its name drawn once, by userWords', () => {
  const page = read(CHAT, 'media', 'chat.js');
  const from = page.indexOf("      case 'user':");
  const to = page.indexOf('if (item.sender) paintSender(entry);', from);
  assert.ok(from > 0 && to > from, 'the drawing of your message');
  const user = page.slice(from, to);
  assert.equal((user.match(/entry\.body\.replaceChildren\(/g) || []).length, 2, 'the body is filled once for a relayed message and once for yours');
  assert.match(user, /entry\.body\.replaceChildren\(\.\.\.userWords\(item\.text, true, item\.command === true\)\);/);
  assert.doesNotMatch(user, /commandName/, 'nothing marks a name of its own after userWords');
  assert.match(page, /const name = el\('span', 'sent-cmd', cmd\);\n {6}name\.dataset\.commandName = cmd\.slice\(1\);/);
  assert.match(read(STEPS, 'claude-sent-fork.js'), /names: user\.querySelectorAll\('\[data-command-name\]'\)\.length/, 'the step counts the names in the message');
});

test('a Claude Code row whose background command failed has its dot in the panel\'s error mark, which the step resolves', () => {
  const css = read(CHAT, 'media', 'chat.css');
  assert.match(css, /body #log \.tool\.tl\.state-done\.bg-failed:not\(\.bg-runs\)::before \{\n {2}background: var\(--fail-dot, var\(--fail\)\);/);
  assert.match(css, /body\[data-agent="Claude Code"\] \.tl::before \{[^}]*--fail-dot: var\(--cc-error-mark\);/);
  assert.match(read(CHAT, 'media', 'claude-look.css'), /--cc-error-mark: oklch\(from var\(--cc-error\)/, 'the mark is worked out in oklch');
  const step = read(STEPS, 't7-bg-ring.js');
  assert.match(step, /probe\.style\.color = 'var\(--cc-error-mark\)';/);
  assert.match(step, /same\(row\.dot\.fill, after\.errorMark\)/, 'the dot\'s fill compared with the mark, both as canvas colours');
});

test('the plan link\'s tip is on the page\'s body before the menu of places\' tip, which is in the menu\'s cover', () => {
  const doc = fakeDocument();
  doc.defaultView = { innerWidth: 1184, innerHeight: 798, setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
  const log = el('div', 'log');
  doc.body.append(log);
  const plan = PL.keyTips({ doc, el, root: log });
  const anchor = el('span');
  const card = el('div');
  const tips = { session: 'Only for this session (not saved)', localSettings: 'Saves to .claude/settings.local.json (gitignored)' };
  RC.openPlaceMenu({ doc, el, anchor, card, places: ['localSettings', 'session'], place: 'localSettings', tips, onPick() {}, onClose() {} });
  try {
    const all = findAll(doc.body, /(^|\s)cc-place-tip(\s|$)/);
    assert.equal(all.length, 2, 'two boxes in the tip look');
    assert.equal(all[0], plan.box, 'the plan link\'s comes first in the page');
    assert.equal(doc.body.querySelector('.cc-place-tip'), plan.box, 'and is what the first box of that class names');
    const cover = doc.body.querySelector('.cc-place-cover');
    assert.ok(!!cover && all[1].parent === cover, 'the menu\'s own is in its cover');
    assert.equal(cover.children.filter((c) => c.className === 'cc-place-tip').length, 1);
    assert.match(read(STEPS, 'claude-place-tip.js'), /document\.querySelector\('\.cc-place-cover > \.cc-place-tip'\)/, 'the step reads the menu\'s own');
  } finally {
    RC.closePlaceMenu();
  }
});
