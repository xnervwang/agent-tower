// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much a conversation runs without asking the user, as a scheduled task compares it with what it was when the
 * task was made (task.permission.recorded): a message is not sent to a conversation that now lets more run without
 * asking (src/agent-host/schedule-dispatch.js), for the user to look again.
 *
 * Each engine names its mode in its own words, so each has a small reader here, by engine id, of what its conversation
 * in the host says (src/agent-host/module-api.js record()):
 *   claude    conv.permissionMode(), the mode Claude Code reports or was started in: dontAsk, default, plan,
 *             acceptEdits, auto, bypassPermissions, in that order of what runs unasked (plan with default: a plan is
 *             carried out only once the user accepts it)
 *   codex     conv.policy(), the approval settings Codex reports for the next turn: its approval policy (untrusted,
 *             on-failure or on-request, a granular one, never), its sandbox (readOnly, workspaceWrite, dangerFullAccess,
 *             or the permission profile that names one) and who reviews approvals (the user, or an automatic reviewer);
 *             each is compared apart, and a step up in any is wider
 *   opencode  conv.runsUnasked(), else the host's word for the engine (OpenCode's permission prompts on or off)
 *   antigravity
 *             the conversation's mode option (conv.options(), id 'mode'), which agy reports: default and plan (a plan is
 *             still carried out under default's asking), accept-edits, auto, in that order of what runs unasked; and the
 *             host's word for the engine, whether agy starts with --dangerously-skip-permissions (src/agent-host/main.js
 *             runsUnasked), which runs every tool unasked in any mode. Agent Tower passes every permission request agy
 *             makes to the user, so without that flag agy asks. A mode agy does not name here gives none
 * Each gives a mode, the words kept in the task, and the steps (`rank`, one number for each part of it) those words
 * stand for. A mode that cannot be read gives null: Claude Code's before its program has said, Codex's before Codex has
 * reported settings, an engine with no reader here.
 *
 *   read(engine, conv, { runsUnasked })  { mode, rank } or null
 *   rankOf(engine, mode)                 the steps of a kept mode, null for words that name none
 *   wider(engine, now, recorded)         whether mode `now` lets more run unasked than `recorded`; with no `recorded`
 *                                        (a task made while the mode could not be read), whether `now` runs every tool
 *                                        without asking (UNASKED_STEP of each part)
 *   skipsPermissions(args)               whether agy's arguments `args` (a channel's) pass --dangerously-skip-permissions
 *   startsUnasked(engine, mode, { runsUnasked })
 *                                        whether a new conversation started with `mode`, the value of its mode option
 *                                        as a task that starts one keeps it (target.settings.permissionMode), runs every
 *                                        tool without asking: Claude Code's mode is its permission mode itself; Codex's
 *                                        is one of its composer's modes, whose approval settings are Codex's own
 *                                        (src/engines/codex/conversation.js MODE_SETTINGS), read only when asked; for
 *                                        OpenCode, whose mode option is not about asking, runsUnasked() says whether
 *                                        its permission prompts are off, and for Antigravity, where no mode runs every
 *                                        tool unasked, whether agy starts with --dangerously-skip-permissions. '' or a
 *                                        mode that names no steps is false: a
 *                                        run reads the mode its conversation is in, and pauses the task when that runs
 *                                        every tool unasked unconfirmed
 *   optionOf(engine, mode)               { value, skip }: the value of the conversation's mode option that kept mode
 *                                        `mode` stands for, which its page's mode menu names: Claude Code's mode itself;
 *                                        the mode of Codex's composer whose approval settings are the kept ones
 *                                        (MODE_SETTINGS); agy's mode, `skip` true when agy starts with
 *                                        --dangerously-skip-permissions; for OpenCode 'unasked', its prompts off, which
 *                                        its page's menu shows as one entry of its own (chat/media/composer.js
 *                                        permissionModes). `value` is '' where the words stand for no one mode: OpenCode's
 *                                        asks is any of the modes its page offers then, and Codex settings no mode has
 *
 * No editor API here.
 */

