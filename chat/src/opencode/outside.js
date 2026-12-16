// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode conversations this window shows that a program outside Agent Tower writes: an `opencode run` given one
 * with -s (src/opencode/elsewhere.js writers()). While one runs, each page that follows the conversation is held: it
 * shows the history under a banner and sends nothing, as a tab does for a conversation another program holds open
 * (src/host/chat-editor.js). Once the run has ended the page is released, and reads the history again with what the
 * run added. A page is also told it is behind when OpenCode's record of the conversation says a turn ended after the
 * newest event the page shows, with no turn running here or in the record: a turn another program ran then shows
 * though nothing here saw that program run.
 *
 * Looked for when a page starts to follow a conversation and when its banner's Retry is pressed (check()), every
 * heldMs while a page is held, and, while a page follows one that runs no turn here, once OpenCode's database has
 * changed since the page started to follow (stamp(), read every stampMs), or once the records the session list has
 * read say it runs a turn (noted(records)), no more often than every quietMs: each time one reading of the processes
 * for all the conversations looked at.
 *
 * deps:
 *   writers(ids)   Promise of a Map from session id to the places of the runs that write it, oldest first
 *   stamp()        optional: Promise of the stamp of OpenCode's database (session-index.js stamp())
 *   records()      optional: Promise of OpenCode's records of its sessions (session-index.js all())
 *   busy(id)       optional: whether a turn of the conversation runs here, or waits for an answer
 *   began(id, place) optional: told once when a run is first seen writing conversation `id`, before its pages are
 *                  held, so that the session list reads the processes again with them rather than at its next scan
 *   ended(id, place) optional: told once when the run that wrote conversation `id` is seen to have ended, before its
 *                  pages are released, so that the session list reads the processes again with them
 *   platform       process.platform by default; a reading of the processes starts programs off Linux, so a held
 *                  page is looked at less often there
 *   now, setInterval, clearInterval, log, heldMs, quietMs, stampMs
 *
 * follow(id, { held(place), released(place), behind(), shownUpTo() }) returns { check(), dispose() }. `place` is
 * { label, detail, pid } of the run; shownUpTo() gives the time of the newest event the page shows, 0 when it does not
 * know, which leaves out the record check.
 */

const HELD_MS = 2000;
const SLOW_HELD_MS = 5000;
const QUIET_MS = 10000;
const STAMP_MS = 3000;
/* How much later than the newest event of a page OpenCode's record may say the conversation's last turn ended before
   the page counts as behind: the two times are taken by different processes. */
const SLACK_MS = 5000;

