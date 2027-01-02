// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code request card has its second answer, the one that allows the call from now on, as the Claude
 * Code panel decides it: only when the program suggests something to keep for the call (permission_suggestions) and
 * does not ask for no such answer (suppress_always_allow_rule, a plugin's request). The program suggests nothing for a
 * long chain of commands, and the panel's card then has Yes, No and the box for other words, numbered 1, 2 and 3. The
 * engine marks such a request (src/engines/claude/mapper.js permissionOf, noAllowSession), the page hides the answer
 * and numbers the others (media/claude-command-edit.js answerKeys), and the window test's stand-in program suggests
 * something unless a turn says it suggests nothing (test/vscode/chat/helper/claude-stand-in.js withSuggestions).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const M = require(path.join(REPO, 'src', 'engines', 'claude', 'mapper.js'));
const E = require(path.join(ROOT, 'media', 'claude-command-edit.js'));
const P = require(path.join(ROOT, 'media', 'chat.js'));
const STAND_IN = require(path.join(REPO, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js'));
const chatText = require('./page-text');
const PAGE = chatText.script();

/* A chain of `n` commands, `mkdir -p` and then `touch`, as one line. */
const chain = (n) => [`mkdir -p notes/q/a00`, ...Array.from({ length: n - 1 }, (_, i) => `&& touch notes/q/a${String(i + 1).padStart(2, '0')}`)].join(' ');
const rule = (ruleContent) => ({ toolName: 'Bash', ruleContent });
/* A can_use_tool request for Bash `command`, with the fields the program gives one, and `extra`. */
const bash = (command, extra = {}) => ({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input: { command, description: 'Make the notes' },
  description: command.slice(0, 50), tool_use_id: 'toolu_fake_0001', ...extra });

test('the program suggests nothing for a long chain, and the request offers no second answer', () => {
  const long = M.permissionOf(bash(chain(23), { decision_reason_type: 'subcommandResults' }));
  assert.equal(long.noAllowSession, true);
  assert.equal('allowSession' in long, false, 'nothing it grants');
  assert.equal('places' in long, false, 'nowhere to keep it');
  assert.equal(long.command, chain(23), 'the command is still asked about');
  assert.equal(M.permissionOf(bash('ls', { permission_suggestions: [] })).noAllowSession, true, 'an empty list is nothing suggested too');
});

test('a short chain and a single command have what they suggest, and their second answer', () => {
  const five = M.permissionOf(bash(chain(5), { decision_reason_type: 'subcommandResults',
    permission_suggestions: [{ type: 'addRules', rules: [rule('mkdir -p notes/q/a00'), ...[1, 2, 3, 4].map((i) => rule(`touch notes/q/a0${i}`))], behavior: 'allow', destination: 'localSettings' }] }));
  assert.equal('noAllowSession' in five, false);
  assert.equal(five.allowSession.label, 'Bash(mkdir -p notes/q/a00) and 4 more for this project (just you)');
  assert.equal(five.places.length, 4, 'with the places it can be kept in');
  const one = M.permissionOf(bash('mkdir -p out', { blocked_path: '/work/notes/out', permission_suggestions: [
    { type: 'addRules', rules: [rule('mkdir -p out')], behavior: 'allow', destination: 'localSettings' },
    { type: 'addDirectories', directories: ['/work/notes'], destination: 'session' },
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }));
  assert.equal('noAllowSession' in one, false);
  assert.equal(one.allowSession.label, 'Bash(mkdir -p out) for this project (just you), and lasting access to /work/notes');
});

test('a request the program asks for no such answer for offers none, whatever it suggests', () => {
  const suggests = { permission_suggestions: [{ type: 'addRules', rules: [rule('ls')], behavior: 'allow', destination: 'localSettings' }] };
  assert.equal(M.offersAllowSession(bash('ls', suggests)), true);
  for (const [extra, why] of [[{ suppress_always_allow_rule: true }, 'suppress_always_allow_rule'], [{ plugin: 'notes-helper' }, 'a plugin\'s request']]) {
    const req = M.permissionOf(bash('ls', { ...suggests, ...extra }));
    assert.equal(req.noAllowSession, true, why);
    assert.equal('allowSession' in req, false, why);
  }
  assert.equal(M.offersAllowSession(bash('ls', { ...suggests, suppress_always_allow_rule: false })), true, 'false asks for nothing');
});

test('a list that names nothing to keep still has the second answer, in the panel\'s words for one it cannot name', () => {
  const req = M.permissionOf(bash('ls', { permission_suggestions: [{ type: 'addRules', rules: [], behavior: 'allow', destination: 'session' }] }));
  assert.equal('noAllowSession' in req, false);
  assert.equal('allowSession' in req, false);
  assert.equal(P.allowLabel(req, 'Claude Code'), null, 'the page keeps its own words');
  assert.match(PAGE, /const CLAUDE_ALWAYS = "Yes, and don't ask again";/);
});

/* ---------- the card's answers ---------- */

/* A card's answers as chat.js makes them: Yes, the second answer and No, numbered 1 to 3, and the box for other words,
   numbered 4. */
function card() {
  const button = (decision, key) => ({ hidden: false, dataset: { decision, key } });
  const number = { textContent: '4' };
  return { decide: [button('allowOnce', '1'), button('allowSession', '2'), button('deny', '3')], denyKey: '4', denyRow: { querySelector: (s) => (s === '.perm-key' ? number : null) }, number };
}
const keys = (c) => ({ second: c.decide[1].hidden ? 'hidden' : 'shown', yes: c.decide[0].dataset.key, no: c.decide[2].dataset.key, box: c.denyKey, boxNumber: c.number.textContent });

test('on a request that offers no second answer, the card has Yes 1, No 2 and the box for other words 3', () => {
  const none = M.permissionOf(bash(chain(23)));
  const c = card();
  assert.equal(E.answerKeys(c, 'req-fake-1', none), true, 'the answer is hidden');
  assert.deepEqual(keys(c), { second: 'hidden', yes: '1', no: '2', box: '3', boxNumber: '3' });
  const some = M.permissionOf(bash('ls', { permission_suggestions: [{ type: 'addRules', rules: [rule('ls')], behavior: 'allow', destination: 'localSettings' }] }));
  const d = card();
  assert.equal(E.answerKeys(d, 'req-fake-2', some), false);
  assert.deepEqual(keys(d), { second: 'shown', yes: '1', no: '3', box: '4', boxNumber: '4' }, 'one that offers it keeps all four');
});

test('the page numbers the answers of every open Claude Code request, and keys 3 and 4 follow the numbers', () => {
  assert.match(PAGE, /if \(CE && !decided\) \{ commandKeys\(entry\);/, 'each time a request card is drawn');
  assert.match(PAGE, /function commandKeys\(entry\) \{\n\s*if \(!CE \|\| !entry\.item \|\| entry\.choiceKey \|\| entry\.rejectsAll \|\| entry\.item\.decision\) return;\n\s*if \(CE\.answerKeys\(entry, entry\.item\.requestId, entry\.item\.request \|\| \{\}\)/);
  assert.match(PAGE, /const pressed = entry && entry\.decide\.find\(\(b\) => b\.dataset\.key === e\.key && !b\.hidden && !b\.disabled\);/, 'a key presses a shown answer of that number');
  assert.match(PAGE, /if \(entry && entry\.denyKey === '3' && \(e\.key === '3' \|\| e\.key === '4'\)\)/, '3 then goes to the box, and 4 answers nothing');
});

/* ---------- the window test's stand-in program ---------- */

test('the stand-in program suggests what the program names for the call unless a turn says it suggests nothing', () => {
  const plain = { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls -la notes' }, tool_use_id: 'toolu_fake_0002' };
  const given = STAND_IN.withSuggestions(plain);
  assert.deepEqual(given.permission_suggestions, [{ type: 'addRules', rules: [rule('ls:*')], behavior: 'allow', destination: 'localSettings' }],
    'a command\'s prefix, kept for this project, for this user');
  assert.equal('noAllowSession' in M.permissionOf(given), false, 'its card keeps the second answer');
  const shown = (x) => P.allowLabel(M.permissionOf(x), 'Claude Code', '').parts.map((q) => q.t).join('');
  assert.equal(shown(given), 'Yes, allow ls * for this project (just you)',
    'which names the rule and where it is kept, as the program\'s requests are answered on the panel');
  const edit = STAND_IN.withSuggestions({ subtype: 'can_use_tool', tool_name: 'Edit', input: { file_path: '/w/a.js', old_string: 'a', new_string: 'b' }, tool_use_id: 'toolu_fake_0004' });
  assert.deepEqual(edit.permission_suggestions, [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }], 'an edit: accepting edits for the session');
  assert.equal(P.allowLabel(M.permissionOf(edit), 'Claude Code', '').text, 'Yes, allow all edits and deletes this session');
  const fetch = STAND_IN.withSuggestions({ subtype: 'can_use_tool', tool_name: 'WebFetch', input: { url: 'https://example.com/guide', prompt: 'x' }, tool_use_id: 'toolu_fake_0005' });
  assert.deepEqual(fetch.permission_suggestions, [{ type: 'addRules', rules: [{ toolName: 'WebFetch', ruleContent: 'domain:example.com' }], behavior: 'allow', destination: 'localSettings' }], 'a fetch: its domain');
  const mcp = STAND_IN.withSuggestions({ subtype: 'can_use_tool', tool_name: 'mcp__tracker__get_issue', input: { id: 'PARSE-15' }, tool_use_id: 'toolu_fake_0006' });
  assert.deepEqual(mcp.permission_suggestions, [{ type: 'addRules', rules: [{ toolName: 'mcp__tracker__get_issue' }], behavior: 'allow', destination: 'localSettings' }], 'another tool: the whole tool');
  for (const x of [given, edit, fetch, mcp]) assert.doesNotMatch(P.allowLabel(M.permissionOf(x), 'Claude Code', '').text, /don't ask again/, 'no default card words the update it cannot name');
  const none = STAND_IN.withSuggestions({ ...plain, permission_suggestions: null });
  assert.equal('permission_suggestions' in none, false, 'null leaves the field out, as the program does');
  assert.equal(M.permissionOf(none).noAllowSession, true);
  const own = [{ type: 'addRules', rules: [rule('ls')], behavior: 'allow', destination: 'localSettings' }];
  assert.equal(STAND_IN.withSuggestions({ ...plain, permission_suggestions: own }).permission_suggestions, own, 'a turn\'s own list is sent as it is');
  assert.deepEqual(STAND_IN.withSuggestions({ subtype: 'initialize' }), { subtype: 'initialize' }, 'other requests are left alone');
});

test('the stand-in program sends its questions without permission suggestions, as the real one does', () => {
  const ask = { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [] }, tool_use_id: 'toolu_fake_0003' };
  const given = STAND_IN.withSuggestions(ask);
  assert.equal('permission_suggestions' in given, false, 'no permission_suggestions field');
  assert.equal(M.grantOffer(given), null, 'so that its question card has no second answer');
  const own = STAND_IN.withSuggestions({ ...ask, permission_suggestions: STAND_IN.UNNAMED });
  assert.equal(own.permission_suggestions, STAND_IN.UNNAMED, 'a turn\'s own list is sent as it is');
  assert.notEqual(M.grantOffer(own), null, 'its card has the second answer');
});
