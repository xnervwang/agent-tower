// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What deleting a Claude Code conversation touches besides Claude Code's own files for it (sessions.js sessionFilesOf)
 * and the work plan's (sessions.js planFilesOf), for index.js describeDeletion() and deleteSession(), as Claude Code
 * Plus's confirmation words it:
 *
 *   scratchOf(config, id)        the conversation's scratch session folders, scratch/<project>/<id>/ in the Claude Code
 *                                folder `config`, one for each project folder under scratch/ that has one; a delete
 *                                removes them with the rest. [{ path, kind: 'scratch folder', files, bytes }]
 *   startedBy(config, id)        the `claude --bg` sessions the conversation started, as its transcript says
 *                                (background.js fromTranscript), each a conversation of its own with its job record:
 *                                [{ id, name, sessionId, bytes }], `id` the job's id, `name` its record's name, `bytes`
 *                                what its job record, transcript and Claude Code's files for its session take. A
 *                                session whose job record is gone is left out. They are not deleted with it.
 *   notDeleted(started)          the confirmation's sentence on them, '' for none
 *   size(bytes)                  "175 KB", as the confirmation writes a size
 *
 * Paths are built only from ids of the session-id format and from the names the scratch folder lists, and a scratch
 * folder that is a link counts as the link itself: measuring does not follow it, and deleting it removes the link.
 */
const fs = require('fs');
const path = require('path');
const sessions = require('./sessions');
const background = require('./background');

const SESSION_ID = sessions.SESSION_ID;
const JOB_ID = /^[0-9a-f]{8}$/;
const NAME_MAX = 80;

function size(bytes) {
  if (!(bytes >= 1024)) return `${Math.max(0, Math.round(bytes || 0))} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024, u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[u]}`;
}

function scratchOf(config, id) {
  if (!config || !SESSION_ID.test(String(id || ''))) return [];
  let names = [];
  try { names = fs.readdirSync(path.join(config, 'scratch')); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    const p = path.join(config, 'scratch', n, id);
    const m = sessions.measure(p);
    if (m) out.push({ path: p, kind: 'scratch folder', ...m });
  }
  return out;
}

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const bytesOf = (p) => { const m = sessions.measure(p); return m ? m.bytes : 0; };

function startedBy(config, id) {
  if (!config || !SESSION_ID.test(String(id || ''))) return [];
  let launched = [];
  try { launched = background.createJobs({ dir: config }).fromTranscript(id); } catch (_) { launched = []; }
  const out = [];
  for (const ev of launched) {
    const job = String((ev && ev.id) || '');
    if (!JOB_ID.test(job) || out.some((x) => x.id === job)) continue;
    const dir = path.join(config, 'jobs', job);
    const d = readJson(path.join(dir, 'state.json'));
    if (!d || typeof d !== 'object') continue;
    const sessionId = typeof d.sessionId === 'string' && SESSION_ID.test(d.sessionId) && d.sessionId !== id ? d.sessionId : '';
    let bytes = bytesOf(dir);
    if (sessionId) {
      const file = sessions.transcriptOf(sessionId, { env: { CLAUDE_CONFIG_DIR: config } });
      if (file) bytes += bytesOf(file);
      for (const f of sessions.sessionFilesOf(config, sessionId, file || '')) bytes += f.bytes;
    }
    out.push({ id: job, name: typeof d.name === 'string' ? d.name.slice(0, NAME_MAX) : '', sessionId, bytes });
  }
  return out;
}

function notDeleted(started) {
  const list = Array.isArray(started) ? started : [];
  if (!list.length) return '';
  const named = list.map((b) => `${b.name ? `"${b.name}"` : b.id} (${size(b.bytes)})`).join(', ');
  return `Not deleted: the ${list.length === 1 ? 'background session' : `${list.length} background sessions`} it started, `
    + `${named}, which Claude Code removes after its own retention period`;
}

module.exports = { scratchOf, startedBy, notDeleted, size };
