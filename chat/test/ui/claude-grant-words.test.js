// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the second answer of a Claude Code request card says about what it allows, as the Claude Code panel's new look
 * says it (media/claude-grant-words.js, media/chat.js allowLabel and putGrant, media/claude-grant-names.css): what a
 * screen reader hears after the answer, the rules and folders in full where the answer's words do not name them so;
 * more than two rules one by one, "a, b, c, and d", in place of "a and N more"; and a switch to a mode other than Edit
 * automatically or normal mode, alone, not named.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const GW = require(path.join(ROOT, 'media', 'claude-grant-words.js'));
const RN = require(path.join(ROOT, 'media', 'claude-rule-name.js'));
const M = require(path.join(REPO, 'src', 'engines', 'claude', 'mapper.js'));
const P = require(path.join(ROOT, 'media', 'chat.js'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-grant-names.css'), 'utf8');
const KEYS = 'Left or Right arrow changes where this is saved';

const bash = (c) => ({ toolName: 'Bash', ruleContent: c });
/* A can_use_tool request for Bash whose program suggests `rules` (each a command) for this project and `dirs`. */
const asking = (rules, dirs = [], mode = '') => M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'x' }, tool_use_id: 'toolu_fake_0002',
  permission_suggestions: [
    ...(rules.length ? [{ type: 'addRules', rules: rules.map(bash), behavior: 'allow', destination: 'localSettings' }] : []),
    ...(dirs.length ? [{ type: 'addDirectories', directories: dirs, destination: 'localSettings' }] : []),
    ...(mode ? [{ type: 'setMode', mode, destination: 'session' }] : []),
  ] });
const FIVE = ['mkdir -p notes/q/a00', 'touch notes/q/a01', 'touch notes/q/a02', 'touch notes/q/a03', 'touch notes/q/a04'];

test('the read-out names each rule and folder in full where the answer shortens a name or has more than two rules', () => {
  /* A rule and a folder: the folder is shortened to its last two names. */
  assert.equal(GW.readOut(["Bash(echo 'ab«U+202E»cd' > bidi.txt)"], ['/w/projects/one-cc'], 'Bash'),
    `${KEYS}. Rules and folders, 2 in all: (1) "echo 'ab«U+202E»cd' > bidi.txt" (2) "/w/projects/one-cc"`);
  /* One short rule says it all. */
  assert.equal(GW.readOut(['Bash(ls -la)'], [], 'Bash'), KEYS);
  /* Two short ones too. */
  assert.equal(GW.readOut(['Bash(ls)', 'Bash(pwd)'], [], 'Bash'), KEYS);
  /* Three are named in full whatever their length. */
  assert.equal(GW.readOut(FIVE.slice(0, 3).map((c) => `Bash(${c})`), [], 'Bash'),
    `${KEYS}. Rules and folders, 3 in all: (1) "mkdir -p notes/q/a00" (2) "touch notes/q/a01" (3) "touch notes/q/a02"`);
  /* A rule of more than 20 characters is shortened on the answer. */
  assert.equal(GW.readOut(['Bash(python3 -m pytest tests/unit)'], [], 'Bash'), `${KEYS}. Rules and folders, 1 in all: (1) "python3 -m pytest tests/unit"`);
  /* So is a command prefix, which the answer shows without its ":*". */
  assert.equal(GW.readOut(['Bash(npm test:*)'], [], 'Bash'), `${KEYS}. Rules and folders, 1 in all: (1) "npm test:*"`);
  /* A whole folder for Read is in the panel's own words, a web site of WebFetch's too, and every web search. */
  assert.match(GW.readOut(['Read(//w/notes/**)'], [], 'Read'), /1 in all: \(1\) "\/\/w\/notes\/\*\*"$/);
  assert.match(GW.readOut(['WebFetch(domain:example.com)'], [], 'WebFetch'), /1 in all: \(1\) "domain:example.com"$/);
  assert.match(GW.readOut(['WebSearch'], [], 'WebSearch'), /1 in all: \(1\) "WebSearch"$/);
  /* A rule on a whole MCP tool is "this tool". */
  assert.match(GW.readOut(['mcp__notes__list_items'], [], 'mcp__notes__list_items'), /1 in all: \(1\) "mcp__notes__list_items"$/);
  /* A site of Chrome's is no reason by itself. */
  assert.equal(GW.readOut(['ClaudeInChromeDomain(x.org)'], [], 'ClaudeInChromeDomain'), KEYS);
});

