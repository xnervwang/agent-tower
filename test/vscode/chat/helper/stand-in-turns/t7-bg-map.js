// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t7-bg-map]`: the model leaves two pieces of
 * work running after its turn, a command run in the background with Bash's run_in_background, whose output goes to a
 * file, and a `claude --bg` session, which a Bash call starts. The program's launch line and hints are what Claude Code
 * 2.1.346 prints; the session's record (jobs/<job id>/state.json in the Claude Code folder) is written here, as the
 * session's own process would keep it, and kept fresh while the session works.
 *
 * The step opens gates to go on: MAP.more adds MAP.later to the command's output, MAP.taskEnd ends the command's task,
 * and MAP.sessionEnd ends the session with MAP.session.result.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');

const MAP = Object.freeze({
  opening: 'I will follow the build log in the background and start a claude --bg session to review the docs.',
  command: 'tail -f build.log',
  description: 'Follow the build log',
  output: ['[build] compiling src/sum.js', '[build] 1 of 3 steps done'],
  later: '[build] 2 of 3 steps done',
  launch: 'claude --bg "Review the docs folder and list the pages that are out of date"',
  launchDescription: 'Start a background session',
  closing: 'Both go on in the background.',
  /* A made-up job and session of the `claude --bg` session. */
  session: Object.freeze({ job: '7e3a91c4', sessionId: '4b1d2c3e-5f60-4718-9a2b-3c4d5e6f7081', name: 'Review the docs',
    intent: 'Review the docs folder and list the pages that are out of date.', detail: 'Reading docs/intro.md',
    result: 'Two pages are out of date: intro.md and setup.md.' }),
  more: 'map-more',
  taskEnd: 'map-task-end',
  sessionEnd: 'map-session-end',
});
/* How often the session's record says it is still at work: the engine takes a session whose record has not changed
   for two minutes, and has no process, as one that died. */
const FRESH_MS = 20000;

async function play(ctx) {
  const toolId = ctx.id('toolu'), taskId = ctx.id('task'), launchId = ctx.id('toolu');
  const file = kit.fileOf(`${taskId}.output`);
  fs.writeFileSync(file, `${MAP.output.join('\n')}\n`);
  ctx.answer([{ type: 'text', text: MAP.opening },
    { type: 'tool_use', id: toolId, name: 'Bash', input: { command: MAP.command, description: MAP.description, run_in_background: true } }], 'tool_use');
  kit.started(ctx, { taskId, toolId, description: MAP.description });
  kit.backgroundResult(ctx, toolId, taskId, file);

  const s = MAP.session;
  const dir = path.join(kit.claudeHome(), 'jobs', s.job);
  const created = new Date().toISOString();
  const record = (fields) => {
    const at = new Date().toISOString();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ state: 'working', detail: s.detail, name: s.name, intent: s.intent, tokens: 1840,
      sessionId: s.sessionId, createdAt: created, updatedAt: at, ...fields(at) }));
  };
  record(() => ({}));
  const fresh = setInterval(() => record(() => ({})), FRESH_MS);
  ctx.answer([{ type: 'tool_use', id: launchId, name: 'Bash', input: { command: MAP.launch, description: MAP.launchDescription } }], 'tool_use');
  const printed = [`backgrounded · ${s.job}`, `  claude attach ${s.job}   open in this terminal`, `  claude logs ${s.job}     show recent output`,
    `  claude stop ${s.job}     stop this session`].join('\n');
  ctx.result(launchId, printed, { stdout: printed, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: MAP.closing }], 'end_turn');
  ctx.end(MAP.closing);

  kit.gate(MAP.more).then((w) => { if (w !== null) fs.appendFileSync(file, `${MAP.later}\n`); });
  kit.endAt(ctx, MAP.taskEnd, { taskId, toolId, description: MAP.description, file });
  kit.gate(MAP.sessionEnd).then((w) => {
    clearInterval(fresh);
    if (w === null) return;
    record((at) => ({ state: 'done', detail: '', output: { result: s.result }, firstTerminalAt: at, lastTerminalAt: at }));
  });
}

module.exports = { play, MAP };
