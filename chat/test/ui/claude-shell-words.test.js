// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a shell call's command in its box on a Claude Code page, as the Claude Code panel's new look writes it
 * (media/claude-shell-words.js, its wiring in media/chat.js, its marks in media/claude-call-parts.css): the characters
 * that turn the direction of the text written as escapes and boxed with the line's other odd characters; the programs
 * of a command of several parts marked, as the panel reads the command, and none in a command of one part, one it
 * cannot read through, a line with odd characters or a long one, or a PowerShell's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SW = require('../../media/claude-shell-words.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-call-parts.css'), 'utf8');
const ch = (cp) => String.fromCharCode(cp);
const RLO = ch(0x202e);
const LRI = ch(0x2066);

/* The panel's reading of these commands, each line's programs as [start, end]; null for one it does not read through. */
const READ = [
  ["printf 'beta-two\\n' > beta.txt && cat beta.txt", [[[0, 6], [34, 37]]]],
  ['echo alpha-one', [[]]],
  ['ls -la | grep foo', [[[0, 2], [9, 13]]]],
  ['FOO=1 make test && echo done', [[[6, 10], [19, 23]]]],
  ['sudo -u root systemctl restart nginx && echo ok', [[[0, 4], [13, 22], [40, 44]]]],
  ['timeout 5 ping -c 1 host || true', [[[0, 7], [10, 14], [28, 32]]]],
  ['xargs -I{} echo {} < list.txt | sort', [[[0, 5], [11, 15], [32, 36]]]],
  ['nice -n 10 make -j4 && nohup ./run &', [[[0, 4], [11, 15], [23, 28], [29, 34]]]],
  ['find . -name "*.js" -exec grep -l foo {} ; | wc -l', [[[0, 4], [26, 30], [45, 47]]]],
  ['if [ -f a ]; then cat a; else echo none; fi', [[[3, 4], [18, 21], [30, 34]]]],
  ['for f in *.txt; do wc -l "$f"; done', [[[19, 21]]]],
  ['x=$(git rev-parse HEAD) && echo $x', [[[4, 7], [27, 31]]]],
  ['echo "$(date) now" && ls', [[[0, 4], [8, 12], [22, 24]]]],
  ['git status\ngit diff', [[[0, 3]], [[0, 3]]]],
  ['cat <<EOF > out.txt\nline one\nEOF\necho after', [[[0, 3]], [], [], [[0, 4]]]],
  ['echo "a && b"', [[]]],
  ['echo hi > /dev/null 2>&1 && echo ok', [[[0, 4], [28, 32]]]],
  ['(cd sub && make) && echo built', [[[1, 3], [11, 15], [20, 24]]]],
  ['echo "unclosed', null],
  ['case $x in a) echo a;; esac', null],
  ['f() { ls; }', null],
  ['ls # note && rm x', [[]]],
  ['echo a \\\n  && echo b', [[[0, 4]], [[5, 9]]]],
];

test('the programs of a command are those the panel reads in it', () => {
  for (const [command, want] of READ) assert.deepEqual(SW.programs(command), want, JSON.stringify(command));
});

test('a command longer than the panel reads through has no program marked', () => {
  assert.equal(SW.programs(`echo "${'x'.repeat(SW.BUDGET + 10)}" && ls`), null);
});

test('a character that turns the direction of the text is written as its escape, and is boxed', () => {
  const lines = SW.pieces(`echo 'ab${RLO}cd' > bidi.txt`);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].map((p) => p.text).join(''), "echo 'ab\\u202Ecd' > bidi.txt", 'no character of it left as it is');
  assert.deepEqual(lines[0].filter((p) => p.odd).map((p) => p.text), ['\\u202E'], 'the escape in a box of its own');
  for (const cp of [0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
    const hex = cp.toString(16).toUpperCase().padStart(4, '0');
    assert.equal(SW.escaped(`a${ch(cp)}b`), `a\\u${hex}b`, hex);
  }
  assert.equal(SW.escaped(`a${ch(0x200b)}b`), `a${ch(0x200b)}b`, 'a zero width space is not one of them');
});

test('a line with odd characters has them boxed and no program marked; a line past LONG neither', () => {
  const odd = SW.pieces(`echo 'ab${RLO}cd' && cat x`);
  assert.ok(odd[0].some((p) => p.odd), 'the escape boxed');
  assert.ok(!odd[0].some((p) => p.program), 'no program on that line');
  const two = SW.pieces(`echo 'ab${RLO}cd'\ncat x`);
  assert.ok(!two[0].some((p) => p.program) && two[1].some((p) => p.program && p.text === 'cat'), 'the other line keeps its program');
  const long = SW.pieces(`echo ${'y'.repeat(SW.LONG)} && cat x`);
  assert.ok(!long[0].some((p) => p.program), 'a long line has none');
  const plain = SW.pieces('ls -la | grep foo');
  assert.deepEqual(plain[0].filter((p) => p.program).map((p) => p.text), ['ls', 'grep']);
  assert.deepEqual(SW.pieces('ls -la | grep foo', false)[0], [{ text: 'ls -la | grep foo' }], 'a PowerShell\'s has none');
  assert.deepEqual(SW.pieces(`x${LRI}y`)[0].map((p) => p.text), ['x', '\\u2066', 'y']);
});

