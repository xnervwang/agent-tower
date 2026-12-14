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
 * setting, a skill's state), with the panel's words for what is doing, done and failed, and the Plugins dialog shows,
 * as the panel does, how often an available plugin was installed and where it comes from, why an installed one could
 * not be loaded and what of it is not running, and the state of its MCP servers, read again while one connects; the
 * card that offers auto mode as the default permission mode; the Continue / Stop card of auto mode's built-in
 * classifier; and the words of a call auto mode's classifier refused. The host's side is chat/src/host/claude-extras.js.
 * The page loads it as window.ClaudeExtras; chat.js creates it for a Claude Code page only.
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
  const NOT_UNINSTALLED = Object.freeze(['builtin', 'inline', 'synced', 'skills-dir']);

  /* ---------- what a plugin's row says, as Claude Code's panel words it ---------- */

  /* The bidirectional controls, which Claude Code's host writes as \uXXXX before its panel draws a string. */
  const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
  const bidiSafe = (s) => String(s === undefined || s === null ? '' : s).replace(BIDI, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
  /* A detail's string fields with their bidirectional controls written out, or null for one that is not an object. */
  const safeDetail = (x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === 'string' ? bidiSafe(v) : v])) : null);
  /* Characters that read as quotation marks, which the panel turns into ’ inside the quotes it puts around a name. */
  const QUOTE_LIKE = /[\p{Pi}\p{Pf}\u201a\u201e\u201f\u300c-\u300f\u301d-\u301f\uff02\uff07\uff62\uff63]/gu;
  /* A name as the panel quotes it in a sentence: without controls and quotation marks, at most 60 characters. */
  function quotable(s) {
    const t = Array.from(String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').normalize('NFC').trim()
      .replace(QUOTE_LIKE, '’').replace(/["'`\u02bb\u02bc\u02cb\uff40]/g, '’').trim());
    return t.length > 60 ? `${t.slice(0, 59).join('')}…` : t.join('');
  }
  const named = (s) => `"${quotable(s)}"`;
  const given = (s) => s !== undefined && s !== null && quotable(s) !== '';
  const firstLine = (s) => { const t = String(s || ''); const at = t.indexOf('\n'); return (at < 0 ? t : t.slice(0, at)).trim(); };
  const BAD_JSON = "Its plugin.json isn't valid JSON.";
  const BAD_SETTINGS = "Its plugin.json has settings that aren't valid.";
  /* The panel's sentence for a load error by its details' type, from the details and the first line the program wrote;
     undefined where the panel has none. */
  const LOAD_ERRORS = new Map([
    ['generic-error', (d, line) => {
      if (d.plugin === undefined) return undefined;
      const head = `Plugin ${d.plugin} has `;
      if (!line.startsWith(head)) return undefined;
      const rest = line.slice(head.length);
      return rest.startsWith('a corrupt manifest file at ') ? BAD_JSON : rest.startsWith('an invalid manifest file at ') ? BAD_SETTINGS : undefined;
    }],
    ['manifest-parse-error', () => BAD_JSON],
    ['manifest-validation-error', () => BAD_SETTINGS],
    ['path-not-found', (d) => (given(d.path) ? `A file it lists is missing: ${named(d.path)}.` : undefined)],
    ['path-traversal', () => 'A file it lists is outside the plugin folder.'],
    ['git-auth-failed', () => 'Its source needs you to sign in.'],
    ['git-timeout', () => "Its source couldn't be reached."],
    ['network-error', () => "Its source couldn't be reached."],
    ['mcp-config-invalid', (d) => (given(d.serverName) ? `Its MCP server ${named(d.serverName)} isn't set up correctly.` : undefined)],
    ['hook-load-failed', () => "Its hooks couldn't be loaded."],
    ['component-load-failed', (d) => (given(d.component) ? `Its ${named(d.component)} couldn't be loaded.` : undefined)],
    ['marketplace-load-failed', (d, line) => (given(d.marketplace) && line.startsWith('Marketplace ') ? `Its marketplace, ${named(d.marketplace)}, couldn't be loaded.` : undefined)],
    ['marketplace-not-found', (d) => {
      if (!given(d.marketplace)) return undefined;
      const m = named(d.marketplace);
      switch (d.registrationHidden) {
        case undefined: return `Its marketplace, ${m}, isn't added.`;
        case 'source': return `Its marketplace, ${m}, is added, but its source or name can't be used.`;
        case 'network-location': return `Its marketplace, ${m}, is added, but its location is on a network drive, has "." or ".." in its path, or couldn't be checked.`;
        case 'declaration': return `Its marketplace, ${m}, is added, but it doesn't match its entry in settings.`;
        default: return `Its marketplace, ${m}, is added but can't be used.`;
      }
    }],
    ['plugin-not-found', (d, line) => (given(d.marketplace) && !line.startsWith('Plugin "') ? `It is no longer in the ${named(d.marketplace)} marketplace.` : undefined)],
    ['marketplace-blocked-by-policy', (d, line) => (given(d.marketplace) && line.startsWith("Marketplace '") ? `Its marketplace, ${named(d.marketplace)}, isn't allowed by your organization.` : undefined)],
    ['dependency-unsatisfied', (d, line) => {
      if (!given(d.dependency)) return undefined;
      if (d.needsOtherClaudeCodeVersion) return `It needs ${named(d.dependency)}, which needs another version of Claude Code.`;
      if (/^Dependency "[^"\n]*" is disabled /.test(line)) return `It needs ${named(d.dependency)}, which is turned off.`;
      if (/^Dependency "[^"\n]*" is not installed /.test(line)) return `It needs ${named(d.dependency)}, which isn't installed.`;
      return undefined;
    }],
    ['dependency-version-unsatisfied', (d, line) => {
      const m = /^Requires "[^"\n]*" (.+?), installed /.exec(line);
      return given(d.dependency) && m && given(m[1]) ? `It needs ${named(d.dependency)} ${named(m[1])}, and a different version is installed.` : undefined;
    }],
    ['plugin-cache-miss', (d, line) => (/^Plugin "[^"\n]*" not cached at /.test(line) ? "Its files aren't downloaded." : undefined)],
    ['plugin-not-installed', () => "It is turned on for this project but isn't installed."],
    ['lsp-config-invalid', (d) => (given(d.serverName) ? `Its language server ${named(d.serverName)} isn't set up correctly.` : undefined)],
    ['lsp-server-start-failed', (d) => (given(d.serverName) ? `Its language server ${named(d.serverName)} couldn't start.` : undefined)],
    ['lsp-server-crashed', (d) => (given(d.serverName) ? `Its language server ${named(d.serverName)} stopped unexpectedly.` : undefined)],
    ['lsp-request-timeout', (d) => (given(d.serverName) ? `Its language server ${named(d.serverName)} isn't responding.` : undefined)],
    ['lsp-request-failed', (d) => (given(d.serverName) ? `Its language server ${named(d.serverName)} isn't responding.` : undefined)],
    ['engine-range-unsatisfied', () => 'It needs another version of Claude Code.'],
    ['mcpb-download-failed', () => "Its bundle couldn't be downloaded."],
    ['mcpb-extract-failed', () => "Its bundle couldn't be unpacked."],
    ['mcpb-invalid-manifest', () => "Its bundle's manifest isn't valid."],
  ]);
  /* The panel's sentence for a note (a part of a plugin that loads but does not run) by its details' type. */
  const LOAD_NOTES = new Map([
    ['plugin-agent-setting-deprecated', () => "It sets this session's agent, which still works but will stop in a future release."],
    ['plugin-subagent-status-line-deprecated', () => 'It sets subagentStatusLine, which still works in the terminal but will stop in a future release.'],
    ['folder-shadowed-by-manifest', (d) => (given(d.component) ? `Its ${named(d.component)} folder is ignored because its plugin.json lists ${named(d.component)} files itself.` : undefined)],
    ['mcp-server-suppressed-duplicate', (d) => {
      if (!given(d.serverName)) return undefined;
      return given(d.related) ? `Its MCP server ${named(d.serverName)} is already provided by ${named(d.related)}, so this copy is skipped.`
        : `Its MCP server ${named(d.serverName)} is already set up elsewhere, so this copy is skipped.`;
    }],
    ['plugin-renamed', (d) => {
      if (!given(d.marketplace)) return undefined;
      return given(d.related) ? `It is now called ${named(d.related)} in the ${named(d.marketplace)} marketplace.` : `It was removed from the ${named(d.marketplace)} marketplace.`;
    }],
    ['lsp-extension-conflict', (d, line) => {
      const m = /^LSP server "[^"\n]*" is not used for (.+?) files /.exec(line);
      return given(d.serverName) && m && given(m[1]) ? `Its language server ${named(d.serverName)} isn't used for ${named(m[1])} files; another plugin's is.` : undefined;
    }],
    ['synced-plugin-shadowed', () => "Its copy from claude.ai isn't loaded; a plugin on this machine with the same name takes its place."],
    ['managed-hooks-restricted', () => "Its hooks aren't running, because your organization only allows hooks from plugins it manages."],
    ['managed-plugin-disabled-by-settings', () => 'It is turned off by your settings, so it is not running.'],
    ['ineffective-disable', () => 'It is turned off in your user settings, but another settings file turns it on, so it still runs.'],
    ['version-list-not-enabled', () => 'It is off because its enabledPlugins entry is a version list, and only true turns it on.'],
    ['engine-range-invalid', () => "Its Claude Code version range isn't valid, so it's ignored."],
    ['engine-range-exempt', () => "It needs another version of Claude Code, but loads anyway because it's read from a local folder."],
    ['broken-wikilink', () => 'One of its links points to a skill that does not exist.'],
    ['dependencies-refused', () => "The packages it lists couldn't be installed automatically. If it needs them, parts of it may not work."],
    ['dependencies-not-installed', () => "The packages it lists weren't installed. If it needs them, parts of it may not work. Updating the plugin tries again."],
  ]);
  /* A load error's sentence, or undefined where the panel has none (its box then says to copy the error). */
  const errorText = (line, detail) => (detail && LOAD_ERRORS.has(detail.type) ? LOAD_ERRORS.get(detail.type)(detail, firstLine(line)) : undefined);
  /* What a row says of each load error and each note. */
  const errorLine = (line, detail) => errorText(line, detail) || "It couldn't be loaded.";
  const noteLine = (line, detail) => (detail && LOAD_NOTES.has(detail.type) && LOAD_NOTES.get(detail.type)(detail, firstLine(line))) || 'Part of it may not be running.';
  /* The words of an MCP server's status, as the panel writes them beside its name. */
  const MCP_WORDS = Object.freeze({ connected: 'Connected', failed: 'Failed', 'needs-auth': 'Needs sign-in', pending: 'Connecting…', disabled: 'Disabled', unused: 'Not connected' });
  const mcpWord = (s) => (Object.prototype.hasOwnProperty.call(MCP_WORDS, s) ? MCP_WORDS[s] : s);
  /* The statuses that have a dot of their own colour; any other is drawn as unknown. */
  const MCP_DOTS = Object.freeze(['connected', 'failed', 'pending', 'needs-auth']);
  /* How often, and how many times, the panel reads its MCP servers again while one of a plugin's is connecting. */
  const PENDING_MS = 2000;
  const PENDING_READS = 30;
  const STATUS_WORDS = Object.freeze({ kept: 'Not loaded', failed: 'Failed to load', disabled: 'Disabled' });
  const BUILTIN_ATTENTION = 'Built-in, needs attention';
  /* The groups of the Built-in tab, in the panel's order, by the category the program gives a built-in plugin (one it
     does not know goes in Other). */
  const BUILTIN_GROUPS = Object.freeze({ interface: 'Interface', commands: 'Commands', 'model-input': 'What Claude sees', 'skills-and-agents': 'Skills and agents',
    notices: 'Notices', background: 'Background', security: 'Security', other: 'Other' });
  /* A plugin's version as the panel writes it among its facts: none when the program does not know it or it does not
     read as one, "version" and the first 7 characters of a commit, "v" before one that starts with a number. */
  function versionText(v) {
    const s = typeof v === 'string' ? v : '';
    if (!s || s === 'unknown' || !/^[\w.+-]{1,40}$/.test(s)) return '';
    if (/^(?=\d*[a-f])[0-9a-f]{12}(-[0-9a-f]{8})?$/.test(s)) return `version ${s.slice(0, 7)}`;
    return /^\d+\.\d/.test(s) ? `v${s}` : `version ${s}`;
  }
  /* Whether the panel names a plugin's scope among its facts: one installed for you, this project or this folder, or
     by the organization (unless it keeps it on), from a marketplace that has something to install; not one of
     another project. */
  function scopeShown(p, otherProject) {
    const at = p.id.lastIndexOf('@');
    if (at < 0 || NOT_UNINSTALLED.includes(p.id.slice(at + 1)) || otherProject || !SCOPES[p.scope]) return false;
    return !(p.scope === 'managed' && p.enabled === true);
  }

  /* ---------- where an available plugin comes from, as the panel links it ---------- */

  const OFFICIAL_MARKET = 'anthropics/claude-plugins-official';
  const OWNER_REPO = /^[\w.-]+\/[\w.-]+$/;
  const GITHUB_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;
  /* A piece of a source as the panel shows it: what is not printable ASCII written as \u{X}, at most 400 characters. */
  function sourcePiece(s) {
    const t = Array.from(String(s).replace(/[^ -~]/gu, (c) => `\\u{${c.codePointAt(0).toString(16).toUpperCase()}}`));
    return t.length <= 400 ? t.join('') : `${t.slice(0, 400).join('')}… [+${t.length - 400} chars]`;
  }
  /* A host the panel will not link to from a plugin's source: its own sites. */
  const ownSite = (u) => {
    let host = '';
    try { host = new URL(u).hostname.replace(/\.+$/, '').toLowerCase(); } catch (_) { return true; }
    return host === 'claude.ai' || host.endsWith('.claude.ai') || host === 'claude.com' || host.endsWith('.claude.com') || host === 'anthropic.com' || host.endsWith('.anthropic.com');
  };
  /* An available plugin's source object as the panel shows it: { href, repo, sha, folder } where it links, { text }
     where it only names it, or null when it names nothing; `cut` when the engine took something out of it. */
  function sourceShown(src, cut) {
    const s = (k) => (typeof src[k] === 'string' && src[k] !== '' ? src[k] : undefined);
    const kind = src.source;
    const r = s(kind === 'github' ? 'repo' : kind === 'npm' ? 'package' : 'url');
    if (r === undefined) return null;
    const sha = s('sha');
    const ref = sha || s('ref');
    const sub = s('path') ? s('path').replace(/^\.\/|\/$/g, '') : undefined;
    const gh = kind === 'github' || (kind === 'git-subdir' && OWNER_REPO.test(r));
    const repo = gh ? (OWNER_REPO.exec(r) || [])[0] : kind === 'url' || kind === 'git-subdir' ? (GITHUB_URL.exec(r) || [])[1] : undefined;
    if (!cut && repo !== undefined && !/(^|\/)\.\.?(\/|$)/.test(repo) && (sha === undefined ? !ref && !sub : /^[0-9a-f]{40}$/.test(sha))) {
      return { href: `https://github.com/${repo}${sha ? `/tree/${sha}` : ''}`, repo, ...(sha ? { sha } : {}), ...(sub ? { folder: sourcePiece(sub) } : {}) };
    }
    let parsed = null;
    try { parsed = new URL(r); } catch (_) { parsed = null; }
    if (!cut && kind === 'url' && !ref && /^https?:\/\/[^/@]+\//.test(r) && parsed && parsed.href === r && !ownSite(r)) return { href: r };
    const words = [r, sub, ref, s('version'), s('registry')].filter(Boolean).map(sourcePiece).concat(cut ? ['…'] : []);
    return { text: (gh ? 'GitHub: ' : kind === 'npm' ? 'npm: ' : '') + words.join(' · ') };
  }
  /* A marketplace row of listPlugins() ({ name, source, path }) as the source its config has. */
  const marketConfig = (m) => (m.source === 'github' ? { source: 'github', repo: String(m.path || '') }
    : m.source === 'git' || m.source === 'url' ? { source: m.source, url: String(m.path || '') } : { source: String(m.source || '') });
  /* A page under a marketplace's repository folder, or null for a path that leaves it. */
  function underTree(base, rest) {
    const root = `${base}/tree/main/`;
    let u;
    try { u = new URL(rest, root); } catch (_) { return null; }
    return u.search || u.hash || !u.href.startsWith(root) ? null : u.href;
  }
  /* Where the panel links a plugin whose source is a path in its marketplace (or none): under the marketplace's GitHub
     repository, or the marketplace itself. */
  function marketLink(cfg, src) {
    if (typeof src !== 'string' || !src.startsWith('./')) {
      if (cfg.source === 'github') return `https://github.com/${cfg.repo}`;
      return (cfg.source === 'url' || cfg.source === 'git') && /^https?:\/\//i.test(cfg.url) ? cfg.url : null;
    }
    const rest = src.slice(2);
    if (cfg.source === 'github') return underTree(`https://github.com/${cfg.repo}`, rest);
    if (cfg.source === 'git' && cfg.url.startsWith('https://github.com/')) return underTree(cfg.url.replace(/\.git$/, ''), rest);
    return null;
  }
  /* The owner/repo the panel names a marketplace's link by, when the link is the plugins folder's page of `name`. */
  function marketRepo(cfg, name, href) {
    const repo = cfg.source === 'github' ? (OWNER_REPO.exec(cfg.repo) || [])[0] : cfg.source === 'git' ? (GITHUB_URL.exec(cfg.url) || [])[1] : undefined;
    return repo && href === `https://github.com/${repo}/tree/main/plugins/${name}` ? repo : undefined;
  }
  const MARKET_KINDS = Object.freeze({ github: 'GitHub', git: 'Git', url: 'URL', directory: 'Directory', file: 'File', npm: 'npm' });
  /* A marketplace's source as the panel's Marketplaces tab names it, from its row of listPlugins() ({ source, path }):
     "Directory: <path>" and the like, or '' for a kind it does not name. */
  function marketSource(m) {
    const where = String(m.path || '');
    const kind = Object.prototype.hasOwnProperty.call(MARKET_KINDS, m.source) ? MARKET_KINDS[m.source] : '';
    return kind && where ? `${kind}: ${where}` : '';
  }
  /* A count of installs as the panel writes it. */
  function installsText(n) {
    if (n >= 999950) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}m`;
    if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return String(n);
  }
  /* An available plugin's lines about where it comes from: { link: { href, prefix, text, sha, folder, repo } } or
     { text }, from its source and its marketplace's row in `markets`. */
  function availableSource(p, markets) {
    const m = markets.find((x) => x && x.name === p.marketplace);
    const cfg = m ? marketConfig(m) : null;
    const obj = p.source && typeof p.source === 'object' && !Array.isArray(p.source);
    const shown = obj ? sourceShown(p.source, p.sourceIsCut === true) : undefined;
    const href = obj ? (shown && shown.href) || '' : (cfg && marketLink(cfg, p.source)) || '';
    const out = { official: !!cfg && cfg.source === 'github' && cfg.repo === OFFICIAL_MARKET };
    if (href) {
      const repo = obj ? shown.repo : marketRepo(cfg, p.name, href);
      out.link = { href: bidiSafe(href), repo: repo ? bidiSafe(repo) : '', sha: repo && shown && shown.sha ? shown.sha.slice(0, 7) : '', folder: (shown && shown.folder) || '' };
    } else if (shown && shown.text) out.text = `Source: ${bidiSafe(shown.text)}`;
    return out;
  }

  /*
   * The Plugins dialog's tabs from listPlugins(): { installed, attention, builtin, available, marketplaces, counts,
   * pending } with each row's lines drawn, `query` filtering them by name, marketplace and description, and `cwds` the
   * folders of this conversation, which tell a project's own install from another project's. `live` is what the
   * conversation's program said of its MCP servers since the list was read (a Map of plugin:<namespace>:<server> to
   * { status, error }), which the servers' statuses come from instead of the list's; `pending` counts the plugins'
   * servers that are connecting, while which the dialog reads them again.
   */
  function pluginTabs(data, query = '', cwds = [], live = null) {
    const d = data && typeof data === 'object' ? data : {};
    const q = String(query || '').trim().toLowerCase();
    const hit = (...texts) => !q || texts.some((t) => String(t || '').toLowerCase().includes(q));
    const rows = (Array.isArray(d.installed) ? d.installed : []).filter((p) => p && p.id && !HIDDEN_PLUGINS.includes(p.id));
    const here = (Array.isArray(cwds) ? cwds : []).map((c) => String(c).replace(/[\\/]+$/, ''));
    const statusRead = live instanceof Map || d.mcpStatusRead === true || typeof d.mcpStatusError === 'string';
    const row = (p) => {
      const other = !!p.projectPath && here.length > 0 && !here.includes(String(p.projectPath).replace(/[\\/]+$/, ''));
      const lock = p.lock === 'on' || p.lock === 'off' ? p.lock : '';
      const at = p.id.lastIndexOf('@');
      const name = bidiSafe(p.displayName || p.name || p.id);
      const errors = (Array.isArray(p.errors) ? p.errors : []).map(bidiSafe);
      const errorDetails = Array.isArray(p.errorDetails) && p.errorDetails.length === errors.length ? p.errorDetails.map(safeDetail) : [];
      const notes = (Array.isArray(p.notes) ? p.notes : []).map(bidiSafe);
      const noteDetails = Array.isArray(p.noteDetails) && p.noteDetails.length === notes.length ? p.noteDetails.map(safeDetail) : [];
      const enabled = p.enabled === true;
      const blocked = errors.length === 1 && !!errorDetails[0] && errorDetails[0].type === 'marketplace-blocked-by-policy';
      const kept = errorDetails.length > 0 && errorDetails.every((x) => x && (x.type === 'engine-range-unsatisfied' || x.needsOtherClaudeCodeVersion === true));
      const state = blocked || kept ? 'kept' : errors.length ? 'failed' : enabled ? 'enabled' : 'disabled';
      const ns = String(p.mcpServerNamespace || (at > 0 ? p.id.slice(0, at) : p.id));
      const declared = p.mcpServers && typeof p.mcpServers === 'object' && !Array.isArray(p.mcpServers) ? p.mcpServers : {};
      const servers = Object.keys(declared).map((key) => {
        const cfg = declared[key] && typeof declared[key] === 'object' ? declared[key] : {};
        const said = live instanceof Map ? live.get(`plugin:${ns}:${key}`) : cfg.status ? { status: cfg.status, error: cfg.error } : undefined;
        const status = said && said.status ? String(said.status) : '';
        const error = said && said.error ? bidiSafe(said.error) : '';
        const label = bidiSafe(key);
        return { key, name: label, status, error, dot: MCP_DOTS.includes(status) ? status : 'unknown',
          word: status ? mcpWord(status) : statusRead ? 'Not loaded' : 'Checking…',
          title: status ? `${label}: ${bidiSafe(status)}${error ? ` - ${error}` : ''}` : `${label}: ${statusRead ? 'not loaded' : 'checking…'}`,
          noUrl: typeof cfg.url === 'string' && cfg.url.trim() === '', attention: false };
      });
      if (state === 'enabled') for (const s of servers) if (!s.noUrl && (s.status === 'failed' || s.status === 'needs-auth')) s.attention = true;
      const attention = servers.some((s) => s.attention);
      const noteLines = notes.map((n, i) => noteLine(n, noteDetails[i]));
      const statusText = state === 'enabled' ? (attention ? 'Enabled: a server needs attention' : noteLines.length ? 'Enabled: has a note' : 'Enabled') : STATUS_WORDS[state];
      return { id: p.id, name, enabled, scope: String(p.scope || ''), builtin: p.builtin === true,
        lock, lockText: lock ? PLUGIN_LOCKS[lock] : '', workPlan: p.workPlan === true, projectEnabled: p.projectEnabled === true, projectPath: String(p.projectPath || ''),
        uninstallable: WRITE_SCOPES.includes(p.scope) && at > 0 && !NOT_UNINSTALLED.includes(p.id.slice(at + 1)) && !other,
        removable: WRITE_SCOPES.includes(p.scope) && at >= 0 && !NOT_UNINSTALLED.includes(p.id.slice(at + 1)),
        otherProject: other,
        from: [at >= 0 && !NOT_UNINSTALLED.includes(p.id.slice(at + 1)) && p.marketplace ? `from ${bidiSafe(p.marketplace)}` : '', versionText(p.version),
          scopeShown(p, other) ? SCOPES[p.scope] : ''].filter(Boolean).join(' · '),
        group: Object.prototype.hasOwnProperty.call(BUILTIN_GROUPS, p.category) ? p.category : 'other',
        meta: lock ? PLUGIN_LOCKS[lock] : '', summary: bidiSafe(p.summary || ''),
        state, kept, statusText, dot: state === 'kept' || state === 'failed' || attention || (enabled && noteLines.length > 0),
        errors, errorDetails, errorLines: errors.map((e, i) => errorLine(e, errorDetails[i])), noteLines, servers };
    };
    const installed = rows.filter((p) => !p.builtin).filter((p) => hit(p.name, p.displayName, p.marketplace, p.summary)).map(row);
    const builtin = rows.filter((p) => p.builtin).filter((p) => hit(p.name, p.displayName, p.summary)).map(row).sort((a, b) => a.name.localeCompare(b.name));
    /* The Built-in tab as the panel groups it: by the program's category, in the panel's order of groups, by name. */
    const builtinGroups = Object.entries(BUILTIN_GROUPS).map(([key, title]) => ({ title, rows: builtin.filter((r) => r.group === key) })).filter((g) => g.rows.length > 0);
    /* As the panel lists them above the installed ones: the built-in plugins that are on, or that the organization
       keeps off, and failed to load. */
    const attention = q ? [] : builtin.filter((r) => r.errors.length > 0 && (r.enabled || r.lock === 'off'));
    const taken = new Set(rows.map((p) => p.id));
    const markets = Array.isArray(d.marketplaces) ? d.marketplaces : [];
    const available = (Array.isArray(d.available) ? d.available : []).filter((p) => p && p.id && !taken.has(p.id)).filter((p) => hit(p.name, p.marketplace, p.description))
      .map((p) => ({ id: p.id, name: bidiSafe(p.name || p.id), description: bidiSafe(p.description || ''), from: p.marketplace ? `from ${bidiSafe(p.marketplace)}` : '',
        count: Number.isFinite(p.installCount) ? p.installCount : 0, installs: Number.isFinite(p.installCount) && p.installCount > 0 ? `${installsText(p.installCount)} installs` : '',
        ...availableSource(p, markets) }))
      .sort((a, b) => b.count - a.count);
    const marketplaces = markets.filter((m) => m && m.name).filter((m) => hit(m.name, m.path))
      .map((m) => ({ name: bidiSafe(m.name), source: bidiSafe(marketSource(m)) }));
    const all = rows.map(row);
    const pending = live instanceof Map ? [...live].filter(([k, v]) => k.startsWith('plugin:') && v && v.status === 'pending').length
      : all.reduce((n, r) => n + r.servers.filter((s) => s.status === 'pending').length, 0);
    return { installed, attention, builtin, builtinGroups, available, marketplaces, pending,
      counts: { plugins: rows.filter((p) => !p.builtin).length, builtin: rows.filter((p) => p.builtin).length, marketplaces: markets.length } };
  }
  /* The mark the panel puts before a box's title, from its title, message and the labels of its answers: 'failed' where
     they are to copy the error or try again (but not for a plugin that is only not loaded), 'locked' where the
     organization decides, 'warning' where an answer removes something for good or for everyone, '' for none. */
  const ORG_DECIDES = /your organization( doesn't| requires| manages| provides| already|'s settings decide|\.)/i;
  function boxCaution(title, message, labels) {
    const has = (re) => labels.some((l) => re.test(String(l || '')));
    if (has(/^(Run command .*|Remove|Uninstall (for everyone|and delete data))$/)) return 'warning';
    if (ORG_DECIDES.test(`${title} ${message}`)) return 'locked';
    return has(/^(Copy error|Copied|Try again)$/) && !String(title || '').endsWith("isn't loaded") ? 'failed' : '';
  }
  /* A box's buttons as the panel's box draws them: its answers then the one that closes it, [{ label, primary, removes }].
     The answer marked primary is the main one, or the first when none is marked either way, and the close button is when
     no answer is; one that is not the main one and deletes, removes or uninstalls something is drawn as such. */
  function boxButtons(actions, closeLabel = 'Cancel') {
    const marked = actions.some((a) => a.primary !== undefined);
    const main = (a, i) => (a.primary !== undefined ? a.primary === true : !marked && i === 0);
    const out = actions.map((a, i) => ({ label: a.label, primary: main(a, i) }));
    out.push({ label: closeLabel, primary: !out.some((a) => a.primary) });
    return out.map((a) => ({ ...a, removes: !a.primary && /^(Delete|Remove|Uninstall)\b/.test(a.label) }));
  }
  /*
   * The box a row's load errors open (`row` as pluginTabs() gives it): { title, message, buttons: [{ label, primary,
   * step }], copy }, `step` 'disable', 'uninstall' or 'copy', and `copy` the errors as Copy error copies them.
   */
  function loadFailedBox(row) {
    const first = row.errors.length ? errorText(row.errors[0], row.errorDetails[0]) : undefined;
    const more = row.errors.length - 1;
    return {
      title: row.kept ? `${row.name} isn't loaded` : `${row.name} couldn't be loaded`,
      message: first === undefined ? 'Copy the error to see why.' : more > 0 ? `${first} Copy the error to see ${more} more ${more === 1 ? 'problem' : 'problems'}.` : first,
      buttons: [
        ...(row.enabled && !row.lock ? [{ label: 'Disable', primary: !row.kept, step: 'disable' }] : []),
        ...(!row.kept && row.removable ? [{ label: 'Uninstall', primary: false, step: 'uninstall' }] : []),
        { label: 'Copy error', step: 'copy' },
      ],
      copy: row.errors.map((e) => e.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim()).join(' | '),
    };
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
      if (dialog.plugins && dialog.plugins.pendingTimer) clearInterval(dialog.plugins.pendingTimer);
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
    const plug = () => dialog.plugins || (dialog.plugins = { busy: new Map(), scopeFor: '', box: null, restart: false, rowNote: null,
      live: null, gen: 0, pendingN: 0, pendingTimer: null, reading: false });
    function listed(data) {
      if (!dialog || !data || typeof data !== 'object') return;
      const p = plug();
      p.live = null;
      p.gen += 1;
      dialog.data = { ...(dialog.data || {}), installed: Array.isArray(data.installed) ? data.installed : [], marketplaces: Array.isArray(data.marketplaces) ? data.marketplaces : (dialog.data && dialog.data.marketplaces) || [],
        mcpStatusRead: data.mcpStatusRead === true, mcpStatusError: typeof data.mcpStatusError === 'string' ? data.mcpStatusError : undefined };
    }
    /* As Claude Code's panel does while a plugin's MCP server is connecting: reads the conversation's servers again
       every PENDING_MS, at most PENDING_READS times, starting over when the number connecting changes. */
    function watchPending(n) {
      const p = plug();
      if (n === p.pendingN) return;
      p.pendingN = n;
      if (p.pendingTimer) { clearInterval(p.pendingTimer); p.pendingTimer = null; }
      if (!n) return;
      let left = PENDING_READS;
      const timer = setInterval(() => {
        readServers();
        if (--left === 0) { clearInterval(timer); if (p.pendingTimer === timer) p.pendingTimer = null; }
      }, PENDING_MS);
      if (typeof timer.unref === 'function') timer.unref();
      p.pendingTimer = timer;
    }
    function readServers() {
      const p = plug();
      if (p.reading) return;
      p.reading = true;
      const gen = p.gen;
      change('mcpStatus').then((r) => {
        if (!dialog || dialog.plugins !== p || p.gen !== gen || !r || !Array.isArray(r.mcpServers)) return;
        p.live = new Map(r.mcpServers.filter((s) => s && typeof s.name === 'string').map((s) => [s.name, { status: String(s.status || ''), error: s.error ? String(s.error) : '' }]));
        paintDialog();
      }, () => {}).then(() => { p.reading = false; });
    }
    /* The box a row's load errors open, with the panel's buttons. */
    function loadFailed(r) {
      const p = plug();
      const spec = loadFailedBox(r);
      p.box = { title: spec.title, message: spec.message, detail: [], closeLabel: 'Cancel',
        actions: spec.buttons.map((b) => ({ label: b.label, primary: b.primary, run: () => {
          p.box = null;
          if (b.step === 'copy') { copyText(spec.copy); paintDialog(); } else if (b.step === 'disable') toggle(r, false); else uninstall(r);
        } })) };
      paintDialog();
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
      const title = el('h3', 'cl-subtitle', b.title);
      const caution = boxCaution(b.title, b.message, (b.actions || []).map((a) => a.label));
      if (caution) {
        const mark = el('span', `cl-caution ${caution}`);
        mark.append(icon(caution === 'failed' ? 'error' : caution === 'locked' ? 'lock' : 'warning'));
        title.insertBefore(mark, title.childNodes[0] || null);
      }
      box.append(title);
      for (const [i, line] of (b.detail || []).filter(Boolean).entries()) box.append(el('p', `cl-detail${i > 0 ? ' boxed' : ''}`, line));
      if (b.message) box.append(el('p', 'cl-submessage', b.message));
      /* As the panel's box has them: a column of answers, side by side when there are two, the one that removes
         something in red. */
      const answers = boxButtons(b.actions || [], b.closeLabel || 'Cancel');
      const actions = el('div', `cl-subactions${answers.length === 2 ? ' halves' : ''}`);
      answers.forEach((a, i) => {
        const run = i < (b.actions || []).length ? () => b.actions[i].run() : () => { plug().box = null; paintDialog(); };
        actions.append(button(`cl-subbutton${a.primary ? ' primary' : ''}${a.removes ? ' removes' : ''}`, a.label, run));
      });
      box.append(actions);
      cover.append(box);
      return cover;
    }
    function drawPlugins(d) {
      const p = plug();
      const t = pluginTabs(d, dialog ? dialog.query : '', cwds(), p.live);
      watchPending(t.pending);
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
        if (r.dot) {
          const dot = el('span', `cl-plugin-dot ${r.state}`);
          dot.setAttribute('role', 'img');
          dot.setAttribute('aria-label', r.statusText);
          dot.title = r.statusText;
          name.append(dot);
        }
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
        if (r.errorLines.length) {
          const errs = button('cl-load-errors', null, () => loadFailed(r));
          errs.title = 'What you can do about this';
          for (const line of r.errorLines) errs.append(el('span', 'cl-load-error', line));
          li.append(errs);
        }
        for (const line of r.noteLines) li.append(el('div', 'cl-load-note', line));
        if (r.servers.length) {
          const group = el('div', 'cl-mcp');
          group.setAttribute('role', 'group');
          group.setAttribute('aria-label', 'MCP servers');
          const label = el('span', 'cl-mcp-label', 'MCP');
          label.setAttribute('aria-hidden', 'true');
          group.append(label);
          for (const s of r.servers) {
            const item = el('span', 'cl-mcp-item');
            item.title = s.title;
            const dot = el('span', `cl-mcp-dot ${s.dot}`);
            dot.setAttribute('role', 'img');
            dot.setAttribute('aria-label', s.word);
            /* As the panel draws them: a ring that turns while it connects, a crossed circle where it failed. */
            if (s.dot === 'failed') dot.append(icon('error'));
            item.append(dot, document.createTextNode(s.name));
            if (s.attention) {
              const said = el('span', 'cl-mcp-state', mcpWord(s.status));
              said.setAttribute('aria-hidden', 'true');
              said.dataset.state = s.status;
              item.append(document.createTextNode(' '), said);
            }
            group.append(item);
          }
          li.append(group);
        }
        return li;
      };
      const availableRow = (a) => {
        const li = el('li', 'cl-plugin');
        li.dataset.availableId = a.id;
        const top = el('div', 'cl-plugin-top');
        top.append(el('span', 'cl-plugin-name', a.name));
        const side = el('span', 'cl-plugin-side');
        if (a.installs) side.append(el('span', 'cl-plugin-installs', a.installs));
        const installing = p.busy.get(`install ${a.id}`);
        if (p.scopeFor !== a.id) {
          const b = button('cl-action', installing || 'Install', () => { p.scopeFor = a.id; paintDialog(); });
          b.setAttribute('aria-label', installing ? `Installing ${a.name}` : `Install ${a.name} ${a.from}`);
          b.disabled = busyAny;
          side.append(b);
        }
        if (side.childNodes.length) top.append(side);
        li.append(top);
        if (a.description) li.append(el('div', 'cl-plugin-desc', a.description));
        if (a.from) {
          const from = el('div', 'cl-plugin-from', a.from);
          if (a.official) {
            const badge = el('span', 'cl-plugin-official');
            badge.setAttribute('role', 'img');
            badge.setAttribute('aria-label', 'Official Claude Code marketplace');
            badge.title = 'Official Claude Code marketplace';
            badge.append(icon('verified-filled'));
            from.append(badge);
          }
          li.append(from);
        }
        if (a.link) {
          /* The panel names a link by its repository, except while the row asks where to install. */
          const repo = p.scopeFor === a.id ? '' : a.link.repo;
          const line = el('div', 'cl-plugin-from', `${repo ? 'GitHub:' : 'Source:'} `);
          const link = el('a', 'cl-link', `${repo || a.link.href}${repo && a.link.sha ? `\u00a0·\u00a0${a.link.sha}` : ''}`);
          /* One link to the address itself, as the panel has it. VS Code's webview opens a clicked link in the
             browser itself (it does not wait for the page), so the page adds no click of its own: that would open it
             twice. */
          link.href = a.link.href;
          link.title = a.link.href;
          link.classList.add('cl-source-link');
          line.append(link);
          if (a.link.folder) line.append(document.createTextNode(` · ${a.link.folder}`));
          li.append(line);
        } else if (a.text) li.append(el('div', 'cl-plugin-from', a.text));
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
        if (t.attention.length) {
          const att = section(BUILTIN_ATTENTION);
          att.append(list(t.attention, pluginRow));
          out.push(att);
        }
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
        if (!t.builtinGroups.length) out.push(el('p', 'cl-help', 'No built-in plugins in this session'));
        for (const g of t.builtinGroups) {
          const sec = section(g.title);
          sec.append(list(g.rows, pluginRow));
          out.push(sec);
        }
      } else {
        out.push(t.marketplaces.length ? list(t.marketplaces, (m) => {
          const li = el('li', 'cl-plugin');
          li.append(el('span', 'cl-plugin-name', m.name));
          if (m.source) li.append(el('div', 'cl-market-source', m.source));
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
        if (m.data && typeof m.data === 'object' && !m.data.error) { dialog.data = m.data; if (dialog.plugins) { dialog.plugins.live = null; dialog.plugins.gen += 1; } }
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
    autoOffer, AUTO_TEXT, AUTO_DOCS, statusSections, sandboxView, skillRows, SKILL_ORDER, pluginTabs, failureBox, failureWords, uninstallAsk, savedDataAsk,
    loadFailedBox, boxCaution, boxButtons, versionText, marketSource, BUILTIN_GROUPS, errorLine, noteLine, installsText, sourceShown, bidiSafe, PENDING_MS, PENDING_READS, INSTALL_SCOPES, INSTALL_CAUTION, HIDDEN_PLUGINS, TITLES, create };
}));
