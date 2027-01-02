// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a Claude Code or OpenCode page tells of a turn that failed, as the Claude Code panel's new look does:
 * the agent's program quitting is a red box over the log with Details and Show logs, gone with the next message, and a
 * grey line after the reply it cut short, which stays (a Tower mark Claude Code's panel does not have); any
 * other error is a row with a red dot, its time, its first words in red, Copy and the way on (Switch model, Try again);
 * neither turn has figures. A click on the log's empty room gives the log the focus, as the panel's list of messages
 * takes it. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const body = (name) => {
  const m = new RegExp(`function ${name}\\(([^)]*)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, name);
  return m[2];
};

function failedTurn(error, engine) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'Say hi.', at: 1 }, 1);
  return vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 2 }, 2);
}

test("an error's first words are the ones the panel colours, the rest follow", () => {
  assert.deepEqual(P.errorHead('API Error (us.anthropic.claude-x): 400 The provided model identifier is invalid.'),
    { head: 'API Error', rest: ' (us.anthropic.claude-x): 400 The provided model identifier is invalid.' });
  assert.deepEqual(P.errorHead('API Error: 529 Overloaded'), { head: 'API Error: 529', rest: ' Overloaded' });
  assert.deepEqual(P.errorHead('Model unavailable: Overloaded'), { head: 'Model unavailable', rest: ': Overloaded' }, "OpenCode's label");
  assert.deepEqual(P.errorHead('The turn failed.'), { head: 'The turn failed', rest: '.' });
  assert.deepEqual(P.errorHead('(no words first) here'), { head: '', rest: '(no words first) here' });
  assert.deepEqual(P.errorHead(null), { head: '', rest: '' });
});

test('the way on from an error is Switch model for a model the provider does not serve, Try again for one that may pass, Show logs for a program that did not start', () => {
  assert.deepEqual(P.errorWays({ cause: 'notStarted', text: 'OpenCode did not start: OpenCode exited with code 1 (Error: bad config)' }), ['logs'],
    "a turn whose program did not start offers Show logs, as the Claude Code panel's banner for a session that did not start does");
  assert.deepEqual(P.errorWays({ cause: 'notInstalled', text: 'OpenCode was not found.' }), ['logs'], 'and one whose program is not installed, beside its Install button');
  assert.deepEqual(P.errorWays({ cause: 'badRequest', text: 'API Error (m): 400 The provided model identifier is invalid.' }), ['model']);
  assert.deepEqual(P.errorWays({ cause: 'modelNotEnabled', text: 'Model not enabled: x' }), ['model']);
  assert.deepEqual(P.errorWays({ cause: 'unavailable', text: 'API Error: 500 Internal server error' }), ['again']);
  assert.deepEqual(P.errorWays({ cause: 'unavailable', text: 'x', errorKind: 'serverBusy' }), ['again']);
  assert.deepEqual(P.errorWays({ text: 'Codex is experiencing high demand. Please try again.', errorKind: 'serverBusy' }), [],
    'a Codex turn that failed because the server was busy offers no Try again: Codex\'s own Retry under it is the only way on');
  assert.deepEqual(P.errorWays({ cause: 'auth', text: 'API Error: 401' }), [], 'signing in is not a way on from here');
  assert.deepEqual(P.errorWays({ cause: 'badRequest', text: 'API Error: 400 max_tokens too large' }), []);
  assert.deepEqual(P.errorWays(null), []);
});

test("a failed turn's notice names the error's kind on a Claude Code or OpenCode page, and not on a Codex page", () => {
  const notice = (s) => s.items.find((it) => it.kind === 'notice');
  assert.equal(notice(failedTurn({ kind: 'badRequest', message: 'API Error (m): 400 bad' }, 'claude')).cause, 'badRequest');
  assert.equal(notice(failedTurn({ kind: 'unavailable', message: 'Overloaded' }, 'opencode')).cause, 'unavailable');
  assert.equal('cause' in notice(failedTurn({ kind: 'badRequest', message: 'bad' }, 'codex')), false);
  assert.equal(notice(failedTurn({ kind: 'badRequest', message: 'API Error (m): 400 bad' }, 'claude')).text, 'API Error (m): 400 bad', 'its words come from the error alone');
});

test('the box over the log once the program quit says so in the panel\'s words, naming the signal', () => {
  assert.deepEqual(P.exitWords('Claude Code', { by: 'SIGKILL' }),
    { title: 'Claude Code stopped unexpectedly.', next: 'Send a message to continue this session.', fold: 'Details · SIGKILL',
      help: { words: 'Troubleshooting', href: 'https://code.claude.com/docs/en/vs-code#troubleshooting' } });
  assert.equal(P.exitWords('OpenCode', { by: 'SIGKILL' }).help, null, 'no Troubleshooting on an OpenCode page, which has no such page');
  assert.equal(P.exitWords('OpenCode', { by: 'exit code 1' }).title, 'OpenCode stopped unexpectedly.', "OpenCode's page names OpenCode");
  assert.equal(P.exitWords('OpenCode', { by: 'exit code 1' }).fold, 'Details · exit code 1');
  assert.equal(P.exitWords('Claude Code', { by: '' }).fold, 'Details');
  const exit = body('applyExit');
  assert.match(exit, /const x = exited && typeof exited === 'object' \? exited : null;/, 'on every agent\'s page');
  assert.match(exit, /if \(!x \|\| x\.at === exitClosed\) \{ if \(exitBox\) exitBox\.box\.hidden = true; return; \}/, 'gone with the next message, or once closed');
  assert.match(exit, /box\.append\(icon\('error'\), words, close\);\n\s*document\.body\.insertBefore\(box, \$\('middle'\)\);/, 'over the log');
  assert.match(exit, /words\.append\(title, next, fold, detail, acts\);/);
  assert.match(exit, /const logs = el\('button', 'exit-logs', 'Show logs'\);[\s\S]*?logs\.addEventListener\('click', \(\) => api\.postMessage\(\{ type: 'showLogs' \}\)\);/);
  assert.match(exit, /fold\.addEventListener\('click', \(\) => \{\n\s*detail\.hidden = !detail\.hidden;/, 'Details opens to what the engine said');
  assert.match(exit, /const help = P\.exitWords\(AGENT, null\)\.help;\n\s*if \(help\) \{[\s\S]*?link\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); e\.stopPropagation\(\); api\.postMessage\(\{ type: 'openLink', href: help\.href \}\); \}\);\n\s*acts\.append\(link\);/,
    'Show logs, then Troubleshooting on a Claude Code page, the link opening its troubleshooting page');
  assert.match(CSS, /\n\.exit-help \{\n\s*margin-inline-start: 10px;\n\}/, '10px after Show logs, as the panel spaces a notice\'s actions');
  assert.match(exit, /close\.title = 'Dismiss error';[\s\S]*?exitClosed = exitBox\.at;\n\s*box\.hidden = true;/, '× closes it for that exit');
  assert.match(body('applyHead'), /\n\s*applyExit\(h\.exited\);\n/);
  assert.match(CSS, /\.exit-box \{[\s\S]*?background: color-mix\(in srgb, var\(--vscode-errorForeground\) 12%, var\(--page-bg\)\);\n\s*border: 1px solid color-mix\(in srgb, var\(--vscode-errorForeground\) 75%, var\(--page-bg\)\);\n\s*border-radius: 8px;/);
  assert.match(CSS, /\.exit-logs,\n\.exit-help \{[\s\S]*?text-decoration: underline;/);
});

test('the manual\'s section on errors tells of the box over the log in the words and names the box writes', () => {
  const docs = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');
  const at = docs.indexOf('#### When something goes wrong');
  assert.ok(at > 0, 'the manual has its section on errors');
  const part = docs.slice(at, docs.indexOf('\n#### ', at + 1));
  const quit = P.exitWords('OpenCode', { by: 'SIGKILL' });
  const failed = P.exitWords('OpenCode', { failed: true, output: 'x' });
  assert.ok(/`[^`\n]*stopped unexpectedly\.`/.test(part), 'it quotes the box\'s title');
  assert.ok(part.includes(`\`${quit.next}\``), `it quotes \`${quit.next}\``);
  assert.ok(/`[^`\n]*process exited with code 1\.`/.test(part) && failed.title.endsWith('process exited with code 1.'), 'and the title of an ordinary exit with code 1');
  for (const name of ['**Details**', '**Show logs**', `**${P.exitWords('Claude Code', null).help.words}**`]) assert.ok(part.includes(name), `it names ${name}`);
});

test("an error's web addresses are links, as on Codex's own page, without the full stop or bracket that follows them", () => {
  const url = 'http://127.0.0.1:9/v1/responses';
  assert.deepEqual(P.webRuns(`error sending request for url (${url})`), [{ text: 'error sending request for url (' }, { text: url, href: url }, { text: ')' }]);
  assert.deepEqual(P.webRuns('See https://example.com/a_(b). Then go.'), [{ text: 'See ' }, { text: 'https://example.com/a_(b)', href: 'https://example.com/a_(b)' }, { text: '. Then go.' }],
    'a closing bracket that matches one in the address stays in the link');
  assert.deepEqual(P.webRuns('at https://x.io/p?q=1, and http://y.io/z]'), [{ text: 'at ' }, { text: 'https://x.io/p?q=1', href: 'https://x.io/p?q=1' }, { text: ', and ' },
    { text: 'http://y.io/z', href: 'http://y.io/z' }, { text: ']' }], 'each of them');
  assert.deepEqual(P.webRuns('ftp://a.b and words'), [{ text: 'ftp://a.b and words' }], 'nothing but http and https');
  assert.deepEqual(P.webRuns(''), [{ text: '' }]);
});

test('another error is a row with a red dot, its time, the error and the ways on, on every agent\'s page', () => {
  assert.match(PAGE, /entry\.el\.className = `notice level-\$\{item\.level \|\| 'info'\}`;\n\s*if \(item\.turnError === true && item\.system !== true\) fillTurnError\(entry, item\);\n\s*else if \(item\.olderSteps === true\) olderStepsLine\(entry, item\);\n\s*else fillNotice\(entry, item\);/);
  const fill = body('fillTurnError');
  assert.match(fill, /entry\.el\.classList\.toggle\('state-error', !limit\);[\s\S]*?\n\s*stampIn\(entry\.fail\.time, item\);/, 'a red dot, the time and the delay');
  assert.match(fill, /const said = P\.errorHead\(item\.text\);\n\s*linksIn\(entry\.fail\.lead, said\.head\);\n\s*linksIn\(entry\.fail\.rest, said\.rest\);/,
    'its words, with each web address in them made a link');
  const links = body('linksIn');
  assert.match(links, /if \(node\.textContent === text\) return;/, 'set only when they differ');
  assert.match(links, /const a = el\('a', 'error-link', r\.text\);\n\s*a\.href = r\.href;/, 'a link the log opens like its other links (openLink)');
  assert.match(CSS, /\.turn-error \.error-link \{\n\s*color: var\(--vscode-textLink-foreground\);\n\s*text-decoration: none;/, 'in the link colour');
  assert.match(CSS, /\.turn-error \.error-link:hover \{[^}]*text-decoration: underline;/, 'underlined on hover');
  assert.match(fill, /const copy = actButton\('error-copy', 'copy', 'Copy error'\);/);
  assert.match(fill, /const model = way\('error-model', 'Switch model', \(e\) => \{ if \(!modelMenu\.hidden\) return; openModels\(\); if \(MF\) MF\.openedBy\(modelMenu, e\); \}\);/,
    'Switch model opens the model list marked as opened by a click, as the model button does');
  assert.match(fill, /b\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\); fn\(e\); \}\);/, 'each such button passes its click event on');
  assert.match(fill, /if \(asked && \(!head \|\| head\.status === 'idle'\)\) api\.postMessage\(\{ type: 'send', text: asked \}\);/, 'Try again sends the message again while idle');
  assert.match(fill, /entry\.fail\.model\.hidden = !ways\.includes\('model'\) \|\| modelSel\.hidden;\n\s*entry\.fail\.again\.hidden = !ways\.includes\('again'\) \|\|/);
  assert.match(fill, /const logs = way\('error-logs', 'Show logs', \(\) => api\.postMessage\(\{ type: 'showLogs' \}\)\);/, "Show logs opens the extension's log, as Show logs in the box over the log does");
  assert.match(fill, /ways\.append\(model, again, logs\);/, 'after Switch model and Try again');
  assert.match(fill, /entry\.fail\.logs\.hidden = !ways\.includes\('logs'\);/, 'shown only where the error calls for it');
  assert.match(CSS, /\nbody \.notice\.level-error\.turn-error\.tl \{[\s\S]*?background: none;\n\s*border: none;/);
  assert.match(CSS, /\nbody \.notice\.level-error\.turn-error\.tl > \.meta \{\n\s*display: block;/);
  assert.match(CSS, /\.turn-error \.error-head \{\n\s*color: var\(--vscode-errorForeground\);/);
});

test("a turn stopped at a limit of the account's is a row with a dot in the warning colour, as the panel draws a reply that stopped at a limit", () => {
  const notice = (s) => s.items.find((it) => it.kind === 'notice');
  const oc = notice(failedTurn({ kind: 'usageLimit', message: 'You exceeded your current quota' }, 'opencode'));
  assert.deepEqual([oc.turnError, oc.limit, oc.cause, oc.level, oc.text], [true, true, 'usageLimit', 'error', 'You exceeded your current quota'],
    'its words with no label before them');
  assert.equal(notice(failedTurn({ kind: 'usageLimit', message: 'Quota exceeded' }, 'antigravity')).cause, 'usageLimit');
  const cl = notice(failedTurn({ kind: 'usageLimit', message: "You've hit your 5-hour limit \u00b7 resets 10:46pm (UTC)" }, 'claude'));
  assert.deepEqual([cl.turnError, cl.limit, 'cause' in cl], [true, true, false], 'no way on under it on a Claude Code page, as on the panel');
  const cx = notice(failedTurn({ kind: 'usageLimit', message: "You've hit your usage limit." }, 'codex'));
  assert.deepEqual([cx.level, cx.errorKind, 'turnError' in cx, 'limit' in cx], ['info', 'usageLimit', false, false], "a Codex page keeps Codex's own line");
  assert.deepEqual(P.errorWays({ cause: 'usageLimit', text: 'You exceeded your current quota' }), ['model'],
    "Switch model, as OpenCode's TUI points to the model list at a limit");
  assert.deepEqual(P.errorWays({ cause: 'badRequest', text: 'API Error (m): 400 Invocation of model ID m with on-demand throughput isn\u2019t supported. Retry your request with the ID or ARN of an inference profile that contains this model.' }),
    ['model'], 'Switch model for a base model ID that needs an inference profile');
  const fill = body('fillTurnError');
  assert.match(fill, /const limit = item\.limit === true;\n\s*entry\.el\.classList\.add\('turn-error', 'tl'\);\n\s*entry\.el\.classList\.toggle\('state-error', !limit\);\n\s*entry\.el\.classList\.toggle\('state-warning', limit\);\n\s*entry\.el\.classList\.toggle\('limit', limit\);/);
  assert.match(CSS, /\n\.notice\.turn-error\.tl\.state-warning::before \{\n\s*background: var\(--cc-warning-mark, var\(--vscode-editorWarning-foreground\)\);\n\}/);
  assert.match(CSS, /\n\.turn-error\.limit \.error-head \{\n\s*color: inherit;\n\}/);
  const ink = fs.readFileSync(path.join(ROOT, 'media', 'claude-error-ink.css'), 'utf8');
  assert.match(ink, /\nbody\[data-look="panel"\] \.turn-error\.limit \.error-head \{\n\s*color: inherit;\n\}/, 'not in the panel\'s error colour either');
});

/* A turn of `engine` that wrote `reply` (none when empty) and then ended as `end` says: its reason and error. */
function cutTurn(engine, reply, end) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'Tell me about lighthouses.', at: 1 }, 1);
  if (reply) s = vm.reduce(s, { type: 'text', delta: reply, at: 2 }, 2);
  return vm.reduce(s, { type: 'turnEnd', turnId: 't1', at: 3, ...end }, 3);
}
/* The grey line under a reply a program's exit cut short: the turn's info notices that say so. */
const cutLines = (s) => s.items.filter((it) => it.kind === 'notice' && it.cut === true);

test("a turn whose program quit while it ran ends in a grey line after the reply it cut short, saying so, on a Claude Code, OpenCode or Antigravity page; the box over the log stays", () => {
  const cases = [
    ['claude', { reason: 'error', error: { kind: 'exited', message: 'Claude Code exited on SIGKILL.', signal: 'SIGKILL' } }, 'Claude Code'],
    ['opencode', { reason: 'error', error: { message: 'OpenCode exited (SIGKILL)' } }, 'OpenCode'],
    ['antigravity', { reason: 'error', error: { message: 'Antigravity exited (code 9)' } }, 'Antigravity'],
  ];
  for (const [engine, end, agent] of cases) {
    const s = cutTurn(engine, 'Lighthouses guide ships with', end);
    const lines = cutLines(s);
    assert.equal(lines.length, 1, `${engine}: one line`);
    assert.deepEqual([lines[0].level, lines[0].text, lines[0].turn], ['info', `The reply was cut off because ${agent} stopped unexpectedly.`, 't1'], `${engine}: grey, in the words of the box`);
    const at = s.items.indexOf(lines[0]);
    const reply = s.items.findIndex((it) => it.kind === 'text' && it.turn === 't1');
    assert.ok(reply >= 0 && at > reply, `${engine}: after the reply`);
    assert.ok(!!s.exited, `${engine}: the box over the log is there as before`);
    assert.equal(s.items.filter((it) => it.kind === 'notice' && it.level === 'error').length, 0, `${engine}: no error row`);
  }
  /* A program that ended with exit code 1 having written words of its own: the box's words for it. */
  const failed = cutTurn('claude', 'Half', { reason: 'error', error: { kind: 'exited', message: 'Error: bad flag', exitCode: 1, stderr: 'Error: bad flag' } });
  assert.deepEqual(cutLines(failed).map((l) => l.text), ['The reply was cut off because the Claude Code process exited with code 1.']);
  /* One that quit before it wrote anything: there is no reply to cut. */
  assert.deepEqual(cutLines(cutTurn('opencode', '', { reason: 'error', error: { message: 'OpenCode exited (SIGKILL)' } })).map((l) => l.text), ['OpenCode stopped unexpectedly before it replied.']);
});

test('a turn you stopped, a turn that failed another way and a Codex turn whose program quit have no such line; the line stays once the next message takes the box away', () => {
  assert.deepEqual(cutLines(cutTurn('claude', 'Lighthouses guide', { reason: 'aborted' })), [], 'stopped with Stop');
  assert.deepEqual(cutLines(cutTurn('opencode', 'Lighthouses guide', { reason: 'aborted' })), [], 'stopped with Stop, as Restart now stops it');
  assert.deepEqual(cutLines(cutTurn('claude', 'Lighthouses guide', { reason: 'error', error: { kind: 'badRequest', message: 'API Error (m): 400 bad' } })), [], 'another error');
  assert.deepEqual(cutLines(cutTurn('codex', 'Lighthouses guide', { reason: 'error', error: { message: 'Codex stopped (codex app-server exited)' } })), [],
    "a Codex page keeps the notice Codex's own page has");
  let s = cutTurn('opencode', 'Lighthouses guide ships with', { reason: 'error', error: { message: 'OpenCode exited (SIGKILL)' } });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't2', at: 4 }, 4);
  s = vm.reduce(s, { type: 'userMessage', text: 'Say: back again', at: 4 }, 4);
  assert.equal(s.exited, null, 'the next message takes the box away');
  assert.equal(cutLines(s).length, 1, 'and the line under the reply stays');
});

test('a turn that failed has no figures on any agent\'s page, nor one that was stopped on a Claude Code or OpenCode page, and no line under a reply it cut short', () => {
  assert.match(PAGE, /const unfigured = \(item\) => item\.reason === 'error' \|\| \(NEW_LOOK && item\.reason === 'aborted'\);/);
  const place = body('placeFigures');
  assert.match(place, /const host = unfigured\(item\) \? null : figuresHost\(item\);/);
  assert.match(place, /\n\s*if \(unfigured\(item\)\) entry\.row\.classList\.add\('quiet'\);/);
});

test("a click on the log's empty room gives the log the focus, as the Claude Code panel's list of messages takes it", () => {
  assert.match(PAGE, /\n  log\.tabIndex = 0;\n/, 'the log takes the focus of the click');
  assert.ok(!PAGE.includes('const LOG_CONTROLS'), 'and no handler moves it on to the message box (log-focus.test.js)');
});
