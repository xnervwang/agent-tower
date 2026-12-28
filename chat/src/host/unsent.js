// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages each conversation still held for OpenCode when this window closed: those queued behind a running turn,
 * and the running turn's own message when OpenCode had not started that turn. A supervisor's message, a hand-off or
 * another conversation's message among them was already reported to Agent Tower as submitted, so reloading the window
 * would otherwise drop it without anyone knowing. A conversation's messages are kept in <store>/<id>.json in this
 * extension's global storage until the conversation opens again and that window sends them. Ones kept longer than
 * KEEP_MS are not sent: a reload reopens a conversation within seconds, and a message from long ago may not fit what
 * the conversation is doing by then.
 *
 *   <store>/<id>.json   { format: 1, at, items: [{ text, extra, op? }] }   extra as conversation.send takes it; `op`, the
 *                       operation id the message was sent to the conversation host under: the host sends a message
 *                       only once per id, however often a window sends it again (src/agent-host/remote.js)
 *
 * When the tab of a conversation in the conversation host closes or the window reloads, the messages no host has said
 * it has yet are kept here with their ids (keep()).
 *
 * Windows of every build that share this global storage take these files, and builds before `op` was kept drop it and
 * send the message under an id of their own; the host knows such a copy by its words instead (src/agent-host/host.js
 * keptCopy()). A field that an earlier build would drop in the same way, where dropping it does harm, goes to a file
 * beside these rather than into them.
 */
const fs = require('fs');
const path = require('path');
const { validId } = require('./session-manager');
const { writeAtomic } = require('../../../src/files');

const FORMAT = 1;
const KEEP_MS = 10 * 60 * 1000;

/*
 * deps:
 *   store()    where the records go, in this extension's global storage
 *   now()      optional, for tests
 *   keepMs     optional, for tests
 *   log(line)  optional
 */
const item = (m) => ({ text: m.text, extra: m.extra && typeof m.extra === 'object' ? m.extra : {}, ...(typeof m.op === 'string' && /^[0-9a-f]{8,64}$/.test(m.op) ? { op: m.op } : {}) });

function createUnsent(deps) {
  const now = deps.now || Date.now;
  const keepMs = deps.keepMs || KEEP_MS;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const file = (id) => (validId(id) ? path.join(deps.store(), `${id}.json`) : '');
  const read = (target) => { try { return JSON.parse(fs.readFileSync(target, 'utf8')); } catch (_) { return null; } };
  const fresh = (body) => !!body && body.format === FORMAT && Array.isArray(body.items) && Number(body.at) > 0 && now() - Number(body.at) < keepMs;

  return {
    /* Synchronous, because it runs while the window shuts down. */
    save(id, items) {
      const target = file(id);
      const list = (Array.isArray(items) ? items : []).filter((m) => m && typeof m.text === 'string');
      if (!target || !list.length) return;
      try {
        fs.mkdirSync(deps.store(), { recursive: true });
        writeAtomic(target, JSON.stringify({ format: FORMAT, at: now(), items: list.map(item) }), 0o600);
      } catch (e) { log(`keeping the unsent messages of ${id} failed: ${(e && e.message) || e}`); }
    },
    has(id) {
      const target = file(id);
      return !!target && fresh(read(target));
    },
    /* Returns the messages kept for `id`, oldest first, and removes the record; [] when there are none or they are too
       old. */
    take(id) {
      const target = file(id);
      if (!target) return [];
      const body = read(target);
      if (!body) return [];
      try { fs.unlinkSync(target); } catch (_) { /* another window took it */ return []; }
      const items = Array.isArray(body.items) ? body.items.filter((m) => m && typeof m.text === 'string') : [];
      if (!fresh(body)) {
        if (items.length) log(`not sending ${items.length} message(s) ${id} had queued when a window closed ${Math.round((now() - Number(body.at)) / 60000)} minutes ago`);
        return [];
      }
      return items.map(item);
    },
    /* Adds `items` to the messages kept for `id`; a kept message with the operation id of a new one is replaced by
       it. */
    keep(id, items) {
      const target = file(id);
      const body = target ? read(target) : null;
      const had = fresh(body) ? body.items.filter((m) => m && typeof m.text === 'string') : [];
      const add = (Array.isArray(items) ? items : []).filter((m) => m && typeof m.text === 'string');
      const ops = new Set(add.map((m) => m.op).filter(Boolean));
      this.save(id, [...had.filter((m) => !m.op || !ops.has(m.op)), ...add]);
    },
    /* For a deleted conversation. */
    forget(id) { const target = file(id); if (!target) return; try { fs.unlinkSync(target); } catch (_) { /* already gone */ } },
    prune() {
      let names = [];
      try { names = fs.readdirSync(deps.store()); } catch (_) { return; }
      for (const name of names) {
        const id = name.endsWith('.json') ? name.slice(0, -5) : '';
        if (!validId(id)) continue;
        const target = path.join(deps.store(), name);
        if (fresh(read(target))) continue;
        try { fs.unlinkSync(target); } catch (_) { /* already gone */ }
      }
    },
    file,
  };
}

module.exports = { createUnsent, FORMAT, KEEP_MS };
