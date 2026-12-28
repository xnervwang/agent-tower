// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Turns of the stand-in claude program (../claude-stand-in.js) for the probes of lib/cc-probe.js,
 * `[turn:cc-probe] <name>`, played the same on Claude Code's own panel and on Agent Tower's page:
 *   compact    the program compacts the conversation: a compacting status until gate `compact` opens, then its
 *              compact_boundary, the summary it carries on with and the end of the status
 *   todo       the model writes a task list of three items; once gate `todo` opens it updates the list (the first item
 *              done, the second started) and ends the turn
 *   stream     the model streams a reply of four paragraphs, a few words at a time, STEP_MS apart, then ends the turn
 *   stoppable  the model says what it is about to do and runs STOPPABLE.command, a long command; an interrupt request
 *              (the profile stand-in-profiles/cc-probe.js hears it: the page's stop button, or Escape) stops it while it
 *              runs, and the turn ends the way the program ends a turn stopped during a call: the call's result says it
 *              was stopped while running (STOPPED, its tool_result_meta call_ended stopped_during_run), then the
 *              message INTERRUPT and a result whose terminal reason is aborted_tools; with no interrupt, the command's
 *              output comes once gate `stoppable` opens and the turn ends with STOPPABLE.done
 *   substeps   the model starts a subagent in the foreground (SUBSTEPS.agent), which says SUBSTEPS.first; the gates
 *              `substeps-0` to `substeps-3` hold it between its steps. After gate 0 it reads a file, lists a folder
 *              with a command it gives no description of, calls LS (a tool Claude Code does not have) and starts
 *              SUBSTEPS.running; gate 1 ends that command, and the subagent searches with Grep. After gate 2 it runs
 *              SUBSTEPS.last, a command with no description; after gate 3 it hands back SUBSTEPS.report and the turn
 *              ends with SUBSTEPS.closing. While gate 1 is shut SUBSTEPS.running is the only call not done; at the
 *              other gates every call is done.
 *   bgbutton   the model runs BGBUTTON.command, a long command, and starts a subagent (BGBUTTON.agent), both in the
 *              foreground, in one answer; the subagent says BGBUTTON.first. The program reports the subagent as a
 *              task at once, as it does for a subagent run in the foreground, and the command only once gate
 *              `bgbutton-0` opens, as it does for a command that has run for a few seconds; once gate `bgbutton-1`
 *              opens both end, and the turn ends with BGBUTTON.closing
 *   subrows    the model runs SUBROWS.command and starts the five subagents of SUBROWS.agents in one answer, the
 *              second in the background (listed as a background task, its call answered at once), the others in the
 *              foreground; the first reads SUBROWS.read, and progress messages give the first, second and fourth
 *              their tokens (SUBROWS.usage) and the second its summary. Once gate `subrows-0` opens the last three
 *              end; once `subrows-1` opens, the command and the first subagent end, and the turn ends with
 *              SUBROWS.closing while the second runs on; it ends once `subrows-2` opens, the notice of its end
 *              giving its usage (SUBROWS.awayUsage). `[turn:cc-probe] subrows ends` starts the two subagents of
 *              SUBROWS.endings in the foreground after the five: the first runs a command (SUBROWS.lint) that
 *              fails once `subrows-0` opens, and then its call fails on its own (SUBROWS.failed); the second runs
 *              a command (SUBROWS.rebuild) and the user
 *              stops it then, as Claude Code 2.1.351 ends a subagent stopped alone: its task killed, its command
 *              declined, its call ended with the program's line for a stop (SUBROWS.stopped) marked interrupted.
 *              Once the background one has ended, the program takes up the notice of its end in a turn of its own,
 *              as it does between turns: it starts again and the model answers SUBROWS.takenUp, with no message for
 *              the notice on its output and the notice kept in its transcript
 *   bgcmds     the model runs the three commands of BGCMDS.commands in the background in one answer and ends the
 *              turn; once gate `bgcmds-0` opens the first completes and the program takes up the notice of its end in a
 *              turn of its own (its init, then BGCMDS.answers[0]), with no message for the notice on its output and the
 *              notice kept in its transcript; once `bgcmds-1` opens the second fails with exit code 1 and is taken up
 *              the same way; once `bgcmds-2` opens the third is stopped as the app's stop_task stops it, with no record
 *              of its notice and no turn. Each notice says how long its command ran (BGCMDS.ran), as Claude Code
 *              2.1.351 gives it
 *   midnotices the model runs MIDNOTICES.background in the background, starts MIDNOTICES.monitor and runs
 *              MIDNOTICES.wait in the foreground; while that command runs the background one completes and the monitor
 *              sees its lines and its stream ends, and once its result is in the program takes up the notices that came
 *              meanwhile into the turn, as Claude Code 2.1.357 does: each on its output as a replayed user message of
 *              origin task-notification (the command's end, each of the monitor's events, the end of its stream) and
 *              in its transcript as a queued_command attachment. The model then runs MIDNOTICES.after and ends the turn
 *              with MIDNOTICES.done
 *   thinkhold  the model opens its answer with a thinking block that shows no words, as the program streams one when
 *              the model's thinking is not shown, and goes on thinking, with no call and no request, until gate
 *              `thinkhold` opens, the program giving its running count of the block's tokens as it goes (a
 *              thinking_tokens system message every THINKHOLD.stepMs); then the block closes, the model says
 *              THINKHOLD.done and the turn ends. Each page shows its working line, with the word for thinking, as
 *              long as the gate stays shut
 *   deny       the model runs a command, then another that asks for permission; declined, it ends the turn with
 *              ASKROWS.denied
 *   ask        the model runs a command, then asks with AskUserQuestion the questions of one of ASKROWS' cases and
 *              waits for the answer; answered, it runs another command, held until gate `ask-after` opens, and ends
 *              the turn; declined, it ends the turn with a reply. Its records are in Claude Code 2.1.358's shapes
 *              (ASKROWS, below)
 * Each gate is a file in the folder T7_BG_GATES names (t7-bg-kit.js gate()).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');

const STEP_MS = 90;
const SUMMARY = 'This session is being continued from a previous conversation that ran out of context. The conversation is summarized below:\n\n'
  + 'The user asked to make the parser stream files over 5 MB. The parser now splits each file once.';
