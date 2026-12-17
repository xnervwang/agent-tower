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

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('a word longer than 24 characters breaks after _ - / ? & =, before a dot and between a small and a capital letter', () => {
  assert.deepEqual(WB.partsOf('quarterly_revenue_by_region_total'), ['quarterly_', 'revenue_', 'by_', 'region_', 'total']);
  assert.deepEqual(WB.partsOf('src/components/table/RowRenderer'), ['src/', 'components/', 'table/', 'Row', 'Renderer']);
  assert.deepEqual(WB.partsOf('https://example.com/a?b=one&c=two'), ['https://', 'example', '.com/', 'a?', 'b=', 'one&', 'c=two']);
  assert.deepEqual(WB.partsOf('averageMonthlySpendingAmount'), ['average', 'Monthly', 'Spending', 'Amount']);
});

test('a short or a very long run is left whole, and no part after a break is under five characters', () => {
  assert.deepEqual(WB.partsOf('short_word_here'), ['short_word_here']);
  assert.equal(WB.partsOf('a_'.repeat(260)).length, 1, 'over 500 characters');
  for (const p of WB.partsOf('alpha_beta_gamma_delta_epsilon_x').slice(1)) assert.ok(p.length >= 5 || p === 'epsilon_x', p);
  assert.equal(WB.partsOf('alpha_beta_gamma_delta_epsilon_x').join(''), 'alpha_beta_gamma_delta_epsilon_x', 'the text is unchanged');
});

test('a reply on any page but Codex\'s gets the breaks once markdown-it has drawn it, and the page loads the file before chat.js', () => {
  assert.match(PAGE, /if \(AGENT !== 'Codex' && window\.ClaudeWordBreaks\) window\.ClaudeWordBreaks\.apply\(target\);\n\s*if \(AGENT === 'Codex' \|\| AGENT === 'Claude Code'\) wrapTables\(target\);/);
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
