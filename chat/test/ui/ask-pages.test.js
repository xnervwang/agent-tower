// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Several questions asked at once on Claude Code's card, as its panel's new look shows them: one at a time under a row
 * of their headers, Next question while another is unanswered, "N of M answered" beside it, Submit answers last.
 * The page runs only in a window, so its source is read here.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const pager = (PAGE.match(/function pageQuestions\(entry, boxes, labels, isAnswered\) \{[\s\S]*?\n {2}\}\n/) || [''])[0];

test('a card of several questions pages them, headed by each question\'s header', () => {
  assert.ok(pager, 'the page has the pager');
  assert.match(PAGE, /if \(cc && boxes\.length > 1\) pageQuestions\(entry, boxes, \(item\.fields \|\| \[\]\)\.map\(\(f, n\) => askedWords\(f\)\.header \|\| `Q\$\{n \+ 1\}`\)/, 'the header is the question\'s header');
  assert.match(PAGE, /: \{ question: f\.title \|\| '', header: f\.description \|\| '' \}\);/, "Claude Code's engine gives the header as the field's description");
  assert.match(pager, /boxes\.forEach\(\(b, i\) => \{ b\.hidden = i !== entry\.qPage; \}\);/, 'one question shows at a time');
  assert.match(pager, /t\.classList\.toggle\('answered', isAnswered\(i\)\);/, 'an answered one is marked on its tab');
  assert.match(CSS, /\.question\.cc-ask \.q-tab\.answered::before \{\n\s*content: '\\eab2';/);
});

test('the main button is Next question while another is unanswered, and says how many are answered', () => {
  assert.match(pager, /put\(entry\.submit, next >= 0 \? 'Next question' : 'Submit answers'\);/);
  assert.match(pager, /put\(entry\.qCount, done > 0 && done < boxes\.length \? `\$\{done\} of \$\{boxes\.length\} answered` : ''\);/);
  assert.match(pager, /const n = open\.find\(\(i\) => i > entry\.qPage\);\n\s*return n !== undefined \? n : open\.length \? open\[0\] : -1;/, 'the next unanswered one, after this one first');
  assert.match(PAGE, /if \(accepting && entry\.nextQuestion && entry\.nextQuestion\(\) >= 0\) \{ entry\.showQuestion\(entry\.nextQuestion\(\)\); return; \}/, 'clicking it, or Enter, goes there');
  assert.match(pager, /'Enter to continue · Esc to cancel'/);
});

test('picking an answer goes on after 300 ms, Left and Right go between them, and the number keys pick on the one shown', () => {
  assert.match(pager, /timer = setTimeout\(\(\) => \{\n\s*timer = 0;\n\s*unconfirm\(\);\n\s*if \(entry\.sent\) return;\n[\s\S]*?if \(!entry\.ccTabs && entry\.qPage !== from\) return;\n[\s\S]*?\n\s*show\(from \+ 1\);\n[\s\S]*?\}, 300\);/);
  assert.match(pager, /if \(!t \|\| t\.type !== 'radio' \|\| !t\.checked \|\| t\.dataset\.other \|\| entry\.qPage >= boxes\.length - 1 \|\| entry\.cxArrowPick\) return;/, 'not for Other, nor on the last, nor for a pick by Up or Down on a Codex page');
  assert.match(pager, /const n = entry\.qPage \+ \(e\.key === 'ArrowRight' \? 1 : -1\);/);
  assert.match(PAGE, /ask\.el\.classList\.contains\('q-paged'\) \? ask\.form\.querySelector\('\.q-field:not\(\[hidden\]\)'\) : null;/);
});

test('once answered, its row in the log shows every question with its answer and no tabs', () => {
  assert.match(PAGE, /if \(entry\.paintPages && decided\) for \(const b of entry\.form\.querySelectorAll\('\.q-field'\)\) b\.hidden = false;/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('q-paged', !!entry\.paintPages && !decided\);/);
  assert.match(CSS, /\.question\.cc-ask:not\(\.q-paged\) \.q-tabs \{\n\s*display: none;/);
});