function createOutside(deps) {
  const now = deps.now || (() => Date.now());
  const every = deps.setInterval || setInterval;
  const stopTimer = deps.clearInterval || clearInterval;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const platform = deps.platform || process.platform;
  const heldMs = deps.heldMs || (platform === 'linux' ? HELD_MS : SLOW_HELD_MS);
  const quietMs = deps.quietMs || QUIET_MS;
  const stampMs = deps.stampMs || STAMP_MS;
  const busy = (id) => { try { return typeof deps.busy === 'function' && deps.busy(id) === true; } catch (_) { return false; } };
  const call = (fn, ...args) => { try { if (typeof fn === 'function') fn(...args); } catch (e) { log(`a page following a conversation failed: ${(e && e.message) || e}`); } };

  /* Session id -> { followers, place: the run that writes it or null, readFor: the record's end time already acted on }. */
  const convs = new Map();
  let heldTimer = null;
  let stampTimer = null;
  let lastStamp = null;
  let changed = false;
  let quietAt = 0;

  const held = () => [...convs].filter(([, c]) => c.place).map(([id]) => id);
  const start = (fn, ms) => { const t = every(fn, ms); if (t && typeof t.unref === 'function') t.unref(); return t; };

  function sync() {
    if (held().length && !heldTimer) heldTimer = start(() => { look(held()).catch(() => {}); }, heldMs);
    else if (!held().length && heldTimer) { stopTimer(heldTimer); heldTimer = null; }
    if (convs.size && typeof deps.stamp === 'function' && !stampTimer) stampTimer = start(() => { tick().catch(() => {}); }, stampMs);
    else if (!convs.size && stampTimer) { stopTimer(stampTimer); stampTimer = null; lastStamp = null; changed = false; }
  }

  async function tick() {
    let s;
    try { s = String(await deps.stamp()); } catch (_) { return; }
    if (lastStamp !== null && s !== lastStamp) changed = true;
    lastStamp = s;
    if (!changed || now() - quietAt < quietMs) return;
    const ids = [...convs].filter(([id, c]) => !c.place && !busy(id)).map(([id]) => id);
    if (!ids.length) return;
    changed = false;
    quietAt = now();
    await look(ids, { records: true });
  }

  /* Reads who writes `ids` now and tells their pages what changed; with `records`, then compares OpenCode's records with
     the pages of the ones nothing writes. */
  async function look(ids, { records = false } = {}) {
    const asked = ids.filter((id) => convs.has(id));
    if (!asked.length) return;
    let found;
    try { found = await deps.writers(asked); } catch (e) { log(`looking for programs that write ${asked.join(', ')}: ${(e && e.message) || e}`); return; }
    for (const id of asked) {
      const c = convs.get(id);
      if (!c) continue;
      const place = ((found && found.get(id)) || [])[0] || null;
      const was = c.place;
      c.place = place;
      if (place && (!was || was.label !== place.label || was.pid !== place.pid)) {
        log(`${id} is written by ${place.label} (process ${place.pid}): its pages are held`);
        call(deps.began, id, place);
        for (const f of [...c.followers]) call(f.held, place);
      } else if (!place && was) {
        /* The record's end of what that run did is read with the history. */
        c.readFor = now();
        log(`${was.label} (process ${was.pid}) no longer writes ${id}: its pages read it again`);
        call(deps.ended, id, was);
        for (const f of [...c.followers]) call(f.released, was);
      }
    }
    sync();
    if (records && typeof deps.records === 'function') {
      const free = asked.filter((id) => convs.has(id) && !convs.get(id).place);
      if (free.length) {
        let rows = [];
        try { rows = await deps.records(); } catch (e) { log(`reading OpenCode's records for the pages: ${(e && e.message) || e}`); return; }
        compare(free, rows);
      }
    }
  }

  /* Tells each page of `ids` that `rows` (OpenCode's records) have a turn it does not show. */
  function compare(ids, rows) {
    const byId = new Map((Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string').map((r) => [r.id, r]));
    for (const id of ids) {
      const c = convs.get(id);
      const r = byId.get(id);
      if (!c || c.place || !r || r.busy || busy(id)) continue;
      const end = Number(r.lastReplyAt) || 0;
      if (!end || end <= c.readFor) continue;
      let told = false;
      for (const f of [...c.followers]) {
        let upTo = 0;
        try { upTo = Number(typeof f.shownUpTo === 'function' ? f.shownUpTo() : 0) || 0; } catch (_) { upTo = 0; }
        if (upTo > 0 && end > upTo + SLACK_MS) { told = true; call(f.behind); }
      }
      c.readFor = end;
      if (told) log(`${id} has a turn that ended after what its pages show: they read it again`);
    }
  }

  return {
    follow(id, f) {
      const key = String(id || '');
      const follower = f && typeof f === 'object' ? f : {};
      if (!key) return { check: () => Promise.resolve(), dispose() {} };
      if (!convs.has(key)) convs.set(key, { followers: new Set(), place: null, readFor: 0 });
      const c = convs.get(key);
      c.followers.add(follower);
      if (c.place) call(follower.held, c.place);
      sync();
      /* The database as it stands before this look, so that a change while it reads counts as one. */
      Promise.resolve().then(async () => {
        if (lastStamp === null && typeof deps.stamp === 'function') {
          try { const s = String(await deps.stamp()); if (lastStamp === null) lastStamp = s; } catch (_) { /* read at the next tick */ }
        }
        await look([key], { records: true });
      }).catch(() => {});
      let gone = false;
      return {
        check: () => (gone ? Promise.resolve() : look([key])),
        dispose() {
          if (gone) return;
          gone = true;
          const entry = convs.get(key);
          if (entry) { entry.followers.delete(follower); if (!entry.followers.size) convs.delete(key); }
          sync();
        },
      };
    },
    /* OpenCode's records, as the session list has just read them: one that says a turn runs where none runs here has
       its writer looked for. */
    noted(rows) {
      const ids = [...convs].filter(([id, c]) => !c.place && !busy(id)).map(([id]) => id);
      if (!ids.length) return;
      compare(ids, rows);
      const running = new Set((Array.isArray(rows) ? rows : []).filter((r) => r && r.busy === true).map((r) => r.id));
      const writing = ids.filter((id) => running.has(id));
      if (writing.length && now() - quietAt >= quietMs) {
        quietAt = now();
        look(writing).catch(() => {});
      }
    },
    /* The run that writes `id`, as last read, or null. */
    writer(id) { const c = convs.get(String(id || '')); return c ? c.place : null; },
    dispose() {
      convs.clear();
      sync();
    },
  };
}

module.exports = { createOutside, HELD_MS, SLOW_HELD_MS, QUIET_MS, STAMP_MS, SLACK_MS };
