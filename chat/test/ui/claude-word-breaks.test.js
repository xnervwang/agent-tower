// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/claude-word-breaks.js: where a long word in a reply may break on a Claude Code or an OpenCode page,
 * as the Claude Code panel lets its text break, and that a Codex page's replies are left as they are.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const WB = require('../../media/claude-word-breaks.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();

test('a word longer than 24 characters breaks after _ - / ? & =, before a dot and between a small and a capital letter', () => {
  assert.deepEqual(WB.partsOf('quarterly_revenue_by_region_total'), ['quarterly_', 'revenue_', 'by_', 'region_', 'total']);
  assert.deepEqual(WB.partsOf('src/components/table/RowRenderer'), ['src/', 'components/', 'table/', 'Row', 'Renderer']);
  assert.deepEqual(WB.partsOf('https://example.com/a?b=one&c=two'), ['https://', 'example', '.com/', 'a?', 'b=', 'one&', 'c=two']);
  assert.deepEqual(WB.partsOf('averageMonthlySpendingAmount'), ['average', 'Monthly', 'Spending', 'Amount']);
});

test('a short or a very long word is left whole, and no part after a break is under five characters', () => {
  assert.deepEqual(WB.partsOf('short_word_here'), ['short_word_here']);
  assert.equal(WB.partsOf('a_'.repeat(260)).length, 1, 'over 500 characters');
  for (const p of WB.partsOf('alpha_beta_gamma_delta_epsilon_x').slice(1)) assert.ok(p.length >= 5 || p === 'epsilon_x', p);
  assert.equal(WB.partsOf('alpha_beta_gamma_delta_epsilon_x').join(''), 'alpha_beta_gamma_delta_epsilon_x', 'the text is unchanged');
});

test('an ordinary sentence longer than 24 characters gets no break, before its full stops or after its hyphens', () => {
  for (const s of [
    'You can add a flag that turns it on. That way it stays off by default.',
    'It is a non-blocking call, which returns at once, and the caller goes on.',
    'The first line ends here.\nThe second line starts with a .gitignore entry.',
  ]) assert.deepEqual(WB.partsOf(s), [s], s);
});

test('in a sentence only a word longer than 24 characters breaks, and only inside itself', () => {
  assert.deepEqual(WB.partsOf('The total is in quarterly_revenue_by_region_total. See the table.'),
    ['The total is in quarterly_', 'revenue_', 'by_', 'region_', 'total. See the table.']);
  assert.deepEqual(WB.partsOf('Edit src/host/engine-source.js, then run it again.'),
    ['Edit src/', 'host/', 'engine-', 'source.js, then run it again.']);
  const long = `${'word '.repeat(110)}quarterly_revenue_by_region_total`;
  assert.deepEqual(WB.partsOf(long), [`${'word '.repeat(110)}quarterly_`, 'revenue_', 'by_', 'region_', 'total'], 'in a text over 500 characters');
  const blob = `See ${'a_'.repeat(260)} here, in a text over 500 characters.`;
  assert.deepEqual(WB.partsOf(blob), [blob], 'a word over 500 characters');
});

test('a member access, a file name in a path and a long snake_case word still break', () => {
  assert.deepEqual(WB.partsOf('module.exports.something_long'), ['module', '.exports', '.something_long']);
  assert.deepEqual(WB.partsOf('src/host/engine-source.js'), ['src/', 'host/', 'engine-', 'source.js']);
  assert.deepEqual(WB.partsOf('a_very_long_snake_case_identifier'), ['a_', 'very_', 'long_', 'snake_', 'case_', 'identifier']);
});

test('a reply on any page but Codex\'s gets the breaks once markdown-it has drawn it, and the page loads the file before chat.js', () => {
  assert.match(PAGE, /if \(LOOK === 'panel' && window\.ClaudeWordBreaks\) window\.ClaudeWordBreaks\.apply\(target\);\n\s*wrapTables\(target\);/);
  assert.ok(at('claude-word-breaks.js') >= 0 && at('claude-word-breaks.js') < at('chat.js'));
});

test('apply puts a <wbr> the screen reader skips at each break, outside code blocks', () => {
  const made = [];
  const node = (type, value, parent) => ({ nodeType: type, nodeValue: value, parentNode: parent, parentElement: parent, closest: () => null });
  const p = { tag: 'p', closest: (s) => (s === 'pre' ? null : null), replaceChild(frag, old) { made.push(...frag.kids); this.replaced = old; } };
  const pre = { tag: 'pre', closest: (s) => (s === 'pre' ? pre : null) };
  const texts = [node(3, 'quarterly_revenue_by_region_total', p), node(3, 'quarterly_revenue_by_region_total', pre)];
  const doc = {
    createTreeWalker: () => { let i = -1; return { nextNode: () => texts[++i] || null }; },
    createDocumentFragment: () => ({ kids: [], appendChild(k) { this.kids.push(k); } }),
    createElement: (tag) => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    createTextNode: (t) => ({ text: t }),
  };
  assert.equal(WB.apply({ ownerDocument: doc }), 4);
  assert.deepEqual(made.map((k) => k.text || `<${k.tag} aria-hidden=${k.attrs['aria-hidden']}>`),
    ['quarterly_', '<wbr aria-hidden=true>', 'revenue_', '<wbr aria-hidden=true>', 'by_', '<wbr aria-hidden=true>', 'region_', '<wbr aria-hidden=true>', 'total']);
});

test('apply leaves a paragraph of ordinary sentences as it is, and in a sentence with a long word puts the breaks in that word', () => {
  const plain = 'You can add a flag that turns it on. That way it stays off, as a non-blocking call does.';
  const mixed = 'The total is in quarterly_revenue_by_region_total. See the table.';
  const made = [];
  const replaced = [];
  const p = { closest: () => null, replaceChild(frag, old) { made.push(...frag.kids); replaced.push(old.nodeValue); } };
  const texts = [plain, mixed].map((v) => ({ nodeType: 3, nodeValue: v, parentNode: p, parentElement: p }));
  const doc = {
    createTreeWalker: () => { let i = -1; return { nextNode: () => texts[++i] || null }; },
    createDocumentFragment: () => ({ kids: [], appendChild(k) { this.kids.push(k); } }),
    createElement: (tag) => ({ tag, setAttribute() {} }),
    createTextNode: (t) => ({ text: t }),
  };
  assert.equal(WB.apply({ ownerDocument: doc }), 4);
  assert.deepEqual(replaced, [mixed], 'the ordinary paragraph is not replaced');
  assert.deepEqual(made.map((k) => k.text || `<${k.tag}>`),
    ['The total is in quarterly_', '<wbr>', 'revenue_', '<wbr>', 'by_', '<wbr>', 'region_', '<wbr>', 'total. See the table.']);
});
