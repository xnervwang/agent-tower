// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The word at the end of a Claude Code call's row, and what the row's box says, when something other than the user's
 * answer ended the call. The Claude Code panel's new look picks these words from what the program reports about the
 * call (media/claude-end-words.js, media/claude-refusal-words.js, media/claude-extras.js blockOf, wired in
 * media/chat.js; the engine's fields carried by src/ui/view-model.js):
 *  - Blocked, Not run, Withheld and Stopped from the engine's `endWord`;
 *  - the exit code on PowerShell and TaskOutput rows too; for a Bash command whose output is only its exit code, how
 *    it ended (Killed · exit 137 and the like); Stopped for a command the user's stop killed; nothing for a result
 *    that is only words for the model;
 *  - Failed or Tests failed for a Bash command whose call succeeded but which the program reports as failed, and the
 *    program's words for its exit code in place of No output;
 *  - in the box, a sentence naming what turned the call down (Deny rule, Hook, Don't ask mode, Claude Code, Auto mode,
 *    Safety check, Privacy check), with the program's own words folded under it where the sentence replaces them, and
 *    under a call auto mode refused, the permission rule that would let it run.
 * None of it on a Codex or an OpenCode page. The ids and words are made up, shaped as Claude Code 2.1.352 gives them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CEW = require('../../media/claude-end-words.js');
const RW = require('../../media/claude-refusal-words.js');
const X = require('../../media/claude-extras.js');
const EW = require('../../media/claude-ended-words.js');
const EFAIL = require('../../media/claude-edit-failure.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');
const files = require('../../src/ui/page-files');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const tool = (over) => ({ kind: 'tool', state: 'error', name: 'Bash', input: '{"command":"ls"}', result: 'x', ...over });

function pageLine(has) {
  const line = PAGE.split('\n').find((l) => l.includes(has));
  assert.ok(line, `chat.js has ${has}`);
  return line.trim();
}
/* Runs the line of chat.js that starts with `start`, a const declaration, as a page of `agent` would, with `names`
   giving the page's other variables, and returns that const's value. */
function pageValue(start, agent, names = {}) {
  const line = pageLine(start);
  const keys = ['AGENT', 'window', ...Object.keys(names)];
  return new Function(...keys, `${line}\nreturn ${start.replace(/^const /, '').replace(/ =.*$/, '')};`)(agent, { ClaudeEndWords: CEW, ClaudeRefusalWords: RW }, ...Object.values(names));
}

test('a call ended by something other than the user\'s answer shows the engine\'s word: Blocked styled as auto mode\'s, and Not run, Withheld and Stopped styled as a declined call\'s', () => {
  assert.deepEqual(['Blocked', 'Not run', 'Withheld', 'Stopped'].map((w) => CEW.heldWord(tool({ endWord: w }))),
    [{ word: 'Blocked', declined: false }, { word: 'Not run', declined: true }, { word: 'Withheld', declined: true }, { word: 'Stopped', declined: true }]);
  assert.equal(CEW.heldWord(tool({ endWord: 'Blocked', outcome: 'declined' })), null, 'not one the user declined');
  assert.equal(CEW.heldWord(tool({ endWord: 'Blocked', state: 'done' })), null, 'nor one that did not fail');
  assert.equal(CEW.heldWord(tool({ endWord: 'Gone' })), null, 'nor a word the engine does not give');
  assert.equal(CEW.heldWord(tool({ endWord: 'Blocked', name: 'AskUserQuestion' })), null, 'nor a question, which has its own kind of row');
  const held = (agent, item) => pageValue('const held = CEW', agent, { CEW: pageValue('const CEW = AGENT', agent), blocked: null, declined: null, killedByStop: false, item });
  assert.deepEqual(['Claude Code', 'OpenCode', 'Codex'].map((a) => held(a, tool({ endWord: 'Blocked' }))), [{ word: 'Blocked', declined: false }, null, null], 'on a Claude Code page only');
  assert.deepEqual(pageValue('const held = CEW', 'Claude Code', { CEW, blocked: null, declined: null, killedByStop: true, item: tool({}) }), { word: 'Stopped', declined: true },
    'a command the user\'s stop killed says Stopped');
  assert.match(PAGE, /else if \(blocked\) entry\.state\.textContent = 'Blocked';\n\s*else if \(held\) entry\.state\.textContent = held\.word;/, 'after auto mode\'s Blocked');
  assert.match(PAGE, /entry\.state\.classList\.toggle\('ef-word', !!failedWord\);\n\s*\/\*[^*]*\*\/\n\s*if \(held\) entry\.state\.classList\.remove\('ef-word'\);/, 'and not as Failed');
  assert.match(PAGE, /if \(held && held\.declined\) entry\.state\.classList\.add\('declined'\);/);
  assert.match(PAGE, /if \(held && held\.word === 'Blocked'\) entry\.el\.classList\.add\('auto-blocked'\);/, 'Blocked in auto mode\'s pill and dot');
  assert.match(PAGE, /const ended = !!P\.outcomeOf\(AGENT, it\) \|\| \(typeof CEW !== 'undefined' && !!CEW && !!CEW\.heldWord\(it\)\);/, 'its result not drawn in a failing command\'s style');
});

test('a failed PowerShell or TaskOutput says its exit code from its first line, else Failed; none where its result is only words for the model', () => {
  assert.deepEqual(['Bash', 'PowerShell', 'TaskOutput', 'Read'].map((n) => CEW.leadCode(n, 'Exit code 1\nx')), [1, 1, 1, null]);
  const failed = (over) => CEW.shellFailed(tool(over), CEW.leadCode(over.name || 'Bash', over.result), EFAIL.ownError);
  assert.deepEqual([failed({ name: 'PowerShell', result: 'Get-Item: Cannot find path' }), failed({ name: 'TaskOutput', result: 'No task found with ID: b7' })], ['Failed', 'Failed']);
  const ONLY = 'Note: run it again with --verbose.';
  assert.equal(CEW.muted(tool({ result: ONLY, forClaudeParts: [ONLY] })), true);
  assert.equal(CEW.muted(tool({ result: `Exit code 1\n${ONLY}`, forClaudeParts: [ONLY] })), false);
  assert.equal(failed({ result: ONLY, forClaudeParts: [ONLY] }), '', 'nothing for a result that is only words for the model');
  const lead = (item) => pageValue('const lead = CEW', 'Claude Code', { CEW, given: null, item });
  assert.deepEqual([lead(tool({ name: 'PowerShell', result: 'Exit code 2\nx' })), lead(tool({ result: `Exit code 2\n${ONLY}`.replace('Exit code 2\n', ''), forClaudeParts: [ONLY] }))], [2, null]);
  assert.equal(pageValue('const lead = CEW', 'OpenCode', { CEW: null, given: null, item: tool({ name: 'PowerShell', result: 'Exit code 2\nx' }) }), null, 'not on an OpenCode page');
  assert.match(PAGE, /const shown = killedByStop \? null : code != null && given == null && CEW \? lead : code != null \? code : lead;/, 'a PowerShell\'s code, which the page reads nowhere else');
});

test('a Bash command whose output is only its exit code says how it ended, and one the user\'s stop killed says Stopped', () => {
  const word = (code, result, command = 'make', over = {}) => CEW.exitWord(tool({ result, ...over }), code, command);
  assert.deepEqual([137, 139, 143, 144].map((c) => word(c, `Exit code ${c}`).word), ['Killed \u00b7 exit 137', 'Crashed \u00b7 exit 139', 'Terminated \u00b7 exit 143', 'Terminated \u00b7 exit 144']);
  assert.deepEqual([word(124, 'Exit code 124', 'timeout 30 make'), word(124, 'Exit code 124', 'FOO=1 sudo /usr/bin/gtimeout 5 make'), word(124, 'Exit code 124', 'make')],
    [{ word: 'Timed out \u00b7 exit 124', failed: true }, { word: 'Timed out \u00b7 exit 124', failed: true }, null], '124 only for a command run under timeout');
  assert.equal(word(137, 'Exit code 137\nKilled'), null, 'not where it printed more');
  assert.equal(word(1, 'Exit code 1'), null, 'nor for another code');
  assert.equal(word(137, 'Exit code 137', 'make', { name: 'PowerShell' }), null, 'only a Bash command\'s');
  assert.equal(word(137, 'Exit code 137', 'make', { inputChanged: true }), null, 'not one run with other input');
  assert.equal(word(137, 'Exit code 137', 'make', { rewritten: true }), null, 'nor one whose result a plugin rewrote');
  const NOTE = 'Note: try again.';
  assert.equal(word(137, `Exit code 137\n${NOTE}`, 'make', { forClaudeParts: [NOTE] }).word, 'Killed \u00b7 exit 137', 'the words for the model left out');
  assert.deepEqual(word(137, 'Exit code 137\n[Request interrupted by user for tool use]\npartial output'), { word: 'Stopped', failed: false });
  assert.deepEqual(word(137, 'Exit code 137\n[Request interrupted by user for tool use]', 'make', { name: 'PowerShell' }), { word: 'Stopped', failed: false }, 'any command\'s');
  const exitAs = pageValue('const exitAs = CEW', 'Claude Code', { CEW, lead: 137, item: tool({ result: 'Exit code 137' }), P });
  assert.deepEqual(exitAs, { word: 'Killed \u00b7 exit 137', failed: true });
  assert.match(PAGE, /if \(exitAs && shown != null\) \{ put\(entry\.exit, exitAs\.word\); if \(HD\) HD\.beside\(entry\.lead, exitAs\.word\); \}/, 'in place of "Exit code 137"');
});

test('a Bash command whose call succeeded says Failed or Tests failed when the program reports a failure, and what its exit code means when it printed nothing', () => {
  const done = (over) => tool({ state: 'done', result: '(Bash completed with no output)', ...over });
  assert.deepEqual([CEW.doneWord(done({ runFailure: 'tests' })), CEW.doneWord(done({ runFailure: 'exit' })), CEW.doneWord(done({})), CEW.doneWord(done({ runFailure: 'tests', name: 'PowerShell' }))],
    ['Tests failed', 'Failed', '', '']);
  const quiet = (over, command) => CEW.quietWords(done(over), command);
  assert.deepEqual([quiet({ exitWords: 'No matches found', exitMeaning: 'no_match' }, 'grep -r x src'), quiet({ exitWords: 'Condition is false', exitMeaning: 'condition_false' }, 'test -f x'),
    quiet({ exitWords: 'Files differ' }, 'cd /w && diff a b'), quiet({ exitWords: 'Something else' }, 'x')],
  ['No matches found', 'Condition is false', 'Files differ', '']);
  assert.deepEqual([quiet({ exitWords: 'No matches found', exitMeaning: 'no_match' }, 'grep x a; grep y b'), quiet({ exitWords: 'No matches found', exitMeaning: 'no_match' }, 'cat a | grep -v x'),
    quiet({ exitWords: 'No matches found', exitMeaning: 'no_match' }, 'grep x a || true'), quiet({ exitWords: 'No matches found', exitMeaning: 'no_match', inputChanged: true }, 'grep x a')],
  ['', '', '', ''], 'not for several commands, a grep that turns its matches round, or a command run with other input');
  assert.match(PAGE, /const quietWord = silent && CEW \? CEW\.quietWords\(item, P\.commandOf\(item\.input\)\) : '';/);
  assert.match(PAGE, /else if \(silent && quietWord\) entry\.state\.textContent = quietWord;\n\s*else if \(silent\) entry\.state\.textContent = 'No output';/);
  assert.match(PAGE, /else if \(shellWord\) entry\.state\.textContent = shellWord;\n\s*else if \(ranFailed\) entry\.state\.textContent = ranFailed;/);
  assert.match(PAGE, /if \(ranFailed\) entry\.state\.classList\.add\('ef-word'\);/, 'drawn in a failed call\'s style');
});

test('when the settings, a hook or a mode turned a call down, its box says so in the panel\'s sentence', () => {
  const r = (over, command = 'ls') => RW.refusalOf(tool({ turnedDown: true, ...over }), command);
  const said = (x) => x && [x.text, x.foot || '', x.folds];
  assert.deepEqual(said(r({ refusedBy: 'rule', result: 'Permission to use Bash with command mkdir -p n has been denied.' }, 'mkdir -p n')), ['Deny rule: Matches this command.', '', true]);
  assert.deepEqual(said(r({ refusedBy: 'rule', name: 'Read', result: 'File is in a directory that is denied by your permission settings.' }, null)), ['Deny rule: Matches this path.', '', true]);
  assert.deepEqual(said(r({ refusedBy: 'rule', name: 'Edit', result: 'File is covered by a Read deny rule in your permission settings and cannot be edited.' }, null)), ['Deny rule: A Read rule matches this path.', '', true]);
  assert.deepEqual(said(r({ refusedBy: 'rule', result: 'Denied by a rule of the team.' })), ['Deny rule: Denied by a rule of the team.', '', false], 'another refusal of a rule\'s in its own words');
  assert.deepEqual(said(r({ refusedBy: 'hook', result: 'PreToolUse:Bash hook error: Notes are kept in another folder.' })), ['Hook: Notes are kept in another folder.', 'PreToolUse', true]);
  assert.deepEqual(said(r({ refusedBy: 'hook', name: 'Read', result: 'PreToolUse:Read hook error: [/p/check.sh]: Not this file.' }, null)), ['Hook: Not this file.', 'PreToolUse \u00b7 /p/check.sh', true]);
  const longScript = `/p/${'a'.repeat(80)}.sh`;
  assert.deepEqual(said(r({ refusedBy: 'hook', result: `PreToolUse:Bash hook error: [${longScript}]: No.` })), [`Hook: No.\nPreToolUse \u00b7 ${longScript}`, '', true], 'a long script name in the box');
  assert.deepEqual(said(r({ refusedBy: 'hook', result: 'Blocked by policy.' })), ['Hook: Blocked by policy.', '', false]);
  assert.deepEqual(said(r({ refusedBy: 'dont_ask', result: 'Permission to use Bash has been denied because Claude Code is running in don\'t ask mode.' })), ['Don\u2019t ask mode: This needed approval.', '', true]);
  const PRIVACY = `Permission to use Bash denied by plugin cc-plugin-privacy: This call was refused: it, or a script it names, holds or reads the account's email address or the person's git one beside what looks like a client's identity, or puts the address in a URL. Use a generic client name. If a site needs a real contact, ask the person which to use. To send this address, the person sets it themselves in an environment variable the script reads, or runs the command themselves with \`!\`.`;
  assert.deepEqual(said(r({ refusedBy: 'hook', result: PRIVACY })), [`Privacy check: ${RW.PRIVACY}`, '', true]);
  assert.deepEqual(said(r({ longSleep: true, endWord: 'Not run', turnedDown: false, result: 'Blocked: sleep 600 is not allowed.' })), [`Claude Code: ${RW.LONG_WAIT}`, '', true]);
  assert.deepEqual(said(r({ endWord: 'Not run', checkFailure: 'timed_out', refusedBy: 'auto_mode', result: 'Auto mode could not check this call.' })), ['Auto mode: The check timed out.', '', true]);
  assert.deepEqual(said(r({ removalRisk: 'working_folder', endWord: 'Blocked', result: 'Refused.' })), ['Safety check: This could delete or empty a folder you work in, or one above it. Manual mode asks you first.', '', true]);
  assert.equal(r({ refusedBy: 'rule', turnedDown: false, result: 'Denied.' }), null, 'only where the settings turned it down');
  assert.equal(r({ refusedBy: 'rule', outcome: 'declined', result: 'Denied.' }), null, 'not one the user declined');
  assert.equal(r({ refusedBy: 'rule', rewritten: true, result: 'Denied.' }), null, 'nor one whose result a plugin rewrote');
  assert.equal(r({ refusedBy: 'auto_mode', result: 'Reason: x' }), null, 'auto mode\'s refusal keeps its own box');
  assert.equal(r({ refusedBy: 'rule', result: 'Permission to use Bash with command ls has been denied.\u2026' }), null, 'nor a result cut short');
  const long = r({ refusedBy: 'rule', result: `Permission to use Bash with command ${'x'.repeat(900)} has been denied.` }, 'x'.repeat(900));
  assert.deepEqual([long.folds, long.text], [false, `Deny rule: Permission to use Bash with command ${'x'.repeat(900)} has been denied.`], 'words too long to fold are shown in full after the label');
});

test('a call auto mode refused shows its reason in the panel\'s wording, with the permission rule that would let it run under it', () => {
  const HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
  const RULE = ' To allow this type of action in the future, the user can add a permission rule for Bash to their settings.';
  const item = tool({ refusedBy: 'auto_mode', ruleTool: 'Bash', result: `${HEAD}[Data Exfiltration] Sends the notes to a site.${RULE}` });
  assert.equal(X.blockOf(item), 'Data exfiltration\nSends the notes to a site.', 'the kind of action on a line of its own, the rule\'s sentence left out');
  assert.equal(RW.autoFoot(item), 'To allow it, add a permission rule for Bash.');
  assert.equal(RW.autoFoot({ ...item, ruleTool: undefined }), '', 'only where the engine names the tool');
  assert.equal(RW.autoFoot({ ...item, result: `${HEAD}Sends the notes.` }), '', 'and only where the program\'s result offers the rule');
  assert.equal(X.blockOf(tool({ result: `${HEAD}Blocked by classifier.` })), 'No reason provided');
  assert.equal(X.blockOf(tool({ result: `${HEAD}Deploying is outside the task. If you have other tasks that don't depend on this action, continue working on those.` })),
    'Deploying is outside the task.', 'the program\'s advice after the reason left out where it ends the result too');
  assert.equal(X.blockOf(tool({ autoBlock: '[Destructive Action] Deletes the build.' })), 'Destructive action\nDeletes the build.');
});

test('chat.js puts the sentence in the box on a Claude Code page only', () => {
  assert.equal(pageValue('const RW = AGENT', 'Claude Code'), RW);
  assert.equal(pageValue('const RW = AGENT', 'OpenCode'), null);
  assert.equal(pageValue('const RW = AGENT', 'Codex'), null);
  const item = tool({ turnedDown: true, refusedBy: 'dont_ask', result: 'Permission to use Bash has been denied because Claude Code is running in don\'t ask mode.' });
  const refusal = pageValue('const refusal = RW', 'Claude Code', { RW, blocked: null, declined: null, item, P });
  assert.equal(refusal.text, 'Don\u2019t ask mode: This needed approval.');
  assert.equal(pageValue('const refusal = RW', 'Claude Code', { RW, blocked: null, declined: { label: 'Declined' }, item, P }), null, 'not over the user\'s answer');
  assert.match(PAGE, /: declined \? P\.endedOut\(AGENT, item, declined\) : refusal \? refusal\.text : own && own\.worktree \? own\.worktree\.said : P\.resultShown\(AGENT, item, null\);/);
  assert.match(PAGE, /if \(blocked\) blockedLead\(entry\.outPre\);\n\s*if \(RW\) RW\.paint\(entry, refusal, \{ foot: autoFoot, refill: \(\) => fill\(entry, entry\.item\) \}\);/);
  const list = files.PAGE_FILES || files.pageFiles || files;
  const names = (Array.isArray(list) ? list : Object.values(list).flat()).filter((f) => Array.isArray(f)).map((f) => f[1]);
  assert.ok(names.includes('claude-refusal-words.js') && names.indexOf('claude-refusal-words.js') < names.indexOf('chat.js'), 'the page loads it before chat.js');
  assert.ok(names.includes('claude-refusal-words.css'));
});

/* A text node and an element, enough for paint(). */
function node(tag, cls = '') {
  const n = { nodeType: 1, tag, className: cls, children: [], attrs: {}, hidden: false, listeners: {}, parent: null };
  const kids = () => n.children;
  n.classList = { contains: (c) => n.className.split(' ').includes(c), add: (c) => { if (!n.classList.contains(c)) n.className = `${n.className} ${c}`.trim(); },
    remove: (c) => { n.className = n.className.split(' ').filter((x) => x !== c).join(' '); }, toggle: (c, on) => (on ? n.classList.add(c) : n.classList.remove(c)) };
  Object.defineProperty(n, 'firstChild', { get: () => kids()[0] || null });
  Object.defineProperty(n, 'textContent', { get: () => kids().map((k) => (k.nodeType === 3 ? k.nodeValue : k.textContent)).join(''),
    set: (t) => { n.children = [{ nodeType: 3, nodeValue: String(t) }]; } });
  n.append = (...xs) => { for (const x of xs) { x.parent = n; kids().push(x); } };
  n.insertBefore = (x, ref) => { x.parent = n; const at = ref ? kids().indexOf(ref) : -1; kids().splice(at < 0 ? kids().length : at, 0, x); };
  Object.defineProperty(n, 'parentNode', { get: () => n.parent });
  Object.defineProperty(n, 'nextSibling', { get: () => (n.parent ? n.parent.children[n.parent.children.indexOf(n) + 1] || null : null) });
  n.querySelector = (sel) => kids().find((k) => k.nodeType === 1 && k.classList.contains(sel.replace(':scope > .', ''))) || null;
  n.querySelectorAll = (sel) => kids().filter((k) => k.nodeType === 1 && k.classList.contains(sel.replace(':scope > .', '')));
  n.remove = () => { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); };
  n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
  n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
  n.removeAttribute = (k) => { delete n.attrs[k]; };
  n.addEventListener = (t, fn) => { (n.listeners[t] = n.listeners[t] || []).push(fn); };
  return n;
}

