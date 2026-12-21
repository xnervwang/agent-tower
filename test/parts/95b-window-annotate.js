// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/vscode/annotate.js, which turns a window test's output into annotations anyone can read without signing in:
 * its FAIL lines under the step they came in, and the step a run that never reached its summary stopped in. Also that
 * .github/workflows/vscode.yml keeps each window test's output in the file it then annotates, even when the job is
 * cancelled or times out: the run and chat jobs, and the segment job that runs a segment of a plan in their place.
 */
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, root }) => {
  const { annotations } = require(path.join(root, 'test', 'vscode', 'annotate.js'));
  const core = ['temporary root /tmp/x', '', '── alone', '  ok    one', '', '── first-start', '  FAIL  two: 50% done\r', '  note  three'];
  eq(annotations([...core, '', 'VS Code window: 1 passed, 1 failed, 1 notes; screenshots in /tmp/x/shots'].join('\n'), 'core'),
    ['::error title=core failed::first-start: two: 50%25 done'], 'a FAIL line becomes an error under the step it came in, escaped as GitHub reads it');
  eq(annotations(core.join('\n'), 'core'), ['::error title=core failed::first-start: two: 50%25 done', '::error title=core stopped::stopped in step first-start, before its summary line'],
    'a run cut off before its summary also names the step it was in');
  eq(annotations(['  step  agent-host', '  ok    x', '  step  host-detach', '  ok    y'].join('\n'), 'chat'), ['::error title=chat stopped::stopped in step host-detach, before its summary line'],
    'the chat test\'s steps are read too');
  eq([annotations('── a\n  ok    b\n\nVS Code window: 1 passed, 0 failed, 0 notes\n', 'core'), annotations('', 'core')],
    [[], ['::error title=core stopped::stopped before its first step and before its summary line']], 'a run that passed gives none, and one that printed nothing says so');
  eq(annotations(Array.from({ length: 12 }, (_, i) => `  FAIL  f${i}`).concat('look run: 0 passed, 12 failed, 0 notes').join('\n'), 'core').length, 10, 'at most ten FAIL lines');

  const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'vscode.yml'), 'utf8');
  const job = (name) => (yml.split(/\n  (?=[\w-]+:\n)/).find((j) => j.startsWith(`${name}:\n`)) || '');
  const kept = (j) => [...j.matchAll(/node test\/vscode\/(?:chat\/)?run\.js[^\n]*\| tee (\S+)\n/g)].map((m) => m[1]);
  const annotated = (j) => { const m = /- name: Annotate the failures\n\s+if: always\(\)\n\s+shell: bash\n\s+run: node test\/vscode\/annotate\.js ([^\n]+)\n/.exec(j); return m ? m[1].split(/\s+/) : null; };
  eq([...new Set(kept(job('run')))], ['core.txt'], 'the run job keeps the output of each of its window test steps in core.txt');
  eq(kept(job('chat')), ['chat.txt', 'chat-restricted.txt'], 'the chat job keeps each of its two runs in a file of its own');
  eq([...new Set(kept(job('segment')))], ['"$SEGMENT.txt"'], 'the segment job keeps the output of its segment, whichever window test it is of, in a file named after the segment');
  eq([annotated(job('run')), annotated(job('chat')), annotated(job('segment'))], [['core.txt'], ['chat.txt', 'chat-restricted.txt'], ['"$SEGMENT.txt"']],
    'and each job annotates those files in a step that runs even when the job is cancelled or times out');
  eq(['run', 'chat', 'segment'].map((n) => (job(n).match(/\| tee /g) || []).length === (job(n).match(/set -o pipefail/g) || []).length), [true, true, true],
    'each kept run still fails its step when the test fails (pipefail)');
};
