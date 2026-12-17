// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step t7-bg-ends (test/vscode/chat/lib/t7-bg-ends.js) and its stand-in turn give the engine what it reads
 * on every system: the worker's Bash command is one whose session id the engine takes (background.js workerIdsIn(),
 * the only way off Linux), the launch's output names the session's job (launchesIn()), and the notice the step waits
 * for is the one the engine writes for a session that failed (notices.js noticeText()). The step is in the steps' table
 * and in ui-features.json.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const B = require(path.join(C, 'background.js'));
  const N = require(path.join(C, 'notices.js'));
  const chat = path.join(root, 'test', 'vscode', 'chat');
  const { ENDS } = require(path.join(chat, 'helper', 'stand-in-turns', 't7-bg-ends.js'));
  const step = fs.readFileSync(path.join(chat, 'lib', 't7-bg-ends.js'), 'utf8');

  eq(B.workerIdsIn(ENDS.workerCommand, ''), [ENDS.worker.sessionId], 't7-bg-ends: the worker\'s Bash command gives the engine the worker\'s session id');
  const printed = [`backgrounded · ${ENDS.session.job}`, `  claude attach ${ENDS.session.job}   open in this terminal`].join('\n');
  eq(B.launchesIn(printed), [ENDS.session.job], 't7-bg-ends: the launch\'s output names the session\'s job');
  eq(B.workerIdsIn(ENDS.launch, printed), [], 't7-bg-ends: the claude --bg launch is not taken for a worker');

  const text = N.noticeText([{ type: 'session', kind: 'failed', job: ENDS.session.job, name: ENDS.session.name, result: ENDS.session.error,
    endedAt: 1797000000000, goneAt: 1797000000000 }]);
  const head = /const NOTICE_HEAD = '([^']+)';/.exec(step);
  const news = /const NEWS = '([^']+)';/.exec(step);
  eq(!!head && head[1] === N.NOTICE_HEAD && text.startsWith(head[1]), true, 't7-bg-ends: the step waits for a message that begins with the engine\'s notice head');
  eq(!!news && text.includes(news[1]) && text.includes(ENDS.session.job), true, 't7-bg-ends: and that says what the engine says of a failed claude --bg session, with its job');

  const { NEEDS } = require(path.join(chat, 'lib', 'steps.js'));
  const features = JSON.parse(fs.readFileSync(path.join(chat, 'ui-features.json'), 'utf8'));
  const list = Array.isArray(features) ? features : features.features || [];
  eq(['t7-bg-ends' in NEEDS, list.some((f) => (f.steps || []).includes('t7-bg-ends'))], [true, true], 't7-bg-ends: the step is in the steps\' table and in ui-features.json');
};
