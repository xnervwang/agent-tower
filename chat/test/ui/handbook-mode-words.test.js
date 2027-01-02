// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The manual names what the pages show by the words the pages use: OpenCode's mode under OpenCode's own permission
 * rules as the mode menu names it (media/composer.js permissionModes), the effort the Claude Code model pill shows
 * while none is set (src/engines/claude/conversation.js EFFORT_UNSET), and the button that stops a subagent in the
 * details the /tasks dialog opens (media/chat.js subDetail).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..', '..');
const doc = (name) => fs.readFileSync(path.join(ROOT, 'docs', name), 'utf8');
/* The text of the section headed `head` (a line starting with #), up to the next heading of any level. */
const section = (text, head) => {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.replace(/^#+\s*/, '') === head && /^#/.test(l));
  assert.ok(at >= 0, `the manual has a section "${head}"`);
  const end = lines.findIndex((l, i) => i > at && /^#/.test(l));
  return lines.slice(at + 1, end < 0 ? undefined : end).join('\n');
};

test('the OpenCode chapter names the mode under OpenCode\'s own rules as the mode menu does, and never as Claude Code\'s Bypass permissions', () => {
  const name = C.permissionModes(null, false, true).entries[0].name;
  const part = section(doc('opencode.md'), 'Plan mode');
  assert.ok(part.includes(`**${name}**`), `Plan mode names **${name}**`);
  assert.ok(!part.includes('**Bypass permissions**'), 'and not **Bypass permissions**');
});

test('the Claude Code chapter names the effort the model pill shows with none set as the engine gives it', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'engines', 'claude', 'conversation.js'), 'utf8');
  const unset = /const EFFORT_UNSET = '([^']+)';/.exec(src);
  assert.ok(unset, 'conversation.js names the unset effort');
  assert.ok(section(doc('claude.md'), 'Model and effort').includes(`\`${unset[1]}\``), `Model and effort names \`${unset[1]}\``);
});

test('the chat chapter names the buttons that stop work in the /tasks dialog as the page labels them', () => {
  const page = chatText.script();
  assert.match(page, /acts\.append\(stopButton\(e, 'Stop agent'\)\)/, "a subagent's details have Stop agent");
  assert.match(page, /const stop = stopButton\(e, 'Stop'\);/, "a background task's details have Stop");
  const part = section(doc('chat.md'), 'Agent map');
  const tasks = part.split('\n').find((l) => l.includes('`/tasks`') && l.includes('open a dialog')) || '';
  assert.ok(tasks.includes('**Stop agent**') && tasks.includes('**Stop**'), tasks);
});
