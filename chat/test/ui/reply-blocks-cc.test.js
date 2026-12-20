// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the parts of a reply that a Claude Code or OpenCode page draws as the Claude Code panel's new look does: a
 * code block's long lines breaking with their broken parts hung under the indent (media/chat.js's codeLines), a table
 * without lines between its columns, a web link's mark and a thinking row's arrow; a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PALETTE, resolve } = require('./palette');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* chat.css with each palette.css colour it takes written out, and a rule's start and its declarations in it. */
const SHOWN = resolve(CSS);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const block = (sel, decls, { line = false, end = false } = {}) => new RegExp(`${line ? '\\n' : ''}${esc(sel)} \\{\\n${decls.map((d) => `\\s*${esc(d)};`).join('\\n')}${end ? '\\n\\}' : ''}`);
const CC = PALETTE['claude-code'], OC = PALETTE.opencode;
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const text = (html) => html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('each line of a code block is a span of its own that hangs its broken parts under its indent and three columns more', () => {
  const html = 'def f(x):\n    return x\n';
  const out = P.codeLines(html);
  assert.equal((out.match(/class="code-line"/g) || []).length, 2, 'two lines, the closing line break making none');
  assert.match(out, /^<span class="code-line" style="--hang: 3ch">def f\(x\):\n<\/span>/);
  assert.match(out, /<span class="code-line" style="--hang: 7ch"><span class="code-indent">    <\/span>return x\n<\/span>$/);
  assert.equal(text(out), html, 'the text is unchanged, line breaks included');
});

