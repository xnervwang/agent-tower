// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity's part of the session list's Account & usage section (src/engines/contract.js accountInfo(), in the
 * shape of a source's accountInfo() in docs/protocol.md): the account's quota as `agy usage --json` prints it, from agy
 * 1.5.22 on (Antigravity's CLI changelog, 1.5.22; https://antigravity.google/docs/cli/commands/usage/). Its fields are
 * not documented; agy 1.6.7 prints
 *   { conversation_id, status: 'SUCCESS', response, duration_seconds, num_turns, usage,
 *     command: { name: 'usage', data: { description, groups: [{ name, description,
 *       buckets: [{ id, name, window, remaining_fraction, reset_time }] }] } } }
 * with remaining_fraction the share of the limit left (1 for all of it) and reset_time an ISO time. Reading it runs no
 * model turn: its num_turns is 0 and its tokens are all 0.
 *
 *   usageOf(stdout)   the limits of agy's answer, in its order: [{ group, about, name, window, left, resetsAt }] of each
 *                     bucket with a name, a numeric share left and a reset time that parses, `group` its group's name
 *                     and `about` the group's description ('' when missing); null when `stdout` holds no such answer
 *                     (a line before it is passed over) or its status is not SUCCESS
 *   partOf(limits)    { rows: [], bars, links: [] } with a bar for each limit, or null for none. A bar is named by the
 *                     limit, after its group when the limits are of more than one group (as Codex's part names its
 *                     channel only when there are several), and filled to the share left, as agy's own lines and the
 *                     limits' names ("Weekly Limit Remaining") have it. It grades itself (`level`): 'full' with none
 *                     left, 'high' with LOW_PERCENT or less, else 'normal', so that the core does not turn a bar orange
 *                     for being 80% full. Its tooltip is the group's name and description and the limit's window, the
 *                     window as agy names it
 *   createUsage(o)    the reader the engine gives as accountInfo(sessionId) and onDidChangeAccountInfo(fn), with
 *                     turnOver(sessionId), channelsChanged() and dispose(); o:
 *       launchFor(sessionId)  what agy runs with for that conversation, '' for none (handle.js launchFor); throws
 *                             when there is no agy
 *       supports(launch)      whether that agy has `usage`
 *       run(launch)           Promise of runAgy()'s { stdout, output, failed } for `usage --json`
 *       now, log, dirtyMs
 *
 * accountInfo() answers at once with the last reading of the agy that conversation `sessionId` runs on (by its
 * program, arguments and variables), and reads it again, in the background, when it was never read or was read
 * RELOAD_MS ago or more, as Codex's part reads its account. turnOver(), at the end of each turn, reads it again once
 * someone has asked for the part, no sooner than dirtyMs (DIRTY_MS) after the last reading, as Codex's part reads its
 * account again after a notification: a turn is what uses the quota, and the conversation host's windows ask again
 * only once told of a change (src/agent-host/remote.js accountView). onDidChangeAccountInfo's listeners are told when
 * a reading changes what accountInfo() answers for a conversation it was asked for, and when the engine's channels
 * change (channelsChanged()), after which every reading counts as old. An agy before 1.5.22, or whose
 * version cannot be read, is not asked; a command that fails or does not finish, and an answer with no limit, leave
 * no part, each said once in the log.
 */

const RELOAD_MS = 60e3;
const DIRTY_MS = 10e3;
const LOW_PERCENT = 20;
/* The conversations whose agy is remembered, the latest last. */
const KEEP = 200;

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/* The answer in `stdout`: the whole of it as JSON, else from its first line that starts an object. */
function answerOf(stdout) {
  const all = String(stdout || '');
  const parse = (s) => { try { return JSON.parse(s); } catch (_) { return undefined; } };
  let v = parse(all);
  if (v === undefined) {
    const lines = all.split(/\r?\n/);
    const at = lines.findIndex((l) => l.trim().startsWith('{'));
    if (at >= 0) v = parse(lines.slice(at).join('\n'));
  }
  return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
}

function usageOf(stdout) {
  const a = answerOf(stdout);
  if (!a || a.status !== 'SUCCESS') return null;
  const data = a.command && typeof a.command === 'object' && a.command.data && typeof a.command.data === 'object' ? a.command.data : null;
  if (!data || !Array.isArray(data.groups)) return null;
  const out = [];
  for (const g of data.groups) {
    if (!g || typeof g !== 'object' || !Array.isArray(g.buckets)) continue;
    for (const b of g.buckets) {
      if (!b || typeof b !== 'object') continue;
      const name = text(b.name);
      const left = typeof b.remaining_fraction === 'number' && Number.isFinite(b.remaining_fraction) ? b.remaining_fraction : NaN;
      const resetsAt = typeof b.reset_time === 'string' ? Date.parse(b.reset_time) : NaN;
      if (!name || !Number.isFinite(left) || !Number.isFinite(resetsAt)) continue;
      out.push({ group: text(g.name), about: text(g.description), name, window: text(b.window), left, resetsAt });
    }
  }
  return out;
}

function partOf(limits) {
  const list = Array.isArray(limits) ? limits : [];
  if (!list.length) return null;
  const several = new Set(list.map((l) => l.group)).size > 1;
  const bars = list.map((l) => {
    const percent = Math.max(0, Math.min(100, Math.round(l.left * 100)));
    const level = l.left <= 0 ? 'full' : percent <= LOW_PERCENT ? 'high' : 'normal';
    const tooltip = [l.group, l.about, l.window ? `Window: ${l.window}` : ''].filter(Boolean).join('\n');
    return { label: several && l.group ? `${l.group} · ${l.name}` : l.name, percent, resetsAt: l.resetsAt, level, ...(tooltip ? { tooltip } : {}) };
  });
  return { rows: [], bars, links: [] };
}

/* The reader of createUsage() as the head of the file says. */
function createUsage({ launchFor, supports, run, now = Date.now, log = () => {}, dirtyMs = DIRTY_MS } = {}) {
  /* The agy a conversation runs on ('' for none) as its last reading found it, by launchKey(). */
  const keyOf = new Map();
  /* Each agy's last reading: { part, json, at }. */
  const readings = new Map();
  const loading = new Set();
  const listeners = new Set();
  const timers = new Map();
  const said = new Map();
  let disposed = false;
  /* Logs what a reading of agy `key` found, `what` and then `more`, once until it finds other than `what`: `more` is what
     agy printed, whose reset times move by seconds from one run to the next. */
  const sayOnce = (key, what, more = '') => { if (said.get(key) !== what) { said.set(key, what); if (what) log(`${what}${more}`); } };
  const launchKey = (l) => JSON.stringify([l.found.path, l.channel.args, Object.keys(l.channel.env || {}).sort().map((k) => [k, l.channel.env[k]])]);
  const answerFor = (sid) => { const r = readings.get(keyOf.get(sid)); return r ? r.part : null; };
  const fire = () => { for (const fn of [...listeners]) { try { fn(); } catch (e) { log(`agy usage: a listener failed: ${(e && e.message) || e}`); } } };

  /* Reads the usage of the agy conversation `sid` runs on. */
  function read(sid) {
    if (loading.has(sid) || disposed) return;
    loading.add(sid);
    const was = JSON.stringify(answerFor(sid));
    (async () => {
      await null;
      let launch = null;
      let key = '';
      let part = null;
      try { launch = launchFor(sid); } catch (e) { sayOnce('', `agy usage: not read: ${(e && e.message) || e}`); }
      if (launch) {
        key = launchKey(launch);
        const version = launch.found.version && launch.found.version.text ? launch.found.version.text : '';
        if (!supports(launch)) sayOnce(key, `agy usage: not read, as ${version ? `agy ${version}` : 'an agy whose version cannot be read'} has no usage command (from 1.5.22 on)`);
        else {
          const r = await run(launch);
          const tail = r.output ? `: ${r.output.split('\n').slice(-3).join(' ').slice(0, 300)}` : '';
          if (r.failed) sayOnce(key, `agy usage --json ${r.failed}`, tail);
          else {
            part = partOf(usageOf(r.stdout));
            sayOnce(key, part ? '' : 'agy usage --json gave no limit to show', tail);
          }
        }
      }
      if (disposed) return;
      readings.set(key, { part, json: JSON.stringify(part), at: now() });
      keyOf.delete(sid);
      keyOf.set(sid, key);
      while (keyOf.size > KEEP) keyOf.delete(keyOf.keys().next().value);
      if (JSON.stringify(answerFor(sid)) !== was) fire();
    })().catch((e) => log(`agy usage: ${(e && e.message) || e}`)).finally(() => loading.delete(sid));
  }

  return {
    accountInfo(sessionId = '') {
      const sid = typeof sessionId === 'string' ? sessionId : '';
      const r = readings.get(keyOf.get(sid));
      if (!r || now() - r.at >= RELOAD_MS) read(sid);
      return r ? r.part : null;
    },
    onDidChangeAccountInfo(fn) {
      listeners.add(fn);
      return { dispose: () => { listeners.delete(fn); } };
    },
    /* A turn of conversation `sessionId` ended: its agy's usage is read again, or none when the part was never asked
       for. */
    turnOver(sessionId = '') {
      if (disposed) return;
      const sid = keyOf.has(sessionId) ? sessionId : keyOf.has('') ? '' : null;
      if (sid === null) return;
      const key = keyOf.get(sid);
      if (timers.has(key)) return;
      const r = readings.get(key);
      const wait = r ? Math.max(0, r.at + dirtyMs - now()) : 0;
      const timer = setTimeout(() => { timers.delete(key); read(sid); }, wait);
      if (timer && typeof timer.unref === 'function') timer.unref();
      timers.set(key, timer);
    },
    /* The engine's channels changed, so a conversation may run on another agy now: every reading counts as old, and the
       listeners are told, so that the next accountInfo() reads again and shows the last reading until then. */
    channelsChanged() {
      if (disposed) return;
      for (const r of readings.values()) r.at = -Infinity;
      if (keyOf.size) fire();
    },
    dispose() {
      disposed = true;
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      listeners.clear();
    },
  };
}

module.exports = { usageOf, partOf, createUsage, RELOAD_MS, DIRTY_MS, LOW_PERCENT };