test('the sentence is drawn with its label in bold and a footer line under it; where it folds, a press opens the program\'s words under it', () => {
  const DOC = { createElement: (tag) => node(tag) };
  const pre = node('pre');
  const box = node('div', 'tool-row tool-out');
  const wrap = node('div', 'out-wrap');
  const more = node('div', 'out-foot');
  wrap.append(pre, more);
  box.append(node('div', 'tool-row-label'), wrap);
  const entry = { outBox: box, outPre: pre };
  const item = tool({ turnedDown: true, refusedBy: 'hook', name: 'Read', result: 'PreToolUse:Read hook error: [/p/check.sh]: Not this file.' });
  const r = RW.refusalOf(item, null);
  pre.textContent = r.text;
  let fills = 0;
  const draw = () => { pre.textContent = r.text; RW.paint(entry, r, { doc: DOC, refill: () => { fills++; draw(); } }); };
  draw();
  assert.equal(pre.children[0].className, 'rw-lead');
  assert.equal(pre.children[0].textContent, 'Hook:');
  assert.equal(pre.textContent, 'Hook: Not this file.');
  assert.ok(pre.querySelector(':scope > .rw-chev'), 'an arrow after it');
  assert.equal(pre.getAttribute('aria-expanded'), 'false');
  assert.equal(pre.getAttribute('aria-label'), 'Hook: Not this file. Full text');
  assert.equal(entry.rwSaid.hidden, true);
  assert.equal(entry.rwFoot.textContent, 'PreToolUse \u00b7 /p/check.sh');
  assert.deepEqual(wrap.children.map((c) => c.className), ['rw-folds', 'rw-foot', 'rw-said', 'out-foot'], 'the footer line, then the program\'s words, right after the sentence');
  assert.equal(box.classList.contains('rw-refusal'), true);
  pre.listeners.click[0]({ type: 'click', preventDefault() {}, stopPropagation() {} });
  assert.equal(fills, 1);
  assert.equal(entry.rwSaid.hidden, false, 'pressed, the program\'s words show under it');
  assert.equal(entry.rwSaid.textContent, item.result);
  assert.equal(pre.getAttribute('aria-expanded'), 'true');
  RW.paint(entry, null, { doc: DOC });
  assert.equal(box.classList.contains('rw-refusal'), false, 'a row it no longer applies to has its box back');
  assert.equal(entry.rwSaid.hidden && entry.rwFoot.hidden, true);
  assert.equal(pre.getAttribute('role'), null);
});