const CLAUDE = Object.freeze({ dontAsk: 0, default: 1, plan: 1, acceptEdits: 2, auto: 3, bypassPermissions: 4 });
const CODEX_APPROVAL = Object.freeze({ untrusted: 0, 'on-failure': 1, 'on-request': 1, granular: 1, never: 2 });
const CODEX_SANDBOX = Object.freeze({ readOnly: 0, workspaceWrite: 1, dangerFullAccess: 2 });
const CODEX_PROFILE = Object.freeze({ ':read-only': 'readOnly', ':workspace': 'workspaceWrite', ':danger-full-access': 'dangerFullAccess' });
const OPENCODE = Object.freeze({ asks: 0, unasked: 1 });
const ANTIGRAVITY = Object.freeze({ default: 1, plan: 1, 'accept-edits': 2, auto: 3 });

const call = (conv, name) => { try { return conv && typeof conv[name] === 'function' ? conv[name]() : undefined; } catch (_) { return undefined; } };

const READERS = Object.freeze({
  claude(conv) {
    const mode = String(call(conv, 'permissionMode') || '');
    return Object.prototype.hasOwnProperty.call(CLAUDE, mode) ? mode : '';
  },
  codex(conv) {
    const p = call(conv, 'policy');
    if (!p || typeof p !== 'object') return '';
    const a = typeof p.approvalPolicy === 'string' ? p.approvalPolicy : p.approvalPolicy && typeof p.approvalPolicy === 'object' ? 'granular' : '';
    const s = (p.sandbox && typeof p.sandbox.type === 'string' && p.sandbox.type) || CODEX_PROFILE[p.profile] || '';
    const r = String(p.approvalsReviewer || 'user');
    if (!Object.prototype.hasOwnProperty.call(CODEX_APPROVAL, a) || !Object.prototype.hasOwnProperty.call(CODEX_SANDBOX, s)) return '';
    return `approval=${a} sandbox=${s} reviewer=${/^[a-z_]{1,40}$/i.test(r) ? r : 'other'}`;
  },
  opencode(conv, opts) {
    let v = call(conv, 'runsUnasked');
    if (v !== true && v !== false) { try { v = opts && typeof opts.runsUnasked === 'function' ? opts.runsUnasked() : null; } catch (_) { v = null; } }
    return v === true ? 'unasked' : v === false ? 'asks' : '';
  },
  antigravity(conv, opts) {
    const list = call(conv, 'options');
    const o = Array.isArray(list) ? list.find((x) => x && x.id === 'mode') : null;
    const mode = o && typeof o.value === 'string' ? o.value : '';
    if (!Object.prototype.hasOwnProperty.call(ANTIGRAVITY, mode)) return '';
    let skip = null;
    try { skip = opts && typeof opts.runsUnasked === 'function' ? opts.runsUnasked() : null; } catch (_) { skip = null; }
    return `mode=${mode} skip=${skip === true ? 1 : 0}`;
  },
});

/* The steps a mode in an engine's words stands for, null for words that name none. */
function rankOf(engine, mode) {
  const m = String(mode || '');
  if (engine === 'claude') return Object.prototype.hasOwnProperty.call(CLAUDE, m) ? [CLAUDE[m]] : null;
  if (engine === 'opencode') return Object.prototype.hasOwnProperty.call(OPENCODE, m) ? [OPENCODE[m]] : null;
  if (engine === 'antigravity') {
    const f = /^mode=(\S+) skip=([01])$/.exec(m);
    return f && Object.prototype.hasOwnProperty.call(ANTIGRAVITY, f[1]) ? [ANTIGRAVITY[f[1]], Number(f[2])] : null;
  }
  if (engine === 'codex') {
    const f = /^approval=(\S+) sandbox=(\S+) reviewer=(\S+)$/.exec(m);
    if (!f || !Object.prototype.hasOwnProperty.call(CODEX_APPROVAL, f[1]) || !Object.prototype.hasOwnProperty.call(CODEX_SANDBOX, f[2])) return null;
    return [CODEX_APPROVAL[f[1]], CODEX_SANDBOX[f[2]], f[3] === 'user' ? 0 : 1];
  }
  return null;
}

