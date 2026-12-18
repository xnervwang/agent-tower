// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for the window step cx-cards (test/vscode/chat/lib/cx-cards.js), loaded through
 * FAKE_CODEX_EXTRA with lib/cx-timeline-rows.js's:
 *
 *   turn/start "cl-ask"        Codex's question as it asks one by default (request_user_input): not isBlocking, with no
 *                              autoResolutionMs, "Which environment should I deploy to?" with Staging and Production;
 *                              the reply names the answer it got ("You picked Staging.")
 *   turn/start "cl-ask hold"   the same question, asked only once the file CL_CARDS_GATE names is there, so that the
 *                              step can put the keyboard where it wants before the question comes
 *   hooks/list                 one hook of the user's configuration that waits for the user's trust
 */
const fs = require('fs');

const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
const QUESTION = { id: 'env', header: 'Target', question: 'Which environment should I deploy to?', isOther: true, isSecret: false,
  options: [{ label: 'Staging', description: 'The test servers' }, { label: 'Production', description: 'The live servers' }] };
const HOOK = { key: 'user:hooks.json:preToolUse:0:0', eventName: 'preToolUse', handlerType: 'command', command: 'echo checked', matcher: 'Bash', source: 'user',
  sourcePath: '/home/u/.codex/hooks.json', pluginId: null, currentHash: 'sha256:cl1', displayOrder: 0, isManaged: false, timeoutSec: 30, statusMessage: 'Check commands',
  enabled: true, trustStatus: 'untrusted' };
/* How long the question waits for the gate at most, and how often it looks. */
const GATE_MS = 60000;
const GATE_EVERY_MS = 50;

/* Resolves once the gate file is there, or after GATE_MS. */
function gate() {
  const file = process.env.CL_CARDS_GATE || '';
  const until = Date.now() + GATE_MS;
  return new Promise((resolve) => {
    const look = () => { if (!file || fs.existsSync(file) || Date.now() > until) resolve(); else setTimeout(look, GATE_EVERY_MS); };
    look();
  });
}

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'cl-ask hold') await gate();
  const r = await fake.ask('item/tool/requestUserInput', { threadId, turnId, itemId: `q-${turnId}`, isBlocking: false, autoResolutionMs: null, questions: [QUESTION] });
  const got = r && r.answers && r.answers.env && Array.isArray(r.answers.env.answers) ? r.answers.env.answers.join(', ') : '';
  n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: got ? `You picked ${got}.` : 'You picked nothing.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  if (method === 'hooks/list') {
    fake.reply({ data: [{ cwd: (params.cwds && params.cwds[0]) || '/w', hooks: [HOOK], warnings: [], errors: [] }] });
    return true;
  }
  if (method === 'turn/start' && (textOf(params) === 'cl-ask' || textOf(params) === 'cl-ask hold')) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); });
    return true;
  }
  return false;
}

module.exports = { handle };