test('a folder rule is read after the others, and the words in the quotes are written as the panel writes them', () => {
  assert.equal(GW.readOut(['Read(//w/a/**)', 'Bash(ls)', 'Bash(pwd)'], [], 'Bash'), `${KEYS}. Rules and folders, 3 in all: (1) "ls" (2) "pwd" (3) "//w/a/**"`);
  /* A line break is "(new line)", blank lines are left out, a number in brackets is "(number N)", a character that does
     not show «U+XXXX», a quote escaped by the JSON string. */
  assert.equal(GW.quoted('printf "a\\n" (1)\n\n  \nnext\u0007'), JSON.stringify('printf "a\\n" (number 1) (new line) next«U+0007»'));
  assert.equal(GW.quoted('one\uff082 3\uff09'), JSON.stringify('one(number 2 3)'));
  /* A tab and an emoji's joiner show. */
  assert.equal(GW.marked('a\tb\u{1F469}\u200D\u{1F4BB}'), 'a\tb\u{1F469}\u200D\u{1F4BB}');
  assert.equal(GW.marked('x\u200By'), 'x«U+200B»y');
  /* More than 900 characters keep the first 600 and the last 300. */
  const long = `${'a'.repeat(700)}${'b'.repeat(400)}`;
  assert.equal(GW.quoted(long), JSON.stringify(`${'a'.repeat(600)} (200 characters left out) ${'b'.repeat(300)}`));
});

test('a folder is shortened to its last two names with its separator after it', () => {
  assert.equal(GW.folderLabel('/w/projects/one'), '…/projects/one/');
  assert.equal(GW.folderLabel('/w/one'), '/w/one/');
  assert.equal(GW.folderLabel('C:\\Users\\dev\\ws'), '…\\dev\\ws\\');
  assert.equal(GW.folderLabel('/a-very-long-folder-name-that-goes-on/x'), '/a-very-long-fold…ame-that-goes-on/x/');
  assert.equal(GW.folderLabel(`/w/${'p'.repeat(40)}/${'q'.repeat(70)}`), `…/${'p'.repeat(16)}…${'p'.repeat(16)}/${'q'.repeat(32)}…${'q'.repeat(32)}/`);
});

test('more than two short plain rules are named one by one, a folder rule last', () => {
  const name = (t, c) => RN.ruleName(t, c);
  const five = GW.namesOf(FIVE.map((c) => `Bash(${c})`), name);
  assert.equal(five.map((x) => `${x.lead || ''}${x.t}${x.comma ? ',' : ''}${x.after}`).join(''),
    'mkdir -p notes/q/a00, touch notes/q/a01, touch notes/q/a02, touch notes/q/a03, and touch notes/q/a04');
  const three = GW.namesOf(['Bash(ls)', 'Bash(pwd)', 'Bash(id)'], name);
  assert.equal(three.map((x) => `${x.t}${x.comma ? ',' : ''}${x.after}`).join(''), 'ls, pwd, and id');
  const folders = GW.namesOf(['Read(//w/a/**)', 'Bash(ls)', 'Read(//w/b/**)', 'Bash(pwd)'], name);
  assert.equal(folders.map((x) => `${x.lead || ''}${x.t}${x.comma ? ',' : ''}${x.after}`).join(''), 'ls, pwd, and reading from /w/a/** and /w/b/**');
  /* Two are "a and b", not named so; nine are too many; a long one, one with ", " or " and ", or another script, are not plain. */
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)'], name), null);
  assert.equal(GW.namesOf(Array.from({ length: 9 }, (_, i) => `Bash(ls ${i})`), name), null);
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)', `Bash(${'x'.repeat(31)})`], name), null);
  assert.ok(GW.namesOf(['Bash(ls)', 'Bash(pwd)', `Bash(${'x'.repeat(30)})`], name));
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)', 'Bash(echo a, b)'], name), null);
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)', 'Bash(cat this and that)'], name), null);
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)', 'Bash(echo é)'], name), null);
  assert.equal(GW.namesOf(['Bash(ls)', 'Bash(pwd)', 'WebSearch'], name), null);
});

