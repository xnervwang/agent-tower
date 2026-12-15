// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation shows that other agents' do not, for test/vscode/chat/run.js after its other steps: the
 * view model's items for a made-up Codex turn (chat/src/ui/view-model.js), posted to the page of a new conversation
 * the way the extension posts them. Codex's own rows (a whole turn's diff, a warning), its proposed plan as a card and a
 * review as a line across the log, the warning the turn's hooks gave above the message box with the turn's Hook stats,
 * the folded hook feedback and Agent
 * Tower notice, the wake-up badge, a plan update's explanation, and a permission request with Codex's answers in its
 * order, which a number key answers.
 */
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));

const WAKEUP = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\n';
const DIFF = ['diff --git a/note.txt b/note.txt', '--- a/note.txt', '+++ b/note.txt', '@@ -1 +1,2 @@', ' a', '+b',
  'diff --git a/src/x.js b/src/x.js', '--- a/src/x.js', '+++ b/src/x.js', '@@ -3 +3 @@', '-old();', '+fresh();'].join('\n');
/* The hook runs the first turn ends with: one that blocked a command, one that warned as the turn ended. */
const HOOK_RUNS = [
  { id: 'h1', eventName: 'preToolUse', source: 'project', status: 'blocked', statusMessage: 'Checking the command', entries: [{ kind: 'feedback', text: 'rm -rf is not allowed here' }], durationMs: 12 },
  { id: 'h2', eventName: 'stop', source: 'user', status: 'completed', statusMessage: null, entries: [{ kind: 'warning', text: 'The tests were not run before the turn ended.' }], durationMs: 30 },
];
const CHOICES = [
  { id: 'accept', label: 'Yes' },
  { id: 'acceptForSession', label: 'Yes, and allow this for the rest of the conversation' },
  { id: 'acceptWithExecpolicyAmendment', label: "Yes, and don't ask again for commands that start with git push", description: 'Codex adds this rule to its own settings' },
  { id: 'decline', label: 'No, and let Codex carry on' },
  { id: 'cancel', label: 'No, and stop the turn' },
];

/* The view of a Codex conversation with two turns, the second waiting on a permission request; with `first`, only
   the first turn, whose rows the open request would otherwise cover. */
