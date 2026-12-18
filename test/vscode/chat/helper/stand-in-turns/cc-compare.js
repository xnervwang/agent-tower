// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The live turns of the comparison of Claude Code's own panel and Agent Tower's Claude Code page (lib/cc-compare.js),
 * for `[turn:cc-compare] <state>`, on the stand-in claude program (../claude-stand-in.js) both pages start. The words
 * after the tag name the state the turn leaves the page in while the step takes its pictures:
 *
 *   running    the model says what it is about to do and calls Bash with LIVE.running.command, a long command of three
 *              lines; its result comes once the step opens gate `running` (t7-bg-kit.js gate())
 *   calls      the model calls Read, Grep, Glob, WebFetch, WebSearch and an MCP tool at once (LIVE.calls); their
 *              results come once the step opens gate `calls`
 *   steer      the model calls Bash; once the step opens gate `steer` the call's result comes and the turn takes up
 *              the messages typed meanwhile (the stand-in's takeWaiting()), says LIVE.steer.after and calls Bash again,
 *              whose result comes once gate `steer-end` opens
 *   approval   the same call of LIVE.approval.command, for which the program asks the page for permission; the turn
 *              ends once the page answers or the program's input closes
 *   question   an AskUserQuestion call with the one question of LIVE.question, waiting for its answer the same way
 *   plan       an ExitPlanMode call with the plan of LIVE.plan, for which the program asks the page to approve the plan
 *   retrying   the program retries its model call (api_retry, attempts 1 and 2 of 10, an overloaded provider) until
 *              gate `retrying` opens, then ends the turn in LIVE.error
 *   error      the model's answer is LIVE.error and the turn ends as an error
 *
 * Both pages run the same program with the same words, so they show the same turn; each has a folder of gates of its
 * own (the channel's or the wrapper's T7_BG_GATES), so the step opens one page's gate without the other's.
 */
const kit = require('./t7-bg-kit');

const LIVE = Object.freeze({
  running: Object.freeze({ opening: 'I will run the whole build with its log kept, which takes a while.',
    command: 'npm run build -- --workspaces --include-workspace-root --verbose 2>&1 \\\n  | tee build/logs/full-build-with-every-workspace-and-its-dependencies.log \\\n  | grep -E "warn|error|failed" --line-buffered',
    description: 'Run the full build and keep its log', output: 'Build finished: 14 workspaces, 0 errors.', done: 'The build finished with no errors.' }),
  approval: Object.freeze({ opening: 'I need to clear the build output before the next run.',
    command: 'rm -rf build/output && mkdir -p build/output', description: 'Clear the build output folder', done: 'Cleared.', refused: 'Left the build output as it is.' }),
  question: Object.freeze({ opening: 'One question before I start.',
    questions: Object.freeze([Object.freeze({ question: 'Which branch should the release notes cover?', header: 'Branch', multiSelect: false,
      options: Object.freeze([Object.freeze({ label: 'main', description: 'Everything merged since the last release' }),
        Object.freeze({ label: 'release/2.4', description: 'Only the fixes picked for the next patch' }),
        Object.freeze({ label: 'Both', description: 'One section for each branch' })]) })]),
    done: 'Got it.', refused: 'No answer, so I stopped.' }),
  calls: Object.freeze({ opening: 'I will look at the readers, the tests, the docs and the issue at once.', calls: Object.freeze([
    ['Read', { file_path: 'src/read.js' }], ['Grep', { pattern: 'readFileSync', path: 'src', output_mode: 'files_with_matches' }], ['Glob', { pattern: 'test/**/*.spec.js' }],
    ['WebFetch', { url: 'https://nodejs.org/api/readline.html', prompt: 'What does createInterface take?' }], ['WebSearch', { query: 'node stream large file line by line' }],
    ['mcp__tracker__get_issue', { id: 'PARSE-15' }]]), done: 'All six came back.' }),
  steer: Object.freeze({ opening: 'I will run the unit tests first.', command: 'npm test -- --reporter dot', description: 'Run the unit tests',
    output: '412 passing', after: 'Noted, I will update the changelog too.', next: 'git diff --stat CHANGELOG.md', nextDescription: 'Check the changelog',
    done: 'Tests pass and the changelog is updated.' }),
  plan: Object.freeze({ opening: 'Here is the plan.', plan: '## Plan\n\n1. Split each file once.\n2. Stream files over 5 MB.\n3. Update the docs and the changelog.',
    done: 'Starting on the plan.', refused: 'Kept planning.' }),
  error: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
});

const bash = (ctx, which) => {
  const call = ctx.id('toolu');
  const w = LIVE[which];
  ctx.answer([{ type: 'text', text: w.opening }, { type: 'tool_use', id: call, name: 'Bash', input: { command: w.command, description: w.description } }], 'tool_use');
  return call;
};

async function play(ctx, words) {
  const state = String(words || '').trim().split(/\s+/)[0];
  if (state === 'running') {
    const call = bash(ctx, 'running');
    await kit.gate('running');
    ctx.result(call, LIVE.running.output, { stdout: LIVE.running.output, stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: LIVE.running.done }], 'end_turn');
    ctx.end(LIVE.running.done);
  } else if (state === 'calls') {
    const path = require('path');
    const ids = LIVE.calls.calls.map(() => ctx.id('toolu'));
    const input = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, (k === 'file_path' || k === 'path') ? path.join(ctx.cwd, v) : v]));
    ctx.answer([{ type: 'text', text: LIVE.calls.opening }, ...LIVE.calls.calls.map(([name, x], i) => ({ type: 'tool_use', id: ids[i], name, input: input(x) }))], 'tool_use');
    await kit.gate('calls');
    ids.forEach((call) => ctx.result(call, 'Done.', {}));
    ctx.answer([{ type: 'text', text: LIVE.calls.done }], 'end_turn');
    ctx.end(LIVE.calls.done);
  } else if (state === 'steer') {
    const call = bash(ctx, 'steer');
    await kit.gate('steer');
    ctx.result(call, LIVE.steer.output, { stdout: LIVE.steer.output, stderr: '', interrupted: false, isImage: false });
    ctx.takeWaiting();
    const next = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: LIVE.steer.after }, { type: 'tool_use', id: next, name: 'Bash', input: { command: LIVE.steer.next, description: LIVE.steer.nextDescription } }], 'tool_use');
    await kit.gate('steer-end');
    ctx.result(next, ' CHANGELOG.md | 2 ++', { stdout: ' CHANGELOG.md | 2 ++', stderr: '', interrupted: false, isImage: false });
    ctx.answer([{ type: 'text', text: LIVE.steer.done }], 'end_turn');
    ctx.end(LIVE.steer.done);
  } else if (state === 'approval') {
    const call = bash(ctx, 'approval');
    const input = { command: LIVE.approval.command, description: LIVE.approval.description };
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: call });
    const allowed = !!answer && answer.behavior === 'allow';
    if (allowed) ctx.result(call, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
    else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: 'The user refused this call.', is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    const last = allowed ? LIVE.approval.done : LIVE.approval.refused;
    ctx.answer([{ type: 'text', text: last }], 'end_turn');
    ctx.end(last);
  } else if (state === 'question') {
    const call = ctx.id('toolu');
    const input = { questions: LIVE.question.questions };
    ctx.answer([{ type: 'text', text: LIVE.question.opening }, { type: 'tool_use', id: call, name: 'AskUserQuestion', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input, tool_use_id: call });
    const answers = answer && answer.behavior === 'allow' && answer.updatedInput && answer.updatedInput.answers ? answer.updatedInput.answers : null;
    if (answers) ctx.result(call, `User has answered your questions: ${Object.entries(answers).map(([k, v]) => `"${k}"="${v}"`).join(', ')}.`, { questions: LIVE.question.questions, answers });
    else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: 'The user refused this call.', is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    const last = answers ? LIVE.question.done : LIVE.question.refused;
    ctx.answer([{ type: 'text', text: last }], 'end_turn');
    ctx.end(last);
  } else if (state === 'plan') {
    const call = ctx.id('toolu');
    const input = { plan: LIVE.plan.plan };
    ctx.answer([{ type: 'text', text: LIVE.plan.opening }, { type: 'tool_use', id: call, name: 'ExitPlanMode', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'ExitPlanMode', input, tool_use_id: call });
    const allowed = !!answer && answer.behavior === 'allow';
    if (allowed) ctx.result(call, 'User has approved your plan. You can now start coding.', { plan: LIVE.plan.plan, isAgent: false });
    else ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: 'The user refused this call.', is_error: true }] }, parent_tool_use_id: null, ...ctx.base() });
    const last = allowed ? LIVE.plan.done : LIVE.plan.refused;
    ctx.answer([{ type: 'text', text: last }], 'end_turn');
    ctx.end(last);
  } else if (state === 'retrying') {
    for (const attempt of [1, 2]) {
      ctx.out({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, retry_delay_ms: 30000, error_status: 529, error: 'overloaded', ...ctx.base() });
    }
    await kit.gate('retrying');
    ctx.answer([{ type: 'text', text: LIVE.error }], 'end_turn');
    ctx.end(LIVE.error, { is_error: true });
  } else {
    ctx.answer([{ type: 'text', text: LIVE.error }], 'end_turn');
    ctx.end(LIVE.error, { is_error: true });
  }
}

module.exports = { play, LIVE };
