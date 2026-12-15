// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Going on from one turn of a Codex conversation, as Codex's own panel does it.
 *
 * Engine methods (src/engines/contract.js names them where the chat pages already use them):
 *   forkSession(id), canFork()   a copy of the whole conversation, as Codex's "Branch chat": Promise of { id, cwd, title }
 *   forkBefore(id, messageId), canForkBefore()   a new conversation with the history before the user message
 *                                                `messageId` (a replayed userMessage's), by thread/fork's beforeTurnId:
 *                                                Promise of { id, cwd, title }
 *   rewindModes(id)              what rewinding `id` can take back: ['both', 'code', 'conversation'] when its folder is
 *                                in a git repository, else ['conversation']
 *   rewindStage(id, messageId, { mode, scope }), rewindCommit(id), rewindClear(id), canRewind()
 *                                taking the conversation, its files or both back to before a user message, `mode`
 *                                'conversation' (the default), 'code' or 'both'. `messageId` is a replayed userMessage's
 *                                id, or a turn's id for a turn with none. The conversation goes back as Codex's panel takes
 *                                it back when a message is edited and sent again: commit has thread/revert drop that
 *                                message's turn and every later one. The files go back as Codex's panel undoes a turn
 *                                (turn-patch.js): staging puts them back at once, the files of that turn and every later
 *                                one, or of that turn alone with `scope: 'turn'` (the Undo of the card under one turn's
 *                                edits), and answers { messageId, tracked, files: [{ file, status, additions, deletions,
 *                                patch }] }, `tracked` whether its files are put back; clear applies them again, and
 *                                commit keeps them as they are, dropping nothing from the conversation under 'code'.
 *                                With mode 'code' and `reapply: true` staging applies those changes again instead, as the
 *                                card's Reapply does once its Undo has been done (files and refusals in its words for that)
 *   rewindCheck(id, messageId, { mode, scope, reapply })   Promise of { ok, why, files }: whether staging would put the files
 *                                back, without doing it. `why` is '' or 'running' (a turn runs; never for the Undo of a
 *                                card, mode 'code' with `scope: 'turn'`, which Codex's card offers while another turn
 *                                runs, and whose staging goes on then too), 'notGitRepo',
 *                                'outsideRepo', 'tooLarge', 'unknownChange' (turn-patch.js planOf), 'noTurn'; `files` as
 *                                staging gives them, [] for nothing to put back
 * Conversation methods:
 *   forkThrough(turnId)        Codex's "Branch in new chat" under a reply: a new conversation with the history up to
 *                              and with turn `turnId`, by thread/fork's lastTurnId, named as Codex's panel names it
 *                              (forkTitle): Promise of { id, cwd, title }
 *
 * Codex 0.177 measured: thread/fork with lastTurnId gives the turns through that one, with beforeTurnId those before
 * it; a fork reports config.toml's sandbox, not the source's; a conversation with forks cannot be deleted while they
 * are ("forked history still references it"); thread/revert keeps the files on disk as they are. A fork does not put
 * any files back (forkBefore with { code: true } is refused): it works in the same folder as its source, whose files
 * would change with it.
 *
 * A rewind that cannot put the files back is refused with an EngineError of code 'rewindFailed' whose message is the
 * title Codex's panel shows ("Undo requires a Git repository", "No changes reverted", ...), `detail` the text under it,
 * and `result` git's answer ({ status, appliedPaths, skippedPaths, conflictedPaths, output }, the paths relative to
 * `root`, the work tree) when git refused; the
 * files are left as they were. Putting them back again (clear) is refused the same way, in the panel's words for
 * reapplying.
 */
const { readWhole } = require('./history-read');
const { EngineError } = require('../contract');
const patch = require('./turn-patch');

const MODES = Object.freeze(['both', 'code', 'conversation']);
const RUNNING = 'Stop the turn or wait for it to end before rewinding.';
/* The Undo or Reapply of a turn's change card, which Codex's card offers whether or not a turn runs. */
const cardUndo = (mode, o) => mode === 'code' && !!o && o.scope === 'turn';
const FILE_REASONS = Object.freeze({ notGitRepo: 'notGitRepo', outsideRepo: 'outsideRepo', tooLarge: 'tooLarge', unknownChange: 'unknownChange' });

/* Codex's panel numbers a fork "<title> (n)", n from 2, the whole at most TITLE_MAX characters. */
const NUMBERED = /^(.*) \((\d+)\)$/u;
const TITLE_MAX = 60;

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

