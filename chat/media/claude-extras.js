// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation's page adds as Claude Code's own panel has it, from the data the Claude Code engine
 * gives (src/engines/claude/extras.js): the session's changes as +N −M beside the message box's buttons, which opens
 * them in a multi-file diff; the prompt cache's state, a clock that turns up once the cache has gone cold and a line in
 * the model pill's tooltip while it is warm; the Status, Sandbox and Plugins dialogs, where the last two change what
 * they show as Claude Code's panel does (a plugin installed, turned on or off and uninstalled, a sandbox setting), and
 * the words for a skill's state that the Slash commands dialog uses (skillRows), with the panel's words for what is doing, done and failed, and the Plugins dialog shows,
 * as the panel does, how often an available plugin was installed and where it comes from, why an installed one could
 * not be loaded and what of it is not running, and the state of its MCP servers, read again while one connects; the
 * card that offers auto mode as the default permission mode; the Continue / Stop card of auto mode's built-in
 * classifier; and the words of a call auto mode's classifier refused. The host's side is chat/src/host/claude-extras.js.
 * The page loads it as window.ClaudeExtras, after claude-signs.js, whose cross a dialog's close button draws; chat.js
 * creates it for a Claude Code page only.
 *
 * Messages in:  claudeChanges { count, added, removed }, claudeCache { record }, claudeAuto { auto, mode },
 *               claudeDialog { kind, seq, state: 'loading' | 'ready' | 'more', data, error, again },
 *               claudeOpDone { seq, kind, ok, data, error: { message, code, failure } }, claudeHeld { held },
 *               claudeHeldMessages { cards }, claudeAlwaysDeliver { scope, paused }, claudeSignIn { needed, failed } and
 *               claudeSignInState { state } for the sign-in page (media/claude-signin.js), and claudeAnswerHeldDone,
 *               claudeStopAlwaysDeliverDone, claudeBypassSwitchDone { seq, ok, data, error }.
 * Messages out: claudeReady, claudeReview, claudeDialog { kind, seq, again? }, claudeAutoAnswer { choice },
 *               claudeBypassSwitch { seq, answer } for "Switch to bypass permissions?", claudeAnswerHeld { seq, holdId,
 *               choice }, claudeStopAlwaysDeliver { seq }, claudeOpenUserSettings, claudeSignIn { method? } and
 *               claudeSignInClose from the sign-in page, claudeRespondDialog { requestId, choice }, claudeOp { seq,
 *               kind, ... } (src/host/claude-extras.js), copy { text } for Copy error.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-signs.js') : root.ClaudeSigns, node ? require('./rewind-list.js') : root.RewindList);
  if (node) module.exports = api;
  else root.ClaudeExtras = api;
}(typeof self !== 'undefined' ? self : this, (Signs, Rewind) => {
  /* The keys that start a new line (enter-keys.js), looked up on each key, whichever of the two files the page loads
     first. */
  const enterKeys = () => (typeof module === 'object' && module.exports ? require('./enter-keys.js') : (typeof self !== 'undefined' && self.EnterKeys) || null);
  /* On Alt+Enter (Option+Enter on a Mac), starts a new line in textarea `area` and stops the key there, as every such
     box of Claude Code's panel does (EnterKeys.altEnterIn). Returns whether it did. */
  const altEnterIn = (e, area) => { const keys = enterKeys(); return !!keys && keys.altEnterIn(e, area, area.ownerDocument); };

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
  /* How long ago, as the panel's list of messages to rewind to says it: just now, 30m ago, 2h ago, 3d ago
     (rewind-list.js). */
  const { agoText } = Rewind;
  /* A count of tokens: 950, 22k, 1.2M. */
  function tokensText(n) {
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1000) return `${Math.round(n / 1000)}k`;
    return String(n);
  }
  /* The clock's words, and the line under them, for a cache state, as the panel's new look words them. */
  function cacheTip(w) {
    if (!w || w.kind === 'unknown') return '';
    if (w.kind === 'warm') return cacheTimeLeft(w);
    return w.reason === 'compacted' ? 'This session was compacted, so your next message can be slower.' : `This session has been idle for ${idleText(w.idleMs)}.`;
  }
  function cacheHint(w) {
    if (w && w.kind === 'warm') return 'After that, your next message can be slower and cost more.';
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

  /* What the counts may leave out or take in, in Claude Code's words since 2.1.348, which counts the files shell commands
     change in auto and bypass permissions mode too. */
  const CHANGES_NOTE = 'May miss some files, mainly those changed by shell commands, and may include changes made outside this session.';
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
      label, title: `${label}. ${CHANGES_NOTE}`, description: CHANGES_NOTE };
  }

  /* ---------- a call auto mode's classifier refused ---------- */

  const BLOCKED_HEAD = 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: ';
  const BLOCKED_TAIL = ' If you have other tasks that don\'t depend on this action, continue working on those. ';
  /* The sentence the program adds after the reason when a permission rule for `tool` would let the call run; the panel
     moves it to a line under the box (claude-refusal-words.js autoFoot). */
  const allowRule = (tool) => ` To allow this type of action in the future, the user can add a permission rule for ${tool} to their settings.`;
  /* The kind of action the classifier puts in brackets before its reason, and the reasons that give no explanation. */
  const KIND_OF_ACTION = /^\[([A-Z][\w &/-]{0,59})\](?:\.$|\.?\s+|$)/;
  const NO_REASON = /^(?:Blocked by (?:fast )?classifier|The server-side auto mode classifier judged this action dangerous \(it gave no explanation\))?\.$/;
  /* The classifier's reason as the panel writes it after "Auto mode:": first the kind of action on a line of its own,
     each word after the first in lower case; then the reason; then, on a line of its own, what follows the program's
     sentence on a permission rule for `tool`. */
  function reasonWords(reason, tool = '') {
    const r = String(reason || '');
    const rule = tool ? allowRule(tool) : '';
    const at = rule ? r.lastIndexOf(rule) : -1;
    const before = at >= 0 ? r.slice(0, at) : r;
    const kind = KIND_OF_ACTION.exec(before);
    const parts = [kind ? kind[1].replace(/\b[A-Z][a-z]+\b/g, (w, i) => (i > 0 ? w.toLowerCase() : w)) : '',
      before.slice(kind ? kind[0].length : 0).replace(NO_REASON, 'No reason provided'), at >= 0 ? r.slice(at + rule.length) : ''];
    return parts.map((p) => p.trim()).filter(Boolean).join('\n') || 'No reason provided';
  }
  /* Finds the classifier's reason in a refused call's result; null when the result is not an auto mode refusal. `tool`
     is passed to reasonWords. */
  function blockedReason(text, tool = '') {
    const t = String(text || '');
    if (!t.startsWith(BLOCKED_HEAD)) return null;
    /* The program's advice after the reason, trimmed so that it is also found where it ends the result. */
    const end = t.indexOf(BLOCKED_TAIL.trimEnd(), BLOCKED_HEAD.length);
    const reason = (end >= 0 ? t.slice(BLOCKED_HEAD.length, end) : t.slice(BLOCKED_HEAD.length)).trim().replace(/([.!?…])\.$/, '$1');
    return reason ? reasonWords(reason, tool) : 'No reason provided';
  }
  /* The words a refused tool row shows: the reason the event gave (`autoBlock`), else the one its result carries, as
     the panel writes them (reasonWords, the engine's `ruleTool`). A call the engine says auto mode refused (`refusedBy`,
     as the transcript keeps it) can have a result that gives no reason in that form; the row then shows the whole
     result, as the panel shows it after "Auto mode:". */
  function blockOf(item) {
    if (!item || item.kind !== 'tool' || item.state !== 'error') return null;
    const tool = typeof item.ruleTool === 'string' ? item.ruleTool : '';
    if (typeof item.autoBlock === 'string' && item.autoBlock) return reasonWords(item.autoBlock, tool);
    const said = blockedReason(item.result, tool);
    if (said || item.refusedBy !== 'auto_mode' || item.outcome) return said;
    return String(item.result || '').trim() || 'No reason provided';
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
     named as Claude Code's panel names them, then the MCP servers, unless the program's have them, and the settings
     files' errors when there are any. */
  function statusSections(info) {
    const d = info && typeof info === 'object' ? info : {};
    const str = (v) => (v == null ? '' : String(v));
    const out = (Array.isArray(d.sections) ? d.sections : []).filter((s) => s && Array.isArray(s.rows)).map((s) => ({
      title: str(s.title), rows: s.rows.filter((r) => r && r.label).map((r) => ({ label: STATUS_LABELS[r.label] || str(r.label), value: str(r.value) })),
    }));
    const mcp = (Array.isArray(d.mcpServers) ? d.mcpServers : []).filter((m) => m && m.name);
    /* The MCP servers are not listed again where the program's own sections already list them, either as a section of
       their own or as a row in another section (Environment's "MCP servers 1 connected · /mcp"), which is all Claude
       Code's panel shows of them in Status; the actions for a server are on /mcp's pages. */
    if (mcp.length && !out.some((x) => /^MCP\b/i.test(x.title) || x.rows.some((r) => /^MCP\b/i.test(r.label)))) {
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
  /* Where a Status value may break, as Claude Code's panel breaks it: after a slash, backslash or @ that follows a
     character other than a space or a slash and comes before one other than a slash, and after ://. The pieces between
     those places, in order; a value with no such place is one piece, an empty one none. */
  const STATUS_BREAKS = /.*?(?:[^\s/\\][/\\@]|:\/\/)(?=[^/\\])|.+/gs;
  const statusPieces = (value) => String(value == null ? '' : value).match(STATUS_BREAKS) || [];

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

  /* ---------- the dialogs that scroll inside (Status, Sandbox) ---------- */

  /* How far key `e` (a keydown's key and modifiers) scrolls what is in such a dialog while the focus is on the box itself
     or a button of its head, as the panel's do: an arrow 40px, Page Up and Page Down 7/8 of the height that shows
     (`shown`), Home and End to either end (`total`, the height of all of it), the space bar a page down, or up with
     Shift, unless the focus is on a button (`onButton`), which the space bar presses. { top } or { left } for
     Element.scrollBy; null for any other key, with Ctrl, Alt or Meta held, or with Shift held on a key but the space
     bar. */
  function insideScroll(e, shown, total, onButton) {
    if (!e || e.metaKey || e.ctrlKey || e.altKey || (e.shiftKey && e.key !== ' ')) return null;
    const page = shown * 0.875;
    const by = { ArrowUp: { top: -40 }, ArrowDown: { top: 40 }, ArrowLeft: { left: -40 }, ArrowRight: { left: 40 },
      PageUp: { top: -page }, PageDown: { top: page }, Home: { top: -total }, End: { top: total },
      ' ': onButton ? null : { top: e.shiftKey ? -page : page } };
    return Object.prototype.hasOwnProperty.call(by, e.key) ? by[e.key] : null;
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

  /* ---------- /plugin install <plugin>@<marketplace>, or --marketplace <source> ---------- */

  /* The official marketplace's name, which Claude Code's panel offers to add when an install names it and it is not
     added. */
  const OFFICIAL_NAME = 'claude-plugins-official';
  /* The owner/repo a marketplace source names on GitHub: "owner/repo", a github.com address or git@github.com:owner/repo,
     in lower case; '' for any other source. */
  function githubRepoOf(s) {
    const t = String(s || '').trim();
    if (!t || t.includes('#')) return '';
    const m = /^([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(t) || /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(t)
      || /^(?:ssh:\/\/)?git@github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(t);
    return m ? m[1].toLowerCase() : '';
  }
  /* The name of the marketplace added from `source` among `markets` (listPlugins()' rows: { name, source, path }):
     one from the same GitHub repository, or with the same path or address; '' for none. */
  function marketOfSource(source, markets) {
    const s = String(source || '').trim();
    if (!s) return '';
    const repo = githubRepoOf(s);
    const hit = (Array.isArray(markets) ? markets : []).find((m) => m && m.name
      && (repo ? (m.source === 'github' || m.source === 'git') && githubRepoOf(m.path) === repo : String(m.path || '') === s));
    return hit ? String(hit.name) : '';
  }
  /*
   * What an install that /plugin install asked for comes to, as Claude Code's panel decides it, from the Plugins
   * dialog's data `d` (installed, available, marketplaces, availableError, error) and the request `r` ({ pluginName,
   * marketplaceName, marketplaceSource, marketplaceAdded, added, refreshed }), `loadingMore` while the available plugins
   * are still being listed: { kind, id?, marketplaceName? }, `kind` one of
   *   wait         the lists are not read yet
   *   unlisted     no list could be read at all: the dialog says so
   *   confirm      the source names no marketplace added: the step that asks to trust it and add it
   *   scope        the plugin is there to install (`id`): its install step, where to install it
   *   unpicked     the marketplace was added from the source but cannot be told among the others
   *   installed    the plugin is installed already (`id`)
   *   failed       the plugins to install could not be listed
   *   official     the official marketplace is named and not added: the step that asks to add it
   *   not-added    another marketplace is named and not added
   *   not-in-copy  the marketplace has no plugin of that name in the copy here: refresh it and try again
   *   not-in       the same after a refresh
   */
  function installOutcome(d, r, { loadingMore = false } = {}) {
    if (!d || typeof d !== 'object' || !r) return { kind: 'wait' };
    if (d.error) return { kind: 'unlisted' };
    let mk = typeof r.marketplaceName === 'string' && r.marketplaceName ? r.marketplaceName : null;
    if (!r.marketplaceAdded) {
      const name = marketOfSource(r.marketplaceSource, d.marketplaces);
      if (name) mk = name;
      else if (!r.added) return { kind: 'confirm' };
      else mk = null;
    }
    if (loadingMore) return { kind: 'wait', marketplaceName: mk };
    const taken = new Set((Array.isArray(d.installed) ? d.installed : []).map((x) => x && x.id));
    const available = Array.isArray(d.available) ? d.available : [];
    const hit = mk === null ? null : available.find((a) => a && a.name === r.pluginName && a.marketplace === mk && !taken.has(a.id));
    if (hit) return { kind: 'scope', id: hit.id, marketplaceName: mk };
    if (mk === null) return { kind: 'unpicked' };
    const id = `${r.pluginName}@${mk}`;
    if (taken.has(id)) return { kind: 'installed', id, marketplaceName: mk };
    if (d.availableError) return { kind: 'failed', marketplaceName: mk };
    const added = (Array.isArray(d.marketplaces) ? d.marketplaces : []).some((x) => x && x.name === mk) || available.some((a) => a && a.marketplace === mk);
    if (!added) return { kind: mk === OFFICIAL_NAME ? 'official' : 'not-added', marketplaceName: mk };
    return { kind: r.refreshed ? 'not-in' : 'not-in-copy', marketplaceName: mk };
  }
  /* The words of the trust step and of the boxes an install opens, as the panel's. */
  const INSTALL_WORDS = Object.freeze({
    installing: 'Installing plugin', needsSource: 'requires adding a new marketplace source:',
    trust: 'Plugins from this source can run code on your computer, with access to your files and shell. Only continue if you trust it.',
    trustButton: 'Trust marketplace and continue', adding: 'Adding marketplace\u2026', refreshing: 'Refreshing the marketplace\u2026', loading: 'Loading available plugins\u2026',
    unpicked: "This plugin couldn't be selected automatically.",
    unpickedWhy: "The link's marketplace was added. On the Plugins tab, install this plugin only from the marketplace with the source below; the Marketplaces tab shows each one's source.",
    installed: 'This plugin is already installed.', installedWhy: "It's in your Installed list.", showIt: 'Show it',
    failed: "The list of plugins you can install couldn't be loaded.", tryAgain: 'Try again',
    notAdded: "This marketplace isn't added.", notAddedWhy: 'Add it on the Marketplaces tab, then install the plugin.',
    notInCopy: (m) => `This plugin isn't in your copy of "${m}".`, notInCopyWhy: 'Refreshing the marketplace downloads its latest list, then the install continues.',
    refreshAgain: 'Refresh and try again', notIn: (m) => `This plugin isn't in "${m}".`, notInWhy: "The marketplace doesn't list a plugin by that name, even after a refresh.",
  });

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
        hasUserConfig: p.hasUserConfig === true,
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
    const marketplaces = markets.filter((m) => m && m.name)
      .map((m) => {
        const cfg = marketConfig(m);
        const href = marketLink(cfg, undefined) || '';
        const source = bidiSafe(marketSource(m));
        const cut = source.indexOf(' ') + 1;
        /* Removing a marketplace uninstalls its plugins, so the one Agent Tower's work plan plugin comes from is kept,
           as that plugin is. */
        const keeps = rows.some((p) => p && p.workPlan && (p.marketplace === m.name || String(p.id || '').endsWith(`@${m.name}`)));
        return { id: String(m.name), name: bidiSafe(m.name), source, official: cfg.source === 'github' && cfg.repo === OFFICIAL_MARKET, keeps,
          ...(href && cut > 0 ? { prefix: source.slice(0, cut), link: { href: bidiSafe(href), text: source.slice(cut) } } : {}) };
      });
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
    /* A marketplace that is added but cannot be used: added again, or removed, from here. */
    const lost = row.errorDetails[0] && row.errorDetails[0].type === 'marketplace-not-found' && row.errorDetails[0].registrationHidden !== undefined;
    const market = row.id.lastIndexOf('@') > 0 ? row.id.slice(row.id.lastIndexOf('@') + 1) : '';
    return {
      title: row.kept ? `${row.name} isn't loaded` : `${row.name} couldn't be loaded`,
      message: first === undefined ? 'Copy the error to see why.' : more > 0 ? `${first} Copy the error to see ${more} more ${more === 1 ? 'problem' : 'problems'}.` : first,
      buttons: [
        ...(lost ? [{ label: 'Add marketplace again', primary: true, step: 'add-market' },
          ...(row.workPlan ? [] : [{ label: 'Remove marketplace', primary: false, step: 'remove-market', market }])] : []),
        ...(row.enabled && !row.lock ? [{ label: 'Disable', primary: !lost && !row.kept, step: 'disable' }] : []),
        ...(!row.kept && row.removable ? [{ label: 'Uninstall', primary: false, step: 'uninstall' }] : []),
        { label: 'Copy error', step: 'copy' },
      ],
      copy: row.errors.map((e) => e.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim()).join(' | '),
    };
  }

  /* A plugin id's name, as the panel names a plugin in its sentences. */
  const pluginName = (id) => { const s = String(id || ''); const at = s.lastIndexOf('@'); return at > 0 ? s.slice(0, at) : s; };
  /* The question before marketplace `name` is removed, from the names of the plugins installed from it (`read` false when
     the list could not be read): { title, message, detail, buttons }. */
  function removeMarketBox(name, plugins, read = true) {
    const n = plugins.length;
    const list = [...new Set(plugins)].sort((a, b) => a.localeCompare(b));
    const names = list.map((x) => `"${x}"`);
    const said = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
    let message = n === 0 ? 'None of its plugins are installed.' : `This usually also uninstalls ${n === 1 ? 'its installed plugin' : `its ${n} installed plugins`}, ${said}, and deletes what ${n === 1 ? 'it' : 'they'} saved.`;
    if (!read) message = `The list of installed plugins couldn't be read. Removing this marketplace usually also uninstalls ${n === 0 ? 'any of its installed plugins' : `its installed plugins, including ${said},`} and deletes what they saved.`;
    return { title: 'Remove this marketplace?', message, detail: [name], buttons: [{ label: 'Remove', primary: false, step: 'remove' }] };
  }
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

  /* ---------- the Permission rules dialog, as Claude Code's panel lists them ---------- */

  const RULE_BEHAVIORS = Object.freeze(['allow', 'ask', 'deny']);
  const RULE_TITLES = Object.freeze({ allow: 'Allow', ask: 'Ask', deny: 'Deny' });
  /* Where an added rule is saved, as the panel's Save for names the three files, with what it says of each on hover. */
  const RULE_DESTINATIONS = Object.freeze([
    { value: 'localSettings', label: 'this project (just you)', title: 'Saves to .claude/settings.local.json (gitignored)' },
    { value: 'userSettings', label: 'all projects', title: 'Saves to ~/.claude/settings.json' },
    { value: 'projectSettings', label: 'this project (shared)', title: 'Saves to .claude/settings.json (shared with team)' },
  ]);
  /* Where a rule comes from, as the panel says it under the rule. */
  function ruleOrigin(r) {
    const from = `From ${bidiSafe(r.sourceLabel || r.source)}`;
    if (r.notInEffect) return `${from} (not in effect)`;
    if (r.offIn) return `${from} (off in ${r.offIn} mode)`;
    return r.source === 'cliArg' ? `${from} (this session only)` : from;
  }
  /* A rule the panel shows without the program's reading of it: an allow rule of Bash with the command alone. */
  function plainBash(r) {
    const e = r.description && r.description.emphasis;
    return r.behavior === 'allow' && typeof e === 'string' && e === e.trim() && !e.includes('*') && r.description.suffix === undefined && r.rule === `Bash(${e})`;
  }
  const readingOf = (x) => (x && typeof x === 'object' && typeof x.prefix === 'string'
    ? { prefix: bidiSafe(x.prefix), ...(typeof x.emphasis === 'string' ? { emphasis: bidiSafe(x.emphasis) } : {}), ...(typeof x.suffix === 'string' ? { suffix: bidiSafe(x.suffix) } : {}) } : null);
  /*
   * The Permission rules dialog from permissionRulesInfo() and the permission mode now: { banners, empty, hint, leftOut,
   * sections: [{ behavior, title, lines }], workspace: { title, rows } }. A section's lines are a heading for each
   * source ({ kind: 'source', text, readOnly }) and the rules under it ({ kind: 'rule', rule, text, description, offIn,
   * notInEffect, removable }); the allow rules auto mode leaves off go into Allow after the last rule of their source.
   */
  function permissionView(info, mode) {
    const d = info && typeof info === 'object' ? info : {};
    const canEdit = d.canEdit === true;
    const offIn = mode === 'plan' ? 'plan' : 'auto';
    const by = { allow: [], ask: [], deny: [] };
    for (const r of Array.isArray(d.rules) ? d.rules : []) if (r && by[r.behavior]) by[r.behavior].push({ ...r });
    for (const r of Array.isArray(d.offInAutoMode) ? d.offInAutoMode : []) {
      if (!r) continue;
      const at = by.allow.map((x) => x.source).lastIndexOf(r.source);
      by.allow.splice(at === -1 ? by.allow.length : at + 1, 0, { ...r, offIn });
    }
    const dirs = (Array.isArray(d.workspaceDirectories) ? d.workspaceDirectories : []).filter((x) => x && typeof x.path === 'string');
    const notInEffect = RULE_BEHAVIORS.some((b) => by[b].some((r) => r.notInEffect));
    const banners = (Array.isArray(d.errors) ? d.errors : []).map((e) => ({ text: `Settings file failed to load: ${bidiSafe((e && e.file) || 'unknown')} \u2014 ${bidiSafe(e && e.message)}. Its settings, including permission rules, are not in effect.`, warn: true }));
    if (notInEffect) banners.push({ text: 'Enterprise managed settings allow only managed permission rules. Rules from other settings files are shown below but are not in effect.', locked: true });
    else if (d.managedOnly) banners.push({ text: 'Enterprise managed settings allow only managed permission rules.', locked: true });
    const empty = RULE_BEHAVIORS.every((b) => by[b].length === 0) && dirs.length === 0;
    const leftOut = mode === 'auto' && !d.offInAutoMode;
    const sections = RULE_BEHAVIORS.filter((b) => by[b].length > 0 || canEdit).map((b) => {
      const lines = [];
      by[b].forEach((r, i) => {
        if (i === 0 || by[b][i - 1].source !== r.source) {
          lines.push({ kind: 'source', text: ruleOrigin({ ...r, notInEffect: false, offIn: undefined }), readOnly: canEdit && r.source !== 'policySettings' ? bidiSafe(r.readOnly || '') : '', locked: r.source === 'policySettings' });
        }
        lines.push({ kind: 'rule', rule: r, text: bidiSafe(r.rule), description: plainBash(r) ? null : readingOf(r.description), offIn: r.offIn || '', notInEffect: r.notInEffect === true,
          removable: canEdit && r.removable === true, origin: ruleOrigin(r) });
      });
      const count = by[b].length;
      return { behavior: b, title: count ? `${RULE_TITLES[b]} (${count})` : RULE_TITLES[b], lines };
    });
    return { banners, empty, leftOut, canEdit,
      emptyText: empty ? (leftOut ? 'This list leaves out allow rules that are off in auto mode.' : 'No permission rules are saved.') : '',
      hint: empty && !d.managedOnly ? `Choosing \u201cYes, allow\u201d when Claude asks to run a command saves a rule here${canEdit ? ', or add one below' : ''}.` : '',
      sections,
      workspace: { title: `Workspace (${dirs.length + 1})`, rows: [{ text: bidiSafe(d.originalCwd || ''), from: 'Original working directory' },
        ...dirs.map((x) => ({ text: bidiSafe(x.path), from: `From ${bidiSafe(x.sourceLabel || x.source)}` }))] } };
  }

  /* ---------- the Memory dialog, as Claude Code's panel lists what Claude remembers ---------- */

  /* How long ago a memory was changed, as the panel says it. */
  function memoryAgo(ms, now = Date.now()) {
    const days = Math.max(0, Math.floor((now - ms) / 86400000));
    if (days === 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
    if (days < 365) return `${Math.floor(days / 30)} months ago`;
    const years = Math.floor(days / 365);
    return years === 1 ? '1 year ago' : `${years} years ago`;
  }
  /* A folder as the panel names it when it does not exist yet. */
  const memoryFolderName = (row) => (row.kind === 'auto' ? 'The auto-memory folder' : row.kind === 'team' ? 'The team memory folder'
    : `The memory folder \u201c${bidiSafe(String(row.path || '').split(/[/\\]/).filter(Boolean).pop() || '')}\u201d`);
  /*
   * The Memory dialog's page from memoryInfo(): its Memory page ('memory'), with the Auto-memory and Auto-dream switches,
   * the way to its Instructions page, the memories and the memory folders, or its Instructions page ('instructions')
   * with the CLAUDE.md files. { rows: [{ kind: 'toggle' | 'instructions' | 'memory' | 'folder' | 'link' | 'file', ... }],
   * empty }, `empty` the line the Memory page shows where it lists no memory.
   */
  function memoryView(info, page = 'memory', now = Date.now()) {
    const d = info && typeof info === 'object' ? info : {};
    const files = Array.isArray(d.files) ? d.files : [];
    if (page === 'instructions') {
      return { rows: files.map((f) => ({ kind: 'file', row: f, label: bidiSafe(f.label), description: bidiSafe(f.shownDescription || f.description || '') })), empty: '' };
    }
    const am = d.autoMemory && typeof d.autoMemory === 'object' ? d.autoMemory : {};
    const ad = d.autoDream && typeof d.autoDream === 'object' ? d.autoDream : {};
    const rows = [{ kind: 'toggle', setting: 'autoMemoryEnabled', label: 'Auto-memory', enabled: am.enabled === true, toggleable: am.toggleable === true, status: bidiSafe(am.status || ''),
      detail: 'Lets Claude keep notes between sessions. Sets the default for all projects.' }];
    if (ad.shown === true) rows.push({ kind: 'toggle', setting: 'autoDreamEnabled', label: 'Auto-dream', enabled: ad.enabled === true, toggleable: ad.toggleable === true, status: bidiSafe(ad.status || ''), detail: bidiSafe(ad.detail || '') });
    if (files.length) rows.push({ kind: 'instructions', label: 'Instructions', description: 'Edit CLAUDE.md files' });
    const memories = Array.isArray(d.memories) ? d.memories : null;
    for (const m of memories || []) {
      rows.push({ kind: 'memory', row: m, label: bidiSafe(m.name), meta: [bidiSafe(m.type || ''), Number.isFinite(m.modifiedMs) ? memoryAgo(m.modifiedMs, now) : ''].filter(Boolean).join(' \u00b7 '),
        description: m.description ? bidiSafe(m.description) : '' });
    }
    const folders = Array.isArray(d.folders) ? d.folders : [];
    for (const f of folders) rows.push({ kind: 'folder', row: f, label: bidiSafe(f.label), description: bidiSafe(f.description || '') });
    if (d.chatMemory && typeof d.chatMemory.url === 'string') rows.push({ kind: 'link', row: d.chatMemory, label: bidiSafe(d.chatMemory.label || ''), description: bidiSafe(d.chatMemory.description || '') });
    let empty = '';
    if (am.folderState === 'moved') empty = 'This project\u2019s memories moved to a Claude account, so Claude isn\u2019t using this memory folder. See Settings on claude.ai, or /memory in a terminal.';
    else if (am.enabled === false && folders.length === 0 && !(memories && memories.length)) empty = 'Saved memories are kept while auto-memory is off.';
    else if (memories && memories.length === 0) empty = 'No memories saved for this project yet';
    return { rows, empty };
  }
  /* A memory's text with what it hides spelled out, and whether it hid anything: controls and invisible characters, as
     \u{X}, but line breaks and tabs. */
  function memoryShown(text) {
    const t = String(text || '').replace(/^\ufeff/, '');
    const shown = t.replace(/(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029]/gu, (c) => `\\u{${c.codePointAt(0).toString(16).toUpperCase()}}`);
    return { text: shown, hidden: shown !== t };
  }

  /* ---------- the Hooks dialog, as Claude Code's panel lists, shows and edits hooks ---------- */

  const HOOKS_DOCS = 'https://code.claude.com/docs/en/hooks';
  const HOOK_TYPES = Object.freeze([
    { value: 'command', label: 'Command', description: 'Runs a shell command' },
    { value: 'prompt', label: 'Prompt', description: 'Asks a model to evaluate a prompt' },
    { value: 'agent', label: 'Agent', description: 'Runs an agent to verify something' },
    { value: 'http', label: 'HTTP', description: 'Posts the hook input to a URL' },
    { value: 'mcp_tool', label: 'MCP tool', description: 'Calls a tool on a configured MCP server' },
  ]);
  const HOOK_SAVE_TO = Object.freeze([
    { value: 'localSettings', label: 'Local', description: 'Private to you in this project (.claude/settings.local.json)' },
    { value: 'userSettings', label: 'User', description: 'Available in all your projects (~/.claude/settings.json)' },
    { value: 'projectSettings', label: 'Project', description: 'Shared via .claude/settings.json in this project' },
  ]);
  /* Each type's fields and the ones all types have, as the panel's form asks for them. */
  const HOOK_FIELDS = Object.freeze({
    command: [{ key: 'command', label: 'Command', kind: 'textarea', required: true }, { key: 'args', label: 'Arguments (JSON array, optional; no shell when set)', kind: 'json', json: 'array' },
      { key: 'shell', label: 'Shell', kind: 'text', choices: [{ value: '', label: 'Default', description: 'bash where available, PowerShell on Windows without Git Bash' }, { value: 'bash', label: 'bash' }, { value: 'powershell', label: 'PowerShell' }] },
      { key: 'async', label: 'Run in background', kind: 'check' }],
    prompt: [{ key: 'prompt', label: 'Prompt', kind: 'textarea', required: true }, { key: 'model', label: 'Model (optional)', kind: 'text' },
      { key: 'continueOnBlock', label: 'Keep going when this prompt blocks, instead of ending the turn', kind: 'check' }],
    agent: [{ key: 'prompt', label: 'Prompt', kind: 'textarea', required: true }, { key: 'model', label: 'Model (optional)', kind: 'text' }],
    http: [{ key: 'url', label: 'URL', kind: 'text', required: true, placeholder: 'https://example.com/hook' },
      { key: 'headers', label: 'Headers (Header-Name: value, one per line; stored values are kept unless you retype them)', kind: 'headerLines' },
      { key: 'allowedEnvVars', label: 'Environment variables allowed in headers (one per line)', kind: 'lines' }],
    mcp_tool: [{ key: 'server', label: 'MCP server', kind: 'text', required: true }, { key: 'tool', label: 'Tool', kind: 'text', required: true },
      { key: 'input', label: 'Input (JSON object, optional)', kind: 'json', json: 'object' }],
  });
  const HOOK_COMMON = Object.freeze([{ key: 'if', label: 'Only when the tool call matches (optional)', kind: 'text', placeholder: 'Bash(git *)' },
    { key: 'timeout', label: 'Timeout in seconds (optional)', kind: 'number' }, { key: 'statusMessage', label: 'Status message while running (optional)', kind: 'text' }]);
  const HOOK_KEYS = new Set(['type', ...Object.values(HOOK_FIELDS).flatMap((f) => f.map((x) => x.key)), ...HOOK_COMMON.map((x) => x.key)]);
  /* The events whose hooks the program runs only when their tool call matches the hook's "if"; on any other the panel
     leaves the field out, unless the hook has one already, which it shows with a warning. */
  const IF_EVENTS = Object.freeze(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied', 'PreSkillShellCommand']);
  /* For the form of `event` editing `config` (none for a new hook): whether the event takes "if", and whether the field
     is left out. */
  function hookIf(event, config) {
    const takes = IF_EVENTS.includes(event);
    return { takes, dropped: !takes && !(plainObject(config) && config.if) };
  }
  const hookType = (t) => (HOOK_TYPES.some((x) => x.value === t) ? t : 'command');
  const plainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /* A field's text in the form from a hook's value. */
  function hookFieldText(spec, v) {
    switch (spec.kind) {
      case 'check': return v === true ? 'true' : '';
      case 'number': return typeof v === 'number' ? String(v) : '';
      case 'lines': return Array.isArray(v) ? v.filter((x) => typeof x === 'string').join('\n') : '';
      case 'headerLines': return plainObject(v) ? Object.keys(v).map((n) => `${n}: `).join('\n') : '';
      case 'json': return v !== undefined && v !== null && typeof v === 'object' ? JSON.stringify(v, null, spec.json === 'object' ? 2 : 0) : '';
      default: return typeof v === 'string' ? v : '';
    }
  }
  /* A field's value from its text: { ok, value } or { ok: false, error } in the panel's words. */
  function hookFieldValue(spec, text) {
    if (spec.kind === 'check') return { ok: true, value: text === 'true' ? true : undefined };
    if (String(text).trim() === '') return spec.required ? { ok: false, error: `${spec.label} is required.` } : { ok: true, value: undefined };
    const bare = spec.label.replace(/ \(.*\)$/, '');
    switch (spec.kind) {
      case 'number': { const n = Number(text); return Number.isFinite(n) && n > 0 ? { ok: true, value: n } : { ok: false, error: `${bare} must be a number above 0.` }; }
      case 'lines': return { ok: true, value: text.split('\n').map((x) => x.trim()).filter((x) => x !== '') };
      case 'headerLines': {
        const out = {};
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          const at = line.indexOf(':');
          if (at <= 0) return { ok: false, error: `Headers must be "Header-Name: value" (line ${i + 1}).` };
          const name = line.slice(0, at).trim();
          if (['__proto__', 'constructor', 'prototype'].includes(name)) return { ok: false, error: `Header name ${name} is not allowed.` };
          out[name] = line.slice(at + 1).trim();
        }
        return { ok: true, value: out };
      }
      case 'json': {
        const bad = { ok: false, error: `${bare} must be a JSON ${spec.json}.` };
        try {
          const v = JSON.parse(text);
          return (spec.json === 'array' ? Array.isArray(v) && v.every((x) => typeof x === 'string') : plainObject(v)) ? { ok: true, value: v } : bad;
        } catch (_) { return bad; }
      }
      default: return { ok: true, value: text };
    }
  }
  /* The form's first values: from the hook being edited ({ source, event, matcher, config }) or for a new one. */
  function hookFormOf(initial, catalog) {
    const config = initial && plainObject(initial.config) ? initial.config : {};
    const type = hookType(config.type);
    const fields = {};
    for (const spec of [...HOOK_FIELDS[type], ...HOOK_COMMON]) fields[spec.key] = hookFieldText(spec, config[spec.key]);
    return { source: (initial && initial.source) || 'localSettings', event: (initial && initial.event) || (catalog[0] && catalog[0].name) || 'PreToolUse',
      matcher: (initial && initial.matcher) || '', type, fields };
  }
  /* The hook the form describes: { ok, hook } or { ok: false, error, key }; keys of the edited hook the form does not show
     are kept, and headers not typed again are left out, so that the program keeps the values it stores. */
  function hookOf(form, config) {
    const hook = {};
    if (plainObject(config) && config.type === form.type) for (const [k, v] of Object.entries(config)) if (!HOOK_KEYS.has(k)) hook[k] = v;
    hook.type = form.type;
    for (const spec of [...HOOK_FIELDS[form.type], ...HOOK_COMMON]) {
      const text = form.fields[spec.key] || '';
      if (spec.kind === 'headerLines' && plainObject(config) && config.type === form.type) {
        if (text === hookFieldText(spec, config[spec.key])) continue;
        if (text.trim() === '') { hook[spec.key] = {}; continue; }
      }
      const r = hookFieldValue(spec, text);
      if (!r.ok) return { ok: false, error: r.error, key: spec.key };
      if (r.value !== undefined) hook[spec.key] = r.value;
    }
    return { ok: true, hook };
  }
  /*
   * The Hooks dialog's list from hooksInfo(): { notices, groups: [{ event, summary, matchers: [{ matcher, rows }],
   * hasMatchers }], empty, hint, canEdit }, the groups in the order of the events, each hook as
   * { row, text, badge, disabled }, `badge` its source with its type and matcher as the panel writes them.
   */
  function hooksView(info) {
    const d = info && typeof info === 'object' ? info : {};
    const hooks = (Array.isArray(d.hooks) ? d.hooks : []).filter((h) => h && typeof h.event === 'string');
    const events = Array.isArray(d.events) ? d.events : [];
    const order = [...events.map((e) => e.name), ...hooks.map((h) => h.event)].filter((x, i, a) => a.indexOf(x) === i);
    const meta = new Map(events.map((e) => [e.name, e]));
    const groups = order.map((event) => {
      const rows = hooks.filter((h) => h.event === event);
      if (!rows.length) return null;
      const byMatcher = new Map();
      for (const h of rows) { const k = h.matcher || ''; if (!byMatcher.has(k)) byMatcher.set(k, []); byMatcher.get(k).push(h); }
      const m = meta.get(event) || {};
      const hasMatchers = typeof m.supportsMatcher === 'boolean' ? m.supportsMatcher : [...byMatcher.keys()].some((k) => k !== '');
      const matchers = [...byMatcher].map(([matcher, list]) => ({ matcher, rows: list.map((h) => {
        const type = HOOK_TYPES.find((x) => x.value === h.type);
        const badge = [bidiSafe(h.sourceBadge || h.source), h.type !== 'command' ? (type ? type.label : bidiSafe(h.type)) : '', hasMatchers ? `Matcher: ${bidiSafe(matcher || '(all)')}` : ''].filter(Boolean).join(' \u00b7 ');
        return { row: h, text: bidiSafe(h.displayText || h.commandText || ''), badge, disabled: h.disabled === true };
      }) }));
      return { event: bidiSafe(event), summary: typeof m.summary === 'string' ? bidiSafe(m.summary) : '', matchers, hasMatchers };
    }).filter(Boolean);
    const canEdit = d.canEdit === true;
    const policy = d.policy && typeof d.policy === 'object' ? d.policy : {};
    const locked = policy.disabledByPolicy || policy.managedOnly || policy.pluginOnly;
    return { notices: (Array.isArray(d.notices) ? d.notices : []).filter((n) => typeof n === 'string' && n).map(bidiSafe), groups, canEdit,
      empty: !hooks.length && !locked && !policy.allDisabled,
      /* The panel's new look says how to change hooks only where they cannot be changed here. */
      hint: !canEdit && !locked && (hooks.length > 0 || policy.allDisabled === true) ? 'To add or modify hooks, edit settings.json directly or ask Claude.' : '' };
  }

  /* ---------- /tags, as Claude Code's panel's "Choose a tag for this session" has it ---------- */

  /* The most tags a session keeps, and the values a key shows before See all. */
  const TAGS_MAX = 5;
  const TAG_VALUES_SHOWN = 3;
  const TAG_WORDS = Object.freeze({
    loadFailed: 'Couldn’t load the tags.', someFailed: 'Some tags couldn’t be loaded.', setFailed: 'Couldn’t change the tags. Choose again.',
    moreValues: 'There are more values. Search to find them.', moreMatches: 'There are more matches. Type more to narrow them down.',
    full: `A session can have up to ${TAGS_MAX} tags. Clear one to add another.`,
    none: 'Your organization’s tags don’t have any values yet. If you expected some, ask your admin.',
  });
  /* A tag key's name as the panel writes it: underscores as spaces and a capital first letter, unless another key of
     `names` would read the same, when it keeps its own. */
  function tagKeyName(name, names) {
    const shown = (n) => { const t = String(n || '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
    const s = shown(name);
    return (Array.isArray(names) ? names : []).some((o) => o !== name && shown(o) === s) ? String(name || '') : s;
  }
  /* The session's tags as set_spend_tags takes them: "<key id>:<value id>" each, sorted, joined by commas; '' for none. */
  function tagWire(picks) {
    return (Array.isArray(picks) ? picks : []).map((p) => `${p.key_id}:${p.value_id}`).sort().join(',');
  }
  /*
   * What the Tags dialog shows of get_spend_tags' answer `d` ({ keys, picks, can_clear, refusal, some_failed }) and
   * the page's state `s` ({ query, search: { query, answer } | null, searchFailed, picks: the ones being set or null,
   * expanded: key ids shown whole, setFailed }): { refusal, picks, full, keys: [{ id, title, values: [{ id, value,
   * picked }], see, clear, more }], line, empty, canClear, failed }, `line` the one line the dialog says, `failed` the
   * words of a failure that offers Try again.
   */
  function tagsView(d, s) {
    const a = d && typeof d === 'object' ? d : {};
    const st = s || {};
    const keysOf = (x) => (Array.isArray(x && x.keys) ? x.keys : []).filter((k) => k && typeof k.key_id === 'string');
    const valuesOf = (k) => (Array.isArray(k.values) ? k.values : []).filter((v) => v && typeof v.value_id === 'string');
    const picks = (Array.isArray(st.picks) ? st.picks : Array.isArray(a.picks) ? a.picks : []).filter((p) => p && typeof p.key_id === 'string');
    const all = keysOf(a);
    const names = [...all.map((k) => k.name), ...picks.map((p) => p.key_name)];
    const full = picks.length >= TAGS_MAX;
    const base = all.filter((k) => !full || picks.some((p) => p.key_id === k.key_id));
    const q = String(st.query || '');
    const searching = q !== '';
    const answered = searching && st.search && st.search.answer ? st.search : null;
    const shown = (answered ? [...keysOf(answered.answer), ...base.filter((k) => k.searchable === false).map((k) => ({ ...k, values: [] }))] : base)
      .filter((k) => valuesOf(k).length > 0 || k.more_values === true || picks.some((p) => p.key_id === k.key_id));
    const empty = shown.every((k) => valuesOf(k).length === 0 && k.more_values !== true);
    const someFailed = (searching ? answered && answered.answer && answered.answer.some_failed : a.some_failed) === true;
    const refusal = typeof a.refusal === 'string' && a.refusal ? a.refusal : '';
    const failedNow = !!st.searchFailed || someFailed;
    const failed = failedNow ? refusal || (empty ? TAG_WORDS.loadFailed : TAG_WORDS.someFailed) : '';
    const pending = searching && (!answered || answered.query !== q) && !st.searchFailed;
    const keys = shown.map((k) => {
      const picked = picks.find((p) => p.key_id === k.key_id);
      const values = valuesOf(k);
      const whole = !!answered || (Array.isArray(st.expanded) && st.expanded.includes(k.key_id));
      const list = whole ? values : values.filter((v, i) => i < TAG_VALUES_SHOWN || (picked && v.value_id === picked.value_id));
      const truncated = list.length < values.length;
      const title = tagKeyName(k.name, names);
      return { id: k.key_id, title, values: list.map((v) => ({ id: v.value_id, value: String(v.value || ''), picked: !!picked && picked.value_id === v.value_id })),
        see: truncated ? (k.more_values === true ? 'See more' : 'See all') : '', clear: picked && k.required !== true ? `Clear ${title}` : '',
        more: k.more_values === true && !truncated ? (answered ? TAG_WORDS.moreMatches : TAG_WORDS.moreValues) : '' };
    });
    const nothing = searching ? `No tags match “${(answered && answered.query) || q}”.` : TAG_WORDS.none;
    const line = st.setFailed ? TAG_WORDS.setFailed : failed ? '' : pending ? 'Searching…' : empty ? nothing : full ? TAG_WORDS.full : '';
    return { refusal, picks, full, keys: empty ? [] : keys, line, empty, canClear: empty && a.can_clear === true, failed };
  }

  /* ---------- /output-style, as Claude Code's panel's Output styles menu and Build a custom style have them ---------- */

  const STYLE_WORDS = Object.freeze({
    steps: ['name', 'description', 'instructions', 'save'],
    name: { label: 'Name', placeholder: 'Diagrams first', help: 'Shows in the Output styles menu and becomes the file name', empty: 'Enter a name',
      taken: (n) => `${n} is already a style name. Choose another.`, characters: 'A name can\'t contain / \\ : * ? " < > | or ---' },
    description: { label: 'Description', placeholder: 'Lead every explanation with a diagram', help: 'Optional. One line about what the style does', fence: 'A description can\'t contain ---' },
    instructions: { label: 'Instructions', placeholder: 'When explaining code, architecture, or data flow, start with a diagram, then explain in prose.',
      help: 'Added to Claude\'s system prompt whenever this style is active', empty: 'Enter the instructions', keep: 'Include the coding instructions',
      keepHelp: 'Keeps the default coding instructions alongside your style. Turn off for styles that are not about writing code.' },
    save: { label: 'Save to', project: ['Project', 'This project only'], user: ['User', 'All your projects'], switchNow: 'Switch to this style now',
      exists: (f) => `A style file named ${f} already exists here.`, failed: (m) => `Couldn't save the style. ${m}`,
      savedWithoutReload: 'Saved. The style will appear in the Output styles menu in new sessions.' },
  });
  /* Why `name` cannot name a new style, as the panel's form judges it: 'empty', 'characters', 'taken' (one of
     `existing`, whatever its case), or ''. */
  function newStyleProblem(name, existing) {
    const n = String(name || '').trim();
    if (!n) return 'empty';
    if (/[\\/:*?"<>|]/.test(n) || /[\u0000-\u001f\u007f]/.test(n) || n.startsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(n) || n.includes('---')) return 'characters';
    const low = n.toLowerCase();
    return (Array.isArray(existing) ? existing : []).some((s) => String(s).toLowerCase() === low) ? 'taken' : '';
  }
  /* A style's name in the menu: "Default" for the built-in default, when no other style reads so. */
  function styleShown(name, list) {
    return name === 'default' && !(Array.isArray(list) ? list : []).some((o) => o !== name && String(o).toLowerCase() === 'default') ? 'Default' : bidiSafe(name);
  }
  /* The rows of the Output styles menu the keys go through: each style of `styles`, then Build a custom style; none
     while the styles are not read yet. A row is { kind: 'style', name } or { kind: 'build' }. */
  function styleRows(styles) {
    return Array.isArray(styles) ? [...styles.map((name) => ({ kind: 'style', name })), { kind: 'build' }] : [];
  }
  const sameStyleRow = (a, b) => (!a || !b ? a === b : a.kind === b.kind && (a.kind === 'build' || a.name === b.name));
  /* Which of `rows` key `key` moves the highlight to from row `lit`: Down and Up one row, wrapping from the last to the
     first and back, Home and End to the first and the last; null for a key that moves nothing, or with no rows. With no
     row highlighted, Down goes to the first and Up to the last. */
  function styleStep(rows, lit, key) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return null;
    const at = list.findIndex((r) => sameStyleRow(r, lit));
    if (key === 'ArrowDown') return list[at < list.length - 1 ? at + 1 : 0];
    if (key === 'ArrowUp') return list[at > 0 ? at - 1 : list.length - 1];
    if (key === 'Home') return list[0];
    if (key === 'End') return list[list.length - 1];
    return null;
  }

  /* ---------- Plugins: Update, Configure options, and turning off one the team turns on ---------- */

  /* What the panel says after Update when nothing was installed: updatePlugin()'s answer `r` for plugin `name`. */
  function updateNote(name, r) {
    const x = r || {};
    if (x.updateOutcome === 'skipped') {
      if (x.skippedBecause === 'pinned') return `${name} was not updated because the plugins that use it limit which version it can have.`;
      if (x.skippedBecause === 'version_unreadable') return `${name} was not updated because its marketplace's version file couldn't be used.`;
      if (x.skippedBecause === 'claude_code_version') return `${name} was not updated because the marketplace's version needs another version of Claude Code.`;
      return `${name} was not updated.`;
    }
    if (x.refreshFailed === true) return `${name} may already be at the latest version; the marketplace couldn't be checked.`;
    if (x.tagListingFailed === true) return `${name} may already be at the latest version; its released versions couldn't be checked.`;
    return `No newer version of ${name} was found.`;
  }
  /* The panel's question before turning off plugin `id`, which the team's .claude/settings.json turns on: Disable for
     me (local) or for everyone (project). */
  function teamDisableAsk(id) {
    return { title: 'This plugin is turned on for your whole team.',
      message: "It's turned on in .claude/settings.json, which your team shares, so turning it off there turns it off for everyone who uses this project.",
      detail: [pluginName(id)], buttons: [{ label: 'Disable for me', scope: 'local', primary: true }, { label: 'Disable for everyone', scope: 'project', primary: false }] };
  }
  /* The fields of a plugin's options form, from `claude plugin configure --json` (`state`: { schema, configured,
     unconfigured, inputs, choices }), as the panel's form has them: each key's label, its value now, whether it is
     required, secret, a switch, its choices and its description, and whether its value is kept unless retyped. */
  function optionFields(state) {
    const s = state && typeof state === 'object' ? state : {};
    const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
    const schema = s.schema && typeof s.schema === 'object' ? s.schema : {};
    const configured = Array.isArray(s.configured) ? s.configured : [];
    return Object.keys(schema).map((key) => {
      const spec = own(schema, key) || {};
      const choices = Array.isArray(own(s.choices, key)) ? own(s.choices, key).map(String) : null;
      const value = own(s.inputs, key) == null ? '' : String(own(s.inputs, key));
      const kept = configured.includes(key) && !choices && value === '';
      const secret = spec.sensitive === true;
      return { key, label: bidiSafe(spec.title || key), value, required: spec.required === true && !kept, secret, kept,
        check: spec.type === 'boolean' && !secret && /^(true|false)$/.test(value), choices, description: bidiSafe(spec.description || ''),
        unconfigured: Array.isArray(s.unconfigured) && s.unconfigured.includes(key) };
    });
  }

  const TITLES = Object.freeze({ status: 'Status', sandbox: 'Sandbox', plugins: 'Plugins', rewind: 'Rewind to before\u2026',
    hooks: 'Hooks', permissions: 'Permission rules', memory: 'Memory', usage: 'Account and usage', feedback: 'Feedback',
    tags: 'Choose a tag for this session',
    /* /output-style opens the Output styles menu over the message box; its dialog is the menu's Build a custom style. */
    outputStyle: 'Build a custom style' });
  /* The MCP servers dialog's, which is the Status dialog's page of its MCP servers. */
  const MCP_LOADING = 'Loading MCP servers…';
  const MCP_FAILED = 'Couldn’t load servers:';
  const LOADING = Object.freeze({ status: 'Loading status…', sandbox: 'Loading…', plugins: 'Loading plugins…',
    hooks: 'Waiting for settings from Claude Code…', permissions: 'Loading permission rules…', memory: 'Loading…', usage: 'Loading usage data\u2026',
    tags: 'Loading tags…',
    outputStyle: 'Loading output styles…' });
  /* The dialogs whose loading text the panel's new look puts after its turning ring (data-working,
     media/claude-look.css); its tags dialog shows Loading tags… without one. */
  const RINGED = new Set(['status', 'sandbox', 'plugins', 'hooks', 'permissions', 'memory']);
  /* The dialogs whose loading words the panel's new look centres in the dialog, 16px above and under them (cl-loading),
     and the one that writes them in the quiet ink (cl-loading-quiet). */
  const CENTRED_LOADING = new Set(['sandbox', 'memory']);
  const QUIET_LOADING = new Set(['status']);
  /* The loading text a dialog shows: what it marks as working other than a button or a mark (a switch's label, the
     place of a check mark), and Account and usage's Loading usage data…. */
  const LOADING_LINE = ':not(button, span)[data-working], .cl-usage-loading';
  /*
   * Each dialog the page puts over itself (a .cl-cover's [aria-modal] box) watched as the panel's new look watches its
   * dialogs: each time its size changes with no loading words in it (LOADING_LINE), the height it has is kept as its
   * --cl-settled-height and it is marked settled (data-settled). While it loads again it is kept at least that high,
   * and a dialog not settled yet shows its loading text 0.2s late, so a dialog whose data arrives sooner never shows it
   * (media/claude-look.css). Null where `win` cannot watch sizes.
   */
  function settleDialogs(doc, win) {
    const RO = win && win.ResizeObserver, MO = win && win.MutationObserver;
    if (!doc || !doc.body || typeof RO !== 'function' || typeof MO !== 'function' || typeof win.getComputedStyle !== 'function') return null;
    const sizes = new RO((entries) => {
      for (const { target } of entries) {
        if (target.isConnected === false || target.querySelector(LOADING_LINE)) continue;
        target.style.setProperty('--cl-settled-height', win.getComputedStyle(target).height);
        target.setAttribute('data-settled', '');
      }
    });
    const boxes = (n) => (n && n.nodeType === 1 && typeof n.matches === 'function' && n.matches('.cl-cover')
      ? [...n.children].filter((c) => typeof c.getAttribute === 'function' && c.getAttribute('aria-modal') === 'true') : []);
    const covers = new MO((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) for (const b of boxes(n)) sizes.observe(b);
        for (const n of r.removedNodes) for (const b of boxes(n)) sizes.unobserve(b);
      }
    });
    covers.observe(doc.body, { childList: true });
    for (const n of doc.body.children) for (const b of boxes(n)) sizes.observe(b);
    return { stop() { covers.disconnect(); sizes.disconnect(); } };
  }
  const FAILED = Object.freeze({ status: 'Couldn’t load status:', sandbox: 'Couldn’t load the sandbox settings:', plugins: 'Your plugins and marketplaces couldn’t be loaded:',
    hooks: 'Couldn’t load hooks from this session.', permissions: 'Couldn’t load permission rules from this session:', memory: '', usage: 'Couldn’t load usage data:',
    tags: TAG_WORDS.loadFailed,
    outputStyle: 'Couldn’t load the output styles:' });
  const INSTALL_CAUTION = "Plugins can run code on your computer, with access to your files and shell. Make sure you trust a plugin before installing, updating, or using it. Anthropic does not control what MCP servers, files, or other software are included in plugins and cannot verify that they will work as intended or that they won't change.";
  const INSTALL_SCOPES = Object.freeze([
    { scope: 'user', label: 'Install for you', description: 'Available in all your projects' },
    { scope: 'project', label: 'Install for this project', description: 'Shared with all collaborators' },
    { scope: 'local', label: 'Install locally', description: 'Only for you, only in this repo' },
  ]);

  /* ---------- the messages from other sessions the program holds for review ---------- */

  /* Who an "always deliver" answer covers, in the words of Claude Code's panel. */
  const heldScope = (scope) => (scope === 'mine' ? 'any program running as you on this computer' : 'any sender');
  const HELD_NOTE_CHARS = 300;
  /*
   * The card of held message `card` (a heldMessage event that canDeliver) as Claude Code's panel draws it, with `others`
   * more waiting behind it: { title, from, why, text, note, buttons: [{ choice, label, declines }], footer }. The
   * "always" answers are there when the program says what they would cover (`alwaysScope`). `note` says how long the
   * text is, or that part of it is not shown; none for a short whole text.
   */
  function heldView(card, others = 0) {
    const c = card && typeof card === 'object' ? card : {};
    const p = c.preview && typeof c.preview === 'object' ? c.preview : { text: '', isWhole: true, totalChars: 0 };
    const text = String(p.text || '');
    const total = Number.isFinite(p.totalChars) ? p.totalChars : text.length;
    const lines = text.split('\n').length;
    const note = p.isWhole === false
      ? `Part of this message is not shown: it is cut short, or it has hidden characters or attachments. If you deliver, Claude gets all of it (${plural(total, 'character')} of text).`
      : total <= HELD_NOTE_CHARS && !/\p{M}{3,}/u.test(text) ? '' : `${plural(lines, 'line')}, ${plural(total, 'character')}`;
    const why = c.cause === 'mode-mismatch' ? 'It was held because this session or the sender bypasses permission prompts and the other does not.'
      : c.cause === 'no-mode-asserted' ? 'It was held because this session bypasses permission prompts, and the sender did not state its permission mode.' : '';
    const buttons = [{ choice: 'drop', label: 'Deny', declines: true }, { choice: 'deliver', label: 'Deliver' }];
    if (typeof c.alwaysScope === 'string') {
      buttons.push({ choice: 'always-in-session', label: `Always deliver in this session, from ${heldScope(c.alwaysScope)}…` },
        { choice: 'always-on-computer', label: 'Always deliver in every session on this computer, from any sender…' });
    }
    return {
      title: `Held message from another session${others > 0 ? ` (${others} more waiting)` : ''}`,
      from: `From ${String(c.sender || 'an unidentified session')}${Number.isInteger(c.verifiedPid) ? ` [verified pid ${c.verifiedPid}]` : ''}`,
      why, text, note, buttons,
      footer: 'To deliver messages from any sender without review by default, set "crossSessionInbound" to "accept". Claude may then act on messages before you have read them.',
    };
  }
  /* The line above the message box while "always deliver" is on ({ scope, paused }), as Claude Code's panel words it. */
  function alwaysLine(a) {
    if (!a || !a.scope) return '';
    return a.paused ? 'Always deliver is paused because this session now runs commands without asking. When it asks before acting again, messages will be delivered without review.'
      : `Always deliver is on for this session, for messages from ${heldScope(a.scope)}.`;
  }
  /* An answer that leaves the card: all but going back and another message held while choosing. */
  const heldLeaves = (result) => result !== 'went-back' && result !== 'more-held';

  /* ---------- an MCP server's form and link ---------- */

  const MCP_INPUT_TYPES = Object.freeze({ email: 'email', uri: 'url', date: 'date', 'date-time': 'datetime-local' });
  const MCP_MAX_DATES = Object.freeze({ date: '9999-12-31', 'date-time': '9999-12-31T23:59' });
  /* A field's choices, [{ value, label }], from oneOf, anyOf or enum (with enumNames); null when it has none. */
  function mcpChoices(f) {
    const one = f && (Array.isArray(f.oneOf) ? f.oneOf : Array.isArray(f.anyOf) ? f.anyOf : null);
    if (one) return one.filter((o) => o && typeof o.const === 'string').map((o) => ({ value: o.const, label: typeof o.title === 'string' ? o.title : o.const }));
    if (f && Array.isArray(f.enum)) return f.enum.filter((v) => typeof v === 'string').map((v, i) => ({ value: v, label: Array.isArray(f.enumNames) && typeof f.enumNames[i] === 'string' ? f.enumNames[i] : v }));
    return null;
  }
  /*
   * The fields of an MCP server's form (`schema` { properties, required }) as Claude Code's panel lays them out, one for
   * each property in its order, named by its place: { key, name, label, kind, required, choices, inputType, hint, value,
   * values, min, max, minLength, maxLength, minItems, maxItems, step }. `kind` is 'check' for a boolean, 'checks' for a
   * list of choices, 'select' for one choice, else 'input' (`inputType` number, email, url, date, datetime-local or text).
   */
  function mcpFields(schema) {
    const props = schema && schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    const required = schema && Array.isArray(schema.required) ? schema.required : [];
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    return Object.entries(props).map(([key, raw], i) => {
      const f = raw && typeof raw === 'object' ? raw : {};
      const str = (v) => (typeof v === 'string' ? v : undefined);
      const base = { key, name: String(i), label: str(f.title) || key, required: required.includes(key), hint: str(f.description) || '', type: str(f.type) || '' };
      if (f.type === 'boolean') return { ...base, kind: 'check', value: f.default === true, hasDefault: f.default !== undefined };
      if (f.type === 'array') {
        return { ...base, kind: 'checks', choices: mcpChoices(f.items) || [], values: Array.isArray(f.default) ? f.default.filter((v) => typeof v === 'string') : [],
          minItems: num(f.minItems) || 0, maxItems: num(f.maxItems), hasDefault: f.default !== undefined };
      }
      const choices = mcpChoices(f);
      const number = f.type === 'number' || f.type === 'integer';
      const value = typeof f.default === 'number' ? String(f.default) : typeof f.default === 'string' ? f.default : '';
      if (choices) return { ...base, kind: 'select', choices, value };
      return { ...base, kind: 'input', inputType: number ? 'number' : MCP_INPUT_TYPES[f.format] || 'text', format: str(f.format) || '', value,
        step: f.type === 'integer' || f.format === 'date' ? '1' : 'any', minLength: num(f.minLength), maxLength: num(f.maxLength),
        min: num(f.minimum) !== undefined ? num(f.minimum) : f.type === 'integer' ? Number.MIN_SAFE_INTEGER : undefined, max: MCP_MAX_DATES[f.format] || num(f.maximum) };
    });
  }
  /* The form's content as the server takes it, from `fields` (mcpFields()) and `got(name)`, the values the form gives
     for a field's name (FormData.getAll): a check that is ticked, required or has a default; the ticked choices of a
     list that has some, is required or has a default (and no minimum); each other field filled in, a number as one and a
     date and time as an ISO string. */
  function mcpContent(fields, got) {
    const out = {};
    for (const f of fields) {
      const vals = (got(f.name) || []).map(String);
      if (f.kind === 'check') { if (vals.length || f.required || f.hasDefault) out[f.key] = vals.length > 0; continue; }
      if (f.kind === 'checks') { if (vals.length || f.required || (f.hasDefault && !f.minItems)) out[f.key] = vals; continue; }
      const v = vals[0] || '';
      if (v === '') continue;
      out[f.key] = f.kind === 'select' ? v : f.type === 'number' || f.type === 'integer' ? Number(v) : f.format === 'date-time' ? new Date(v).toISOString() : v;
    }
    return out;
  }
  /* A link an MCP server asks to open, in the pieces Claude Code's panel shows: the scheme, the host in strong type and
     the rest; `imitates` for a host with an internationalised name, which may imitate another site's. */
  function linkParts(link) {
    const [scheme = '', , host = '', ...rest] = String(link || '').split('/');
    return { scheme: `${scheme}//`, host, rest: `/${rest.join('/')}`, imitates: host.includes('xn--') };
  }
  /* The buttons of an MCP server's row in the Status dialog, by its status, as Claude Code's MCP servers dialog has them:
     [{ action: 'reconnect' | 'disable' | 'enable', label, busyLabel, primary }]. */
  function mcpActions(status) {
    const reconnect = { action: 'reconnect', label: 'Reconnect', busyLabel: 'Reconnecting…' };
    const disable = { action: 'disable', label: 'Disable', busyLabel: 'Disabling…' };
    if (status === 'connected') return [reconnect, disable];
    if (status === 'failed') return [{ ...reconnect, primary: true }, disable];
    if (status === 'needs-auth') return [disable];
    if (status === 'disabled') return [{ action: 'enable', label: 'Enable', busyLabel: 'Enabling…', primary: true }];
    return [];
  }

  /* ---------- the MCP servers dialog's Add server ---------- */

  const MCP_DOCS = 'https://code.claude.com/docs/en/mcp';
  /* The form's choices, in the words of Claude Code's panel. */
  const MCP_TRANSPORTS = Object.freeze([
    { value: 'stdio', label: 'stdio', description: 'Runs a command on your machine' },
    { value: 'http', label: 'HTTP', description: 'Connects to a server by URL' },
    { value: 'sse', label: 'SSE', description: 'Older remote protocol; prefer HTTP' },
  ]);
  const MCP_SCOPES = Object.freeze([
    { value: 'local', label: 'Local', description: 'Private to you in this project' },
    { value: 'user', label: 'User', description: 'Available in all your projects' },
    { value: 'project', label: 'Project', description: 'Shared via .mcp.json in this project' },
  ]);
  const MCP_PROJECT_NOTE = 'Saved to .mcp.json in this conversation\u2019s folder and shared with everyone who opens it.';
  /* A command line's words, a pair of quotes keeping the spaces of one. */
  function commandWords(text) {
    const out = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    for (let m = re.exec(String(text || '')); m; m = re.exec(String(text || ''))) out.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
    return out;
  }
  /*
   * What the Add server form `f` adds, checked as the panel's form checks it: { server: { name, scope, config } }, or
   * { problem, error } for the first field that is not right, `problem` that field's key. The command's first word is
   * the command, the others go before the arguments, which are one per line; the environment variables are KEY=value
   * lines and the headers "Header-Name: value" lines.
   */
  function mcpAddOf(f) {
    const v = f && typeof f === 'object' ? f : {};
    const s = (x) => (typeof x === 'string' ? x : '');
    const name = s(v.name).trim();
    if (!name) return { problem: 'mcp-name', error: 'Server name is required.' };
    if (/[^a-zA-Z0-9_-]/.test(name)) return { problem: 'mcp-name', error: `Invalid name ${name}. Names can only contain letters, numbers, hyphens, and underscores.` };
    const scope = MCP_SCOPES.some((x) => x.value === v.scope) ? v.scope : 'local';
    const transport = MCP_TRANSPORTS.some((x) => x.value === v.transport) ? v.transport : 'stdio';
    const rows = (text) => s(text).split('\n').map((l) => l.trim());
    if (transport === 'stdio') {
      const [command, ...rest] = commandWords(v.command);
      if (!command) return { problem: 'mcp-command', error: 'Command is required.' };
      const env = [];
      const lines = rows(v.env);
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i]) continue;
        const at = lines[i].indexOf('=');
        const key = at >= 0 ? lines[i].slice(0, at).trim() : '';
        if (!key) return { problem: 'mcp-env', error: `Environment variables must be KEY=value (line ${i + 1}).` };
        env.push(`${key}=${lines[i].slice(at + 1).trim()}`);
      }
      return { server: { name, scope, config: { transport, command, args: [...rest, ...rows(v.args).filter(Boolean)], env } } };
    }
    const url = s(v.url).trim();
    if (!url) return { problem: 'mcp-url', error: 'URL is required.' };
    const headers = [];
    const lines = rows(v.headers);
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      if (lines[i].indexOf(':') <= 0) return { problem: 'mcp-headers', error: `Headers must be "Header-Name: value" (line ${i + 1}).` };
      headers.push(lines[i]);
    }
    return { server: { name, scope, config: { transport, url, headers } } };
  }

  /* ---------- the MCP servers dialog's list and a server's page ---------- */

  /* The scopes in the order the panel's list has them; the others come after them as they come. */
  const MCP_SCOPE_ORDER = Object.freeze(['project', 'local', 'user', 'claudeai', 'managed', 'enterprise']);
  const MCP_SCOPE_LABELS = Object.freeze({ project: 'Project', local: 'Local', user: 'User', claudeai: 'claude.ai', managed: 'Managed', enterprise: 'Enterprise' });
  const mcpScopeLabel = (key) => MCP_SCOPE_LABELS[key] || `${String(key).charAt(0).toUpperCase()}${String(key).slice(1)}`;
  /* The marks the panel's status badge puts before the state; one not connected yet has the mark of a disabled one. */
  const MCP_MARKS = Object.freeze({ connected: '✓', failed: '✗', 'needs-auth': '⚠', pending: '◐', disabled: '○', unused: '○' });
  /* The scopes a server is removed from with Remove. */
  const MCP_REMOVABLE = Object.freeze(['local', 'user', 'project']);
  /* How often the dialog reads the servers again while one connects or a sign-in waits for the browser, and at most how
     many times while one connects. */
  const MCP_POLL_MS = 2000;
  const MCP_PENDING_READS = 30;
  const CONNECTOR_PREFIX = 'claude.ai ';
  /* A server's name as the list shows it: a claude.ai connector's without the "claude.ai " before it. */
  const mcpShownName = (s) => { const n = String((s && s.name) || ''); return s && s.scope === 'claudeai' && n.startsWith(CONNECTOR_PREFIX) ? n.slice(CONNECTOR_PREFIX.length) : n; };
  /* A server never connected that waits to be signed in to or turned on, which the list folds under Show unused. */
  const mcpUnused = (s) => !!s && s.neverConnected === true && (s.status === 'needs-auth' || s.status === 'disabled');
  /* The state its badge shows: Not connected for one of those that waits to be signed in to. */
  const mcpState = (s) => (s.status === 'needs-auth' && mcpUnused(s) ? 'unused' : String(s.status || ''));
  /* Whether it signs in from its page: a remote server that waits for it or sends no Authorization header of its own,
     or a claude.ai connector. */
  function mcpSignsIn(s) {
    if (s.transport === 'sse' || s.transport === 'http') return s.status === 'needs-auth' || s.authHeader !== true;
    return s.transport === 'claudeai-proxy';
  }
  /* The servers of the dialog's data, each with its tools as a list. */
  const mcpServersIn = (d) => (d && Array.isArray(d.mcpServers) ? d.mcpServers : []).filter((m) => m && typeof m.name === 'string' && m.name)
    .map((m) => ({ ...m, tools: Array.isArray(m.tools) ? m.tools.filter((t) => t && typeof t.name === 'string') : [] }));
  /*
   * The list as the panel's dialog draws it: [{ key, label, title, rows, folded }], a group for each scope (a plugin's
   * servers under Plugin) in MCP_SCOPE_ORDER, each by name, only the servers whose shown name has `filter` in it or
   * whose name starts with it. With no filter and more than one unused server among them all, a group's unused ones are
   * its `folded`, under Show unused. `label` is the group's name with the number of its `rows` beside it.
   */
  function mcpGroups(servers, filter = '') {
    const list = Array.isArray(servers) ? servers : [];
    const by = new Map();
    for (const s of list) {
      const key = s.source === 'plugin' ? 'plugin' : s.scope || 'other';
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(s);
    }
    for (const g of by.values()) g.sort((a, b) => a.name.localeCompare(b.name));
    const keys = [...MCP_SCOPE_ORDER.filter((k) => by.has(k)), ...[...by.keys()].filter((k) => !MCP_SCOPE_ORDER.includes(k))];
    const f = String(filter || '').trim().toLowerCase();
    const fold = !f && list.filter(mcpUnused).length > 1;
    const out = [];
    for (const key of keys) {
      const matching = by.get(key).filter((s) => !f || mcpShownName(s).toLowerCase().includes(f) || s.name.toLowerCase().startsWith(f));
      if (!matching.length) continue;
      const folded = fold ? matching.filter(mcpUnused) : [];
      const rows = matching.filter((s) => !folded.includes(s));
      const title = mcpScopeLabel(key);
      out.push({ key, title, label: `${title}${rows.length ? ` (${rows.length})` : ''}`, rows, folded });
    }
    return out;
  }
  /* What a server's page says of it under its name, as the panel's does: [{ label, value, note, code }], where it comes
     from (a plugin, claude.ai, the organization) or its scope, and the address of a remote one. */
  function mcpFacts(s) {
    const out = [];
    const source = s.source === 'plugin' ? 'Comes with a plugin' : s.scope === 'claudeai' ? 'Connector on claude.ai'
      : s.scope === 'managed' || s.scope === 'enterprise' ? 'Managed by your organization' : '';
    const scope = MCP_SCOPES.find((x) => x.value === s.scope);
    if (source) out.push({ label: 'Source', value: source });
    else if (scope) out.push({ label: 'Scope', value: scope.label, note: scope.description });
    if (s.urlHost) out.push({ label: 'Address', value: String(s.urlHost), code: true });
    return out;
  }
  /* A server's error as its page shows it: without markup, its first line, at most 200 characters. */
  function mcpErrorLine(error) {
    let t = String(error || '');
    for (let was = ''; was !== t;) { was = t; t = t.replace(/<[^>]+>/g, ''); }
    const first = t.split('\n')[0];
    return first.length > 200 ? `${first.slice(0, 200)}…` : first;
  }
  /*
   * The buttons of server `s`'s page in the panel's order: [{ action, label, busyLabel, primary, removes, disabled }],
   * action 'reconnect', 'signIn', 'signOut', 'disable' or 'enable'. `can` is what the host does ({ actions, auth }) and
   * `signingIn` whether the server's sign-in waits for the browser; while one connects, Reconnect and Sign out wait.
   */
  function mcpServerActions(s, { can = {}, signingIn = false } = {}) {
    const out = [];
    const connecting = s.status === 'pending' && !signingIn;
    const reconnect = { action: 'reconnect', label: 'Reconnect', busyLabel: 'Reconnecting…' };
    const signIn = { action: 'signIn', label: 'Sign in', busyLabel: 'Signing in…' };
    if (s.status === 'connected' || connecting) {
      if (can.actions) out.push({ ...reconnect, ...(connecting ? { disabled: true } : {}) });
      if (can.auth && mcpSignsIn(s) && s.transport !== 'claudeai-proxy') out.push({ action: 'signOut', label: 'Sign out', busyLabel: 'Signing out…', removes: true, ...(connecting ? { disabled: true } : {}) });
    }
    if (s.status === 'needs-auth' && !signingIn) {
      if (can.auth && mcpSignsIn(s)) out.push({ ...signIn, primary: true });
      if (can.actions && s.transport === 'claudeai-proxy') out.push({ ...reconnect, label: 'Check connection' });
    }
    if (s.status === 'failed' && !signingIn) {
      if (can.actions) out.push({ ...reconnect, primary: true });
      if (can.auth && mcpSignsIn(s)) out.push(signIn);
    }
    if (can.actions && (s.status === 'connected' || connecting || ((s.status === 'needs-auth' || s.status === 'failed') && !signingIn))) out.push({ action: 'disable', label: 'Disable', busyLabel: 'Disabling…' });
    if (can.actions && s.status === 'disabled') out.push({ action: 'enable', label: 'Enable', busyLabel: 'Enabling…', primary: true });
    return out;
  }

  /* ---------- Account and usage, in the words and figures of Claude Code's panel ---------- */

  /* A span of time as the panel writes it: 0s, 42s, 3m 5s, 1h 2m 3s, 2d 4h 5m. */
  function durationText(ms) {
    const e = Number(ms) || 0;
    if (e < 60000) {
      if (e <= 0) return '0s';
      if (e < 1) return `${(e / 1000).toFixed(1)}s`;
      return `${Math.floor(e / 1000)}s`;
    }
    let d = Math.floor(e / 86400000), h = Math.floor((e % 86400000) / 3600000), m = Math.floor((e % 3600000) / 60000), sec = Math.round((e % 60000) / 1000);
    if (sec === 60) { sec = 0; m++; }
    if (m === 60) { m = 0; h++; }
    if (h === 24) { h = 0; d++; }
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${sec}s`;
    if (m > 0) return `${m}m ${sec}s`;
    return `${sec}s`;
  }
  /* An amount in dollars: two decimals over half a dollar, else `digits`. */
  function costText(usd, digits = 4) {
    const v = Number(usd) || 0;
    return `$${v > 0.5 ? (Math.round(v * 100) / 100).toFixed(2) : v.toFixed(digits)}`;
  }
  /* A count as the panel shortens it: 950, 1.2k, 3.4m. */
  function countText(n) {
    const t = Number(n);
    if (Number.isInteger(t) && 1 / t > 0 && t < 1000) return String(t);
    if (Number.isInteger(t) && t >= 1000 && t < 1e14) {
      let unit = 1000;
      for (const r of 'kmbt') {
        const a = Math.floor((t * 10 + unit / 2) / unit);
        if (a < 1e4) return `${Math.floor(a / 10)}.${a % 10}${r}`;
        unit *= 1000;
      }
    }
    return Number.isFinite(t) ? t.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '0';
  }
  /* A model's tokens: "1.2k input, 340 output, 12.0k cache read, 0 cache write[, 2 web search]". */
  function tokensLine(m) {
    const x = m && typeof m === 'object' ? m : {};
    return `${countText(x.inputTokens || 0)} input, ${countText(x.outputTokens || 0)} output, ${countText(x.cacheReadInputTokens || 0)} cache read, `
      + `${countText(x.cacheCreationInputTokens || 0)} cache write${Number(x.webSearchRequests) > 0 ? `, ${countText(x.webSearchRequests)} web search` : ''}`;
  }
  /* A model as the panel's Usage by model names it: a Claude model by its family and version, with " Fast" for a fast
     one and " (1M)" for its 1M context window (global.anthropic.claude-opus-5-5[1m] is "Opus 5.5 (1M)"); any other id,
     or one with more after its date and version than the panel reads, as reported. */
  function usageModelName(id) {
    const s = String(id || '');
    const one = /\[1m\]$/i.test(s);
    const m = /(?:^|[^a-z0-9])claude-(opus|sonnet|haiku|fable)-(\d{1,2})(?:-(\d{1,2}))?((?:[-@].*)?)$/i.exec(s.replace(/\[[12]m\]$/i, ''));
    if (!m) return s;
    const rest = m[4].toLowerCase();
    if (!/^(?:-fast|-latest)?(?:-v\d{1,3}@\d{8}|[-@]\d{8})?(?:-v\d{1,3}(?::\d{1,3})?)?$/.test(rest) && !/^[-@]\d{8}-fast$/.test(rest)) return s;
    const family = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    return `${family} ${m[2]}${m[3] ? `.${m[3]}` : ''}${/-fast(?![a-z0-9])/.test(rest) ? ' Fast' : ''}${one ? ' (1M)' : ''}`;
  }
  /* The models of a session's usage under the panel's names, those of one name added up into one, in the order first
     reported. */
  function usageModels(list) {
    const by = new Map();
    for (const m of list) {
      const label = usageModelName(m.model);
      const had = by.get(label);
      if (!had) { by.set(label, { ...m, label }); continue; }
      for (const k of ['inputTokens', 'outputTokens', 'cacheReadInputTokens', 'cacheCreationInputTokens', 'webSearchRequests']) had[k] = (Number(had[k]) || 0) + (Number(m[k]) || 0);
      if (m.costUsd != null) had.costUsd = (Number(had.costUsd) || 0) + Number(m.costUsd);
    }
    return [...by.values()];
  }
  /* A plan's name: as given when it has capitals or spaces, else each word of max_5x capitalized ("Max 5x"). */
  function planName(p) {
    const v = String(p || '');
    if (/[A-Z\s]/.test(v)) return v;
    return v.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  }
  /* The Sign-in row's words for each way the engine finds a sign-in (src/engines/claude/account.js). */
  const SIGN_IN_WORDS = Object.freeze({ claudeAi: 'Claude AI', apiKey: 'API key', authToken: 'Auth token', bedrock: 'Amazon Bedrock', vertex: 'Google Vertex AI',
    foundry: 'Microsoft Foundry', none: 'Not signed in' });
  const DAY_MS = 86400000;
  /* When a usage window resets, as the panel says it: soon, at 3:00 PM, or Mon, Dec 21 at 3:00 PM (`showDay`, or more
     than a day away). */
  function resetText(at, showDay, now) {
    const t = Number(at);
    if (!(t > 0)) return '';
    const left = t - now;
    if (left < 60000) return 'soon';
    const time = new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (left < DAY_MS && !showDay) return `at ${time}`;
    const sameYear = new Date(t).getFullYear() === new Date(now).getFullYear();
    const day = new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
    return `${day} at ${time}`;
  }
  /* How long until a usage window resets, written after the reset time as in the panel's new look: the two largest of
     days, hours and minutes counted between the minutes of `now` and of `at`, those at 0 left out ("2h 10m", "3d", "1d
     4h"); '' with less than a minute left or no reset time. */
  function timeLeft(at, now) {
    const t = Number(at);
    if (!(t - now >= 60000 && t <= 8.64e15)) return '';
    const n = Math.floor(t / 60000) - Math.floor(now / 60000);
    const parts = [[Math.floor(n / 1440), 'd'], [Math.floor(n / 60) % 24, 'h'], [n % 60, 'm']];
    const first = parts.findIndex(([v]) => v > 0);
    return parts.slice(first, first + 2).filter(([v]) => v > 0).map(([v, u]) => `${v}${u}`).join(' ');
  }
  /* The two levels at which a bar of the plan's limits is marked (src/engines/claude/account.js limitsOf): near the
     warning share, and at the limit. */
  const USAGE_LEVELS = Object.freeze(['high', 'full']);
  const USAGE_NONE = 'Plan limits aren’t available for this sign-in method.';
  const USAGE_NOT_YET = 'Claude Code reports this session’s usage after its first turn.';
  const USAGE_LOADING = 'Loading usage data\u2026';
  const MANAGE_USAGE = 'https://claude.ai/settings/usage';
  /* The usage credits row of the engine's `details` (account.js creditsOf) as the dialog draws it: { label, percent,
     value, notes: [{ text, stop }], level }, `percent` is null where the row has no bar, and `level` is as for a bar;
     null for none. */
  function creditsView(c) {
    if (!c || typeof c !== 'object' || typeof c.label !== 'string' || !c.label) return null;
    const p = c.percent === undefined || c.percent === null ? NaN : Number(c.percent);
    const notes = (Array.isArray(c.notes) ? c.notes : []).filter((n) => n && typeof n.text === 'string' && n.text).slice(0, 3).map((n) => ({ text: n.text, stop: n.stop === true }));
    return { label: c.label, percent: Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : null, value: typeof c.value === 'string' ? c.value : '', notes,
      level: Number.isFinite(p) && USAGE_LEVELS.includes(c.level) ? c.level : '' };
  }
  /*
   * What the Account and usage dialog shows of the engine's `details` (src/engines/claude/account.js detailsOf), as the
   * panel lays it out: { account: [[label, value]], usage, manage }. `usage` is { kind: 'limits', bars: [{ label,
   * percent, reset, left, level }], credits } with a plan's limits or its usage credits (creditsView, null without), {
   * kind: 'session', rows, models: [{ label, cost, tokens }] } for a sign-in that pays by use, or { kind: 'none' |
   * 'notYet', text }. `manage` says to link Manage usage on claude.ai. A bar's `reset` says when it resets (resetText,
   * with the day for any window but the 5-hour one) and `left` how long until then (timeLeft), as the panel's new look
   * writes them; `level` is 'high' or 'full' when the engine gives the bar that level, '' otherwise.
   */
  function usageView(d, now) {
    const sign = d && d.signIn && typeof d.signIn === 'object' ? d.signIn : {};
    const acct = d && d.account && typeof d.account === 'object' ? d.account : {};
    const claudeAi = sign.method === 'claudeAi';
    const sub = String((d && d.subscription) || '');
    const account = [];
    if (claudeAi) {
      if (acct.email) account.push(['Email', String(acct.email)]);
      const plan = acct.subscriptionType ? String(acct.subscriptionType) : sub ? `Claude ${planName(sub)}` : '';
      if (plan) account.push(['Plan', plan]);
      const p = String(acct.subscriptionType || sub).toLowerCase();
      if (acct.organization && p !== 'pro' && p !== 'max') account.push(['Organization', String(acct.organization)]);
    } else {
      account.push(['Sign-in', SIGN_IN_WORDS[sign.method] || String(sign.label || '') || 'Not signed in']);
      if (acct.email) account.push(['Email', String(acct.email)]);
      if (acct.organization) account.push(['Organization', String(acct.organization)]);
      if (acct.subscriptionType) account.push(['Plan', planName(acct.subscriptionType)]);
    }
    const limits = d && Array.isArray(d.limits) ? d.limits.filter((l) => l && typeof l.label === 'string' && Number.isFinite(Number(l.percent))) : [];
    const f = d && d.figures && typeof d.figures === 'object' ? d.figures : null;
    const credits = creditsView(d && d.credits);
    let usage;
    if (limits.length || credits) {
      usage = { kind: 'limits', bars: limits.map((l) => {
        const reset = resetText(l.resetsAt, l.window !== 'five_hour', now);
        return { label: l.label, percent: Math.max(0, Math.min(100, Number(l.percent))), reset, left: reset ? timeLeft(l.resetsAt, now) : '',
          level: USAGE_LEVELS.includes(l.level) ? l.level : '' };
      }), credits };
    } else if (f && !claudeAi) {
      const total = Number(f.costUsd) || 0;
      const n = (v) => (Number(v) || 0).toLocaleString('en-US');
      const rows = [...(f.costUsd == null ? [] : [['Estimated cost', costText(total)]]), ['API time', durationText(f.apiMs)], ['Elapsed time', durationText(f.wallMs)],
        ['Lines changed', `${n(f.added)} added, ${n(f.removed)} removed`]];
      const models = usageModels((d && Array.isArray(d.models) ? d.models : []).filter((m) => m && typeof m.model === 'string')).map((m) => {
        const c = Number(m.costUsd);
        return { label: m.label, cost: m.costUsd == null ? '' : costText(c, total > 0.5 && (c === 0 || c >= 0.005) ? 2 : 4), tokens: tokensLine(m) };
      });
      usage = { kind: 'session', rows, models };
    } else usage = d && Number(d.at) > 0 ? { kind: 'none', text: USAGE_NONE } : { kind: 'notYet', text: USAGE_NOT_YET };
    return { account, usage, manage: claudeAi };
  }
  /* What's contributing to your limits usage?, the part of the dialog under Usage, in the panel's words. */
  const INSIGHT_TITLE = 'What\u2019s contributing to your limits usage?';
  const INSIGHT_NOTE = 'Approximate \u00b7 sessions on this machine only';
  const INSIGHT_PERIODS = Object.freeze([['day', 'Day', 'Last 24h \u00b7 shares overlap'], ['week', 'Week', 'Last 7d \u00b7 shares overlap']]);
  /* The least share a kind of use the program counts needs for its advice to show. */
  const INSIGHT_LEAST = 10;
  const INSIGHT_EMPTY = `Nothing over ${INSIGHT_LEAST}% in this period. Try the other period.`;
  const INSIGHT_USES = 'Skills, subagents, plugins, and MCP servers';
  const INSIGHT_SHARE = '% of usage';
  /* How many of the skills, subagents, plugins and MCP servers show before Show N more, once there are more than one
     over that. */
  const INSIGHT_SHOWN = 5;
  /* The advice for each kind of use the program counts, and the few words some of them have under them. */
  const INSIGHT_ADVICE = Object.freeze({ cache_miss: 'Compact before you step away', long_context: 'Start fresh when you switch tasks',
    subagent_heavy: 'Check which models your subagents use', high_parallel: 'Run fewer sessions at once', cron: 'Review sessions active over many hours',
    max_effort: 'Save max effort for hard tasks', workflow: 'Save workflows for big tasks', always_on_context: 'See what fills your context',
    large_tool_results: 'Ask for narrower reads and searches' });
  const INSIGHT_DETAILS = Object.freeze({ subagent_heavy: 'share covers whole sessions, not only subagents', cron: 'whole sessions with requests in 8 or more separate hours' });
  /* The words of the button of a fix of `acts` pieces of advice out of the `shown` the period shows, as the panel
     words it. */
  function fixWords(acts, shown) {
    if (acts < shown) return `Fix ${acts} of ${shown}`;
    return acts === 1 ? 'Fix this' : acts === 2 ? 'Fix both' : `Fix all ${acts}`;
  }
  /*
   * What's contributing to your limits usage?, as the panel's new look lists it under Usage, from the engine's
   * `details.behaviors` (src/engines/claude/account.js behaviorsOf): { day, week }, each { advice: [{ key, title, detail,
   * pct }], uses: [{ kind, name, pct }], fix }. `advice` is the program's own where it gives it, else one for each kind
   * of use the program counts at INSIGHT_LEAST percent or more, worded as the panel words it (INSIGHT_ADVICE, one with
   * no words of the panel's left out); `uses` the skills (named /<name>), subagents, plugins and MCP servers, each with
   * its kind, the largest share first. Each share is a whole percent. `fix` is the window's fix, { keys, messages,
   * label }: the keys of the advice it acts on, the messages it sends and the words of its button (fixWords), or null
   * without one. null when neither window has any advice or use, and the panel shows no such part then.
   */
  function insightsView(b) {
    if (!b || typeof b !== 'object') return null;
    const pct = (v) => Math.round(Math.max(0, Math.min(100, Number(v))));
    const ok = (x) => x && Number.isFinite(Number(x.pct));
    const windowOf = (w) => {
      const o = w && typeof w === 'object' ? w : {};
      const given = Array.isArray(o.recommendations) ? o.recommendations.filter(ok)
        : (Array.isArray(o.behaviors) ? o.behaviors : []).filter((x) => ok(x) && Number(x.pct) >= INSIGHT_LEAST)
          .map((x) => ({ key: x.key, title: INSIGHT_ADVICE[x.key] || '', detail: INSIGHT_DETAILS[x.key] || '', pct: x.pct }));
      const advice = given.filter((x) => typeof x.title === 'string' && x.title)
        .map((x) => ({ key: String(x.key || ''), title: x.title, detail: typeof x.detail === 'string' ? x.detail : '', pct: pct(x.pct) }));
      const uses = [['Skill', o.skills, '/'], ['Subagent', o.agents, ''], ['Plugin', o.plugins, ''], ['MCP', o.mcp_servers, '']]
        .flatMap(([kind, list, mark]) => (Array.isArray(list) ? list : []).filter((x) => ok(x) && typeof x.name === 'string' && x.name)
          .map((x) => ({ kind, name: `${mark}${x.name}`, share: Number(x.pct) })))
        .sort((a, c) => c.share - a.share).map(({ kind, name, share }) => ({ kind, name, pct: pct(share) }));
      const f = o.fix && typeof o.fix === 'object' ? o.fix : null;
      const messages = f && Array.isArray(f.messages) ? f.messages.filter((m) => typeof m === 'string' && m.trim()) : [];
      const keys = f && Array.isArray(f.keys) ? f.keys.filter((k) => typeof k === 'string') : [];
      return { advice, uses, fix: messages.length ? { keys, messages, label: fixWords(keys.length, advice.length) } : null };
    };
    const day = windowOf(b.day);
    const week = windowOf(b.week);
    const any = (w) => w.advice.length > 0 || w.uses.length > 0;
    return any(day) || any(week) ? { day, week } : null;
  }
  /*
   * What the dialog shows while the program's get_usage answer is awaited, as the panel's new look draws it over its
   * session list: the account, then the 5-hour and weekly windows the usage meter holds (the engine's `details.known`,
   * account.js knownLimitsOf) with Loading usage data… at the dialog's foot (`loading`), or that alone, with { kind:
   * 'loading', text }, when it holds none. With `windows` false, which the chat page's dialog passes because the
   * panel's chat dialog shows no windows, it is the account with Loading usage data… under it.
   */
  function waitingUsageView(d, now, { windows = true } = {}) {
    if (!d || typeof d !== 'object') return { account: [], usage: { kind: 'loading', text: USAGE_LOADING }, manage: false };
    const known = windows && Array.isArray(d.known) ? d.known : [];
    const v = usageView({ ...d, limits: known, credits: null }, now);
    if (known.length && v.usage.kind === 'limits') return { ...v, loading: USAGE_LOADING };
    return { ...v, usage: { kind: 'loading', text: USAGE_LOADING } };
  }

  /* What Claude Code's panel says in "Switch to bypass permissions?". */
  const BYPASS_SWITCH_TEXT = 'In bypass permissions mode, Claude Code will not ask for your approval before running potentially dangerous commands.';
  /* The answers "Switch to bypass permissions?" lists (autoMode().bypassSwitch's choices, each { id, label, mode?,
     cycledOnly? }), in its order: those only Shift+Tab reaches (`cycledOnly`) only when it was Shift+Tab (`cycled`). */
  function bypassSwitchChoices(sw, cycled) {
    const list = sw && typeof sw === 'object' && Array.isArray(sw.choices) ? sw.choices : [];
    return list.filter((c) => c && typeof c.id === 'string' && c.id && typeof c.label === 'string' && c.label && (cycled || c.cycledOnly !== true));
  }

  /* ---------- the page ---------- */

  /*
   * deps: api (postMessage), el(tag, cls, text), icon(name), tools (the row of the message box's buttons), spacer (its
   * spacer), dock, form, modelBtn, now() (the host's time), mode() (the permission mode chosen now), openLink(url), and
   * what the page opens for the commands that stand in for Claude Code's own without a dialog of this part's:
   * openTasks() the map of the session's background work (/tasks), openModels(page) the model menu, at its efforts with
   * page 'effort' (/model, /effort), and openContext() the box of what fills the context window (/context).
   */
  /* The messages /rewind lists, the last of which Edit prompt and retry takes, as the Claude Code panel picks them
     (rewind-list.js typedMessages). */
  const { typedMessages } = Rewind;

  function create(deps) {
    const { el, icon, api } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    const at = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    /* Marks `n` as working: loading text in a dialog, which the page writes after a turning ring
       (media/claude-look.css). */
    const working = (n) => { n.setAttribute('data-working', ''); return n; };
    /* Button `b` reads `rest`, or `busy` after the ring while it works, and keeps the width of its `rest` label
       (data-at-rest, media/claude-look.css), like the Permission rules buttons on the panel's new look. */
    const atRest = (b, rest, busy) => {
      if (!busy) { b.textContent = rest; return b; }
      const room = el('span', null);
      room.setAttribute('data-at-rest', rest);
      room.append(working(el('span', null, busy)));
      b.append(room);
      return b;
    };
    if (typeof window !== 'undefined') settleDialogs(document, window);
    /* The loading text of dialog `kind`, or of its MCP servers page when `mcp` is set, drawn as the panel's new
       look draws that dialog's (media/claude-look.css). */
    const loadingLine = (kind, mcp) => {
      const look = mcp ? '' : CENTRED_LOADING.has(kind) ? ' cl-loading' : QUIET_LOADING.has(kind) ? ' cl-loading-quiet' : '';
      const p = el('p', `cl-dialog-message${look}`, mcp ? MCP_LOADING : LOADING[kind]);
      return mcp || RINGED.has(kind) ? working(p) : p;
    };

    /* The session's changes, first of the header's buttons, as the Claude Code panel's new look puts its own after the
       title; on a page with no header, it goes among the message box's right-hand buttons, after the subagent filter's
       pill. */
    const headActs = deps.headActs || (typeof document !== 'undefined' && typeof document.querySelector === 'function'
      ? document.querySelector('#pageHead .page-acts') : null);
    const reviewBtn = el('button', 'cl-review');
    reviewBtn.type = 'button';
    reviewBtn.hidden = true;
    reviewBtn.addEventListener('click', () => post({ type: 'claudeReview' }));
    /* The prompt cache's clock, as the Claude Code panel's new look shows it: while the cache is warm, with the minutes it
       has left, once a reply has come in on this page (before that the panel does not trust its record); once it has
       gone cold, alone in the error colour. */
    const clock = el('span', 'cl-cache');
    clock.hidden = true;
    clock.setAttribute('role', 'status');
    const clockLeft = el('span', 'cl-cache-left');
    clockLeft.hidden = true;
    clock.append(icon('watch'), clockLeft);
    const clockTip = el('div', 'cl-cache-tip');
    clockTip.setAttribute('role', 'tooltip');
    clockTip.hidden = true;
    clock.append(clockTip);
    clock.addEventListener('mouseenter', () => { clockTip.hidden = !clockTip.textContent; });
    clock.addEventListener('mouseleave', () => { clockTip.hidden = true; });
    const below = headActs ? [clock] : [reviewBtn, clock];
    if (headActs) headActs.insertBefore(reviewBtn, headActs.childNodes[0] || null);
    /* Parts that come and go, or change width, sit at the outer end of their group, next to the spacer, so that they
       move none of the buttons that stay. The agent map's pill is the last of the left-hand parts. On the right, the
       channel picker follows the subagent filter's pill (chat-panel.js), and the changes button and the clock follow
       them. This is done as the page is built, before it is first drawn. */
    const spacer = deps.spacer && deps.spacer.parentNode ? deps.spacer : null;
    const own = (sel) => (spacer ? [...(spacer.parentNode.children || [])].find((e) => typeof e.matches === 'function' && e.matches(sel)) || null : null);
    const mapPill = own('#background');
    if (mapPill) spacer.before(mapPill);
    let lead = spacer && spacer.nextElementSibling && spacer.nextElementSibling.id === 'subBtn' ? spacer.nextElementSibling : spacer;
    const channelPick = own('.channel-pick');
    if (channelPick && lead) { lead.after(channelPick); lead = channelPick; }
    if (lead) lead.after(...below);
    else if (deps.tools) deps.tools.append(...below);

    function paintChanges(t) {
      const b = changesButton(t);
      reviewBtn.hidden = !b;
      if (!b) return;
      const parts = [];
      if (b.files) parts.push(el('span', 'cl-files', b.files));
      if (b.added) parts.push(el('span', 'n-add', b.added));
      if (b.removed) parts.push(el('span', 'n-del', b.removed));
      /* In the header, the panel's Changes mark stands in for the figures on a narrow page (claude-page-head.css). */
      if (headActs) {
        const mark = el('span', 'cl-review-mark');
        mark.setAttribute('aria-hidden', 'true');
        const stats = el('span', 'cl-review-stats');
        stats.append(...parts);
        reviewBtn.replaceChildren(mark, stats);
      } else reviewBtn.replaceChildren(...parts);
      reviewBtn.title = b.title;
      reviewBtn.setAttribute('aria-label', b.label);
      reviewBtn.setAttribute('aria-description', b.description);
    }

    let record = null;
    let cacheTimer = 0;
    let noted = false;
    /* Whether a record has come since the page opened, that is after a reply here, rather than with the page. */
    let served = false;
    /* What the model pill says the conversation runs with (paintModel's `settings`): the key of its model, effort and
       thinking, when that key last changed, and whether a model was picked since the newest reply. */
    let settingsKey = null;
    let changedAt = 0;
    let picked = false;
    /* Whether the record may not hold for the next message, as Claude Code's panel holds its cache in doubt: no reply
       yet on this page, a model picked since the newest reply, or a change of model, effort or thinking after the
       request of the newest call. Its new look then draws no clock while the cache is warm. */
    function inDoubt() {
      return !served || picked || (changedAt > 0 && !(record && Number(record.anchorAt) > changedAt));
    }
    function noteSettings(s) {
      if (!s || typeof s !== 'object') return;
      /* The model's id is compared without a "[1m]" for its context window: the program names the model it runs with it
         while a turn runs and the pill names it without it after, which is the same model and no change. */
      const key = String(s.key || '').replace(/\[1m\](?=\n|$)/i, '');
      if (settingsKey !== null && key !== settingsKey) changedAt = at();
      settingsKey = key;
      picked = s.picked === true;
    }
    function paintCache() {
      const w = cacheWindow(record, at());
      const cold = w.kind === 'cold';
      const left = w.kind === 'warm' && !inDoubt();
      clock.hidden = !cold && !left;
      /* The panel drops the clock and its words together, so a clock shown again has them only once the pointer comes
         onto it again. */
      if (clock.hidden) clockTip.hidden = true;
      clock.classList.toggle('cold', cold);
      clock.classList.toggle('compacted', cold && w.reason === 'compacted');
      clockLeft.hidden = !left;
      clockLeft.textContent = left ? `${w.minutesLeft}m` : '';
      const tip = cacheTip(w);
      const hint = cacheHint(w);
      clock.dataset.cacheWindow = w.kind;
      clock.setAttribute('aria-label', hint ? `${tip} ${hint}` : tip);
      clockTip.replaceChildren(...(tip ? [el('div', 'cl-cache-text', tip)] : []), ...(hint ? [el('div', 'cl-cache-hint', hint)] : []));
      if (clockTip.hidden === false && !tip) clockTip.hidden = true;
      paintTip();
      clearTimeout(cacheTimer);
      cacheTimer = 0;
      if (w.kind === 'warm') cacheTimer = setTimeout(paintCache, Math.min(60000, (w.msLeft % 60000) + 50));
      else if (cold && w.reason === 'expired') cacheTimer = setTimeout(paintCache, 60000);
      /* Under Node, in the tests, the clock keeps no process alive. */
      if (cacheTimer && typeof cacheTimer.unref === 'function') cacheTimer.unref();
    }
    /* The model pill's tooltip as chat.js wrote it (data-tip), with the cache's line while it is warm and not in doubt. */
    function modelTip() {
      return inDoubt() ? '' : cacheTimeLeft(cacheWindow(record, at()));
    }
    /* chat.js paints the pill with `settings` { key, picked }, null while the models load; the clock follows a change. */
    function paintModel(settings) {
      const was = inDoubt();
      noteSettings(settings);
      if (inDoubt() !== was) paintCache();
      else paintTip();
    }
    function paintTip() {
      const b = deps.modelBtn;
      if (!b) return;
      /* The pill's own label is in data-tip-base: data-tip holds its title while the pointer is on it
         (claude-page-tip.js). */
      if (b.dataset.tipBase == null) b.dataset.tipBase = b.title;
      const base = b.dataset.tipBase;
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

    /* ---------- the held message over the message box, and "always deliver" ---------- */

    /* The held messages the user can deliver, by hold id in the order they came, and what of "always deliver" is on. */
    const held = new Map();
    let heldBox = null, heldShown = '', heldState = '';
    /* The answers sent and not yet answered, by their number: the held message each is about, and the Turn off. */
    let askSeq = 0;
    const heldAsked = new Map();
    let stopAsked = 0;
    let always = null, alwaysFailed = false, alwaysBox = null;
    const dockBefore = (box) => { if (deps.dock && deps.form) deps.dock.insertBefore(box, deps.form); };
    function noteHeld(ev) {
      if (!ev || typeof ev.holdId !== 'string' || !ev.holdId) return;
      if (ev.state === 'held' && ev.canDeliver === true) held.set(ev.holdId, ev); else held.delete(ev.holdId);
    }
    /* The first held message as Claude Code's panel shows it over the message box, with how many more wait. */
    function paintHeld() {
      const first = held.values().next().value;
      if (!first) { if (heldBox) { heldBox.remove(); heldBox = null; } heldShown = ''; heldState = ''; return; }
      if (heldShown !== first.holdId) heldState = '';
      const v = heldView(first, held.size - 1);
      const box = el('div', 'cl-offer cl-held');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', v.title);
      box.setAttribute('aria-busy', heldState === 'sending' ? 'true' : 'false');
      box.append(el('div', 'cl-offer-head', v.title), el('div', 'cl-held-from', v.from));
      if (v.why) box.append(el('div', 'cl-held-note', v.why));
      const text = el('div', 'cl-held-text', v.text);
      text.setAttribute('role', 'region');
      text.setAttribute('aria-label', 'Message text');
      text.tabIndex = 0;
      box.append(text);
      if (v.note) box.append(el('div', 'cl-held-note', v.note));
      if (heldState === 'failed') { const f = el('div', 'cl-held-note warn', "Couldn't send your answer. Try again."); f.setAttribute('role', 'alert'); box.append(f); }
      const actions = el('div', 'perm-actions');
      for (const b of v.buttons) {
        const btn = el('button', b.declines ? '' : 'primary', b.label);
        btn.type = 'button';
        btn.disabled = heldState === 'sending';
        btn.dataset.choice = b.choice;
        btn.addEventListener('click', () => {
          if (heldState === 'sending') return;
          heldState = 'sending';
          paintHeld();
          const n = ++askSeq;
          heldAsked.set(n, first.holdId);
          post({ type: 'claudeAnswerHeld', seq: n, holdId: first.holdId, choice: b.choice });
        });
        actions.append(btn);
      }
      const foot = el('div', 'cl-held-note', `${v.footer} `);
      const open = el('a', 'cl-link', 'Open user settings file');
      open.href = '#';
      open.addEventListener('click', (e) => { e.preventDefault(); post({ type: 'claudeOpenUserSettings' }); });
      foot.append(open);
      box.append(actions, foot);
      if (heldBox) heldBox.replaceWith(box); else dockBefore(box);
      heldBox = box;
      heldShown = first.holdId;
    }
    /* "Always deliver is on …" over the message box while it is, with Turn off. */
    function paintAlways() {
      const line = alwaysLine(always);
      if (!line) { if (alwaysBox) { alwaysBox.remove(); alwaysBox = null; } return; }
      const box = el('div', 'cl-always');
      const said = el('span', '', `${line}${alwaysFailed ? " Couldn't turn it off. Try again." : ''}`);
      said.setAttribute('role', 'status');
      const off = el('a', 'cl-link', 'Turn off');
      off.href = '#';
      off.addEventListener('click', (e) => { e.preventDefault(); alwaysFailed = false; stopAsked = ++askSeq; post({ type: 'claudeStopAlwaysDeliver', seq: stopAsked }); });
      box.append(said, document.createTextNode(' '), off);
      if (alwaysBox) alwaysBox.replaceWith(box); else dockBefore(box);
      alwaysBox = box;
    }
    /* ---------- Switch to bypass permissions? ---------- */

    /*
     * Asked when Bypass permissions is chosen, in the mode menu or with Shift+Tab (`cycled`), while Claude Code started in
     * another mode in place of the one its settings ask for (auto.bypassSwitch), as its panel asks it: the answers one
     * under another, Stay the one lit first, Esc staying, and Shift+Tab, when it brought the question, going on to manual
     * mode. The answer goes to the conversation's
     * answerBypassSwitch() ('claudeBypassSwitch'), whose answers that switch back ask the mode's warning first
     * (chat/src/host/claude-extras.js). False when there is nothing to ask, and the mode is then chosen as any other.
     */
    let switchCover = null;
    function askBypassSwitch(cycled) {
      if (switchCover) return true;
      const choices = bypassSwitchChoices(auto && auto.bypassSwitch, cycled === true);
      if (!choices.length) return false;
      /* In the middle of the page, as the panel stands a dialog that ends in answers to choose (claude-extras.css). */
      const cover = el('div', 'cl-cover cl-switch-cover');
      const box = el('div', 'cl-dialog-box cl-switch-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Switch to bypass permissions?');
      const head = el('div', 'cl-dialog-head');
      head.append(el('h2', 'cl-dialog-title', 'Switch to bypass permissions?'));
      const content = el('div', 'cl-dialog-content');
      const list = el('div', 'cl-switch-choices');
      const buttons = choices.map((c) => {
        const b = el('button', '', c.label);
        b.type = 'button';
        b.dataset.answer = c.id;
        b.addEventListener('click', () => done(c.id));
        b.addEventListener('focus', () => { for (const x of buttons) x.classList.toggle('primary', x === b); });
        return b;
      });
      list.append(...buttons);
      content.append(el('p', 'cl-dialog-message', BYPASS_SWITCH_TEXT));
      /* The answers after the words, not in the part that scrolls, as the panel's dialogs hold their answers: nothing
         then cuts off the ring round the one with the focus at its sides (claude-extras.css). */
      box.append(head, content, list);
      cover.append(box);
      const onKey = (e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done('stay'); return; }
        if (e.key === 'Tab' && e.shiftKey && cycled === true && choices.some((c) => c.id === 'manual')) { e.preventDefault(); e.stopPropagation(); done('manual'); return; }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const at = buttons.indexOf(document.activeElement);
        const next = buttons[Math.max(0, Math.min(buttons.length - 1, (at < 0 ? 0 : at) + step))];
        if (next) next.focus();
      };
      function done(id) {
        if (!switchCover) return;
        switchCover.remove();
        switchCover = null;
        document.removeEventListener('keydown', onKey, true);
        post({ type: 'claudeBypassSwitch', seq: ++askSeq, answer: id });
        if (deps.input) deps.input.focus();
      }
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      switchCover = cover;
      const stay = buttons.find((b) => b.dataset.answer === 'stay') || buttons[0];
      stay.focus();
      return true;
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
    /* The user's choice on card `item`, once; `content` an MCP form's. */
    function respond(entry, item, choice, content) {
      if (entry.sent || (entry.item && entry.item.decision)) return;
      entry.sent = true;
      for (const x of entry.el.querySelectorAll('button')) x.disabled = true;
      post({ type: 'claudeRespondDialog', requestId: item.requestId, choice, ...(content ? { content } : {}) });
    }
    /* What a settled card says it ended with: the answer, or that it is no longer asked (closed, or taken back). */
    function settledText(item) {
      const picked = (Array.isArray(item.choices) ? item.choices : []).find((c) => c.id === item.decision);
      return picked ? picked.label : 'No longer asked';
    }
    /* Session paused, as Claude Code's panel draws it: its title with a close button, the words and Learn more, and its
       two answers; Edit prompt puts the message sent last back in the message box before it answers. */
    function fillPaused(entry, item) {
      const settled = !!item.decision;
      entry.el.classList.toggle('settled', settled);
      const head = el('div', 'cl-offer-head');
      head.append(el('span', 'cl-paused-title', item.title || 'Session paused'));
      if (!settled && item.closable) {
        const x = el('button', 'cl-icon-btn');
        x.type = 'button';
        x.title = 'Close';
        x.setAttribute('aria-label', 'Close');
        x.append(icon('close'));
        x.addEventListener('click', () => respond(entry, item, ''));
        head.append(el('span', 'cl-grow'), x);
      }
      entry.heading.replaceChildren(head);
      entry.heading.hidden = false;
      const p = el('p', 'perm-desc', `${(item.paragraphs || []).join(' ')} `);
      if (item.helpUrl) {
        const a = el('a', 'cl-link', 'Learn more');
        a.href = '#';
        a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(item.helpUrl); });
        p.append(a);
      }
      entry.body.replaceChildren(p);
      entry.actions.hidden = settled;
      if (!settled && !entry.actions.childNodes.length) {
        for (const c of Array.isArray(item.choices) ? item.choices : []) {
          const b = el('button', c.declines ? '' : 'primary', c.label);
          b.type = 'button';
          b.dataset.choice = c.id;
          b.addEventListener('click', () => {
            if (c.id === 'edit_prompt') editLastPrompt();
            respond(entry, item, c.id);
          });
          entry.actions.append(b);
        }
      }
      entry.result.textContent = settled ? settledText(item) : '';
    }
    /* The message sent last, back in the message box to edit, as the panel's Edit prompt and retry does. */
    function editLastPrompt() {
      const list = typedMessages(typeof deps.userMessages === 'function' ? deps.userMessages() : []);
      const last = list.length ? list[list.length - 1] : null;
      if (!last || !deps.input) return;
      deps.input.value = String(last.text || '');
      deps.input.dispatchEvent(new Event('input', { bubbles: true }));
      deps.input.focus();
    }
    /* An MCP server's form or link, as Claude Code's panel draws them. A form's fields are checked before it is sent;
       Esc goes back to the message box. Once the request is answered or withdrawn, the card goes and leaves no row in
       the log, as the panel's does. */
    function fillMcp(entry, item) {
      const settled = !!item.decision;
      entry.el.classList.add('cl-mcp-card');
      entry.el.classList.toggle('settled', settled);
      entry.el.hidden = settled;
      entry.heading.textContent = item.title || '';
      entry.heading.hidden = !item.title;
      entry.actions.hidden = settled;
      entry.result.textContent = settled ? settledText(item) : '';
      if (settled) { entry.body.replaceChildren(); return; }
      if (entry.mcpDrawn) return;
      entry.mcpDrawn = true;
      const message = el('p', 'perm-desc cl-mcp-message', String(item.message || ''));
      if (item.link) {
        const lp = linkParts(item.link);
        const parts = [];
        if (lp.imitates) { const w = el('p', 'perm-desc'); w.append(el('strong', '', 'This site’s name may imitate another site.')); parts.push(w); }
        const addr = el('p', 'perm-desc cl-mcp-link');
        addr.append(document.createTextNode(lp.scheme), el('strong', '', lp.host), el('span', 'cl-mcp-capped', lp.rest));
        parts.push(addr, message);
        entry.body.replaceChildren(...parts);
        const open = el('button', 'primary', 'Open in browser');
        open.type = 'button';
        open.addEventListener('click', () => { if (typeof deps.openLink === 'function') deps.openLink(item.link); });
        const done = el('button', '', 'I’m done, continue');
        done.type = 'button';
        done.addEventListener('click', () => respond(entry, item, 'accept'));
        const no = el('button', '', 'Decline');
        no.type = 'button';
        no.addEventListener('click', () => respond(entry, item, 'decline'));
        entry.actions.replaceChildren(open, done, no);
        return;
      }
      /* A form's card; claude-mcp-form-card.css draws its words and answers as the panel's new look does. */
      entry.el.classList.add('cl-mcp-form-card');
      const fields = mcpFields(item.schema);
      const form = el('form', 'cl-mcp-form');
      form.noValidate = true;
      for (const f of fields) form.append(mcpFieldOf(f));
      const problem = el('span', 'cl-mcp-problem');
      problem.setAttribute('role', 'alert');
      problem.hidden = true;
      const submit = () => {
        for (const box of form.querySelectorAll('fieldset[data-min], fieldset[data-max]')) checkCount(box);
        const bad = form.querySelector('input:invalid, select:invalid');
        if (bad) {
          problem.textContent = bad.validity && bad.validity.valueMissing ? 'This field is required.' : bad.validationMessage || 'Check this field.';
          problem.hidden = false;
          const at = bad.closest('label, fieldset');
          if (at) at.append(problem);
          bad.focus();
          return;
        }
        const data = new FormData(form);
        respond(entry, item, 'accept', mcpContent(fields, (name) => data.getAll(name)));
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
      form.addEventListener('change', (e) => { problem.hidden = true; const box = e.target && e.target.closest && e.target.closest('fieldset'); if (box) checkCount(box); });
      form.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && deps.input) { e.preventDefault(); e.stopPropagation(); deps.input.focus(); }
        else if (e.key === 'Enter' && e.repeat) e.preventDefault();
        else if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); submit(); }
      });
      entry.body.replaceChildren(message, form);
      const send = el('button', 'primary', 'Send');
      send.type = 'button';
      send.addEventListener('click', submit);
      const no = el('button', '', 'Decline');
      no.type = 'button';
      no.addEventListener('click', () => respond(entry, item, 'decline'));
      entry.actions.replaceChildren(send, no);
    }
    /* A list of choices says when too few or too many are ticked, as the panel's does. */
    function checkCount(box) {
      const n = box.querySelectorAll('input:checked').length;
      const min = Number(box.dataset.min || 0), max = box.dataset.max ? Number(box.dataset.max) : Infinity;
      const first = box.querySelector('input');
      if (first) first.setCustomValidity(n < min && (n > 0 || box.dataset.required === 'true') ? `Choose at least ${min}.` : n > max ? `Choose at most ${max}.` : '');
    }
    function mcpFieldOf(f) {
      const hint = f.hint ? el('span', 'cl-help', f.hint) : null;
      if (f.kind === 'check') {
        const label = el('label', 'cl-mcp-check');
        const box = el('input');
        box.type = 'checkbox';
        box.name = f.name;
        box.checked = f.value === true;
        const words = el('span', '', f.label);
        if (hint) words.append(hint);
        label.append(box, words);
        return label;
      }
      if (f.kind === 'checks') {
        const set = el('fieldset', 'cl-mcp-field');
        set.append(el('legend', 'cl-mcp-label', f.label));
        if (hint) set.append(hint);
        if (f.minItems) set.dataset.min = String(f.minItems);
        if (f.maxItems !== undefined) set.dataset.max = String(f.maxItems);
        if (f.required) set.dataset.required = 'true';
        for (const c of f.choices) {
          const label = el('label', 'cl-mcp-check');
          const box = el('input');
          box.type = 'checkbox';
          box.name = f.name;
          box.value = c.value;
          box.checked = f.values.includes(c.value);
          label.append(box, el('span', '', c.label));
          set.append(label);
        }
        return set;
      }
      const label = el('label', 'cl-mcp-field');
      const name = el('span', 'cl-mcp-label', f.label);
      if (!f.required) name.append(el('span', '', ' (optional)'));
      label.append(name);
      let input;
      if (f.kind === 'select') {
        input = el('select', 'cl-input');
        const none = el('option', '', 'Choose…');
        none.value = '';
        input.append(none);
        for (const c of f.choices) { const o = el('option', '', c.label); o.value = c.value; input.append(o); }
        input.value = f.value;
      } else {
        input = el('input', 'cl-input');
        input.type = f.inputType;
        input.step = f.step;
        input.autocomplete = 'off';
        if (f.minLength !== undefined) input.minLength = f.minLength;
        if (f.maxLength !== undefined) input.maxLength = f.maxLength;
        if (f.min !== undefined) input.min = String(f.min);
        if (f.max !== undefined) input.max = String(f.max);
        input.value = f.value;
      }
      input.name = f.name;
      input.required = f.required;
      label.append(input);
      if (hint) label.append(hint);
      return label;
    }
    function fillDialog(entry, item) {
      if (item.dialogKind === 'sessionPaused') { fillPaused(entry, item); return; }
      if (item.dialogKind === 'mcpForm') { fillMcp(entry, item); return; }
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
      /* As the panel's dialogs do: Esc on a page of one goes back to its list, on the list closes it. */
      if (backInDialog()) { paintDialog(); return; }
      closeDialog();
    };
    /* Status and Sandbox scroll inside, not the box: a key pressed on the box or a button of its head scrolls what is in
       it (insideScroll), where the browser would scroll nothing; a key pressed inside it is left to the browser. */
    const scrollInsideOnKey = (e) => {
      if (!dialog || e.defaultPrevented || e.isComposing) return;
      const t = e.target, content = dialog.content;
      if (!t || typeof t.matches !== 'function' || content.contains(t) || !t.matches('button, [tabindex="-1"]') || t.closest('[role="dialog"]') !== dialog.box) return;
      const by = insideScroll(e, content.clientHeight, content.scrollHeight, t.matches('button'));
      if (!by) return;
      e.preventDefault();
      content.scrollBy(by);
    };
    function backInDialog() {
      const r = dialog.rules;
      if (r && r.view !== 'list' && !r.busy) { r.view = 'list'; r.entry = null; r.error = ''; r.problem = ''; return true; }
      const m = dialog.memory;
      if (m && m.start && memoryBack(m)) return true;
      const h = dialog.hooks;
      if (h && h.view !== 'list' && !h.busy) { h.view = 'list'; h.row = null; h.error = ''; h.box = null; return true; }
      /* Build a custom style goes back a step, as the panel's form does; on its first step Esc closes it. */
      const st = dialog.styles;
      if (st && st.step > 0 && st.state !== 'saving' && st.state !== 'savedWithoutReload') { st.problem = false; st.state = 'idle'; st.step -= 1; return true; }
      const po = dialog.plugins && dialog.plugins.options;
      if (po && !po.saving) { dialog.plugins.options = null; return true; }
      /* The step that asks to trust a marketplace goes, as its Cancel takes it away. */
      const pi = dialog.install;
      if (pi && pi.confirm && !pi.adding) { dialog.install = null; return true; }
      if (dialog.mcpForm && !dialog.mcpForm.busy) { dialog.mcpForm = null; return true; }
      /* A server's page: Remove's question goes first, then back to the list. */
      const mv = dialog.mcp && !dialog.mcpForm ? dialog.mcpv : null;
      if (mv && mv.server) {
        if (!mv.busy) { if (mv.confirm) mv.confirm = false; else mcpBack(mv); }
        return true;
      }
      return false;
    }
    function closeDialog() {
      if (!dialog) return;
      if (dialog.plugins && dialog.plugins.pendingTimer) clearInterval(dialog.plugins.pendingTimer);
      if (dialog.mcpv) mcpStopTimers(dialog.mcpv);
      if (dialog.readerWatch) dialog.readerWatch.disconnect();
      if (dialog.feedback) feedbackClosed(dialog.feedback);
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input) deps.input.focus();
    }
    function openDialog(kind, page, m = {}) {
      if (!TITLES[kind]) return;
      closeStyleMenu();
      closeDialog();
      const cover = el('div', 'cl-cover');
      const box = el('div', `cl-dialog-box${kind === 'hooks' ? ' cl-hooks-box' : kind === 'permissions' || kind === 'memory' ? ' cl-settings-box' : kind === 'plugins' ? ' cl-plugins-box' : ''}`);
      /* The Memory dialog opened at its Instructions page is the panel's Instructions dialog. */
      const title = kind === 'memory' && page === 'instructions' ? 'Instructions' : kind === 'status' && page === 'mcp' ? 'MCP servers' : TITLES[kind];
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', title);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(Signs.sign('close'));
      x.addEventListener('click', closeDialog);
      /* In place of the title, a page's back button and name (stepHead); beside the close button, what the page shown
         puts in the title bar (the Hooks list's Add hook). */
      const step = el('span', 'cl-dialog-step');
      const titleEl = el('h2', 'cl-dialog-title', title);
      const slot = el('span', 'cl-dialog-head-slot');
      head.append(step, titleEl, slot, x);
      const content = el('div', 'cl-dialog-content');
      content.append(loadingLine(kind, kind === 'status' && page === 'mcp'));
      box.append(head, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) closeDialog(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      dialog = { kind, seq: ++seq, cover, box, content, slot, step, titleEl, data: null, query: '', tab: 'plugins', ...(kind === 'memory' ? { memory: { view: page === 'instructions' ? 'instructions' : 'list' } } : {}),
        /* The Status dialog's MCP servers page is the panel's MCP servers dialog (/mcp). */
        ...(kind === 'status' && page === 'mcp' ? { mcp: true } : {}) };
      /* /plugin install …: the plugin the dialog takes to its install step once its lists are read (installAsked()). */
      if (kind === 'plugins') takeInstall(m.install);
      box.focus();
      if (kind === 'rewind') { box.classList.add('cl-rewind-box'); drawRewind(); return; }
      if (kind === 'feedback') {
        const info = m.feedback && typeof m.feedback === 'object' ? m.feedback : {};
        if (info.title) { titleEl.textContent = String(info.title); box.setAttribute('aria-label', String(info.title)); }
        const typed = typeof m.report === 'string' ? m.report.trim() : typeof m.text === 'string' ? m.text.trim() : '';
        /* `loaded`: the kept words the box opened with, null when it opened with words typed after /feedback; `how`:
           'cancel' or 'sent' once one of those closes it (feedbackClosed). */
        dialog.feedback = { info, text: typed || feedbackDraft, loaded: typed ? null : feedbackDraft, how: '' };
        drawFeedback();
        return;
      }
      /* While Account and usage waits for Claude Code's answer, the waiting view takes the place of its figures
         (drawUsage). */
      if (kind === 'usage') { box.classList.add('cl-usage-box'); dialog.waiting = true; content.replaceChildren(...drawUsage(null, true)); }
      if (kind === 'status') box.classList.add('cl-status-box');
      if (dialog.mcp) box.classList.add('cl-mcp-box');
      /* While the servers load, Learn more about MCP shows under the loading message, as in the panel's dialog. */
      if (dialog.mcp) content.append(mcpFoot());
      /* Sandbox scrolls inside, as Status does (media/claude-look.css). */
      if (kind === 'sandbox') box.classList.add('cl-sandbox-box');
      if (kind === 'sandbox' || (kind === 'status' && !dialog.mcp)) box.addEventListener('keydown', scrollInsideOnKey);
      post({ type: 'claudeDialog', kind, seq: dialog.seq, ...(dialog.mcp ? { page: 'mcp' } : {}) });
    }

    /* ---------- Account and usage ---------- */

    /* The dialog as Claude Code's panel draws it: the account, then the plan's usage bars, or this session's cost, time
       and changes by model, or why there are none; Manage usage on claude.ai with a claude.ai sign-in. The headings
       Account and Usage are there for a screen reader alone (cl-spoken), as the panel's new look has them. A bar near
       or at its limit carries its level (data-level, media/claude-look.css), and under a bar that resets, the time left
       follows the reset time (cl-usage-left). While Claude Code's answer is awaited (`waiting`), the account the host
       gave before it, if any, and Loading usage data… after a turning ring (cl-usage-loading) in place of the
       figures. */
    function drawUsage(d, waiting = false) {
      const v = waiting ? waitingUsageView(d, at(), { windows: false }) : usageView(d, at());
      const acct = section('Account');
      const acctRows = rowsOf(v.account.map(([label, value]) => ({ label, value })));
      acctRows.classList.add('cl-usage-account');
      acct.append(acctRows);
      const use = section('Usage');
      for (const s of [acct, use]) s.querySelector('.cl-section-title').classList.add('cl-spoken');
      if (v.usage.kind === 'limits') {
        for (const b of v.usage.bars) {
          const bar = el('div', 'cl-usage-bar');
          if (b.level) bar.dataset.level = b.level;
          const head = el('div', 'cl-usage-head');
          head.append(el('span', 'cl-usage-label', b.label), el('span', 'cl-usage-pct', `${Math.floor(b.percent)}%`));
          const track = el('div', 'cl-usage-track');
          const fill = el('div', 'cl-usage-fill');
          fill.style.width = `${b.percent}%`;
          track.setAttribute('role', 'progressbar');
          track.setAttribute('aria-label', b.label);
          track.setAttribute('aria-valuenow', String(Math.floor(b.percent)));
          track.append(fill);
          bar.append(head, track);
          if (b.reset) {
            const reset = el('span', 'cl-usage-reset');
            reset.append(document.createTextNode(`Resets ${b.reset}`));
            if (b.left) reset.append(el('span', 'cl-usage-left', ` in ${b.left}`));
            bar.append(reset);
          }
          use.append(bar);
        }
        if (v.usage.credits) use.append(creditsRow(v.usage.credits));
      } else if (v.usage.kind === 'session') {
        const rows = rowsOf(v.usage.rows.map(([label, value]) => ({ label, value })));
        rows.classList.add('cl-usage-session');
        use.append(el('h4', 'cl-usage-sub', 'Session'), rows);
        if (v.usage.models.length) {
          const list = el('div', 'cl-usage-models');
          const title = el('span', 'cl-label cl-usage-models-title', 'Usage by model');
          title.setAttribute('role', 'heading');
          title.setAttribute('aria-level', '6');
          list.append(title);
          for (const m of v.usage.models) {
            const row = el('div', 'cl-usage-model');
            /* The model by its name ("Opus 5.5"), as the panel names it, its id where it names no Claude model. */
            const names = typeof ClaudeModelName === 'object' && ClaudeModelName && typeof ClaudeModelName.fromId === 'function' ? ClaudeModelName : null;
            row.append(el('span', 'cl-value', (names && names.fromId(m.label, '')) || m.label));
            if (m.cost) row.append(el('span', 'cl-value', m.cost));
            /* The counts in pieces that each stay on one line, as the panel's, so a narrow box breaks between them. */
            const counts = el('span', 'cl-help cl-usage-counts');
            String(m.tokens).split(/(?<=,) /).forEach((piece, i) => {
              if (i) counts.append(document.createTextNode(' '));
              counts.append(el('span', '', piece));
            });
            row.append(counts);
            list.append(row);
          }
          use.append(list);
        }
      } else if (v.usage.kind === 'loading') use.append(el('p', 'cl-help cl-usage-loading', v.usage.text));
      else use.append(el('p', 'cl-help', v.usage.text));
      if (v.manage) {
        const a = webLink(el('a', 'cl-link', 'Manage usage on claude.ai'), MANAGE_USAGE);
        use.append(a);
      }
      /* What's contributing to your limits usage? once the answer has come, as the panel shows it then. */
      const insights = waiting ? null : insightsView(d && d.behaviors);
      return waiting && !v.account.length ? [use] : [acct, use, ...(insights ? [drawInsights(insights)] : [])];
    }
    /* The period What's contributing to your limits usage? shows, kept while the page is open, as the panel keeps it while
       its dialog stays open. */
    let insightPeriod = 'day';
    /* Whether the list of skills, subagents, plugins and MCP servers shows every one of them (Show N more). */
    let insightAll = false;
    /* Whether the period's fix may be offered now. The panel offers none while its message box is put away: while a
       permission request waits, or while the conversation is held by another process. Here that is while a permission
       request waits on the page, the page only shows the conversation's history (it goes on elsewhere), or the line over
       the held messages names another process that has the conversation (deps.fixHeld). */
    const fixOffered = () => typeof deps.fixHeld !== 'function' || deps.fixHeld() !== true;
    /*
     * What's contributing to your limits usage? (insightsView `v`) as the panel's new look draws it: its heading, that it
     * is approximate, Day and Week with the period's span beside them, then for the period picked its advice, each after
     * its share, the button of its fix under them (fixOffered), and the skills, subagents, plugins and MCP servers by their
     * share, each after its share with its kind after its name: the first INSIGHT_SHOWN, then Show N more, when there are
     * more than one over that, with the panel's caret after its words, as the panel's fold button has it, turned to point
     * down and up once it says Show less (claude-extras.css); or that nothing is over the least share in this period. The
     * list's heading is for a screen reader alone, as the panel has it. The fix closes the dialog and has the host send
     * its messages (claudeUsageFix), as the panel's Fix does; offered no longer by the time it is pressed, it goes from
     * the dialog instead.
     */
    function drawInsights(v) {
      const part = section(INSIGHT_TITLE);
      part.classList.add('cl-insights');
      const body = el('div', 'cl-insights-body');
      const group = el('div', 'cl-insights-period');
      const pick = el('div', 'cl-insights-pick');
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', 'Usage window');
      const span = el('span', 'cl-help cl-insights-span');
      const paint = () => {
        const w = v[insightPeriod] || { advice: [], uses: [] };
        for (const b of pick.children) b.setAttribute('aria-pressed', String(b.dataset.period === insightPeriod));
        span.textContent = (INSIGHT_PERIODS.find(([k]) => k === insightPeriod) || INSIGHT_PERIODS[0])[2];
        const out = [];
        if (!w.advice.length && !w.uses.length) out.push(el('p', 'cl-help cl-insights-empty', INSIGHT_EMPTY));
        for (const a of w.advice) {
          const row = el('div', 'cl-insight-row cl-insight-advice');
          const words = el('span', 'cl-insight-title', a.title);
          words.setAttribute('role', 'term');
          if (a.detail) words.append(el('span', 'cl-help cl-insight-detail', a.detail));
          const pct = el('span', 'cl-insight-pct', `${a.pct}%`);
          pct.setAttribute('role', 'definition');
          row.append(words, pct);
          out.push(row);
        }
        if (w.fix && (w.advice.length || w.uses.length) && fixOffered()) {
          const fix = w.fix;
          const action = el('div', 'cl-insight-action');
          const b = el('button', 'cl-subbutton cl-insight-fix', fix.label);
          b.type = 'button';
          b.addEventListener('click', () => {
            if (!fixOffered()) { paint(); return; }
            closeDialog();
            post({ type: 'claudeUsageFix', messages: fix.messages.slice() });
          });
          action.append(b);
          out.push(action);
        }
        if (w.uses.length) {
          const list = el('div', 'cl-insight-uses');
          const heading = el('span', 'cl-section-title cl-spoken', INSIGHT_USES);
          heading.setAttribute('role', 'heading');
          heading.setAttribute('aria-level', '5');
          const folds = w.uses.length > INSIGHT_SHOWN + 1;
          list.append(heading, el('span', 'cl-help cl-insight-share', INSIGHT_SHARE));
          for (const u of folds && !insightAll ? w.uses.slice(0, INSIGHT_SHOWN) : w.uses) {
            const row = el('div', 'cl-insight-row cl-insight-use');
            const name = el('div', 'cl-insight-name');
            const n = el('span', 'cl-insight-term', u.name);
            n.setAttribute('role', 'term');
            n.title = u.name;
            const kind = el('span', 'cl-help cl-insight-kind', u.kind);
            kind.setAttribute('role', 'definition');
            name.append(n, kind);
            const pct = el('span', 'cl-insight-pct', `${u.pct}%`);
            pct.setAttribute('role', 'definition');
            row.append(name, pct);
            list.append(row);
          }
          if (folds) {
            const more = el('button', 'cl-insight-more', insightAll ? 'Show less' : `Show ${w.uses.length - INSIGHT_SHOWN} more`);
            more.type = 'button';
            more.setAttribute('aria-expanded', String(insightAll));
            more.append(Signs.sign('chevron'));
            more.addEventListener('click', () => { insightAll = !insightAll; paint(); const b = body.querySelector('.cl-insight-more'); if (b) b.focus(); });
            list.append(more);
          }
          out.push(list);
        }
        body.replaceChildren(...out);
      };
      for (const [key, label] of INSIGHT_PERIODS) {
        const b = el('button', 'cl-insights-choice', label);
        b.type = 'button';
        b.dataset.period = key;
        b.addEventListener('click', () => { if (insightPeriod !== key) { insightPeriod = key; insightAll = false; paint(); } });
        pick.append(b);
      }
      group.append(pick, span);
      part.append(el('p', 'cl-help cl-insights-note', INSIGHT_NOTE), group, body);
      paint();
      return part;
    }
    /* The usage credits row (usageView's `credits`) as the panel's new look draws it under the bars: its name and share
       over a bar graded the same way as the plan's bars, or its name and, in place of a bar, its text ("Unlimited",
       "$12.34 spent"); then its notes, with a warning sign before the one saying no more can be spent
       (cl-usage-stop). */
    function creditsRow(c) {
      const row = el('div', 'cl-usage-bar cl-usage-credits');
      if (c.level) row.dataset.level = c.level;
      const head = el('div', 'cl-usage-head');
      head.append(el('span', 'cl-usage-label', c.label), el('span', 'cl-usage-pct', c.percent === null ? c.value : `${Math.floor(c.percent)}%`));
      row.append(head);
      if (c.percent !== null) {
        const track = el('div', 'cl-usage-track');
        const fill = el('div', 'cl-usage-fill');
        fill.style.width = `${c.percent}%`;
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-label', c.label);
        track.setAttribute('aria-valuenow', String(Math.floor(c.percent)));
        track.append(fill);
        row.append(track);
      }
      for (const n of c.notes) row.append(el('span', n.stop ? 'cl-usage-reset cl-usage-stop' : 'cl-usage-reset', n.text));
      return row;
    }

    /* ---------- Report a problem ---------- */

    /* What was typed in the box and not sent, kept while the page is open: the words of a box closed with Esc, × or a
       click outside it, and those of a report that did not go. */
    let feedbackDraft = '';
    /* The box as Claude Code's panel draws it: what to report, what happens to it, Cancel and Send (or Save report when it
       stays on this computer). Ctrl+Enter or Cmd+Enter sends. Send hands the words to the host and closes the box at
       once, as the panel's does; the host says how the report went in a notification (chat/src/host/claude-extras.js). */
    function drawFeedback() {
      const f = dialog.feedback;
      const info = f.info;
      const area = el('textarea', 'cl-input cl-feedback-text');
      area.value = f.text;
      area.rows = 6;
      area.placeholder = String(info.placeholder || 'Describe a problem or an idea (optional)');
      area.setAttribute('aria-label', String(info.title || 'Feedback'));
      area.addEventListener('input', () => { f.text = area.value; });
      area.addEventListener('keydown', (e) => {
        if (altEnterIn(e, area)) return;
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); sendFeedback(); }
      });
      const out = [area];
      if (info.hint) {
        const hint = el('p', 'cl-help', String(info.hint));
        if (typeof info.learnMoreUrl === 'string' && /^https:\/\//.test(info.learnMoreUrl)) { hint.append(' '); hint.append(webLink(el('a', 'cl-link', 'Learn more'), info.learnMoreUrl)); }
        out.push(hint);
      }
      const acts = el('div', 'cl-feedback-actions');
      const cancel = button('cl-action', 'Cancel', () => { f.how = 'cancel'; closeDialog(); });
      const send = button('cl-action primary', String(info.button || 'Send feedback'), sendFeedback);
      acts.append(cancel, send);
      out.push(acts);
      dialog.content.replaceChildren(...out);
      area.focus();
    }
    /* What closing the box `f` does to the kept words, as the panel's box does: Cancel and Send forget the ones it opened with;
       Esc, × or a click outside keeps what is in it, or forgets them as Cancel does when it is empty. A box opened with
       words typed after /feedback changes nothing kept, and no box does once a report that did not go has kept its
       words since it opened. */
    function feedbackClosed(f) {
      if (f.loaded === null || feedbackDraft !== f.loaded) return;
      feedbackDraft = !f.how && f.text.trim() ? f.text : '';
    }
    function sendFeedback() {
      const f = dialog && dialog.feedback;
      if (!f) return;
      const words = f.text.trim();
      f.how = 'sent';
      closeDialog();
      /* A report that did not go keeps its words for the next time the box opens. */
      change('feedbackSubmit', { text: words }).then((r) => !(r && r.error), () => false).then((went) => {
        if (!went && words && feedbackDraft !== words) feedbackDraft = words;
      });
    }

    /* ---------- the sign-in page ---------- */

    /* The whole page over the conversation while Claude Code has no sign-in, as the Claude Code panel shows its own
       (media/claude-signin.js, which takes 'claudeSignIn' and 'claudeSignInState'). */
    const signInPart = typeof module === 'object' && module.exports ? require('./claude-signin.js') : (typeof self !== 'undefined' ? self.ClaudeSignIn : null);
    const signInPage = signInPart && typeof document !== 'undefined'
      ? signInPart.create({ api: { postMessage: post }, doc: document, openLink: (u) => { if (typeof deps.openLink === 'function') deps.openLink(u); }, input: deps.input })
      : null;

    /* ---------- Rewind to before… ---------- */

    /* /rewind's list, as in the Claude Code panel's new look (rewind-list.js draw): your messages (typedMessages()),
       newest first, each on up to two lines with how long ago it was sent, the latest current and the focus on the
       dialog, and Show older messages under them while the view begins after the conversation's start
       (deps.hasOlder, deps.readOlder); picking one closes the dialog and goes back to before it. Drawn again over the
       list it had (refreshRewind), it keeps its current row. */
    function drawRewind() {
      const list = typedMessages(typeof deps.userMessages === 'function' ? deps.userMessages() : []);
      dialog.rewind = Rewind.draw({ el, content: dialog.content, box: dialog.box, list, time: at(), ids: `cl-rewind-${dialog.seq}`, older: Rewind.olderOf(deps), previous: dialog.rewind || null,
        pick: (id) => { closeDialog(); if (typeof deps.rewindTo === 'function') deps.rewindTo(id); } });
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
    /* A link to a web address, which the host opens. VS Code's webview ignores a click a script made, and the browser
       would then load the address in place of the page, so every click is taken here; the chat page keeps a taken
       click from reaching VS Code's own handler, which would open the address a second time. */
    const webLink = (a, url) => {
      a.href = url;
      a.title = url;
      a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(url); });
      return a;
    };
    const section = (title) => {
      const s = el('section', 'cl-section');
      if (title) s.append(el('h3', 'cl-section-title', title));
      return s;
    };
    const readerOn = () => document.body.classList.contains('vscode-using-screen-reader');
    /* A Status value in `dd` with an invisible place to break between its pieces (statusPieces), for the eye alone; with
       VS Code's screen reader mode on it is written whole, as the panel writes it then. */
    const statusValue = (dd, value) => {
      const pieces = statusPieces(value);
      if (pieces.length < 2 || readerOn()) { dd.textContent = pieces.join(''); return dd; }
      pieces.forEach((p, i) => {
        if (i > 0) { const w = el('wbr'); w.setAttribute('aria-hidden', 'true'); dd.append(w); }
        dd.append(document.createTextNode(p));
      });
      return dd;
    };
    /* A value that is a list, `entries` in `dd` written ", " apart as Claude Code's panel writes them, each entry with
       its comma in a box of its own (cl-entry), which a line breaks inside only where the entry is longer than the
       line: a path or a domain is not split at one of its hyphens while the line has room for the whole of it. */
    const entriesValue = (dd, entries) => {
      entries.forEach((x, i) => {
        if (i > 0) dd.append(document.createTextNode(' '));
        dd.append(el('span', 'cl-entry', i < entries.length - 1 ? `${x},` : x));
      });
      return dd;
    };
    /* A dialog's rows; `breaks`: the values are the Status dialog's (statusValue). A row with `entries` in place of a
       `value` holds a list (entriesValue). */
    const rowsOf = (rows, breaks = false) => {
      const dl = el('dl', 'cl-rows');
      for (const r of rows) {
        const cls = `cl-value${r.warn ? ' warn' : ''}`;
        dl.append(el('dt', 'cl-label', r.label), Array.isArray(r.entries) ? entriesValue(el('dd', cls), r.entries)
          : breaks ? statusValue(el('dd', cls), r.value) : el('dd', cls, r.value));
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

    /* The open Status dialog draws its values again once VS Code's screen reader mode is turned on or off, as the
       panel's does; closeDialog stops the watch. */
    function watchReader() {
      if (!dialog || dialog.readerWatch || typeof MutationObserver !== 'function') return;
      const box = dialog;
      let was = readerOn();
      box.readerWatch = new MutationObserver(() => {
        if (dialog !== box || readerOn() === was) return;
        was = readerOn();
        paintDialog();
      });
      box.readerWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    function drawStatus(d) {
      if (dialog && dialog.mcp) return drawMcp(d);
      watchReader();
      const out = [];
      if (dialog && dialog.mcpResult) out.push(statusLine(dialog.mcpResult.text, `cl-done${dialog.mcpResult.warn ? ' warn' : ''}`));
      for (const s of statusSections(d)) {
        const sec = section(s.title);
        sec.append(s.title === 'MCP servers' && d && d.mcpActions === true ? mcpRows(d) : rowsOf(s.rows, true));
        out.push(sec);
      }
      return out.length ? out : [el('p', 'cl-dialog-message', 'Claude Code gave no status.')];
    }
    /* The MCP servers' rows with what Claude Code's MCP servers dialog does to each: Reconnect, Disable, Enable. */
    function mcpRows(d) {
      const dl = el('dl', 'cl-rows');
      const busy = dialog && dialog.mcpBusy;
      const rows = statusSections({ mcpServers: d.mcpServers }).flatMap((s) => s.rows);
      const servers = (Array.isArray(d.mcpServers) ? d.mcpServers : []).filter((m) => m && m.name);
      servers.forEach((m, i) => {
        const r = rows[i] || { label: String(m.name), value: '' };
        const dd = statusValue(el('dd', `cl-value${r.warn ? ' warn' : ''}`), r.value);
        const acts = el('span', 'cl-mcp-actions');
        for (const a of mcpActions(m.status)) {
          const mine = busy && busy.name === m.name;
          const b = button(a.primary ? 'cl-action primary' : 'cl-action', mine && busy.action === a.action ? a.busyLabel : a.label, () => mcpAct(m.name, a.action));
          b.disabled = !!busy;
          acts.append(b);
        }
        if (acts.childNodes.length) dd.append(acts);
        dl.append(el('dt', 'cl-label', r.label), dd);
      });
      return dl;
    }
    function mcpAct(name, action) {
      if (!dialog || dialog.kind !== 'status' || dialog.mcpBusy) return;
      dialog.mcpBusy = { name, action };
      dialog.mcpResult = null;
      paintDialog();
      const done = (fields) => { if (!dialog || dialog.kind !== 'status') return; dialog.mcpBusy = null; Object.assign(dialog, fields); paintDialog(); };
      const ask = action === 'reconnect' ? change('mcpReconnect', { name }) : change('mcpToggle', { name, enabled: action === 'enable' });
      ask.then((data) => done({ data: data && Array.isArray(data.mcpServers) ? { ...dialog.data, mcpServers: data.mcpServers } : dialog.data }),
        (err) => done({ mcpResult: { text: `Couldn’t ${action === 'reconnect' ? 'reconnect' : action} ${name}: ${String(err.message || 'failed').split('\n')[0]}`, warn: true } }));
    }
    /* ---------- the MCP servers dialog ---------- */

    /* The dialog's state beside its data: the server whose page is open, the filter, Show unused and Tools open, the
       change running ({ server, action }), the sign-in that waits for the browser and its pasted address, Remove's
       confirmation, a failed read, and the reads while a server connects. */
    const mcpOf = () => dialog.mcpv || (dialog.mcpv = { server: null, filter: '', unusedOpen: false, toolsOpen: true, busy: null, signingIn: null, authUrl: '',
      pasteBox: false, paste: '', pasteError: '', confirm: false, loadError: '', retrying: false, errorAt: '', reads: 0, pendingSeen: -1, signTimer: 0, pendingTimer: 0, focus: 'filter' });
    const mcpCan = (d) => ({ actions: d.mcpActions === true, auth: d.mcpAuth === true });
    /* The program's words for a change that failed, or the panel's when it gave none. */
    const mcpWhy = (err, fallback) => { const m = String((err && err.message) || '').split('\n')[0].trim(); return m || fallback; };
    function mcpSay(text, warn = false) { dialog.mcpResult = text ? { text, ...(warn ? { warn: true } : {}) } : null; }
    function mcpStopTimers(v) {
      if (v.signTimer) clearInterval(v.signTimer);
      if (v.pendingTimer) clearInterval(v.pendingTimer);
      v.signTimer = 0;
      v.pendingTimer = 0;
    }
    /* Reads the servers again ('claudeOp' mcpServers, or mcpStatus where the host gives the Status dialog's), then
       draws them: a sign-in the browser finished ends once its server is connected. */
    function mcpRead() {
      const box = dialog;
      if (!box || !box.mcp || !box.data) return Promise.resolve();
      const v = mcpOf();
      return change(box.data.mcpPage === true ? 'mcpServers' : 'mcpStatus').then((r) => {
        if (dialog !== box || !r || !Array.isArray(r.mcpServers)) return;
        box.data = { ...box.data, mcpServers: r.mcpServers, connectorsPending: r.connectorsPending === true };
        v.loadError = '';
        if (v.signingIn && r.mcpServers.some((s) => s && s.name === v.signingIn && s.status === 'connected')) { v.signingIn = null; v.pasteBox = false; }
      }, (err) => { if (dialog === box) v.loadError = mcpWhy(err, 'Couldn’t load MCP servers'); }).then(() => {
        if (dialog !== box) return;
        v.retrying = false;
        paintDialog();
      });
    }
    /* The reads the panel's dialog makes: every MCP_POLL_MS while a sign-in waits for the browser; while a server
       connects (or claude.ai's connectors are still coming), at most MCP_PENDING_READS times for each number of them
       connecting, none while a change runs, Remove asks or the servers could not be read. */
    function mcpSchedule(d, v) {
      if (v.signingIn && !v.signTimer) v.signTimer = setInterval(() => { mcpRead(); }, MCP_POLL_MS);
      if (!v.signingIn && v.signTimer) { clearInterval(v.signTimer); v.signTimer = 0; }
      const connecting = mcpServersIn(d).filter((s) => s.status === 'pending').length + (d.connectorsPending === true ? 1 : 0);
      if (connecting !== v.pendingSeen) { v.pendingSeen = connecting; v.reads = 0; }
      const wanted = connecting > 0 && !v.signingIn && !v.busy && !v.loadError && v.reads < MCP_PENDING_READS;
      if (wanted && !v.pendingTimer) {
        v.pendingTimer = setInterval(() => {
          if (!dialog || dialog.mcpv !== v) return;
          if (v.confirm || v.reads >= MCP_PENDING_READS) return;
          v.reads += 1;
          if (v.reads >= MCP_PENDING_READS) { clearInterval(v.pendingTimer); v.pendingTimer = 0; }
          mcpRead();
        }, MCP_POLL_MS);
      }
      if (!wanted && v.pendingTimer) { clearInterval(v.pendingTimer); v.pendingTimer = 0; }
    }
    /* The panel's lines over the list or a page: what a change did, or why it failed; a server that failed to connect
       again and now waits to be signed in to says Sign-in needed. */
    function mcpLines(v, server) {
      const r = dialog.mcpResult;
      if (!r || v.errorAt === 'reading') return [];
      if (r.warn && v.errorAt === 'read' && server && server.status === 'needs-auth') return [el('div', 'cl-rule-banner cl-mcp-note', 'Sign-in needed.')];
      return [statusLine(bidiSafe(r.text), `cl-done${r.warn ? ' warn' : ''}`)];
    }
    /* A server's state as the panel's badge shows it: its mark and its word. */
    function mcpBadge(s) {
      const state = mcpState(s);
      const b = el('span', 'cl-mcp-badge');
      b.dataset.state = state === 'unused' ? 'disabled' : state;
      const mark = el('span', 'cl-mcp-badge-mark', MCP_MARKS[state] || '?');
      mark.setAttribute('aria-hidden', 'true');
      b.append(mark, document.createTextNode(bidiSafe(mcpWord(state))));
      return b;
    }
    /* A name with a place to break after each colon, as a plugin's server:name is long. */
    function mcpNameOf(name) {
      const span = el('span', 'cl-mcp-name');
      String(name).split(':').forEach((part, i) => {
        if (i > 0) { span.append(document.createTextNode(':')); const w = el('wbr'); w.setAttribute('aria-hidden', 'true'); span.append(w); }
        span.append(document.createTextNode(bidiSafe(part)));
      });
      return span;
    }
    function mcpOpen(v, name) {
      mcpSay('');
      Object.assign(v, { server: name, toolsOpen: true, confirm: false, errorAt: '', paste: '', pasteError: '', focus: 'back' });
      paintDialog();
    }
    function mcpBack(v) {
      mcpSay('');
      Object.assign(v, { server: null, signingIn: null, pasteBox: false, confirm: false, errorAt: '', focus: 'filter' });
    }
    /*
     * The MCP servers dialog, as Claude Code's panel draws it (/mcp, Customize's MCP servers): Filter servers…, the
     * servers under a heading for each scope with how many there are, the unused ones folded under Show unused, each
     * with its state, one clicked opening its page; No MCP servers configured with none; Add server where the host adds
     * one, in the title bar beside a list; Learn more about MCP.
     */
    function drawMcp(d) {
      if (dialog.mcpForm) return drawMcpAdd(dialog.mcpForm);
      const v = mcpOf();
      const servers = mcpServersIn(d);
      const open = v.server ? servers.find((s) => s.name === v.server) : null;
      /* A server that went from the list goes from its page too. */
      if (v.server && !open && servers.length) Object.assign(v, { server: null, signingIn: null, pasteBox: false, confirm: false });
      mcpSchedule(d, v);
      const out = [];
      if (v.retrying) out.push(working(el('p', 'cl-dialog-message', 'Trying again…')));
      else if (v.loadError) out.push(mcpLoadFailed(v.loadError));
      if (open) out.push(...drawMcpServer(d, v, open));
      else {
        out.push(...mcpLines(v, null));
        if (!servers.length) {
          if (!v.loadError && !(dialog.mcpResult && !dialog.mcpResult.warn)) out.push(el('p', 'cl-dialog-message cl-mcp-none', 'No MCP servers configured'));
        } else {
          const filter = el('input', 'cl-input cl-search cl-mcp-filter');
          filter.type = 'text';
          filter.placeholder = 'Filter servers…';
          filter.setAttribute('aria-label', 'Filter servers…');
          filter.dataset.filter = '';
          filter.value = v.filter;
          filter.addEventListener('input', () => { v.filter = filter.value; paintDialog(); });
          out.push(searchBox(filter));
          const groups = mcpGroups(servers, v.filter);
          if (!groups.length) { const none = el('p', 'cl-dialog-message', 'No matching servers'); none.setAttribute('role', 'status'); out.push(none); }
          else {
            const list = el('div', 'cl-mcp-list');
            for (const g of groups) {
              const grp = el('div', 'cl-mcp-group');
              grp.setAttribute('role', 'group');
              grp.setAttribute('aria-label', g.title);
              const head = el('div', 'cl-mcp-scope', g.label);
              head.setAttribute('role', 'heading');
              head.setAttribute('aria-level', '4');
              grp.append(head, ...g.rows.map((s) => mcpRowOf(v, s)));
              if (g.folded.length) {
                const t = button('cl-text-btn cl-mcp-unused', `${v.unusedOpen ? 'Hide' : 'Show'} unused (${g.folded.length})`, () => { v.unusedOpen = !v.unusedOpen; paintDialog(); });
                t.setAttribute('aria-expanded', v.unusedOpen ? 'true' : 'false');
                grp.append(t);
                if (v.unusedOpen) grp.append(...g.folded.map((s) => mcpRowOf(v, s)));
              }
              list.append(grp);
            }
            out.push(list);
          }
          if (v.focus === 'filter') { v.focus = ''; dialog.afterPaint = () => { const f = dialog && dialog.content.querySelector('.cl-mcp-filter'); if (f) f.focus(); }; }
        }
        if (d.mcpAdd === true) mcpAddIn(out);
      }
      out.push(mcpFoot());
      return out;
    }
    /* Adds Add server, which opens the panel's form: to the title bar, whether or not there are servers, as on the
       panel, or to the end of `out` in a dialog without a title bar. */
    function mcpAddIn(out) {
      const add = () => {
        dialog.mcpForm = { name: '', transport: 'stdio', command: '', args: '', env: '', url: '', headers: '', scope: 'local', busy: false, problem: '', error: '' };
        mcpSay('');
        /* The form opens with the focus in its Name box, as the panel's does. */
        dialog.afterPaint = () => { const n = dialog && dialog.content.querySelector('#cl-hook-field-mcp-name'); if (n) n.focus(); };
        paintDialog();
      };
      const b = button(dialog.slot ? 'cl-text-btn cl-hook-add' : 'cl-action cl-hook-add', null, add);
      /* Its words in their own span, hidden on a narrow page or view and then read only by a screen reader
         (claude-popup-fit.css, claude-extras.css), so it has a title too. */
      b.append(icon('add'), el('span', 'cl-hook-add-words', 'Add server'));
      b.title = 'Add server';
      if (dialog.slot) dialog.slot.append(b); else out.push(b);
    }
    /* The MCP dialog when its servers could not be read, as the panel draws it: the "Couldn't load servers:" line with
       Try again, the line saying a server was added, Add server where the host can add servers (dialog.mcpAdd), and
       Learn more about MCP. */
    function drawMcpUnread(why) {
      if (dialog.mcpForm) return drawMcpAdd(dialog.mcpForm);
      const out = [mcpLoadFailed(why), ...mcpLines(mcpOf(), null)];
      if (dialog.mcpAdd === true) mcpAddIn(out);
      out.push(mcpFoot());
      return out;
    }
    /* Learn more about MCP under a hairline, at the end of every page of the dialog, as on the panel. */
    function mcpFoot() {
      const foot = el('div', 'cl-hook-foot');
      foot.append(webLink(el('a', 'cl-link', 'Learn more about MCP'), MCP_DOCS));
      return foot;
    }
    /* Wraps a search field in a box of its own, which draws the panel's magnifier at its start (claude-extras.css). */
    function searchBox(input) {
      const box = el('div', 'cl-search-box');
      box.append(input);
      return box;
    }
    /* Couldn't load servers: with the program's words, and Try again. */
    function mcpLoadFailed(why) {
      const f = el('div', 'cl-dialog-message warn cl-mcp-failed');
      const said = el('span', null, `${MCP_FAILED} ${bidiSafe(String(why).replace(/^(Error: )+/, ''))}`);
      said.setAttribute('role', 'alert');
      f.append(said, el('br'), button('cl-text-btn cl-mcp-retry', 'Try again', () => {
        if (!dialog) return;
        if (!dialog.data) { readAgain(); return; }
        mcpOf().retrying = true;
        paintDialog();
        mcpRead();
      }));
      return f;
    }
    /* A server's row of the list: its name and state; a click, Enter or Space opens its page. */
    function mcpRowOf(v, s) {
      const row = el('div', `cl-mcp-row${s.status === 'disabled' ? ' off' : ''}`);
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.dataset.server = s.name;
      row.append(mcpNameOf(mcpShownName(s)), document.createTextNode(' '), mcpBadge(s));
      row.addEventListener('click', () => mcpOpen(v, s.name));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mcpOpen(v, s.name); } });
      return row;
    }
    /*
     * A server's page, as the panel's new look draws it: its name in the title bar with the back button, its state,
     * where it comes from or its scope and its address, its error; while its sign-in waits for the browser, Finish
     * signing in with your browser, Check connection and, where the browser may not reach this machine, the box to paste
     * the address it was sent to; its buttons (mcpServerActions) and Remove for a scope it is removed from; its tools.
     */
    function drawMcpServer(d, v, s) {
      const out = [stepHead(bidiSafe(mcpShownName(s)), () => { if (!v.busy) { mcpBack(v); paintDialog(); } }, !!v.busy)];
      out.push(...mcpLines(v, s));
      /* Its error goes under its buttons, in the box with a crossed circle that the panel's new look uses for a
         failure. */
      const error = !(dialog.mcpResult && dialog.mcpResult.warn && v.errorAt !== 'reading') && s.error ? el('div', 'cl-dialog-message warn cl-mcp-error', bidiSafe(mcpErrorLine(s.error))) : null;
      const head = el('div', 'cl-mcp-detail-head');
      head.append(mcpBadge(s));
      out.push(head);
      const facts = mcpFacts(s);
      if (facts.length) {
        const dl = el('dl', 'cl-rows cl-mcp-facts');
        for (const f of facts) {
          const dd = el('dd', `cl-value${f.code ? ' cl-mcp-code' : ''}`, bidiSafe(f.value));
          if (f.note) dd.append(document.createTextNode(' '), el('span', 'cl-help', f.note));
          dl.append(el('dt', 'cl-label', f.label), dd);
        }
        out.push(dl);
      }
      const waiting = v.signingIn === s.name && s.status !== 'connected';
      if (waiting) out.push(mcpWaiting(v, s));
      const can = mcpCan(d);
      const acts = el('div', 'cl-mcp-actions cl-mcp-detail-actions');
      for (const a of mcpServerActions(s, { can, signingIn: v.signingIn === s.name })) {
        const mine = v.busy && v.busy.server === s.name && v.busy.action === a.action;
        const b = button(`cl-action${a.primary ? ' primary' : ''}${a.removes ? ' removes' : ''}`, mine ? a.busyLabel : a.label, () => mcpDo(v, s, a.action));
        if (mine) working(b);
        b.dataset.action = a.action;
        b.disabled = !!v.busy || a.disabled === true;
        acts.append(b);
      }
      /* A plugin's server comes and goes with its plugin, not from a scope's settings. */
      if (d.mcpRemove === true && MCP_REMOVABLE.includes(s.scope) && s.source !== 'plugin' && !waiting) acts.append(mcpRemoveOf(v, s));
      if (acts.childNodes.length) out.push(acts);
      if (error) out.push(error);
      if (s.status === 'connected' && s.tools.length) {
        const t = button('cl-text-btn cl-mcp-tools-toggle', `Tools (${s.tools.length})`, () => { v.toolsOpen = !v.toolsOpen; paintDialog(); });
        t.setAttribute('aria-expanded', v.toolsOpen ? 'true' : 'false');
        if (!v.toolsOpen) out.push(t);
        else {
          const list = el('div', 'cl-mcp-tools');
          list.append(t);
          for (const tool of s.tools) {
            const row = el('div', 'cl-mcp-tool');
            row.append(el('span', 'cl-mcp-tool-name', bidiSafe(tool.name)));
            if (tool.readOnly) row.append(el('span', 'cl-mcp-tool-note', 'read-only'));
            if (tool.destructive) row.append(el('span', 'cl-mcp-tool-note destructive', 'destructive'));
            list.append(row);
          }
          out.push(list);
        }
      }
      if (v.focus === 'back') { v.focus = ''; dialog.afterPaint = () => { const b = dialog && dialog.step && dialog.step.querySelector('.cl-step-back'); if (b) b.focus(); }; }
      return out;
    }
    /* While a sign-in waits for the browser: what to do there, Check connection, the box for the address the browser
       was sent to where it may not reach this machine, and Reopen sign-in page. */
    function mcpWaiting(v, s) {
      const proxy = s.transport === 'claudeai-proxy';
      const box = el('div', 'cl-mcp-waiting');
      const say = el('span', `cl-help cl-mcp-step${proxy ? '' : ' working'}`, proxy ? 'Finish signing in with your browser, then choose “Check connection”.' : 'Finish signing in with your browser.');
      say.id = 'cl-mcp-step';
      const check = button(`cl-action${proxy ? ' primary' : ''} cl-mcp-check-connection`, 'Check connection', () => { v.signingIn = null; v.pasteBox = false; mcpDo(v, s, 'reconnect'); });
      if (proxy) check.setAttribute('aria-describedby', 'cl-mcp-step');
      check.disabled = !!v.busy;
      box.append(say, check);
      if (v.pasteBox) {
        const paste = el('div', 'cl-mcp-paste');
        const label = el('span', 'cl-help');
        label.id = 'cl-mcp-paste-label';
        label.append(el('strong', null, 'If the redirect page shows a connection error, paste the URL from your browser\'s address bar:'));
        const rowEl = el('div', 'cl-mcp-paste-row');
        const input = el('input', 'cl-input cl-mcp-paste-input');
        input.type = 'text';
        input.id = 'cl-mcp-paste';
        input.placeholder = 'http://localhost:.../callback?code=...&state=...';
        input.setAttribute('aria-labelledby', 'cl-mcp-paste-label');
        input.value = v.paste;
        if (v.pasteError) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 'cl-mcp-paste-problem'); }
        const submit = button('cl-action cl-mcp-paste-submit', 'Submit', () => mcpPaste(v, s));
        submit.disabled = !v.paste.trim();
        input.addEventListener('input', () => { v.paste = input.value; v.pasteError = ''; submit.disabled = !input.value.trim(); });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && v.paste.trim()) { e.preventDefault(); mcpPaste(v, s); } });
        rowEl.append(input, submit);
        paste.append(label, rowEl);
        if (v.pasteError) {
          const p = el('div', 'cl-mcp-problem', bidiSafe(v.pasteError));
          p.id = 'cl-mcp-paste-problem';
          p.setAttribute('role', 'alert');
          paste.append(p);
        }
        box.append(paste);
      }
      if (v.authUrl) {
        const again = button('cl-text-btn cl-mcp-reopen', 'Reopen sign-in page', () => mcpReopen(v, s));
        box.append(again);
      }
      return box;
    }
    /* Remove, then the panel's question in its place: Remove <name> from <scope> config? with Remove server and Cancel. */
    function mcpRemoveOf(v, s) {
      if (!v.confirm) {
        const b = button('cl-action removes cl-mcp-remove', 'Remove', () => { if (!v.busy) { v.confirm = true; paintDialog(); } });
        b.disabled = !!v.busy;
        return b;
      }
      const text = `Remove ${s.name} from ${s.scope} config?`;
      const ask = el('div', 'cl-confirm-row');
      ask.setAttribute('role', 'group');
      ask.setAttribute('aria-label', text);
      ask.dataset.confirm = '';
      const removing = v.busy && v.busy.server === s.name && v.busy.action === 'remove';
      const yes = button('cl-action removes', removing ? 'Removing…' : 'Remove server', () => mcpDo(v, s, 'remove'));
      if (removing) working(yes);
      const no = button('cl-action', 'Cancel', () => { if (!v.busy) { v.confirm = false; paintDialog(); } });
      yes.disabled = !!v.busy;
      no.disabled = !!v.busy;
      ask.append(el('span', 'cl-confirm-text', bidiSafe(text)), yes, no);
      return ask;
    }
    /* One of a server page's buttons, as the panel's dialog does it, then the servers read again: what it did, or why
       it failed, said over the page; Disable and Remove go back to the list. */
    function mcpDo(v, s, action) {
      if (!dialog || !dialog.mcp || v.busy) return;
      const box = dialog;
      const shown = mcpShownName(s);
      mcpSay('');
      Object.assign(v, { busy: { server: s.name, action }, errorAt: '', pasteError: '' });
      paintDialog();
      const ask = action === 'reconnect' ? change('mcpReconnect', { name: s.name })
        : action === 'disable' || action === 'enable' ? change('mcpToggle', { name: s.name, enabled: action === 'enable' })
          : action === 'signIn' ? change('mcpAuth', { name: s.name })
            : action === 'signOut' ? change('mcpClearAuth', { name: s.name })
              : change('mcpRemove', { name: s.name, scope: s.scope });
      const FAILS = { reconnect: 'Couldn’t reconnect', disable: 'Couldn’t disable the server', enable: 'Couldn’t enable the server', signIn: 'Couldn’t sign in', signOut: 'Couldn’t sign out', remove: 'Couldn’t remove the server' };
      ask.then((r) => {
        if (dialog !== box) return;
        if (action === 'reconnect') mcpSay(`Reconnected to ${shown}`);
        else if (action === 'disable') { mcpSay(`Disabled ${shown}`); v.server = null; v.signingIn = null; v.focus = 'filter'; }
        else if (action === 'enable') mcpSay(`Enabled ${shown}`);
        else if (action === 'signOut') mcpSay(`Signed out of ${s.name}`);
        else if (action === 'remove') { mcpSay(`Removed ${s.name} from ${s.scope} config. Running sessions keep it until restarted.`); v.server = null; v.signingIn = null; v.confirm = false; v.focus = 'filter'; }
        else if (r && r.requiresUserAction) Object.assign(v, { signingIn: s.name, authUrl: typeof r.authUrl === 'string' ? r.authUrl : '', pasteBox: r.localhostRedirectMayFail === true, paste: '' });
        else mcpSay('Signed in');
      }, (err) => {
        if (dialog !== box) return;
        mcpSay(mcpWhy(err, FAILS[action]), true);
        if (action === 'reconnect' || action === 'enable') v.errorAt = 'reading';
        if (action === 'remove') v.confirm = false;
      }).then(() => {
        if (dialog !== box) return;
        v.busy = null;
        paintDialog();
        /* Signing in reads the servers again only once it is done; the reads while it waits come every MCP_POLL_MS. */
        if (action === 'signIn' && v.signingIn === s.name) return undefined;
        return mcpRead().then(() => { if (dialog === box && v.errorAt === 'reading') { v.errorAt = 'read'; paintDialog(); } });
      });
    }
    /* The address the browser was sent to, pasted: given to the program, then the server connected again. */
    function mcpPaste(v, s) {
      if (!dialog || v.busy || !v.paste.trim()) return;
      const box = dialog;
      v.pasteError = '';
      change('mcpCallback', { name: s.name, url: v.paste.trim() }).then(() => {
        if (dialog !== box) return;
        v.paste = '';
        v.signingIn = null;
        v.pasteBox = false;
        mcpDo(v, s, 'reconnect');
      }, (err) => {
        if (dialog !== box) return;
        v.pasteError = mcpWhy(err, 'Couldn’t submit the callback URL');
        paintDialog();
        const input = dialog.content.querySelector('.cl-mcp-paste-input');
        if (input) input.focus();
      });
    }
    /* Reopen sign-in page: the sign-in starts again where the last one failed, else its page opens again. */
    function mcpReopen(v, s) {
      const box = dialog;
      const link = v.authUrl;
      change('mcpCallback', { name: s.name, url: '' }).catch(() => undefined).then((r) => {
        if (dialog !== box) return;
        if (r && r.lastSignInFailed) { v.signingIn = null; mcpDo(v, s, 'signIn'); return; }
        if (link && typeof deps.openLink === 'function') deps.openLink(link);
      });
    }
    /* Add MCP server, the panel's form: the name, the transport, the command with its arguments and environment or the
       URL with its headers, and the scope; a field that is not right says why under it. */
    function drawMcpAdd(f) {
      const out = [stepHead('Add MCP server', () => { if (!f.busy) { dialog.mcpForm = null; paintDialog(); } }, f.busy)];
      const text = (key, prop, label, kind = 'text', placeholder = '') => hookField(f, { key, label, kind, ...(placeholder ? { placeholder, required: true } : {}) }, f[prop],
        (v) => { f[prop] = v; if (f.problem === key) { f.problem = ''; f.error = ''; } });
      out.push(text('mcp-name', 'name', 'Name', 'text', 'example-tools'));
      out.push(hookChoice(f, 'Transport', MCP_TRANSPORTS, f.transport, (v) => { f.transport = v; f.problem = ''; f.error = ''; paintDialog(); }, 'cl-mcp-transport'));
      if (f.transport === 'stdio') {
        out.push(text('mcp-command', 'command', 'Command', 'text', 'npx'),
          text('mcp-args', 'args', 'Arguments (one per line)', 'lines'),
          text('mcp-env', 'env', 'Environment variables (KEY=value, one per line)', 'lines'));
      } else {
        out.push(text('mcp-url', 'url', 'URL', 'text', 'https://example.com/mcp'),
          text('mcp-headers', 'headers', 'Headers (Header-Name: value, one per line)', 'headerLines'));
      }
      const scope = hookChoice(f, 'Scope', MCP_SCOPES, f.scope, (v) => { f.scope = v; paintDialog(); }, 'cl-mcp-scope');
      if (f.scope === 'project') scope.append(el('div', 'cl-rule-banner', MCP_PROJECT_NOTE));
      out.push(scope);
      if (f.error && !f.problem) { const e = el('div', 'cl-dialog-message warn', bidiSafe(f.error)); e.setAttribute('role', 'alert'); out.push(e); }
      const acts = el('div', 'cl-memory-actions cl-hook-actions');
      const go = button('cl-action primary', f.busy ? 'Adding…' : 'Add server', () => mcpSubmit(f));
      if (f.busy) working(go);
      go.disabled = f.busy;
      acts.append(go);
      out.push(acts, mcpFoot());
      return out;
    }
    /* Adds the form's server ('claudeOp' mcpAdd): then back on the list with the panel's line that says so. */
    function mcpSubmit(f) {
      if (!dialog || dialog.mcpForm !== f || f.busy) return;
      const r = mcpAddOf(f);
      if (!r.server) { f.problem = r.problem; f.error = r.error; paintDialog(); return; }
      Object.assign(f, { busy: true, problem: '', error: '' });
      paintDialog();
      change('mcpAdd', r.server).then((data) => {
        if (!dialog || dialog.mcpForm !== f) return;
        dialog.mcpForm = null;
        dialog.mcpResult = { text: `Added ${r.server.name} to ${(data && typeof data.scope === 'string' && data.scope) || r.server.scope} config. It will be available in new sessions.` };
        paintDialog();
        /* With no servers read yet (no dialog.data), the dialog asks for them again from the start (readAgain). */
        if (dialog.data) mcpRead(); else readAgain();
      }, (err) => {
        if (!dialog || dialog.mcpForm !== f) return;
        f.busy = false;
        f.error = String((err && err.message) || 'Couldn’t add the server');
        paintDialog();
      });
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
        /* The mode being picked shows the ring in place of its check mark. */
        else if (saving === `mode:${m.value}`) working(mark);
        o.append(mark);
        group.append(o);
      }
      mode.append(group);
      const over = section('Overrides');
      const row = el('div', 'cl-switch-row');
      const fallback = el('span', `cl-switch-label${v.fallback.locked ? ' inert' : ''}`, 'Allow unsandboxed fallback');
      if (saving === 'fallback') working(fallback);
      row.append(fallback,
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
      if (saving === 'exclude') { add.setAttribute('aria-busy', 'true'); working(add); }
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
        r.append(rowsOf(v.restrictions.map(([label, values]) => ({ label, entries: values }))));
        out.push(r);
      }
      return out;
    }

    /* ---------- Permission rules ---------- */

    /* The Save for the panel chose last, kept for the next rule added as the panel keeps it. */
    const DESTINATION_KEY = 'agent-tower-claude-permission-destination';
    const lastDestination = () => {
      try { const v = window.localStorage.getItem(DESTINATION_KEY); if (RULE_DESTINATIONS.some((x) => x.value === v)) return v; } catch (_) { /* no storage */ }
      return 'localSettings';
    };
    const keepDestination = (v) => { try { window.localStorage.setItem(DESTINATION_KEY, v); } catch (_) { /* no storage */ } };
    /* The dialog's page beside its data: the list, the form that adds a rule, or the question before one is removed. */
    const rules = () => dialog.rules || (dialog.rules = { view: 'list', behavior: '', entry: null, text: '', destination: lastDestination(), busy: false, error: '', problem: '', notes: [], said: '' });
    function ruleDone(data, said, notes) {
      const r = rules();
      r.busy = false;
      if (data && typeof data === 'object' && Array.isArray(data.rules)) dialog.data = data;
      r.notes = [...notes, ...(data && data.pending && data.notice ? [String(data.notice)] : [])];
      r.said = data && data.pending ? '' : said;
      r.view = 'list';
      r.entry = null;
      r.text = '';
      r.error = '';
      paintDialog();
    }
    function ruleFailed(err) {
      const r = rules();
      r.busy = false;
      r.error = String((err && err.message) || 'unknown error').split('\n')[0];
      paintDialog();
      post({ type: 'claudeDialog', kind: 'permissions', seq: dialog.seq, again: true });
    }
    function addRule() {
      const r = rules();
      if (r.busy) return;
      const text = r.text.trim();
      if (!text) { r.problem = 'Rule is required.'; paintDialog(); return; }
      r.problem = '';
      r.busy = true;
      r.error = '';
      keepDestination(r.destination);
      const before = dialog.data && Array.isArray(dialog.data.offInAutoMode) ? dialog.data.offInAutoMode.length : Infinity;
      paintDialog();
      change('ruleAdd', { rules: [text], behavior: r.behavior, destination: r.destination }).then((data) => {
        if (!dialog || dialog.kind !== 'permissions') return;
        const warnings = (data && Array.isArray(data.warnings) ? data.warnings : []).map((w) => bidiSafe(w));
        const off = r.behavior === 'allow' && data && Array.isArray(data.offInAutoMode) && data.offInAutoMode.length > before ? [`Off in ${deps.mode && deps.mode() === 'plan' ? 'plan' : 'auto'} mode`] : [];
        ruleDone(data, ['Rule added', ...off, ...warnings].join('. '), warnings);
      }, (err) => { if (dialog && dialog.kind === 'permissions') ruleFailed(err); });
    }
    function removeRule() {
      const r = rules();
      if (r.busy || !r.entry) return;
      r.busy = true;
      r.error = '';
      paintDialog();
      const e = r.entry;
      change('ruleRemove', { rule: e.rule, behavior: e.behavior, source: e.source }).then((data) => {
        if (dialog && dialog.kind === 'permissions') ruleDone(data, 'Rule removed', []);
      }, (err) => { if (dialog && dialog.kind === 'permissions') ruleFailed(err); });
    }
    /* A rule's text and the program's reading of it (its emphasis in bold). */
    function ruleWords(line, extra) {
      const main = el('span', 'cl-rule-main');
      main.append(el('span', 'cl-rule-text', line.text));
      if (line.description) {
        const p = el('span', 'cl-rule-desc', line.description.prefix);
        if (line.description.emphasis !== undefined) p.append(el('strong', null, line.description.emphasis));
        if (line.description.suffix !== undefined) p.append(document.createTextNode(line.description.suffix));
        main.append(p);
      }
      for (const x of extra || []) main.append(x);
      return main;
    }
    function drawPermissions(d) {
      const r = rules();
      const v = permissionView(d, typeof deps.mode === 'function' ? deps.mode() : '');
      const out = [];
      if (r.view === 'remove' && r.entry) {
        const panel = el('div', 'cl-rule-panel');
        panel.setAttribute('role', 'group');
        panel.setAttribute('aria-label', `Remove ${r.entry.behavior} rule?`);
        panel.append(el('h3', 'cl-rule-panel-title', `Remove ${r.entry.behavior} rule?`));
        const line = { text: bidiSafe(r.entry.rule), description: plainBash(r.entry) ? null : readingOf(r.entry.description) };
        const confirm = el('div', 'cl-rule-confirm');
        confirm.append(ruleWords(line, [el('span', 'cl-rule-source', `From ${bidiSafe(r.entry.sourceLabel || r.entry.source)}`)]));
        panel.append(confirm, el('p', 'cl-rule-note', 'The rule is deleted from its settings file and stops applying to this session once Claude Code has re-read its settings.'));
        if (r.error) panel.append(statusLine(`Couldn’t remove the rule: ${bidiSafe(r.error)}`, 'cl-done warn'));
        const acts = el('div', 'cl-rule-buttons');
        acts.append(atRest(button('cl-action primary', null, () => removeRule()), 'Remove rule', r.busy && 'Removing…'), button('cl-action', 'Cancel', () => { if (!r.busy) { r.view = 'list'; r.error = ''; paintDialog(); } }));
        if (r.busy) acts.setAttribute('data-busy', '');
        panel.append(acts);
        out.push(panel);
        return out;
      }
      if (r.view === 'add') {
        const panel = el('div', 'cl-rule-panel');
        panel.append(el('h3', 'cl-rule-panel-title', `Add ${RULE_TITLES[r.behavior].toLowerCase()} rule`));
        const note = el('p', 'cl-rule-note', 'A permission rule is a tool name, optionally followed by a specifier in parentheses, e.g. ');
        note.append(el('code', null, 'WebFetch'), document.createTextNode(' or '), el('code', null, 'Bash(ls *)'), document.createTextNode('.'));
        panel.append(note);
        const input = el('input', 'cl-input cl-rule-input');
        input.type = 'text';
        input.placeholder = 'Enter permission rule…';
        input.setAttribute('aria-label', 'Permission rule');
        input.value = r.text;
        input.readOnly = r.busy;
        if (r.problem) input.setAttribute('aria-invalid', 'true');
        input.addEventListener('input', () => { r.text = input.value; if (r.problem) { r.problem = ''; } });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addRule(); } });
        panel.append(input);
        if (r.problem) panel.append(statusLine(r.problem, 'cl-done warn'));
        const row = el('label', 'cl-rule-destination');
        row.append(el('span', null, 'Save for'));
        const select = el('select', 'cl-rule-select');
        for (const o of RULE_DESTINATIONS) {
          const opt = el('option', null, o.label);
          opt.value = o.value;
          opt.title = o.title;
          if (o.value === r.destination) opt.selected = true;
          select.append(opt);
        }
        select.value = r.destination;
        select.disabled = r.busy;
        select.addEventListener('change', () => { if (RULE_DESTINATIONS.some((x) => x.value === select.value)) r.destination = select.value; });
        row.append(select);
        panel.append(row);
        if (r.error) panel.append(statusLine(`Couldn’t add the rule: ${bidiSafe(r.error)}`, 'cl-done warn'));
        const acts = el('div', 'cl-rule-buttons');
        acts.append(atRest(button('cl-action primary', null, () => addRule()), 'Add rule', r.busy && 'Adding…'), button('cl-action', 'Cancel', () => { if (!r.busy) { r.view = 'list'; r.error = ''; r.problem = ''; paintDialog(); } }));
        if (r.busy) acts.setAttribute('data-busy', '');
        panel.append(acts);
        out.push(panel, el('p', 'cl-rule-scope', 'Rules you add or remove here are written to the settings file you choose.'));
        if (!r.busy && typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { const i = dialog && dialog.content.querySelector('.cl-rule-input'); if (i && document.activeElement !== i) i.focus(); });
        return out;
      }
      for (const b of v.banners) out.push(el('div', `cl-rule-banner${b.locked ? ' locked' : ''}`, b.text));
      if (r.notes.length) {
        const box = el('div', 'cl-rule-banner');
        for (const n of r.notes) box.append(el('div', null, n));
        out.push(box);
      }
      if (r.said) out.push(statusLine(r.said, 'cl-done quiet'));
      if (v.empty) {
        const e = el('div', 'cl-rule-empty');
        e.append(el('p', null, v.emptyText));
        if (v.hint) e.append(el('p', 'cl-help', v.hint));
        out.push(e);
      } else if (v.leftOut) out.push(el('p', 'cl-rule-note', 'This list leaves out allow rules that are off in auto mode.'));
      for (const s of v.sections) {
        const sec = el('div', 'cl-rule-section');
        const head = el('div', 'cl-rule-heading');
        const h = el('span', 'cl-rule-heading-text', s.title);
        h.setAttribute('role', 'heading');
        h.setAttribute('aria-level', '4');
        head.append(h);
        if (v.canEdit) {
          const add = button('cl-text-btn cl-rule-add', null, () => { Object.assign(r, { view: 'add', behavior: s.behavior, text: '', error: '', problem: '', notes: [], said: '' }); paintDialog(); });
          add.append(icon('add'), document.createTextNode('Add rule'));
          add.setAttribute('aria-label', `Add rule to ${RULE_TITLES[s.behavior]}`);
          head.append(add);
        }
        sec.append(head);
        for (const line of s.lines) {
          if (line.kind === 'source') {
            const src = el('div', 'cl-rule-item source');
            src.append(el('span', `cl-rule-source${line.locked ? ' locked' : ''}`, line.text));
            if (line.readOnly) src.append(el('span', 'cl-rule-readonly', line.readOnly));
            sec.append(src);
            continue;
          }
          const item = el('div', `cl-rule-item rule${line.notInEffect || line.offIn ? ' off' : ''}`);
          item.append(ruleWords(line, line.offIn ? [el('span', 'cl-rule-desc', `Off in ${line.offIn} mode`)] : []));
          if (line.notInEffect) item.append(el('span', 'cl-rule-source', 'Not in effect'));
          if (line.removable) {
            const rm = button('cl-action cl-rule-remove', 'Remove', () => { Object.assign(r, { view: 'remove', entry: line.rule, error: '', notes: [], said: '' }); paintDialog(); });
            rm.setAttribute('aria-label', `Remove ${s.behavior} rule ${line.text}`);
            rm.setAttribute('aria-description', line.origin);
            item.append(rm);
          }
          sec.append(item);
        }
        out.push(sec);
      }
      const ws = el('div', 'cl-rule-section');
      const wh = el('div', 'cl-rule-heading');
      const wt = el('span', 'cl-rule-heading-text', v.workspace.title);
      wt.setAttribute('role', 'heading');
      wt.setAttribute('aria-level', '4');
      wh.append(wt);
      ws.append(wh);
      for (const row of v.workspace.rows) {
        const item = el('div', 'cl-rule-item');
        const main = el('span', 'cl-rule-main');
        main.append(el('span', 'cl-rule-text', row.text), el('span', 'cl-rule-desc', row.from));
        item.append(main);
        ws.append(item);
      }
      out.push(ws);
      return out;
    }

    /* ---------- Memory ---------- */

    /* The dialog's page beside its data: the page it opened at and the one it shows, the memory open on its own page with
       its text, the text being edited, what is being done, the question before a delete, and the lines it leaves. */
    const mem = () => {
      if (!dialog.memory) dialog.memory = { view: 'list' };
      const m = dialog.memory;
      if (!m.start) Object.assign(m, { start: m.view === 'instructions' ? 'instructions' : 'memory', page: m.view === 'instructions' ? 'instructions' : 'memory', row: null, file: null,
        editing: null, busy: '', confirm: false, error: '', notice: '', said: '', setting: '' });
      m.view = m.row ? 'detail' : m.page === m.start ? 'list' : m.page;
      return m;
    };
    const messageLine = (err) => String((err && err.message) || err || 'unknown').replace(/[ \t]*[\t\v\f\n\r]+[ \t]*/g, ' ');
    function readMemory(m, row) {
      m.file = null;
      m.error = '';
      change('memoryRead', { row }).then((f) => {
        if (!dialog || dialog.memory !== m || m.row !== row) return;
        m.file = f && typeof f === 'object' ? { content: String(f.content || ''), version: f.version, editable: f.editable !== false } : null;
        paintDialog();
      }, (err) => { if (dialog && dialog.memory === m && m.row === row) { m.error = messageLine(err); paintDialog(); } });
    }
    function rereadMemory() { if (dialog) post({ type: 'claudeDialog', kind: 'memory', seq: dialog.seq, again: true }); }
    function memoryPick(item) {
      const m = mem();
      m.error = '';
      m.notice = '';
      m.said = '';
      if (item.kind === 'toggle') {
        if (!item.toggleable || m.setting) return;
        const want = !item.enabled;
        m.setting = item.setting;
        const key = item.setting === 'autoMemoryEnabled' ? 'autoMemory' : 'autoDream';
        dialog.data = { ...dialog.data, [key]: { ...dialog.data[key], enabled: want } };
        paintDialog();
        change('memorySetting', { setting: item.setting, enabled: want }).then((data) => {
          if (!dialog || dialog.memory !== m) return;
          m.setting = '';
          if (data && typeof data === 'object' && Array.isArray(data.files)) dialog.data = data;
          m.notice = data && data.pending ? String(data.notice || '') : '';
          paintDialog();
        }, (err) => {
          if (!dialog || dialog.memory !== m) return;
          m.setting = '';
          m.error = `The change may not be saved: ${messageLine(err)}`;
          paintDialog();
          rereadMemory();
        });
        return;
      }
      if (item.kind === 'instructions') { m.page = 'instructions'; paintDialog(); return; }
      if (item.kind === 'memory') { m.row = item.row; m.editing = null; m.confirm = false; readMemory(m, item.row); paintDialog(); return; }
      if (item.kind === 'link') { if (typeof deps.openLink === 'function') deps.openLink(item.row.url); return; }
      if (item.kind === 'file') {
        change('instructionsOpen', { row: item.row }).then(() => {}, (err) => { if (dialog && dialog.memory === m) { m.error = `Couldn’t open the file: ${messageLine(err)}`; paintDialog(); } });
        return;
      }
      if (item.kind === 'folder') {
        change('memoryFolderOpen', { row: item.row }).then((r) => {
          if (!dialog || dialog.memory !== m || !r || !r.missing) return;
          m.notice = `${memoryFolderName(item.row)} doesn’t exist yet. Claude creates it on first use.`;
          m.said = m.notice;
          paintDialog();
        }, (err) => { if (dialog && dialog.memory === m) { m.error = messageLine(err); paintDialog(); } });
      }
    }
    /* Back from a memory's own page, or from the Instructions page to the Memory page; false where there is no back. */
    function memoryBack(m) {
      if (m.busy) return true;
      if (m.row) {
        if (m.confirm) m.confirm = false;
        else if (m.editing !== null) { m.editing = null; m.error = ''; }
        else { m.row = null; m.file = null; m.error = ''; }
        return true;
      }
      if (m.page !== m.start) { m.page = m.start; m.error = ''; m.notice = ''; return true; }
      return false;
    }
    function saveMemory(m) {
      if (!m.row || !m.file || m.editing === null || m.busy) return;
      const original = m.file.content.replace(/\r\n/g, '\n');
      if (m.editing === original) return;
      const eol = /^[^\n]*\r\n/.test(m.file.content) ? '\r\n' : '\n';
      m.busy = 'saving';
      m.error = '';
      paintDialog();
      change('memoryWrite', { row: m.row, content: m.editing.replace(/\r?\n/g, eol), version: m.file.version }).then((f) => {
        if (!dialog || dialog.memory !== m) return;
        m.busy = '';
        m.file = { content: String((f && f.content) || ''), version: f && f.version, editable: true };
        m.editing = null;
        m.said = 'Memory saved';
        paintDialog();
        rereadMemory();
      }, (err) => { if (dialog && dialog.memory === m) { m.busy = ''; m.error = messageLine(err); paintDialog(); } });
    }
    function deleteMemory(m) {
      if (!m.row || !m.file || m.busy) return;
      m.busy = 'deleting';
      m.error = '';
      paintDialog();
      change('memoryDelete', { row: m.row, version: m.file.version }).then((data) => {
        if (!dialog || dialog.memory !== m) return;
        m.busy = '';
        m.row = null;
        m.file = null;
        m.confirm = false;
        if (data && typeof data === 'object' && Array.isArray(data.files)) dialog.data = data;
        m.error = data && data.indexError ? messageLine(data.indexError) : '';
        m.said = 'Memory deleted';
        paintDialog();
      }, (err) => { if (dialog && dialog.memory === m) { m.busy = ''; m.error = messageLine(err); paintDialog(); } });
    }
    /* The step head of a page inside the dialog, in the title bar in place of the dialog's title as the panel's new look
       puts it: a back button and the page's name. What it gives back stands where it was, hidden. */
    function stepHead(title, onBack, disabled) {
      const head = el('span', 'cl-step-head');
      const back = button('cl-icon-btn cl-step-back', null, onBack);
      back.setAttribute('aria-label', 'Back to list');
      back.disabled = !!disabled;
      back.append(icon('chevron-left'));
      const h = el('h3', 'cl-step-title', title);
      h.title = title;
      head.append(back, h);
      const mark = el('span', 'cl-step-mark');
      mark.hidden = true;
      if (dialog && dialog.step) { dialog.step.append(head); dialog.titleEl.hidden = true; return mark; }
      return head;
    }
    function drawMemoryDetail(m) {
      const out = [stepHead(bidiSafe(m.row.name), () => { memoryBack(m); paintDialog(); }, !!m.busy)];
      const meta = [bidiSafe(m.row.type || ''), Number.isFinite(m.row.modifiedMs) ? memoryAgo(m.row.modifiedMs, at()) : ''].filter(Boolean).join(' · ');
      if (meta) out.push(el('div', 'cl-memory-meta', meta));
      const editing = m.editing !== null && m.file !== null;
      if (m.error) {
        const e = el('div', 'cl-dialog-message warn', `${m.error} `);
        e.setAttribute('role', 'alert');
        e.append(button('cl-text-btn', editing ? 'Reload and keep my edits' : 'Reload', () => { const keep = m.editing; m.error = ''; readMemory(m, m.row); m.editing = keep; paintDialog(); }));
        out.push(e);
      }
      if (m.file === null && !m.error) out.push(working(el('p', 'cl-help', 'Loading…')));
      if (editing) {
        const area = el('textarea', 'cl-input cl-memory-text');
        area.value = m.editing;
        area.rows = 12;
        area.spellcheck = false;
        area.setAttribute('aria-label', `${bidiSafe(m.row.name)} text`);
        area.disabled = !!m.busy;
        area.addEventListener('input', () => { m.editing = area.value; const save = dialog && dialog.content.querySelector('.cl-memory-save'); if (save) save.disabled = m.editing === m.file.content.replace(/\r\n/g, '\n') || !!m.busy; });
        area.addEventListener('keydown', (e) => { altEnterIn(e, area); });
        out.push(area);
      } else if (m.file !== null) {
        const shown = memoryShown(m.file.content.replace(/\r\n/g, '\n'));
        const pre = el('pre', 'cl-memory-text', shown.text);
        pre.tabIndex = 0;
        out.push(pre);
        if (shown.hidden) out.push(el('p', 'cl-help warn', 'This memory contains hidden characters. They are spelled out above and kept in the file.'));
        if (!m.file.editable) out.push(el('p', 'cl-help', 'This file is not plain text, so it can only be edited in the editor.'));
      }
      if (m.file !== null || m.error) {
        const acts = el('div', 'cl-memory-actions');
        if (editing) {
          const save = button('cl-action primary cl-memory-save', m.busy === 'saving' ? 'Saving…' : 'Save', () => saveMemory(m));
          if (m.busy === 'saving') working(save);
          save.disabled = !!m.busy || m.editing === m.file.content.replace(/\r\n/g, '\n');
          const cancel = button('cl-action', 'Cancel', () => { memoryBack(m); paintDialog(); });
          cancel.disabled = !!m.busy;
          acts.append(save, cancel);
        } else {
          /* The question before a delete takes the place of the main answer, as the panel's does. */
          const edit = button(m.confirm ? 'cl-action' : 'cl-action primary', 'Edit', () => { if (m.file) { m.editing = m.file.content.replace(/\r\n/g, '\n'); paintDialog(); } });
          edit.disabled = m.file === null || !m.file.editable || !!m.busy;
          const open = button('cl-action', 'Open in editor', () => { change('memoryOpen', { row: m.row }).then(() => {}, (err) => { if (dialog && dialog.memory === m) { m.error = messageLine(err); paintDialog(); } }); });
          open.disabled = !!m.busy;
          acts.append(edit, open);
          if (m.file !== null && m.row.deletable !== false) {
            if (!m.confirm) {
              const del = button('cl-action', 'Delete', () => { m.confirm = true; paintDialog(); });
              del.disabled = !!m.busy;
              acts.append(del);
            } else {
              const ask = el('div', 'cl-confirm-row');
              ask.setAttribute('role', 'group');
              const text = `Delete ${bidiSafe(m.row.name)}? This cannot be undone.`;
              ask.setAttribute('aria-label', text);
              const yes = button('cl-action removes', m.busy === 'deleting' ? 'Deleting…' : 'Delete memory', () => deleteMemory(m));
              if (m.busy === 'deleting') working(yes);
              const no = button('cl-action', 'Cancel', () => { m.confirm = false; paintDialog(); });
              yes.disabled = !!m.busy;
              no.disabled = !!m.busy;
              ask.append(el('span', 'cl-confirm-text', text), yes, no);
              acts.append(ask);
            }
          }
        }
        out.push(acts);
      }
      if (m.said) out.push(statusLine(m.said, 'cl-done quiet'));
      return out;
    }
    function drawMemory(d) {
      const m = mem();
      if (m.row) return drawMemoryDetail(m);
      const v = memoryView(d, m.page, at());
      const out = [];
      if (m.page !== m.start) out.push(stepHead(m.page === 'instructions' ? 'Instructions' : 'Memory', () => { memoryBack(m); paintDialog(); }));
      const list = el('div', 'cl-memory-list');
      list.setAttribute('role', 'listbox');
      list.setAttribute('aria-label', m.page === 'instructions' ? 'Instructions' : 'Memory');
      const option = (cls, item) => {
        const b = button(`cl-memory-row ${cls}`, null, () => memoryPick(item));
        b.setAttribute('role', 'option');
        return b;
      };
      /* As the panel lays them out: a line under the switches, and one between the memories and the folders and links;
         where there is no memory, the words that say so stand there instead. */
      let before = '';
      const emptyLine = () => el('p', 'cl-help cl-memory-empty', v.empty);
      let emptyShown = !(m.page === 'memory' && v.empty);
      const memories = v.rows.some((r) => r.kind === 'memory');
      for (const item of v.rows) {
        const group = item.kind === 'toggle' ? 'toggle' : item.kind === 'folder' || item.kind === 'link' ? 'other' : 'main';
        if (group === 'other' && !emptyShown) { list.append(emptyLine()); emptyShown = true; }
        if ((before === 'toggle' && group !== 'toggle') || (memories && group === 'other' && before && before !== 'other')) list.append(el('div', 'cl-memory-sep'));
        before = group;
        if (item.kind === 'toggle') {
          /* The row picks as its switch does; a click on the switch is the switch's own. */
          const b = el('div', `cl-memory-row toggle${item.toggleable ? '' : ' inert'}`);
          b.setAttribute('role', 'option');
          b.addEventListener('click', (e) => { if (e.target && typeof e.target.closest === 'function' && e.target.closest('.cl-switch')) return; memoryPick(item); });
          if (item.toggleable) b.setAttribute('aria-checked', item.enabled ? 'true' : 'false');
          else b.setAttribute('aria-disabled', 'true');
          const words = el('span', 'cl-memory-words');
          const label = el('span', 'cl-memory-label', item.label);
          /* While its switch is saved, its label has the ring at the end of its row. */
          if (m.setting === item.setting) working(label);
          words.append(label);
          if (item.toggleable) {
            if (item.detail) words.append(el('span', 'cl-memory-desc', item.detail));
          } else words.append(el('span', `cl-memory-desc${/, set by /.test(item.status) ? ' locked' : ''}`, item.status));
          b.append(words, switchOf({ on: item.enabled, label: item.label, locked: item.toggleable ? '' : item.status || 'locked', busy: !!m.setting, onToggle: item.toggleable ? () => memoryPick(item) : null }));
          list.append(b);
          continue;
        }
        const b = option(item.kind, item);
        const words = el('span', 'cl-memory-words');
        const head = el('span', 'cl-memory-head');
        head.append(el('span', 'cl-memory-label', item.label));
        /* The way to Instructions and an instruction file say where they lead beside their name; a memory says its
           type and age there, and what it is about under it. */
        const beside = item.kind === 'instructions' || item.kind === 'file';
        if (item.meta) head.append(el('span', 'cl-memory-meta', item.meta));
        if (beside && item.description) head.append(el('span', 'cl-memory-meta cl-memory-path', item.description));
        words.append(head);
        if (!beside && item.description) words.append(el('span', 'cl-memory-desc', item.description));
        b.append(words);
        if (m.page === 'memory') b.append(icon('chevron-right'));
        list.append(b);
      }
      if (!emptyShown) list.append(emptyLine());
      out.push(list);
      if (m.error) { const e = el('div', 'cl-dialog-message warn', m.error); e.setAttribute('role', 'alert'); out.push(e); }
      if (m.notice) out.push(statusLine(m.notice, 'cl-done warn'));
      else if (m.said) out.push(statusLine(m.said, 'cl-done quiet'));
      return out;
    }

    /* ---------- Hooks ---------- */

    /* The dialog's page beside its data: the list, a hook's page (shown, or its form when it can be edited here), the
       form that adds one, what is being done, and the lines and the box it leaves. */
    const hk = () => dialog.hooks || (dialog.hooks = { view: 'list', row: null, hasMatchers: false, form: null, busy: false, error: '', problem: '', confirm: false, notice: '', said: '', box: null });
    const SOURCE_LOWER = Object.freeze({ userSettings: 'user', projectSettings: 'project', localSettings: 'local' });
    function hookSubmit(h) {
      if (h.busy || !h.form) return;
      const editing = h.view === 'edit' ? h.row : null;
      const catalog = Array.isArray(dialog.data && dialog.data.eventCatalog) ? dialog.data.eventCatalog : [];
      const original = editing && editing.editable ? editing.editable.config : undefined;
      const made = hookOf(hookIf(h.form.event, original).dropped ? { ...h.form, fields: { ...h.form.fields, if: '' } } : h.form, original);
      if (!made.ok) { h.error = made.error; h.problem = made.key; paintDialog(); return; }
      const ev = catalog.find((e) => e.name === h.form.event);
      const matcher = (ev && ev.supportsMatcher === true) || (editing && h.form.event === editing.event) ? h.form.matcher : '';
      let edit;
      if (editing) {
        const before = hookOf(hookFormOf({ config: editing.editable.config }, catalog), editing.editable.config);
        if (h.form.event === editing.event && matcher === editing.editable.matcher && before.ok && JSON.stringify(before.hook) === JSON.stringify(made.hook)) { h.view = 'list'; h.row = null; paintDialog(); return; }
        edit = { op: 'replace', source: editing.source, event: h.form.event, matcher, hook: made.hook, target: { event: editing.event, matcher: editing.editable.matcher, hook: editing.editable.config } };
      } else edit = { op: 'add', source: h.form.source, event: h.form.event, matcher, hook: made.hook };
      hookEdit(h, edit);
    }
    function hookEdit(h, edit) {
      h.busy = true;
      h.error = '';
      h.problem = '';
      paintDialog();
      change('hookEdit', { edit }).then((data) => {
        if (!dialog || dialog.hooks !== h) return;
        h.busy = false;
        if (data && typeof data === 'object' && Array.isArray(data.hooks)) dialog.data = data;
        h.notice = data && data.pending ? String(data.notice || '') : '';
        h.said = data && data.pending ? '' : edit.op === 'remove' ? 'Hook removed' : 'Hook saved';
        Object.assign(h, { view: 'list', row: null, form: null, confirm: false });
        paintDialog();
      }, (err) => {
        if (!dialog || dialog.hooks !== h) return;
        h.busy = false;
        h.confirm = false;
        const refusal = err && err.result && err.result.refusal;
        if (refusal && typeof refusal.file === 'string') {
          h.box = { title: 'Couldn’t change the settings file', message: String(err.message || '').split('\n')[0], detail: [bidiSafe(refusal.file)], closeLabel: 'Close',
            actions: [{ label: 'Open settings file', primary: true, run: () => { h.box = null; paintDialog(); change('settingsFileOpen', { file: refusal.file }).catch(() => {}); } },
              { label: 'Copy error', run: () => copyText(err.detail || err.message) }] };
        } else h.error = String((err && err.message) || 'Couldn’t save the hook').split('\n')[0];
        paintDialog();
        post({ type: 'claudeDialog', kind: 'hooks', seq: dialog.seq, again: true });
      });
    }
    /* A field of the form, as the panel draws each kind. */
    function hookField(h, spec, value, onChange) {
      const id = `cl-hook-field-${spec.key}`;
      if (spec.kind === 'check') {
        const row = el('label', 'cl-hook-check');
        const box = el('input');
        box.type = 'checkbox';
        box.checked = value === 'true';
        box.disabled = h.busy;
        box.addEventListener('change', () => onChange(box.checked ? 'true' : ''));
        row.append(box, document.createTextNode(spec.label));
        return row;
      }
      if (spec.choices) return hookChoice(h, spec.label, spec.choices, value, (v) => { onChange(v); paintDialog(); }, id);
      const field = el('div', 'cl-hook-field');
      field.append(hookLabel(spec.label, id));
      const multi = ['textarea', 'lines', 'headerLines', 'json'].includes(spec.kind);
      const input = el(multi ? 'textarea' : 'input', `cl-input cl-hook-input${multi ? ' multi' : ''}`);
      if (!multi) { input.type = 'text'; if (spec.kind === 'number') input.inputMode = 'numeric'; }
      if (multi) input.rows = spec.kind === 'textarea' ? 3 : 2;
      /* A field one can leave empty gives its example as one, as the panel's new look does. */
      if (spec.placeholder) input.placeholder = spec.required ? spec.placeholder : `For example ${spec.placeholder}`;
      input.spellcheck = false;
      input.addEventListener('input', () => onChange(input.value));
      if (multi) input.addEventListener('keydown', (e) => { altEnterIn(e, input); });
      input.id = id;
      input.value = value;
      input.disabled = h.busy;
      if (h.problem === spec.key) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', `${id}-problem`); }
      field.append(input);
      if (h.problem === spec.key && h.error) { const p = statusLine(bidiSafe(h.error), 'cl-done warn'); p.id = `${id}-problem`; field.append(p); }
      return field;
    }
    /* A choice as the panel's new look draws Save to, Event, Type and Shell: a list to pick from, and under it what the
       one picked is. */
    function hookChoice(h, label, options, value, onChange, id) {
      const field = el('div', 'cl-hook-field');
      const at = id || `cl-hook-choice-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
      const l = el('label', 'cl-hook-label', label);
      l.htmlFor = at;
      const select = el('select', 'cl-rule-select cl-hook-select');
      select.id = at;
      for (const o of options) { const opt = el('option', null, o.label); opt.value = o.value; if (o.value === value) opt.selected = true; select.append(opt); }
      select.value = value;
      select.disabled = h.busy;
      select.addEventListener('change', () => { if (!h.busy && options.some((o) => o.value === select.value)) onChange(select.value); });
      field.append(l, select);
      const picked = options.find((o) => o.value === value);
      if (picked && picked.description) {
        const note = el('div', 'cl-hook-note', picked.description);
        note.id = `${at}-note`;
        select.setAttribute('aria-describedby', note.id);
        field.append(note);
      }
      return field;
    }
    /* A field's name, its part in brackets quieter, as the panel's new look writes it. */
    function hookLabel(text, id) {
      const [, main, more] = /^(.*?)( \(.*\))?$/.exec(text) || [null, text, ''];
      const l = el('label', 'cl-hook-label', main);
      if (more) l.append(el('span', 'cl-hook-label-more', more));
      l.htmlFor = id;
      return l;
    }
    function drawHookForm(h) {
      const d = dialog.data || {};
      const catalog = Array.isArray(d.eventCatalog) ? d.eventCatalog : [];
      const editing = h.view === 'edit' ? h.row : null;
      if (!h.form) h.form = hookFormOf(editing ? { source: editing.source, event: editing.event, matcher: editing.editable.matcher, config: editing.editable.config } : null, catalog);
      const f = h.form;
      const set = (k, v) => { f[k] = v; if (k === 'type') { const next = hookFormOf({ config: { type: v } }, catalog); f.fields = { ...next.fields, ...Object.fromEntries(HOOK_COMMON.map((s) => [s.key, f.fields[s.key] || ''])) }; } paintDialog(); };
      const out = [stepHead(editing ? 'Edit hook' : 'Add hook', () => { if (!h.busy) { Object.assign(h, { view: 'list', row: null, form: null, error: '', problem: '' }); paintDialog(); } }, h.busy)];
      if (h.error && !h.problem) { const e = el('div', 'cl-dialog-message warn', bidiSafe(h.error)); e.setAttribute('role', 'alert'); out.push(e); }
      if (editing && editing.disabled) out.push(el('div', 'cl-rule-banner', 'Disabled: this hook will not run this session.'));
      if (!editing) out.push(hookChoice(h, 'Save to', HOOK_SAVE_TO, f.source, (v) => set('source', v)));
      out.push(hookChoice(h, 'Event', catalog.map((e) => ({ value: e.name, label: bidiSafe(e.name), description: bidiSafe(e.summary || '') })), f.event, (v) => set('event', v), 'cl-hook-event'));
      const ev = catalog.find((e) => e.name === f.event);
      const cond = hookIf(f.event, editing ? editing.editable.config : undefined);
      if ((ev && ev.supportsMatcher === true) || (editing && editing.editable.matcher)) {
        out.push(hookField(h, { key: 'matcher', label: 'Matcher (leave empty to match everything)', kind: 'text', ...(cond.takes ? { placeholder: 'Bash' } : {}) }, f.matcher, (v) => { f.matcher = v; }));
      }
      out.push(hookChoice(h, 'Type', HOOK_TYPES, f.type, (v) => set('type', v)));
      for (const spec of [...HOOK_FIELDS[f.type], ...HOOK_COMMON.filter((s) => !(cond.dropped && s.key === 'if'))]) {
        const field = hookField(h, spec, f.fields[spec.key] || '', (v) => { f.fields[spec.key] = v; if (h.problem === spec.key) { h.problem = ''; h.error = ''; } });
        if (spec.key === 'if' && !cond.takes) {
          const warn = el('div', 'cl-rule-banner', `The hook doesn’t run on ${bidiSafe(f.event)} while this field is filled.`);
          warn.setAttribute('role', 'alert');
          warn.id = 'cl-hook-field-if-warning';
          const input = field.querySelector('input');
          if (input) input.setAttribute('aria-describedby', [warn.id, input.getAttribute('aria-describedby')].filter(Boolean).join(' '));
          field.append(warn);
        }
        out.push(field);
      }
      const acts = el('div', 'cl-memory-actions cl-hook-actions');
      const save = button('cl-action primary', h.busy && !h.confirm ? 'Saving…' : editing ? 'Save hook' : 'Add hook', () => hookSubmit(h));
      /* Disabled while the change is saved, as on the panel. */
      save.disabled = h.busy;
      if (h.busy && !h.confirm) working(save);
      acts.append(save);
      if (editing) {
        if (!h.confirm) acts.append(button('cl-action', 'Remove', () => { if (!h.busy) { h.confirm = true; paintDialog(); } }));
        else {
          const ask = el('div', 'cl-confirm-row');
          const text = `Remove this hook from ${String(editing.sourceBadge || SOURCE_LOWER[editing.source] || editing.source).toLowerCase()} settings?`;
          ask.setAttribute('role', 'group');
          ask.setAttribute('aria-label', text);
          const yes = button('cl-action removes', h.busy ? 'Removing…' : 'Remove hook', () => { if (!h.busy) hookEdit(h, { op: 'remove', source: editing.source, event: editing.event, target: { event: editing.event, matcher: editing.editable.matcher, hook: editing.editable.config } }); });
          if (h.busy) working(yes);
          const no = button('cl-action', 'Cancel', () => { if (!h.busy) { h.confirm = false; paintDialog(); } });
          yes.disabled = h.busy;
          no.disabled = h.busy;
          ask.append(el('span', 'cl-confirm-text', text), yes, no);
          acts.append(ask);
        }
      }
      out.push(acts);
      return out;
    }
    function drawHookDetail(h) {
      const r = h.row;
      const out = [stepHead(`${bidiSafe(r.event)} hook`, () => { Object.assign(h, { view: 'list', row: null }); paintDialog(); })];
      if (r.disabled) out.push(el('div', 'cl-rule-banner', 'Disabled: this hook will not run this session.'));
      if (r.readOnly) {
        const ro = el('div', 'cl-rule-banner locked cl-hook-readonly');
        ro.append(icon('lock'), el('span', null, bidiSafe(r.readOnly)));
        out.push(ro);
      }
      out.push(el('div', 'cl-hook-content-label', bidiSafe(r.contentLabel || '')), el('pre', 'cl-hook-content', bidiSafe(r.commandText || '')));
      const dl = el('dl', 'cl-rows');
      const add = (k, v) => dl.append(el('dt', 'cl-label', k), el('dd', 'cl-value', v));
      if (h.hasMatchers) add('Matcher', bidiSafe(r.matcher || '(all)'));
      add('Type', bidiSafe(r.type || ''));
      add('Source', bidiSafe(r.sourceLabel || r.source || ''));
      if (r.pluginName !== undefined) add('Plugin', bidiSafe(r.pluginName));
      if (r.condition !== undefined) add('If', bidiSafe(r.condition));
      if (r.timeout !== undefined) add('Timeout', `${r.timeout}s`);
      if (r.statusMessage) add('Status message', bidiSafe(r.statusMessage));
      const flags = [r.runsOnce ? 'runs once' : '', r.runsInBackground ? 'runs in background' : ''].filter(Boolean);
      if (flags.length) add('Flags', flags.join(', '));
      out.push(dl);
      return out;
    }
    function drawHooks(d) {
      const h = hk();
      let out;
      if ((h.view === 'add' || h.view === 'edit') && Array.isArray(d.eventCatalog)) out = drawHookForm(h);
      else if (h.view === 'detail' && h.row) out = drawHookDetail(h);
      else {
        const v = hooksView(d);
        out = [];
        for (const n of v.notices) out.push(el('div', 'cl-rule-banner', n));
        if (h.notice) out.push(el('div', 'cl-rule-banner', h.notice));
        if (h.said) out.push(statusLine(h.said, 'cl-done quiet'));
        if (v.empty) {
          const e = el('div', 'cl-rule-empty');
          e.append(el('p', null, 'No hooks configured'), el('p', 'cl-help', 'Hooks run your commands, prompts, or HTTP calls in response to Claude Code events like tool calls and prompt submission.'));
          out.push(e);
        }
        for (const g of v.groups) {
          const sec = el('div', 'cl-hook-group');
          const head = el('div', 'cl-hook-event');
          const name = el('span', 'cl-hook-event-name', g.event);
          name.setAttribute('role', 'heading');
          name.setAttribute('aria-level', '4');
          head.append(name);
          if (g.summary) head.append(el('span', 'cl-hook-event-summary', g.summary));
          sec.append(head);
          for (const mg of g.matchers) {
            for (const x of mg.rows) {
              const b = button('cl-hook-row', null, () => {
                Object.assign(h, { row: x.row, hasMatchers: g.hasMatchers, form: null, error: '', problem: '', confirm: false, notice: '', said: '',
                  view: x.row.editableHere && x.row.editable && HOOK_TYPES.some((t) => t.value === x.row.type) && Array.isArray(d.eventCatalog) ? 'edit' : 'detail' });
                paintDialog();
              });
              b.dataset.type = x.row.type || '';
              const words = el('span', 'cl-hook-words');
              const under = el('span', 'cl-hook-under');
              if (x.disabled) under.append(el('span', 'cl-hook-disabled', 'Disabled'));
              under.append(el('span', 'cl-hook-badge', x.badge));
              words.append(el('span', 'cl-hook-text', x.text), under);
              b.append(words, icon('chevron-right'));
              sec.append(b);
            }
          }
          out.push(sec);
        }
        /* Add hook in the title bar beside the list, as the panel has it, and under the words that say there is none. */
        if (v.canEdit) {
          const add = () => { Object.assign(h, { view: 'add', row: null, form: null, error: '', problem: '', notice: '', said: '' }); paintDialog(); };
          if (v.groups.length && dialog.slot) {
            const b = button('cl-text-btn cl-hook-add', null, add);
            b.append(icon('add'), el('span', null, 'Add hook'));
            b.title = 'Add hook';
            dialog.slot.append(b);
          } else out.push(button('cl-action cl-hook-add', 'Add hook', add));
        }
        const foot = el('div', 'cl-hook-foot');
        if (v.hint) {
          const p = el('p', 'cl-help', 'To add or modify hooks, edit ');
          p.append(el('code', null, 'settings.json'), document.createTextNode(' directly or ask Claude.'));
          foot.append(p);
        }
        foot.append(webLink(el('a', 'cl-link', 'Learn more about hooks'), HOOKS_DOCS));
        out.push(foot);
      }
      if (h.box) out.push(drawBox({ ...h.box, actions: h.box.actions }, () => { h.box = null; paintDialog(); }));
      return out;
    }

    /* ---------- Plugins ---------- */

    /* The Plugins dialog's state beside its data: what each row is doing, the install scope a row asks for, the box
       over the dialog, the notice to restart, and the line a row leaves. */
    const plug = () => dialog.plugins || (dialog.plugins = { busy: new Map(), scopeFor: '', box: null, rowNote: null,
      live: null, gen: 0, pendingN: 0, pendingTimer: null, reading: false });
    /* Why the Plugins dialog says "Restart Claude to apply plugin changes", kept for the conversation rather than for
       the dialog, as Claude Code's panel keeps pluginReloadFailed and pluginOptionsNeedRestart on its session: the
       last time the session's plugins were loaded again it failed or did not answer (`reload`), or a plugin's options
       were saved that the program reads only as it starts (`options`). A reload that goes takes the first away; a
       restart, or any new program the conversation runs ('claudeProgram'), takes both away, as the panel clears them
       as it ends a program and starts one. Like the panel's session, a page loaded again starts without them. */
    const restartNeeds = { reload: false, options: false };
    const restartNeeded = () => restartNeeds.reload || restartNeeds.options;
    const forgetRestartNeeds = () => {
      if (!restartNeeded()) return;
      restartNeeds.reload = false;
      restartNeeds.options = false;
      if (dialog && dialog.kind === 'plugins') paintDialog();
    };
    /* What a reload of the session's plugins said ({ told, failed }), or null when it failed: the line follows it, and
       the Reload plugins box opens over the dialog when it did not go, as the panel's reloadPlugins() and the box after
       it. A change the plugins were not loaded again after (no `reload`) leaves the line as it is. */
    function reloaded(r) {
      if (r === undefined) return;
      restartNeeds.reload = !r || Number(r.failed) > 0;
      if (restartNeeds.reload && dialog && dialog.kind === 'plugins') reloadBox();
    }
    function reloadAgain() {
      return change('pluginReload').then((r) => reloaded(r || { failed: 0 }), () => reloaded(null)).then(() => { if (dialog && dialog.kind === 'plugins') paintDialog(); });
    }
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
          if (b.step === 'copy') { copyText(spec.copy); paintDialog(); }
          else if (b.step === 'add-market') { dialog.tab = 'marketplaces'; p.focusMarket = true; paintDialog(); }
          else if (b.step === 'remove-market') removeMarket(b.market);
          else if (b.step === 'disable') toggle(r, false);
          else uninstall(r);
        } })) };
      paintDialog();
    }
    /* After a marketplace is added, removed or refreshed: what the engine read back, then the plugins listed again with
       the other marketplaces' (the ones it can install change with them). */
    function marketChanged(data) {
      afterChange(data);
      if (dialog && dialog.kind === 'plugins') { dialog.loadingMore = true; post({ type: 'claudeDialog', kind: 'plugins', seq: dialog.seq, again: true }); }
    }
    /* A marketplace change that failed: the panel's words for it in a box, with the program's own to copy. */
    function marketFailed(err) {
      const w = failureWords(err && err.message);
      plug().box = { title: w.title || 'Something went wrong.', message: w.message, detail: [], closeLabel: 'Close',
        actions: [...(err && err.code === 'not_configured' ? [{ label: 'Refresh list', run: () => { plug().box = null; refreshList(); } }] : []),
          { label: 'Copy error', run: () => copyText(err && err.message) }] };
      paintDialog();
    }
    function addMarket() {
      const p = plug();
      const source = String(p.marketText || '').trim();
      if (!source || p.adding) return;
      p.adding = true;
      paintDialog();
      change('marketAdd', { source }).then((data) => { p.adding = false; p.marketText = ''; marketChanged(data); },
        (err) => { p.adding = false; if (dialog && dialog.kind === 'plugins') marketFailed(err); });
    }
    /* As the panel does before removing a marketplace: reads which installed plugins come from it, then asks. */
    function removeMarket(name) {
      const p = plug();
      if (!name || p.checkingMarket || p.removingMarket) return;
      p.checkingMarket = name;
      paintDialog();
      const ask = (plugins, read) => {
        if (!dialog || dialog.kind !== 'plugins') return;
        p.checkingMarket = '';
        const spec = removeMarketBox(name, plugins, read);
        p.box = { ...spec, closeLabel: 'Cancel', actions: spec.buttons.map((b) => ({ label: b.label, primary: b.primary, run: () => removeMarketNow(name) })) };
        paintDialog();
      };
      const namesOf = (rows) => (Array.isArray(rows) ? rows : []).filter((x) => x && x.marketplace === name && !x.builtin).map((x) => x.displayName || x.name || pluginName(x.id));
      change('pluginList').then((data) => { listed(data); ask(namesOf(data && data.installed), true); }, () => ask(namesOf(dialog && dialog.data && dialog.data.installed), false));
    }
    /* As the panel refreshes a marketplace: its row busy meanwhile, then the plugins listed again; a refresh that fails
       lists them again too, and says why in a box. */
    function refreshMarket(name) {
      const p = plug();
      if (!p.refreshingMarkets) p.refreshingMarkets = new Set();
      if (!name || p.refreshingMarkets.has(name)) return;
      p.refreshingMarkets.add(name);
      paintDialog();
      const done = () => { p.refreshingMarkets.delete(name); };
      change('marketRefresh', { name }).then((data) => { done(); marketChanged(data); },
        (err) => { done(); if (dialog && dialog.kind === 'plugins') { marketFailed(err); refreshList(); } });
    }
    function removeMarketNow(name) {
      const p = plug();
      p.box = null;
      p.removingMarket = name;
      paintDialog();
      change('marketRemove', { name }).then((data) => { p.removingMarket = ''; marketChanged(data); },
        (err) => { p.removingMarket = ''; if (dialog && dialog.kind === 'plugins') { marketFailed(err); refreshList(); } });
    }
    /* After a change: the list it read back, and the box that says the session could not load its plugins again. */
    function afterChange(data) {
      if (!dialog || dialog.kind !== 'plugins') return;
      listed(data);
      const r = data && data.reload;
      if (r && typeof r === 'object') reloaded(r);
      paintDialog();
    }
    function refreshList() {
      return change('pluginList').then((data) => { listed(data); paintDialog(); }, () => {});
    }
    function reloadBox() {
      plug().box = { title: 'Reload plugins', message: "This session couldn't reload its plugins.", detail: [], closeLabel: 'Cancel',
        actions: [{ label: 'Try again', primary: true, run: () => { plug().box = null; paintDialog(); reloadAgain(); } },
          { label: 'Restart Claude', run: () => restartClaude() }] };
    }
    /* Restart, as the panel's: Claude Code is asked to restart and the Plugins dialog closes at once. A restart that does
       not happen is said under the message box, worded as the panel words one asked for from a memory file's notification. */
    function restartClaude() {
      if (dialog && dialog.kind === 'plugins') closeDialog();
      change('restart').then(() => forgetRestartNeeds(), (err) => {
        /* One the engine refused ran nothing; one that ended the program and could not start another still ended it. */
        if (!(err && err.code === 'busy')) forgetRestartNeeds();
        if (typeof deps.notice === 'function') deps.notice(`Couldn’t restart Claude: ${String((err && err.message) || 'failed').split('\n')[0]}`);
      });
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
    /* Update, as the panel's row menu has it: a plugin that changed is loaded again, the engine telling the programs
       after the update as the panel reloads the session's plugins then, and asks to restart Claude only when that did
       not go; one that did not change says why under its row. What the program said of the update is the answer's
       `update`. */
    function updatePlugin(row) {
      const p = plug();
      if (p.busy.size) return;
      p.busy.set(row.id, 'Updating…');
      p.rowNote = null;
      paintDialog();
      change('pluginUpdate', { id: row.id, ...(row.scope ? { scope: row.scope } : {}) }).then((r) => {
        const u = r && r.update && typeof r.update === 'object' ? r.update : r || {};
        if (u.needsRestart) {
          if (r && r.reload && typeof r.reload === 'object') reloaded(r.reload);
          else reloadAgain();
        } else p.rowNote = { id: row.id, text: updateNote(row.name, u) };
        refreshList();
      }, (err) => {
        p.box = { title: `${row.name} wasn't updated.`, message: 'Try again, or copy the error to see what happened.', detail: [pluginName(row.id)], closeLabel: 'Cancel',
          actions: [{ label: 'Try again', primary: true, run: () => { p.box = null; updatePlugin(row); } }, { label: 'Copy error', run: () => copyText(err && err.message) }] };
        refreshList();
      }).finally(() => { p.busy.delete(row.id); paintDialog(); });
    }
    /* Configure options: the plugin's options read through the host, then its form in place of the list. */
    function configurePlugin(row) {
      const p = plug();
      if (p.busy.size) return;
      p.busy.set(row.id, 'Working…');
      paintDialog();
      change('pluginOptions', { id: row.id }).then((state) => {
        const fields = optionFields(state);
        if (fields.length) p.options = { id: row.id, name: row.name, fields, values: Object.fromEntries(fields.map((f) => [f.key, f.value])), touched: new Set(), saving: false, refused: null };
      }, (err) => {
        const why = err && err.code === 'timeout' ? 'Loading the options took too long.' : err && err.code === 'unavailable' ? "Claude Code couldn't be started." : 'Something went wrong while loading.';
        p.box = { title: "This plugin's options couldn't be loaded.", message: why, detail: [pluginName(row.id)], closeLabel: 'Cancel',
          actions: [{ label: 'Try again', primary: true, run: () => { p.box = null; configurePlugin(row); } }, { label: 'Copy error', run: () => copyText(err && err.message) }] };
      }).finally(() => { p.busy.delete(row.id); paintDialog(); });
    }
    function saveOptions(o) {
      const p = plug();
      if (o.saving) return;
      const values = {};
      for (const f of o.fields) if (o.touched.has(f.key) || (f.choices && f.unconfigured)) values[f.key] = o.values[f.key] == null ? '' : String(o.values[f.key]);
      o.saving = true;
      o.refused = null;
      paintDialog();
      change('pluginOptionsSave', { id: o.id, values }).then((r) => {
        if (p.options === o) p.options = null;
        /* As the panel's savePluginOptions(): the options wait for a new program, and the session's plugins are loaded
           again. */
        if (r && r.needsRestart) { restartNeeds.options = true; reloadAgain(); }
        refreshList();
      }, (err) => {
        const refused = err && err.refused && typeof err.refused === 'object' ? err.refused : null;
        if (refused && o.fields.some((f) => f.key === refused.option)) o.refused = { key: refused.option, message: String(refused.message || '') };
        else if (refused) {
          p.box = { title: "This plugin's options weren't saved.", message: "The plugin's options changed while this form was open. Go back and open them again.", detail: [o.name], closeLabel: 'Cancel',
            actions: [{ label: 'Back to list', primary: true, run: () => { p.box = null; p.options = null; paintDialog(); } }, { label: 'Copy error', run: () => copyText(refused.message) }] };
        } else {
          p.box = { title: "This plugin's options weren't saved.", message: 'Try again, or copy the error to see what happened.', detail: [o.name], closeLabel: 'Cancel',
            actions: [{ label: 'Try again', primary: true, run: () => { p.box = null; saveOptions(o); } }, { label: 'Copy error', run: () => copyText(err && err.message) }] };
        }
      }).finally(() => { o.saving = false; paintDialog(); });
    }
    /* The options form, as the panel's Configure <plugin> has it: each option with its label, a star where it is
       required, its box, its choices or its switch, and its description or why the program refused its value. */
    function drawOptions(o) {
      const p = plug();
      const out = [stepHead(`Configure ${o.name}`, () => { if (!o.saving) { p.options = null; paintDialog(); } }, o.saving)];
      const missing = () => o.fields.some((f) => f.required && !String(o.values[f.key] || '').trim());
      const save = button('cl-action primary', o.saving ? 'Saving…' : 'Save configuration', () => { if (!missing()) saveOptions(o); });
      if (o.saving) working(save);
      const set = (f, v) => { o.values[f.key] = v; o.touched.add(f.key); if (o.refused && o.refused.key === f.key) o.refused = null; save.disabled = o.saving || missing(); };
      o.fields.forEach((f, i) => {
        const field = el('div', 'cl-option-field');
        const id = `cl-plugin-option-${i}`;
        const label = el('label', 'cl-style-label', f.label);
        label.setAttribute('for', id);
        let input;
        if (f.check) {
          input = el('input', 'cl-check');
          input.type = 'checkbox';
          input.checked = o.values[f.key] === 'true';
          input.addEventListener('change', () => set(f, input.checked ? 'true' : 'false'));
          label.insertBefore(input, label.childNodes[0] || null);
        } else if (f.choices) {
          input = el('select', 'cl-input cl-option-select');
          for (const c of f.choices) { const opt = el('option', null, bidiSafe(c)); opt.value = c; input.append(opt); }
          input.value = o.values[f.key] || '';
          input.addEventListener('change', () => set(f, input.value));
        } else {
          input = el('input', 'cl-input cl-option-input');
          input.type = f.secret ? 'password' : 'text';
          if (!f.secret) input.value = o.values[f.key] || '';
          if (f.kept) input.placeholder = '(unchanged)';
          input.autocomplete = 'off';
          input.addEventListener('input', () => set(f, input.value));
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!missing()) saveOptions(o); } });
        }
        input.id = id;
        input.dataset.option = f.key;
        if (o.saving) input.disabled = true;
        if (f.required && !f.check) { input.setAttribute('aria-required', 'true'); label.append(el('span', 'cl-required', '*')); }
        const refused = o.refused && o.refused.key === f.key;
        if (refused) input.setAttribute('aria-invalid', 'true');
        field.append(label);
        if (!f.check) field.append(input);
        if (refused) field.append(statusLine(bidiSafe(o.refused.message), 'cl-style-problem warn'));
        else if (f.description) field.append(el('div', 'cl-help', f.description));
        out.push(field);
      });
      save.disabled = o.saving || missing();
      const acts = el('div', 'cl-style-actions');
      acts.append(save);
      out.push(acts);
      if (p.box) out.push(drawBox(p.box));
      return out;
    }
    /* Turning off a plugin the team's settings turn on asks first, as the panel does: for the user alone, or for everyone. */
    function teamOff(row) {
      const p = plug();
      const ask = teamDisableAsk(row.id);
      p.box = { ...ask, closeLabel: 'Cancel', actions: ask.buttons.map((b) => ({ label: b.label, primary: b.primary, run: () => { p.box = null; toggle(row, false, b.scope); } })) };
      paintDialog();
    }
    /* A box over the dialog; `onClose` is what its last button does (the Plugins dialog's box goes by default). */
    function drawBox(b, onClose = () => { plug().box = null; paintDialog(); }) {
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
        const run = i < (b.actions || []).length ? () => b.actions[i].run() : onClose;
        actions.append(button(`cl-subbutton${a.primary ? ' primary' : ''}${a.removes ? ' removes' : ''}`, a.label, run));
      });
      box.append(actions);
      cover.append(box);
      return cover;
    }
    /* ---------- /plugin install ---------- */

    /* The request of /plugin install as the host gives it ({ pluginName, marketplaceName?, marketplaceSource? }): with
       neither marketplace nor source, the plugin's name in the search, as the panel takes it; otherwise the request the
       dialog follows (dialog.install) until it is at the plugin's install step or says why it is not. */
    function takeInstall(req) {
      const q = req && typeof req === 'object' ? req : null;
      const name = q && typeof q.pluginName === 'string' ? q.pluginName.slice(0, 300) : '';
      if (!name || !dialog) return;
      const market = typeof q.marketplaceName === 'string' && q.marketplaceName ? q.marketplaceName.slice(0, 300) : '';
      const source = typeof q.marketplaceSource === 'string' && q.marketplaceSource ? q.marketplaceSource.slice(0, 2000) : '';
      if (!market && !source) { dialog.query = bidiSafe(name); return; }
      dialog.install = { pluginName: name, marketplaceName: market || null, marketplaceSource: source, marketplaceAdded: !!market, added: false, refreshed: false,
        confirm: false, adding: false, refreshing: false };
    }
    /* Follows the request once the lists are read, as the panel does: the Plugins tab with the plugin's name in the
       search, and the plugin's install step, or the step that asks to add its marketplace, or a box that says why it
       cannot be installed from there (installOutcome()). */
    function installAsked() {
      const r = dialog && dialog.kind === 'plugins' ? dialog.install : null;
      if (!r || r.confirm || r.adding || r.refreshing) return;
      const o = installOutcome(dialog.data, r, { loadingMore: !!dialog.loadingMore });
      dialog.tab = 'plugins';
      if (o.kind === 'wait') return;
      if (o.kind === 'confirm') { r.confirm = true; return; }
      dialog.install = null;
      if (o.kind === 'unlisted') return;
      const p = plug();
      const W = INSTALL_WORDS;
      dialog.query = bidiSafe(r.pluginName);
      const plugin = quotable(r.pluginName);
      const market = quotable(o.marketplaceName || '');
      const box = (title, message, detail, actions = [], closeLabel = 'Close') => { p.box = { title, message, detail, closeLabel, actions }; };
      if (o.kind === 'scope') { p.scopeFor = o.id; p.reveal = o.id; return; }
      if (o.kind === 'unpicked') { box(W.unpicked, W.unpickedWhy, [plugin, bidiSafe(r.marketplaceSource)]); return; }
      if (o.kind === 'installed') {
        box(W.installed, W.installedWhy, [plugin], [{ label: W.showIt, primary: true, run: () => { p.box = null; dialog.query = ''; p.reveal = o.id; paintDialog(); } }], 'Cancel');
        return;
      }
      if (o.kind === 'failed') {
        box(W.failed, String((dialog.data && dialog.data.availableError) || ''), [], [{ label: W.tryAgain, primary: true, run: () => {
          p.box = null;
          dialog.install = { ...r };
          dialog.loadingMore = true;
          post({ type: 'claudeDialog', kind: 'plugins', seq: dialog.seq, again: true });
          paintDialog();
        } }]);
        return;
      }
      if (o.kind === 'official') { dialog.query = ''; dialog.install = { ...r, marketplaceSource: OFFICIAL_MARKET, marketplaceName: null, marketplaceAdded: false, confirm: true }; return; }
      if (o.kind === 'not-added') { dialog.query = ''; box(W.notAdded, W.notAddedWhy, [market]); return; }
      if (o.kind === 'not-in') { box(W.notIn(market), W.notInWhy, [plugin]); return; }
      box(W.notInCopy(market), W.notInCopyWhy, [plugin], [{ label: W.refreshAgain, primary: true, run: () => { p.box = null; refreshForInstall(o.marketplaceName, r); } }], 'Cancel');
    }
    /* Trust marketplace and continue: the marketplace added from the source, as a link adds it, then the lists read again
       and the install followed on. */
    function trustMarket() {
      const r = dialog && dialog.install;
      if (!r || r.adding) return;
      r.adding = true;
      paintDialog();
      change('marketAdd', { source: r.marketplaceSource, fromLink: true }).then((data) => {
        if (!dialog || dialog.kind !== 'plugins' || dialog.install !== r) return;
        r.adding = false;
        r.confirm = false;
        r.added = true;
        marketChanged(data);
      }, (err) => {
        if (!dialog || dialog.kind !== 'plugins' || dialog.install !== r) return;
        dialog.install = null;
        marketFailed(err);
      });
    }
    /* Refresh and try again: the marketplace refreshed, then the lists read again and the install followed on once more. */
    function refreshForInstall(name, r) {
      if (!dialog || dialog.kind !== 'plugins' || !name) return;
      const job = { ...r, marketplaceName: name, marketplaceAdded: true, refreshed: true, refreshing: true };
      dialog.install = job;
      paintDialog();
      change('marketRefresh', { name }).then((data) => {
        if (!dialog || dialog.kind !== 'plugins' || dialog.install !== job) return;
        job.refreshing = false;
        marketChanged(data);
      }, (err) => {
        if (!dialog || dialog.kind !== 'plugins' || dialog.install !== job) return;
        dialog.install = null;
        marketFailed(err);
        refreshList();
      });
    }
    /* The Plugins tab while an install is followed: the step that asks to trust the marketplace, as the panel words it,
       or what is being done meanwhile. */
    function installStep(r) {
      const W = INSTALL_WORDS;
      if (!(r.confirm && !r.adding)) return working(el('p', 'cl-help', r.adding ? W.adding : r.refreshing ? W.refreshing : W.loading));
      const step = el('div', 'cl-scope-step cl-market-trust');
      step.setAttribute('role', 'group');
      step.setAttribute('aria-label', `${W.installing} ${quotable(r.pluginName)}`);
      const warn = el('div', 'cl-scope-caution');
      warn.append(document.createTextNode(W.installing), el('br'), el('code', null, quotable(r.pluginName)), el('br'), document.createTextNode(W.needsSource), el('br'),
        el('code', null, bidiSafe(r.marketplaceSource)), el('br'), el('br'), document.createTextNode(W.trust));
      step.append(warn, button('cl-action', W.trustButton, () => trustMarket()), button('cl-action primary', 'Cancel', () => { if (dialog) dialog.install = null; paintDialog(); }));
      return step;
    }
    /* Scrolls the row of plugin `id`, available or installed, into the dialog's view once it is drawn. */
    function reveal(id) {
      const go = () => {
        const c = dialog && dialog.content;
        const n = c ? Array.from(c.querySelectorAll('[data-available-id], [data-installed-id]')).find((x) => x.dataset.availableId === id || x.dataset.installedId === id) : null;
        if (n && typeof n.scrollIntoView === 'function') n.scrollIntoView({ block: 'nearest' });
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else setTimeout(go, 0);
    }
    function drawPlugins(d) {
      const p = plug();
      if (p.options) return drawOptions(p.options);
      const can = d && d.can && typeof d.can === 'object' ? d.can : {};
      const t = pluginTabs(d, dialog ? dialog.query : '', cwds(), p.live);
      watchPending(t.pending);
      const tab = dialog ? dialog.tab : 'plugins';
      const out = [];
      if (restartNeeded()) {
        const n = el('div', 'cl-restart');
        n.append(statusLine('Restart Claude to apply plugin changes', 'cl-restart-text'), button('cl-action primary', 'Restart', () => restartClaude()));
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
      /* While /plugin install is followed, the Plugins tab shows its step in place of the search and the lists. */
      if (tab === 'plugins' && dialog && dialog.install) {
        out.push(bar, installStep(dialog.install));
        if (p.box) out.push(drawBox(p.box));
        return out;
      }
      if (p.reveal) { reveal(p.reveal); p.reveal = ''; }
      if (tab === 'marketplaces') {
        /* As the panel's Marketplaces tab has it: a marketplace to add in place of the search. */
        const form = el('div', 'cl-market-add');
        const input = el('input', 'cl-input cl-search cl-market-input');
        input.type = 'text';
        input.placeholder = 'GitHub repo, URL, or path…';
        input.setAttribute('aria-label', 'GitHub repo, URL, or path');
        input.value = p.marketText || '';
        const add = button('cl-action', p.adding ? 'Adding…' : 'Add', () => addMarket());
        if (p.adding) working(add);
        add.disabled = !String(p.marketText || '').trim() || !!p.adding;
        input.addEventListener('input', () => { p.marketText = input.value; add.disabled = !input.value.trim() || !!p.adding; });
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addMarket(); } });
        form.append(input, add);
        out.push(bar, form);
        if (p.focusMarket) { p.focusMarket = false; if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { const i = dialog && dialog.content.querySelector('.cl-market-input'); if (i) i.focus(); }); }
      } else out.push(bar, searchBox(search));
      const busyAny = p.busy.size > 0;
      const pluginRow = (r) => {
        const li = el('li', 'cl-plugin');
        li.dataset.installedId = r.id;
        const top = el('div', 'cl-plugin-top');
        const busy = p.busy.get(r.id);
        const name = el('span', `cl-plugin-name${r.enabled ? '' : ' off'}`, r.name);
        /* While the plugin is worked on, its status dot after the name is the turning ring (data-busy), named for what is
           done (Working…, Uninstalling…, Updating…), as the panel's new look draws it, with no words beside it. */
        if (r.dot || busy) {
          const dot = el('span', `cl-plugin-dot ${r.state}`);
          const said = busy || r.statusText;
          dot.setAttribute('role', 'img');
          dot.setAttribute('aria-label', said);
          dot.title = said;
          if (busy) dot.setAttribute('data-busy', '');
          name.append(dot);
        }
        const acts = el('span', 'cl-plugin-actions');
        acts.append(switchOf({ on: r.enabled, label: `Enable ${r.name}`, locked: r.lockText, busy: busyAny,
          onToggle: (want) => (!want && r.projectEnabled ? teamOff(r) : toggle(r, want)) }));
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
            /* As the panel's menu has them: Configure options for a plugin with options, Update for one installed for a
               scope, then Uninstall. */
            const first = [...(r.hasUserConfig && can.options === true ? [['Configure options', () => configurePlugin(r)]] : []),
              ...(r.scope && can.update === true ? [['Update', () => updatePlugin(r)]] : [])];
            for (const [label, run] of first) {
              const it = button('cl-menu-item', null, () => { p.menu = ''; run(); });
              it.setAttribute('role', 'menuitem');
              const w = el('span', 'cl-menu-words');
              w.append(el('span', 'cl-menu-label', label));
              it.append(w);
              menu.append(it);
            }
            const item = button(`cl-menu-item${r.uninstallable ? ' danger' : ' off'}${first.length ? ' after-line' : ''}`, null, () => { p.menu = ''; uninstall(r); });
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
        if (p.rowNote && p.rowNote.id === r.id) li.append(statusLine(p.rowNote.text, 'cl-load-note'));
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
        const installing = p.busy.get(`install ${a.id}`);
        /* The install count is hidden while the plugin installs, as on the panel's new look. */
        if (a.installs && !installing) side.append(el('span', 'cl-plugin-installs', a.installs));
        if (p.scopeFor !== a.id) {
          const b = button('cl-action', installing || 'Install', () => { p.scopeFor = a.id; paintDialog(); });
          if (installing) working(b);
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
          /* One link to the address itself, as the panel has it. */
          webLink(link, a.link.href);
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
        if (dialog && dialog.loadingMore) avail.append(working(el('p', 'cl-help', 'Loading available plugins…')));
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
          li.dataset.marketplace = m.id;
          const top = el('div', 'cl-plugin-top');
          const name = el('span', 'cl-plugin-name', m.name);
          if (m.official) {
            const badge = el('span', 'cl-plugin-official');
            badge.setAttribute('role', 'img');
            badge.setAttribute('aria-label', 'Official Claude Code marketplace');
            badge.title = 'Official Claude Code marketplace';
            badge.append(icon('verified-filled'));
            name.append(badge);
          }
          /* Refresh, then Remove, as the panel puts them; a row being refreshed is busy, its icon turning. */
          const acts = el('span', 'cl-market-actions');
          const refreshing = !!(p.refreshingMarkets && p.refreshingMarkets.has(m.id));
          if (refreshing) li.setAttribute('aria-busy', 'true');
          const rf = button('cl-icon-btn cl-market-refresh', null, () => refreshMarket(m.id));
          rf.title = 'Refresh marketplace';
          rf.setAttribute('aria-label', refreshing ? `Refreshing marketplace ${m.name}` : `Refresh marketplace ${m.name}`);
          rf.append(icon('refresh'));
          acts.append(rf);
          if (!m.keeps) {
            const rm = button('cl-icon-btn', null, () => removeMarket(m.id));
            const checking = p.checkingMarket === m.id;
            const removing = p.removingMarket === m.id;
            rm.title = removing ? 'Removing…' : checking ? 'Checking installed plugins…' : 'Remove marketplace';
            rm.setAttribute('aria-label', removing ? `Removing marketplace ${m.name}` : checking ? `Checking installed plugins for ${m.name}` : `Remove marketplace ${m.name}`);
            rm.disabled = !!p.checkingMarket || !!p.removingMarket || busyAny;
            rm.append(icon('trash'));
            acts.append(rm);
          }
          top.append(name, acts);
          li.append(top);
          if (m.source) {
            const src = el('div', 'cl-market-source', m.link ? m.prefix : m.source);
            if (m.link) {
              src.append(webLink(el('a', 'cl-link cl-source-link', m.link.text), m.link.href));
            }
            li.append(src);
          }
          return li;
        }) : el('p', 'cl-help', 'No marketplaces configured. Add one above to discover plugins.'));
        if (d && d.marketplacesError) out.push(el('p', 'cl-help warn', d.marketplacesError));
      }
      if (d && d.error) out.unshift(el('p', 'cl-dialog-message warn', `${FAILED.plugins} ${d.error}`));
      if (p.box) out.push(drawBox(p.box));
      return out;
    }
    /* ---------- /tags ---------- */

    /* The Tags dialog's state beside its data (tagsView()'s `s`), and the timer of the search being typed. */
    const tagState = () => dialog.tags || (dialog.tags = { query: '', search: null, searchFailed: false, picks: null, expanded: [], setFailed: false, said: '', timer: 0, gen: 0 });
    /* Reads the dialog's data again, as its Try again does. */
    function readAgain() {
      if (!dialog) return;
      dialog.error = '';
      dialog.data = null;
      if (dialog.tags) { clearTimeout(dialog.tags.timer); dialog.tags = null; }
      paintDialog();
      post({ type: 'claudeDialog', kind: dialog.kind, seq: dialog.seq, ...(dialog.mcp ? { page: 'mcp' } : {}) });
    }
    /* Looks the words typed up, a moment after the last key, among the keys that can be searched. */
    function searchTags() {
      const t = tagState();
      clearTimeout(t.timer);
      if (!t.query) { t.search = null; t.searchFailed = false; paintDialog(); return; }
      const query = t.query;
      const n = ++t.gen;
      t.timer = setTimeout(() => {
        const keys = (Array.isArray(dialog && dialog.data && dialog.data.keys) ? dialog.data.keys : []).filter((k) => k && k.searchable !== false).map((k) => ({ key_id: k.key_id, name: k.name }));
        change('tagsFind', { find: { search: query, keys } }).then((answer) => {
          if (!dialog || dialog.tags !== t || n !== t.gen) return;
          t.searchFailed = !answer || typeof answer !== 'object';
          t.search = t.searchFailed ? null : { query, answer };
          paintDialog();
        }, () => { if (dialog && dialog.tags === t && n === t.gen) { t.searchFailed = true; paintDialog(); } });
      }, 150);
      paintDialog();
    }
    /* Sets the session's tags to `picks`, saying `said` once it is done; the dialog then reads them again. */
    function setTags(picks, said) {
      const t = tagState();
      t.picks = picks;
      t.setFailed = false;
      paintDialog();
      const wire = tagWire(picks);
      change('tagsSet', { wire }).then(() => {
        if (!dialog || dialog.tags !== t) return;
        t.said = said;
        post({ type: 'claudeDialog', kind: 'tags', seq: dialog.seq, again: true });
      }, () => {
        if (!dialog || dialog.tags !== t) return;
        t.picks = null;
        t.setFailed = true;
        paintDialog();
      });
    }
    function drawTags(d) {
      const t = tagState();
      /* The tags read again after a change are what the dialog shows from now on. */
      if (t.picks && Array.isArray(d.picks) && tagWire(d.picks) === tagWire(t.picks)) t.picks = null;
      const v = tagsView(d, t);
      const out = [];
      const said = el('p', 'cl-hidden-status', t.said);
      said.setAttribute('role', 'status');
      out.push(said);
      if (v.failed) {
        const f = el('div', 'cl-dialog-message warn cl-tags-failed');
        f.append(el('span', null, v.failed), button('cl-text-btn', 'Try again', () => { if (t.query) { t.searchFailed = false; searchTags(); } else readAgain(); }));
        out.push(f);
      }
      if (v.refusal && !v.failed) { out.push(el('p', 'cl-dialog-message', v.refusal)); return out; }
      if (v.refusal) return out;
      const search = el('input', 'cl-input cl-search cl-tags-search');
      search.type = 'text';
      search.placeholder = 'Search tags';
      search.setAttribute('aria-label', 'Search tags');
      search.value = t.query;
      search.addEventListener('input', () => { t.query = search.value; searchTags(); });
      out.push(search);
      if (v.full) out.push(el('div', 'cl-help', TAG_WORDS.full));
      if (v.line && v.line !== TAG_WORDS.full) out.push(statusLine(v.line, v.line === TAG_WORDS.setFailed ? 'cl-dialog-message warn' : 'cl-help'));
      if (v.canClear) out.push(button('cl-text-btn cl-tags-clear', 'Clear tags', () => setTags([], 'Tags are cleared')));
      for (const k of v.keys) {
        const sec = el('section', 'cl-tag-key');
        const head = el('div', 'cl-tag-head');
        const h = el('h4', 'cl-tag-title', k.title);
        head.append(h);
        if (k.see) {
          const see = button('cl-text-btn cl-tag-see', k.see, () => { t.expanded = [...t.expanded, k.id]; t.said = k.see === 'See more' ? TAG_WORDS.moreValues : `Showing all values of ${k.title}`; paintDialog(); });
          see.setAttribute('aria-label', `${k.see} values of ${k.title}`);
          head.append(see);
        }
        sec.append(head);
        const ul = el('ul', 'cl-tag-list');
        for (const val of k.values) {
          const li = el('li');
          const b = button(`cl-tag-row${val.picked ? ' picked' : ''}`, null, () => {
            if (val.picked) return;
            const key = (Array.isArray(d.keys) ? d.keys : []).find((x) => x.key_id === k.id) || (t.search && t.search.answer && (t.search.answer.keys || []).find((x) => x.key_id === k.id)) || { name: k.title };
            setTags([...v.picks.filter((p) => p.key_id !== k.id), { key_id: k.id, key_name: key.name, value_id: val.id, value: val.value }], `${k.title} is now ${val.value}`);
          });
          b.setAttribute('aria-pressed', val.picked ? 'true' : 'false');
          b.append(el('span', 'cl-tag-value', bidiSafe(val.value)));
          if (val.picked) b.append(icon('check'));
          li.append(b);
          ul.append(li);
        }
        sec.append(ul);
        if (k.clear) sec.append(button('cl-text-btn cl-tag-clear', k.clear, () => setTags(v.picks.filter((p) => p.key_id !== k.id), `${k.title} is cleared`)));
        if (k.more) sec.append(el('div', 'cl-help', k.more));
        out.push(sec);
      }
      return out;
    }

    /* ---------- /output-style: the menu over the message box ---------- */

    /*
     * The Output styles menu, as Claude Code's panel opens it from /output-style and Customize's Output styles: over
     * the message box where the / list stands, from the box's left end; the styles under the heading Output style, the
     * one in use checked, then Build a custom style, which opens the dialog of that name. The focus stays in the
     * message box, which names the highlighted row (aria-activedescendant): Down, Up, Home, End and the pointer move
     * the highlight; Enter or a click picks the highlighted row; Esc, a press outside the menu or the focus leaving the
     * box closes the menu. `styleMenu`: { el, list, seq, styles (undefined until read), current, error, lit, moved,
     * pointer, aria }.
     */
    let styleMenu = null;
    const STYLE_LIST_ID = 'cl-style-list';
    const styleRowId = (r, i) => (r.kind === 'build' ? `${STYLE_LIST_ID}-build` : `${STYLE_LIST_ID}-option-${i}`);
    function styleLitId(m) {
      if (m.error) return '';
      if (m.styles === undefined) return `${STYLE_LIST_ID}-loading`;
      const rows = styleRows(m.styles);
      const at = rows.findIndex((r) => sameStyleRow(r, m.lit));
      if (at >= 0) return styleRowId(rows[at], at);
      return m.styles.length ? '' : `${STYLE_LIST_ID}-empty`;
    }
    /* The ARIA attributes the message box carries while the menu is open: the list it controls and the highlighted
       row. */
    function markStyleInput(m) {
      const input = deps.input;
      if (!input || typeof input.setAttribute !== 'function') return;
      input.setAttribute('aria-controls', STYLE_LIST_ID);
      const id = styleLitId(m);
      if (id) input.setAttribute('aria-activedescendant', id);
      else if (typeof input.removeAttribute === 'function') input.removeAttribute('aria-activedescendant');
    }
    /* Marks row `m.lit` as highlighted on the rows already drawn, without redrawing them (the pointer is over one of
       them). */
    function lightStyleRows(m) {
      for (const row of m.el.querySelectorAll('.cl-style-row')) {
        const on = row.id === styleLitId(m);
        row.classList.toggle('active', on);
      }
      if (m.pointer) m.el.setAttribute('data-pointer-leads', ''); else if (typeof m.el.removeAttribute === 'function') m.el.removeAttribute('data-pointer-leads');
      markStyleInput(m);
      if (!m.pointer) {
        const lit = m.el.querySelector('.cl-style-row.active');
        if (lit && typeof lit.scrollIntoView === 'function') lit.scrollIntoView({ block: 'nearest' });
      }
    }
    function paintStyleMenu() {
      const m = styleMenu;
      if (!m) return;
      const list = m.list;
      const parts = [];
      const note = (cls, id, text) => {
        const n = el('div', `cl-style-note${cls ? ` ${cls}` : ''}`, text);
        n.id = id;
        n.setAttribute('role', 'option');
        n.setAttribute('aria-disabled', 'true');
        n.setAttribute('aria-selected', 'false');
        return n;
      };
      const has = Array.isArray(m.styles) && m.styles.length > 0;
      if (m.error) parts.push(note('warn', `${STYLE_LIST_ID}-failed`, `${FAILED.outputStyle} ${m.error}`));
      else if (m.styles === undefined) { const n = note('', `${STYLE_LIST_ID}-loading`, LOADING.outputStyle); n.dataset.waiting = ''; parts.push(n); }
      else if (!has) parts.push(note('', `${STYLE_LIST_ID}-empty`, 'No output styles available'));
      if (has && !m.error) {
        const head = el('div', 'cl-style-head', 'Output style');
        head.id = `${STYLE_LIST_ID}-label`;
        head.setAttribute('role', 'presentation');
        parts.push(head);
      }
      const rows = m.error ? [] : styleRows(m.styles);
      const drawn = rows.map((r, i) => {
        const build = r.kind === 'build';
        const current = !build && r.name === m.current;
        const row = el('div', `cl-style-row${build ? ' cl-style-build' : ''}${current ? ' current' : ''}`);
        row.id = styleRowId(r, i);
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', current ? 'true' : 'false');
        if (!build) row.dataset.style = r.name;
        row.append(el('span', 'cl-style-name', build ? 'Build a custom style' : styleShown(r.name, m.styles)));
        const mark = el('span', build ? 'cl-style-chevron' : 'cl-style-check');
        mark.setAttribute('aria-hidden', 'true');
        if (build) mark.append(Signs.sign('chevron'));
        else if (current) mark.append(Signs.sign('check'));
        row.append(mark);
        row.addEventListener('mousemove', () => {
          if (!styleMenu || styleMenu !== m) return;
          m.moved = true;
          if (sameStyleRow(m.lit, r) && m.pointer) return;
          m.lit = r;
          m.pointer = true;
          lightStyleRows(m);
        });
        row.addEventListener('click', () => { if (styleMenu === m) takeStyleRow(r); });
        return row;
      });
      parts.push(...drawn.filter((_, i) => rows[i].kind !== 'build'));
      list.replaceChildren(...parts);
      if (has && !m.error) { list.setAttribute('aria-labelledby', `${STYLE_LIST_ID}-label`); if (typeof list.removeAttribute === 'function') list.removeAttribute('aria-label'); }
      else { list.setAttribute('aria-label', 'Output style'); if (typeof list.removeAttribute === 'function') list.removeAttribute('aria-labelledby'); }
      const buildRow = drawn.find((_, i) => rows[i].kind === 'build');
      if (m.buildSection) { m.buildSection.remove(); m.buildSection = null; }
      if (buildRow) {
        list.setAttribute('aria-owns', `${STYLE_LIST_ID}-build`);
        m.buildSection = el('div', 'cl-style-build-section');
        m.buildSection.append(buildRow);
        m.el.append(m.buildSection);
      } else if (typeof list.removeAttribute === 'function') list.removeAttribute('aria-owns');
      lightStyleRows(m);
    }
    /* Takes the program's styles into the menu and highlights the one in use, unless the keys or the pointer already
       moved the highlight. */
    function styleMenuData(m) {
      const s = styleMenu;
      const d = m.data && typeof m.data === 'object' ? m.data : null;
      s.error = m.error ? String(m.error).replace(/^(Error: )+/, '') : d && d.error ? String(d.error) : '';
      s.data = d;
      s.styles = d ? (Array.isArray(d.availableStyles) ? d.availableStyles : []).filter((x) => typeof x === 'string' && x) : s.error ? [] : undefined;
      s.current = d ? d.outputStyle || (s.styles.includes('default') ? 'default' : '') : '';
      if (!s.moved) s.lit = s.styles && s.styles.includes(s.current) ? { kind: 'style', name: s.current } : null;
      paintStyleMenu();
    }
    /* Picks style `name` for this folder: the menu closes at once, and a notice on the page says so when the program
       could not take it. */
    function pickStyle(name) {
      closeStyleMenu();
      change('outputStyleSet', { name }).catch((err) => {
        if (typeof deps.notice === 'function') deps.notice(`Couldn’t switch the output style: ${String((err && err.message) || err).split('\n')[0]}`);
      });
    }
    /* Opens Build a custom style with the styles the menu already read. */
    function buildStyle() {
      const data = styleMenu && styleMenu.data;
      closeStyleMenu();
      openDialog('outputStyle');
      if (dialog && dialog.kind === 'outputStyle' && data && !dialog.data) { dialog.data = data; paintDialog(); }
    }
    function takeStyleRow(r) {
      const m = styleMenu;
      if (!m || !r) return;
      if (r.kind === 'build') buildStyle();
      else if (Array.isArray(m.styles) && m.styles.includes(r.name)) pickStyle(r.name);
    }
    /* The menu's keys, handled on the document in the capture phase, before the message box and the page get them,
       while the focus is in the box or the menu. */
    const onStyleKey = (e) => {
      const m = styleMenu;
      if (!m || e.isComposing || e.keyCode === 229) return;
      const t = e.target;
      const input = deps.input;
      const ours = t === input || t === document.body || (t && typeof m.el.contains === 'function' && m.el.contains(t));
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeStyleMenu(); return; }
      if (!ours) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        if (m.lit) takeStyleRow(m.lit);
        return;
      }
      if (m.error || m.styles === undefined) return;
      const bare = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
      /* Home and End light the first and the last row only while the box is empty: in typed words they move the caret. */
      if ((e.key === 'Home' || e.key === 'End') && (!bare || (t === input && input && input.value))) return;
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const next = styleStep(styleRows(m.styles), m.lit, e.key);
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      m.lit = next;
      m.moved = true;
      m.pointer = false;
      lightStyleRows(m);
    };
    const onStylePress = (e) => {
      const m = styleMenu;
      if (!m) return;
      const t = e.target;
      if (t && typeof m.el.contains === 'function' && m.el.contains(t)) return;
      closeStyleMenu();
    };
    const onStyleFocusOut = (e) => {
      const m = styleMenu;
      if (!m) return;
      const to = e.relatedTarget;
      if (!to || to === deps.input || (typeof m.el.contains === 'function' && m.el.contains(to))) return;
      closeStyleMenu();
    };
    /* Typing that opens the / or @ list closes this menu, as the panel shows one list at a time. */
    const onStyleTyped = () => {
      setTimeout(() => {
        const other = deps.dock && typeof document.getElementById === 'function' ? document.getElementById('menu') : null;
        if (styleMenu && other && !other.hidden) closeStyleMenu();
      }, 0);
    };
    function closeStyleMenu() {
      const m = styleMenu;
      if (!m) return;
      styleMenu = null;
      m.el.remove();
      document.removeEventListener('keydown', onStyleKey, true);
      document.removeEventListener('mousedown', onStylePress, true);
      document.removeEventListener('focusout', onStyleFocusOut, true);
      const input = deps.input;
      if (input && typeof input.removeEventListener === 'function') input.removeEventListener('input', onStyleTyped);
      if (input && typeof input.setAttribute === 'function') {
        for (const [k, v] of Object.entries(m.aria)) {
          if (v === null) { if (typeof input.removeAttribute === 'function') input.removeAttribute(k); } else input.setAttribute(k, v);
        }
      }
    }
    function openStyleMenu() {
      closeDialog();
      closeStyleMenu();
      const menu = el('div', 'cl-style-menu');
      const list = el('div', 'cl-style-list');
      list.id = STYLE_LIST_ID;
      list.setAttribute('role', 'listbox');
      menu.append(list);
      /* A press on the menu leaves the focus in the message box, as the panel's rows take no focus. */
      menu.addEventListener('mousedown', (e) => e.preventDefault());
      const input = deps.input;
      const was = (k) => (input && typeof input.getAttribute === 'function' ? input.getAttribute(k) : null);
      const host = deps.dock || document.body;
      if (deps.form && deps.form.parentNode === host) host.insertBefore(menu, deps.form); else host.append(menu);
      styleMenu = { el: menu, list, buildSection: null, seq: ++seq, styles: undefined, current: '', error: '', data: null, lit: null, moved: false, pointer: false,
        aria: { 'aria-controls': was('aria-controls'), 'aria-activedescendant': was('aria-activedescendant') } };
      document.addEventListener('keydown', onStyleKey, true);
      document.addEventListener('mousedown', onStylePress, true);
      document.addEventListener('focusout', onStyleFocusOut, true);
      if (input && typeof input.addEventListener === 'function') input.addEventListener('input', onStyleTyped);
      paintStyleMenu();
      if (input && typeof input.focus === 'function' && document.activeElement !== input) input.focus();
      post({ type: 'claudeDialog', kind: 'outputStyle', seq: styleMenu.seq });
    }

    /* ---------- /output-style: Build a custom style ---------- */

    const styleState = () => dialog.styles || (dialog.styles = { step: 0, draft: { name: '', description: '', instructions: '', keepCodingInstructions: true },
      level: 'project', switchNow: true, problem: false, state: 'idle', message: '' });
    function drawStyles(d) {
      return drawStyleForm(d, styleState());
    }
    /* The form's four steps, as on the panel: name, description, instructions and where to save it, under the dialog's
       title Build a custom style. */
    function drawStyleForm(d, st) {
      const W = STYLE_WORDS;
      const existing = (Array.isArray(d.availableStyles) ? d.availableStyles : []).filter((x) => typeof x === 'string');
      const stepName = W.steps[st.step];
      const saving = st.state === 'saving';
      const done = st.state === 'savedWithoutReload';
      const back = () => { st.problem = false; st.state = 'idle'; if (st.step > 0) st.step -= 1; paintDialog(); };
      const out = [el('div', 'cl-style-step', `Step ${st.step + 1} of ${W.steps.length}`)];
      const nameProblem = newStyleProblem(st.draft.name, existing);
      const descProblem = st.draft.description.includes('---');
      const instrEmpty = !st.draft.instructions.trim();
      const file = `${st.draft.name.trim()}.md`;
      /* Judged on what is in the box now, typed since the step was drawn. */
      const next = () => {
        const bad = stepName === 'name' ? !!newStyleProblem(st.draft.name, existing) : stepName === 'description' ? st.draft.description.includes('---')
          : stepName === 'instructions' ? !st.draft.instructions.trim() : false;
        if (bad) { st.problem = true; paintDialog(); return; }
        st.problem = false;
        if (st.step < W.steps.length - 1) { st.step += 1; paintDialog(); return; }
        save(st.state === 'exists');
      };
      const save = (replace) => {
        st.state = 'saving';
        paintDialog();
        const name = st.draft.name.trim();
        change('outputStyleCreate', { draft: { ...st.draft, name }, level: st.level, ...(replace ? { replace: true } : {}) }).then((r) => {
          if (!dialog || dialog.styles !== st) return;
          if (r && r.kind === 'exists') { st.state = 'exists'; paintDialog(); return; }
          if (!r || !Array.isArray(r.availableStyles) || !r.availableStyles.includes(name)) { st.state = 'savedWithoutReload'; paintDialog(); return; }
          if (st.switchNow) change('outputStyleSet', { name }).catch(() => {});
          closeDialog();
        }, (err) => { if (!dialog || dialog.styles !== st) return; st.state = 'failed'; st.message = String((err && err.message) || err).split('\n')[0]; paintDialog(); });
      };
      const field = (label, input, help, problem) => {
        const f = el('div', 'cl-style-field');
        const l = el('label', 'cl-style-label', label);
        f.append(l, input);
        f.append(problem ? statusLine(problem, 'cl-style-problem warn') : el('div', 'cl-help', help));
        return f;
      };
      const keyed = (input, multi) => {
        input.addEventListener('keydown', (e) => {
          if (multi && altEnterIn(e, input)) return;
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
          if (multi && !(e.metaKey || e.ctrlKey)) return;
          e.preventDefault();
          e.stopPropagation();
          next();
        });
        return input;
      };
      if (stepName === 'name' || stepName === 'description') {
        const input = el('input', 'cl-input cl-style-input');
        input.type = 'text';
        input.placeholder = W[stepName].placeholder;
        input.value = st.draft[stepName];
        input.setAttribute('aria-label', W[stepName].label);
        input.addEventListener('input', () => { st.draft[stepName] = input.value; });
        const problem = !st.problem ? '' : stepName === 'name' ? (nameProblem === 'taken' ? W.name.taken(st.draft.name.trim()) : nameProblem === 'empty' ? W.name.empty : nameProblem ? W.name.characters : '')
          : descProblem ? W.description.fence : '';
        out.push(field(W[stepName].label, keyed(input, false), W[stepName].help, problem));
      } else if (stepName === 'instructions') {
        const area = el('textarea', 'cl-input cl-style-input multi');
        area.placeholder = W.instructions.placeholder;
        area.value = st.draft.instructions;
        area.setAttribute('aria-label', W.instructions.label);
        area.addEventListener('input', () => { st.draft.instructions = area.value; });
        out.push(field(W.instructions.label, keyed(area, true), W.instructions.help, st.problem && instrEmpty ? W.instructions.empty : ''));
        out.push(checkRow(W.instructions.keep, st.draft.keepCodingInstructions, (on) => { st.draft.keepCodingInstructions = on; }), el('div', 'cl-help', W.instructions.keepHelp));
      } else {
        out.push(el('div', 'cl-style-label', W.save.label));
        const group = el('div', 'cl-style-levels');
        group.setAttribute('role', 'radiogroup');
        group.setAttribute('aria-label', W.save.label);
        const cwd = cwds()[0] || '';
        const sep = cwd.includes('\\') ? '\\' : '/';
        const paths = { project: cwd ? `${cwd}${sep}.claude${sep}output-styles${sep}${file}` : '', user: d.userDir ? `${d.userDir}${sep}${file}` : '' };
        for (const level of ['project', 'user']) {
          const [label, help] = W.save[level];
          const o = button(`cl-option${st.level === level ? ' current' : ''}`, null, () => { if (saving) return; st.level = level; st.state = 'idle'; paintDialog(); });
          o.setAttribute('role', 'radio');
          o.setAttribute('aria-checked', st.level === level ? 'true' : 'false');
          o.dataset.level = level;
          const words = el('div', 'cl-option-words');
          words.append(el('span', 'cl-option-label', label), el('span', 'cl-option-desc', paths[level] ? `${paths[level]} · ${help}` : help));
          o.append(words);
          group.append(o);
        }
        out.push(group, checkRow(W.save.switchNow, st.switchNow, (on) => { st.switchNow = on; }));
        if (st.state === 'exists') out.push(statusLine(W.save.exists(file), 'cl-style-problem warn'));
        if (st.state === 'failed') out.push(statusLine(W.save.failed(st.message), 'cl-style-problem warn'));
        if (done) out.push(statusLine(W.save.savedWithoutReload, 'cl-help'));
      }
      /* Each step starts in its box, as the panel's form does. */
      const at = `step:${st.step}`;
      if (st.focused !== at) {
        st.focused = at;
        setTimeout(() => { const i = dialog && dialog.styles === st && dialog.content.querySelector('.cl-style-input'); if (i && typeof i.focus === 'function') i.focus(); }, 0);
      }
      const acts = el('div', 'cl-style-actions');
      if (done) acts.append(button('cl-action primary', 'Done', () => closeDialog()));
      else {
        const last = st.step === W.steps.length - 1;
        const go = button('cl-action primary', !last ? 'Next' : st.state === 'exists' ? 'Replace' : saving ? 'Saving…' : 'Save', next);
        if (saving) working(go);
        go.disabled = saving;
        acts.append(go);
        if (st.step > 0) { const b = button('cl-action', 'Back', back); b.disabled = saving; acts.append(b); }
      }
      out.push(acts);
      return out;
    }
    /* A checkbox with its words, as the panel's form has them. */
    function checkRow(label, on, onChange) {
      const row = el('label', 'cl-check-row');
      const box = el('input', 'cl-check');
      box.type = 'checkbox';
      box.checked = !!on;
      box.addEventListener('change', () => onChange(box.checked === true));
      row.append(box, el('span', null, label));
      return row;
    }

    function paintDialog() {
      if (!dialog) return;
      if (dialog.feedback) { drawFeedback(); return; }
      const { kind, data, error } = dialog;
      if (dialog.slot) dialog.slot.replaceChildren();
      if (dialog.step) { dialog.step.replaceChildren(); dialog.titleEl.hidden = false; }
      let parts;
      /* As each panel's dialog says it: Hooks its sentence alone, Memory the reason alone, the others both. */
      if (error && kind === 'tags') {
        /* As the panel's Tags dialog says it: its sentence, and Try again. */
        const f = el('div', 'cl-dialog-message warn cl-tags-failed');
        f.append(el('span', null, FAILED.tags), button('cl-text-btn', 'Try again', readAgain));
        parts = [f];
      } else if (error && dialog.mcp) parts = drawMcpUnread(error);
      else if (error) parts = [el('p', 'cl-dialog-message warn', kind === 'hooks' ? FAILED.hooks : [FAILED[kind], String(error).replace(/^(Error: )+/, '')].filter(Boolean).join(' '))];
      else if (kind === 'usage' && dialog.waiting) parts = drawUsage(data, true);
      else if (!data) parts = dialog.mcp ? [loadingLine(kind, true), mcpFoot()] : [loadingLine(kind, false)];
      else if (kind === 'status') parts = drawStatus(data);
      else if (kind === 'sandbox') parts = drawSandbox(data);
      else if (kind === 'permissions') parts = drawPermissions(data);
      else if (kind === 'memory') parts = drawMemory(data);
      else if (kind === 'hooks') parts = drawHooks(data);
      else if (kind === 'usage') parts = drawUsage(data);
      else if (kind === 'tags') parts = drawTags(data);
      else if (kind === 'outputStyle') parts = drawStyles(data);
      else parts = drawPlugins(data);
      const focused = document.activeElement;
      const keep = focused && focused.classList && focused.classList.contains('cl-input') ? { cls: 'cl-input', at: focused.selectionStart } : null;
      dialog.content.replaceChildren(...parts);
      placeMenus();
      let kept = false;
      if (keep) { const again = dialog.content.querySelector(`.${keep.cls}`); if (again && !again.disabled) { kept = true; again.focus(); try { again.setSelectionRange(keep.at, keep.at); } catch (_) { /* not a text box */ } } }
      /* Where a page puts the focus once it is drawn (the MCP servers dialog's filter, a server page's back button). */
      const after = dialog.afterPaint;
      dialog.afterPaint = null;
      if (!kept && typeof after === 'function') after();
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
      if (styleMenu && m.kind === 'outputStyle' && Number(m.seq) === styleMenu.seq) { styleMenuData(m); return; }
      if (!dialog || m.kind !== dialog.kind || Number(m.seq) !== dialog.seq) return;
      if (m.state === 'more') {
        dialog.loadingMore = false;
        if (dialog.data && m.data && typeof m.data === 'object') dialog.data = { ...dialog.data, available: m.data.available || [], ...(m.data.error ? { availableError: m.data.error } : {}) };
      } else if (m.state === 'loading') {
        /* What the host kept from before Claude Code's answer is shown only while that answer is awaited. */
        if (!dialog.waiting) return;
        dialog.error = '';
        dialog.data = m.data && typeof m.data === 'object' ? m.data : null;
      } else if (m.again === true) {
        /* Read again after a change that failed: the data, keeping the line that says why. */
        if (m.data && typeof m.data === 'object' && !m.data.error) { dialog.data = m.data; if (dialog.plugins) { dialog.plugins.live = null; dialog.plugins.gen += 1; } }
      } else {
        dialog.error = m.error ? String(m.error) : (m.data && m.data.error && dialog.kind !== 'plugins' ? String(m.data.error) : '');
        dialog.data = m.data && typeof m.data === 'object' ? m.data : null;
        dialog.waiting = false;
        /* Whether the host can add MCP servers; the host says so even when it could not read the servers. */
        if (dialog.mcp) dialog.mcpAdd = m.mcpAdd === true;
        dialog.loadingMore = dialog.kind === 'plugins' && m.more === true;
      }
      if (dialog.kind === 'plugins' && dialog.install) installAsked();
      paintDialog();
    }

    /* The kinds the host opens that are the page's own boxes, not a dialog of this part's, by the hook that opens each:
       /skills opens the Slash commands dialog with the skills first (claude-slash-dialog.js), as the panel opens it. */
    const OPENERS = Object.freeze({ tasks: 'openTasks', model: 'openModels', context: 'openContext', skills: 'openSkills' });
    const TYPES = new Set(['claudeChanges', 'claudeCache', 'claudeAuto', 'claudeDialog', 'claudeOpenDialog', 'claudeOpDone', 'claudeHeld', 'claudeHeldMessages',
      'claudeAlwaysDeliver', 'claudeAnswerHeldDone', 'claudeStopAlwaysDeliverDone', 'claudeBypassSwitchDone', 'claudeSignIn', 'claudeSignInState', 'claudeProgram']);
    post({ type: 'claudeReady' });
    return {
      handles: (type) => TYPES.has(type),
      onMessage(m) {
        if (m.type === 'claudeChanges') paintChanges(m);
        else if (m.type === 'claudeCache') {
          record = m.record && typeof m.record === 'object' ? m.record : null;
          if (m.opened !== true && record) served = true;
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
        } else if (m.type === 'claudeOpenDialog') {
          const kind = String(m.kind || '');
          const page = typeof m.page === 'string' ? m.page : '';
          const opener = OPENERS[kind];
          if (opener) { if (typeof deps[opener] === 'function') deps[opener](page); } else if (kind === 'outputStyle') openStyleMenu(); else openDialog(kind, page, m);
        }
        else if (m.type === 'claudeSignIn' || m.type === 'claudeSignInState') { if (signInPage) signInPage.onMessage(m); }
        /* The conversation runs a new program: what the one before needed to take plugin changes up is gone with it. */
        else if (m.type === 'claudeProgram') forgetRestartNeeds();
        else if (m.type === 'claudeDialog') onDialogData(m);
        else if (m.type === 'claudeOpDone') changed(m);
        else if (m.type === 'claudeHeld') {
          noteHeld(m.held);
          paintHeld();
        } else if (m.type === 'claudeHeldMessages') {
          held.clear();
          for (const c of Array.isArray(m.cards) ? m.cards : []) noteHeld(c);
          paintHeld();
        } else if (m.type === 'claudeAnswerHeldDone') {
          const holdId = heldAsked.get(Number(m.seq));
          if (holdId === undefined) return;
          heldAsked.delete(Number(m.seq));
          const result = m.ok === true && m.data && typeof m.data === 'object' ? m.data.result : '';
          if (m.ok !== true) heldState = 'failed';
          else { heldState = ''; if (heldLeaves(result)) held.delete(holdId); }
          paintHeld();
        } else if (m.type === 'claudeAlwaysDeliver') {
          always = typeof m.scope === 'string' && m.scope ? { scope: m.scope, paused: m.paused === true } : null;
          alwaysFailed = false;
          paintAlways();
        } else if (m.type === 'claudeStopAlwaysDeliverDone') {
          if (Number(m.seq) !== stopAsked) return;
          if (m.ok !== true) { alwaysFailed = true; paintAlways(); }
        } else if (m.type === 'claudeBypassSwitchDone') {
          if (m.ok !== true && typeof deps.notice === 'function') deps.notice(`Couldn't answer Switch to bypass permissions?: ${String((m.error && m.error.message) || 'failed').split('\n')[0]}`);
        }
      },
      /* The permission mode changed: the offer may show or go. */
      modeChanged: () => paintOffer(),
      askBypassSwitch,
      modelTip,
      paintModel,
      blockOf,
      createDialog,
      fillDialog,
      dialogOpen: () => !!dialog,
      closeDialog,
      /* The list /rewind opens (Rewind to before…); and the same list drawn again while it is open, once the page's view
         was drawn anew and its rows' ids moved. */
      openRewind: () => openDialog('rewind'),
      refreshRewind: () => { if (dialog && dialog.kind === 'rewind') drawRewind(); },
      /* The MCP servers dialog /mcp and Customize's MCP servers open. */
      openMcp: () => openDialog('status', 'mcp'),
      /* Opens the Account and usage dialog; the usage warning's View usage button calls it
         (media/claude-banners.js). */
      openUsage: () => openDialog('usage'),
    };
  }

  return { bypassSwitchChoices, BYPASS_SWITCH_TEXT, cacheWindow, idleText, agoText, tokensText, cacheTip, cacheHint, cacheTimeLeft, resumeNote, changesButton, CHANGES_NOTE, blockedReason, blockOf,
    typedMessages, autoOffer, AUTO_TEXT, AUTO_DOCS, statusSections, statusPieces, sandboxView, insideScroll, skillRows, SKILL_ORDER, pluginTabs, installOutcome, marketOfSource, githubRepoOf, INSTALL_WORDS, failureBox, failureWords, uninstallAsk, savedDataAsk,
    loadFailedBox, boxCaution, boxButtons, versionText, marketSource, BUILTIN_GROUPS, removeMarketBox, permissionView, RULE_DESTINATIONS, memoryView, memoryAgo,
    heldView, alwaysLine, heldLeaves, mcpFields, mcpContent, linkParts, mcpActions, mcpAddOf, commandWords, MCP_TRANSPORTS, MCP_SCOPES, MCP_DOCS,
    mcpGroups, mcpFacts, mcpErrorLine, mcpServerActions, mcpSignsIn, mcpUnused, mcpState, mcpShownName, mcpScopeLabel, MCP_MARKS, MCP_POLL_MS, MCP_PENDING_READS,
    tagKeyName, tagWire, tagsView, TAG_WORDS, TAGS_MAX, newStyleProblem, styleShown, styleRows, styleStep, STYLE_WORDS, updateNote, teamDisableAsk, optionFields,
    memoryShown, hooksView, hookFormOf, hookOf, hookIf, hookFieldValue, hookFieldText, HOOK_FIELDS, HOOK_TYPES, HOOK_SAVE_TO, errorLine, noteLine, installsText, sourceShown, bidiSafe, PENDING_MS, PENDING_READS, INSTALL_SCOPES, INSTALL_CAUTION, HIDDEN_PLUGINS, TITLES,
    durationText, costText, countText, tokensLine, usageModelName, planName, resetText, timeLeft, usageView, waitingUsageView, insightsView, fixWords, INSIGHT_SHOWN, USAGE_NONE, USAGE_NOT_YET, USAGE_LOADING,
    MANAGE_USAGE, LOADING_LINE, settleDialogs, create };
}));