const TODOS = [
  { content: 'Split each file once', status: 'in_progress', activeForm: 'Splitting each file once' },
  { content: 'Stream files over 5 MB', status: 'pending', activeForm: 'Streaming files over 5 MB' },
  { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' },
];
const TODOS_NEXT = [
  { content: 'Split each file once', status: 'completed', activeForm: 'Splitting each file once' },
  { content: 'Stream files over 5 MB', status: 'in_progress', activeForm: 'Streaming files over 5 MB' },
  { content: 'Update the docs', status: 'pending', activeForm: 'Updating the docs' },
];
const PARAGRAPHS = [
  'The parser reads the whole file before it splits it, so a file of a few hundred megabytes is held in memory twice while it runs.',
  'Reading it a line at a time with readline keeps one line in memory, and the split into words can run on each line as it comes.',
  'The tests read small files only, so they pass either way; a test with a file over 5 MB would show the difference in memory use.',
  'I would start with the reader, keep the old path for files under 5 MB, and compare the two on the benchmark before switching.',
];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const STOPPABLE = Object.freeze({ opening: 'I will run the integration tests, which take a few minutes.', command: 'npm run test:integration -- --runInBand --verbose',
  description: 'Run the integration tests', output: '96 passing (3m 12s)', done: 'The integration tests pass.' });
/* What the program tells the model of a call the user stopped while it ran, word for word as Claude Code 2.1.352
   writes it, and the message after it. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
const INTERRUPT = '[Request interrupted by user for tool use]';
/* The words, calls and gates of the substeps turn. */
const SUBSTEPS = Object.freeze({
  opening: 'I will ask a helper to look over the sources.',
  agent: Object.freeze({ description: 'Look over the sources', prompt: 'Look over the sources and report what you find.', subagent_type: 'general-purpose' }),
  first: 'Looking over the sources first.',
  read: 'src/a.js',
  plain: Object.freeze({ command: 'ls -la src' }),
  unknown: 'src',
  running: Object.freeze({ command: 'npm test', description: 'Run the tests' }),
  search: 'TODO',
  last: Object.freeze({ command: 'git status' }),
  report: 'The sources look fine.',
  closing: 'The helper looked over the sources.',
  gates: Object.freeze(['substeps-0', 'substeps-1', 'substeps-2', 'substeps-3']),
});

/* The words, calls and gates of the bgbutton turn. */
const BGBUTTON = Object.freeze({
  opening: 'I will run the integration tests and ask a helper to look over the docs meanwhile.',
  command: Object.freeze({ command: 'npm run test:integration -- --runInBand', description: 'Run the integration tests' }),
  agent: Object.freeze({ description: 'Look over the docs', prompt: 'Look over the docs and report what is out of date.', subagent_type: 'general-purpose' }),
  first: 'Reading the docs first.',
  output: '96 passing (3m 12s)',
  report: 'The docs are up to date.',
  closing: 'The integration tests pass and the docs are up to date.',
  gates: Object.freeze(['bgbutton-0', 'bgbutton-1']),
});
/* The words, calls and gates of the subrows turn. Its subagents, in the order of their calls: the first runs in the
   foreground, reads a file and has its tokens counted; the second runs in the background, with a summary and its
   tokens; the last three run in the foreground, and the fourth has its tokens counted but no summary. */
const SUBROWS = Object.freeze({
  opening: 'I will run the unit tests and ask five helpers to look the project over meanwhile.',
  command: Object.freeze({ command: 'npm test -- --runInBand', description: 'Run the unit tests' }),
  output: '42 passing (8s)',
  agents: Object.freeze([
    Object.freeze({ description: 'Look over the docs', prompt: 'Look over the docs and report what is out of date.', subagent_type: 'general-purpose' }),
    Object.freeze({ description: 'Check the changelog', prompt: 'Check that the changelog names every tag.', subagent_type: 'general-purpose', run_in_background: true }),
    Object.freeze({ description: 'Read the tests', prompt: 'Read the tests and list the slow ones.', subagent_type: 'general-purpose' }),
    Object.freeze({ description: 'Scan the scripts', prompt: 'Scan the scripts for unused ones.', subagent_type: 'general-purpose' }),
    Object.freeze({ description: 'List the examples', prompt: 'List the examples that no longer run.', subagent_type: 'general-purpose' }),
  ]),
  read: 'docs/guide.md',
  summary: 'Comparing the changelog with the tags',
  usage: Object.freeze([
    Object.freeze({ total_tokens: 1234, tool_uses: 1, duration_ms: 900 }),
    Object.freeze({ total_tokens: 21500, tool_uses: 3, duration_ms: 2000 }),
    null,
    Object.freeze({ total_tokens: 900, tool_uses: 1, duration_ms: 500 }),
    null,
  ]),
  launched: 'Async agent launched successfully.',
  report: 'Nothing there is out of date.',
  awayReport: 'The changelog names every tag.',
  closing: 'The unit tests pass, and the changelog check goes on in the background.',
  gates: Object.freeze(['subrows-0', 'subrows-1', 'subrows-2']),
  /* The two subagents `ends` adds, in the foreground: one whose command and then whose call fail, one the user stops. */
  endings: Object.freeze([
    Object.freeze({ description: 'Lint the docs', prompt: 'Lint the docs and list the warnings.', subagent_type: 'general-purpose' }),
    Object.freeze({ description: 'Rebuild the index', prompt: 'Rebuild the search index of the docs.', subagent_type: 'general-purpose' }),
  ]),
  lint: Object.freeze({ command: 'npm run lint:docs', description: 'Lint the docs' }),
  lintOutput: 'Exit code 1\ndocs/guide.md: 3 warnings',
  failed: 'Agent stopped: the subagent ran out of turns',
  /* The command that the subagent the user stops is running when it is stopped. */
  rebuild: Object.freeze({ command: 'npm run build:index', description: 'Rebuild the index' }),
  stopped: '[Request interrupted by user for tool use]',
  /* What the program says the background subagent used, on the notice of its end. */
  awayUsage: Object.freeze({ total_tokens: 22400, tool_uses: 3, duration_ms: 3400 }),
  takenUp: 'The changelog check is done: every tag is named.',
});
/* The words, calls and gates of the bgcmds turn: the model runs three commands in the background in one answer. Each
   ends when its own gate opens, the way Claude Code 2.1.351 ends them: the first completes, the second fails with exit
   code 1 and the third is stopped by the app (a stop_task request). `ran` is each command's run time as the program
   reports it. */
const BGCMDS = Object.freeze({
  opening: 'I will build the docs, check the links and watch the logs in the background.',
  commands: Object.freeze([
    Object.freeze({ command: 'npm run docs:build', description: 'Build the docs', run_in_background: true }),
    Object.freeze({ command: 'npm run docs:links', description: 'Check the links', run_in_background: true }),
    Object.freeze({ command: 'tail -f logs/app.log', description: 'Watch the logs', run_in_background: true }),
  ]),
  outputs: Object.freeze(['built 12 pages', 'broken: docs/guide.md#setup', '']),
  ran: Object.freeze([2018, 3017, 6012]),
  started: 'Started all three.',
  answers: Object.freeze(['The docs build finished.', 'The link check failed with exit code 1.']),
  gates: Object.freeze(['bgcmds-0', 'bgcmds-1', 'bgcmds-2']),
});
/* The calls and words of the midnotices turn: a command in the background and a monitor, whose notices come while a
   command in the foreground runs. */
/* The words, gate and token count of the thinkhold turn: a thought that lasts until its gate opens. */
const THINKHOLD = Object.freeze({
  stepMs: 1500,
  tokensPerStep: 120,
  done: 'The reader can stream each file a line at a time.',
  gate: 'thinkhold',
});
const MIDNOTICES = Object.freeze({
  background: Object.freeze({ command: 'npm run docs:build', description: 'Build the docs', run_in_background: true }),
  monitor: Object.freeze({ command: 'tail -f logs/app.log | grep --line-buffered ERROR', description: 'Errors in the app log', timeout_ms: 300000 }),
  events: Object.freeze(['ERROR upload timed out', 'ERROR retry failed', 'ERROR disk full']),
  wait: Object.freeze({ command: 'npm test', description: 'Run the tests' }),
  waitOutput: 'All 12 tests passed.',
  after: Object.freeze({ command: 'git status --short', description: 'Show the changes' }),
  afterOutput: ' M src/retry.js',
  done: 'The tests pass, and the app log shows three errors.',
});
const BRANCH = Object.freeze({ question: 'Which branch should the release notes cover?', header: 'Branch', multiSelect: false,
  options: Object.freeze([Object.freeze({ label: 'main', description: 'Everything merged since the last release' }),
    Object.freeze({ label: 'release/2.4', description: 'Only the fixes picked for the next patch' }),
    Object.freeze({ label: 'Both', description: 'One section for each branch' })]) });
const PLACE = Object.freeze({ question: 'Where should the release notes go?', header: 'Place', multiSelect: false,
  options: Object.freeze([Object.freeze({ label: 'CHANGELOG.md', description: 'At the top of the changelog' }),
    Object.freeze({ label: 'docs/releases/', description: 'A page of their own' })]) });
const CHECKS = Object.freeze({ question: 'Which checks should pass before the release?', header: 'Checks', multiSelect: true,
  options: Object.freeze([Object.freeze({ label: 'Unit tests', description: 'npm test' }), Object.freeze({ label: 'Lint', description: 'npm run lint' }),
    Object.freeze({ label: 'Docs build', description: 'npm run docs:build' }), Object.freeze({ label: 'End-to-end tests', description: 'npm run test:e2e' })]) });
const LAYOUT = Object.freeze({ question: 'Which layout should the release page use?', header: 'Layout', multiSelect: false,
  options: Object.freeze([Object.freeze({ label: 'Table', description: 'One row per change', preview: '| Change | PR |\n|---|---|\n| Split each file once | #41 |' }),
    Object.freeze({ label: 'List', description: 'One line per change', preview: '- Split each file once (#41)' })]) });
/* BRANCH in other words, so that each case's question is found by its words alone. */
const branchAs = (question) => Object.freeze({ ...BRANCH, question });
/*
 * `[turn:cc-probe] ask <case>`: the model runs ASKROWS.first, then asks with AskUserQuestion the questions of
 * ASKROWS.cases[<case>] (one, two, multi, notes, other, esc, wait), and waits for the page's answer. With
 * CLAUDE_STAND_IN_LOG set, the answer goes to that log as a line { pid, askrows, case, answered }. The program's records
 * come as Claude Code 2.1.358 writes them, with the transcript on: the kinds only its transcript has (mode, atis-latch,
 * agent-name, api-request-route, api-request) before each request, a call-started record before each command's call
 * and none before the question's. An answer with answers gets the result 2.1.358 gives: its words ASKROWS.head, each
 * `"<question>"="<answer>"` (with ` notes: <notes>` after one the user wrote notes on, `annotations` of the answer, or
 * ASKROWS.notes on the notes case's option when the page sent none), and
 * ASKROWS.tail, with the parts of those words on its output (tool_result_meta parts) and in its transcript
 * (toolResultParts), its account { questions, answers, annotations? } and the user's decision; the model then runs
 * ASKROWS.after, whose result comes once gate ASKROWS.gate opens, and ends the turn with ASKROWS.done. A denial ends the
 * call in an error in the denial's words, and the model ends the turn with ASKROWS.refused.
 */
const ASKROWS = Object.freeze({
  opening: 'I will check the branch first.',
  first: Object.freeze({ command: 'git branch --show-current', description: 'Show the current branch' }),
  firstOutput: 'main',
  cases: Object.freeze({ one: [BRANCH], two: [branchAs('Which branch should the summary cover?'), PLACE], multi: [CHECKS], notes: [LAYOUT],
    other: [branchAs('Which branch should the hotfix notes cover?')], esc: [branchAs('Which branch should the patch notes cover?')],
    wait: [branchAs('Which branch should the upgrade notes cover?'), PLACE] }),
  /* The notes of the notes case's answer, which the program keeps when the user wrote them where its questions allow
     notes (its terminal); a page that sends none gets them in the result, so that each page shows notes it reads. */
  notes: 'Keep the PR column narrow.',
  after: Object.freeze({ command: 'git log --oneline -3', description: 'Show the latest commits' }),
  afterOutput: 'c41e2a1 Split each file once\n9b07d3f Stream files over 5 MB\n2a5f0c8 Update the docs',
  done: 'Noted, I will write the release notes that way.',
  refused: 'No answer, so I left the release notes as they are.',
  gate: 'ask-after',
  /* `[turn:cc-probe] deny`: a command that asks for permission, which the probe declines. */
  deny: Object.freeze({ command: 'rm -rf build/output', description: 'Clear the build output' }),
  denied: 'Left the build output as it is.',
  head: 'The user answered: ',
  tail: '. Read the answers carefully \u2014 they may request clarification, changes, or that you not proceed \u2014 and follow what they actually say.',
});
/*
 * `[turn:cc-probe] ends <case>`: the model writes ENDS.opening and makes the calls ENDS.cases[<case>] names, one after
 * another, each ending as its step says, then ends the turn with `Finished the <case> case.`; a turn whose last step is
 * `stop` ends where it is stopped. The steps:
 *   ok        a command that succeeds
 *   fail      a command that fails with an exit code
 *   failread  a read of a file that is not there, which fails with no exit code
 *   blocked   a command auto mode refuses, its result in the program's words for that, marked automode-blocked
 *   deny      a command that asks for permission, which the probe declines
 *   stop      a command that runs until the probe stops the turn (the interrupt), which ends stopped while it ran
 *   plan      a plan to approve (ExitPlanMode), which the probe declines
 *   ask       a question (AskUserQuestion), which the probe declines
 *   speak     the model writes ENDS.speaking and goes on writing until the probe stops the turn; it ends as the program
 *             ends a turn stopped while the model writes: the message "[Request interrupted by user]" and a result
 *             whose terminal reason is aborted_streaming
 *   waitstop  a command that asks for permission, the turn stopped while it waits (the stop button): the request is
 *             withdrawn, the call ends with the program's words for a call it did not run, marked stopped_before_run,
 *             and the turn with the message INTERRUPT and a result whose terminal reason is aborted_tools
 *   askstop   a question, the turn stopped while it waits: the request is withdrawn, the call ends with INTERRUPT as
 *             its error, and the turn as waitstop's
 *   denystop  a command that asks for permission, which the probe declines; an answer that asks to interrupt ends the
 *             turn as the program ends one the user's answer stopped (the words for a call it did not run, INTERRUPT,
 *             aborted_tools), one that does not goes on as `deny` does
 * A declined step goes on to the next, as the model goes on after a denial it can work around. With CLAUDE_STAND_IN_LOG
 * set, the answer to each request goes to that log as a line { pid, ends, step, answered }.
 */
const ENDS = Object.freeze({
  opening: 'I will work through the steps.',
  ok: Object.freeze({ command: 'npm run lint', description: 'Lint the code' }),
  okOutput: 'No problems found.',
  fail: Object.freeze({ command: 'npm run build', description: 'Build the project' }),
  failOutput: 'Exit code 1\nsrc/index.ts(3,1): error TS1005: \';\' expected.',
  missing: 'notes/missing.md',
  missingOutput: 'File does not exist.',
  blocked: Object.freeze({ command: 'curl -X POST https://example.com/deploy', description: 'Deploy the build' }),
  blockedOutput: 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: deploying is outside what the task asked for. If you have other tasks that don\'t depend on this action, continue working on those.',
  deny: Object.freeze({ command: 'rm -rf build/output', description: 'Clear the build output' }),
  long: Object.freeze({ command: 'npm run test:e2e', description: 'Run the end-to-end tests' }),
  speaking: 'The parser splits each file once, and I am now writing up how the split could stream instead',
  speakStopped: '[Request interrupted by user]',
  plan: '1. Split the parser into a module of its own.\n2. Add tests for each rule.',
  question: Object.freeze({ question: 'Which branch should the changelog cover?', header: 'Branch', multiSelect: false,
    options: Object.freeze([Object.freeze({ label: 'main', description: 'Everything merged since the last release' }),
      Object.freeze({ label: 'release/2.4', description: 'Only the fixes picked for the next patch' })]) }),
  cases: Object.freeze({
    'fail-cmd': ['ok', 'fail'], 'fail-read': ['failread'], blocked: ['blocked'], 'deny-cmd': ['deny'], stop: ['stop'], 'deny-plan': ['plan'],
    'deny-ask': ['ask'], 'fail-blocked': ['fail', 'blocked'], 'blocked-deny': ['blocked', 'deny'], 'fail-deny': ['fail', 'deny'],
    'deny-ask-cmd': ['deny', 'ask'], 'blocked-ask': ['blocked', 'ask'], 'fail-stop': ['fail', 'stop'], 'deny-stop': ['deny', 'stop'],
    'blocked-plan': ['blocked', 'plan'],
    speak: ['speak'], 'ok-speak': ['ok', 'speak'], 'wait-stop': ['waitstop'], 'ask-stop': ['askstop'], 'deny-end': ['denystop'],
  }),
});
const DENIED = "The user doesn't want to proceed with this tool use.";
/* Appends `rec` as it stands, with the session's id, to the transcript the stand-in keeps (CLAUDE_STAND_IN_TRANSCRIPT=1):
   a record of a kind the program writes without a uuid or a parent. */
function rawRecord(ctx, rec) {
  if (process.env.CLAUDE_STAND_IN_TRANSCRIPT !== '1') return;
  const { transcriptOf } = require('../claude-stand-in');
  const sessionId = ctx.base().session_id;
  const file = transcriptOf(sessionId, ctx.cwd);
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, `${JSON.stringify({ ...rec, sessionId })}\n`); } catch (_) { /* no transcript */ }
}
/* The records 2.1.358 writes before each request to the model, made up but in its shapes. */
function requestRecords(ctx) {
  rawRecord(ctx, { type: 'mode', mode: 'normal' });
  rawRecord(ctx, { type: 'atis-latch', atis: '' });
  rawRecord(ctx, { type: 'agent-name', agentName: 'release-notes' });
  rawRecord(ctx, { type: 'api-request-route', provider: 'bedrock', credential: 'cloud' });
  rawRecord(ctx, { type: 'api-request', id: crypto.randomUUID(), timestamp: new Date().toISOString(), version: '2.1.358', querySource: 'sdk',
    shapeHash: crypto.randomBytes(8).toString('hex'), params: { model: ctx.model, max_tokens: 128000 }, thread: { type: 'none' }, echoWireToolInputs: false,
    base: crypto.randomBytes(8).toString('hex'), keep: 12 });
}
/* The call-started record 2.1.358 writes as a command's call begins. */
function callStarted(ctx, toolUseId, name, input) {
  rawRecord(ctx, { type: 'call-started', timestamp: new Date().toISOString(), toolUseId, name, input, promptUuid: crypto.randomUUID(), lastRowUuid: crypto.randomUUID() });
}
/* The result words of an answer, as 2.1.358 writes them, and their parts: [{ kind, length }]. */
function answerWords(questions, answers, annotations) {
  const parts = [];
  let words = '';
  const put = (kind, text) => { if (text) { parts.push({ kind, length: text.length }); words += text; } };
  put('wording', ASKROWS.head);
  questions.filter((q) => typeof answers[q.question] === 'string').forEach((q, i) => {
    if (i) put('wording', ', ');
    put('wording', '"');
    put('question', q.question);
    put('wording', '"="');
    put('answer', answers[q.question]);
    put('wording', '"');
    const notes = annotations && annotations[q.question] && typeof annotations[q.question].notes === 'string' ? annotations[q.question].notes : '';
    if (notes) put('wording', ` notes: ${notes}`);
  });
  put('wording', ASKROWS.tail);
  return { words, parts };
}
/* The notice the program gives the model once a command it ran in the background (task `taskId`, call `toolId`,
   output in `file`) has ended with `status` and `summary`, as its transcript writes it. */