function create(api) {
  const { log } = api;
  /* The turns of `id` on handle `s`, oldest first. */
  async function turnsOf(s, id) {
    const r = await readWhole(s, id);
    return (r && r.thread && Array.isArray(r.thread.turns) ? r.thread.turns : []);
  }
  async function turnOfMessage(s, id, messageId) {
    return (await turnAndAfter(s, id, messageId)).turn;
  }
  /* The turn of `id` that begins with user message `messageId` (or whose id it is), with the turns after it. */
  async function turnAndAfter(s, id, messageId) {
    const turns = await turnsOf(s, id);
    const want = String(messageId);
    let at = turns.findIndex((t) => (t.items || []).some((i) => i && i.type === 'userMessage' && String(i.id) === want));
    if (at < 0) at = turns.findIndex((t) => String(t.id) === want);
    if (at < 0) throw new EngineError('unsupported', 'Codex has no turn that begins with that message.');
    return { turn: turns[at], turns: turns.slice(at) };
  }
  const serverOf = async (id) => (api.open.get(id) ? api.open.get(id)._server : api.server());
  const busy = (id) => { const open = api.open.get(id); return !!open && open.status !== 'idle' && open.turnRunning !== false; };
  const cwdOf = (id, turn) => { const open = api.open.get(id); return String((open && open.cwd) || (turn && turn.cwd) || ''); };

  /* What putting back the files of `messageId`'s turn (and the later ones unless `scope` is 'turn') would do:
     { messageId, turnId, root, patches, files } or { why }. */
  async function filePlan(id, messageId, scope, reapply = false) {
    const s = await serverOf(id);
    const { turn, turns } = await turnAndAfter(s, id, messageId);
    const cwd = cwdOf(id, turn);
    const batches = patch.batchesOf(scope === 'turn' ? [turn] : turns, cwd);
    const base = { messageId: String(messageId), turnId: String(turn.id) };
    if (!batches.length) return { ...base, root: '', patches: [], files: [] };
    const root = await patch.gitRootOf(batches[0].cwd || cwd) || await patch.gitRootOf(cwd);
    if (!root) return { ...base, why: FILE_REASONS.notGitRepo };
    const plan = patch.planOf(batches, root, { reapply });
    if (plan.why) return { ...base, why: FILE_REASONS[plan.why] || plan.why };
    return { ...base, root, patches: plan.patches, files: plan.files };
  }
  function refusal(action, why, result, root = '') {
    const r = why === FILE_REASONS.notGitRepo ? { errorCode: 'not-git-repo', appliedPaths: [], skippedPaths: [], conflictedPaths: [] } : result;
    const w = patch.failureOf(action, r);
    const detail = why === FILE_REASONS.outsideRepo ? 'Some of the files it changed are outside the Git repository.'
      : why === FILE_REASONS.tooLarge ? 'Its changes are too large to undo.' : why === FILE_REASONS.unknownChange ? 'Codex reported a change it cannot undo.' : w.detail;
    return Object.assign(new EngineError('rewindFailed', w.title), { detail, ...(result ? { result, root } : {}), ...(why ? { why } : {}) });
  }
  const modeOf = (o) => {
    const m = o && o.mode !== undefined ? String(o.mode) : 'conversation';
    if (!MODES.includes(m)) throw new EngineError('unsupported', `Codex cannot rewind with mode ${m}.`);
    if (o && o.reapply && m !== 'code') throw new EngineError('unsupported', 'Only the files can be applied again, with mode code.');
    return m;
  };

  /* thread/fork of `id` at `at` ({ lastTurnId } or { beforeTurnId }), named after the source as Codex's panel names a
     fork: { id, cwd, title }. The fork runs with the source's model, effort and approval mode (index.js forkParams):
     Codex would give it config.toml's. */
  async function fork(s, id, at, { title = '', cwd = '' } = {}) {
    const r = await s.request('thread/fork', { threadId: id, ...at, excludeTurns: true, ...(cwd ? { cwd } : {}), ...(await api.forkParams(s, id)) });
    const t = (r && r.thread) || {};
    const newId = String(t.id || '');
    if (!newId) throw new Error('Codex did not return the new conversation.');
    api.noteFork(newId, r && r.model);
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

  /* The rewind staged for each conversation: { before, mode, root, patches }, `before` the turn to revert from and
     `patches` the ones staging applied the other way, empty when it put no files back. */
  const staged = new Map();

  return {
    engine: {
      canFork: () => true,
      async forkSession(id) {
        const s = await api.server();
        const open = api.open.get(id);
        return fork(s, id, {}, { title: open ? open.title : '', cwd: open ? open.cwd : '' });
      },
      canForkBefore: () => true,
      async forkBefore(id, messageId, o = {}) {
        if (o && o.code) throw new EngineError('unsupported', 'Codex cannot put the files back for a new conversation: it works in the same folder as this one.');
        const s = await api.server();
        const turn = await turnOfMessage(s, id, messageId);
        const open = api.open.get(id);
        return fork(s, id, { beforeTurnId: String(turn.id) }, { title: open ? open.title : '', cwd: open ? open.cwd : '' });
      },
      canRewind: () => true,
      rewindModes(id) {
        const open = api.open.get(id);
        return open && patch.insideGitRepo(open.cwd) ? [...MODES] : ['conversation'];
      },
      async rewindCheck(id, messageId, o = {}) {
        const mode = modeOf(o);
        const noTurn = (e) => { if (e instanceof EngineError) return { ok: false, why: 'noTurn', files: [] }; throw e; };
        if (mode === 'conversation') {
          try { await turnOfMessage(await serverOf(id), id, messageId); } catch (e) { return noTurn(e); }
          return { ok: true, why: '', files: [] };
        }
        if (busy(id) && !cardUndo(mode, o)) return { ok: false, why: 'running', files: [] };
        let plan;
        try { plan = await filePlan(id, messageId, o.scope, !!o.reapply); } catch (e) { return noTurn(e); }
        return plan.why ? { ok: false, why: plan.why, files: [] } : { ok: true, why: '', files: plan.files };
      },
      async rewindStage(id, messageId, o = {}) {
        const mode = modeOf(o);
        const had = staged.get(id);
        if (had && had.patches.length) throw new EngineError('unsupported', 'Another rewind of this conversation is waiting to be committed or cleared.');
        if (mode === 'conversation') {
          const turn = await turnOfMessage(await serverOf(id), id, messageId);
          staged.set(id, { before: String(turn.id), mode, root: '', patches: [] });
          return { messageId: String(messageId), tracked: false, files: [] };
        }
        if (busy(id) && !cardUndo(mode, o)) throw new Error(RUNNING);
        const again = !!o.reapply;
        const action = again ? 'reapply' : 'undo';
        const plan = await filePlan(id, messageId, o.scope, again);
        if (plan.why) throw refusal(action, plan.why);
        const order = again ? plan.patches : [...plan.patches].reverse();
        if (order.length) {
          const r = await patch.applyAll(plan.root, order, !again);
          if (!r.ok) throw refusal(action, '', r.result, plan.root);
          log(`rewind of ${id} ${again ? 'applied again' : 'put back'} ${plan.files.length} files from turn ${plan.turnId}${o.scope === 'turn' ? ' alone' : ' on'}`);
        }
        staged.set(id, { before: plan.turnId, mode, root: plan.root, patches: order, reapply: again });
        return { messageId: String(messageId), tracked: true, files: plan.files };
      },
      async rewindCommit(id) {
        const st = staged.get(id);
        if (!st) throw new EngineError('unsupported', 'No rewind is staged for this conversation.');
        if (st.mode === 'code') { staged.delete(id); return; }
        const open = api.open.get(id);
        if (open && open.status !== 'idle' && open.turnRunning !== false) throw new Error(RUNNING);
        const s = open ? open._server : await api.server();
        await s.request('thread/revert', { threadId: id, beforeTurnId: st.before });
        staged.delete(id);
        api.fireSessions({ sessionId: id });
      },
      async rewindClear(id) {
        const st = staged.get(id);
        if (!st) return;
        if (st.patches.length) {
          const r = await patch.applyAll(st.root, [...st.patches].reverse(), !!st.reapply);
          if (!r.ok) throw refusal(st.reapply ? 'undo' : 'reapply', '', r.result, st.root);
          log(`rewind of ${id} cleared: its files ${st.reapply ? 'put back' : 'applied again'}`);
        }
        staged.delete(id);
      },
    },
    conversation(conv) {
      return {
        async forkThrough(turnId) {
          if (!turnId) throw new EngineError('unsupported', 'That reply has no turn to branch from.');
          return fork(conv._server, conv.id, { lastTurnId: String(turnId) }, { title: conv.title, cwd: conv.cwd });
        },
      };
    },
    dispose() { staged.clear(); },
  };
}

module.exports = { create, forkTitle };
