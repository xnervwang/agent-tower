// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex conversations of the README screenshots (test/vscode/readme-shots.js), with no Codex and no model: methods
 * for the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA) that list, read and resume the
 * rollouts under $CODEX_HOME/sessions as Codex does, and list the model they ran on.
 *
 * A thread's turns are read from its rollout: a turn runs from its task_started to its task_complete, and its items are
 * those the rollout recorded as each completed (item_completed), turned from the rollout's form into the one
 * thread/turns/list gives (itemOf()). test/vscode/shots/codex.js may export item(recorded, item), which gets each
 * recorded item and the one itemOf() made of it and returns the one to give, or null to leave it out.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

let own = null;
try { own = require('./codex.js'); } catch (_) { own = null; }

const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const secs = (iso) => Math.floor(Date.parse(iso) / 1000);
const camel = (s) => String(s).replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
/* `v` with every key in camel case, as the app-server's v2 types have them. */
const camelKeys = (v) => (Array.isArray(v) ? v.map(camelKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [camel(k), camelKeys(x)])) : v);
const filePath = (u) => (typeof u === 'string' && u.startsWith('file://') ? decodeURIComponent(u.slice(7)) : u);
const msOf = (d) => (d && typeof d === 'object' ? Math.round((Number(d.secs) || 0) * 1000 + (Number(d.nanos) || 0) / 1e6) : null);
/* A command as one line, as Codex gives it, without the shell it ran in. */
const commandOf = (argv) => (Array.isArray(argv) ? (argv.length === 3 && /(^|\/)(ba|z)?sh$/.test(argv[0]) && /^-l?c$/.test(argv[1]) ? argv[2] : argv.join(' ')) : String(argv || ''));
const ACTIONS = { read: 'read', list_files: 'listFiles', search: 'search' };

/* The recorded item `r` (an item_completed payload's item), with its times, as thread/turns/list gives it. */
function itemOf(r, started, completed) {
  const t = { startedAtMs: started || null, completedAtMs: completed || null };
  switch (r.type) {
    case 'UserMessage':
      return { type: 'userMessage', id: r.id, content: (r.content || []).map((c) => (c.type === 'text' ? { type: 'text', text: c.text, text_elements: [] } : camelKeys(c))), ...t };
    case 'AgentMessage':
      return { type: 'agentMessage', id: r.id, text: (r.content || []).map((c) => c.text || '').join(''), ...(r.phase ? { phase: r.phase } : {}), ...t };
    case 'Reasoning':
      return { type: 'reasoning', id: r.id, summary: r.summary_text || [], content: r.raw_content || [], ...t };
    case 'CommandExecution':
      return { type: 'commandExecution', id: r.id, command: commandOf(r.command), cwd: filePath(r.cwd), processId: r.process_id || null, source: r.source === 'user_shell' ? 'userShell' : 'agent',
        status: r.status || 'completed', aggregatedOutput: r.aggregated_output == null ? null : r.aggregated_output, exitCode: r.exit_code == null ? (r.status === 'completed' ? 0 : null) : r.exit_code,
        durationMs: msOf(r.duration), commandActions: (r.parsed_cmd || []).map((a) => ({ ...camelKeys(a), type: ACTIONS[a.type] || 'unknown', command: a.cmd || '' })), ...t };
    case 'FileChange':
      return { type: 'fileChange', id: r.id, status: r.status || 'completed', changes: Object.entries(r.changes || {}).map(([p, c]) => ({ path: p,
        kind: { type: c.type, move_path: c.move_path || null }, diff: c.type === 'add' ? String(c.content || '').split('\n').map((l) => `+${l}`).join('\n') : c.type === 'delete' ? String(c.content || '').split('\n').map((l) => `-${l}`).join('\n') : String(c.unified_diff || '') })), ...t };
    case 'McpToolCall':
      return { type: 'mcpToolCall', id: r.id, server: r.server, tool: r.tool, status: r.status || 'completed', arguments: r.arguments, result: r.result || null, error: r.error || null,
        durationMs: msOf(r.duration), ...t };
    case 'ImageView':
      return { type: 'imageView', id: r.id, path: filePath(r.path), ...t };
    default: {
      const x = camelKeys(r);
      return { ...x, type: lower(r.type), ...t };
    }
  }
}

