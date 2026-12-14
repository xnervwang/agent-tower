// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the conversation host hands a message to a Codex conversation (module-api.js deliver()), in the way and the words
 * of Codex's own extension, which hands it a message the same way whether it is from another conversation, a
 * supervisor or the Answer view:
 *
 *   extra(engine)       what goes with the message to the conversation's send(): a Codex conversation takes it into the
 *                       turn that runs (turn/steer), whatever the follow-up setting says for what the user types, and a
 *                       turn starts when none runs; undefined for another engine's
 *   waiting(engine, conv)
 *                       why a Codex conversation that waits for an approval or an answer takes no message now, naming
 *                       neither the tool nor the question; '' when it does not wait, and for another engine's
 *   notOpen(engine)     why a Codex conversation the host does not have open takes no message: no window took it, in
 *                       the words a window gives when none takes a message (src/answers.js TAKE_MS); '' for another
 *                       engine's
 *
 * No editor API here.
 */
const STEER = Object.freeze({ followUp: 'steer' });
const WAITING = 'it is waiting for its user to approve a tool or answer a question';
const NOT_OPEN = 'no VS Code window that has the conversation open took it within 15 seconds';

const isCodex = (engine) => engine === 'codex';

const extra = (engine) => (isCodex(engine) ? { ...STEER } : undefined);

function waiting(engine, conv) {
  return isCodex(engine) && !!conv && conv.status === 'waiting' ? WAITING : '';
}

const notOpen = (engine) => (isCodex(engine) ? NOT_OPEN : '');

/* The engine of host key `<engine>:<id>`. */
const engineOfKey = (hostKey) => { const s = String(hostKey || ''); const i = s.indexOf(':'); return i > 0 ? s.slice(0, i) : ''; };

module.exports = { extra, waiting, notOpen, engineOfKey, WAITING, NOT_OPEN };
