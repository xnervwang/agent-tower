// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/fake-codex/conv.js with Codex's list of the threads it keeps, for the window step of a supervisor's resume of a
 * Codex conversation that another window lists (test/vscode/chat/lib/supervisor-tab.js). Loaded through
 * FAKE_CODEX_EXTRA in place of conv.js. The threads are those conv.js keeps in FAKE_CONV_STATE, so that every window's
 * stand-in lists the same ones, as every app-server reads Codex's records:
 *
 *   thread/list   the threads a turn was started in (Codex lists a thread once its first turn has written it down),
 *                 under the name thread/name/set gave them, newest turn first: those whose folder is one of the folders
 *                 asked for (a link and its target match each other), or every one when none is asked for; those named
 *                 by includedThreadIds when it is given. None for a descendants' listing, an archived one, or source
 *                 kinds that leave out appServer, the source the stand-in gives its threads.
 *
 * Every other method goes to conv.js.
 */
const fs = require('fs');
const conv = require('./conv');

const stateFile = process.env.FAKE_CONV_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return p; } };

function handle(method, params, fake) {
  if (method !== 'thread/list') return conv.handle(method, params, fake);
  const p = params || {};
  const kinds = Array.isArray(p.sourceKinds) ? p.sourceKinds : [];
  if (p.ancestorThreadId || p.archived || !kinds.includes('appServer')) { fake.reply({ data: [], nextCursor: null }); return true; }
  const folders = p.cwd ? [].concat(p.cwd).map((c) => real(String(c))) : null;
  const named = Array.isArray(p.includedThreadIds) ? p.includedThreadIds.map(String) : null;
  const last = (kept) => kept.turns.reduce((at, t) => Math.max(at, Number(t.startedAt) || 0), Number(kept.createdAt) || 0);
  const data = Object.entries(read())
    .filter(([id, kept]) => kept && Array.isArray(kept.turns) && kept.turns.length && (!folders || folders.includes(real(String(kept.cwd || ''))))
      && (!named || named.includes(id)))
    .sort((a, b) => last(b[1]) - last(a[1]))
    .map(([id, kept]) => ({ ...fake.thread(id, kept.cwd || '/w'), name: kept.name || null, preview: kept.preview || 'Fix the parser',
      createdAt: kept.createdAt, updatedAt: last(kept), turns: [] }));
  fake.reply({ data, nextCursor: null });
  return true;
}

module.exports = { handle };
