// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters of a command on a Claude Code or OpenCode request card that do not show as what they are
 * (media/command-odd.js), drawn each in a box of their own in the command's box (media/command-lines.js,
 * media/command-odd.css), their line not split into steps, and the card's words on them, "The command has unusual
 * characters.", for a screen reader alone but while the page is read out, as the Claude Code panel's new look does.
 * The characters here are written by their code points, so that none of them is in this file as it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at, ORDER } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const O = require(path.join(ROOT, 'media', 'command-odd.js'));
const LINES = path.join(ROOT, 'media', 'command-lines.js');
const C = require(LINES);
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'command-odd.css'), 'utf8');
const PAGE = chatText.script();
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const RULES = rulesOf(CSS);
const P = 'body[data-look="panel"]';
const BOX = `body[data-agent] .permission:not(.settled) .perm-what.mono`;
const WORDS = `body[data-agent] .permission:not(.settled):not(.folded) > .cmd-caution:has(+ .perm-what.mono:not([hidden]))`;
const READ = `body.vscode-using-screen-reader[data-agent] .permission:not(.settled):not(.folded) > .cmd-caution:has(+ .perm-what.mono:not([hidden]))`;

const c = (...cps) => String.fromCodePoint(...cps);
/* The odd runs of `line` as the text in them, by code points. */
const odd = (line, most) => O.oddRanges(line, most).map(([a, b]) => [...line.slice(a, b)].map((ch) => ch.codePointAt(0).toString(16)).join(' '));

/* ---------- which characters are odd ---------- */

test('a character that draws nothing or changes the text around it is odd in a word of plain ASCII, a tab is not', () => {
  for (const cp of [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0xad, 0x34f, 0x61c, 0x202a, 0x202e, 0x2066, 0x2069, 0x2060, 0xfeff,
    0x3164, 0x115f, 0xfe0f, 0xe0041, 0xe0100, 0x1b, 0x07, 0x00, 0x7f, 0x85, 0x9b, 0x0b, 0x0c, 0x0d, 0x2028, 0x2029]) {
    assert.deepEqual(odd(`echo ab${c(cp)}cd && ls`), [cp.toString(16)], `U+${cp.toString(16)}`);
  }
  assert.deepEqual(odd('echo a\tb && ls'), []);
  assert.deepEqual(odd(`echo a${c(0x200b, 0x200c, 0x202e)}b`), ['200b 200c 202e'], 'side by side, they are one run');
  assert.deepEqual(odd(`echo a${c(0x200b)}b c${c(0x200b)}d`), ['200b', '200b']);
  /* A carriage return before a line feed is odd too, as is any line break but the line feed the lines are split at. */
  assert.deepEqual(odd('echo done\r'), ['d']);
});

test('one the script around it uses is not odd, but in a word with plain ASCII in it only an emoji sequence keeps it', () => {
  const kept = {
    'a Persian word with a non-joiner': c(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645),
    'a Devanagari word with a joiner': c(0x915, 0x94d, 0x200d, 0x937),
    'Thai words parted by a zero width space': c(0xe2a, 0xe27, 0xe31, 0xe2a, 0xe14, 0xe35, 0x200b, 0xe04, 0xe23, 0xe31, 0xe1a),
    'a family emoji': c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467),
    'an emoji with a skin tone and a joiner': c(0x1f44d, 0x1f3fd, 0x200d, 0x1f525),
    'a red heart': c(0x2764, 0xfe0f),
    'a keycap': c(0x31, 0xfe0f, 0x20e3),
    'the flag of England': c(0x1f3f4, 0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f),
    'a right-to-left mark at the end of a Hebrew word': `${c(0x5d0, 0x5d1, 0x200f)} ${c(0x5d2)}`,
    'a combining grapheme joiner between marks': c(0x3b1, 0x301, 0x34f, 0x308),
  };
  for (const [what, text] of Object.entries(kept)) assert.deepEqual(odd(`echo ${text} && ls`), [], what);
  /* The same characters out of their place. */
  assert.deepEqual(odd(`echo ${c(0x4f60, 0x200b, 0x597d)}`), ['200b'], 'a zero width space between Chinese words');
  assert.deepEqual(odd(`echo ${c(0x1f3f4, 0xe0075, 0xe0073, 0xe0074, 0xe0078, 0xe007f)}`), ['e0075 e0073 e0074 e0078 e007f'], 'tags that spell no flag of the three');
  assert.deepEqual(odd(`echo a${c(0x915, 0x200d, 0x937)}`), ['200d'], 'a joiner in a word with plain ASCII in it');
  assert.deepEqual(odd(`echo a${c(0x200f)}b`), ['200f'], 'a direction mark on a line with no right-to-left letters');
  assert.deepEqual(odd(`echo ab${c(0x1f468, 0x200d, 0x1f469)}`), [], 'an emoji sequence keeps its joiner in a word of ASCII too');
});