function viewOf(now, first = false) {
  const at = (s) => now - 120000 + s * 1000;
  const events = [
    { type: 'userMessage', text: 'Fix the failing test and review the change.', at: at(1) },
    { type: 'turnStart', turnId: 'cx1', at: at(1) },
    { type: 'other', kind: 'warning', title: 'The Interrupt hook timeout was cut to 3 seconds', id: 'warning:0', status: 'done', at: at(2) },
    { type: 'toolCall', id: 'cxu1', name: 'todowrite', input: { todos: [{ content: 'Read the test', status: 'completed' }, { content: 'Fix x.js', status: 'in_progress' }] }, at: at(3) },
    { type: 'toolResult', id: 'cxu1', content: 'Starting with the failing assertion in x.js.', isError: false, at: at(3) },
    { type: 'other', kind: 'hook/completed', title: 'Pre tool use hook blocked: rm -rf is not allowed here', id: 'hook:h1', status: 'failed', text: 'stop: rm -rf is not allowed here', at: at(4) },
    { type: 'other', kind: 'plan', title: 'Proposed plan', id: 'plan:p1', status: 'done', text: '1. Fix `x.js`\n2. Run the tests', at: at(5) },
    { type: 'other', kind: 'enteredReviewMode', title: 'Code review: current changes', id: 'review:v1', status: 'running', at: at(6) },
    { type: 'other', kind: 'exitedReviewMode', title: 'Code review: current changes', id: 'review:v1', status: 'done', at: at(8) },
    { type: 'text', delta: 'I fixed `x.js`; the test passes now.', at: at(9) },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 2 files (+2 -1)', id: 'diff:cx1', status: 'done', text: DIFF, at: at(10) },
    { type: 'turnEnd', turnId: 'cx1', reason: 'endTurn', at: at(11), hookRuns: HOOK_RUNS },
  ];
  const second = [
    { type: 'userMessage', text: 'Stop hook: the lint still fails.\nRun npm run lint and fix it.', synthetic: true, hook: true, at: at(20) },
    { type: 'userMessage', text: 'Agent Tower notice, not a message from the user:\nThe command `make serve` this conversation left running has ended.', synthetic: true, at: at(20) },
    { type: 'userMessage', text: `${WAKEUP}Check the build again.`, at: at(20) },
    { type: 'turnStart', turnId: 'cx2', at: at(20) },
    { type: 'toolCall', id: 'cxc9', name: 'exec_command', input: { command: 'git push origin dev' }, at: at(21) },
    { type: 'permission', requestId: 'cx-perm-1', toolId: 'cxc9', request: { kind: 'command', tool: 'shell', summary: 'git push origin dev', command: 'git push origin dev', cwd: '/w/repo', choices: CHOICES } },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  s = vm.reduceAll(first ? events : [...events, ...second], s, now);
  return vm.toView(s);
}

/* What the page drew, read from its log. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const rows = [...document.querySelectorAll('#log .tool.other')].map((r) => ({
    name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')), open: r.classList.contains('open'),
    warn: r.classList.contains('other-warn'), state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', diff: r.querySelectorAll('.diff-row.d-file').length }));
  const plans = [...document.querySelectorAll('#log .plan-card')].map((p) => ({ title: text(p.querySelector('.plan-title')), folded: p.classList.contains('plan-folded'),
    list: p.querySelectorAll('.plan-md ol li').length }));
  const reviews = [...document.querySelectorAll('#log .review-start')].map((r) => ({ label: text(r.querySelector('.compaction-label')), status: (r.className.match(/\bstatus-(\w+)/) || [])[1] || '' }));
  const asides = [...document.querySelectorAll('#log details.aside > summary')].map((n) => text(n.querySelector('.label')));
  const wake = text(document.querySelector('#log .wake-badge'));
  const note = text(document.querySelector('#log .todo-note'));
  const req = [...document.querySelectorAll('#log .permission:not(.settled)')].pop();
  const answers = req ? [...req.querySelectorAll('.perm-actions button[data-decision]')].map((b) => ({ key: b.dataset.key, id: b.dataset.decision, label: text(b), off: b.disabled })) : [];
  const banner = document.querySelector('.hook-banner');
  const hookWarning = banner && !banner.hidden ? text(banner.querySelector('.hook-text')) : '';
  return { rows, plans, reviews, asides, wake, note, answers, hookWarning, hint: text(req && req.querySelector('.prompt-hint')), where: text(req && req.querySelector('.perm-path')) };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  const chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the rows of a Codex conversation')) return;
  const now = Date.now();
  const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  await post(viewOf(now, true));
  const seen = await until(async () => { const r = await chat.evaluate(readPage); return r.rows.length >= 2 && r.plans.length && r.reviews.length ? r : null; }, 10000);
  if (!check(!!seen, "the page draws Codex's own rows", seen || await chat.evaluate(readPage))) return;
  const byName = (n) => seen.rows.find((r) => r.name === n);
  check(seen.rows.length === 2 && !!byName('Warning') && byName('Warning').warn && !byName('Pre tool use hook blocked') && !!byName('Changed 2 files') && !byName('Changed 2 files').open,
    "Codex's warning is a row in the warning colour and the turn's diff a closed row; a hook run is no row", seen.rows);
  check(seen.plans.length === 1 && seen.plans[0].title === 'Plan' && !seen.plans[0].folded && seen.plans[0].list === 2,
    'the proposed plan is an open card of its numbered list', seen.plans);
  check(seen.reviews.length === 1 && seen.reviews[0].label === 'Code review: current changes' && seen.reviews[0].status === 'completed',
    'the review that started and ended is one line across the log, done', seen.reviews);
  check(seen.hookWarning === 'The tests were not run before the turn ended.', "the warning the turn's hooks gave is above the message box", seen.hookWarning);
  await chat.evaluate(() => { const b = document.querySelector('.hook-banner .hook-stats-btn'); if (b) b.click(); });
  const stats = await until(() => chat.evaluate(() => {
    const box = document.querySelector('.hook-cover:not([hidden]) .hook-box');
    return box ? { counts: [...box.querySelectorAll('.hook-count')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()), runs: [...box.querySelectorAll('.hook-run summary')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()) } : null;
  }), 5000);
  check(!!stats && stats.counts.join(', ') === 'Runs2, Blocked1, Failed0' && stats.runs.join(', ') === 'BlockedPreToolUseProject, CompletedStopUser',
    "its Hook stats count the turn's two runs, one blocked, and list them in order", stats);
  await chat.evaluate(() => { const b = document.querySelector('.hook-cover .hook-close'); if (b) b.click(); });
  check(seen.note === 'Starting with the failing assertion in x.js.', "the plan update shows its explanation under the list", seen.note);
  /* Opens the diff, to picture it. */
  await chat.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.other')].find((x) => /Changed 2 files/.test(x.textContent)); if (r) r.querySelector('.tool-head').click(); });
  const opened = await until(() => chat.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.other.open')].find((x) => /Changed 2 files/.test(x.textContent)); return r ? r.querySelectorAll('.diff-row.d-file').length : null; }), 5000);
  check(opened === 2, "opened, the turn's diff shows its change file by file", opened);
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
  await shot('cx1-codex-rows', { features: ['codex own rows'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation: under the first message, a "Warning" row in the warning colour, a todowrite list with "Starting with the failing assertion in x.js." under it, an open "Plan" card with a numbered list, a line across the log "Code review: current changes", the reply, and a "Changed 2 files" row with green and red counts open on its diff. Each row has its dot on the line down the left side, and each call row its time over it; the Plan card has no time. At the end of the conversation, after its last row, a warning-coloured banner "The tests were not run before the turn ended." with a pulse button and a close button at its right; with the log scrolled to its top it may be below the part in view, behind the message box, the button back to the end showing.' });
  await post(viewOf(now));
  const later = await until(async () => { const r = await chat.evaluate(readPage); return r.answers.length ? r : null; }, 10000);
  if (!check(!!later, "the page draws the second turn's request with its answers", await chat.evaluate(readPage))) return;
  check(later.asides.length === 2 && /^Hook feedback: Stop hook: the lint still fails\.$/.test(later.asides[0]) && /^Agent Tower notice: The command `make serve`/.test(later.asides[1]),
    "a hook's feedback and an Agent Tower notice are each one folded line", later.asides);
  check(later.wake === 'Scheduled wake-up', "the wake-up's message has its badge", later.wake);
  check(later.answers.map((a) => `${a.key} ${a.id}`).join(', ') === CHOICES.map((c, i) => `${i + 1} ${c.id}`).join(', ') && /^Press 1 to 5 to answer/.test(later.hint) && /^in repo/.test(later.where),
    "the request offers Codex's five answers in its order, numbered 1 to 5, and names the folder the command runs in", { answers: later.answers, hint: later.hint, where: later.where });
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  await shot('cx2-codex-answers', { features: ['codex own rows'], part: '#workbench\\.parts\\.editor',
    expect: 'A grey line "Hook feedback: Stop hook: the lint still fails." on the line down the left and, centred across the log in small grey words with no dot, "Agent Tower notice: The command `make serve` ...", then the message "Check the build again." with a "Scheduled wake-up" badge after its time. Right above the message box the request "Allow shell?" for git push origin dev, "in repo /w", and five numbered answers in Codex\'s order, the first highlighted, with no key hint under them on this OpenCode page.' });
  await chat.evaluate(() => { const b = document.activeElement; if (b && b.blur) b.blur(); });
  await page.keyboard.press('3');
  const answered = await until(async () => { const r = await chat.evaluate(readPage); return r.answers.length && r.answers.every((a) => a.off) ? r : null; }, 5000);
  check(!!answered, 'the key 3 answers the request with the third of its answers', answered || await chat.evaluate(readPage));
}

module.exports = { run, viewOf, readPage };