test('the view keeps the engine\'s words for a Claude Code call\'s row end, and for no other agent\'s', () => {
  const run = (engine, ev) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'make' }, at: 2 },
    { type: 'toolResult', id: 'c1', content: 'x', isError: true, at: 3, ...ev },
    { type: 'turnEnd', turnId: 't1', at: 4 }], vm.initialState(), 4).items.find((it) => it.kind === 'tool');
  const ev = { endWord: 'Not run', turnedDown: true, longSleep: true, checkFailure: 'timed_out', removalRisk: 'unknown_target', ruleTool: 'Bash', rewritten: true };
  const kept = run('claude', ev);
  assert.deepEqual(Object.keys(ev).map((k) => kept[k]), Object.values(ev));
  assert.deepEqual(Object.keys(ev).map((k) => run('opencode', ev)[k]), Object.keys(ev).map(() => undefined), 'not on an OpenCode conversation');
  assert.equal(run('claude', { endWord: 'Gone' }).endWord, undefined, 'nor a word the engine does not give');
  const ok = run('claude', { isError: false, runFailure: 'tests', exitWords: 'No matches found', exitMeaning: 'no_match' });
  assert.deepEqual([ok.runFailure, ok.exitWords, ok.exitMeaning], ['tests', 'No matches found', 'no_match']);
});

test('the probe stand-in stops a command with the program\'s own words, and the box shows none of them', () => {
  const turn = require('../../../test/vscode/chat/helper/stand-in-turns/cc-probe.js');
  assert.equal(EW.OWN.has(turn.STOPPED), true);
  assert.equal(EW.shown(turn.STOPPED), '');
});