test('a blank beside text, half of a surrogate pair alone and an escape that names a hidden character are odd', () => {
  assert.deepEqual(odd(`echo a${c(0x2800)}b`), ['2800']);
  assert.deepEqual(odd(`echo ${c(0x2800)} b`), [], 'between spaces a braille blank is a blank');
  assert.deepEqual(odd(`echo ${c(0x2801, 0x2800, 0x2802)}`), [], 'and among braille');
  assert.deepEqual(odd(`echo a${String.fromCharCode(0xd800)}b`), ['d800']);
  assert.deepEqual(odd(`echo a${String.fromCharCode(0xdc00)}`), ['dc00']);
  const named = (hex) => `${c(0xab)}U+${hex}${c(0xbb)}`;
  assert.deepEqual(O.oddRanges(`echo ${named('200B')} x`), [[5, 13]], 'an escape as a card writes a hidden character');
  assert.deepEqual(O.oddRanges(`echo ${named('0041')} x`), [], 'one naming a letter');
  assert.deepEqual(O.oddRanges("printf '\\u202E' | od -c"), [[8, 14]], 'a direction mark escaped in the command\'s own words');
  assert.deepEqual(O.oddRanges("printf '\\u0041\\u202e'"), [], 'a letter escaped, or a mark in small letters');
});

test('a letter that only looks like a Latin one is not odd, nor is text in any script, nor a space of another width', () => {
  assert.deepEqual(odd(`echo c${c(0x430)}t && grep ${c(0x435, 0x43e)}`), []);
  assert.deepEqual(odd(`git commit -m "${c(0x4fee, 0x590d)} caf${c(0xe9)} ${c(0x2026)} ${c(0x201c)}x${c(0x201d)}"`), []);
  assert.deepEqual(odd(`echo a${c(0xa0)}b${c(0x2003)}c${c(0x3000)}d`), []);
  assert.equal(O.hasOdd('ls -la && grep --line-number foo-bar file.txt'), false);
});

test('a line past LOOKED_AT is odd from where its rest has more than plain ASCII, and past MOST runs the rest is one', () => {
  assert.equal(O.LOOKED_AT, 2000);
  assert.equal(O.MOST, 20);
  const head = 'x'.repeat(2100);
  assert.deepEqual(O.oddRanges(`${head}${c(0xe9)}`), [[1993, 2101]], 'from 7 before the end of what is looked at');
  assert.deepEqual(O.oddRanges(`${head}\\u0041`), [[1993, 2106]], 'an escape in the rest');
  assert.deepEqual(O.oddRanges(head), []);
  /* A run that reaches past the cut takes the rest from its start. */
  const near = `${'x'.repeat(1995)}${c(0x200b)}${'y'.repeat(100)}${c(0xe9)}`;
  assert.deepEqual(O.oddRanges(near), [[1993, near.length]]);
  /* Not inside a surrogate pair: the cut steps back over the first half of one. */
  const pair = `${'x'.repeat(1992)}${c(0x1f600)}${'y'.repeat(50)}${c(0xe9)}`;
  assert.deepEqual(O.oddRanges(pair), [[1992, pair.length]]);
  const many = Array.from({ length: 25 }, (_, i) => `w${i}${c(0x200b)}`).join(' ');
  const runs = O.oddRanges(many);
  assert.equal(runs.length, 21);
  assert.deepEqual(runs[20], [O.oddRanges(many, 25)[20][0], many.length], 'the twenty-first runs to the end');
  assert.deepEqual(O.oddRanges(many, 0), [[O.oddRanges(many)[0][0], many.length]]);
  assert.equal(O.hasOdd(`${'ok\n'.repeat(300)}x${c(0x200b)}`), true, 'any line counts');
});

