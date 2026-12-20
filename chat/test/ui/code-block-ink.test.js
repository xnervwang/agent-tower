// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's code block on a Claude Code or an OpenCode page, as the Claude Code panel's new look draws it: its code in
 * the kinds and colours of a change's lines (media/claude-card-diff.js blockHtml, wired in media/chat.js), and its
 * plain text in the editor's text colour (--cc-code-foreground, media/claude-card-diff.css) rather than the page's. A
 * Codex page keeps highlight.js's classes and the colour of the text around the block.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');
const P = require('../../media/chat.js');
const CD = require('../../media/claude-card-diff.js');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-card-diff.css'), 'utf8');
/* highlight.js's browser build, as the page loads it from Agent Tower's node_modules. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* The page's part that colours a code block, run on its own for a page of agent `agent`: its codeHtml(), and how often
   it asked for the theme's colours. */
function pageFor(agent) {
  const take = (re, what) => { const m = re.exec(PAGE); assert.ok(m, `chat.js has ${what}`); return m[0]; };
  const cache = take(/\n {2}const codeCache = [^\n]+;\n/, 'codeCache');
  const code = take(/\n {2}let blockKinds = null;\n {2}function codeHtml\(str, lang\) \{\n[\s\S]*?\n {2}\}\n/, 'codeHtml');
  const cd = take(/\n {2}const CD = [^\n]+;\n/, 'CD');
  const kinds = take(/\n {2}if \(CD\) blockKinds = [^\n]+;\n/, 'the line that sets blockKinds');
  const ctx = { AGENT: agent, LOOK: agent === 'Codex' ? 'codex' : 'panel', window: { ClaudeCardDiff: CD }, HL: hl, P, asked: 0 };
  ctx.themeColors = () => { ctx.asked++; };
  const codeHtml = vmod.runInNewContext(`(() => {${cache}${code}${cd}${kinds}return codeHtml; })()`, ctx);
  return { codeHtml, asked: () => ctx.asked };
}

const JS = 'const total = 1; // one\nfunction f(a) { return "s" + a; }';

test('a Claude Code and an OpenCode page colour a code block in the kinds of a change\'s lines, a Codex page with highlight.js\'s classes', { skip: NO_HL }, () => {
  for (const agent of ['Claude Code', 'OpenCode']) {
    const page = pageFor(agent);
    const html = page.codeHtml(JS, 'js');
    assert.match(html, /<span class="cc-code-declaration">const<\/span>/, `${agent}: const in the kind of a declaration`);
    assert.match(html, /<span class="cc-code-control">return<\/span>/, `${agent}: return in the kind of a control word`);
    assert.match(html, /<span class="cc-code-string">&quot;s&quot;<\/span>/, `${agent}: the string`);
    assert.match(html, /<span class="cc-code-comment">\/\/ one<\/span>/, `${agent}: the comment`);
    assert.doesNotMatch(html, /hljs-/, `${agent}: none of highlight.js's own classes`);
    assert.equal(html, CD.blockHtml(hl, JS, 'js'), `${agent}: what blockHtml gives`);
    assert.ok(page.asked() >= 1, `${agent}: the theme's colours are asked for`);
    assert.equal(page.codeHtml('x = 1', ''), '', `${agent}: a block without a language stays plain`);
    assert.equal(page.codeHtml('x = 1', 'no-such-language'), '', `${agent}: so does one in a language highlight.js does not know`);
  }
  const codex = pageFor('Codex');
  const html = codex.codeHtml(JS, 'js');
  assert.match(html, /<span class="hljs-keyword">const<\/span>/, "Codex: highlight.js's classes");
  assert.doesNotMatch(html, /cc-code-/, 'Codex: none of the kinds');
  assert.equal(codex.asked(), 0, "Codex: the theme's colours are not asked for");
});

/* The HTML a block uses for a span of kind `kind` holding `text`. */
const span = (kind, text) => `<span class="cc-code-${kind}">${text}</span>`;

