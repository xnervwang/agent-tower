// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation's page adds as Claude Code's own panel has it, from the data the Claude Code engine
 * gives (src/engines/claude/extras.js): the session's changes as +N −M beside the message box's buttons, which opens
 * them in a multi-file diff; the prompt cache's state, a clock that turns up once the cache has gone cold and a line in
 * the model pill's tooltip while it is warm; the Status, Sandbox, Skills and Plugins dialogs, read only; the card that
 * offers auto mode as the default permission mode; the Continue / Stop card of auto mode's built-in classifier; and the
 * words of a call auto mode's classifier refused. The host's side is chat/src/host/claude-extras.js. The page loads it
 * as window.ClaudeExtras; chat.js creates it for a Claude Code page only.
 *
 * Messages in:  claudeChanges { count, added, removed }, claudeCache { record }, claudeAuto { auto, mode },
 *               claudeDialog { kind, seq, state: 'loading' | 'ready' | 'more', data, error }.
 * Messages out: claudeReady, claudeReview, claudeDialog { kind, seq }, claudeAutoAnswer { choice },
 *               claudeRespondDialog { requestId, choice }.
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

  /* What the Sandbox dialog draws from sandboxInfo(): { note, warning, modes: [{ value, label, description, current }],
     fallback: { on, text }, excluded, dependencies: { errors, warnings }, restrictions: [[label, values]], managedDomains,
     supported }. */
  function sandboxView(info) {
    const s = info && typeof info === 'object' ? info : {};
    const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
    const deps = { errors: list(s.dependencies && s.dependencies.errors), warnings: list(s.dependencies && s.dependencies.warnings) };
    const supported = s.supported !== false;
    let note = '';
    if (!supported) note = 'Sandboxing is not available on this platform.';
    else if (s.locked) note = 'These settings are set by a higher-priority configuration and cannot be changed here.';
    else if (deps.errors.length) note = 'The sandbox cannot run until the missing dependencies below are installed.';
    const warning = supported && s.enabledInSettings && !s.enabled && !deps.errors.length
      ? 'The sandbox is on in the settings but did not start in this session; start a new session to try again.' : '';
    const current = !s.noSandboxAllowed && s.mode === 'disabled' ? 'regular' : String(s.mode || '');
    const modes = [
      ...(s.autoAllowAvailable ? [{ value: 'auto-allow', label: 'Sandbox commands, with auto-allow', description: 'Sandboxed commands run without a permission prompt; your ask and deny rules still apply' }] : []),
      { value: 'regular', label: s.autoAllowAvailable ? 'Sandbox commands, with regular permissions' : 'Sandbox commands', description: 'Commands run inside the sandbox; the usual permission prompts apply' },
      ...(s.noSandboxAllowed ? [{ value: 'disabled', label: 'No sandbox', description: 'Commands run outside the sandbox' }] : []),
    ].map((m) => ({ ...m, current: m.value === current }));
    const on = s.unsandboxedFallback === true;
    const fallback = { on, text: on ? 'When a command fails because of a sandbox restriction, Claude may retry it outside the sandbox, with the usual permission prompts.'
      : 'While the sandbox is running, every command Claude runs must run in it, unless its pattern is excluded below.' };
    const x = s.restrictions && typeof s.restrictions === 'object' ? s.restrictions : {};
    const restrictions = [['Denied reads', list(x.denyRead)], ['Allowed within denied reads', list(x.allowRead)], ['Allowed writes', list(x.allowWrite)],
      ['Denied within allowed writes', list(x.denyWrite)], [x.networkManaged ? 'Allowed domains (managed)' : 'Allowed domains', list(x.allowedDomains)],
      ['Denied domains', list(x.deniedDomains)], ['Allowed Unix sockets', list(x.unixSockets)]].filter(([, v]) => v.length);
    return { supported, note, warning, modes, fallback, excluded: list(s.excludedCommands), dependencies: deps, restrictions,
      managedDomains: !!x.networkManaged && !list(x.allowedDomains).length };
  }

  /* ---------- the Skills list ---------- */

  const SKILL_STATES = Object.freeze({ on: 'On', 'name-only': 'Name only', 'user-invocable-only': 'User only', off: 'Off' });
  const SKILL_NOTES = Object.freeze({ on: 'Listed for Claude, and yours to invoke', 'name-only': 'Listed for Claude by name only, without its description',
    'user-invocable-only': 'Yours to invoke; Claude does not see it', off: 'Hidden from Claude and from the command list' });
  const SKILL_LOCKS = Object.freeze({ plugin: 'Managed with its plugin', author: "Set in the skill's own file", policy: 'Set by a higher-priority configuration', flag: 'Set by a higher-priority configuration' });
  /* A skill's size: < 20, ~200. */
  const skillTokens = (n) => (n < 20 ? '< 20' : `~${Math.round(n / 10) * 10}`);
  /* The rows of the Skills list, by name: [{ name, description, source, state, title }]. */
  function skillRows(info) {
    const list = info && Array.isArray(info.skills) ? info.skills.filter((s) => s && s.name) : [];
    return list.map((s) => {
      const state = SKILL_STATES[s.state] ? s.state : 'on';
      const lock = s.lockedBy ? SKILL_LOCKS[s.lockedBy] || 'Set by a higher-priority configuration' : '';
      return { name: `/${s.displayName || s.name}`, description: String(s.description || ''), source: `${s.source || 'skill'} · ${skillTokens(Number(s.tokens) || 0)} tokens`,
        state: `${SKILL_STATES[state]}${lock ? ' · locked' : ''}`, locked: !!lock, title: lock ? `${SKILL_STATES[state]}, locked. ${lock}` : SKILL_NOTES[state] };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }

  /* ---------- the Plugins dialog ---------- */

  const SCOPES = Object.freeze({ user: 'User', project: 'Project', local: 'Local', managed: 'Managed' });
  /* The Plugins dialog's tabs from listPlugins(): { installed, builtin, available, marketplaces } with each row's lines
     drawn, `query` filtering them by name, marketplace and description. */
  function pluginTabs(data, query = '') {
    const d = data && typeof data === 'object' ? data : {};
    const q = String(query || '').trim().toLowerCase();
    const hit = (...texts) => !q || texts.some((t) => String(t || '').toLowerCase().includes(q));
    const rows = (Array.isArray(d.installed) ? d.installed : []).filter((p) => p && p.id);
    const row = (p) => ({ id: p.id, name: p.displayName || p.name || p.id, enabled: p.enabled === true,
      from: [p.marketplace ? `from ${p.marketplace}` : '', p.version ? `v${String(p.version).replace(/^v/, '')}` : '', SCOPES[p.scope] || p.scope || ''].filter(Boolean).join(' · '),
      summary: String(p.summary || '') });
    const installed = rows.filter((p) => !p.builtin).filter((p) => hit(p.name, p.displayName, p.marketplace, p.summary)).map(row);
    const builtin = rows.filter((p) => p.builtin).filter((p) => hit(p.name, p.displayName, p.summary)).map(row);
    const available = (Array.isArray(d.available) ? d.available : []).filter((p) => p && p.id).filter((p) => hit(p.name, p.marketplace, p.description))
      .map((p) => ({ id: p.id, name: p.name || p.id, description: String(p.description || ''), from: p.marketplace ? `from ${p.marketplace}` : '' }));
    const marketplaces = (Array.isArray(d.marketplaces) ? d.marketplaces : []).filter((m) => m && m.name).filter((m) => hit(m.name, m.path))
      .map((m) => ({ name: m.name, source: [m.source, m.path].filter(Boolean).join(' · ') }));
    return { installed, builtin, available, marketplaces, counts: { plugins: rows.filter((p) => !p.builtin).length, builtin: rows.filter((p) => p.builtin).length, marketplaces: (Array.isArray(d.marketplaces) ? d.marketplaces : []).length } };
  }
  /* Why a dialog's switches and buttons do nothing here, written under its title. */
  const READ_ONLY = Object.freeze({
    plugins: 'To install, remove, turn on or turn off a plugin, run claude plugin in a terminal.',
    sandbox: 'To change these settings, edit sandbox in a Claude Code settings file (/permissions opens one).',
    skills: 'To change what Claude sees of a skill, edit skillOverrides in a Claude Code settings file.',
  });
  const TITLES = Object.freeze({ status: 'Status', sandbox: 'Sandbox', skills: 'Skills', plugins: 'Plugins' });
  const LOADING = Object.freeze({ status: 'Loading status…', sandbox: 'Loading…', skills: 'Loading skills…', plugins: 'Loading plugins…' });
  const FAILED = Object.freeze({ status: 'Couldn’t load status:', sandbox: 'Couldn’t load the sandbox settings:', skills: 'Couldn’t load the skills:', plugins: 'Your plugins and marketplaces couldn’t be loaded:' });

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
      post({ type: 'claudeDialog', kind, seq: dialog.seq });
    }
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
    const readOnly = (kind) => el('p', 'cl-read-only', READ_ONLY[kind]);
    function drawStatus(d) {
      const out = [];
      for (const s of statusSections(d)) {
        const sec = section(s.title);
        sec.append(rowsOf(s.rows));
        out.push(sec);
      }
      return out.length ? out : [el('p', 'cl-dialog-message', 'Claude Code gave no status.')];
    }
    function drawSandbox(d) {
      const v = sandboxView(d);
      const out = [readOnly('sandbox')];
      if (v.note) out.push(el('p', 'cl-lock', v.note));
      if (v.warning) out.push(el('p', 'cl-lock warn', v.warning));
      if (!v.supported) return out;
      const mode = section('Mode');
      const group = el('div', 'cl-options');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', 'Mode');
      for (const m of v.modes) {
        const o = el('div', `cl-option${m.current ? ' current' : ''}`);
        o.setAttribute('aria-current', m.current ? 'true' : 'false');
        const words = el('div', 'cl-option-words');
        words.append(el('span', 'cl-option-label', m.label), el('span', 'cl-option-desc', m.description));
        o.append(words);
        if (m.current) o.append(icon('check'));
        group.append(o);
      }
      mode.append(group);
      const over = section('Overrides');
      const row = el('div', 'cl-switch-row');
      const sw = el('span', `cl-switch${v.fallback.on ? ' on' : ''}`);
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', v.fallback.on ? 'true' : 'false');
      sw.setAttribute('aria-disabled', 'true');
      sw.title = READ_ONLY.sandbox;
      row.append(el('span', 'cl-switch-label', 'Allow unsandboxed fallback'), sw);
      over.append(row, el('p', 'cl-help', v.fallback.text));
      const ex = section('Excluded commands');
      ex.append(el('p', 'cl-help', 'Commands matching these patterns run outside the sandbox.'));
      if (v.excluded.length) {
        const ul = el('ul', 'cl-list');
        for (const c of v.excluded) ul.append(el('li', 'cl-mono', c));
        ex.append(ul);
      } else ex.append(el('p', 'cl-help', 'None'));
      out.push(mode, over, ex);
      if (v.dependencies.errors.length || v.dependencies.warnings.length) {
        const dep = section('Dependencies');
        const ul = el('ul', 'cl-list');
        for (const e of v.dependencies.errors) ul.append(el('li', 'warn', e));
        for (const w of v.dependencies.warnings) ul.append(el('li', '', w));
        dep.append(ul);
        out.push(dep);
      }
      if (v.managedDomains) out.push(el('p', 'cl-help', 'The allowed domains are set by a higher-priority configuration.'));
      if (v.restrictions.length) {
        const r = section('Restrictions');
        r.append(rowsOf(v.restrictions.map(([label, values]) => ({ label, value: values.join(', ') }))));
        out.push(r);
      }
      return out;
    }
    function drawSkills(d) {
      const rows = skillRows(d);
      if (!rows.length) return [el('p', 'cl-dialog-message', 'No skills in this session.')];
      const list = el('div', 'cl-skill-list');
      for (const r of rows) {
        const line = el('div', 'cl-skill');
        const words = el('div', 'cl-skill-words');
        words.append(el('span', 'cl-skill-name', r.name), el('span', 'cl-skill-desc', r.description), el('span', 'cl-skill-source', r.source));
        const state = el('span', `cl-skill-state${r.locked ? ' locked' : ''}`);
        if (r.locked) state.append(icon('lock'));
        state.append(document.createTextNode(r.state));
        state.title = r.title;
        line.append(words, state);
        list.append(line);
      }
      return [readOnly('skills'), list];
    }
    function drawPlugins(d) {
      const t = pluginTabs(d, dialog ? dialog.query : '');
      const tab = dialog ? dialog.tab : 'plugins';
      const bar = el('div', 'cl-tabs');
      bar.setAttribute('role', 'tablist');
      for (const [id, label, count] of [['plugins', 'Plugins', t.counts.plugins], ['builtin', 'Built-in', t.counts.builtin], ['marketplaces', 'Marketplaces', t.counts.marketplaces]]) {
        const b = el('button', `cl-tab${tab === id ? ' active' : ''}`);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', tab === id ? 'true' : 'false');
        b.dataset.tab = id;
        b.append(document.createTextNode(label));
        if (count > 0) b.append(el('span', 'cl-tab-count', String(count)));
        b.addEventListener('click', () => { if (dialog) { dialog.tab = id; paintDialog(); } });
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
      const out = [readOnly('plugins'), bar, search];
      const pluginRow = (p) => {
        const li = el('li', 'cl-plugin');
        const top = el('div', 'cl-plugin-top');
        const state = el('span', `cl-switch${p.enabled ? ' on' : ''}`);
        state.setAttribute('role', 'switch');
        state.setAttribute('aria-checked', p.enabled ? 'true' : 'false');
        state.setAttribute('aria-disabled', 'true');
        state.title = `${p.enabled ? 'On' : 'Off'}. ${READ_ONLY.plugins}`;
        top.append(el('span', 'cl-plugin-name', p.name), state);
        li.append(top);
        if (p.summary) li.append(el('div', 'cl-plugin-desc', p.summary));
        if (p.from) li.append(el('div', 'cl-plugin-from', p.from));
        return li;
      };
      const list = (rows, draw) => { const ul = el('ul', 'cl-plugin-list'); for (const r of rows) ul.append(draw(r)); return ul; };
      if (tab === 'plugins') {
        const inst = section('Installed');
        inst.append(t.installed.length ? list(t.installed, pluginRow) : el('p', 'cl-help', dialog && dialog.query ? 'No matching plugins' : 'No plugins installed'));
        out.push(inst);
        if (t.counts.builtin && !(dialog && dialog.query)) {
          const all = el('button', 'cl-text-btn', `All ${t.counts.builtin} built-in plugins ›`);
          all.type = 'button';
          all.addEventListener('click', () => { if (dialog) { dialog.tab = 'builtin'; paintDialog(); } });
          out.push(all);
        }
        const avail = section('Available');
        if (dialog && dialog.loadingMore) avail.append(el('p', 'cl-help', 'Loading available plugins…'));
        else if (d && d.availableError) avail.append(el('p', 'cl-help warn', `Couldn’t list the available plugins: ${d.availableError}`));
        else if (t.available.length) {
          avail.append(list(t.available, (p) => {
            const li = el('li', 'cl-plugin');
            li.append(el('span', 'cl-plugin-name', p.name));
            if (p.description) li.append(el('div', 'cl-plugin-desc', p.description));
            if (p.from) li.append(el('div', 'cl-plugin-from', p.from));
            return li;
          }));
        } else avail.append(el('p', 'cl-help', 'No other plugins in your marketplaces'));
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
      dialog.content.replaceChildren(...parts);
    }
    function onDialogData(m) {
      if (!dialog || m.kind !== dialog.kind || Number(m.seq) !== dialog.seq) return;
      if (m.state === 'more') {
        dialog.loadingMore = false;
        if (dialog.data && m.data && typeof m.data === 'object') dialog.data = { ...dialog.data, available: m.data.available || [], ...(m.data.error ? { availableError: m.data.error } : {}) };
      } else {
        dialog.error = m.error ? String(m.error) : (m.data && m.data.error && dialog.kind !== 'plugins' ? String(m.data.error) : '');
        dialog.data = m.data && typeof m.data === 'object' ? m.data : null;
        dialog.loadingMore = dialog.kind === 'plugins' && m.more === true;
      }
      paintDialog();
    }

    const TYPES = new Set(['claudeChanges', 'claudeCache', 'claudeAuto', 'claudeDialog', 'claudeOpenDialog']);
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

  return { cacheWindow, idleText, tokensText, cacheTip, cacheHint, cacheTimeLeft, resumeNote, changesButton, CHANGES_NOTE, blockedReason, blockOf,
    autoOffer, AUTO_TEXT, AUTO_DOCS, statusSections, sandboxView, skillRows, pluginTabs, READ_ONLY, TITLES, create };
}));
