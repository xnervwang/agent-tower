// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Going on from one turn of a Codex conversation, as Codex's own panel does it.
 *
 * Engine methods (src/engines/contract.js names them where the chat pages already use them):
 *   forkBefore(id, messageId), canForkBefore()   a new conversation with the history before the user message
 *                                                `messageId` (a replayed userMessage's), by thread/fork's beforeTurnId:
 *                                                Promise of { id, cwd, title }
 *   rewindStage(id, messageId), rewindCommit(id), rewindClear(id), canRewind()
 *                                                taking the conversation back to before a user message, as Codex's
 *                                                panel does when a message is edited and sent again: thread/revert
 *                                                drops that message's turn and every later one from the history. Codex
 *                                                leaves the files as they are, so stage changes nothing and answers
 *                                                { messageId, tracked: false, files: [] }; commit reverts
 * Conversation methods:
 *   forkThrough(turnId)        Codex's "Branch in new chat" under a reply: a new conversation with the history up to
 *                              and with turn `turnId`, by thread/fork's lastTurnId, named as Codex's panel names it
 *                              (forkTitle): Promise of { id, cwd, title }
 *   undoTurnChanges(turnId), reapplyTurnChanges(turnId)
 *                              the Undo and Reapply of Codex's card of a turn's changes: each file change of the turn,
 *                              as a patch for git from Codex's own record of it, applied in reverse (newest first) or
 *                              again, to the working tree only, with `git apply`; nothing in the conversation changes.
 *                              Promise of { status: 'success' | 'partial' | 'error', applied, skipped, conflicts (paths),
 *                              said }: `said` is a sentence for the user when not everything was done. The first change
 *                              that does not apply stops it, and those already done stay done, as in Codex's panel.
 *
 * Codex 0.177 measured: thread/fork with lastTurnId gives the turns through that one, with beforeTurnId those before
 * it; a fork reports config.toml's sandbox, not the source's; a conversation with forks cannot be deleted while they
 * are ("forked history still references it"); thread/revert keeps the files on disk as they are.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { readWhole } = require('./history-read');
const { MODE_SETTINGS } = require('./conversation');
const { EngineError } = require('../contract');

/* Codex's panel numbers a fork "<title> (n)", n from 2, the whole at most TITLE_MAX characters. */
const NUMBERED = /^(.*) \((\d+)\)$/u;
const TITLE_MAX = 60;
/* Codex's panel refuses to undo a turn whose patches are longer than this. */
const PATCH_MAX = 1 << 20;

function numberOf(title) {
  const m = NUMBERED.exec(String(title || '').trim());
  const k = m ? Number(m[2]) : 0;
  return m && k >= 2 ? { base: m[1], number: k } : null;
}
function numbered(base, k) {
  const suffix = ` (${k})`;
  const room = TITLE_MAX - suffix.length;
  const b = base.length > room ? `${base.slice(0, room - 1).trimEnd()}…` : base;
  return `${b}${suffix}`;
}
/* The title of a fork of a conversation titled `title`, beside conversations titled `others`: the source is the
   first of its family, its forks numbered from 2, and the new one takes the number after the highest. '' for an
   untitled source. */
function forkTitle(title, others = []) {
  const own = String(title || '').trim();
  if (!own) return '';
  const n = numberOf(own);
  const base = n ? n.base : own;
  let top = n ? n.number : 1;
  for (const t of others) {
    const m = numberOf(t);
    if (m && m.base === base) top = Math.max(top, m.number);
  }
  return numbered(base, top + 1);
}

const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');
const linesOf = (text) => { const s = String(text || ''); const l = s.split('\n'); if (s.endsWith('\n')) l.pop(); return { lines: l, endsWithNewline: s.endsWith('\n') || !s }; };
/* One side of a whole file, as diff lines. */
function wholeFile(text, sign) {
  const { lines, endsWithNewline } = linesOf(text);
  const out = lines.map((l) => `${sign}${l}`);
  if (lines.length && !endsWithNewline) out.push('\\ No newline at end of file');
  return { out, count: lines.length };
}

/*
 * A patch for `git apply` of Codex's record of one file change (a fileChange item's change: { path, kind: { type,
 * move_path }, diff }), with paths relative to `root`; null for one outside it. For an added file the diff is its
 * text, for a deleted one the text it had, for an update hunks with no file header.
 */
function gitPatchOf(change, root) {
  if (!change || typeof change.path !== 'string') return null;
  const type = (change.kind && change.kind.type) || 'update';
  const from = path.resolve(root, change.path);
  const to = type === 'update' && change.kind && change.kind.move_path ? path.resolve(root, change.kind.move_path) : from;
  const a = relative(root, from);
  const b = relative(root, to);
  if (a.startsWith('..') || b.startsWith('..') || path.isAbsolute(a) || path.isAbsolute(b)) return null;
  const head = [`diff --git a/${a} b/${b}`];
  if (type === 'add') {
    const { out, count } = wholeFile(change.diff, '+');
    return [...head, 'new file mode 100644', '--- /dev/null', `+++ b/${b}`, ...(count ? [`@@ -0,0 +1,${count} @@`, ...out] : [])].join('\n') + '\n';
  }
  if (type === 'delete') {
    const { out, count } = wholeFile(change.diff, '-');
    return [...head, 'deleted file mode 100644', `--- a/${a}`, '+++ /dev/null', ...(count ? [`@@ -1,${count} +0,0 @@`, ...out] : [])].join('\n') + '\n';
  }
  const body = String(change.diff || '').split('\n').filter((l) => !/^(diff --git |index |--- |\+\+\+ )/.test(l));
  while (body.length && body[body.length - 1] === '') body.pop();
  const moved = a !== b ? ['rename from ' + a, 'rename to ' + b] : [];
  return [...head, ...moved, `--- a/${a}`, `+++ b/${b}`, ...body].join('\n') + '\n';
}

/* Runs git with `args` in `cwd`: { code, stdout, stderr }. */
function git(args, cwd, { env = process.env } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let p;
    try { p = spawn('git', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); } catch (e) { resolve({ code: -1, stdout: '', stderr: e.message }); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', (e) => resolve({ code: -1, stdout: out, stderr: err || e.message }));
    p.on('close', (code) => resolve({ code: code == null ? -1 : code, stdout: out, stderr: err }));
  });
}