const commandNotice = (taskId, toolId, file, status, summary) => ['<task-notification>', `<task-id>${taskId}</task-id>`, `<tool-use-id>${toolId}</tool-use-id>`,
  `<output-file>${file}</output-file>`, `<status>${status}</status>`, `<summary>${summary}</summary>`, '</task-notification>'].join('\n');
/* The notice the program gives the model once subagent `title` that ran in the background (task `taskId`, call
   `toolId`) has finished with `report` and usage `usage`, as its transcript writes it. */
const agentNotice = (taskId, toolId, title, report, usage) => ['<task-notification>', `<task-id>${taskId}</task-id>`, `<tool-use-id>${toolId}</tool-use-id>`,
  '<status>completed</status>', `<summary>Agent "${title}" finished</summary>`, `<result>${report}</result>`,
  `<usage><subagent_tokens>${usage.total_tokens}</subagent_tokens><tool_uses>${usage.tool_uses}</tool_uses><duration_ms>${usage.duration_ms}</duration_ms></usage>`,
  '</task-notification>'].join('\n');

/* stopNow: whether an interrupt request came since the stoppable turn began; wake: what lets that turn go on. */
let stopNow = false;
let wake = null;
function interrupted() {
  stopNow = true;
  const w = wake;
  wake = null;
  if (w) w();
}

