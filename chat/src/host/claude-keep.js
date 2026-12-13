// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code conversations the session list keeps, kept from Claude Code's transcript cleanup while these chat
 * pages register the Claude Code source themselves (Claude Code Plus, which does this for its own source, is not
 * installed).
 *
 * Claude Code deletes a transcript not modified for cleanupPeriodDays (src/engines/claude/retention.js). Each pass reads
 * when the session list deletes each conversation of the source (the core's sessionDeletionDue), takes the ids it will
 * not delete by then (retention.idsToKeep), leaves out the temporary ones, and hands them to the Claude engine's
 * keepFromCleanup, which gives the older files a later modification time. The engine's margin is days, so a pass every
 * half hour is plenty; there is one a minute after the start, and one a few seconds after the list's deletion times
 * change. Nothing runs in an untrusted workspace, or while the core has no session list.
 *
 * deps:
 *   core       the Agent Plus core: features, sessionDeletionDue(sourceId), onDidChangeSessionDeletionDue,
 *              temporaryIds(sourceId)
 *   engine()   the Claude engine, or null while it is not loaded; its keepFromCleanup(ids, { folders })
 *   folders()  the folders a claude process may start in, whose settings may shorten the retention
 *   trusted()  optional: false in an untrusted workspace
 *   log(line)  optional
 */
const { idsToKeep } = require('../../../src/engines/claude/retention');

const SOURCE = 'claude-code';
const EVERY_MS = 30 * 60 * 1000;
const FIRST_MS = 60 * 1000;
const SOON_MS = 5 * 1000;

function createClaudeKeep(deps, { sourceId = SOURCE, everyMs = EVERY_MS, firstMs = FIRST_MS, soonMs = SOON_MS,
  setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now } = {}) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const core = deps.core;
  let disposed = false;
  let running = null;
  let timer = null;
  let soon = null;

  const listed = () => {
    try { return Array.isArray(core.features) && core.features.includes('sessionList') && typeof core.sessionDeletionDue === 'function'; } catch (_) { return false; }
  };
  /* One pass; resolves with the engine's counts, or null when nothing was asked of it. */
  async function pass() {
    if (disposed || running) return running;
    if (typeof deps.trusted === 'function' && deps.trusted() === false) return null;
    if (!listed()) return null;
    const engine = deps.engine();
    if (!engine || typeof engine.keepFromCleanup !== 'function') return null;
    let due = {};
    let temporary = [];
    try { due = core.sessionDeletionDue(sourceId) || {}; } catch (_) { due = {}; }
    try { temporary = typeof core.temporaryIds === 'function' ? [...(core.temporaryIds(sourceId) || [])] : []; } catch (_) { temporary = []; }
    const ids = idsToKeep(due, { except: temporary, now: now() });
    if (!ids.length) return null;
    running = (async () => {
      try {
        const folders = typeof deps.folders === 'function' ? deps.folders() : [];
        return await engine.keepFromCleanup(ids, { folders });
      } catch (e) {
        log(`keeping the Claude Code conversations from the transcript cleanup failed: ${(e && e.message) || e}`);
        return null;
      } finally { running = null; }
    })();
    return running;
  }
  const schedule = (ms) => {
    if (disposed) return;
    if (timer) clearTimer(timer);
    timer = setTimer(() => { timer = null; pass().finally(() => schedule(everyMs)); }, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
  };
  let sub = null;
  try {
    if (typeof core.onDidChangeSessionDeletionDue === 'function') {
      sub = core.onDidChangeSessionDeletionDue((e) => {
        if (disposed || (e && e.sourceId && String(e.sourceId) !== sourceId && !String(e.sourceId).endsWith(`:${sourceId}`))) return;
        if (soon) return;
        soon = setTimer(() => { soon = null; pass(); }, soonMs);
        if (soon && typeof soon.unref === 'function') soon.unref();
      });
    }
  } catch (_) { sub = null; }
  schedule(firstMs);

  return {
    pass,
    dispose() {
      disposed = true;
      if (timer) { clearTimer(timer); timer = null; }
      if (soon) { clearTimer(soon); soon = null; }
      try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
    },
  };
}

module.exports = { createClaudeKeep, SOURCE, EVERY_MS };