/* The paths git names as not applying in `stderr` of a failed `git apply`. */
function failedPaths(stderr) {
  const out = new Set();
  for (const line of String(stderr || '').split('\n')) {
    const m = /^error: (?:patch failed: )?(.+?)(?::\d+)?: (?:patch does not apply|already exists in working directory|No such file or directory|does not exist in index)$/.exec(line.trim())
      || /^error: patch failed: (.+?):\d+$/.exec(line.trim());
    if (m) out.add(m[1]);
  }
  return [...out];
}

function create(api) {
  const { log } = api;
  const env = (api.ctx && api.ctx.env) || process.env;
  /* The git work tree that holds `dir`, '' when none does. */
  const roots = new Map();
  async function rootOf(dir) {
    if (roots.has(dir)) return roots.get(dir);
    const r = await git(['rev-parse', '--show-toplevel'], dir, { env });
    const root = r.code === 0 ? r.stdout.trim() : '';
    roots.set(dir, root);
    return root;
  }

  /* The turns of `id` on handle `s`, oldest first. */
  async function turnsOf(s, id) {
    const r = await readWhole(s, id);
    return (r && r.thread && Array.isArray(r.thread.turns) ? r.thread.turns : []);
  }
  async function turnOfMessage(s, id, messageId) {
    const turn = (await turnsOf(s, id)).find((t) => (t.items || []).some((i) => i && i.type === 'userMessage' && String(i.id) === String(messageId)));
    if (!turn) throw new EngineError('unsupported', 'Codex has no turn that begins with that message.');
    return turn;
  }

  /* The approval settings of the open conversation `id` in a mode of its own: a fork takes them, as Codex's panel
     gives a fork the source's when it opens it; Codex would give it config.toml's. */
  const modeSettingsOf = (id) => {
    const open = api.open.get(id);
    const m = open && typeof open.options === 'function' ? ((open.options() || []).find((o) => o && o.id === 'mode') || {}).value : '';
    return MODE_SETTINGS[m] || null;
  };
  /* thread/fork of `id` at `at` ({ lastTurnId } or { beforeTurnId }), named after the source as Codex's panel names a
     fork: { id, cwd, title }. */
  async function fork(s, id, at, { title = '', cwd = '' } = {}) {
    const config = await api.openConfig(s, await api.modelOf(s, id));
    const r = await s.request('thread/fork', { threadId: id, ...at, excludeTurns: true, ...(cwd ? { cwd } : {}), ...(config ? { config } : {}), ...(modeSettingsOf(id) || {}) });
    const t = (r && r.thread) || {};
    const newId = String(t.id || '');
    if (!newId) throw new Error('Codex did not return the new conversation.');
    let source = title;
    if (!source) {
      try { const h = await s.request('thread/read', { threadId: id, includeTurns: false }); source = String((h && h.thread && (h.thread.name || h.thread.preview)) || '').split('\n')[0]; } catch (_) { /* untitled */ }
    }
    let name = '';
    if (source) {
      let others = [];
      try {
        const l = await s.request('thread/list', { limit: 100, ...(t.cwd || cwd ? { cwd: String(t.cwd || cwd) } : {}) });
        others = ((l && l.data) || []).map((x) => x && x.name).filter(Boolean);
      } catch (e) { log(`thread/list for the fork's title: ${e.message}`); }
      name = forkTitle(source, others);
      if (name) {
        try { await s.request('thread/name/set', { threadId: newId, name }); } catch (e) { log(`naming the fork ${newId}: ${e.message}`); name = ''; }
      }
    }
    api.fireSessions({});
    return { id: newId, cwd: String(t.cwd || cwd || ''), title: name || String(t.name || '') };
  }

  /* The rewind staged for each conversation: the turn to revert from. */
  const staged = new Map();

  /* Applies the file changes of turn `turnId` of `conv` in reverse (`undo`) or again. */
  async function turnChanges(conv, turnId, undo) {
    const result = (status, said, more = {}) => ({ status, applied: [], skipped: [], conflicts: [], said, ...more });
    if (conv.status !== 'idle') return result('error', 'Wait for the turn to end first.');
    const s = conv._server;
    const turn = (await turnsOf(s, conv.id)).find((t) => String(t.id) === String(turnId));
    if (!turn) return result('error', 'Codex has no such turn in this conversation.');
    const items = (turn.items || []).filter((i) => i && i.type === 'fileChange' && i.status === 'completed' && Array.isArray(i.changes) && i.changes.length);
    if (!items.length) return result('error', 'This turn changed no files.');
    /* One patch for each file change, as Codex's panel applies them, in the git work tree of its first file. */
    const batches = [];
    let size = 0;
    for (const item of items) {
      const dir = path.dirname(path.resolve(conv.cwd || '/', item.changes[0].path));
      const root = await rootOf(fs.existsSync(dir) ? dir : (conv.cwd || dir));
      if (!root) return result('error', 'Undo needs the files to be in a Git repository.');
      const patches = item.changes.map((c) => gitPatchOf(c, root));
      if (patches.some((p) => p === null)) return result('error', 'A change of this turn is outside the Git repository of its other files.');
      const text = patches.join('');
      size += text.length;
      if (size > PATCH_MAX) return result('error', 'The changes of this turn are too large to undo here.');
      batches.push({ root, text, paths: item.changes.map((c) => relative(root, path.resolve(root, (c.kind && c.kind.move_path) || c.path))) });
    }
    const order = undo ? batches.slice().reverse() : batches;
    const applied = [];
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-plus-apply-'));
    try {
      for (const b of order) {
        const file = path.join(tmpDir, 'patch.diff');
        fs.writeFileSync(file, b.text);
        const r = await git(['apply', ...(undo ? ['-R'] : []), '--whitespace=nowarn', file], b.root, { env });
        if (r.code !== 0) {
          const conflicts = failedPaths(r.stderr);
          const skipped = b.paths.filter((p) => !conflicts.includes(p));
          const first = String(r.stderr || r.stdout || '').split('\n').find((l) => l.trim()) || `git apply ended with ${r.code}`;
          log(`git apply${undo ? ' -R' : ''} in ${b.root}: ${first}`);
          return result(applied.length ? 'partial' : 'error',
            `${applied.length ? 'Some' : 'None'} of the changes were ${undo ? 'reverted' : 'applied again'}: ${first.slice(0, 180)}`, { applied, skipped, conflicts });
        }
        applied.push(...b.paths);
      }
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* left for the OS */ }
    }
    return result('success', '', { applied: [...new Set(applied)] });
  }

  return {
    engine: {
      canForkBefore: () => true,
      async forkBefore(id, messageId) {
        const s = await api.server();
        const turn = await turnOfMessage(s, id, messageId);
        const open = api.open.get(id);
        return fork(s, id, { beforeTurnId: String(turn.id) }, { title: open ? open.title : '', cwd: open ? open.cwd : '' });
      },
      canRewind: () => true,
      async rewindStage(id, messageId) {
        const s = api.open.get(id) ? api.open.get(id)._server : await api.server();
        const turn = await turnOfMessage(s, id, messageId);
        staged.set(id, String(turn.id));
        return { messageId: String(messageId), tracked: false, files: [] };
      },
      async rewindCommit(id) {
        const before = staged.get(id);
        if (!before) throw new EngineError('unsupported', 'No rewind is staged for this conversation.');
        const open = api.open.get(id);
        if (open && open.status !== 'idle') throw new Error('Stop the turn or wait for it to end before rewinding.');
        const s = open ? open._server : await api.server();
        await s.request('thread/revert', { threadId: id, beforeTurnId: before });
        staged.delete(id);
        api.fireSessions({ sessionId: id });
      },
      async rewindClear(id) { staged.delete(id); },
    },
    conversation(conv) {
      return {
        async forkThrough(turnId) {
          if (!turnId) throw new EngineError('unsupported', 'That reply has no turn to branch from.');
          return fork(conv._server, conv.id, { lastTurnId: String(turnId) }, { title: conv.title, cwd: conv.cwd });
        },
        undoTurnChanges: (turnId) => turnChanges(conv, turnId, true),
        reapplyTurnChanges: (turnId) => turnChanges(conv, turnId, false),
      };
    },
    dispose() { staged.clear(); roots.clear(); },
  };
}

module.exports = { create, forkTitle, gitPatchOf, failedPaths };
