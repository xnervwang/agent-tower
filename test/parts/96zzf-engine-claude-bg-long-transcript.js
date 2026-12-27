// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The `claude --bg` sessions a long Claude Code conversation launched long ago, found again when its conversation is
 * opened anew (background.js createJobs fromTranscript, as follow.js and the session tracker ask it on opening): its
 * transcript is read at its end, and where that end does not reach a session that still runs, the transcript is read
 * where it is at that session's creation (launchesAround), so that the session stays in the conversation's agent map.
 * A session that ended is not looked for there, and neither is one of another conversation. The ids, pids and times
 * are made up; the transcript lines are shaped as Claude Code 2.1.354 writes them.
 */
const fs = require('fs');
const path = require('path');

const S = '6b5a4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c21';
const OTHER = '6b5a4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c22';
const RUNS = 'a1b2c3d4';
const ENDED = 'b2c3d4e5';
const ELSEWHERE = 'c3d4e5f6';

module.exports = async ({ eq, tmp, root }) => {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const home = tmp('bg-long-home');
  const project = path.join(home, 'projects', '-work-project');
  fs.mkdirSync(project, { recursive: true });
  fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
  const T0 = Date.parse('2026-12-20T10:00:00.000Z');
  const stamp = (ms) => new Date(ms).toISOString();
  /* A job's record, created at `at`, and, while it runs, its session record naming this process, which is alive. */
  const job = (id, at, running) => {
    fs.mkdirSync(path.join(home, 'jobs', id), { recursive: true });
    fs.writeFileSync(path.join(home, 'jobs', id, 'state.json'), JSON.stringify({ state: running ? 'working' : 'done', name: `Job ${id}`, intent: `Task ${id}`,
      sessionId: `${id}-0000-4000-8000-000000000000`.slice(0, 36), createdAt: stamp(at), updatedAt: stamp(at + 1000), ...(running ? {} : { lastTerminalAt: stamp(at + 2000), output: { result: 'Done.' } }) }));
    if (running) fs.writeFileSync(path.join(home, 'sessions', `${id.charCodeAt(0)}${process.pid}.json`), JSON.stringify({ kind: 'bg', jobId: id, pid: process.pid, procStart: '1', sessionId: '' }));
  };
  /* The Bash call that launched `ids` at `at`, and its result with the launch lines. */
  const launch = (tool, ids, at) => [
    { type: 'assistant', timestamp: stamp(at - 500), message: { role: 'assistant', content: [{ type: 'tool_use', id: tool, name: 'Bash', input: { command: `claude --bg "${ids.join(' ')}"` } }] } },
    { type: 'user', timestamp: stamp(at + 500), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: ids.map((id) => `backgrounded · ${id}\n  claude attach ${id}  open in this terminal`).join('\n') }] } },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n';
  /* Lines of talk, each a second later than the one before, past the end launchesInTranscript() reads. */
  const filler = (from, bytes) => {
    const pad = 'x'.repeat(2000);
    const out = [];
    let n = 0, at = from;
    while (n < bytes) { const l = JSON.stringify({ type: 'assistant', timestamp: stamp(at += 1000), message: { role: 'assistant', content: [{ type: 'text', text: pad }] } }); out.push(l); n += l.length + 1; }
    return { text: out.join('\n') + '\n', last: at };
  };
  /* The two launches 3 MB apart, farther than the part launchesAround() reads around either. */
  const pre = filler(T0, 200 * 1024);
  const a = pre.last + 1000;
  const mid = filler(a + 1000, 3 * 1024 * 1024);
  const b = mid.last + 1000;
  const post = filler(b + 1000, 9 * 1024 * 1024);
  job(RUNS, a, true);
  job(ENDED, b, false);
  fs.writeFileSync(path.join(project, `${S}.jsonl`), pre.text + launch('toolu_one', [RUNS], a) + mid.text + launch('toolu_two', [ENDED], b) + post.text);

  const jobs = B.createJobs({ dir: home });
  const found = jobs.fromTranscript(S).map((e) => [e.id, e.status, e.found === true]);
  eq(found, [[RUNS, 'running', true]],
    'a session that still runs, launched long before the end of a long transcript that is read, is found again where the transcript is at its creation; one that ended is not looked for');
  eq(B.launchesAround(path.join(project, `${S}.jsonl`), b, { known: () => true }).map((x) => x.id), [ENDED],
    'launchesAround reads the part of the transcript where it reaches a time, and finds the session launched then');

  /* A running session another conversation launched is not this one's. */
  job(ELSEWHERE, a + 30000, true);
  fs.writeFileSync(path.join(project, `${OTHER}.jsonl`), pre.text + launch('toolu_three', [ELSEWHERE], a + 30000) + mid.text + post.text);
  const again = B.createJobs({ dir: home }).fromTranscript(S).map((e) => e.id);
  eq(again, [RUNS], 'and a session another conversation launched is left to that one');
};