test("on a Claude Code and an OpenCode page a shell block is coloured as the Claude Code panel colours one", { skip: NO_HL }, () => {
  const line = 'node src/cli.js export --month 2026-12 --out report.csv';
  const want = `${span('function', 'node')} src/cli.js ${span('control', 'export')} ${span('constant', '--month')} ${span('number', '2026')}-${span('number', '12')} ${span('constant', '--out')} report.csv`;
  for (const agent of ['Claude Code', 'OpenCode']) {
    const page = pageFor(agent);
    for (const fence of ['bash', 'sh', 'zsh', 'shell', 'shellscript', 'BASH']) {
      assert.equal(page.codeHtml(line, fence), want, `${agent}, ${fence}: the program is marked as a function, export as a control word, the options as constants and the numbers as numbers; the rest is plain`);
    }
  }
  const cases = [
    ['git log --oneline -n 3 | grep fix && echo "ok $HOME" # done',
      `${span('function', 'git')} log ${span('constant', '--oneline')} ${span('constant', '-n')} ${span('number', '3')} ${span('operator', '|')} ${span('function', 'grep')} fix ${span('operator', '&amp;&amp;')} ${span('function', 'echo')} ${span('string', '&quot;ok ')}${span('variable', '$HOME')}${span('string', '&quot;')} ${span('comment', '# done')}`,
      'a program after a pipe is a function, a word it takes is plain, | and && are operators, a string keeps its variable'],
    ['brazil-build release > build.log 2>&1', `brazil-build release ${span('operator', '&gt;')} build.log ${span('number', '2')}${span('operator', '&gt;&amp;')}${span('number', '1')}`,
      'a word with a dash in it is plain, and a redirection an operator between numbers'],
    ['export X=$(git rev-parse --short HEAD)', `${span('control', 'export')} X=${span('variable', '$(git rev-parse --short HEAD)')}`, "a command's output inside $( ) is a variable"],
    ['#!/bin/bash\nif [ -f a.txt ]; then rm -rf build; fi',
      `${span('comment', '#!/bin/bash')}\n${span('control', 'if')} [ ${span('constant', '-f')} a.txt ]; ${span('control', 'then')} ${span('function', 'rm')} ${span('constant', '-rf')} build; ${span('control', 'fi')}`,
      'the line a script opens with is a comment, and the shell\'s keywords are its control words'],
    ['npm test -- -3', `${span('function', 'npm')} test -- ${span('constant', '-3')}`, 'a lone -- is plain, an option that is a digit is a constant, and a word highlight.js takes for a shell command (test) is plain'],
  ];
  for (const [code, html, what] of cases) assert.equal(CD.blockHtml(hl, code, 'bash'), html, what);
});

test("in a terminal session, and in a shell block that starts at a prompt, only the lines after a prompt are coloured", { skip: NO_HL }, () => {
  const session = '$ npm test\nok 1 - "quoted\n$ echo a \\\n  --now';
  const want = `$ ${span('function', 'npm')} test\nok 1 - &quot;quoted\n$ ${span('function', 'echo')} a \\\n  ${span('constant', '--now')}`;
  for (const fence of ['console', 'shell-session', 'terminal', 'bash', 'sh']) {
    assert.equal(CD.blockHtml(hl, session, fence), want, `${fence}: the output line is left plain, and its quote does not start a string; a line continued after a backslash is coloured`);
  }
  assert.equal(CD.blockHtml(hl, 'npm test\n$ x', 'console'), `npm test\n$ x`, 'a session line before any prompt stays plain');
});

test('the page sets the kinds on every page but Codex\'s, with no other condition', () => {
  assert.match(PAGE, /\n {2}const CD = LOOK === 'panel' && window\.ClaudeCardDiff \? window\.ClaudeCardDiff : null;\n/);
  assert.match(PAGE, /\n {2}if \(CD\) blockKinds = \(str, lang\) => \{ themeColors\(\); return CD\.blockHtml\(HL, str, lang\); \};\n/);
  assert.doesNotMatch(PAGE, /blockKinds = [^\n]*AGENT/, 'no agent named where the kinds are set');
});

/* The specificity of a simple selector list's one selector: [ids, classes, attributes and pseudo-classes, types]. A
   :not() counts what it holds. */
function specificity(sel) {
  let s = String(sel).trim();
  const n = [0, 0, 0];
  for (const m of s.matchAll(/:not\(([^)]*)\)/g)) { const inner = specificity(m[1]); n[0] += inner[0]; n[1] += inner[1]; n[2] += inner[2]; }
  s = s.replace(/:not\([^)]*\)/g, ' ');
  n[0] += (s.match(/#[\w-]+/g) || []).length;
  n[1] += (s.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length;
  n[2] += (s.replace(/\[[^\]]*\]/g, ' ').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return n;
}
const beats = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
/* The body of the rule whose selector is exactly `sel` in `css`. */
function ruleBody(css, sel) {
  const at = css.indexOf(`\n${sel} {`);
  assert.ok(at >= 0, `a rule for ${sel}`);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).trim();
}

test("a code block's plain text is the editor's text colour on every page but Codex's, over chat.css's", () => {
  const SEL = 'body:not([data-agent="Codex"]) .md pre code';
  assert.equal(ruleBody(CSS, SEL), 'color: var(--cc-code-foreground);');
  assert.match(CSS, /\nbody \{\n {2}--cc-code-foreground: var\(--vscode-editor-foreground\);\n/, "the plain text's colour is the editor's text colour");
  assert.doesNotMatch(CSS, /\nbody\.vscode-[^{]*\{[^}]*--cc-code-foreground:/, 'in every kind of theme');
  assert.equal(ruleBody(CHAT_CSS, '.md pre code'), 'color: inherit;\n  background: none;\n  padding: 0;', "chat.css's rule, which a Codex page keeps");
  assert.ok(beats(specificity(SEL), specificity('.md pre code')), 'the rule wins over chat.css\'s whatever their order');
  const order = STYLES.map((e) => e[1]);
  assert.ok(order.indexOf('claude-card-diff.css') > order.indexOf('chat.css'), 'and the page loads it after chat.css as well');
  assert.deepEqual(specificity(SEL), [0, 2, 3]);
  assert.deepEqual(specificity('.md pre code'), [0, 1, 2]);
});
