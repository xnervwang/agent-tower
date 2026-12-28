// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex supervisor gets the list of the conversations it manages at the start of each turn, and is told when the
 * supervisor skill changed, from the work plan plugin's UserPromptSubmit hook (codex-plugin hooks/tell-supervisor.js).
 * Codex runs a plugin's hooks only once the user has trusted them, by hash, and asks again after any change of the
 * plugin's files, as an update of Agent Tower makes; until then it skips them, and the supervisor is told nothing. So
 * while this window's pass finds the plugin's hooks waiting for trust (codex-work-plan.js waitingHooks()), each Codex
 * conversation the supervisors' table has as a supervisor gets a notice that no hook carries, delivered by Agent Tower
 * itself (the core's deliver): what it is missing, and to ask the user to trust the hooks. Each is told once for each
 * set of hooks waiting, as codex-hooks-told.json in the table's folder records ({ format, told: { [key]: signature },
 * sending: { [key]: { sig, at } } }), so that the windows sharing that folder tell it once. Before a window delivers a
 * notice it notes in `sending`, under the file's lock (src/supervisors/lock.js), that it is telling that supervisor of
 * those hooks, and another window passes that supervisor over while the note is younger than SENDING_MS: windows that
 * start together after an update look at once, and a delivery can take tens of seconds. Once it is answered the note
 * goes, and a notice received is recorded in `told`; one not received is tried again at the next look.
 *
 *   createCodexHooksNotice(deps)  { look(waiting) }: `waiting` is waitingHooks()'s list; Promise of the keys told
 *   NOTICE                        what each is told
 *
 * deps: dir (the supervisors' folder), deliver(sourceId, sessionId, text) -> Promise<{ outcome, reason }>, isCodex(sourceId),
 * log(line), now() (Date.now, for the checks).
 */
const fs = require('fs');
const path = require('path');
const keys = require('../../../src/supervisors/keys');
const table = require('../../../src/supervisors/table');
const { withEnd } = require('../notices');
const lock = require('../../../src/supervisors/lock');

const FILE = 'codex-hooks-told.json';
const FORMAT = 1;
/* How long a note that a window is telling a supervisor keeps the other windows from telling it: longer than a delivery
   takes, and short enough that one a window that went away left is tried again soon. */
const SENDING_MS = 5 * 60 * 1000;
const NOTICE = withEnd(`${table.NOTICE_HEAD}, not a message from the user: the work plan plugin's hooks in Codex are waiting `
  + 'for the user to trust them again, as after an update of Agent Tower. Until the user does, Codex skips them, so your '
  + 'turns do not start with the list of the conversations you manage, and you are not told when the supervisor skill '
  + 'changes; it may have changed now. Call supervise_list for the list, read the supervisor skill again before you act '
  + 'on it, and ask the user in one line to trust the hooks: Review hooks by the message box of a Codex conversation, or '
  + "Codex's Settings > Hooks.");

/* The hooks waiting, by key and hash, as one string. */
const signatureOf = (waiting) => (Array.isArray(waiting) ? waiting : [])
  .map((h) => `${h && h.key}\u0000${h && h.currentHash}`).sort().join('\n');

function createCodexHooksNotice(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const file = () => path.join(deps.dir, FILE);
  const now = typeof deps.now === 'function' ? deps.now : Date.now;
  const readRecord = () => {
    try {
      const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
      if (!d || d.format !== FORMAT || !d.told || typeof d.told !== 'object') return { told: {}, sending: {} };
      return { told: d.told, sending: d.sending && typeof d.sending === 'object' ? d.sending : {} };
    } catch (_) { return { told: {}, sending: {} }; }
  };
  /* change(record) under the file's lock, written back when it returns true: true then, false when it did not change it
   or another window held the lock, null when the folder could not be written. */
  const update = (change) => {
    try {
      fs.mkdirSync(deps.dir, { recursive: true });
      return lock.withLock(file(), () => {
        const d = readRecord();
        if (change(d) !== true) return false;
        lock.writeLocked(file(), JSON.stringify({ format: FORMAT, told: d.told, sending: d.sending }));
        return true;
      }, { log });
    } catch (e) {
      log(`writing ${FILE} failed: ${(e && e.message) || e}`);
      return e instanceof lock.LockTimeout || e instanceof lock.LockLost ? false : null;
    }
  };
  /* Notes that this window tells supervisor `k` of hooks `sig`, unless it has been told them or another window is
     telling it: true when this window is to deliver, also where the folder cannot be written and nothing can be noted. */
  const claim = (k, sig) => update((d) => {
    const s = d.sending[k];
    if (d.told[k] === sig || (s && s.sig === sig && now() - Number(s.at || 0) < SENDING_MS)) return false;
    d.sending[k] = { sig, at: now() };
    return true;
  }) !== false;
  const settle = (k, sig, received) => update((d) => {
    delete d.sending[k];
    if (received) d.told[k] = sig;
    return true;
  });
  let busy = null;
  /* What was logged of each notice not received, so that the look each minute logs it once. */
  const logged = new Set();

  async function lookNow(waiting) {
    const sig = signatureOf(waiting);
    if (!sig) return [];
    let t = {};
    try { t = table.read(deps.dir) || {}; } catch (_) { t = {}; }
    const supervisors = Object.keys(t).filter((k) => {
      const p = keys.parse(k);
      return !!p && deps.isCodex(p.sourceId) === true && Array.isArray(t[k] && t[k].manages) && t[k].manages.length > 0;
    });
    const told = [];
    for (const k of supervisors) {
      if (readRecord().told[k] === sig || !claim(k, sig)) continue;
      const p = keys.parse(k);
      let r = null;
      try { r = await deps.deliver(p.sourceId, p.sessionId, NOTICE); } catch (e) { r = { outcome: 'notReceived', reason: String((e && e.message) || e) }; }
      const received = !!r && r.outcome === 'submitted';
      settle(k, sig, received);
      if (!received) {
        const line = `telling ${k} the hooks wait for trust: ${(r && r.outcome) || 'no answer'}${r && r.reason ? ` (${r.reason})` : ''}`;
        if (!logged.has(line)) { logged.add(line); log(line); }
        continue;
      }
      told.push(k);
    }
    return told;
  }

  return {
    /* One look at a time; a look asked for meanwhile waits for it. */
    look(waiting) {
      const run = () => lookNow(waiting).catch((e) => { log(`telling the Codex supervisors: ${(e && e.message) || e}`); return []; });
      busy = (busy || Promise.resolve()).then(run, run);
      return busy;
    },
  };
}

module.exports = { createCodexHooksNotice, NOTICE, FILE, SENDING_MS, signatureOf };