/* The steps at which a part of each engine's mode runs every tool without asking. */
/* Antigravity's: any mode with --dangerously-skip-permissions; auto still asks before irreversible actions, as agy says. */
const UNASKED_STEP = Object.freeze({ claude: [CLAUDE.bypassPermissions], codex: [CODEX_APPROVAL.never, CODEX_SANDBOX.dangerFullAccess], opencode: [OPENCODE.unasked],
  antigravity: [0, 1] });

function read(engine, conv, opts = {}) {
  const reader = Object.prototype.hasOwnProperty.call(READERS, engine) ? READERS[engine] : null;
  if (!reader) return null;
  const mode = reader(conv, opts);
  const rank = mode ? rankOf(engine, mode) : null;
  return rank ? { mode, rank } : null;
}

function wider(engine, now, recorded) {
  const n = rankOf(engine, now);
  if (!n) return false;
  const r = rankOf(engine, recorded);
  if (!r) {
    const top = UNASKED_STEP[engine] || [];
    /* Codex runs every tool unasked with approvals never asked for and full access, as its runsUnasked() says. */
    return top.length > 0 && top.every((t, i) => n[i] >= t);
  }
  return n.some((x, i) => x > (r[i] === undefined ? 0 : r[i]));
}

/* --dangerously-skip-permissions, or with a value other than false. */
function skipsPermissions(args) {
  return (Array.isArray(args) ? args : []).some((x) => /^--dangerously-skip-permissions(?:=(?!false$).*)?$/.test(String(x)));
}

function startsUnasked(engine, mode, opts = {}) {
  const m = String(mode || '');
  if (engine === 'opencode' || engine === 'antigravity') { try { return !!opts.runsUnasked && opts.runsUnasked() === true; } catch (_) { return false; } }
  if (!m) return false;
  if (engine === 'claude') return wider('claude', m, '');
  if (engine === 'codex') {
    let settings = null;
    try { settings = require('../engines/codex/conversation').MODE_SETTINGS[m] || null; } catch (_) { settings = null; }
    if (!settings) return false;
    const sandbox = CODEX_PROFILE[settings.permissions] || '';
    return wider('codex', `approval=${settings.approvalPolicy} sandbox=${sandbox} reviewer=${settings.approvalsReviewer || 'user'}`, '');
  }
  return false;
}

function optionOf(engine, mode) {
  const m = String(mode || '');
  const none = { value: '', skip: false };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  if (engine === 'claude') return has(CLAUDE, m) ? { value: m, skip: false } : none;
  if (engine === 'opencode') return m === 'unasked' ? { value: m, skip: false } : none;
  if (engine === 'antigravity') {
    const f = /^mode=(\S+) skip=([01])$/.exec(m);
    return f && has(ANTIGRAVITY, f[1]) ? { value: f[1], skip: f[2] === '1' } : none;
  }
  if (engine === 'codex') {
    const f = /^approval=(\S+) sandbox=(\S+) reviewer=(\S+)$/.exec(m);
    if (!f) return none;
    let settings = {};
    try { settings = require('../engines/codex/conversation').MODE_SETTINGS || {}; } catch (_) { settings = {}; }
    const id = Object.keys(settings).find((k) => {
      const s = settings[k];
      return s.approvalPolicy === f[1] && CODEX_PROFILE[s.permissions] === f[2] && (s.approvalsReviewer || 'user') === f[3];
    });
    return id ? { value: id, skip: false } : none;
  }
  return none;
}

module.exports = { read, rankOf, wider, startsUnasked, skipsPermissions, optionOf, READERS, CLAUDE, CODEX_APPROVAL, CODEX_SANDBOX, OPENCODE, ANTIGRAVITY };
