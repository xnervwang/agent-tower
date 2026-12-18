// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for where a long line in a reply's code block may break, following the Claude Code panel's new look
 * (media/chat.js codeLines and codeGlue, and the styles in media/chat.css): which spaces are held so that they do not
 * break, which words stay whole, and where a long word gets a <wbr>.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'" };
const decode = (s) => s.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (e) => ENTITIES[e]);
/* Code text `t` in the span a Claude Code or OpenCode page colours as kind `kind`. */
const K = (kind, t) => `<span class="cc-code-${kind}">${t}</span>`;
const H = (scope, t) => `<span class="hljs-${scope}">${t}</span>`;
const HELD = '\u00a0';

/* The text of HTML `html` with a space inside a span.code-glue written as a no-break space, and a <wbr> as "|", one of
   class code-last-resort as "¦" and one of class code-before-arrow as "^". */
function marked(html) {
  let out = '';
  const stack = [];
  for (const part of html.split(/(<[^>]*>)/)) {
    if (!part) continue;
    if (part[0] === '<') {
      if (/^<\//.test(part)) stack.pop();
      else if (/^<wbr/.test(part)) out += /code-last-resort/.test(part) ? '¦' : /code-before-arrow/.test(part) ? '^' : '|';
      else stack.push((/class="([^"]*)"/.exec(part) || [])[1] || '');
      continue;
    }
    const t = decode(part);
    out += stack.some((c) => /(?:^|\s)code-glue(?:\s|$)/.test(c)) ? t.replace(/ /g, HELD) : t;
  }
  return out;
}
/* Line `i` of block `html` in language `lang`, written out by marked(). */
const line = (html, lang = 'language-python', i = 0) => marked(P.codeLines(html, { lang })).split('\n')[i];
/* The parts of that line that do not break inside: its words, cut at the spaces it may break at. */
const held = (html, lang, i) => line(html, lang, i).replace(/[|¦^]/g, '').trim().split(/ +/).map((s) => s.replace(new RegExp(HELD, 'g'), ' '));
/* Its words with their <wbr>s. */
const breaks = (html, lang, i) => line(html, lang, i).trim().split(/[ \u00a0]+/);

const EXAMPLE = `${K('declaration', 'def')} ${K('function', 'total')}(items):\n    ${K('control', 'return')} ${K('function', 'sum')}(item.amount ${K('control', 'for')} item ${K('wordOperator', 'in')} items)\n`;

test('a long Python line breaks where the Claude Code panel breaks it: return sum(item.amount, then for item in items)', () => {
  assert.deepEqual(held(EXAMPLE, 'language-python', 1), ['return sum(item.amount', 'for item in items)']);
  const out = P.codeLines(EXAMPLE, { lang: 'language-python' });
  assert.match(out, /^<span class="code-line" style="--hang: 3ch">/, 'the short first line is no container');
  assert.match(out, /<span class="code-line code-long" style="--hang: 7ch"><span class="code-indent">    <\/span>/, 'the long line is a container and keeps its hang and indent whole');
  assert.equal(decode(out.replace(/<[^>]*>/g, '')), decode(EXAMPLE.replace(/<[^>]*>/g, '')), 'the text is unchanged');
});

test('a line of at most 24 characters without a "-" is left as it is, and so is any line in a block with no language or a language the panel does not lay out', () => {
  const short = `x = ${K('function', 'foo')}(a, b) + bar(c)`;
  assert.equal(P.codeLines(short, { lang: 'language-python' }), P.codeLines(short));
  for (const lang of ['', 'language-text', 'language-markdown', 'language-md', 'language-nosuch']) {
    assert.doesNotMatch(P.codeLines(EXAMPLE, { lang }), /code-glue|code-long|<wbr/, `not in "${lang}"`);
  }
  assert.doesNotMatch(P.codeLines(EXAMPLE, { lang: 'language-python', plain: true }), /code-glue|code-long|<wbr/, 'nor under a screen reader');
  assert.match(P.codeLines(EXAMPLE, { lang: 'language-ts' }), /code-glue/, 'but in TypeScript');
  assert.match(P.codeLines(EXAMPLE, { lang: 'language-python extra' }), /code-glue/, 'whatever follows the language');
});

test('a run of glued words stays within 24 characters, a long word counted to its first "/", "(" or ","', () => {
  assert.deepEqual(held(`${K('control', 'return')} ${'a'.repeat(17)} + b`), [`return ${'a'.repeat(17)}`, '+ b'], '24 characters hold');
  assert.deepEqual(held(`${K('control', 'return')} ${'a'.repeat(18)} + b`), ['return', 'a'.repeat(18), '+ b'], '25 do not');
  assert.deepEqual(held(`${K('control', 'return')} some/path/that/is/quite/long/x`), ['return some/path/that/is/quite/long/x'], 'some/ is five');
});

test('a keyword holds the space after it, and the space before it when a word comes before it', () => {
  assert.deepEqual(held('alpha beta gamma delta epsilon zeta'), ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'], 'plain words hold nothing');
  assert.deepEqual(held(`alpha beta ${K('control', 'if')} gamma delta epsilon`), ['alpha', 'beta if gamma', 'delta', 'epsilon']);
  assert.deepEqual(held(`alpha beta ${K('modifier', 'static')} gamma delta`), ['alpha', 'beta static gamma', 'delta']);
  assert.deepEqual(held(`alpha beta) ${K('wordOperator', 'in')} gamma delta`), ['alpha', 'beta)', 'in gamma', 'delta'], 'not after a bracket');
  assert.deepEqual(held(`alpha beta ${K('constant', 'None')} gamma delta epsilon`), ['alpha', 'beta', 'None', 'gamma', 'delta', 'epsilon'], 'a constant is not a keyword');
});

test('"=" holds a value of at most eight characters', () => {
  assert.deepEqual(held(`${' '.repeat(10)}count = 12345678`), ['count = 12345678']);
  assert.deepEqual(held(`${' '.repeat(10)}count = 123456789`), ['count =', '123456789']);
});

test('an operator holds the space after it, an operator or bracket holds the space before it, and so do "name:" and "[]"', () => {
  assert.deepEqual(held('first_value && second_value'), ['first_value', '&& second_value']);
  assert.deepEqual(held('x_value_name += 1 + other'), ['x_value_name +=', '1', '+ other'], '"+=" holds the space before it, not after');
  assert.deepEqual(held('label: value_name and_more words'), ['label: value_name', 'and_more', 'words']);
  assert.deepEqual(held(`${' '.repeat(10)}register(name) {`), ['register(name) {']);
});

test('a comma does not hold an opening bracket after it', () => {
  assert.deepEqual(held(`${' '.repeat(10)}register(name, {`), ['register(name,', '{']);
});

test('two words of a string, or of a comment, do not hold the space between them', () => {
  assert.deepEqual(held(K('string', '"value = something longer than this"')), ['"value', '=', 'something', 'longer', 'than', 'this"']);
  assert.deepEqual(held('value = something longer than this'), ['value =', 'something', 'longer', 'than', 'this'], 'outside a string they do');
  assert.deepEqual(held(K('comment', '# this is a comment line here')), ['# this', 'is', 'a', 'comment', 'line', 'here'], 'but "#" still holds');
});

test('a short bracketed or quoted group holds its spaces, and a lone opening bracket holds the space after it', () => {
  assert.deepEqual(held('print("a b c") then more words here'), ['print("a b c")', 'then', 'more', 'words', 'here']);
  assert.deepEqual(held('[ first, second, third, fourth ]'), ['[ first,', 'second,', 'third,', 'fourth ]']);
});

test('in a shell a command holds its subcommand, a "-x" flag its value and a line its closing "\\"', () => {
  const cmd = 'docker run -v data:/data --rm image \\';
  assert.deepEqual(held(cmd, 'language-bash'), ['docker run', '-v data:/data', '--rm image \\']);
  assert.deepEqual(held(cmd, 'language-zsh'), ['docker run', '-v data:/data', '--rm image \\']);
  assert.deepEqual(held('list_files -l -a --all /some/dir', 'language-sh'), ['list_files', '-l', '-a', '--all /some/dir'], 'a flag does not hold a flag');
  assert.notDeepEqual(held(cmd, 'language-python'), held(cmd, 'language-bash'), 'not outside a shell');
});

test('a word longer than 12 breaks after "/", "(" and ",", and only as a last resort up to 24 characters', () => {
  assert.deepEqual(breaks('x = open(path_to_the_file_name,mode)'), ['x', '=', 'open(|path_to_the_file_name,|mode)']);
  assert.deepEqual(breaks(`${' '.repeat(10)}x = open(file_name,mode)`), ['x', '=', 'open(¦file_name,¦mode)']);
  assert.deepEqual(breaks(`${' '.repeat(16)}x = open(a,b)`), ['x', '=', 'open(a,b)'], 'none in a word of 12');
  assert.deepEqual(breaks(EXAMPLE, 'language-python', 1)[1], 'sum(¦item¦.amount', 'the example\'s long word');
});

test('a long word breaks before a member that is camelCase, snake_case or called, else as a last resort, and before "?." and "->"', () => {
  assert.deepEqual(breaks('result = response.data.itemsList.firstValue'), ['result', '=', 'response¦.data|.itemsList|.firstValue']);
  assert.deepEqual(breaks('value = maybe_object?.someLongProperty'), ['value', '=', 'maybe_object|?.someLongProperty']);
  assert.deepEqual(breaks('pointer = node->next_pointer_value->data', 'language-c'), ['pointer', '=', 'node->next_pointer_value^->data'], 'its first twelve characters whole, as a word with a "-"');
  assert.match(P.codeLines('pointer = node->next_pointer_value->data', { lang: 'language-c' }), /<span class="code-arrow">-&gt;<\/span>/, 'the arrow kept whole');
  assert.deepEqual(breaks('constant_pi = 3.14159265358979323846'), ['constant_pi', '=', '3.14159265358979323846'], 'not inside a number');
});

test('a word with a "-" keeps its first twelve characters or so whole, and in a long line a "--flag=" whole up to its value', () => {
  const out = P.codeLines('run_tool --some-long-flag-name=value', { lang: 'language-bash' });
  assert.match(out, /<span class="code-glue"><span class="code-unbroken">--some-long-<\/span>flag-name=<\/span><wbr>value/);
  assert.match(P.codeLines('x = my-package-name-is-quite-long-really', { lang: 'language-python' }), /<span class="code-unbroken">my-package-name<\/span>-is-quite-long-really/,
    'the first word that reaches past the twelfth character kept with them');
  assert.match(P.codeLines('a-b', { lang: 'language-python' }), /<span class="code-line" style="--hang: 3ch"><span class="code-unbroken">a-b<\/span><\/span>/, 'a short line with a "-" too');
});

test('past the 120th line of a block no spaces are held but long words still break, and a line over 1000 characters is left as it is', () => {
  const long = `${K('control', 'return')} ${K('function', 'sum')}(item.amount ${K('control', 'for')} item ${K('wordOperator', 'in')} items)`;
  const block = Array.from({ length: 122 }, () => long).join('\n');
  assert.deepEqual(held(block, 'language-python', 119), ['return sum(item.amount', 'for item in items)']);
  assert.deepEqual(held(block, 'language-python', 120), ['return', 'sum(item.amount', 'for', 'item', 'in', 'items)']);
  assert.doesNotMatch(P.codeLines(block, { lang: 'language-python' }).split('</span><span class="code-line')[121], /code-long/, 'and is no container');
  const huge = `x = ${'word '.repeat(200)}`;
  assert.equal(P.codeLines(huge, { lang: 'language-python' }), P.codeLines(huge));
});

test('in a diff a line\'s words start after its + or - sign', () => {
  assert.deepEqual(held(`+    ${K('control', 'return')} sum(item.amount ${K('control', 'for')} item ${K('wordOperator', 'in')} items)`, 'language-diff'),
    ['+', 'return sum(item.amount', 'for item in items)']);
});

test('on a Codex page the kinds are read from highlight.js\'s classes', () => {
  const hl = `    ${H('keyword', 'return')} ${H('built_in', 'sum')}(item.amount ${H('keyword', 'for')} item ${H('keyword', 'in')} items)`;
  assert.deepEqual(held(hl), ['return sum(item.amount', 'for item in items)']);
  assert.equal(P.codeKind(['<span class="hljs-keyword">'], 'None'), 'constant');
  assert.equal(P.codeKind(['<span class="hljs-keyword">'], 'while'), 'keyword');
  assert.equal(P.codeKind(['<span class="hljs-built_in">'], 'str'), 'primitive');
  assert.equal(P.codeKind(['<span class="hljs-type">'], 'int'), 'primitive');
  assert.equal(P.codeKind(['<span class="hljs-comment">', '<span class="hljs-doctag">'], 'TODO:'), 'comment', 'a span inside a comment counts as the comment');
  assert.equal(P.codeKind(['<span class="hljs-string">', '<span class="hljs-subst">'], 'x'), '', 'the code inside ${} has no kind');
  assert.equal(P.codeKind(['<span class="cc-code-wordOperator">'], 'in'), 'wordOperator');
});

test('a highlighted span that runs over a line end in a glued line is closed at the line end and opened again on the next line, with the text unchanged', () => {
  const html = `x_value = ${H('string', '"one two three four five\nsix seven"')} + rest_of_it_and_more_here`;
  const out = P.codeLines(html, { lang: 'language-python' });
  /* The block's lines: the spans at its top level. */
  const lines = [];
  let depth = 0;
  let from = 0;
  for (const m of out.matchAll(/<\/?span\b[^>]*>/g)) {
    if (m[0][1] === '/') { depth--; if (!depth) lines.push(out.slice(from, m.index + m[0].length)); } else if (!depth++) from = m.index;
  }
  assert.equal(depth, 0, 'balanced');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => /^<span class="code-line code-long"/.test(l)), 'both lines glued');
  assert.match(lines[0], /<span class="hljs-string">&quot;one two three four five\n<\/span><\/span>$/);
  assert.match(lines[1], /^<span class="code-line code-long" style="--hang: 3ch"><span class="hljs-string">six seven&quot;<\/span>/);
  assert.equal(decode(out.replace(/<[^>]*>/g, '')), decode(html.replace(/<[^>]*>/g, '')));
});