test('the answer of more than two rules has the names before the count, the count marked and its others for a tooltip', () => {
  const grant = P.allowLabel(asking(FIVE), 'Claude Code', 'localSettings');
  const names = grant.parts.find((p) => p.k === 'names');
  assert.ok(names, 'the rules one by one');
  assert.deepEqual(grant.parts.filter((p) => p.grants === 'count').map((p) => p.t), ['mkdir -p notes/q/a00', ' and ', '4 more']);
  assert.equal(grant.parts.find((p) => p.t === '4 more').title, FIVE.slice(1).map((c) => `• ${c}`).join('\n'));
  assert.equal(grant.parts.find((p) => p.t === '4 more').k, 'n', '"4 more" stays the piece of its own the page draws as perm-count');
  assert.ok(grant.parts.indexOf(names) < grant.parts.findIndex((p) => p.grants === 'count'), 'the names come first');
  assert.deepEqual(grant.parts.filter((p) => !p.k && !p.grants).map((p) => p.t), ['Yes, allow ', ' for ']);
  assert.equal(grant.readOut, `${KEYS}. Rules and folders, 5 in all: ${FIVE.map((c, i) => `(${i + 1}) "${c}"`).join(' ')}`);
  /* Two rules keep their words, with nothing marked. */
  const two = P.allowLabel(asking(FIVE.slice(0, 2)), 'Claude Code', 'localSettings');
  assert.equal(two.parts.some((p) => p.k === 'names' || p.grants), false);
  assert.equal(two.readOut, KEYS);
  /* A folder too: the folder is read out in full. */
  const dir = P.allowLabel(asking(['ls'], ['/w/projects/one']), 'Claude Code', 'localSettings');
  assert.equal(dir.readOut, `${KEYS}. Rules and folders, 2 in all: (1) "ls" (2) "/w/projects/one"`);
  /* A page other than Claude Code's says what it always said. */
  assert.equal((P.allowLabel(asking(FIVE), 'OpenCode', '') || {}).readOut, undefined);
});

test('a Read rule on a whole folder is named by its folder after "reading from", the rule in full for a tooltip', () => {
  const read = (rules, dest = 'session') => M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Read', input: { file_path: '/w/out/note.txt' }, tool_use_id: 'toolu_fake_0006',
    permission_suggestions: [{ type: 'addRules', rules, behavior: 'allow', destination: dest }] });
  const one = P.allowLabel(read([{ toolName: 'Read', ruleContent: '//w/out/**' }]), 'Claude Code', 'session');
  assert.deepEqual(one.parts.slice(0, 3), [{ t: 'Yes, allow ' }, { t: 'reading from ' }, { t: '/w/out/**', k: 'b', title: '//w/out/**' }]);
  const two = P.allowLabel(read([bash('ls /w/out'), { toolName: 'Read', ruleContent: '//w/out/**' }], 'localSettings'), 'Claude Code', 'localSettings');
  assert.equal(two.parts.map((p) => p.t).join(''), 'Yes, allow ls /w/out and reading from /w/out/** for this project (just you)');
  const both = P.allowLabel(read([{ toolName: 'Read', ruleContent: '//w/a/**' }, { toolName: 'Read', ruleContent: '//w/b/**' }]), 'Claude Code', 'session');
  assert.equal(both.parts.map((p) => p.t).join(''), 'Yes, allow reading from /w/a/** and /w/b/** for this session', 'once for folders named one after the other');
  /* A folder with a character that does not show is no folder rule to the panel: the rule as it is. */
  assert.equal(GW.folderName('Read(//w/x<U+2066>y/**)'), '');
  assert.equal(GW.folderName('Read(//w/x/*.txt)'), '');
  assert.equal(GW.folderName(`Read(//${'a'.repeat(80)}/**)`), `/${'a'.repeat(27)} … ${'a'.repeat(19)}/**`);
});