/* ---------- the lines of the box ---------- */

const shape = (parts) => parts.map((p) => (p.word !== undefined ? `w:${p.word}` : p.odd !== undefined ? `o:${[...p.odd].map((ch) => ch.codePointAt(0).toString(16)).join(' ')}` : p.step !== undefined ? `s${p.step}` : p.text));

test('a line with an odd character in it is not split into steps, and the text around the character keeps its words', () => {
  const line = `cd notes && grep --line-number a${c(0x200b)}b file-one.txt | sort --reverse`;
  const [l] = C.lineParts(line);
  assert.equal(l.chain, false);
  assert.deepEqual(shape(l.parts), ['cd notes && grep ', 'w:--line-number', ' a', 'o:200b', 'b ', 'w:file-one.txt', ' | sort ', 'w:--reverse']);
  /* Another line of the same command keeps its steps. */
  const two = C.lineParts(`cd a && make\necho ${c(0x202e)}x && ls`);
  assert.deepEqual(two.map((x) => x.chain), [true, false]);
  /* Past the first SHAPED_LINES lines, all from the first odd character on is one run and the rest is plain. */
  const late = C.lineParts(`${'ok\n'.repeat(C.SHAPED_LINES)}a-b ${c(0x200b)} c-d ${c(0x200c)} e`)[C.SHAPED_LINES];
  assert.deepEqual(shape(late.parts), ['a-b ', `o:200b 20 63 2d 64 20 200c 20 65`]);
  assert.equal(C.oddParts('plain && line', true), null);
});