test('the page\'s styles: a held space or word does not break, and a long line 26ch or narrower drops its glue and uses its last-resort breaks', () => {
  assert.match(CSS, /\n\.md pre code \.code-glue,\n\.md pre code \.code-arrow \{\n\s*white-space: pre;\n\}/);
  assert.match(CSS, /\n\.md pre code \.code-unbroken \{\n\s*white-space: nowrap;\n\}/);
  assert.match(CSS, /\n\.md pre code \.code-last-resort,\n\.md pre code \.code-glue \.code-before-arrow \{\n\s*display: none;\n\}/);
  assert.match(CSS, /\n\.md pre code \.code-long \{\n\s*container-type: inline-size;\n\}/);
  assert.match(CSS, /\n@container \(width <= 26ch\) \{\n\s*\.md pre code \.code-long \.code-glue \{\n\s*white-space: inherit;\n\s*\}\n\s*\.md pre code \.code-long \.code-last-resort,\n\s*\.md pre code \.code-long \.code-before-arrow \{\n\s*display: inline;\n\s*\}\n\}/);
  assert.match(CSS, /\nbody:not\(\.cx-prose\) \.md \.code:has\(> \.wrap-code\):not\(\.wrapped\) pre code \.code-long \{\n\s*container-type: normal;\n\}/, 'a Codex block that is not wrapped scrolls');
});
