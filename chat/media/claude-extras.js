// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation's page adds as Claude Code's own panel has it, from the data the Claude Code engine
 * gives (src/engines/claude/extras.js): the session's changes as +N −M beside the message box's buttons, which opens
 * them in a multi-file diff; the prompt cache's state, a clock that turns up once the cache has gone cold and a line in
 * the model pill's tooltip while it is warm; the Status, Sandbox, Skills and Plugins dialogs, where the last three
 * change what they show as Claude Code's panel does (a plugin installed, turned on or off and uninstalled, a sandbox
 * setting, a skill's state), with the panel's words for what is doing, done and failed; the card that
 * offers auto mode as the default permission mode; the Continue / Stop card of auto mode's built-in classifier; and the
 * words of a call auto mode's classifier refused. The host's side is chat/src/host/claude-extras.js. The page loads it
 * as window.ClaudeExtras; chat.js creates it for a Claude Code page only.
 *
 * Messages in:  claudeChanges { count, added, removed }, claudeCache { record }, claudeAuto { auto, mode },
 *               claudeDialog { kind, seq, state: 'loading' | 'ready' | 'more', data, error, again },
 *               claudeOpDone { seq, kind, ok, data, error: { message, code, failure } }.
 * Messages out: claudeReady, claudeReview, claudeDialog { kind, seq, again? }, claudeAutoAnswer { choice },
 *               claudeRespondDialog { requestId, choice }, claudeOp { seq, kind, ... } (src/host/claude-extras.js),
 *               copy { text } for Copy error.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeExtras = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- the prompt cache, as Claude Code's panel reads its record ---------- */

  const TTL_MS = Object.freeze({ '5m': 300000, '1h': 3600000 });
  /* The panel adds a line to the conversation when it is opened idle with at least this many tokens to write again. */
  const RESUME_NOTE_TOKENS = 100000;

  /* The cache's state at `now` from its record ({ anchorAt, ttl, ttlMs, recacheTokens, compactedAt }):
     { kind: 'unknown' }, { kind: 'warm', ttl, msLeft, minutesLeft } or { kind: 'cold', reason: 'compacted' | 'expired',
     idleMs, recacheTokens }. */
  function cacheWindow(record, now) {
    const r = record && typeof record === 'object' ? record : null;
    if (r && Number.isFinite(r.compactedAt)) return { kind: 'cold', reason: 'compacted', idleMs: Math.max(0, now - r.compactedAt) };
    const ttlMs = r && Number(r.ttlMs) > 0 ? Number(r.ttlMs) : r ? TTL_MS[r.ttl] : 0;
    if (!r || !Number.isFinite(r.anchorAt) || !ttlMs) return { kind: 'unknown' };
    const left = Math.min(ttlMs, r.anchorAt + ttlMs - now);
    if (left > 0) return { kind: 'warm', ttl: r.ttl, msLeft: left, minutesLeft: Math.ceil(left / 60000) };
    return { kind: 'cold', reason: 'expired', idleMs: now - r.anchorAt, ...(Number.isFinite(r.recacheTokens) ? { recacheTokens: r.recacheTokens } : {}) };
  }

  /* How long the session has been idle: 9m, 2h 5m, 3d 4h. */
  function idleText(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ${m % 60}m`;
    return `${Math.floor(h / 24)}d ${h % 24}h`;
  }
  /* How long ago, as the panel's list of messages to rewind to says it: just now, 30m ago, 2h ago, 3d ago. */
  function agoText(ms) {
    const m = Math.floor(Math.max(0, Number(ms) || 0) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
  }
  /* A count of tokens: 950, 22k, 1.2M. */
  function tokensText(n) {
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1000) return `${Math.round(n / 1000)}k`;
    return String(n);
  }
  /* The clock's words, and the line under them, for a cache state. */
  function cacheTip(w) {
    if (!w || w.kind === 'unknown') return '';
    if (w.kind === 'warm') return `Prompt cache warm, about ${w.minutesLeft} min left.`;
    return w.reason === 'compacted' ? 'This session was compacted, so your next message can be slower.' : `This session has been idle for ${idleText(w.idleMs)}.`;
  }
  function cacheHint(w) {
    if (!w || w.kind !== 'cold' || w.reason !== 'expired') return '';
    return `Your next message can be slower and cost more${Number.isFinite(w.recacheTokens) ? ` (about ${tokensText(w.recacheTokens)} tokens)` : ''}.`;
  }
  /* The model pill's tooltip line while the cache is warm. */
  function cacheTimeLeft(w) {
    return w && w.kind === 'warm' ? `Prompt cache expires in about ${w.minutesLeft} min.` : '';
  }
  /* The line the panel puts in a conversation opened idle with a large cache to write again; '' for none. */
  function resumeNote(w) {
    if (!w || w.kind !== 'cold' || w.reason !== 'expired' || !((w.recacheTokens || 0) >= RESUME_NOTE_TOKENS)) return '';
    return `Idle ${idleText(w.idleMs)}. ${cacheHint(w)}`;
  }

  /* ---------- the session's changes ---------- */

  const CHANGES_NOTE = 'Leaves out files changed only by shell commands, and may miss others.';
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  /* A count on the button: 1.2k from 1,000, 12k from 10,000. */
  const shortCount = (n) => (n >= 1000 ? `${Number((n / 1000).toFixed(n < 1e4 ? 1 : 0))}k` : String(n));
  /* The button's parts and tooltip for the totals { count, added, removed }; null while no file changed. */
  function changesButton(t) {
    const count = t && Number(t.count) > 0 ? Number(t.count) : 0;
    if (!count) return null;
    const added = Math.max(0, Number(t.added) || 0);
    const removed = Math.max(0, Number(t.removed) || 0);
    const files = plural(count, 'file');
    const label = [`Review changes: ${files}`, added > 0 && `${added.toLocaleString('en-US')} ${added === 1 ? 'line' : 'lines'} added`,
      removed > 0 && `${removed.toLocaleString('en-US')} ${removed === 1 ? 'line' : 'lines'} removed`].filter(Boolean).join(', ');
    return { files: added === 0 && removed === 0 ? files : '', added: added > 0 ? `+${shortCount(added)}` : '', removed: removed > 0 ? `−${shortCount(removed)}` : '',
      label, title: `${label}. ${CHANGES_NOTE}` };
  }

  /* ---------- a call auto mode's classifier refused ---------- */

  const BLOCKED_HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
  const BLOCKED_TAIL = ' If you have other tasks that don\'t depend on this action, continue working on those. ';
  /* The classifier's reason in a refused call's result, or null when the result is not such a refusal. */
  function blockedReason(text) {
    const t = String(text || '');
    if (!t.startsWith(BLOCKED_HEAD)) return null;
    const end = t.indexOf(BLOCKED_TAIL, BLOCKED_HEAD.length);
    const reason = (end >= 0 ? t.slice(BLOCKED_HEAD.length, end) : t.slice(BLOCKED_HEAD.length)).trim().replace(/([.!?…])\.$/, '$1');
    return reason || 'No reason provided';
  }
  /* The words a refused tool row shows: the reason the event gave (`autoBlock`), else the one its result carries. */
  function blockOf(item) {
    if (!item || item.kind !== 'tool' || item.state !== 'error') return null;
    if (typeof item.autoBlock === 'string' && item.autoBlock) return item.autoBlock;
    return blockedReason(item.result);
  }

  /* ---------- the offer of auto mode as the default ---------- */

  const AUTO_TEXT = 'Auto mode lets Claude handle permission prompts automatically. Claude checks each tool call for risky actions and prompt injection before executing, runs the ones it assesses as lower-risk, and blocks the rest.';
  const AUTO_DOCS = 'https://code.claude.com/docs/en/permission-modes';
  const KEEP_WORDS = Object.freeze({ default: 'manual mode', plan: 'plan mode', acceptEdits: 'accept edits', dontAsk: "don't ask", bypassPermissions: 'bypass permissions', bypassLaunch: "bypass and don't ask again" });
  /* The card for the engine's autoMode() in permission mode `mode`, or null when there is none to show:
     { title, text, yes, no, closes } (closes: it has a close button, which answers 'later'). */
  function autoOffer(auto, mode) {
    const a = auto && typeof auto === 'object' ? auto : null;
    const nudge = a && typeof a.nudge === 'string' ? a.nudge : '';
    if (!nudge || a.available === 'settings' || a.available === 'model') return null;
    if (nudge === 'bypassLaunch') {
      if (mode !== 'bypassPermissions') return null;
      const free = a.bypassOffer && a.bypassOffer.isFree === true ? 'Free. ' : '';
      return { title: 'Use auto mode instead?', text: `Auto mode blocks mistakes like a stray force push, then Claude tries a safer way. ${free}Use the mode menu to switch back.`,
        yes: 'Yes, use auto mode next time too', no: `No, keep ${KEEP_WORDS.bypassLaunch}`, closes: true };
    }
    return { title: 'Make auto mode your default permission mode?', text: AUTO_TEXT, yes: 'Yes, set auto mode as my default', no: `No, keep ${KEEP_WORDS[nudge] || nudge}`, closes: false };
  }

  /* ---------- the Status dialog ---------- */

  const STATUS_LABELS = Object.freeze({ cwd: 'Working folder', 'Peer address': 'Messaging address', 'Session kind': 'Session type' });
  const MCP_STATES = Object.freeze({ connected: 'Connected', failed: 'Failed', 'needs-auth': 'Needs Auth', pending: 'Connecting…', disabled: 'Disabled', unused: 'Not connected' });
  /* The sections the Status dialog draws, [{ title, rows: [{ label, value, warn }] }]: the program's own, with its labels
     named as Claude Code's panel names them, then the MCP servers and the settings files' errors when there are any. */
  function statusSections(info) {
    const d = info && typeof info === 'object' ? info : {};
    const str = (v) => (v == null ? '' : String(v));
    const out = (Array.isArray(d.sections) ? d.sections : []).filter((s) => s && Array.isArray(s.rows)).map((s) => ({
      title: str(s.title), rows: s.rows.filter((r) => r && r.label).map((r) => ({ label: STATUS_LABELS[r.label] || str(r.label), value: str(r.value) })),
    }));
    const mcp = (Array.isArray(d.mcpServers) ? d.mcpServers : []).filter((m) => m && m.name);
    if (mcp.length) {
      out.push({ title: 'MCP servers', rows: mcp.map((m) => ({
        label: str(m.name),
        value: [MCP_STATES[m.status] || str(m.status), m.scope ? str(m.scope) : '', Number(m.tools) > 0 ? plural(Number(m.tools), 'tool') : '', m.error ? str(m.error) : ''].filter(Boolean).join(' · '),
        warn: m.status === 'failed' || m.status === 'needs-auth',
      })) });
    }
    const errs = (Array.isArray(d.settingsErrors) ? d.settingsErrors : []).filter((e) => e && (e.message || e.path));
    if (errs.length) {
      out.push({ title: 'Settings errors', rows: errs.map((e) => ({ label: [str(e.file), str(e.path)].filter(Boolean).join(': ') || 'Settings', value: str(e.message), warn: true })) });
    }
    return out;
  }

  /* ---------- the Sandbox dialog ---------- */

  /* The two reasons Claude Code's panel writes after the fallback's words when the switch cannot be used. */
  const FALLBACK_LOCKS = Object.freeze(['Turn the sandbox on to change this.', 'Set by a higher-priority configuration.']);
  /* What the Sandbox dialog draws from sandboxInfo() and its `edits` (src/engines/claude/program-dialogs.js):
     { supported, reason, notice, modes: [{ value, label, description, current }], modeLocked, fallback: { on, text,
     locked }, excludeLocked, excluded, dependencies: { errors, warnings }, depsFirst, restrictions: [[label, values]],
     managedDomains }. Each `…Locked` is why that edit cannot be made, '' when it can. */
  function sandboxView(info) {
    const s = info && typeof info === 'object' ? info : {};
    const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
    const str = (v) => (typeof v === 'string' ? v : '');
    const deps = { errors: list(s.dependencies && s.dependencies.errors), warnings: list(s.dependencies && s.dependencies.warnings) };
    const supported = s.supported !== false;
    const ed = s.edits && typeof s.edits === 'object' ? s.edits : null;
    const locked = ed && ed.locked && typeof ed.locked === 'object' ? ed.locked : {};
    /* An engine that gives no edits makes none: every control stays as it is. */
    const none = ed ? '' : 'Claude Code does not change this here.';
    const reason = ed ? str(ed.reason) : !supported ? 'Sandboxing is not available on this platform.' : s.locked ? 'These settings are set by a higher-priority configuration and cannot be changed here.'
      : deps.errors.length ? 'The sandbox cannot run until the missing dependencies below are installed.' : '';
    const notice = ed ? str(ed.notice) : supported && s.enabledInSettings && !s.enabled && !deps.errors.length
      ? 'The sandbox is on in the settings but did not start in this session; start a new session to try again.' : '';
    const current = ed ? str(ed.current) : !s.noSandboxAllowed && s.mode === 'disabled' ? 'regular' : String(s.mode || '');
    const given = ed && Array.isArray(ed.modes) ? ed.modes.filter((m) => m && typeof m.value === 'string' && m.value) : null;
    const modes = (given || [
      ...(s.autoAllowAvailable ? [{ value: 'auto-allow', label: 'Sandbox commands, with auto-allow', description: 'Sandboxed commands run without a permission prompt; your ask and deny rules still apply' }] : []),
      { value: 'regular', label: s.autoAllowAvailable ? 'Sandbox commands, with regular permissions' : 'Sandbox commands', description: 'Commands run inside the sandbox; the usual permission prompts apply' },
      ...(s.noSandboxAllowed ? [{ value: 'disabled', label: 'No sandbox', description: 'Commands run outside the sandbox' }] : []),
    ]).map((m) => ({ value: m.value, label: str(m.label), description: str(m.description), current: m.value === current }));
    const on = s.unsandboxedFallback === true;
    const fallbackLocked = ed ? str(locked.allowUnsandboxedCommands) : none;
    const fallback = { on, locked: fallbackLocked, text: `${on ? 'When a command fails because of a sandbox restriction, Claude may retry it outside the sandbox, with the usual permission prompts.'
      : 'While the sandbox is running, every command Claude runs must run in it, unless its pattern is excluded below.'}${FALLBACK_LOCKS.includes(fallbackLocked) ? ` ${fallbackLocked}` : ''}` };
    const x = s.restrictions && typeof s.restrictions === 'object' ? s.restrictions : {};
    const restrictions = [['Denied reads', list(x.denyRead)], ['Allowed within denied reads', list(x.allowRead)], ['Allowed writes', list(x.allowWrite)],
      ['Denied within allowed writes', list(x.denyWrite)], [x.networkManaged ? 'Allowed domains (managed)' : 'Allowed domains', list(x.allowedDomains)],
      ['Denied domains', list(x.deniedDomains)], ['Allowed Unix sockets', list(x.unixSockets)], ['Patterns ignored on Linux', list(x.ignoredGlobPatterns)],
      ['Unix socket entries with no effect on Linux', list(x.ignoredUnixSockets)]].filter(([, v]) => v.length);
    return { supported, reason, notice, modes, modeLocked: ed ? str(locked.mode) : none, fallback, excludeLocked: ed ? str(locked.excludeCommand) : none,
      excluded: list(s.excludedCommands), dependencies: deps, depsFirst: supported && !s.locked && deps.errors.length > 0, restrictions,
      managedDomains: !!x.networkManaged && !list(x.allowedDomains).length };
  }

  /* ---------- the Skills list ---------- */

  const SKILL_ORDER = Object.freeze(['on', 'name-only', 'user-invocable-only', 'off']);
  const SKILL_STATES = Object.freeze({ on: 'On', 'name-only': 'Name only', 'user-invocable-only': 'User only', off: 'Off' });
  const SKILL_NOTES = Object.freeze({ on: 'Listed for Claude, and yours to invoke', 'name-only': 'Listed for Claude by name only, without its description',
    'user-invocable-only': 'Yours to invoke; Claude does not see it', off: 'Hidden from Claude and from the command list' });
  const SKILL_LOCKS = Object.freeze({ plugin: 'Managed with its plugin', author: "Set in the skill's own file", policy: 'Set by a higher-priority configuration', flag: 'Set by a higher-priority configuration',
    'reserved-name': "Settings can't store an entry with this name; rename the skill's folder or file to configure it" });
  /* A skill's size: < 20, ~200. */
  const skillTokens = (n) => (n < 20 ? '< 20' : `~${Math.round(n / 10) * 10}`);
  /* The rows of the Skills list, by name: [{ key, name, description, source, stateId, label, state, locked, title }];
     `key` is the skill's own name, which its state is set by, `name` how the list writes it. */
  function skillRows(info) {
    const list = info && Array.isArray(info.skills) ? info.skills.filter((s) => s && s.name) : [];
    return list.map((s) => {
      const state = SKILL_STATES[s.state] ? s.state : 'on';
      const lock = s.lockedBy ? SKILL_LOCKS[s.lockedBy] || 'Set by a higher-priority configuration' : '';
      return { key: s.name, name: `/${s.displayName || s.name}`, description: String(s.description || ''), source: `${s.source || 'skill'} · ${skillTokens(Number(s.tokens) || 0)} tokens`,
        stateId: state, label: SKILL_STATES[state], state: `${SKILL_STATES[state]}${lock ? ' · locked' : ''}`, locked: !!lock, title: lock ? `${SKILL_STATES[state]}, locked. ${lock}` : SKILL_NOTES[state] };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  /* ---------- the Plugins dialog ---------- */

  const SCOPES = Object.freeze({ user: 'User', project: 'Project', local: 'Local', managed: 'Managed' });
  const WRITE_SCOPES = Object.freeze(['user', 'project', 'local']);
  /* Why the panel's switch of a plugin the user cannot turn on or off does not move. */
  const PLUGIN_LOCKS = Object.freeze({ on: 'required by your organization', off: 'off by your organization' });
  /* The built-in plugin Claude Code's panel leaves out of its list. */
  const HIDDEN_PLUGINS = Object.freeze(['cc-plugin-verbs@builtin']);
  /* The marketplaces whose plugins have nothing to uninstall. */
  const NOT_UNINSTALLED = Object.freeze(['builtin', 'inline']);
  /* The Plugins dialog's tabs from listPlugins(): { installed, builtin, available, marketplaces, counts } with each row's
     lines drawn, `query` filtering them by name, marketplace and description, and `cwds` the folders of this
     conversation, which tell a project's own install from another project's. */
  function pluginTabs(data, query = '', cwds = []) {
    const d = data && typeof data === 'object' ? data : {};
    const q = String(query || '').trim().toLowerCase();
    const hit = (...texts) => !q || texts.some((t) => String(t || '').toLowerCase().includes(q));
    const rows = (Array.isArray(d.installed) ? d.installed : []).filter((p) => p && p.id && !HIDDEN_PLUGINS.includes(p.id));
    const here = (Array.isArray(cwds) ? cwds : []).map((c) => String(c).replace(/[\\/]+$/, ''));
    const row = (p) => {
      const other = !!p.projectPath && here.length > 0 && !here.includes(String(p.projectPath).replace(/[\\/]+$/, ''));
      const lock = p.lock === 'on' || p.lock === 'off' ? p.lock : '';
      return { id: p.id, name: p.displayName || p.name || p.id, enabled: p.enabled === true, scope: String(p.scope || ''), builtin: p.builtin === true,
        lock, lockText: lock ? PLUGIN_LOCKS[lock] : '', workPlan: p.workPlan === true, projectEnabled: p.projectEnabled === true, projectPath: String(p.projectPath || ''),
        uninstallable: WRITE_SCOPES.includes(p.scope) && p.id.lastIndexOf('@') > 0 && !NOT_UNINSTALLED.includes(p.id.slice(p.id.lastIndexOf('@') + 1)) && !other,
        otherProject: other,
        from: [p.marketplace && !p.builtin ? `from ${p.marketplace}` : '', p.version ? `v${String(p.version).replace(/^v/, '')}` : '', SCOPES[p.scope] && p.scope !== 'managed' ? SCOPES[p.scope] : ''].filter(Boolean).join(' · '),
        meta: lock ? PLUGIN_LOCKS[lock] : '', summary: String(p.summary || '') };
    };
    const installed = rows.filter((p) => !p.builtin).filter((p) => hit(p.name, p.displayName, p.marketplace, p.summary)).map(row);
    const builtin = rows.filter((p) => p.builtin).filter((p) => hit(p.name, p.displayName, p.summary)).map(row);
    const taken = new Set(rows.map((p) => p.id));
    const available = (Array.isArray(d.available) ? d.available : []).filter((p) => p && p.id && !taken.has(p.id)).filter((p) => hit(p.name, p.marketplace, p.description))
      .map((p) => ({ id: p.id, name: p.name || p.id, description: String(p.description || ''), from: p.marketplace ? `from ${p.marketplace}` : '', source: sourceLine(p.source) }));
    const marketplaces = (Array.isArray(d.marketplaces) ? d.marketplaces : []).filter((m) => m && m.name).filter((m) => hit(m.name, m.path))
      .map((m) => ({ name: m.name, source: [m.source, m.path].filter(Boolean).join(' · ') }));
    return { installed, builtin, available, marketplaces, counts: { plugins: rows.filter((p) => !p.builtin).length, builtin: rows.filter((p) => p.builtin).length, marketplaces: (Array.isArray(d.marketplaces) ? d.marketplaces : []).length } };
  }

  /* Where a plugin comes from, as the panel's new look shortens it: "GitHub: owner/repo · 522986d", then the folder in
     the repository, from the engine's `source` { github, commit, path }; '' for a plugin the engine names no
     repository of. */
  function sourceLine(source) {
    const s = source && typeof source === 'object' ? source : {};
    const repo = String(s.github || '').trim();
    if (!repo) return '';
    const commit = String(s.commit || '').trim().slice(0, 7);
    return [`GitHub: ${repo}${commit ? ` \u00b7 ${commit}` : ''}`, String(s.path || '').trim()].filter(Boolean).join(' \u00b7 ');
  }

  /* A plugin id's name, as the panel names a plugin in its sentences. */
  const pluginName = (id) => { const s = String(id || ''); const at = s.lastIndexOf('@'); return at > 0 ? s.slice(0, at) : s; };
  const quoted = (ids) => { const q = ids.map((x) => `"${pluginName(x)}"`); return q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}` : q[0] || ''; };
  /* The engine's words for a failure: the panel's title and message on the first line, the program's after it. */
  function failureWords(message) {
    const [first = '', ...rest] = String(message || '').split('\n');
    const at = first.indexOf('. ');
    return { title: at > 0 ? first.slice(0, at + 1) : first, message: at > 0 ? first.slice(at + 2) : '', said: rest.join('\n').trim() };
  }
  const COPY = Object.freeze({ label: 'Copy error', step: { kind: 'copy-error' }, primary: false });
  const REFRESH = Object.freeze({ label: 'Refresh list', step: { kind: 'refresh-list' } });
  const RETRY = Object.freeze({ label: 'Try again', step: { kind: 'retry' }, primary: true });
  /* Where each scope keeps its setting, and how the panel's answer that turns it on or off there ends. */
  const SCOPE_WORDS = Object.freeze({ project: 'for everyone', local: 'just for you', user: 'in your user settings' });
  const POLICY_CODES = Object.freeze(['plugin_policy_blocked', 'marketplace_policy_blocked', 'dependency_policy_blocked', 'managed_settings_override', 'managed_name_locked', 'local_plugin_dirs_blocked']);
  /*
   * The box Claude Code's panel puts over its Plugins dialog when `action` failed with `error` ({ message, code,
   * failure }): { title, message, detail: [plugin names], buttons: [{ label, primary, step }], closeLabel }. `action` is
   * { kind: 'set-enabled', id, enabled, scope } or { kind: 'install', id, scope }; a step is { kind: 'set-enabled',
   * plugins: [{ id, scope }], enabled }, 'refresh-list', 'retry', 'copy-error' or { kind: 'offer-install', id }.
   * `installable(id)` gives the id of a plugin in the marketplaces a missing dependency can be installed as, or ''.
   */
  function failureBox(action, error, installable = () => '') {
    const e = error && typeof error === 'object' ? error : {};
    const f = e.failure && typeof e.failure === 'object' ? e.failure : {};
    const w = failureWords(e.message);
    const detail = [pluginName(action.id)];
    const box = (buttons, closeLabel = 'Close') => ({ title: w.title, message: w.message, detail, buttons, closeLabel });
    const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
    if (e.code === 'unavailable' || e.code === 'timeout') return box([RETRY, COPY]);
    if (action.kind === 'install') {
      if (POLICY_CODES.includes(e.code)) return box([]);
      if (e.code === 'error_network' || e.code === 'directory_unavailable' || e.code === 'failed' || !e.code) return box([RETRY, COPY]);
      return box([COPY]);
    }
    const r = action.enabled ? 'on' : 'off';
    switch (e.code) {
      case 'already_in_goal_state': return box([REFRESH]);
      case 'not_installed_at_scope':
      case 'governed_elsewhere': {
        const scope = e.code === 'not_installed_at_scope' ? f.installedScope : f.governingScope;
        if (SCOPE_WORDS[scope]) return box([{ label: `Turn it ${r} ${SCOPE_WORDS[scope]}`, primary: scope !== 'project', step: { kind: 'set-enabled', plugins: [{ id: action.id, scope }], enabled: action.enabled } }]);
        return e.code === 'not_installed_at_scope' && scope !== 'managed' ? box([REFRESH]) : box(e.code === 'governed_elsewhere' ? [COPY] : []);
      }
      case 'required_by_dependents': {
        const first = strings(f.disableFirst);
        if (!first.length) return box(strings(f.reverseDependents).length ? [] : [COPY]);
        return box([{ label: first.length === 1 ? 'Turn both off' : `Turn all ${first.length + 1} off`, primary: false, step: { kind: 'set-enabled',
          plugins: [...first.map((id) => ({ id, ...(action.scope === 'local' ? { scope: 'local' } : {}) })), { id: action.id, ...(action.scope ? { scope: action.scope } : {}) }], enabled: false } }]);
      }
      case 'dependency_disabled': {
        const deps = strings(f.dependencies);
        if (!deps.length) return box([COPY]);
        return box([{ label: deps.length === 1 ? 'Turn both on' : `Turn all ${deps.length + 1} on`, primary: false, step: { kind: 'set-enabled',
          plugins: [...deps.map((id) => ({ id, scope: 'local' })), { id: action.id, ...(action.scope ? { scope: action.scope } : {}) }], enabled: true } }]);
      }
      case 'dependency_missing': {
        const deps = strings(f.dependencies);
        if (!deps.length) return box([COPY]);
        const offers = deps.map((id) => ({ id, as: installable(id) })).filter((x) => x.as);
        return box(offers.map((x) => ({ label: `Install "${pluginName(x.id)}"…`, step: { kind: 'offer-install', id: x.as } })), offers.length ? 'Cancel' : 'Close');
      }
      case 'ambiguous_marketplace': return box([COPY]);
      default:
        if (POLICY_CODES.includes(e.code) || e.code === 'required_by_organization' || e.code === 'settings_flag_override') return box([]);
        return box([RETRY, COPY]);
    }
  }
  /* What the panel says before uninstalling `row` (pluginTabs' shape) asks more of the user: the plugin is on for the
     whole team, or it cannot be uninstalled here; null when the uninstall can go on. */
  function uninstallAsk(row) {
    if (!row.uninstallable) {
      return { kind: 'cannot-uninstall', title: "This plugin can't be uninstalled here.",
        message: row.scope === 'managed' ? 'Your organization manages it. Ask your admin to remove it.' : row.otherProject ? "It's installed for another project. Open that project to uninstall it." : "It's built in or loaded from a folder, so there is nothing to uninstall.",
        detail: row.otherProject && row.scope !== 'managed' ? [pluginName(row.id), row.projectPath] : [pluginName(row.id)] };
    }
    if (row.projectEnabled && (row.enabled || row.scope === 'project')) {
      return { kind: 'project-enabled', title: 'This plugin is turned on for your whole team.',
        message: row.scope === 'project' ? "It's turned on in .claude/settings.json, which your team shares, so uninstalling it removes it for everyone on your team who uses this project."
          : "It's turned on in .claude/settings.json, which your team shares, so uninstalling your copy would leave it on.", detail: [pluginName(row.id)] };
    }
    return null;
  }
  /* The saved-data question of an uninstall, from listPlugins({ dataSizeOf }) rows of the plugin, or null without data. */
  function savedDataAsk(row, dataRow) {
    if (!dataRow || !(dataRow.dataSize || dataRow.dataUnreadable)) return null;
    return { kind: 'saved-data', title: `Uninstall ${pluginName(row.id)}?`, message: dataRow.dataSize && dataRow.dataSize.human ? `It has ${dataRow.dataSize.human} of saved data.` : 'It may have saved data.' };
  }

  const TITLES = Object.freeze({ status: 'Status', sandbox: 'Sandbox', skills: 'Skills', plugins: 'Plugins', rewind: 'Rewind to before\u2026' });
  const LOADING = Object.freeze({ status: 'Loading status…', sandbox: 'Loading…', skills: 'Loading skills…', plugins: 'Loading plugins…' });
  const FAILED = Object.freeze({ status: 'Couldn’t load status:', sandbox: 'Couldn’t load the sandbox settings:', skills: 'Couldn’t load the skills:', plugins: 'Your plugins and marketplaces couldn’t be loaded:' });
  const INSTALL_CAUTION = "Plugins can run code on your computer, with access to your files and shell. Make sure you trust a plugin before installing, updating, or using it. Anthropic does not control what MCP servers, files, or other software are included in plugins and cannot verify that they will work as intended or that they won't change.";
  const INSTALL_SCOPES = Object.freeze([
    { scope: 'user', label: 'Install for you', description: 'Available in all your projects' },
    { scope: 'project', label: 'Install for this project', description: 'Shared with all collaborators' },
    { scope: 'local', label: 'Install locally', description: 'Only for you, only in this repo' },
  ]);

  /* ---------- the page ---------- */

  /*
   * deps: api (postMessage), el(tag, cls, text), icon(name), tools (the row of the message box's buttons), spacer (its
   * spacer), dock, form, modelBtn, now() (the host's time), mode() (the permission mode chosen now), openLink(url).
   */
  function create(deps) {
    const { el, icon, api } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    const at = () => (typeof deps.now === 'function' ? deps.now() : Date.now());

    /* The session's changes, after the spacer at the start of the right-hand buttons. */
    const reviewBtn = el('button', 'cl-review');
    reviewBtn.type = 'button';
    reviewBtn.hidden = true;
    reviewBtn.addEventListener('click', () => post({ type: 'claudeReview' }));
    /* The prompt cache's clock, shown once the cache has gone cold. */
    const clock = el('span', 'cl-cache');
    clock.hidden = true;
    clock.setAttribute('role', 'status');
    clock.append(icon('watch'));
    const clockTip = el('div', 'cl-cache-tip');
    clockTip.setAttribute('role', 'tooltip');
    clockTip.hidden = true;
    clock.append(clockTip);
    clock.addEventListener('mouseenter', () => { clockTip.hidden = !clockTip.textContent; });
    clock.addEventListener('mouseleave', () => { clockTip.hidden = true; });
    if (deps.spacer && deps.spacer.parentNode) deps.spacer.after(reviewBtn, clock);
    else if (deps.tools) deps.tools.append(reviewBtn, clock);

    function paintChanges(t) {
      const b = changesButton(t);
      reviewBtn.hidden = !b;
      if (!b) return;
      const parts = [];
      if (b.files) parts.push(el('span', 'cl-files', b.files));
      if (b.added) parts.push(el('span', 'n-add', b.added));
      if (b.removed) parts.push(el('span', 'n-del', b.removed));
      reviewBtn.replaceChildren(...parts);
      reviewBtn.title = b.title;
      reviewBtn.setAttribute('aria-label', b.label);
    }

    let record = null;
    let cacheTimer = 0;
    let noted = false;
    function paintCache() {
      const w = cacheWindow(record, at());
      const cold = w.kind === 'cold';
      clock.hidden = !cold;
      const tip = cacheTip(w);
      const hint = cacheHint(w);
      clock.dataset.cacheWindow = w.kind;
      clock.setAttribute('aria-label', hint ? `${tip} ${hint}` : tip);
      clockTip.replaceChildren(...(tip ? [el('div', 'cl-cache-text', tip)] : []), ...(hint ? [el('div', 'cl-cache-hint', hint)] : []));
      if (clockTip.hidden === false && !tip) clockTip.hidden = true;
      paintModel();
      clearTimeout(cacheTimer);
      cacheTimer = 0;
      if (w.kind === 'warm') cacheTimer = setTimeout(paintCache, Math.min(60000, (w.msLeft % 60000) + 50));
      else if (cold && w.reason === 'expired') cacheTimer = setTimeout(paintCache, 60000);
      /* Under Node, in the tests, the clock keeps no process alive. */
      if (cacheTimer && typeof cacheTimer.unref === 'function') cacheTimer.unref();
    }
    /* The model pill's tooltip as chat.js wrote it (data-tip), with the cache's line while it is warm. */
    function modelTip() {
      return cacheTimeLeft(cacheWindow(record, at()));
    }
    function paintModel() {
      const b = deps.modelBtn;
      if (!b) return;
      if (b.dataset.tip == null) b.dataset.tip = b.title;
      const base = b.dataset.tip;
      const line = modelTip();
      b.title = line ? `${base}\n${line}` : base;
    }

    /* ---------- the offer card over the message box ---------- */

    let auto = null;
    let offerBox = null;
    let answering = false;
    function paintOffer() {
      const offer = answering ? null : autoOffer(auto, typeof deps.mode === 'function' ? deps.mode() : '');
      if (!offer) { if (offerBox) { offerBox.remove(); offerBox = null; } return; }
      if (offerBox && offerBox.dataset.title === offer.title) return;
      if (offerBox) offerBox.remove();
      const box = el('div', 'cl-offer');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', offer.title);
      box.dataset.title = offer.title;
      const head = el('div', 'cl-offer-head');
      head.append(icon('zap'), el('span', 'cl-offer-title', offer.title));
      if (offer.closes) {
        const x = el('button', 'cl-icon-btn');
        x.type = 'button';
        x.title = 'Close';
        x.setAttribute('aria-label', 'Close');
        x.append(icon('close'));
        x.addEventListener('click', () => answer('later'));
        head.append(el('span', 'cl-grow'), x);
      }
      const more = el('a', 'cl-link', 'Learn more');
      more.href = '#';
      more.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(AUTO_DOCS); });
      const actions = el('div', 'perm-actions');
      const yes = el('button', 'primary', offer.yes);
      yes.type = 'button';
      yes.addEventListener('click', () => answer('accept'));
      const no = el('button', '', offer.no);
      no.type = 'button';
      no.addEventListener('click', () => answer('decline'));
      actions.append(yes, no);
      box.append(head, el('p', 'cl-offer-text', offer.text), more, actions);
      if (deps.dock && deps.form) deps.dock.insertBefore(box, deps.form);
      offerBox = box;
    }
    function answer(choice) {
      answering = true;
      paintOffer();
      post({ type: 'claudeAutoAnswer', choice });
    }

    /* ---------- the Continue / Stop card (a 'dialog' item) ---------- */

    function createDialog(entry) {
      entry.el = el('div', 'permission cl-dialog');
      entry.heading = el('div', 'perm-title');
      entry.body = el('div', 'cl-dialog-body');
      entry.actions = el('div', 'perm-actions');
      entry.result = el('div', 'perm-result');
      entry.el.append(entry.heading, entry.body, entry.actions, entry.result);
    }
    function linkIn(text, url) {
      const p = el('p', 'perm-desc');
      if (!url || !text.includes(url)) { p.textContent = text; return p; }
      text.split(url).forEach((part, i) => {
        if (i > 0) {
          const a = el('a', 'cl-link', url);
          a.href = '#';
          a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(url); });
          p.append(a);
        }
        if (part) p.append(document.createTextNode(part));
      });
      return p;
    }
    function fillDialog(entry, item) {
      const settled = !!item.decision;
      entry.el.classList.toggle('settled', settled);
      entry.heading.textContent = item.title || '';
      entry.heading.hidden = !item.title;
      const url = typeof item.helpUrl === 'string' ? item.helpUrl : '';
      const paras = Array.isArray(item.paragraphs) ? item.paragraphs : [];
      entry.body.replaceChildren(...paras.map((t) => linkIn(String(t), url)));
      if (url && !paras.some((t) => String(t).includes(url))) {
        const a = el('a', 'cl-link', 'Learn more');
        a.href = '#';
        a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(url); });
        entry.body.append(a);
      }
      entry.actions.hidden = settled;
      if (!settled && !entry.actions.childNodes.length) {
        for (const c of Array.isArray(item.choices) ? item.choices : []) {
          const b = el('button', c.declines ? '' : 'primary', c.label);
          b.type = 'button';
          b.addEventListener('click', () => {
            if (entry.sent || (entry.item && entry.item.decision)) return;
            entry.sent = true;
            for (const x of entry.actions.querySelectorAll('button')) x.disabled = true;
            post({ type: 'claudeRespondDialog', requestId: item.requestId, choice: c.id });
          });
          entry.actions.append(b);
        }
      }
      const picked = (Array.isArray(item.choices) ? item.choices : []).find((c) => c.id === item.decision);
      entry.result.textContent = !settled ? '' : picked ? picked.label : 'No longer asked';
    }

    /* ---------- the dialogs over the page ---------- */

    let dialog = null;
    let seq = 0;
    /* Esc closes the dialog before the page would stop the turn with it. */
    const onKey = (e) => {
      if (!dialog || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      closeDialog();
    };
    function closeDialog() {
      if (!dialog) return;
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input) deps.input.focus();
    }
    function openDialog(kind) {
      if (!TITLES[kind]) return;
      closeDialog();
      const cover = el('div', 'cl-cover');
      const box = el('div', 'cl-dialog-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', TITLES[kind]);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(icon('close'));
      x.addEventListener('click', closeDialog);
      head.append(el('h2', 'cl-dialog-title', TITLES[kind]), x);
      const content = el('div', 'cl-dialog-content');
      content.append(el('p', 'cl-dialog-message', LOADING[kind]));
      box.append(head, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) closeDialog(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      dialog = { kind, seq: ++seq, cover, box, content, data: null, query: '', tab: 'plugins' };
      box.focus();
      if (kind === 'rewind') { box.classList.add('cl-rewind-box'); drawRewind(); return; }
      post({ type: 'claudeDialog', kind, seq: dialog.seq });
    }

    /* ---------- Rewind to before… ---------- */

    /* /rewind's list, as the Claude Code panel's new look has it: your messages, the latest first, each on up to two
       lines with how long ago it was sent; picking one goes back to before it as its Rewind to here does. */
    function drawRewind() {
      const list = typeof deps.userMessages === 'function' ? deps.userMessages() : [];
      if (!list.length) { dialog.content.replaceChildren(el('p', 'cl-dialog-message', 'No messages to rewind to yet')); return; }
      const ul = el('div', 'cl-rewind-list');
      ul.setAttribute('role', 'listbox');
      ul.setAttribute('aria-label', 'Messages');
      for (const m of list.slice().reverse()) {
        const row = button('cl-rewind-row', null, () => { closeDialog(); if (typeof deps.rewindTo === 'function') deps.rewindTo(m.id); });
        row.setAttribute('role', 'option');
        row.dataset.itemId = m.id;
        row.append(el('span', 'cl-rewind-text', String(m.text || '').trim()), el('span', 'cl-rewind-ago', agoText(at() - Number(m.at || 0))));
        ul.append(row);
      }
      ul.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const rows = [...ul.querySelectorAll('.cl-rewind-row')];
        const i = rows.indexOf(document.activeElement);
        const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) next.focus();
      });
      dialog.content.replaceChildren(ul);
      const first = ul.querySelector('.cl-rewind-row');
      if (first) first.focus();
    }
    /* ---------- the dialogs' changes: each goes to the host and comes back under its number ---------- */

    let opSeq = 0;
    const waiting = new Map();
    /* Asks the host for change `kind` of a dialog (its 'claudeOp'); resolves to what it read back, rejects with the
       engine's { message, code, failure }. */
    function change(kind, args = {}) {
      const n = ++opSeq;
      post({ type: 'claudeOp', seq: n, kind, ...args });
      return new Promise((resolve, reject) => waiting.set(n, { resolve, reject }));
    }
    function changed(m) {
      const w = waiting.get(Number(m.seq));
      if (!w) return;
      waiting.delete(Number(m.seq));
      if (m.ok === true) w.resolve(m.data); else w.reject(m.error && typeof m.error === 'object' ? m.error : { message: String(m.error || 'failed') });
    }
    const copyText = (text) => post({ type: 'copy', text: String(text || '') });
    const cwds = () => String((document.body && document.body.dataset && document.body.dataset.cwd) || '').split('\n').filter(Boolean);

    const button = (cls, text, onClick) => {
      const b = el('button', cls, text);
      b.type = 'button';
      if (onClick) b.addEventListener('click', onClick);
      return b;
    };
    const section = (title) => {
      const s = el('section', 'cl-section');
      if (title) s.append(el('h3', 'cl-section-title', title));
      return s;
    };
    const rowsOf = (rows) => {
      const dl = el('dl', 'cl-rows');
      for (const r of rows) {
        dl.append(el('dt', 'cl-label', r.label), el('dd', `cl-value${r.warn ? ' warn' : ''}`, r.value));
      }
      return dl;
    };
    /* A switch as Claude Code's panel draws one: `locked` greys it and says why. */
    const switchOf = ({ on, label, locked, busy, onToggle }) => {
      const sw = el('span', `cl-switch${on ? ' on' : ''}${locked || !onToggle ? ' locked' : ''}`);
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', on ? 'true' : 'false');
      sw.setAttribute('aria-label', label);
      const inert = !!locked || !!busy || !onToggle;
      sw.setAttribute('aria-disabled', inert ? 'true' : 'false');
      if (busy) sw.setAttribute('aria-busy', 'true');
      if (locked) sw.title = locked;
      sw.tabIndex = inert ? -1 : 0;
      const go = () => { if (!inert) onToggle(!on); };
      sw.addEventListener('click', go);
      sw.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      return sw;
    };
    /* A line that says what a change did, for a screen reader and the eye. */
    const statusLine = (text, cls = 'cl-done') => {
      const p = el('p', cls, text);
      p.setAttribute('role', cls.includes('warn') ? 'alert' : 'status');
      return p;
    };

    function drawStatus(d) {
      const out = [];
      for (const s of statusSections(d)) {
        const sec = section(s.title);
        sec.append(rowsOf(s.rows));
        out.push(sec);
      }
      return out.length ? out : [el('p', 'cl-dialog-message', 'Claude Code gave no status.')];
    }

    /* ---------- Sandbox ---------- */

    function sandboxEdit(edit, what) {
      if (!dialog || dialog.saving) return;
      dialog.saving = what;
      dialog.result = null;
      paintDialog();
      change('sandbox', { edit }).then((data) => {
        if (!dialog || dialog.kind !== 'sandbox') return;
        dialog.saving = '';
        if (data && typeof data === 'object') dialog.data = data;
        dialog.result = data && data.pending ? { text: String(data.notice || ''), warn: true } : { text: 'Sandbox setting saved', quiet: true };
        if ('excludeCommand' in edit && !(data && data.unconfirmed)) dialog.exclude = '';
        paintDialog();
      }, (err) => {
        if (!dialog || dialog.kind !== 'sandbox') return;
        dialog.saving = '';
        dialog.result = { text: String(err.message || 'failed').split('\n')[0], warn: true };
        paintDialog();
        post({ type: 'claudeDialog', kind: 'sandbox', seq: dialog.seq, again: true });
      });
    }
    function drawSandbox(d) {
      const v = sandboxView(d);
      const saving = dialog ? dialog.saving : '';
      const out = [];
      if (dialog && dialog.result) out.push(statusLine(dialog.result.text, `cl-done${dialog.result.warn ? ' warn' : ''}${dialog.result.quiet ? ' quiet' : ''}`));
      if (v.reason) out.push(el('p', `cl-lock${v.supported ? ' warn' : ''}`, v.reason));
      const depsOf = () => {
        const dep = section('Dependencies');
        const ul = el('ul', 'cl-list');
        for (const e of v.dependencies.errors) ul.append(el('li', 'warn', e));
        for (const w of v.dependencies.warnings) ul.append(el('li', '', w));
        dep.append(ul);
        return dep;
      };
      const hasDeps = v.dependencies.errors.length || v.dependencies.warnings.length;
      if (v.depsFirst && hasDeps) out.push(depsOf());
      if (v.notice) out.push(el('p', 'cl-lock warn', v.notice));
      if (!v.supported) return out;
      const mode = section('Mode');
      const group = el('div', 'cl-options');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', 'Mode');
      for (const m of v.modes) {
        const o = button(`cl-option${m.current ? ' current' : ''}`, null, () => { if (!m.current) sandboxEdit({ mode: m.value }, `mode:${m.value}`); });
        o.dataset.option = m.value;
        o.setAttribute('aria-pressed', m.current ? 'true' : 'false');
        o.disabled = !!v.modeLocked || !!saving;
        if (saving === `mode:${m.value}`) o.setAttribute('aria-busy', 'true');
        const words = el('div', 'cl-option-words');
        words.append(el('span', 'cl-option-label', m.label), el('span', 'cl-option-desc', m.description));
        o.append(words);
        const mark = el('span', 'cl-option-mark');
        if (m.current) mark.append(icon('check'));
        else if (saving === `mode:${m.value}`) mark.append(icon('loading'));
        o.append(mark);
        group.append(o);
      }
      mode.append(group);
      const over = section('Overrides');
      const row = el('div', 'cl-switch-row');
      row.append(el('span', `cl-switch-label${v.fallback.locked ? ' inert' : ''}`, 'Allow unsandboxed fallback'),
        switchOf({ on: v.fallback.on, label: 'Allow unsandboxed fallback', locked: v.fallback.locked, busy: !!saving,
          onToggle: (want) => sandboxEdit({ allowUnsandboxedCommands: want }, 'fallback') }));
      over.append(row, el('p', 'cl-help', v.fallback.text));
      const ex = section('Excluded commands');
      ex.append(el('p', 'cl-help', 'Commands matching these patterns run outside the sandbox.'));
      if (v.excluded.length) {
        const ul = el('ul', 'cl-list');
        for (const c of v.excluded) ul.append(el('li', 'cl-mono', c));
        ex.append(ul);
      } else ex.append(el('p', 'cl-help', 'None'));
      const form = el('form', 'cl-add-row');
      const input = el('input', 'cl-input');
      input.type = 'text';
      input.placeholder = 'For example npm run test:*';
      input.setAttribute('aria-label', 'Command pattern to exclude');
      input.value = dialog ? dialog.exclude || '' : '';
      input.disabled = !!v.excludeLocked;
      const add = button('cl-action', 'Exclude');
      add.type = 'submit';
      add.disabled = !!v.excludeLocked || !!saving || !input.value.trim();
      if (saving === 'exclude') add.setAttribute('aria-busy', 'true');
      input.addEventListener('input', () => { if (dialog) dialog.exclude = input.value; add.disabled = !!v.excludeLocked || !!saving || !input.value.trim(); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const pattern = input.value.trim();
        if (pattern && !v.excludeLocked) sandboxEdit({ excludeCommand: pattern }, 'exclude');
      });
      form.append(input, add);
      ex.append(form);
      out.push(mode, over, ex);
      if (!v.depsFirst && hasDeps) out.push(depsOf());
      if (v.managedDomains) out.push(el('p', 'cl-help', 'The allowed domains are set by a higher-priority configuration.'));
      if (v.restrictions.length) {
        const r = section('Restrictions');
        r.append(rowsOf(v.restrictions.map(([label, values]) => ({ label, value: values.join(', ') }))));
        out.push(r);
      }
      return out;
    }

    /* ---------- Skills ---------- */

    function skillEdit(row, state) {
      if (!dialog || dialog.saving) return;
      dialog.saving = row.key;
      dialog.menu = '';
      dialog.result = null;
      paintDialog();
      change('skill', { name: row.key, state }).then((data) => {
        if (!dialog || dialog.kind !== 'skills') return;
        dialog.saving = '';
        if (data && Array.isArray(data.skills)) dialog.data = data;
        dialog.result = data && data.pending ? { text: String(data.notice || ''), warn: true } : { text: `${row.name}: ${SKILL_STATES[state]}`, quiet: true };
        paintDialog();
      }, (err) => {
        if (!dialog || dialog.kind !== 'skills') return;
        dialog.saving = '';
        dialog.result = { text: `The change may not be saved: ${String(err.message || 'failed').split('\n')[0]}`, warn: true };
        paintDialog();
        post({ type: 'claudeDialog', kind: 'skills', seq: dialog.seq, again: true });
      });
    }
    function drawSkills(d) {
      const rows = skillRows(d);
      if (!rows.length) return [el('p', 'cl-dialog-message', 'No skills in this session.')];
      const out = [];
      if (dialog && dialog.result) out.push(statusLine(dialog.result.text, `cl-done${dialog.result.warn ? ' warn' : ''}${dialog.result.quiet ? ' quiet' : ''}`));
      const list = el('div', 'cl-skill-list');
      for (const r of rows) {
        const line = el('div', 'cl-skill');
        const words = el('div', 'cl-skill-words');
        words.append(el('span', 'cl-skill-name', r.name), el('span', 'cl-skill-desc', r.description), el('span', 'cl-skill-source', r.source));
        line.append(words);
        if (r.locked) {
          const state = el('span', 'cl-skill-state locked');
          state.append(icon('lock'), document.createTextNode(r.state));
          state.title = r.title;
          state.setAttribute('aria-label', `${r.name}: ${r.title}`);
          line.append(state);
        } else {
          const holder = el('span', 'cl-skill-pick');
          const busy = dialog && dialog.saving === r.key;
          const b = button('cl-skill-state', null, () => { if (dialog && !dialog.saving) { dialog.menu = dialog.menu === r.key ? '' : r.key; paintDialog(); } });
          b.append(document.createTextNode(busy ? 'Saving…' : r.label));
          if (!busy) b.append(icon('chevron-down'));
          b.title = r.title;
          b.setAttribute('aria-label', `${r.name}: ${r.label}`);
          b.setAttribute('aria-haspopup', 'menu');
          b.setAttribute('aria-expanded', dialog && dialog.menu === r.key ? 'true' : 'false');
          b.disabled = !!(dialog && dialog.saving);
          holder.append(b);
          if (dialog && dialog.menu === r.key) {
            const menu = el('div', 'cl-menu');
            menu.setAttribute('role', 'menu');
            for (const s of SKILL_ORDER) {
              const item = button(`cl-menu-item${s === r.stateId ? ' selected' : ''}`, null, () => { if (s !== r.stateId) skillEdit(r, s); else { dialog.menu = ''; paintDialog(); } });
              item.setAttribute('role', 'menuitemradio');
              item.setAttribute('aria-checked', s === r.stateId ? 'true' : 'false');
              const words2 = el('span', 'cl-menu-words');
              words2.append(el('span', 'cl-menu-label', SKILL_STATES[s]), el('span', 'cl-menu-note', SKILL_NOTES[s]));
              const mark = el('span', 'cl-option-mark');
              if (s === r.stateId) mark.append(icon('check'));
              item.append(words2, mark);
              menu.append(item);
            }
            holder.append(menu);
          }
          line.append(holder);
        }
        list.append(line);
      }
      out.push(list);
      return out;
    }

    /* ---------- Plugins ---------- */

    /* The Plugins dialog's state beside its data: what each row is doing, the install scope a row asks for, the box
       over the dialog, the notice to restart, and the line a row leaves. */
    const plug = () => dialog.plugins || (dialog.plugins = { busy: new Map(), scopeFor: '', box: null, restart: false, rowNote: null });
    function listed(data) {
      if (!dialog || !data || typeof data !== 'object') return;
      dialog.data = { ...(dialog.data || {}), installed: Array.isArray(data.installed) ? data.installed : [], marketplaces: Array.isArray(data.marketplaces) ? data.marketplaces : (dialog.data && dialog.data.marketplaces) || [] };
    }
    /* After a change: the list it read back, and the box that says the session could not load its plugins again. */
    function afterChange(data) {
      if (!dialog || dialog.kind !== 'plugins') return;
      listed(data);
      const r = data && data.reload;
      if (r && Number(r.failed) > 0) { plug().restart = true; reloadBox(); }
      paintDialog();
    }
    function refreshList() {
      return change('pluginList').then((data) => { listed(data); paintDialog(); }, () => {});
    }
    function reloadBox() {
      plug().box = { title: 'Reload plugins', message: "This session couldn't reload its plugins.", detail: [], closeLabel: 'Cancel',
        actions: [{ label: 'Try again', primary: true, run: () => { plug().box = null; paintDialog(); change('pluginReload').then((r) => { if (r && Number(r.failed) > 0) reloadBox(); else plug().restart = false; paintDialog(); }, () => { reloadBox(); paintDialog(); }); } },
          { label: 'Restart Claude', run: () => restartClaude() }] };
    }
    function restartClaude() {
      const p = plug();
      p.box = null;
      p.restarting = true;
      paintDialog();
      change('restart').then(() => { p.restarting = false; p.restart = false; paintDialog(); refreshList(); },
        (err) => { p.restarting = false; p.box = { title: "Claude Code couldn't be restarted.", message: String(err.message || '').split('\n')[0], detail: [], actions: [], closeLabel: 'Close' }; paintDialog(); });
    }
    /* A step of a failure box's button. */
    function step(s, action, error) {
      const p = plug();
      if (s.kind === 'copy-error') { copyText(error && error.message); return; }
      p.box = null;
      if (s.kind === 'refresh-list') { refreshList(); return; }
      if (s.kind === 'retry') { if (action.kind === 'install') install(action.row, action.scope); else toggle(action.row, action.enabled, action.scope); return; }
      if (s.kind === 'offer-install') { dialog.tab = 'plugins'; dialog.query = ''; p.scopeFor = s.id; paintDialog(); return; }
      if (s.kind === 'set-enabled') {
        const run = async () => {
          for (const x of s.plugins) await change('pluginEnable', { id: x.id, enabled: s.enabled, ...(x.scope ? { scope: x.scope } : {}) });
        };
        p.busy.set(action.id, 'Working…');
        paintDialog();
        run().then(() => change('pluginList').then(afterChange, () => {}), (err) => failed({ ...action, enabled: s.enabled }, err)).finally(() => { p.busy.delete(action.id); paintDialog(); });
      }
    }
    function failed(action, err) {
      const t = pluginTabs(dialog && dialog.data, '', cwds());
      const installable = (dep) => { const hitRow = t.available.find((a) => a.id === dep || pluginName(a.id) === pluginName(dep)); return hitRow ? hitRow.id : ''; };
      const spec = failureBox(action, err, installable);
      plug().box = { ...spec, actions: spec.buttons.map((b) => ({ label: b.label, primary: b.primary, run: () => step(b.step, action, err) })) };
      refreshList();
      paintDialog();
    }
    function toggle(row, enabled, scope) {
      const p = plug();
      if (p.busy.size) return;
      p.busy.set(row.id, 'Working…');
      p.rowNote = null;
      paintDialog();
      change('pluginEnable', { id: row.id, enabled, ...(scope ? { scope } : {}) }).then(afterChange,
        (err) => failed({ kind: 'set-enabled', id: row.id, enabled, scope, row }, err)).finally(() => { p.busy.delete(row.id); paintDialog(); });
    }
    function install(row, scope) {
      const p = plug();
      if (p.busy.size) return;
      p.scopeFor = '';
      p.busy.set(`install ${row.id}`, 'Installing…');
      paintDialog();
      change('pluginInstall', { id: row.id, scope }).then(afterChange,
        (err) => failed({ kind: 'install', id: row.id, scope, row }, err)).finally(() => { p.busy.delete(`install ${row.id}`); paintDialog(); });
    }
    function uninstallAt(row, scope, keepData) {
      const p = plug();
      p.box = null;
      p.busy.set(row.id, 'Uninstalling…');
      paintDialog();
      change('pluginUninstall', { id: row.id, scope, keepData }).then(async (data) => {
        afterChange(data);
        /* A local copy that was off: off it stays for the user where another install or the team turns it on. */
        if (scope === 'local' && !row.enabled) {
          const still = (Array.isArray(data && data.installed) ? data.installed : []).filter((x) => x.id === row.id);
          if (still.length ? still.some((x) => x.enabled === true) : row.projectEnabled) {
            try { afterChange(await change('pluginEnable', { id: row.id, enabled: false, scope: 'local' })); } catch (err) {
              p.box = { title: "This plugin was uninstalled, but it's still on for you.", message: 'Another installation or your team\'s settings turn it on, and turning it off just for you didn\'t work.',
                detail: [pluginName(row.id)], closeLabel: 'Cancel', actions: [{ label: 'Disable for me', primary: true, run: () => { p.box = null; toggle(row, false, 'local'); } }, { label: 'Copy error', run: () => copyText(err.message) }] };
            }
          }
        }
      }, (err) => {
        p.box = err && err.code === 'refused'
          ? { title: "This plugin can't be uninstalled here.", message: String(err.message || '').split('\n')[0], detail: [pluginName(row.id)], actions: [], closeLabel: 'Close' }
          : { title: "This plugin wasn't uninstalled.", message: 'Try again, or copy the error to see what happened.', detail: [pluginName(row.id)], closeLabel: 'Cancel',
            actions: [{ label: 'Try again', primary: true, run: () => uninstallAt(row, scope, keepData) }, { label: 'Copy error', run: () => copyText(err.message) }] };
        refreshList();
      }).finally(() => { p.busy.delete(row.id); paintDialog(); });
    }
    function uninstall(row) {
      const p = plug();
      if (p.busy.size) return;
      const ask = uninstallAsk(row);
      if (ask && ask.kind === 'cannot-uninstall') { p.box = { ...ask, actions: [], closeLabel: 'Close' }; paintDialog(); return; }
      if (ask) {
        const team = ((dialog.data && dialog.data.installed) || []).find((x) => x.id === row.id && x.scope === 'project');
        p.box = { ...ask, closeLabel: 'Cancel', actions: [...(row.enabled ? [{ label: 'Disable for me', primary: true, run: () => { p.box = null; toggle(row, false, 'local'); } }] : []),
          ...(team ? [{ label: 'Uninstall for everyone', primary: false, run: () => uninstallAt(row, 'project', true) }] : [])] };
        paintDialog();
        return;
      }
      /* The engine keeps Agent Tower's work plan plugin and says why: asking about its data first would be in vain. */
      if (row.workPlan) { uninstallAt(row, row.scope, true); return; }
      p.busy.set(row.id, 'Uninstalling…');
      paintDialog();
      change('pluginList', { id: row.id }).then((data) => {
        const rows = (Array.isArray(data && data.installed) ? data.installed : []).filter((x) => x.id === row.id);
        const at = rows.length <= 1 ? rows.find((x) => x.scope === row.scope) : null;
        const only = rows.length === 1 && !!at;
        p.busy.delete(row.id);
        const saved = savedDataAsk(row, at);
        if (saved) {
          p.box = { ...saved, detail: [], closeLabel: 'Cancel', actions: [{ label: 'Uninstall and keep data', primary: true, run: () => uninstallAt(row, row.scope, true) },
            { label: 'Uninstall and delete data', primary: false, run: () => uninstallAt(row, row.scope, false) }] };
          paintDialog();
          return;
        }
        uninstallAt(row, row.scope, !only);
      }, () => {
        p.busy.delete(row.id);
        p.box = { title: `Uninstall ${pluginName(row.id)}?`, message: 'It may have saved data.', detail: [], closeLabel: 'Cancel',
          actions: [{ label: 'Uninstall and keep data', primary: true, run: () => uninstallAt(row, row.scope, true) }, { label: 'Uninstall and delete data', primary: false, run: () => uninstallAt(row, row.scope, false) }] };
        paintDialog();
      });
    }
    function drawBox(b) {
      const cover = el('div', 'cl-subcover');
      const box = el('div', 'cl-subbox');
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-label', b.title);
      box.append(el('h3', 'cl-subtitle', b.title));
      for (const [i, line] of (b.detail || []).filter(Boolean).entries()) box.append(el('p', `cl-detail${i > 0 ? ' boxed' : ''}`, line));
      if (b.message) box.append(el('p', 'cl-submessage', b.message));
      const actions = el('div', 'cl-subactions');
      const anyPrimary = (b.actions || []).some((a) => a.primary !== undefined);
      (b.actions || []).forEach((a, i) => actions.append(button(`cl-subbutton${a.primary === true || (!anyPrimary && i === 0) ? ' primary' : ''}`, a.label, () => a.run())));
      actions.append(button(`cl-subbutton${(b.actions || []).some((a, i) => a.primary === true || (!anyPrimary && i === 0)) ? '' : ' primary'}`, b.closeLabel || 'Cancel', () => { plug().box = null; paintDialog(); }));
      box.append(actions);
      cover.append(box);
      return cover;
    }
    function drawPlugins(d) {
      const p = plug();
      const t = pluginTabs(d, dialog ? dialog.query : '', cwds());
      const tab = dialog ? dialog.tab : 'plugins';
      const out = [];
      if (p.restart) {
        const n = el('div', 'cl-restart');
        n.append(statusLine('Restart Claude to apply plugin changes', 'cl-restart-text'), button('cl-action primary', p.restarting ? 'Restarting…' : 'Restart', () => restartClaude()));
        out.push(n);
      }
      const bar = el('div', 'cl-tabs');
      bar.setAttribute('role', 'tablist');
      for (const [id, label, count] of [['plugins', 'Plugins', t.counts.plugins], ['builtin', 'Built-in', t.counts.builtin], ['marketplaces', 'Marketplaces', t.counts.marketplaces]]) {
        const b = button(`cl-tab${tab === id ? ' active' : ''}`, null, () => { if (dialog) { dialog.tab = id; paintDialog(); } });
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', tab === id ? 'true' : 'false');
        b.dataset.tab = id;
        b.append(document.createTextNode(label));
        if (count > 0) b.append(el('span', 'cl-tab-count', String(count)));
        bar.append(b);
      }
      const search = el('input', 'cl-search');
      search.type = 'text';
      search.placeholder = tab === 'builtin' ? 'Search built-in plugins…' : 'Search plugins…';
      search.setAttribute('aria-label', search.placeholder);
      search.value = dialog ? dialog.query : '';
      search.addEventListener('input', () => {
        if (!dialog) return;
        dialog.query = search.value;
        const keep = search.selectionStart;
        paintDialog();
        const again = dialog.content.querySelector('.cl-search');
        if (again) { again.focus(); try { again.setSelectionRange(keep, keep); } catch (_) { /* not a text box */ } }
      });
      out.push(bar, search);
      const busyAny = p.busy.size > 0 || !!p.restarting;
      const pluginRow = (r) => {
        const li = el('li', 'cl-plugin');
        li.dataset.installedId = r.id;
        const top = el('div', 'cl-plugin-top');
        const busy = p.busy.get(r.id);
        const name = el('span', `cl-plugin-name${r.enabled ? '' : ' off'}`, r.name);
        if (busy) { const w = el('span', 'cl-plugin-busy', busy); w.setAttribute('role', 'status'); name.append(w); }
        const acts = el('span', 'cl-plugin-actions');
        acts.append(switchOf({ on: r.enabled, label: `Enable ${r.name}`, locked: r.lockText, busy: busyAny,
          onToggle: (want) => toggle(r, want) }));
        if (!r.builtin) {
          const more = button('cl-icon-btn', null, () => { p.menu = p.menu === r.id ? '' : r.id; paintDialog(); });
          more.title = 'More actions';
          more.setAttribute('aria-label', `Actions for ${r.name}`);
          more.setAttribute('aria-haspopup', 'menu');
          more.setAttribute('aria-expanded', p.menu === r.id ? 'true' : 'false');
          more.disabled = busyAny;
          more.append(icon('ellipsis'));
          acts.append(more);
          if (p.menu === r.id) {
            const menu = el('div', 'cl-menu');
            menu.setAttribute('role', 'menu');
            const item = button(`cl-menu-item${r.uninstallable ? ' danger' : ' off'}`, null, () => { p.menu = ''; uninstall(r); });
            item.setAttribute('role', 'menuitem');
            const words = el('span', 'cl-menu-words');
            words.append(el('span', 'cl-menu-label', 'Uninstall'));
            if (!r.uninstallable) words.append(el('span', 'cl-menu-note', r.scope === 'managed' ? 'Managed by your organization' : r.otherProject ? 'Installed for another project' : 'Loaded from a folder'));
            item.append(words);
            menu.append(item);
            acts.append(menu);
          }
        }
        top.append(name, acts);
        li.append(top);
        if (r.from) li.append(el('div', 'cl-plugin-from', r.from));
        if (r.summary) li.append(el('div', 'cl-plugin-desc', r.summary));
        if (r.meta) li.append(el('div', 'cl-plugin-from', r.meta));
        return li;
      };
      const availableRow = (a) => {
        const li = el('li', 'cl-plugin');
        li.dataset.availableId = a.id;
        const top = el('div', 'cl-plugin-top');
        top.append(el('span', 'cl-plugin-name', a.name));
        const installing = p.busy.get(`install ${a.id}`);
        if (p.scopeFor !== a.id) {
          const b = button('cl-action', installing || 'Install', () => { p.scopeFor = a.id; paintDialog(); });
          b.setAttribute('aria-label', installing ? `Installing ${a.name}` : `Install ${a.name} ${a.from}`);
          b.disabled = busyAny;
          top.append(b);
        }
        li.append(top);
        if (a.description) li.append(el('div', 'cl-plugin-desc', a.description));
        if (a.from) li.append(el('div', 'cl-plugin-from', a.from));
        if (a.source) li.append(el('div', 'cl-plugin-from cl-plugin-source', a.source));
        if (p.scopeFor === a.id) {
          const pick = el('div', 'cl-scope-step');
          pick.setAttribute('role', 'group');
          pick.setAttribute('aria-label', `Install ${a.name} ${a.from}`);
          pick.append(el('div', 'cl-scope-caution', INSTALL_CAUTION));
          for (const s of INSTALL_SCOPES) {
            const o = button('cl-option', null, () => install(a, s.scope));
            const words = el('div', 'cl-option-words');
            words.append(el('span', 'cl-option-label', s.label), el('span', 'cl-option-desc', s.description));
            o.append(words);
            pick.append(o);
          }
          pick.append(button('cl-text-btn', 'Cancel', () => { p.scopeFor = ''; paintDialog(); }));
          li.append(pick);
        }
        return li;
      };
      const list = (rows, draw) => { const ul = el('ul', 'cl-plugin-list'); for (const r of rows) ul.append(draw(r)); return ul; };
      if (tab === 'plugins') {
        const inst = section('Installed');
        inst.append(t.installed.length ? list(t.installed, pluginRow) : el('p', 'cl-help', dialog && dialog.query ? 'No matching plugins' : 'No plugins installed'));
        out.push(inst);
        if (t.counts.builtin && !(dialog && dialog.query)) out.push(button('cl-text-btn', `All ${t.counts.builtin} built-in ${t.counts.builtin === 1 ? 'plugin' : 'plugins'} ›`, () => { if (dialog) { dialog.tab = 'builtin'; paintDialog(); } }));
        const avail = section('Available');
        if (dialog && dialog.loadingMore) avail.append(el('p', 'cl-help', 'Loading available plugins…'));
        else if (d && d.availableError) avail.append(el('p', 'cl-help warn', `Couldn’t list the available plugins: ${d.availableError}`));
        else if (t.available.length) avail.append(list(t.available, availableRow));
        else avail.append(el('p', 'cl-help', 'No other plugins in your marketplaces'));
        out.push(avail);
      } else if (tab === 'builtin') {
        out.push(t.builtin.length ? list(t.builtin, pluginRow) : el('p', 'cl-help', 'No built-in plugins in this session'));
      } else {
        out.push(t.marketplaces.length ? list(t.marketplaces, (m) => {
          const li = el('li', 'cl-plugin');
          li.append(el('span', 'cl-plugin-name', m.name));
          if (m.source) li.append(el('div', 'cl-plugin-from', m.source));
          return li;
        }) : el('p', 'cl-help', 'No marketplaces added'));
        if (d && d.marketplacesError) out.push(el('p', 'cl-help warn', d.marketplacesError));
      }
      if (d && d.error) out.unshift(el('p', 'cl-dialog-message warn', `${FAILED.plugins} ${d.error}`));
      if (p.box) out.push(drawBox(p.box));
      return out;
    }
    function paintDialog() {
      if (!dialog) return;
      const { kind, data, error } = dialog;
      let parts;
      if (error) parts = [el('p', 'cl-dialog-message warn', `${FAILED[kind]} ${String(error).replace(/^(Error: )+/, '')}`)];
      else if (!data) parts = [el('p', 'cl-dialog-message', LOADING[kind])];
      else if (kind === 'status') parts = drawStatus(data);
      else if (kind === 'sandbox') parts = drawSandbox(data);
      else if (kind === 'skills') parts = drawSkills(data);
      else parts = drawPlugins(data);
      const focused = document.activeElement;
      const keep = focused && focused.classList && focused.classList.contains('cl-input') ? { cls: 'cl-input', at: focused.selectionStart } : null;
      dialog.content.replaceChildren(...parts);
      placeMenus();
      if (keep) { const again = dialog.content.querySelector(`.${keep.cls}`); if (again && !again.disabled) { again.focus(); try { again.setSelectionRange(keep.at, keep.at); } catch (_) { /* not a text box */ } } }
    }
    /* An open menu floats over the dialog by its button, so the dialog's scrolling cuts none of it off: under the button,
       or above it where the window has no room below. */
    function placeMenus() {
      for (const menu of dialog.content.querySelectorAll('.cl-menu')) {
        const anchor = menu.parentNode && menu.parentNode.querySelector('button');
        if (!anchor || typeof anchor.getBoundingClientRect !== 'function' || typeof window === 'undefined') continue;
        const r = anchor.getBoundingClientRect();
        menu.classList.add('floating');
        menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
        const below = window.innerHeight - r.bottom;
        const tall = menu.offsetHeight || 0;
        if (tall && below < tall + 8 && r.top > below) { menu.style.top = ''; menu.style.bottom = `${window.innerHeight - r.top + 2}px`; }
        else { menu.style.bottom = ''; menu.style.top = `${r.bottom + 2}px`; }
      }
    }
    function onDialogData(m) {
      if (!dialog || m.kind !== dialog.kind || Number(m.seq) !== dialog.seq) return;
      if (m.state === 'more') {
        dialog.loadingMore = false;
        if (dialog.data && m.data && typeof m.data === 'object') dialog.data = { ...dialog.data, available: m.data.available || [], ...(m.data.error ? { availableError: m.data.error } : {}) };
      } else if (m.again === true) {
        /* Read again after a change that failed: the data, keeping the line that says why. */
        if (m.data && typeof m.data === 'object' && !m.data.error) dialog.data = m.data;
      } else {
        dialog.error = m.error ? String(m.error) : (m.data && m.data.error && dialog.kind !== 'plugins' ? String(m.data.error) : '');
        dialog.data = m.data && typeof m.data === 'object' ? m.data : null;
        dialog.loadingMore = dialog.kind === 'plugins' && m.more === true;
      }
      paintDialog();
    }

    const TYPES = new Set(['claudeChanges', 'claudeCache', 'claudeAuto', 'claudeDialog', 'claudeOpenDialog', 'claudeOpDone']);
    post({ type: 'claudeReady' });
    return {
      handles: (type) => TYPES.has(type),
      onMessage(m) {
        if (m.type === 'claudeChanges') paintChanges(m);
        else if (m.type === 'claudeCache') {
          record = m.record && typeof m.record === 'object' ? m.record : null;
          paintCache();
          /* As Claude Code's panel opens a conversation: a cold cache with much to write again says so once. */
          if (!noted && m.opened === true && typeof deps.notice === 'function') {
            noted = true;
            const line = resumeNote(cacheWindow(record, at()));
            if (line) deps.notice(line);
          }
        } else if (m.type === 'claudeAuto') {
          auto = m.auto && typeof m.auto === 'object' ? m.auto : null;
          if (m.answered === true) answering = false;
          paintOffer();
        } else if (m.type === 'claudeOpenDialog') openDialog(String(m.kind || ''));
        else if (m.type === 'claudeDialog') onDialogData(m);
        else if (m.type === 'claudeOpDone') changed(m);
      },
      /* The permission mode changed: the offer may show or go. */
      modeChanged: () => paintOffer(),
      modelTip,
      paintModel,
      blockOf,
      createDialog,
      fillDialog,
      dialogOpen: () => !!dialog,
      closeDialog,
    };
  }

  return { cacheWindow, idleText, agoText, tokensText, cacheTip, cacheHint, cacheTimeLeft, resumeNote, changesButton, CHANGES_NOTE, blockedReason, blockOf,
    autoOffer, AUTO_TEXT, AUTO_DOCS, statusSections, sandboxView, skillRows, SKILL_ORDER, pluginTabs, sourceLine, failureBox, failureWords, uninstallAsk, savedDataAsk,
    INSTALL_SCOPES, INSTALL_CAUTION, HIDDEN_PLUGINS, TITLES, create };
}));