test('a highlighted part that runs over a line end is closed at the end of the line and opened again on the next', () => {
  const html = 'a = <span class="hljs-string">"one\ntwo"</span> + b';
  const out = P.codeLines(html);
  const lines = out.split('</span><span class="code-line"');
  assert.equal(lines.length, 2);
  assert.match(out, /^<span class="code-line" style="--hang: 3ch">a = <span class="hljs-string">"one\n<\/span><\/span>/);
  assert.match(out, /<span class="code-line" style="--hang: 3ch"><span class="hljs-string">two"<\/span> \+ b<\/span>$/);
  assert.equal(text(out), 'a = "one\ntwo" + b');
});

test('a tab counts to the next multiple of eight columns, an escaped character is one, and a deep indent hangs at most nineteen', () => {
  assert.match(P.codeLines('\tx'), /--hang: 11ch/);
  assert.match(P.codeLines('  \tx'), /--hang: 11ch/);
  assert.match(P.codeLines(`${' '.repeat(40)}x`), /--hang: 19ch/);
  assert.match(P.codeLines('&lt;b&gt;'), /--hang: 3ch">&lt;b&gt;<\/span>/);
  assert.match(P.codeLines('a<br>b'), /^<span class="code-line" style="--hang: 3ch">a<br>b<\/span>$/, 'a void tag opens nothing');
  assert.equal(P.codeLines(''), '<span class="code-line" style="--hang: 3ch"></span>', 'an empty block keeps one line');
});

test('a code line\'s indent is in a span that does not break, so the indent never sits alone on a row', () => {
  const indent = (out) => [...out.matchAll(/<span class="code-indent">((?:<span[^>]*>)*)([^<]*)/g)].map((m) => m[2]);
  assert.deepEqual(indent(P.codeLines('def f(x):\n    return x\n\tpass')), ['    ', '\t'], 'spaces or a tab; a line with none has no span');
  const glued = P.codeLines(`        ${'t'.repeat(40)}[row.key] = row.amount`, { lang: 'language-python' });
  assert.match(glued, /^<span class="code-line code-long" style="--hang: 11ch"><span class="code-indent"> {8}<\/span>t{40}/, 'a long line that gets the panel\'s breaks has the indent span as well');
  assert.match(P.codeLines('x = <span class="hljs-string">"a\n    b"</span>'), /<span class="code-indent"><span class="hljs-string">    <\/span><\/span><span class="hljs-string">b/,
    'inside a string that runs across the line end, keeping its colour');
  assert.deepEqual(indent(P.codeLines('+    added\n-\tgone\nsame', { lang: 'language-diff' })), ['+    ', '-\t'], 'in a diff block the indent includes the + or - sign');
  assert.deepEqual(indent(P.codeLines('+    added', { lang: 'language-python' })), [], 'in other blocks a + is code');
  assert.deepEqual(indent(P.codeLines('    long_name = 1', { lang: 'language-python', plain: true })), ['    '], 'with a screen reader on, the indent span is still there');
  assert.match(P.codeLines('  a<br>b'), /^<span class="code-line" style="--hang: 5ch">  a<br>b<\/span>$/, 'a line with a void tag is left as it is');
  const block = 'def f():\n    x = "a"\n\n        y()\n    ';
  assert.equal(text(P.codeLines(block).replace(/&quot;/g, '"')), block, 'the text is unchanged');
  assert.match(CSS, /\n\.md pre code \.code-indent \{\n\s*white-space: pre;\n\}/);
});

test("every agent's page splits its code blocks into lines before the paths in them are linked; Codex's keeps its Wrap button, pressed to begin with, let go the lines scroll", () => {
  const at = PAGE.indexOf("for (const code of target.querySelectorAll('pre > code')) code.innerHTML = P.codeLines(code.innerHTML, { lang: code.className, plain: plainCode });");
  assert.ok(at > 0);
  assert.match(PAGE.slice(at - 200, at), /const plainCode = document\.body\.classList\.contains\('vscode-using-screen-reader'\);\n\s*$/, 'passing the block\'s language, and plain under a screen reader');
  assert.doesNotMatch(PAGE.slice(at - 200, at), /AGENT/, 'on every page');
  assert.ok(at < PAGE.indexOf('linkFiles(target);', at), 'before the files are linked');
  assert.match(PAGE, /if \(LOOK === 'codex'\) addWrapButton\(wrap, !unwrappedBlocks\.has\(block\+\+\)\);/, 'pressed unless it was let go before the reply was drawn again');
  assert.match(PAGE, /function unwrappedCodeBlocks\(target\) \{\n\s*const off = new Set\(\);\n\s*target\.querySelectorAll\('\.code'\)\.forEach\(\(c, i\) => \{ if \(c\.querySelector\('\.wrap-code'\) && !c\.classList\.contains\('wrapped'\)\) off\.add\(i\); \}\);/);
  assert.match(CSS, /\n\.md pre code \.code-line \{\n\s*display: block;\n\s*position: relative;\n\s*padding-left: var\(--hang\);\n\s*text-indent: calc\(-1 \* var\(--hang\)\);\n\s*white-space: pre-wrap;\n\s*overflow-wrap: anywhere;\n\}/);
  assert.match(CSS, /\nbody:not\(\.cx-prose\) \.md \.code:has\(> \.wrap-code\):not\(\.wrapped\) pre code \.code-line \{\n\s*white-space: pre;\n\s*overflow-wrap: normal;\n\}/, 'let go, they scroll');
  assert.match(CSS, /\n\.md pre code \.code-line::after \{\n\s*content: "";\n\s*position: absolute;\n\s*top: 1lh;/);
  assert.doesNotMatch(CSS, /\[data-look="panel"\][^{]*\.code-line/, 'not only for the other pages');
});

test("a table on every agent's page has no lines between its columns, a rounded filled box and a stronger line under its head, scrolling in a box of its own", () => {
  assert.match(CSS, /\nbody \.md table \{\n\s*margin: 0\.85em 0 4px;\n\s*border: 1px solid oklab\(from var\(--at-bg\) 0\.32 a b \/ clamp\(0, \(0\.2 - l\) \* 99, 1\)\);\n\s*border-radius: 8px;\n\s*background: var\(--at-well\);\n\}/);
  assert.match(CSS, /\n\.md :is\(th, td\) \{\n\s*padding: 4px 7px;\n\s*border: none;/);
  assert.match(CSS, /\n\.md td \{\n\s*min-width: 2em;\n\s*border-top: 1px solid var\(--at-box-border\);\n\}/);
  assert.match(CSS, /\n\.md tbody:not\(:first-child\) > tr:first-child > td \{\n\s*border-top-color: var\(--at-hairline-strong\);\n\}/, 'under a head (sibling-rules.test.js)');
  assert.match(CSS, /\n\.md th \{\n\s*color: var\(--at-ink-strong\);\n\s*font-size: calc\(12em \/ 13\);\n\s*font-weight: 600;/);
  assert.doesNotMatch(CSS, /\.md th, \.md td \{/, 'no grid of lines left for any page');
  assert.doesNotMatch(CSS, /\[data-look="panel"\][^{]*\.md (?:table|th|td|:is\(th, td\)|thead|tbody)/, 'not only for the other pages');
  assert.match(PAGE, /\n    wrapTables\(target\);\n/, 'every agent\'s page has its scrolling box');
  assert.match(CSS, /\.md-table > \.table-scroll table \{\n\s*margin: 0;\n\}/, 'its table at the top of its box');
});

test("a web link on every agent's page ends in the arrow out of a box, kept with its last word; a link to a file, a conversation or a web image does not", () => {
  assert.match(CSS, /\n\.md a:is\(\[href\^="http:\/\/" i\], \[href\^="https:\/\/" i\]\):not\(\.image-link, \.conv-link\)::after \{\n\s*content: "\\2060\\eb14";\n\s*margin: 0 1px 0 2px;\n\s*font-family: codicon;/);
  assert.doesNotMatch(read('media', 'codex-messages.css'), /\.md a[^{]*::after/, 'nothing of Codex\'s own takes it off');
});

test("a thinking row on every agent's page shows its arrow without the pointer over it, turned down once open", () => {
  assert.match(CSS, /\ndetails\.reasoning > summary \.label::after \{\n\s*content: ' \\eab6';\n\}/);
  assert.match(CSS, /\ndetails\.reasoning\[open\] > summary \.label::after \{\n\s*content: ' \\eab4';\n\}/);
  assert.doesNotMatch(CSS, /details\.reasoning[^{]*\.label::after[^{]*\{[^}]*opacity/, 'shown alike with the pointer on it or off it');
});

test("a narrow message box on every agent's page puts the model over its buttons and keeps them all, the mode with its words", () => {
  assert.match(CSS, /\nbody\[data-agent\] #composer \{\n\s*container: composer \/ inline-size;\n\}/);
  const narrow = CSS.slice(CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {'));
  assert.match(narrow, /^@container composer \(max-width: 400px\) or style\(--fit-lines: 1\) \{\n\s*body\[data-agent\] #tools \{\n\s*flex-wrap: wrap;\n\s*\}\n\s*body\[data-agent\] #tools::before \{\n\s*content: "";\n\s*order: -1;\n\s*flex: 0 0 100%;\n\s*height: 0;\n\s*\}\n\s*body\[data-agent\] #tools \.model-pill \{\n\s*order: -2;\n\s*\}\n\s*body\[data-agent\] #tools \.ctx-pill \{\n\s*order: -2;\n\s*flex: 1 1 52px;\n\s*min-width: 52px;\n\s*\}\n\s*body\[data-agent\] #tools \.send-group \{\n\s*flex: 999999 1 54px;\n\s*min-width: 54px;\n\s*\}\n\}/);
  assert.doesNotMatch(CSS, /#tools \.mode-pick select \{\n\s*max-width: 0;/);
  const codex = read('media', 'codex-chrome.css');
  const iconOnly = codex.indexOf('\n@container tools (max-width: 440px) {\n');
  const wide = iconOnly < 0 ? codex : codex.slice(0, iconOnly) + codex.slice(codex.indexOf('\n}\n', iconOnly) + 3);
  assert.doesNotMatch(wide, /#tools \.cx-mode \.cx-mode-words \{\n\s*display: none;/, 'Codex\'s approval mode keeps its words too, but in a row no wider than 440px, where it shows only its icon as Codex does (codex-panel-apprw.test.js), and where the row has no room for them whole (codex-panel-idewidth.test.js)');
});

test("a Claude Code page's send and stop buttons and its focused message box are in Claude's orange, an OpenCode page's in OpenCode's blue; high contrast keeps the theme's", () => {
  assert.match(SHOWN, block('body[data-agent="Claude Code"]:not(.vscode-high-contrast)', [`--cc-orange: ${CC.orange}`, `--cc-mark: ${CC.icon}`, `--cc-clay: ${CC.deep}`, '--cc-ivory: #faf9f5']));
  assert.match(CSS, /body\[data-agent="Claude Code"\]:not\(\.vscode-high-contrast\) \.send-btn \{\n\s*background: var\(--cc-clay\);\n\s*color: var\(--cc-ivory\);\n\}/);
  assert.match(CSS, /body\[data-agent="Claude Code"\]:not\(\.vscode-high-contrast\) #send\.empty \{\n\s*opacity: 1;\n\s*background: var\(--cc-tint\);/);
  assert.match(CSS, /\n#composer \{\n(\s*--[\w-]+: [^\n]+;\n)*\s*--box-mode: var\(--cc-edge, var\(--at-accent\)\);/, 'the focused box\'s edge is the page\'s Claude edge, else the theme\'s accent');
  assert.match(CSS, /\n#composer:focus-within \{\n\s*border-color: var\(--box-mode\);\n\}/);
  assert.match(SHOWN, block('body[data-agent="OpenCode"]:not(.vscode-high-contrast)', [`--oc-blue: ${OC.icon}`, `--oc-deep: ${OC.mid}`, '--cc-edge: var(--oc-blue)'], { line: true }),
    'an OpenCode page\'s edge is the blue of Agent Tower\'s mark');
  assert.match(SHOWN, block('body.vscode-light[data-agent="OpenCode"]', [`--oc-deep: ${OC.deep}`, '--cc-edge: var(--oc-deep)'], { line: true }), 'a deeper blue in a light theme, which reads on a pale page');
  assert.match(CSS, /\nbody\[data-agent="OpenCode"\]:not\(\.vscode-high-contrast\) \.send-btn \{\n\s*background: var\(--oc-deep\);\n\s*color: #ffffff;\n\}/);
  assert.match(CSS, /\nbody\[data-agent="OpenCode"\]:not\(\.vscode-high-contrast\) #send\.empty \{\n\s*opacity: 1;\n\s*background: var\(--cc-tint\);/);
  assert.match(SHOWN, block('body.vscode-high-contrast[data-agent="OpenCode"] #stop', [`--oc-deep: ${OC.mid}`, 'background: var(--oc-deep)'], { line: true }));
  assert.match(SHOWN, block('body[data-agent="OpenCode"]:not(.vscode-high-contrast) .tool.tl.state-running:not(.waiting, .asking)::before', [`background: ${OC.icon}`], { line: true }));
  assert.match(SHOWN, block('body[data-agent="OpenCode"] #status.working', [`--st-dots: ${OC.icon}`], { line: true, end: true }));
  assert.doesNotMatch(CSS, /body\[data-look="codex"\][^{]*(\.send-btn|#stop) \{/, 'a Codex page keeps its own button');
});

test("an empty page of every agent lists three of the latest conversations in place of its line, each with only how long ago at its right, with now and Needs input as the Claude Code panel writes them", () => {
  const at = PAGE.indexOf('function paintRecent(items) {');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.match(PAGE, /const RECENT_SHOWN = 3;/);
  assert.match(body, /const rows = items\.slice\(0, RECENT_SHOWN\);/);
  assert.match(body, /if \(box\.parentElement\) box\.parentElement\.classList\.toggle\('has-recent', rows\.length > 0\);/);
  assert.match(body, /const when = ago \|\| \(it\.at \? stamp\(it\.at\) : ''\);/, 'the Claude Code panel says now');
  assert.match(body, /const meta = el\('span', 'recent-meta', it\.waiting === true \? '' : when\);/, 'Needs input in place of how long ago, and no agent\'s name');
  assert.doesNotMatch(body, /LOOK === 'panel'|just now/, 'on every page');
  assert.match(CSS, /\n#welcome \.welcome-words\.has-recent > p \{\n\s*display: none;\n\}/);
});

test("a message waiting in the queue on every agent's page, Codex's own queue too, is a shade darker, its fill over the page, and says Queued level with its first line", () => {
  assert.match(CSS, /\nbody:not\(\.vscode-high-contrast\):not\(\[data-off~="userMessageEdge"\]\) #queued \.msg\.user\.queued-msg:not\(\.peer, \.supervisor\) \{\n\s*--own-bg: color-mix\(in srgb, var\(--own\) 18%, var\(--page-bg\)\);\n\}/);
  assert.match(CSS, /\nbody\.vscode-light:not\(\[data-off~="userMessageEdge"\]\) #queued \.msg\.user\.queued-msg:not\(\.peer, \.supervisor\) \{\n\s*--own-bg: color-mix\(in srgb, var\(--own\) 12%, var\(--page-bg\)\);\n\}/);
  assert.match(CSS, /\nbody #queued \.msg\.user\.queued-msg:not\(\.peer\) > \.queued-state \{\n\s*top: 8px;\n\s*right: 12px;\n\s*line-height: 18px;\n\}/);
  assert.doesNotMatch(CSS, /\[data-look="panel"\][^{]*#queued/, 'not only for the other pages');
  /* Codex's queue is drawn in the same place and the same boxes, Queued beside the box as on the other pages. */
  assert.match(PAGE, /const row = relayed \|\| el\('div', 'msg user queued-msg'\);\n\s*row\.dataset\.queue = it\.id;/);
  assert.match(PAGE, /row\.append\(box, el\('span', 'queued-state', W\.label\), acts\);/);
});

test("a running call on every agent's page has no word and Run in background is link-coloured words at the row's end; only on a Claude Code page is the dot orange", () => {
  assert.match(PAGE, /else if \(item\.state === 'running'\) entry\.state\.textContent = '';/);
  assert.doesNotMatch(PAGE, /item\.state === 'running' && LOOK === 'panel'/, 'a Codex page\'s too');
  assert.match(CSS, /\nbody \.tool-head \.tool-act\.tool-bg \{\n\s*order: 9;\n\s*padding: 0 4px;\n\s*font-size: 12px;\n\s*color: var\(--vscode-textLink-foreground\);\n\s*border: none;\n\}/);
  assert.match(SHOWN, block('body[data-agent="Claude Code"]:not(.vscode-high-contrast) .tool.tl.state-running:not(.waiting, .asking)::before',
    [`background: ${CC.icon}`, `box-shadow: 0 0 0 2.5px rgb(from ${CC.icon} r g b / 0.35)`], { line: true }));
});

test("a command's box on every agent's page parts the command from its output with a line, and your next message starts 37px under an open box", () => {
  assert.match(CSS, /\nbody \.tool\.cc-shell \.tool-row \+ \.tool-row \{\n\s*padding-top: 4px;\n\s*border-top: 1px solid var\(--at-box-border\);\n\}/);
  assert.match(CSS, /\nbody \.tool\.tl\.open \+ \.msg\.user,\nbody \.tool\.tl\.open \+ \[hidden\] \+ \.msg\.user,\nbody \.tool\.tl\.open \+ \[hidden\] \+ \[hidden\] \+ \.msg\.user \{\n\s*margin-top: 32px;\n\}/, 'with the row\'s own 5px, past an answered request');
});