/* Just enough of a document for paint(): elements with attributes, data and children. */
function fakeDoc() {
  const doc = {
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), dataset: {}, children: [], text: '',
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        hasAttribute(k) { return this.attrs.has(k); },
        set textContent(v) { this.text = String(v); this.children = []; },
        get textContent() { return this.children.length ? this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this.text; },
        replaceChildren(...n) { this.children = n; this.text = ''; },
      };
    },
  };
  return doc;
}

test('paint() writes the command in its box once, its programs and odd characters each in a span', () => {
  const pre = fakeDoc().createElement('pre');
  SW.paint(pre, "printf 'x' > a && cat a\necho 'p" + RLO + "q'");
  assert.equal(pre.textContent, "printf 'x' > a && cat a\necho 'p\\u202Eq'");
  const spans = pre.children.filter((c) => typeof c !== 'string');
  assert.deepEqual(spans.map((s) => [s.dataset.part || null, s.hasAttribute('data-odd'), s.textContent]),
    [['program', false, 'printf'], ['program', false, 'cat'], [null, true, '\\u202E']]);
  const first = pre.children;
  SW.paint(pre, "printf 'x' > a && cat a\necho 'p" + RLO + "q'");
  assert.equal(pre.children, first, 'the same command is not written again');
  SW.forget(pre);
  SW.paint(pre, 'echo one');
  assert.deepEqual(pre.children, ['echo one'], 'a command of one part is its words alone');
});

test('chat.js paints a shell call\'s command with ClaudeShellWords on every page, the same on an OpenCode page as on a Claude Code page, and a PowerShell call\'s without marking programs', () => {
  assert.match(PAGE, /const SW = window\.ClaudeShellWords \|\| null;/);
  assert.match(PAGE, /else showOutput\(entry, result\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(SW && shellBox\) SW\.paint\(entry\.inPre, monitorCmd \|\| shownInput\(entry, item\.input\), !!monitorCmd \|\| posixCall\(item\)\);/,
    'after the row writes its input as it is');
  assert.match(PAGE, /const shellBox = ccShell \|\| !!monitorCmd;/);
  /* On a Codex page codex-timeline.js also shows the command without its shell's wrapper and paints it with
     ClaudeShellWords, so the marks stay. */
  const timeline = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(timeline, /entry\.inShown = line;\n\s*const words = typeof window !== 'undefined' \? window\.ClaudeShellWords : null;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(words\) words\.paint\(entry\.inPre, line, line === shellCommand\(item\.input\) \? commandDialect\(item\.input\) !== 'powershell' : true\);\n\s*else entry\.inPre\.textContent = line;/);
  assert.doesNotMatch(timeline, /entry\.inShown = line; entry\.inPre\.textContent = line;/);
});

test('the page loads it after command-odd.js and before chat.js; its marks are the panel\'s', () => {
  assert.ok(at('claude-shell-words.js') > at('command-odd.js') && at('command-odd.js') >= 0);
  assert.ok(at('claude-shell-words.js') < at('chat.js'));
  assert.ok(at('claude-call-parts.css') > at('claude-row-look.css') && at('claude-row-look.css') >= 0);
  const flat = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel) => { const i = flat.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return flat.slice(i, flat.indexOf('}', i)); };
  /* A program's name has the same weight on a Codex page as on a Claude Code page; the rule's :is() is as specific as
     its most specific argument. */
  const prog = rule('body:is([data-agent="Claude Code"], [data-look="codex"]) .tool .tool-in pre [data-part="program"]');
  assert.match(prog, /font-weight: 600;/);
  assert.match(prog, /color: var\(--at-ink-strong\);/);
  const box = rule('body:is([data-agent="Claude Code"], [data-look="codex"]) .tool .tool-in pre [data-odd]');
  for (const d of ['outline: 1px solid var(--cc-odd-character-border);', 'outline-offset: -1px;', 'border-radius: 2px;', 'padding-inline: 2px;']) assert.ok(box.includes(d), d);
});

test('the new files hold no character that turns the direction of the text as it is', () => {
  for (const f of ['claude-shell-words.js', 'claude-monitor-row.js', 'tool-file-row.js', 'claude-call-parts.css']) {
    const src = fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
    assert.ok(!/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(src), f);
  }
});
