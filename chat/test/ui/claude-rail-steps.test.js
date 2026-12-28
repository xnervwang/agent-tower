// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line down a turn's steps on a Claude Code page, as the Claude Code panel's new look draws its rail:
 *
 *   - a reply's one-line text that remarks on the call after it is a step (media/chat.js markLines, `remark-step`):
 *     a grey dot in the middle of its words' first line under its time line, its words where a call's are, on the line
 *     joined to the calls after it; on the other pages it stays a reply;
 *   - a notice or a message folded to one line between two steps (the end of a background task, a subagent's report)
 *     is no step, and the line runs on past it (`through`); not where no step comes after it, nor before the turn's
 *     first step, nor past a wake-up's line or a compaction;
 *   - the line is the panel's rail ink, the text's colour 12% of the way from nothing (the theme's contrast border in a
 *     high contrast theme), a token of its own, so that the page's hairlines keep theirs;
 *   - Focus view's folded row of a run with a call refused (by auto mode, a hook or a rule of the settings), declined
 *     or stopped and none failed says how many were blocked and has the panel's warning dot.
 *
 * The page's markLines is cut out of media/chat.js and run over a stand-in log; the style rules are read from the
 * sheets. Ids and words are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const CEW = require('../../media/claude-end-words.js');
const { el } = require('./codex-fake-page');
const { logRows } = require('./log-rows');
const { rulesOf, of } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const R = rulesOf(chatText.style());
const sheet = (name) => rulesOf(fs.readFileSync(path.join(ROOT, 'media', name), 'utf8'));

/* markLines run on its own over a log of `rows` on the page of `agent`, `remarks` the rows remarkRows picks; each
   row's place on its turn's line (data-steps), '' for none. */
function stepsOf(rows, { agent = 'Claude Code', remarks = [] } = {}) {
  const from = PAGE.indexOf('  function markLines() {');
  const body = PAGE.slice(from, PAGE.indexOf('\n  }\n', from) + 4);
  const statusEl = el('div', '');
  statusEl.hidden = true;
  const queuedEl = el('div', '');
  const log = el('main', '');
  log.root = true;
  log.append(...rows, statusEl, queuedEl);
  for (const r of log.children) {
    r.hasAttribute = (k) => Object.prototype.hasOwnProperty.call(r.attrs, k);
    r.toggleAttribute = (k, on) => { if (on) r.attrs[k] = ''; else delete r.attrs[k]; return !!on; };
  }
  const document = { body: el('body', '') };
  new Function('document', 'log', 'earlierEl', 'statusEl', 'queuedEl', 'AGENT', 'P', 'cardRows', 'remarkRows', 'LB',
    `const LOOK = 'panel';\n${body}\nreturn markLines;`)(document, log, null, statusEl, queuedEl, agent, P, new WeakMap(), () => new Set(remarks), logRows(log))();
  return rows.map((r) => r.dataset.steps || '');
}
const user = () => el('div', 'msg user');
const call = () => el('div', 'tool tl');
const reply = () => el('div', 'msg reply tl');
const fold = () => el('div', 'focus-line tl');
const notice = () => el('div', 'notice level-info sys-line');
const folded = (kind) => { const n = el('div', 'msg user line-msg'); n.dataset.line = kind; return n; };

test("on a Claude Code page a reply's text that remarks on the call after it is a step, on the line joined to the calls", () => {
  const said = reply();
  assert.deepEqual(stepsOf([user(), said, call(), call(), reply()], { remarks: [said] }), ['', 'first', 'mid', 'last', ''], 'before two calls');
  assert.equal(said.classList.contains('remark-step'), true, 'marked a remark step');
  assert.equal(said.classList.contains('remark'), false, "not the old look's remark");
  const again = reply();
  assert.deepEqual(stepsOf([user(), call(), again, call(), reply()], { remarks: [again] }), ['', 'first', 'mid', 'last', ''], 'between two calls');
  const inFocus = reply();
  assert.deepEqual(stepsOf([user(), fold(), inFocus, fold(), reply()], { remarks: [inFocus] }), ['', 'first', 'mid', 'last', ''], "between Focus view's folded rows");
  const words = reply();
  assert.deepEqual(stepsOf([user(), words, call()]), ['', '', ''], 'a reply remarkRows does not pick stays a reply, and the call alone has no line');
  assert.equal(words.classList.contains('remark-step'), false);
});

test("on the other pages a reply's text stays a reply, a call after it or not", () => {
  for (const agent of ['OpenCode', 'Codex']) {
    const said = reply();
    assert.deepEqual(stepsOf([user(), said, call(), call()], { agent, remarks: [said] }), ['', '', 'first', 'last'], agent);
    assert.equal(said.classList.contains('remark-step'), false, agent);
  }
});

test("remarkRows reads Focus view's folded row as the first call of its run, so that a remark before it is one there too", () => {
  const fn = PAGE.slice(PAGE.indexOf('  function remarkRows('), PAGE.indexOf('  function markLines('));
  assert.match(fn, /if \(n\.classList\.contains\('focus-line'\)\) \{\n\s*let x = LB\.next\(n\);\n\s*while \(x && !\(x\.dataset\.id && nodes\.has\(x\.dataset\.id\)\)\) x = LB\.next\(x\);\n\s*if \(x\) n = x;/,
    'the first row of an entry after the folded row, its run\'s first call');
  assert.match(PAGE, /const remarks = AGENT === 'Claude Code' \? remarkRows\(shown\) : new Set\(\);/, 'on a Claude Code page alone');
});

test('on a Claude Code page the line runs past a notice or a folded message between two steps', () => {
  const n = notice();
  assert.deepEqual(stepsOf([user(), call(), n, call(), reply()]), ['', 'first', 'through', 'last', ''], "a background task's end between two calls");
  const report = folded('subagent');
  assert.deepEqual(stepsOf([user(), call(), report, call(), reply()]), ['', 'first', 'through', 'last', ''], "a subagent's report");
  assert.deepEqual(stepsOf([user(), call(), folded('message'), notice(), call()]), ['', 'first', 'through', 'through', 'last'], 'two in a row');
  assert.deepEqual(stepsOf([user(), fold(), notice(), fold(), reply()]), ['', 'first', 'through', 'last', ''], "between Focus view's folded rows");
  const said = reply();
  assert.deepEqual(stepsOf([user(), call(), notice(), said, call()], { remarks: [said] }), ['', 'first', 'through', 'mid', 'last'], 'on to a remark');
});

test('it does not run past one with no step on either side, nor past a wake-up, a compaction or your message', () => {
  assert.deepEqual(stepsOf([user(), call(), notice(), reply()]), ['', '', '', ''], 'a reply after it ends the steps: the call alone has no line');
  assert.deepEqual(stepsOf([user(), notice(), call(), call()]), ['', '', 'first', 'last'], 'before the turn\'s first step');
  assert.deepEqual(stepsOf([user(), call(), folded('wake'), call()]), ['', '', '', ''], "a wake-up's line begins a turn");
  assert.deepEqual(stepsOf([user(), call(), el('div', 'notice compaction'), call()]), ['', '', '', ''], 'a compaction');
  assert.deepEqual(stepsOf([user(), call(), user(), call()]), ['', '', '', ''], 'your message');
  assert.deepEqual(stepsOf([user(), call(), el('div', 'notice level-error turn-error tl'), call()]), ['', 'first', 'mid', 'last'], 'a failed reply is a step itself');
});

test('on the other pages a notice between two calls still ends the line', () => {
  for (const agent of ['OpenCode', 'Codex']) assert.deepEqual(stepsOf([user(), call(), notice(), call()], { agent }), ['', '', '', ''], agent);
});

test("a remark step is drawn as a narration is: its words where a call's are, its dot in the middle of their first line under the time line", () => {
  const N = 'body .msg.reply.tl.narration';
  const S = 'body .msg.reply.tl.remark-step';
  for (const [n, s] of [[N, S], [`body[data-agent="Claude Code"] .msg.user + .msg.reply.tl.narration`, `body[data-agent="Claude Code"] .msg.user + .msg.reply.tl.remark-step`],
    [`${N}::before`, `${S}::before`], [`body.vscode-light ${N.slice(5)}::before`, `body.vscode-light ${S.slice(5)}::before`],
    [`body.vscode-high-contrast ${N.slice(5)}::before`, `body.vscode-high-contrast ${S.slice(5)}::before`],
    [`${N}[data-steps]::after`, `${S}[data-steps]::after`], [`${N}[data-steps="first"]::after`, `${S}[data-steps="first"]::after`],
    [`${N}[data-steps="mid"]::after`, `${S}[data-steps="mid"]::after`], [`${N}[data-steps="last"]::after`, `${S}[data-steps="last"]::after`]]) {
    assert.ok(Object.keys(of(R, s)).length > 0, `a rule for ${s}`);
    assert.deepEqual(of(R, s), of(R, n), `${s} as ${n}`);
  }
  assert.equal(of(R, `${S}::before`).display, 'block', 'a dot');
  assert.equal(of(R, S)['padding-left'], '20px', "its words in the calls' column");
  /* Its time line stays over its words, as over any reply's: the rules of a reply's time line leave out only the old
     look's remark. */
  const tail = sheet('claude-reply-tail.css');
  assert.ok(Object.keys(of(tail, 'body[data-look="panel"] .msg.reply.tl.tl:not(.remark) > .meta')).length > 0);
  assert.ok(!/remark-step/.test(fs.readFileSync(path.join(ROOT, 'media', 'claude-time-line.css'), 'utf8')), 'and no rule moves it onto its words\' line');
});

test("the line is the panel's rail ink on a Claude Code page, a token of its own; the hairlines keep theirs", () => {
  const C = sheet('claude-chat.css');
  assert.equal(of(C, 'body[data-agent="Claude Code"]')['--step-rail'], 'color-mix(in srgb, var(--cc-primary) 12%, transparent)', "the text's colour 12% of the way from nothing");
  assert.equal(of(C, 'body.vscode-high-contrast[data-agent="Claude Code"]')['--step-rail'], 'var(--vscode-contrastBorder)', "the contrast border in a high contrast theme");
  const look = sheet('claude-look.css');
  assert.equal(of(look, 'body[data-look="panel"]')['--at-hairline'], 'color-mix(in srgb, var(--cc-primary) 11%, transparent)', 'the hairline is not the rail');
  assert.equal(of(C, 'body[data-look="panel"]')['--line'], 'var(--at-hairline)', 'nor are the lines that read --line');
  assert.equal(of(R, '.tl::after').background, 'var(--step-rail, var(--line))', 'the line of a first or last step');
  assert.match(of(R, 'body .tl[data-steps="mid"]::after').background, /^linear-gradient\(var\(--step-rail, var\(--line\)\) .*, var\(--step-rail, var\(--line\)\) 0\)$/, 'of a step between two');
  for (const sel of ['body[data-agent="Claude Code"] :is(.tool:not(.subagent), .question.settled).tl[data-steps="mid"]::after',
    'body[data-agent="Claude Code"] :is(.tool:not(.subagent), .question.settled).tl[data-steps="mid"] > .meta::after'])
    assert.equal(of(C, sel).background, 'var(--step-rail, var(--line))', sel);
  assert.equal(of(sheet('claude-focus-agents.css'), 'body[data-agent="Claude Code"] #log .focus-sub[data-steps="through"]::after').background, 'var(--step-rail, var(--line))', "past Focus view's rows of the subagents");
  for (const name of ['codex-chat.css', 'opencode-chat.css', 'antigravity-chat.css']) {
    const css = fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
    assert.ok(!/--step-rail\s*:/.test(css), `${name} gives its page no rail of the Claude Code panel's`);
  }
});

test('a notice or a folded message the line runs past has the line the whole height of its row, in the steps\' column', () => {
  const C = sheet('claude-chat.css');
  assert.equal(of(C, 'body[data-agent="Claude Code"] #log :is(.notice, .msg.user.line-msg)[data-steps="through"]').background,
    'linear-gradient(var(--step-rail, var(--line)) 0 0) 6px 0 / 1px 100% no-repeat', 'where the line of a step is, 6px from the row\'s edge');
  const m = of(C, 'body[data-agent="Claude Code"] #log .msg.user.line-msg[data-steps="through"]');
  assert.deepEqual([m['margin-block'], m['padding-block']], ['0', '8px'], "a folded message's room over and under it inside its row, so the line has no gap there");
  assert.equal(of(sheet('chat-box.css'), '#log .msg.user.line-msg').margin, '8px 0', 'the same room it has elsewhere');
  assert.equal(of(C, 'body[data-agent="Claude Code"] #log .msg.user.line-msg[data-steps="through"] + .tl')['margin-top'], '0',
    'and the step after it none over it, which would leave a gap in the line');
  assert.ok(Number.parseFloat(of(C, 'body[data-look="panel"] .msg.user + details.reasoning.tl')['margin-top']) <= 8,
    "a thinking row's room after your message is no more than the folded message's own, so nothing moves");
});

test("Focus view's row of a run with a call refused and none failed says blocked and has the warning dot on a Claude Code page", () => {
  const hooked = { id: 'h', name: 'mcp__x__write', state: 'error', result: 'PreToolUse:mcp__x__write hook error: not now', endWord: 'Blocked' };
  const done = { id: 'd', name: 'Bash', state: 'done' };
  const failed = { id: 'f', name: 'Bash', state: 'error', result: 'Exit code 2' };
  /* The page's own test for a refused call (chat.js FV.rows): auto mode's refusal, or a row that says Blocked. */
  const at = PAGE.indexOf('    blocked: (it) => (!!CL && !!CL.blockOf(it))');
  assert.ok(at > 0, 'the page counts a call as blocked by auto mode or by its row\'s word');
  const src = PAGE.slice(at + '    blocked: '.length, PAGE.indexOf(',\n', at));
  const blocked = new Function('CL', 'CEW', `return ${src};`)({ blockOf: () => null }, CEW);
  assert.equal(blocked(hooked), true, 'a call a hook refused');
  assert.equal(blocked(failed), false, 'a call that failed');
  const opts = { blocked, exitCode: (it) => /Exit code/.test(it.result || ''), warns: true };
  const one = FV.lineWords([done, hooked], opts);
  assert.equal(one.text, 'Ran a command · 1 blocked', 'counted as blocked, not failed');
  assert.equal(one.state, 'warning', "the panel's warning dot");
  assert.equal(FV.lineWords([done, hooked], { ...opts, warns: false }).state, 'done', 'not on a page that does not ask for it');
  assert.equal(FV.lineWords([hooked, failed], opts).state, 'error', 'a failure wins');
  assert.equal(FV.lineWords([done], opts).state, 'done', 'with none refused');
  /* A run whose only misses are calls the user declined or stopped has a ring, as the panel draws its folded row with
     no dot colour then, a question's, a command's or both. */
  assert.equal(FV.lineWords([{ id: 'x', name: 'Bash', state: 'error', outcome: 'declined' }, done], opts).state, 'declined', 'a declined command: the ring');
  const asked = { id: 'q', name: 'AskUserQuestion', state: 'error', outcome: 'declined' };
  const quiet = FV.lineWords([done, asked], opts);
  assert.deepEqual([quiet.text, quiet.state], ['Ran a command, asked a question · 1 declined', 'declined'], 'a declined question alone: the ring, not the warning dot');
  assert.equal(FV.lineWords([done, asked, { id: 'y', name: 'Bash', state: 'error', outcome: 'declined' }], opts).state, 'declined', 'a declined command beside it too');
  assert.equal(FV.lineWords([asked, { id: 's', name: 'Bash', state: 'aborted' }], opts).state, 'declined', 'and a stopped one');
  assert.equal(FV.lineWords([done, asked], { ...opts, warns: false }).state, 'done', 'not on a page that draws no warning dot');
  assert.match(PAGE, /\n {4}warns: AGENT === 'Claude Code',\n/, 'a Claude Code page asks for it');
  const says = sheet('claude-call-says.css');
  assert.equal(of(says, 'body[data-agent="Claude Code"] :is(.focus-line, .focus-end).tl.state-warning::before').background,
    'var(--cc-warning-mark, var(--vscode-editorWarning-foreground))', 'the dot of its row and of its Collapse row');
  const ring = of(says, 'body[data-agent="Claude Code"] :is(.focus-line, .focus-end).tl.state-declined::before');
  assert.deepEqual([ring.background, ring.border, ring['box-shadow']], ['transparent', 'none', 'inset 0 0 0 1.5px var(--cc-dialog-quiet, var(--cc-quiet, var(--at-ink-quiet)))'],
    'the ring of a run whose only misses are declined or stopped calls, drawn inside the dot in the quiet ink, as the panel draws it');
  assert.equal(of(says, 'body[data-agent="Claude Code"] .tool.auto-blocked.tl::before').background, 'var(--cc-warning-mark, var(--vscode-editorWarning-foreground))',
    'as the dot of the call itself');
  assert.match(PAGE, /if \(held && held\.word === 'Blocked'\) entry\.el\.classList\.add\('auto-blocked'\);/, 'which a call whose row says Blocked has');
});

test("Focus view's row on a Claude Code page says and marks each way a run's calls end as the panel does", () => {
  const exitCode = (it) => /Exit code/.test(it.result || '');
  const blocked = (it) => it.endWord === 'Blocked';
  const opts = { blocked, exitCode, warns: true, stopsUnsaid: true };
  const ok = { id: 'ok', name: 'Bash', state: 'done' };
  const failed = { id: 'f', name: 'Bash', state: 'error', result: 'Exit code 1\nerror' };
  const missing = { id: 'r', name: 'Read', state: 'error', result: 'File does not exist.' };
  const refused = { id: 'b', name: 'Bash', state: 'error', result: 'Permission for this action was denied by the auto mode classifier.', endWord: 'Blocked' };
  const denied = { id: 'd', name: 'Bash', state: 'error', outcome: 'declined' };
  const stopped = { id: 's', name: 'Bash', state: 'aborted' };
  /* A plan sent back to planning: the program writes the words the page sent back as an error, which the panel counts
     as failed but not as a failure of the run's; so too a call whose error is the words of a refusal. A plan or a
     question fails of itself only with the program's own error for the call. */
  const sentBack = { id: 'p', name: 'ExitPlanMode', state: 'error', result: 'User chose to stay in plan mode and continue planning' };
  const refusedWords = { id: 'w', name: 'Edit', state: 'error', result: "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed." };
  const planBroke = { id: 'e', name: 'ExitPlanMode', state: 'error', result: '<tool_use_error>No plan file</tool_use_error>' };
  const asked = { id: 'q', name: 'AskUserQuestion', state: 'error', outcome: 'declined' };
  const row = (calls) => { const w = FV.lineWords(calls, opts); return [w.text, w.state, !!w.softFail]; };
  assert.deepEqual(row([ok, failed]), ['Ran 2 commands · 1 failed', 'error', false], 'a command that failed: red');
  assert.deepEqual(row([missing]), ['Tried to read a file · failed', 'error', false], 'a read that failed: red');
  assert.deepEqual(row([refused]), ['Tried to run a command · blocked', 'warning', false], 'one auto mode refused: the warning dot');
  assert.deepEqual(row([denied]), ['Tried to run a command · declined', 'declined', false], 'one declined: the ring');
  assert.deepEqual(row([stopped]), ['1 tool call · 1 stopped', 'declined', false], 'one stopped while it ran says nothing of what it did, only the count, with the ring');
  assert.deepEqual(row([sentBack]), ['1 tool call · 1 failed', 'warning', true], 'a plan sent back: counted as failed, with the warning dot and not in red');
  assert.deepEqual(row([refused, sentBack]), ['Tried to run a command · 1 failed · 1 blocked', 'warning', true], 'beside a refused command too');
  assert.deepEqual(row([refusedWords]).slice(1), ['warning', true], 'a call whose error is a refusal\'s words is no failure of the run\'s either');
  assert.deepEqual(row([planBroke]).slice(1), ['error', false], 'a plan the program itself failed: red');
  assert.deepEqual(row([failed, refused]), ['Ran a command · 1 failed · 1 blocked', 'error', false], 'a failure wins over a refusal');
  assert.deepEqual(row([refused, denied]), ['Tried to run 2 commands · 1 blocked · 1 declined', 'warning', false], 'a refusal over a decline');
  assert.deepEqual(row([failed, denied]), ['Ran a command · 1 failed · 1 declined', 'error', false], 'a failure over a decline');
  assert.deepEqual(row([denied, asked]), ['Tried to run a command, asked a question · 2 declined', 'declined', false], 'declines alone: the ring');
  assert.deepEqual(row([refused, asked]), ['Tried to run a command, asked a question · 1 blocked · 1 declined', 'warning', false], 'a refusal beside a declined question');
  assert.deepEqual(row([failed, stopped]), ['Ran a command · 1 failed · 1 stopped', 'error', false], 'a failure beside a stopped command');
  assert.deepEqual(row([denied, stopped]), ['Tried to run a command · 1 declined · 1 stopped', 'declined', false], 'a stopped command is not counted among the commands tried');
  /* The other pages keep their own words and dots. */
  const other = { blocked, exitCode };
  assert.deepEqual([FV.lineWords([stopped], other).text, FV.lineWords([stopped], other).state], ['Tried to run a command · stopped', 'done'], 'a stopped call still says what it tried elsewhere');
  assert.equal(FV.lineWords([sentBack], other).state, 'error', 'and a plan sent back is a failure there');
  assert.match(PAGE, /\n {4}warns: AGENT === 'Claude Code',\n {4}\/\*[^]*?\*\/\n {4}stopsUnsaid: AGENT === 'Claude Code',\n/, 'a Claude Code page asks for both');
  const says = sheet('claude-call-says.css');
  assert.equal(of(says, 'body[data-agent="Claude Code"] .focus-state.failed.soft').color, 'inherit', 'a failure the refusal wrote is not in red');
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'focus-view.js'), 'utf8'), /make\('i', `focus-state \$\{word\}\$\{word === 'failed' && w\.softFail \? ' soft' : ''\}`/, 'its count is marked so');
});
