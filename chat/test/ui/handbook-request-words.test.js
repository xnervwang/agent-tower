// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the handbook names what a request card and the rows it leaves show in the words the pages use: the
 * second answer of a Claude Code card, its No and its box, a card with no second answer, a command changed on its card
 * and the line its row shows then, the rule removed with /permissions, a Web search row whose box shows the search's
 * text (docs/claude.md); a command declined on a Codex card and an MCP tool's answered approval (docs/codex.md). Only
 * the words on screen and the facts are checked, not how the handbook words them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DOCS = path.join(ROOT, '..', 'docs');
const M = require(path.join(ROOT, '..', 'src', 'engines', 'claude', 'mapper.js'));
const P = require(path.join(ROOT, 'media', 'chat.js'));
const CE = require(path.join(ROOT, 'media', 'claude-command-edit.js'));
const CT = require(path.join(ROOT, 'media', 'codex-timeline.js'));
/* The page scripts as the page loads them, which hold what chat.js held (page-text.js). */
const PAGE = require('./page-text').script();
const WEB = fs.readFileSync(path.join(ROOT, 'media', 'claude-web-search.js'), 'utf8');

/* The text of section `title` (a heading of any level) of `doc`, up to the next heading of its level or above. */
function section(doc, title) {
  const lines = doc.split('\n');
  const at = lines.findIndex((l) => /^#+ /.test(l) && l.replace(/^#+ /, '') === title);
  if (at < 0) return '';
  const level = lines[at].match(/^#+/)[0].length;
  const end = lines.findIndex((l, i) => i > at && /^#+ /.test(l) && l.match(/^#+/)[0].length <= level);
  return lines.slice(at, end < 0 ? lines.length : end).join('\n');
}
const claude = fs.readFileSync(path.join(DOCS, 'claude.md'), 'utf8');
const codex = fs.readFileSync(path.join(DOCS, 'codex.md'), 'utf8');

test('Permission requests quotes the second answer, No and the box as a Claude Code card shows them', () => {
  const s = section(claude, 'Permission requests');
  const req = M.permissionOf({ tool_name: 'Bash', input: { command: 'npm test' }, tool_use_id: 'toolu_fake_0101',
    permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }], behavior: 'allow', destination: 'localSettings' }] });
  const shown = P.allowLabel(req, 'Claude Code', '').parts.map((q) => q.t).join('');
  assert.ok(s.includes(`\`${shown}\``), `the second answer as the card reads it: ${shown}`);
  assert.match(PAGE, /button\('deny', ccWords \? 'No' : 'Deny', ''\)/, 'the card\'s answer to decline reads No on a Claude Code page');
  assert.match(s, /\*\*No\*\*/);
  assert.doesNotMatch(s, /\*\*Deny\*\*/, 'no answer the card does not have');
  assert.ok(s.includes('`Tell Claude what to do instead`') && PAGE.includes('placeholder = `Tell ${told} what to do instead`'), 'the box\'s placeholder');
  assert.ok(s.includes('`/permissions`'), 'where a kept rule is removed');
});

test('Permission requests says what a changed command and its row show, in the page\'s words', () => {
  const s = section(claude, 'Permission requests');
  const changed = /'tool-changed-words', '([^']+)'/.exec(PAGE);
  assert.ok(changed && s.includes(`\`${changed[1]}\``), 'the line over a changed command\'s box');
  assert.ok(s.includes(`\`${CE.NOTE}\``), 'the line under a command that cannot be changed');
  assert.ok(CE.TOOLS.every((t) => s.includes(t)), 'the commands that can be changed');
});

test('the Web search row says its box shows the search\'s text, as the page draws a search with no list of pages', () => {
  const s = section(claude, 'Other rows');
  const para = s.split('\n\n').find((p) => p.includes('`Web search`')) || '';
  assert.match(WEB, /const REMINDER = 'REMINDER: /, 'the program ends a search\'s text with a reminder to the model');
  assert.match(para, /\bbox\b/);
  assert.match(para, /\breminder\b/);
});

test('codex.md names a declined command\'s row and an answered MCP approval in the page\'s words', () => {
  const s = section(codex, 'What a Codex conversation shows');
  assert.match(s, /^\| \*\*Declined\*\* at the right end of a command's row/m);
  assert.ok(s.includes(`\`${CT.REQUESTED_PERMISSION}\``), 'the row of an answered MCP approval');
  for (const [decision, words] of [['allowOnce', 'Accepted'], ['deny', 'Declined'], ['cancelled', 'Cancelled']]) {
    assert.equal(CT.permissionAnswer({ decision }), words);
    assert.ok(s.includes(`\`${words}\``), `its answer ${words}`);
  }
});