async function slowAnswer(ctx, text) {
  const msgId = ctx.id('msg');
  const stream = (event) => ctx.out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msgId, ...ctx.base() });
  stream({ type: 'message_start', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [], usage: ctx.usage } });
  stream({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  const words = text.split(/(?<= )/);
  for (let i = 0; i < words.length; i += 3) {
    stream({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words.slice(i, i + 3).join('') } });
    await wait(STEP_MS);
  }
  ctx.out({ type: 'assistant', message: { model: ctx.model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text }] }, parent_tool_use_id: null, ...ctx.base() });
  stream({ type: 'content_block_stop', index: 0 });
  stream({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: ctx.usage });
  stream({ type: 'message_stop' });
}

async function play(ctx, words) {
  const what = String(words || '').trim().split(/\s+/)[0];
  if (what === 'compact') {
    ctx.out({ type: 'system', subtype: 'status', status: 'compacting', ...ctx.base() });
    await kit.gate('compact');
    ctx.out({ type: 'system', subtype: 'compact_boundary', compact_metadata: { trigger: 'manual', pre_tokens: 48210 }, ...ctx.base() });
    ctx.out({ type: 'user', isSynthetic: true, message: { role: 'user', content: [{ type: 'text', text: SUMMARY }] }, parent_tool_use_id: null, ...ctx.base() });
    ctx.out({ type: 'system', subtype: 'status', status: null, ...ctx.base() });
    ctx.end('');
  } else if (what === 'todo') {
    const first = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: 'I will keep the work in a task list.' }, { type: 'tool_use', id: first, name: 'TodoWrite', input: { todos: TODOS } }], 'tool_use');
    ctx.result(first, 'Todos have been modified successfully.', { oldTodos: [], newTodos: TODOS });
    await kit.gate('todo');
    const next = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: 'The first step is done.' }, { type: 'tool_use', id: next, name: 'TodoWrite', input: { todos: TODOS_NEXT } }], 'tool_use');
    ctx.result(next, 'Todos have been modified successfully.', { oldTodos: TODOS, newTodos: TODOS_NEXT });
    ctx.answer([{ type: 'text', text: 'Now on the streaming.' }], 'end_turn');
    ctx.end('Now on the streaming.');
  } else if (what === 'stoppable') {
    stopNow = false;
    const call = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: STOPPABLE.opening }, { type: 'tool_use', id: call, name: 'Bash', input: { command: STOPPABLE.command, description: STOPPABLE.description } }], 'tool_use');
    const stopped = stopNow ? Promise.resolve('stopped') : new Promise((resolve) => { wake = () => resolve('stopped'); });
    const how = await Promise.race([kit.gate('stoppable').then(() => 'ran'), stopped]);
    wake = null;
    if (how !== 'stopped') {
      ctx.result(call, STOPPABLE.output, { stdout: STOPPABLE.output, stderr: '', interrupted: false, isImage: false });
      ctx.answer([{ type: 'text', text: STOPPABLE.done }], 'end_turn');
      ctx.end(STOPPABLE.done);
      return;
    }
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: STOPPED, is_error: true }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
      tool_result_meta: [{ id: call, non_execution_kind: 'user-rejected', call_ended: 'stopped_during_run' }] });
    ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolCallEnded: 'stopped_during_run' });
    const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
    ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
    ctx.keep({ type: 'user', message: note });
    ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
  } else if (what === 'substeps') {
    const S = SUBSTEPS;
    const agent = ctx.id('toolu');
    const task = ctx.id('task');
    const sub = (blocks, stop = 'tool_use') => ctx.answer(blocks, stop, agent);
    const done = (id, content) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: false }] },
      parent_tool_use_id: agent, ...ctx.base() });
    /* A call by the subagent: done with `content`, or left running when no `content` is given. */
    const call = (name, input, content) => {
      const id = ctx.id('toolu');
      sub([{ type: 'tool_use', id, name, input }]);
      if (content !== undefined) done(id, content);
      return id;
    };
    ctx.answer([{ type: 'text', text: S.opening }, { type: 'tool_use', id: agent, name: 'Agent', input: S.agent }], 'tool_use');
    kit.sys(ctx, 'task_started', { task_id: task, tool_use_id: agent, task_type: 'local_agent', is_backgrounded: false, description: S.agent.description });
    sub([{ type: 'text', text: S.first }]);
    await kit.gate(S.gates[0]);
    call('Read', { file_path: path.join(ctx.cwd, S.read) }, '     1\tmodule.exports = 1;');
    call('Bash', S.plain, 'a.js');
    call('LS', { path: path.join(ctx.cwd, S.unknown) }, '- src/\n  - a.js');
    const running = call('Bash', S.running);
    await kit.gate(S.gates[1]);
    done(running, '1 passing');
    call('Grep', { pattern: S.search, path: path.join(ctx.cwd, S.unknown) }, 'No matches found');
    await kit.gate(S.gates[2]);
    call('Bash', S.last, 'nothing to commit, working tree clean');
    await kit.gate(S.gates[3]);
    sub([{ type: 'text', text: S.report }], 'end_turn');
    ctx.result(agent, [{ type: 'text', text: S.report }], { status: 'completed', prompt: S.agent.prompt, agentId: task, content: [{ type: 'text', text: S.report }],
      totalDurationMs: 4000, totalTokens: 3000, totalToolUseCount: 6 });
    ctx.answer([{ type: 'text', text: S.closing }], 'end_turn');
    ctx.end(S.closing);
  } else if (what === 'bgbutton') {
    const B = BGBUTTON;
    const bash = ctx.id('toolu');
    const agent = ctx.id('toolu');
    const bashTask = ctx.id('task');
    const agentTask = ctx.id('task');
    ctx.answer([{ type: 'text', text: B.opening }, { type: 'tool_use', id: bash, name: 'Bash', input: B.command }, { type: 'tool_use', id: agent, name: 'Agent', input: B.agent }], 'tool_use');
    kit.sys(ctx, 'task_started', { task_id: agentTask, tool_use_id: agent, task_type: 'local_agent', is_backgrounded: false, description: B.agent.description });
    ctx.answer([{ type: 'text', text: B.first }], 'tool_use', agent);
    await kit.gate(B.gates[0]);
    kit.sys(ctx, 'task_started', { task_id: bashTask, tool_use_id: bash, task_type: 'local_bash', is_backgrounded: false, description: B.command.description });
    await kit.gate(B.gates[1]);
    kit.sys(ctx, 'task_updated', { task_id: bashTask, patch: { status: 'completed', end_time: Date.now() } });
    ctx.result(bash, B.output, { stdout: B.output, stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: B.report }], 'end_turn', agent);
    kit.sys(ctx, 'task_updated', { task_id: agentTask, patch: { status: 'completed', end_time: Date.now() } });
    ctx.result(agent, [{ type: 'text', text: B.report }], { status: 'completed', prompt: B.agent.prompt, agentId: agentTask, content: [{ type: 'text', text: B.report }],
      totalDurationMs: 4000, totalTokens: 3000, totalToolUseCount: 0 });
    ctx.answer([{ type: 'text', text: B.closing }], 'end_turn');
    ctx.end(B.closing);
  } else if (what === 'subrows') {
    const R = SUBROWS;
    const ends = /^\s*subrows\s+ends\b/.test(String(words || ''));
    const agents = ends ? [...R.agents, ...R.endings] : R.agents;
    const bash = ctx.id('toolu');
    const calls = agents.map(() => ctx.id('toolu'));
    const tasks = agents.map(() => ctx.id('task'));
    const away = agents.findIndex((a) => a.run_in_background === true);
    const ended = (i, text) => {
      ctx.answer([{ type: 'text', text }], 'end_turn', calls[i]);
      kit.sys(ctx, 'task_updated', { task_id: tasks[i], patch: { status: 'completed', end_time: Date.now() } });
      ctx.result(calls[i], [{ type: 'text', text }], { status: 'completed', prompt: agents[i].prompt, agentId: tasks[i], content: [{ type: 'text', text }],
        totalDurationMs: 4000, totalTokens: 3000, totalToolUseCount: 1 });
    };
    /* Call `i` of the turn's own ends with error `text`, as the program sends it and keeps it; `meta` its
       tool_result_meta entry, `kept` the part of it the transcript keeps. */
    const failedCall = (i, text, meta = null, kept = {}) => {
      const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: calls[i], content: text, is_error: true }] };
      ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${text}`, ...(meta ? { tool_result_meta: [{ id: calls[i], ...meta }] } : {}) });
      ctx.keep({ type: 'user', message, toolUseResult: `Error: ${text}`, ...kept });
    };
    ctx.answer([{ type: 'text', text: R.opening }, { type: 'tool_use', id: bash, name: 'Bash', input: R.command },
      ...agents.map((a, i) => ({ type: 'tool_use', id: calls[i], name: 'Agent', input: a }))], 'tool_use');
    kit.sys(ctx, 'background_tasks_changed', { tasks: [{ task_id: tasks[away], task_type: 'local_agent', description: agents[away].description, start_time: Date.now() }] });
    agents.forEach((a, i) => kit.sys(ctx, 'task_started', { task_id: tasks[i], tool_use_id: calls[i], task_type: 'local_agent',
      is_backgrounded: a.run_in_background === true, description: a.description }));
    ctx.result(calls[away], R.launched, { isAsync: true, status: 'async_launched', agentId: tasks[away], description: R.agents[away].description, prompt: R.agents[away].prompt });
    /* The first subagent reads a file, then the program counts its tokens; the second's summary and the fourth's
       tokens come in progress messages of their own. */
    const read = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: path.join(ctx.cwd, R.read) } }], 'tool_use', calls[0]);
    kit.sys(ctx, 'task_progress', { task_id: tasks[0], tool_use_id: calls[0], description: `Reading ${R.read}`, last_tool_name: 'Read', usage: R.usage[0] });
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: read, content: '     1\t# Guide', is_error: false }] },
      parent_tool_use_id: calls[0], ...ctx.base() });
    kit.sys(ctx, 'task_progress', { task_id: tasks[away], tool_use_id: calls[away], description: R.agents[away].description, summary: R.summary, last_tool_name: 'Bash', usage: R.usage[away] });
    kit.sys(ctx, 'task_progress', { task_id: tasks[3], tool_use_id: calls[3], description: R.agents[3].description, usage: R.usage[3] });
    /* The subagent whose call is to fail runs a command, and so does the one the user stops; both run until the
       first gate. */
    const lint = ctx.id('toolu');
    const rebuild = ctx.id('toolu');
    if (ends) {
      ctx.answer([{ type: 'tool_use', id: lint, name: 'Bash', input: R.lint }], 'tool_use', calls[5]);
      ctx.answer([{ type: 'tool_use', id: rebuild, name: 'Bash', input: R.rebuild }], 'tool_use', calls[6]);
    }
    await kit.gate(R.gates[0]);
    for (const i of [2, 3, 4]) ended(i, R.report);
    if (ends) {
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: lint, content: R.lintOutput, is_error: true }] },
        parent_tool_use_id: calls[5], ...ctx.base(), tool_use_result: `Error: ${R.lintOutput}` });
      kit.sys(ctx, 'task_updated', { task_id: tasks[5], patch: { status: 'failed', end_time: Date.now() } });
      failedCall(5, R.failed);
      /* The user stops the second subagent alone (stop_task), and the program ends it as Claude Code 2.1.351 does: its
         task is killed, the command it ran is declined, and its call ends with the program's stop line
         (SUBROWS.stopped), marked interrupted. The turn goes on. */
      kit.sys(ctx, 'task_updated', { task_id: tasks[6], patch: { status: 'killed', end_time: Date.now() } });
      kit.sys(ctx, 'task_notification', { task_id: tasks[6], tool_use_id: calls[6], status: 'stopped', summary: agents[6].description });
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: rebuild, content: DECLINED, is_error: true }] },
        parent_tool_use_id: calls[6], ...ctx.base(), tool_use_result: 'User rejected tool use' });
      failedCall(6, R.stopped, { non_execution_kind: 'interrupted', permission_decision: { decision: 'accept', source: 'config' } },
        { toolDenialKind: 'interrupted', permissionDecision: { decision: 'accept', source: 'config' }, toolDenialAfterRun: true });
    }
    await kit.gate(R.gates[1]);
    ctx.result(bash, R.output, { stdout: R.output, stderr: '', interrupted: false, isImage: false });
    ended(0, R.report);
    ctx.answer([{ type: 'text', text: R.closing }], 'end_turn');
    ctx.end(R.closing);
    /* The background subagent ends after the turn, at the last gate; with `ends`, the program then takes up the notice
       of its end in a turn of its own. */
    kit.gate(R.gates[2]).then((words) => {
      if (words === null) return;
      ctx.answer([{ type: 'text', text: R.awayReport }], 'end_turn', calls[away]);
      kit.sys(ctx, 'task_updated', { task_id: tasks[away], patch: { status: 'completed', end_time: Date.now() } });
      kit.sys(ctx, 'task_notification', { task_id: tasks[away], tool_use_id: calls[away], status: 'completed', summary: R.awayReport, summary_is_report: true,
        usage: R.awayUsage });
      kit.sys(ctx, 'background_tasks_changed', { tasks: [] });
      if (!ends) return;
      /* The program takes up the notice in a turn of its own, as Claude Code 2.1.351 does: it starts again, sending its
         init, and answers. Its output has no message for the notice, while its transcript keeps the notice as a record
         nobody typed, made by the task. */
      const notice = agentNotice(tasks[away], calls[away], agents[away].description, R.awayReport, R.awayUsage);
      const recordedAt = new Date().toISOString();
      ctx.keep({ type: 'user', uuid: crypto.randomUUID(), timestamp: recordedAt, origin: { kind: 'task-notification', producer: 'session-task' }, promptSource: 'system',
        turnOrigin: 'task_notification', message: { role: 'user', content: notice } });
      ctx.out({ type: 'system', subtype: 'init', model: ctx.model, tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, ...ctx.base() });
      ctx.answer([{ type: 'text', text: R.takenUp }], 'end_turn');
      ctx.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: 0,
        usage: ctx.usage, num_turns: 1, result: R.takenUp, ...ctx.base() });
    });
  } else if (what === 'bgcmds') {
    const B = BGCMDS;
    const calls = B.commands.map(() => ctx.id('toolu'));
    const tasks = B.commands.map(() => ctx.id('task'));
    const runs = B.commands.map(() => ctx.id('run'));
    const files = tasks.map((t, i) => { const f = kit.fileOf(`${t}.output`); try { fs.writeFileSync(f, B.outputs[i] ? `${B.outputs[i]}\n` : ''); } catch (_) { /* no file */ } return f; });
    /* The tasks running in the background, as the program lists them each time the list changes. */
    const away = new Map();
    const listed = () => kit.sys(ctx, 'background_tasks_changed', { tasks: [...away.values()] });
    ctx.answer([{ type: 'text', text: B.opening }, ...B.commands.map((c, i) => ({ type: 'tool_use', id: calls[i], name: 'Bash', input: c }))], 'tool_use');
    B.commands.forEach((c, i) => {
      away.set(tasks[i], { task_id: tasks[i], run_id: runs[i], task_type: 'local_bash', description: c.description, start_time: Date.now() });
      listed();
      kit.sys(ctx, 'task_started', { task_id: tasks[i], run_id: runs[i], tool_use_id: calls[i], description: c.description, is_backgrounded: true, task_type: 'local_bash' });
      kit.backgroundResult(ctx, calls[i], tasks[i], files[i]);
    });
    ctx.answer([{ type: 'text', text: B.started }], 'end_turn');
    ctx.end(B.started);
    /* Ends command `i`: its task gets `status` ('completed', 'failed' or 'killed'), and its notice gets status `told`
       and `summary`. With `answer`, the program then takes up the notice in a turn of its own, with no message for it
       on its output and the notice kept in its transcript. For a command the app stopped, the model is told, but no
       record of the notice is kept and no turn runs, as in Claude Code 2.1.351. */
    const ended = (i, status, told, summary, answer) => {
      kit.sys(ctx, 'task_updated', { task_id: tasks[i], run_id: runs[i], patch: { status, end_time: Date.now() } });
      kit.sys(ctx, 'task_notification', { task_id: tasks[i], run_id: runs[i], tool_use_id: calls[i], status: told, output_file: files[i], summary, duration_ms: B.ran[i] });
      away.delete(tasks[i]);
      listed();
      if (!answer) return;
      ctx.keep({ type: 'user', uuid: crypto.randomUUID(), timestamp: new Date().toISOString(), origin: { kind: 'task-notification', producer: 'session-task', runId: runs[i] },
        promptSource: 'system', rowSource: 'recorded', turnOrigin: 'task_notification', message: { role: 'user', content: commandNotice(tasks[i], calls[i], files[i], told, summary) } });
      ctx.out({ type: 'system', subtype: 'init', model: ctx.model, tools: ['Bash', 'Read', 'Agent'], cwd: ctx.cwd, ...ctx.base() });
      ctx.answer([{ type: 'text', text: answer }], 'end_turn');
      ctx.end(answer);
    };
    (async () => {
      if ((await kit.gate(B.gates[0])) === null) return;
      ended(0, 'completed', 'completed', `Background command "${B.commands[0].description}" completed (exit code 0)`, B.answers[0]);
      if ((await kit.gate(B.gates[1])) === null) return;
      ended(1, 'failed', 'failed', `Background command "${B.commands[1].description}" failed with exit code 1`, B.answers[1]);
      if ((await kit.gate(B.gates[2])) === null) return;
      ended(2, 'killed', 'stopped', B.commands[2].description, '');
    })();
  } else if (what === 'thinkhold') {
    /* A thinking block that shows no words, as the program streams one when it does not show the model's thinking, with
       its running count of the block's tokens (a thinking_tokens system message) every THINKHOLD.stepMs. */
    const close = kit.thinking(ctx, '');
    let open = true;
    const ended = kit.gate(THINKHOLD.gate).then(() => { open = false; });
    for (let n = 1; open; n++) {
      ctx.out({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: n * THINKHOLD.tokensPerStep, ...ctx.base() });
      await Promise.race([ended, wait(THINKHOLD.stepMs)]);
    }
    close([{ type: 'text', text: THINKHOLD.done }], 'end_turn');
    ctx.end(THINKHOLD.done);
  } else if (what === 'midnotices') {
    const N = MIDNOTICES;
    const [bgCall, monCall, waitCall, afterCall] = [0, 1, 2, 3].map(() => ctx.id('toolu'));
    const [bgTask, monTask, waitTask] = [0, 1, 2].map(() => ctx.id('task'));
    const [bgRun, monRun] = [0, 1].map(() => ctx.id('run'));
    const bgFile = kit.fileOf(`${bgTask}.output`);
    const monFile = kit.fileOf(`${monTask}.output`);
    try { fs.writeFileSync(bgFile, 'built 12 pages\n'); fs.writeFileSync(monFile, `${N.events.join('\n')}\n`); } catch (_) { /* no file */ }
    const away = new Map();
    const listed = () => kit.sys(ctx, 'background_tasks_changed', { tasks: [...away.values()] });
    const ran = (id, out) => ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
    ctx.answer([{ type: 'tool_use', id: bgCall, name: 'Bash', input: N.background }], 'tool_use');
    away.set(bgTask, { task_id: bgTask, run_id: bgRun, task_type: 'local_bash', description: N.background.description, start_time: Date.now() });
    listed();
    kit.sys(ctx, 'task_started', { task_id: bgTask, run_id: bgRun, tool_use_id: bgCall, description: N.background.description, is_backgrounded: true, task_type: 'local_bash' });
    kit.backgroundResult(ctx, bgCall, bgTask, bgFile);
    ctx.answer([{ type: 'tool_use', id: monCall, name: 'Monitor', input: N.monitor }], 'tool_use');
    away.set(monTask, { task_id: monTask, run_id: monRun, task_type: 'local_bash', description: N.monitor.description, start_time: Date.now() });
    listed();
    kit.sys(ctx, 'task_started', { task_id: monTask, run_id: monRun, tool_use_id: monCall, description: N.monitor.description, is_backgrounded: true, task_type: 'local_bash' });
    ctx.result(monCall, `Monitor started (task ${monTask}, expires in 5m unless the source ends first; you get one notice at expiry \u2014 re-arm if you still need the watch). `
      + 'You will be notified on each event. Keep working \u2014 do not poll or sleep. Events may arrive while you are waiting for the user \u2014 an event is not their reply.',
    { taskId: monTask, timeoutMs: N.monitor.timeout_ms, persistent: false });
    ctx.answer([{ type: 'tool_use', id: waitCall, name: 'Bash', input: N.wait }], 'tool_use');
    kit.sys(ctx, 'task_started', { task_id: waitTask, run_id: ctx.id('run'), tool_use_id: waitCall, description: N.wait.description, is_backgrounded: false, task_type: 'local_bash' });
    await new Promise((r) => setTimeout(r, 800));
    /* While the command runs: the background command completes, and the monitor's stream ends. */
    const bgSummary = `Background command "${N.background.description}" completed (exit code 0)`;
    kit.sys(ctx, 'task_updated', { task_id: bgTask, run_id: bgRun, patch: { status: 'completed', end_time: Date.now() } });
    kit.sys(ctx, 'task_notification', { task_id: bgTask, run_id: bgRun, tool_use_id: bgCall, status: 'completed', output_file: bgFile, summary: bgSummary, duration_ms: 5020 });
    away.delete(bgTask);
    listed();
    await new Promise((r) => setTimeout(r, 800));
    const monSummary = `Monitor "${N.monitor.description}" stream ended`;
    kit.sys(ctx, 'task_updated', { task_id: monTask, run_id: monRun, patch: { status: 'completed', end_time: Date.now() } });
    kit.sys(ctx, 'task_notification', { task_id: monTask, run_id: monRun, tool_use_id: monCall, status: 'completed', output_file: monFile, summary: monSummary, duration_ms: 9022 });
    away.delete(monTask);
    listed();
    await new Promise((r) => setTimeout(r, 800));
    kit.sys(ctx, 'task_notification', { task_id: waitTask, status: 'completed', output_file: '', summary: N.wait.description, duration_ms: 2400 });
    ran(waitCall, N.waitOutput);
    /* The notices the program takes up after that result, in the order they came: replayed on its output and kept as
       queued_command attachments. */
    const notices = [
      { run: bgRun, text: commandNotice(bgTask, bgCall, bgFile, 'completed', bgSummary) },
      ...N.events.slice(0, -1).map((e) => ({ run: '', text: ['<task-notification>', `<task-id>${monTask}</task-id>`, `<summary>Monitor event: "${N.monitor.description}"</summary>`, `<event>${e}</event>`, '</task-notification>'].join('\n') })),
      { run: monRun, text: ['<task-notification>', `<task-id>${monTask}</task-id>`, `<tool-use-id>${monCall}</tool-use-id>`, `<output-file>${monFile}</output-file>`, '<status>completed</status>',
        `<summary>${monSummary}</summary>`, `<event>${N.events[N.events.length - 1]}</event>`, '</task-notification>'].join('\n') },
    ];
    for (const n of notices) {
      const uuid = crypto.randomUUID();
      const at = new Date().toISOString();
      const origin = { kind: 'task-notification', producer: 'session-task', ...(n.run ? { runId: n.run } : {}) };
      ctx.out({ type: 'user', message: { role: 'user', content: n.text }, parent_tool_use_id: null, ...ctx.base(), uuid, timestamp: at, isReplay: true, origin });
      ctx.keep({ type: 'attachment', attachment: { type: 'queued_command', prompt: n.text, source_uuid: uuid, delivery_id: crypto.randomUUID(), commandMode: 'task-notification', origin,
        rowSource: 'recorded', timestamp: at }, timestamp: at });
    }
    ctx.answer([{ type: 'tool_use', id: afterCall, name: 'Bash', input: N.after }], 'tool_use');
    ran(afterCall, N.afterOutput);
    ctx.answer([{ type: 'text', text: N.done }], 'end_turn');
    ctx.end(N.done, { num_turns: 5 });
  } else if (what === 'deny') {
    const A = ASKROWS;
    const first = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: A.opening }, { type: 'tool_use', id: first, name: 'Bash', input: A.first }], 'tool_use');
    ctx.result(first, A.firstOutput, { stdout: A.firstOutput, stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
    const call = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: call, name: 'Bash', input: A.deny }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input: A.deny, tool_use_id: call });
    if (answer && answer.behavior === 'allow') ctx.result(call, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else {
      const said = answer && typeof answer.message === 'string' && answer.message ? answer.message : "The user doesn't want to proceed with this tool use.";
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: said, is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    }
    ctx.answer([{ type: 'text', text: A.denied }], 'end_turn');
    ctx.end(A.denied);
  } else if (what === 'ends') {
    const which = String(words || '').trim().split(/\s+/)[1] || 'fail-cmd';
    const steps = ENDS.cases[which] || ENDS.cases['fail-cmd'];
    const ran = (id, out) => ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
    /* A call's result that is an error, `account` its tool_use_result and `meta` what the program tells of it. */
    const failed = (id, content, account, meta = null, kept = {}) => {
      const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] };
      ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}) });
      ctx.keep({ type: 'user', message, toolUseResult: account, ...kept });
    };
    const declined = (id, answer) => {
      const said = answer && typeof answer.message === 'string' && answer.message ? answer.message : DENIED;
      failed(id, said, `Error: ${said}`);
    };
    const logged = (step, answer) => {
      if (!process.env.CLAUDE_STAND_IN_LOG) return;
      try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, ends: which, step, at: Date.now(), answered: answer })}\n`); } catch (_) { /* no log */ }
    };
    /* The turn's end once the user's answer or the stop ended it: the message INTERRUPT and aborted_tools. */
    const stoppedEnd = () => {
      const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
      ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
      ctx.keep({ type: 'user', message: note });
      ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
    };
    /* A call the program did not run, its request answered no or withdrawn: `ended` its call_ended, if any. */
    const notRun = (id, said, ended) => {
      const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: said, is_error: true }] };
      ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
        tool_result_meta: [{ id, non_execution_kind: 'user-rejected', ...(ended ? { call_ended: ended } : {}) }] });
      ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolDenialBeforeRun: true,
        ...(ended ? { toolCallEnded: ended } : {}) });
    };
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const id = ctx.id('toolu');
      const lead = i === 0 ? [{ type: 'text', text: ENDS.opening }] : [];
      const use = (name, input) => ctx.answer([...lead, { type: 'tool_use', id, name, input }], 'tool_use');
      if (step === 'ok') { use('Bash', ENDS.ok); ran(id, ENDS.okOutput); } else if (step === 'fail') {
        use('Bash', ENDS.fail);
        failed(id, ENDS.failOutput, `Error: ${ENDS.failOutput}`);
      } else if (step === 'failread') {
        use('Read', { file_path: path.join(ctx.cwd, ENDS.missing) });
        failed(id, ENDS.missingOutput, `Error: ${ENDS.missingOutput}`);
      } else if (step === 'blocked') {
        use('Bash', ENDS.blocked);
        failed(id, ENDS.blockedOutput, `Error: ${ENDS.blockedOutput}`, { non_execution_kind: 'automode-blocked' }, { toolDenialKind: 'automode-blocked' });
      } else if (step === 'deny') {
        use('Bash', ENDS.deny);
        const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input: ENDS.deny, tool_use_id: id });
        if (answer && answer.behavior === 'allow') ran(id, ''); else declined(id, answer);
      } else if (step === 'plan') {
        const input = { plan: ENDS.plan };
        use('ExitPlanMode', input);
        const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input, tool_use_id: id });
        if (answer && answer.behavior === 'allow') ctx.result(id, 'User has approved your plan. You can now start coding.', { plan: ENDS.plan, isAgent: false });
        else declined(id, answer);
      } else if (step === 'ask') {
        const input = { questions: [ENDS.question] };
        use('AskUserQuestion', input);
        const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: id });
        const given = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
        if (given) ctx.result(id, answerWords([ENDS.question], given).words, { questions: [ENDS.question], answers: given });
        else declined(id, answer);
      } else if (step === 'stop') {
        stopNow = false;
        use('Bash', ENDS.long);
        if (!stopNow) await new Promise((resolve) => { wake = resolve; });
        wake = null;
        const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: STOPPED, is_error: true }] };
        ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: 'User rejected tool use',
          tool_result_meta: [{ id, non_execution_kind: 'user-rejected', call_ended: 'stopped_during_run' }] });
        ctx.keep({ type: 'user', message, toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolCallEnded: 'stopped_during_run' });
        const note = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
        ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
        ctx.keep({ type: 'user', message: note });
        ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
        return;
      } else if (step === 'speak') {
        stopNow = false;
        ctx.answer([...lead, { type: 'text', text: ENDS.speaking }], 'end_turn');
        if (!stopNow) await new Promise((resolve) => { wake = resolve; });
        wake = null;
        const note = { role: 'user', content: [{ type: 'text', text: ENDS.speakStopped }] };
        ctx.out({ type: 'user', message: note, parent_tool_use_id: null, ...ctx.base() });
        ctx.keep({ type: 'user', message: note });
        ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming' });
        return;
      } else if (step === 'waitstop' || step === 'denystop') {
        stopNow = false;
        use('Bash', ENDS.deny);
        const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input: ENDS.deny, tool_use_id: id });
        logged(step, answer);
        if (answer && answer.behavior === 'allow') { ran(id, ''); continue; }
        const stops = stopNow || (answer && answer.cancelled === true);
        if (!stops && !(answer && answer.interrupt === true)) { declined(id, answer); continue; }
        notRun(id, answer && typeof answer.message === 'string' && answer.message ? answer.message : DECLINED, stops ? 'stopped_before_run' : '');
        stoppedEnd();
        return;
      } else if (step === 'askstop') {
        stopNow = false;
        const input = { questions: [ENDS.question] };
        use('AskUserQuestion', input);
        const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: id });
        logged(step, answer);
        const given = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
        if (given) { ctx.result(id, answerWords([ENDS.question], given).words, { questions: [ENDS.question], answers: given }); continue; }
        if (!stopNow && !(answer && (answer.cancelled === true || answer.interrupt === true))) { declined(id, answer); continue; }
        const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: INTERRUPT, is_error: true }] };
        ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base() });
        ctx.keep({ type: 'user', message, toolUseResult: `Error: ${INTERRUPT}` });
        stoppedEnd();
        return;
      }
    }
    const done = `Finished the ${which} case.`;
    ctx.answer([{ type: 'text', text: done }], 'end_turn');
    ctx.end(done, { num_turns: steps.length + 1 });
  } else if (what === 'ask') {
    const A = ASKROWS;
    const which = String(words || '').trim().split(/\s+/)[1] || 'one';
    const questions = A.cases[which] || A.cases.one;
    const first = ctx.id('toolu');
    requestRecords(ctx);
    callStarted(ctx, first, 'Bash', A.first);
    ctx.answer([{ type: 'text', text: A.opening }, { type: 'tool_use', id: first, name: 'Bash', input: A.first }], 'tool_use');
    ctx.result(first, A.firstOutput, { stdout: A.firstOutput, stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
    requestRecords(ctx);
    const call = ctx.id('toolu');
    const input = { questions };
    ctx.answer([{ type: 'tool_use', id: call, name: 'AskUserQuestion', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: call });
    if (process.env.CLAUDE_STAND_IN_LOG) {
      try { fs.appendFileSync(process.env.CLAUDE_STAND_IN_LOG, `${JSON.stringify({ pid: process.pid, askrows: true, case: which, at: Date.now(), answered: answer })}\n`); } catch (_) { /* no log */ }
    }
    const given = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers && typeof answer.updatedInput.answers === 'object' ? answer.updatedInput : null;
    /* Interrupted while it waited (the request withdrawn, { cancelled }): the call ends stopped and the turn with the
       interrupt's mark, as the program ends a turn the user stopped. Stopped outright, the program writes nothing more,
       and the call stays without a result. */
    if (answer && answer.cancelled === true) {
      const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: INTERRUPT, is_error: true }] };
      ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base() });
      ctx.keep({ type: 'user', message, toolUseResult: `Error: ${INTERRUPT}` });
      const mark = { role: 'user', content: [{ type: 'text', text: INTERRUPT }] };
      ctx.out({ type: 'user', message: mark, parent_tool_use_id: null, ...ctx.base() });
      ctx.keep({ type: 'user', message: mark });
      ctx.end('', { subtype: 'error_during_execution', is_error: true, stop_reason: 'tool_use', terminal_reason: 'aborted_tools' });
      return;
    }
    if (!given) {
      const said = answer && typeof answer.message === 'string' && answer.message ? answer.message : "The user doesn't want to proceed with this tool use.";
      const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: said, is_error: true }] };
      ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: `Error: ${said}` });
      ctx.keep({ type: 'user', message, toolUseResult: `Error: ${said}` });
      requestRecords(ctx);
      ctx.answer([{ type: 'text', text: A.refused }], 'end_turn');
      ctx.end(A.refused);
      return;
    }
    const sent = given.annotations && typeof given.annotations === 'object' && !Array.isArray(given.annotations) ? given.annotations : null;
    const picked = which === 'notes' ? questions[0].options.find((o) => o.label === given.answers[questions[0].question]) : null;
    const annotations = sent || (picked ? { [questions[0].question]: { notes: A.notes, ...(picked.preview ? { preview: picked.preview } : {}) } } : null);
    const account = { questions, answers: given.answers, ...(annotations ? { annotations } : {}) };
    const { words: said, parts } = answerWords(questions, given.answers, annotations);
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: said, is_error: false }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, tool_result_meta: [{ id: call, parts }] });
    ctx.keep({ type: 'user', message, toolUseResult: account, toolResultParts: parts, permissionDecision: { decision: 'accept', source: 'user_temporary', grantScope: 'once', reasonCode: 'unknown' } });
    requestRecords(ctx);
    const after = ctx.id('toolu');
    callStarted(ctx, after, 'Bash', A.after);
    ctx.answer([{ type: 'tool_use', id: after, name: 'Bash', input: A.after }], 'tool_use');
    await kit.gate(A.gate);
    ctx.result(after, A.afterOutput, { stdout: A.afterOutput, stderr: '', interrupted: false, isImage: false, noOutputExpected: false });
    requestRecords(ctx);
    ctx.answer([{ type: 'text', text: A.done }], 'end_turn');
    ctx.end(A.done, { num_turns: 3 });
  } else {
    for (const p of PARAGRAPHS) await slowAnswer(ctx, p);
    ctx.end(PARAGRAPHS[PARAGRAPHS.length - 1]);
  }
}

module.exports = { play, interrupted, SUMMARY, TODOS, TODOS_NEXT, PARAGRAPHS, STOPPABLE, STOPPED, INTERRUPT, SUBSTEPS, BGBUTTON, SUBROWS, BGCMDS, MIDNOTICES, THINKHOLD, ASKROWS, ENDS, answerWords };