/* What Codex keeps of each rollout under $CODEX_HOME/sessions: the thread, its turns and the settings it last ran with. */
function rollouts() {
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const n of names) {
      if (n.isDirectory()) walk(path.join(d, n.name));
      else if (/^rollout-.*\.jsonl$/.test(n.name)) out.push(path.join(d, n.name));
    }
  };
  walk(path.join(codexHome(), 'sessions'));
  return out.map(read).filter(Boolean);
}
const cache = new Map();
function read(file) {
  let stat;
  try { stat = fs.statSync(file); } catch (_) { return null; }
  const kept = cache.get(file);
  if (kept && kept.mtime === stat.mtimeMs) return kept.value;
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);
  const meta = (lines.find((l) => l.type === 'session_meta') || {}).payload || {};
  const turns = [];
  let turn = null, settings = {}, context = {}, last = meta.timestamp || '';
  for (const l of lines) {
    const p = l.payload || {};
    if (l.timestamp) last = l.timestamp;
    if (l.type === 'turn_context') context = p;
    if (l.type !== 'event_msg') continue;
    if (p.type === 'thread_settings_applied') settings = p.thread_settings || settings;
    else if (p.type === 'task_started') { turn = { id: p.turn_id, items: [], status: 'inProgress', error: null, startedAt: secs(l.timestamp), completedAt: null }; turns.push(turn); }
    else if (p.type === 'task_complete' && turn && turn.id === p.turn_id) { turn.status = 'completed'; turn.completedAt = secs(l.timestamp); turn.durationMs = p.duration_ms || null; turn = null; }
    else if (p.type === 'item_completed' && p.item) {
      const into = turns.find((x) => x.id === p.turn_id) || turn;
      if (!into) continue;
      let item = itemOf(p.item, p.started_at_ms, p.completed_at_ms);
      if (own && typeof own.item === 'function') item = own.item(p.item, item);
      if (item) into.items.push(item);
    }
  }
  for (const t of turns) if (t.status === 'inProgress') t.status = 'interrupted';
  const first = turns.flatMap((t) => t.items).find((i) => i.type === 'userMessage');
  const preview = first ? first.content.map((c) => c.text || '').join('') : '';
  const thread = { id: meta.id, sessionId: meta.id, preview, name: null, ephemeral: false, cwd: meta.cwd, createdAt: secs(meta.timestamp), updatedAt: Math.floor(stat.mtimeMs / 1000),
    status: { type: 'idle' }, model: settings.model || context.model || '', modelProvider: settings.model_provider_id || meta.model_provider || '', source: meta.source || 'vscode',
    cliVersion: meta.cli_version || '', path: file, gitInfo: null, turns: [] };
  const value = { thread, turns, settings, context, last };
  cache.set(file, { mtime: stat.mtimeMs, value });
  return value;
}
const find = (id) => rollouts().find((r) => r.thread.id === id) || null;

/* The approval policy and sandbox a rollout last ran with, as thread/resume reports them. */
function policyOf(r) {
  const s = r.context.sandbox_policy || {};
  const sandbox = s.type === 'danger-full-access' ? { type: 'dangerFullAccess' } : s.type === 'read-only' ? { type: 'readOnly', networkAccess: !!s.network_access }
    : { type: 'workspaceWrite', writableRoots: s.writable_roots || [], networkAccess: !!s.network_access, excludeTmpdirEnvVar: !!s.exclude_tmpdir_env_var, excludeSlashTmp: !!s.exclude_slash_tmp };
  const ap = r.settings.approval_policy || r.context.approval_policy || 'on-request';
  return { approvalPolicy: ap, sandbox };
}
const effortOf = (r) => r.context.effort || r.context.reasoning_effort || (r.context.collaboration_mode && r.context.collaboration_mode.settings && r.context.collaboration_mode.settings.reasoning_effort) || 'medium';

module.exports = {
  itemOf,
  handle(method, params, fake) {
    switch (method) {
      case 'model/list': {
        const all = rollouts();
        if (!all.length) return false;
        const ids = [...new Set(all.map((r) => r.thread.model).filter(Boolean))];
        fake.reply({ data: ids.map((id, i) => ({ id, model: id, displayName: id, isDefault: i === 0, hidden: false, inputModalities: ['text', 'image'], defaultReasoningEffort: effortOf(all[0]),
          supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh'].map((e) => ({ reasoningEffort: e, description: '' })) })), nextCursor: null });
        return true;
      }
      case 'thread/list': {
        if (params.ancestorThreadId || params.archived) { fake.reply({ data: [], nextCursor: null }); return true; }
        const cwds = params.cwd ? [].concat(params.cwd).map(String) : null;
        const ids = Array.isArray(params.includedThreadIds) ? params.includedThreadIds : null;
        const data = rollouts().map((r) => r.thread).filter((t) => (!cwds || cwds.includes(t.cwd)) && (!ids || ids.includes(t.id))).sort((a, b) => b.updatedAt - a.updatedAt);
        fake.reply({ data, nextCursor: null });
        return true;
      }
      case 'thread/read': {
        const r = find(params.threadId);
        if (!r) return false;
        fake.reply({ thread: { ...r.thread, turns: params.includeTurns ? r.turns : [] } });
        return true;
      }
      case 'thread/turns/list': {
        const r = find(params.threadId);
        if (!r) return false;
        const all = params.sortDirection === 'desc' ? r.turns.slice().reverse() : r.turns;
        const from = Number(params.cursor) || 0;
        const limit = Number(params.limit) || 100;
        fake.reply({ data: all.slice(from, from + limit), nextCursor: from + limit < all.length ? String(from + limit) : null });
        return true;
      }
      case 'thread/resume': {
        const r = find(params.threadId);
        if (!r) return false;
        const thread = { ...r.thread, turns: params.excludeTurns ? [] : r.turns };
        fake.threads.set(thread.id, thread);
        fake.reply({ thread, model: r.thread.model, modelProvider: r.thread.modelProvider, reasoningEffort: effortOf(r), ...policyOf(r) });
        return true;
      }
      default:
        return false;
    }
  },
};