/* A document of elements enough for command-lines.js filling a box on a card. */
function page() {
  class Text { constructor(t) { this.data = String(t); this.parentNode = null; } get textContent() { return this.data; } }
  class El {
    constructor(doc, tag) { this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = new Map(); this.dataset = {}; this.className = ''; this.parentNode = null; }
    get classList() { return { contains: (k) => this.className.split(' ').includes(k) }; }
    get children() { return this.childNodes.filter((n) => n instanceof El); }
    get firstChild() { return this.childNodes[0] || null; }
    get previousElementSibling() { const s = this.parentNode ? this.parentNode.children : []; const i = s.indexOf(this); return i > 0 ? s[i - 1] : null; }
    append(...nodes) { for (const n of nodes) { n.parentNode = this; this.childNodes.push(n); } }
    before(n) { const list = this.parentNode.childNodes; n.parentNode = this.parentNode; list.splice(list.indexOf(this), 0, n); }
    replaceChildren(...nodes) { for (const n of this.childNodes) n.parentNode = null; this.childNodes = []; this.append(...nodes); }
    remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    toggleAttribute(k, force) { const on = force === undefined ? !this.attrs.has(k) : !!force; if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(t) { this.replaceChildren(new Text(t)); }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
    get clientWidth() { return 300; }
    get scrollWidth() { return 300; }
  }
  const doc = { createElement: (tag) => new El(doc, tag), createTextNode: (t) => new Text(t) };
  doc.documentElement = new El(doc, 'html');
  doc.body = new El(doc, 'body');
  doc.documentElement.append(doc.body);
  doc.defaultView = {};
  const classes = new Set();
  Object.defineProperty(doc.body, 'classList', { value: { contains: (k) => classes.has(k), add: (k) => classes.add(k), remove: (k) => classes.delete(k) } });
  const card = doc.createElement('div');
  card.className = 'permission';
  doc.body.append(card);
  const box = doc.createElement('div');
  box.className = 'perm-what mono';
  card.append(doc.createElement('div'), box);
  return { doc, card, box, classes };
}
const fresh = () => { delete require.cache[require.resolve(LINES)]; return require(LINES); };

test('the box draws each odd run in a box of its own, and the card says so before it, until the command has none', () => {
  const M = fresh();
  const { card, box } = page();
  const command = `echo a${c(0x200b)}b && ls`;
  M.fill(box, command);
  const [line] = box.children;
  assert.equal(line.className, 'cmd-line', 'no steps');
  const mark = line.children.find((n) => n.className === 'cmd-odd');
  assert.ok(mark, 'the odd character in a box of its own');
  assert.equal(mark.textContent, c(0x200b));
  assert.equal(mark.dataset.odd, '');
  assert.equal(line.textContent, command, 'the line\'s text as it is');
  const words = box.previousElementSibling;
  assert.equal(words.className, 'cmd-caution');
  assert.equal(words.textContent, 'The command has unusual characters.');
  assert.equal(words.textContent, M.UNUSUAL);
  assert.equal(words.dataset.caution, '');
  /* Painting the card again leaves the words as they are. */
  M.fill(box, command);
  assert.equal(card.children.filter((n) => n.className === 'cmd-caution').length, 1);
  assert.equal(box.previousElementSibling, words);
  /* A command without odd characters takes them away. */
  M.fill(box, 'echo plain && ls');
  assert.equal(card.children.filter((n) => n.className === 'cmd-caution').length, 0);
  assert.equal(box.children[0].className, 'cmd-line cmd-chain');
});

test('while the page is read out the box holds the command as it is, and the card keeps its words', () => {
  const M = fresh();
  const { box, classes } = page();
  classes.add('vscode-using-screen-reader');
  const command = `echo a${c(0x202e)}b`;
  M.fill(box, command);
  assert.equal(box.children.length, 0);
  assert.equal(box.textContent, command);
  assert.equal(box.previousElementSibling.className, 'cmd-caution');
});

/* ---------- the command as a card shows it ---------- */

/* The escape a card writes for code point `cp`. */
const code = (cp) => `\u{ab}U+${cp.toString(16).toUpperCase().padStart(4, '0')}\u{bb}`;

test('a card writes a direction mark, a zero width character and a control character as «U+XXXX», each where it is', () => {
  const command = `printf 'ab${c(0x202e)}cd' && echo al${c(0x200b)}pha && printf '${c(0x1b)}[31mred${c(0x07)}'`;
  assert.equal(O.visible(command), `printf 'ab${code(0x202e)}cd' && echo al${code(0x200b)}pha && printf '${code(0x1b)}[31mred${code(0x07)}'`);
  for (const cp of [0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
    assert.equal(O.visible(`ab${c(cp)}cd`), `ab${code(cp)}cd`, cp.toString(16));
  }
  for (const cp of [0x00, 0x01, 0x08, 0x0b, 0x0c, 0x0d, 0x1b, 0x1f, 0x7f, 0x85, 0x9b, 0xad, 0x200b, 0x200c, 0x200d, 0x2060, 0x2028, 0x2029, 0xfeff, 0xe0041]) {
    assert.equal(O.visible(`echo a${c(cp)}b`), `echo a${code(cp)}b`, cp.toString(16));
  }
  /* A direction mark is written where the line has right-to-left letters too, as the panel writes one anywhere. */
  assert.equal(O.visible(`echo ${c(0x5e9, 0x5dc, 0x200f, 0x5d5)}`), `echo ${c(0x5e9, 0x5dc)}${code(0x200f)}${c(0x5d5)}`);
  /* Each line on its own, the line feeds kept; a carriage return before one is written. */
  assert.equal(O.visible(`a${c(0x200b)}\nb\r\nc`), `a${code(0x200b)}\nb${code(0x0d)}\nc`);
  /* What the box then marks: each escape a run of its own, and the card's words on them. */
  assert.deepEqual(O.oddRanges(O.visible(command)).length, 4);
  assert.equal(O.hasOdd(O.visible(`echo a${c(0x200b)}b`)), true);
});

test('a card keeps a tab, a letter and the characters a script or an emoji uses where they are', () => {
  for (const s of ['echo plain && ls -la', 'a\tb\nc', 'echo caf\u00e9 \u00a0x', `echo ${c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)}`,
    `echo ${c(0x0645, 0x200c, 0x0646)}`, `echo ${c(0x2764, 0xfe0f)}`, `echo ${c(0x0e01, 0x200b, 0x0e02)}`, 'echo \u00abU+200B\u00bb', '']) {
    assert.equal(O.visible(s), s, [...s].map((ch) => ch.codePointAt(0).toString(16)).join(' '));
  }
  assert.equal(O.visible(null), '');
  assert.equal(O.visible(undefined), '');
});

test('a Codex, OpenCode or Antigravity page writes a command\'s hidden characters by their code wherever it shows the command; a Claude Code page leaves them as they are', () => {
  const line = PAGE.split('\n').find((l) => /^\s*const commandShown = /.test(l));
  assert.ok(line, 'chat.js has the one place that writes them');
  const commandShown = (agent) => new Function('AGENT', 'window', `${line.trim()}\nreturn commandShown;`)(agent, { CommandOdd: O });
  const command = `printf 'ab${c(0x202e)}cd' && echo al${c(0x200b)}pha && printf '${c(0x1b)}[31mred${c(0x07)}'`;
  for (const agent of ['Codex', 'OpenCode', 'Antigravity']) assert.equal(commandShown(agent)(command), O.visible(command), agent);
  assert.equal(commandShown('Claude Code')(command), command, 'as the Claude Code panel shows a call\'s command and its card\'s zero width and control characters');
  /* The card, the shell call's row and its hover, its input's box (shownInput, which the box, its fold and its one-row
     test take), and an answered request's line all go through it. */
  assert.match(PAGE, /window\.CommandLines\.fill\(entry\.what, commandShown\(inFolder\(lines\.what\)\)\);/);
  assert.match(PAGE, /put\(entry\.summary, \(ccShell \? commandShown : String\)\(parts \? parts\.name \+ parts\.rest : said\)\);/);
  assert.match(PAGE, /const tip = \(ccShell \? commandShown : String\)\(item\.summary \|\| ''\);/);
  assert.match(PAGE, /entry\.inputText = P\.inputText\(raw\);\n(?:\s*\/\*.*\*\/\n)?\s*if \(entry\.item && P\.isShell\(entry\.item\.name\)\) entry\.inputText = commandShown\(entry\.inputText\);/);
  assert.match(PAGE, /if \(decided && req\.command\) Object\.assign\(lines, \{ summary: commandShown\(lines\.summary\), detail: commandShown\(lines\.detail\) \}\);/);
  /* A Codex page writes a shell call's row and its input's box itself (codex-timeline.js), from the same line. */
  const timeline = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(timeline, /const line = commandShown\(ran\);\n\s*entry\.inputRaw = item\.input;\n\s*entry\.inputText = line;/);
  assert.match(timeline, /if \(entry\.name\.textContent === 'Shell' && entry\.summary\.textContent !== line\) \{ entry\.summary\.textContent = line; entry\.summary\.title = line; \}/);
  assert.match(timeline, /return odd \? odd\.visible\(text\) : String\(text == null \? '' : text\);/);
  /* So does a command automatic review declined, on its row (paintAutoDeclined). */
  assert.match(timeline, /const words = AUTO_DECLINED \+ commandShown\(auto\.command\);/);
  /* A subagent's step that is a shell call, wherever its words show: its card's last step, its list of steps, the
     agent map's Now line and its list row. */
  const stepLine = PAGE.split('\n').find((l) => /^\s*const stepShown = /.test(l));
  assert.ok(stepLine, 'chat.js has the one place that writes a step\'s words');
  const stepShown = (agent) => new Function('AGENT', 'window', 'P', `${line.trim()}\n${stepLine.trim()}\nreturn stepShown;`)(agent, { CommandOdd: O }, { isShell: (n) => /^(bash|shell)$/i.test(String(n || '')) });
  const shell = { kind: 'tool', name: 'bash' }, read = { kind: 'tool', name: 'read' };
  for (const agent of ['Codex', 'OpenCode', 'Antigravity']) {
    assert.equal(stepShown(agent)(shell, `bash ${command}`), `bash ${O.visible(command)}`, agent);
    assert.equal(stepShown(agent)(read, command), command, `${agent}: a step that is not a shell call`);
  }
  assert.equal(stepShown('Claude Code')(shell, command), command, 'a Claude Code page as the panel shows it');
  assert.match(PAGE, /el\('span', 'tool-summary', stepShown\(e, e\.summary \|\| ''\)\)/);
  assert.match(PAGE, /c\.last\.textContent = stepShown\(\(child\.entries \|\| \[\]\)\[\(child\.entries \|\| \[\]\)\.length - 1\], child\.last \|\| ''\);/);
  assert.match(PAGE, /return \[String\(last\.name \|\| 'tool'\), stepShown\(last, String\(last\.summary \|\| ''\)\)\]\.filter\(Boolean\)\.join\(' · '\);/);
  assert.match(PAGE, /el\('span', 'map-sub-step', stepShown\(latest, child\.last\)\)/);
});

/* ---------- the style ---------- */

test('an odd character has a hairline in the editor\'s colour for such characters, set in, with rounded corners and 2px sides', () => {
  assert.deepEqual(of(RULES, `${BOX} .cmd-odd`), { outline: '1px solid var(--cc-odd-character-border)', 'outline-offset': '-1px', 'border-radius': '2px', 'padding-inline': '2px' });
  const tokens = of(RULES, P);
  assert.equal(tokens['--cc-odd-character-border'], 'var(--vscode-editorUnicodeHighlight-border, var(--cc-warning-accent))');
  assert.equal(tokens['--cc-warning-accent'], '#e5a54b');
});

test('the card\'s words are for a screen reader alone, and show as a caution while the page is read out', () => {
  assert.deepEqual(of(RULES, '.cmd-caution'), { display: 'none' }, 'nowhere but before a command\'s box that shows on a card not folded');
  /* A folded card shows its title alone (chat.css), and nothing here shows the words on one. */
  assert.deepEqual(RULES.filter((r) => /cmd-caution/.test(r.selector) && r.selector !== '.cmd-caution' && !/\.permission:not\(\.settled\):not\(\.folded\) > \.cmd-caution/.test(r.selector)).map((r) => r.selector), []);
  assert.deepEqual(of(RULES, WORDS), { display: 'block', position: 'absolute', overflow: 'hidden', 'clip-path': 'inset(50%)', 'white-space': 'nowrap',
    border: '0', width: '1px', height: '1px', margin: '-1px', padding: '0' });
  const shown = of(RULES, READ);
  for (const [k, v] of Object.entries({ position: 'relative', overflow: 'visible', 'clip-path': 'none', 'white-space': 'normal', width: 'auto', height: 'auto',
    margin: '4px 0', padding: '4px 8px 4px calc(var(--cc-icon) + 12px)', border: '1px solid var(--cc-warning-border)', 'border-radius': '8px',
    background: 'var(--cc-warning-fill)', color: 'var(--cc-ink-read)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)' })) assert.equal(shown[k], v, k);
  const sign = of(RULES, `${READ}::before`);
  assert.deepEqual(sign, { content: "''", position: 'absolute', left: '7px', width: 'var(--cc-icon)', height: '1lh', background: 'var(--cc-warning-mark)', mask: 'var(--cc-sign-warning) center / contain no-repeat' });
  assert.match(CSS, /@media \(forced-colors: active\) \{\s*body\.vscode-using-screen-reader[^{]*::before \{\s*forced-color-adjust: none;\s*background: CanvasText;/);
  /* The warning colours of each kind of theme, as the panel's. */
  const tokens = of(RULES, P);
  assert.equal(tokens['--cc-warning-mark'], '#e1c08d');
  assert.equal(tokens['--cc-warning-fill'], 'color-mix(in srgb, var(--cc-warning-accent) 10%, transparent)');
  assert.equal(tokens['--cc-warning-border'], 'color-mix(in srgb, var(--cc-warning-mark) 48%, transparent)');
  assert.equal(tokens['--cc-icon'], 'clamp(16px, round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px)');
  assert.deepEqual(of(RULES, 'body.vscode-light[data-look="panel"]'), { '--cc-warning-mark': '#a87a00', '--cc-warning-fill': 'oklch(from var(--at-raised) calc(l - .03) .03 80)', '--cc-warning-border': 'color-mix(in srgb, var(--cc-warning-mark) 85%, transparent)' });
  assert.deepEqual(of(RULES, 'body.vscode-high-contrast[data-look="panel"]'), { '--cc-warning-fill': 'transparent', '--cc-warning-border': 'var(--cc-warning-mark)' });
  assert.deepEqual(of(RULES, 'body.vscode-high-contrast-light[data-look="panel"]'), { '--cc-warning-mark': '#8a6408' });
});

test('the rules reach every page, including a Codex page\'s request card and shell call, and the sheet and the script load where they are used', () => {
  assert.deepEqual(RULES.filter((r) => r.selector !== '.cmd-caution' && !/^body(\.[\w-]+)*(\[data-look="panel"\]|\[data-agent\] \.permission[:. ]|\[data-look="codex"\] \.permission$)/.test(r.selector)).map((r) => r.selector),
    ['body[data-look="codex"] .tool.cc-shell'], 'except the odd characters\' edge on a Codex page\'s shell call');
  assert.equal(at('command-odd.css'), at('command-lines.css') + 1, 'right after the sheet of the box it marks');
  assert.equal(at('command-odd.js'), at('command-lines.js') - 1, 'right before the script that uses it');
  assert.equal(ORDER.filter((f) => f === 'command-odd.js' || f === 'command-odd.css').length, 2);
  const line = PAGE.split('\n').find((l) => /window\.CommandLines\.fill\(entry\.what, commandShown\(inFolder\(lines\.what\)\)\);/.test(l));
  assert.ok(line, 'chat.js fills the box with the command, its hidden characters written by their code');
  assert.match(line, /if \(lines\.mono && window\.CommandLines\)/);
  /* The card's words are heard as the rest of the card: the log the cards are in is the page's live region. */
  assert.match(PANEL, /<main id="log" aria-live="polite">/);
});

test('the files hold no character that would not show', () => {
  for (const f of ['media/command-odd.js', 'media/command-odd.css', 'media/command-lines.js', 'test/ui/command-odd.test.js']) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.deepEqual([...text].filter((ch) => ch !== '\n' && (O.hidden(ch.codePointAt(0)) || /[\u{d800}-\u{dfff}]/u.test(ch))).map((ch) => ch.codePointAt(0)), [], f);
  }
});