test('a switch to one mode alone is named only for Edit automatically and normal mode', () => {
  assert.deepEqual(P.allowLabel(asking([], [], 'plan'), 'Claude Code', ''), { text: "Yes, and don't ask again", title: '' });
  assert.deepEqual(P.allowLabel(asking([], [], 'bypassPermissions'), 'Claude Code', ''), { text: "Yes, and don't ask again", title: '' });
  assert.equal(P.allowLabel(asking([], [], 'default'), 'Claude Code', '').text, 'Yes, return to normal mode');
  assert.equal(P.allowLabel(asking([], [], 'acceptEdits'), 'Claude Code', '').text, 'Yes, allow all edits and deletes this session');
  /* With rules the mode is not named at all. */
  assert.match(P.allowLabel(asking(['ls'], [], 'plan'), 'Claude Code', 'localSettings').text, /^Yes, allow Bash\(ls\) for this project/);
});

test('the engine names a Read rule on a whole folder after the other rules', () => {
  const a = M.allowSessionOf([{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: '//w/x/**' }, bash('ls'), bash('pwd')], behavior: 'allow', destination: 'session' }]);
  assert.equal(a.label, 'Bash(ls) and 2 more for this session');
  const b = M.allowSessionOf([{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: '//w/x/**' }, bash('ls')], behavior: 'allow', destination: 'session' }]);
  assert.equal(b.label, 'Bash(ls) and Read(//w/x/**) for this session');
  /* A folder with a character that does not show is no folder rule to the panel, and keeps its place. */
  const c = M.allowSessionOf([{ type: 'addRules', rules: [{ toolName: 'Read', ruleContent: '//w/x\u2066y/**' }, bash('ls')], behavior: 'allow', destination: 'session' }]);
  assert.equal(c.label, 'Read(//w/x\u2066y/**) and Bash(ls) for this session');
});

test('the page puts the read-out on the answer and shows the names while they take five lines at most', () => {
  assert.match(PAGE, /b\.setAttribute\('aria-description', grant\.readOut \|\| PLACE_KEYS\)/);
  assert.match(PAGE, /if \(p\.k === 'names'\) return typeof namesNode === 'function' \? namesNode\(p\.items\) : document\.createTextNode\(''\);/);
  assert.match(PAGE, /if \(typeof namesFit === 'function'\) namesFit\(entry\);/);
  assert.match(PAGE, /s\.dataset\.grants = p\.grants;/);
  assert.match(PAGE, /b\.clientHeight > 5 \* line/);
  assert.match(PAGE, /card\.scrollHeight - card\.clientHeight > 1/);
  assert.match(PAGE, /new ResizeObserver\(fit\)/);
  assert.match(PAGE, /entry\.decide\[1\]\.removeAttribute\('data-names-rules'\); put\(entry\.decide\[1\], words\);/);
  assert.match(CSS, /button\[data-decision\]:not\(\[data-names-rules\]\) > \.perm-words > \[data-grants="names"\],\s*\n\s*body[^{]*button\[data-decision\]\[data-names-rules\] > \.perm-words > \[data-grants~="count"\] \{\s*display: none;/);
  assert.match(CSS, /\.perm-listed \{\s*white-space: nowrap;/);
  assert.ok(at('claude-grant-words.js') > at('claude-grant-shown.js') && at('claude-grant-words.js') < at('chat.js'));
  assert.ok(at('claude-grant-names.css') > at('claude-look.css'));
});

test('the new files hold no character that does not show', () => {
  for (const f of ['claude-grant-words.js', 'claude-grant-names.css']) {
    const text = fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
    assert.doesNotMatch(text, /[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/, f);
  }
});
