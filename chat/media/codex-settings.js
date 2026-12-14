// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab's page (chat/src/host/codex-settings-panel.js is the host's side): a list of sections on the
 * left, the one picked on the right, drawn as Codex's settings page draws them. What needs no DOM is exported for the
 * checks; in the webview the page runs itself.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else api.run(root);
}(typeof self !== 'undefined' ? self : this, () => {
  const SECTIONS = Object.freeze([
    { id: 'configuration', label: 'Configuration', icon: 'settings', subtitle: 'Codex\'s own configuration file' },
    { id: 'personalization', label: 'Personalization', icon: 'person', subtitle: 'Choose what Codex remembers and how it works' },
    { id: 'mcp', label: 'MCP servers', icon: 'server', subtitle: 'Connect external tools and data sources' },
    { id: 'hooks', label: 'Hooks', icon: 'zap', subtitle: 'Manage lifecycle hooks from config and enabled plugins' },
    { id: 'plugins', label: 'Plugins', icon: 'extensions', subtitle: 'Turn the plugins of Codex\'s local marketplaces on or off' },
  ]);

  /* Codex's hook events by the names its settings page gives them. */
  const EVENTS = Object.freeze({
    preToolUse: 'PreToolUse', postToolUse: 'PostToolUse', permissionRequest: 'PermissionRequest', userPromptSubmit: 'UserPromptSubmit',
    sessionStart: 'SessionStart', sessionEnd: 'SessionEnd', stop: 'Stop', subagentStart: 'SubagentStart', subagentStop: 'SubagentStop',
    preCompact: 'PreCompact', postCompact: 'PostCompact', preModelRequest: 'PreModelRequest', postModelRequest: 'PostModelRequest', interrupt: 'Interrupt',
  });
  const eventName = (e) => EVENTS[e] || (e ? String(e).charAt(0).toUpperCase() + String(e).slice(1) : 'Hook');

  /* Whether a hook waits for the user's trust before it runs, and why, as Codex's page says it. */
  const needsReview = (h) => !!h && !h.isManaged && (h.trustStatus === 'untrusted' || h.trustStatus === 'modified');
  const reviewReason = (h) => (h.trustStatus === 'modified' ? 'Hook changed since last trusted' : h.trustStatus === 'untrusted' ? 'New hook' : '');

  /* The hooks by where they come from, in Codex's order: each plugin's, the user's config, the projects', the rest. */
  function hookGroups(hooks, pluginNames = {}) {
    const groups = new Map();
    const add = (key, title, kind, h) => {
      if (!groups.has(key)) groups.set(key, { key, title, kind, hooks: [], review: 0 });
      const g = groups.get(key);
      g.hooks.push(h);
      if (needsReview(h)) g.review++;
    };
    for (const h of Array.isArray(hooks) ? hooks : []) {
      if (!h || !h.key) continue;
      if (h.pluginId || h.source === 'plugin') add(`plugin:${h.pluginId || ''}`, pluginNames[h.pluginId] || h.pluginId || 'Unknown plugin', 'plugin', h);
      else if (h.source === 'user') add('user', 'User config', 'user', h);
      else if (h.source === 'project') add('project', 'Project config', 'project', h);
      else if (h.source === 'admin') add('admin', 'Admin config', 'admin', h);
      else add('other', 'Other sources', 'other', h);
    }
    const order = { plugin: 0, user: 1, project: 2, admin: 3, other: 4 };
    const list = [...groups.values()];
    /* Plugins of one name are told apart by their ids. */
    for (const g of list) {
      if (g.kind === 'plugin' && list.filter((x) => x.title === g.title).length > 1) g.detail = g.key.slice('plugin:'.length).split('@')[0];
    }
    return list.sort((a, b) => order[a.kind] - order[b.kind] || a.title.localeCompare(b.title) || String(a.detail || '').localeCompare(String(b.detail || '')));
  }

  /* A plugin's name, and its id's name too when another plugin of the list has the same name. */
  function pluginName(p, list) {
    const name = p.displayName || p.name || p.id;
    const same = (Array.isArray(list) ? list : []).filter((x) => x && (x.displayName || x.name || x.id) === name).length > 1;
    return { name, detail: same ? String(p.id || '').split('@')[0] : '' };
  }

  /* An MCP server's state in words: what Codex reports for the tab's conversation, else what its config says. */
  function serverState(s) {
    if (!s) return '';
    if (!s.enabled || s.status === 'disabled') return 'Disabled';
    const tools = Array.isArray(s.tools) ? s.tools.length : 0;
    const count = `${tools} ${tools === 1 ? 'tool' : 'tools'}`;
    if (s.status === 'failed' || (s.startup && s.startup.status === 'failed')) return `Failed${s.toolsError || (s.startup && s.startup.error) ? `: ${s.toolsError || s.startup.error}` : ''}`;
    if (s.toolsError) return `Failed: ${s.toolsError}`;
    if (s.status === 'connected') return `Connected · ${count}`;
    if (s.startup && s.startup.status === 'starting') return 'Starting…';
    return tools ? count : 'Not started';
  }
  /* How a configured server is started: its command and arguments, or its URL. */
  const serverHow = (s) => (s.url ? s.url : [s.command, ...(Array.isArray(s.args) ? s.args : [])].filter(Boolean).join(' '));

  /* config.toml's servers, and those plugins bring. */
  function serverGroups(servers) {
    const list = Array.isArray(servers) ? servers.filter((s) => s && s.name) : [];
    return { mine: list.filter((s) => s.configured), plugins: list.filter((s) => !s.configured) };
  }

  /* The plugins Codex installed, and the marketplaces' others. */
  const pluginGroups = (list) => ({ installed: list.filter((p) => p.installed), available: list.filter((p) => !p.installed) });

  /* The text the instructions box shows: the draft being edited, or what AGENTS.md holds. */
  const instructionsShown = (draft, saved) => (typeof draft === 'string' ? draft : String(saved || ''));

  /* ---------- the page ---------- */

  function run(win) {
    const doc = win.document;
    const vsapi = win.acquireVsCodeApi();
    const nav = doc.getElementById('nav');
    const main = doc.getElementById('main');
    const state = { section: 'configuration', target: { channels: [], channel: '', conversation: '' }, data: {}, error: {}, notice: {}, busy: {}, draft: null };

    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const icon = (name) => { const i = el('i', `codicon codicon-${name}`); i.setAttribute('aria-hidden', 'true'); return i; };
    const send = (msg) => vsapi.postMessage(msg);
    const button = (cls, text, onClick, title) => {
      const b = el('button', cls, text);
      b.type = 'button';
      if (title) b.title = title;
      b.addEventListener('click', onClick);
      return b;
    };
    const toggle = (on, label, onChange, { disabled = false, title = '' } = {}) => {
      const b = el('button', 'switch');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.setAttribute('aria-label', label);
      b.disabled = disabled;
      if (title) b.title = title;
      b.append(el('span', 'knob'));
      b.addEventListener('click', () => { b.disabled = true; onChange(!on); });
      return b;
    };
    const row = (title, desc, ...ctrls) => {
      const r = el('div', 'row');
      const t = el('div', 'row-text');
      t.append(title instanceof win.Node ? title : el('div', 'row-title', title));
      for (const d of [].concat(desc || [])) if (d) t.append(d instanceof win.Node ? d : el('div', 'row-desc', d));
      const c = el('div', 'row-ctrl');
      c.append(...ctrls.filter(Boolean));
      r.append(t, c);
      return r;
    };
    const group = (title, ...extra) => {
      const g = el('div', 'group-head');
      g.append(el('h2', '', title), ...extra.filter(Boolean));
      return g;
    };

    function drawNav() {
      nav.replaceChildren(...SECTIONS.map((s) => {
        const b = button(`nav-item${s.id === state.section ? ' on' : ''}`, '', () => show(s.id), s.label);
        b.append(icon(s.icon), el('span', 'nav-label', s.label));
        if (s.id === state.section) b.setAttribute('aria-current', 'page');
        return b;
      }));
    }

    function show(id) {
      if (!SECTIONS.some((s) => s.id === id)) return;
      if (id !== state.section) state.notice[state.section] = null;
      state.section = id;
      drawNav();
      draw();
      send({ type: 'read', section: id });
    }

    function head(s) {
      const h = el('header', 'head');
      const titles = el('div', 'titles');
      titles.append(el('h1', '', s.label), el('div', 'subtitle', s.subtitle));
      const side = el('div', 'head-side');
      const t = state.target;
      if (t.conversation) {
        const of = el('span', 'for', t.conversation === true ? 'For this conversation' : `For “${t.conversation}”`);
        of.title = 'The Codex of this conversation: its channel, its folder\'s project hooks and skills';
        side.append(of);
      }
      if (t.channels.length > 1) {
        const pick = el('select', 'channel');
        pick.setAttribute('aria-label', 'Channel');
        for (const name of t.channels) {
          const o = el('option', '', name);
          o.value = name;
          if (name === t.channel) o.selected = true;
          pick.append(o);
        }
        pick.addEventListener('change', () => send({ type: 'channel', name: pick.value }));
        side.append(pick);
      }
      const again = button('icon-btn', '', () => send({ type: 'read', section: s.id }), `Read the ${s.label.toLowerCase()} again`);
      again.setAttribute('aria-label', 'Reload');
      again.append(icon('refresh'));
      side.append(again);
      h.append(titles, side);
      return h;
    }

    function draw() {
      const s = SECTIONS.find((x) => x.id === state.section);
      const parts = [head(s)];
      const notice = state.notice[s.id];
      if (notice) parts.push(el('div', `notice${notice.ok ? ' ok' : ''}`, notice.text));
      const data = state.data[s.id];
      if (state.error[s.id]) {
        const box = el('div', 'error');
        box.append(el('span', '', `Codex could not be asked: ${state.error[s.id]}`), button('secondary', 'Retry', () => send({ type: 'read', section: s.id })));
        parts.push(box);
      } else if (!data) parts.push(el('div', 'muted', 'Loading…'));
      else parts.push(...(DRAW[s.id](data) || []));
      main.replaceChildren(...parts);
    }

    const DRAW = {
      configuration(d) {
        const open = button('secondary', 'Open config.toml', () => send({ type: 'openConfig' }));
        return [group('Custom config.toml settings'), row('config.toml', ['Edit your config to customize agent behavior', d.path ? el('div', 'row-desc mono', d.path) : null], open)];
      },
      personalization(d) {
        const out = [];
        const ins = d.instructions || {};
        const save = button('secondary', 'Save', () => { send({ type: 'saveInstructions', contents: text.value }); state.draft = null; save.disabled = true; });
        const text = el('textarea', 'instructions');
        text.placeholder = 'Add your custom instructions…';
        text.rows = 8;
        text.value = instructionsShown(state.draft, ins.contents);
        save.disabled = typeof state.draft !== 'string' || state.draft === String(ins.contents || '');
        text.addEventListener('input', () => { state.draft = text.value; save.disabled = text.value === String(ins.contents || ''); });
        const desc = el('div', 'row-desc', 'Applies on this computer. Codex reads its AGENTS.md file for instructions; a repository\'s instructions may also apply. ');
        if (ins.path) desc.append(button('link', 'Open AGENTS.md', () => send({ type: 'openFile', path: ins.path })));
        out.push(row('Codex instructions', [desc], save));
        if (ins.hasOverride) out.push(el('div', 'notice', 'These instructions are overridden by AGENTS.override.md'));
        out.push(text);
        const m = d.memories || {};
        if (m.available === true) {
          out.push(group('Codex memory'), el('div', 'row-desc group-desc', 'Configure how Codex manages memory on this computer.'));
          out.push(row('Enable Codex memories', 'Create memories from chats on this computer and use them to personalize future chats',
            toggle(m.enabled === true, 'Enable Codex memories', (on) => send({ type: 'setMemories', enabled: on }))));
          out.push(row('Allow memories from tool-assisted chats', 'Generate memories from chats that used MCP tools or web search',
            toggle(m.fromToolAssisted === true, 'Allow memories from tool-assisted chats', (on) => send({ type: 'setMemories', fromToolAssisted: on }))));
          out.push(row('Delete Codex memories', 'Delete all Codex memories on this computer', button('danger', 'Delete', () => send({ type: 'resetMemories' }))));
        }
        return out;
      },
      mcp(d) {
        const { mine, plugins } = serverGroups(d.servers);
        const out = [];
        const add = button('secondary', 'Add in config.toml', () => send({ type: 'openConfig' }), 'MCP servers are added in config.toml\'s [mcp_servers] table');
        out.push(group('Servers', add));
        if (!mine.length) out.push(el('div', 'muted', 'No MCP servers in config.toml'));
        /* A failure's whole text is the line's tooltip; the line shows two lines of it. */
        const stateLine = (s) => { const t = serverState(s); const d = el('div', /^Failed/.test(t) ? 'row-desc bad clamp' : 'row-desc', t); d.title = t; return d; };
        for (const s of mine) {
          out.push(row(s.name, [serverHow(s) ? el('div', 'row-desc mono', serverHow(s)) : null, stateLine(s)],
            toggle(s.enabled, `Turn ${s.name} on`, (on) => send({ type: 'setMcp', name: s.name, enabled: on }))));
        }
        if (plugins.length) {
          out.push(group('From plugins'));
          for (const s of plugins) out.push(row(s.name, stateLine(s)));
        }
        return out;
      },
      hooks(d) {
        const out = [];
        const groups = hookGroups(d.hooks, d.pluginNames || {});
        if (groups.some((g) => g.review)) out.push(el('div', 'notice', 'Hooks run outside of the sandbox and may be unsafe'));
        if (!groups.length) out.push(row('No hooks found', 'Configured hooks will appear here'));
        for (const g of groups) {
          const all = g.review ? button('secondary', 'Trust all', () => send({ type: 'trustHooks', keys: g.hooks.filter(needsReview).map((h) => h.key) })) : null;
          const count = el('span', 'count', `${g.hooks.length} ${g.hooks.length === 1 ? 'hook' : 'hooks'}${g.review ? ` · ${g.review} ${g.review === 1 ? 'needs' : 'need'} review` : ''}`);
          out.push(group(g.detail ? `${g.title} · ${g.detail}` : g.title, count, all));
          for (const h of g.hooks) {
            const title = el('div', 'row-title');
            title.append(el('span', '', eventName(h.eventName)), h.matcher ? el('span', 'tag', h.matcher) : '');
            const what = h.command || [h.server, h.tool].filter(Boolean).join(' ') || h.handlerType;
            const reason = reviewReason(h);
            const trust = needsReview(h) ? button('secondary', 'Trust', () => send({ type: 'trustHooks', keys: [h.key] })) : null;
            const sw = toggle(h.enabled && !needsReview(h), `Turn the ${eventName(h.eventName)} hook on`, (on) => send({ type: 'setHook', key: h.key, enabled: on }),
              { disabled: h.isManaged || needsReview(h), title: h.isManaged ? 'Managed hooks are always on' : needsReview(h) ? 'Disabled until hook is trusted' : '' });
            out.push(row(title, [what ? el('div', 'row-desc mono', what) : null, h.statusMessage ? el('div', 'row-desc', h.statusMessage) : null,
              reason ? el('div', 'row-desc warn', reason) : null], trust, sw));
          }
        }
        for (const e of Array.isArray(d.errors) ? d.errors : []) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
        for (const w of Array.isArray(d.warnings) ? d.warnings : []) out.push(el('div', 'row-desc warn', w));
        return out;
      },
      plugins(d) {
        const list = Array.isArray(d.plugins) ? d.plugins.filter((p) => p && p.id) : [];
        const out = [];
        if (!list.length) out.push(el('div', 'muted', 'No plugins in Codex\'s local marketplaces'));
        const line = (p) => {
          const { name, detail } = pluginName(p, list);
          const title = el('div', 'row-title');
          title.append(el('span', '', name), detail ? el('span', 'tag', detail) : '', p.marketplace ? el('span', 'tag', p.marketplace) : '');
          return row(title, p.description || null, p.installed ? toggle(p.enabled, `Turn ${name} on`, (on) => send({ type: 'setPlugin', id: p.id, enabled: on })) : null);
        };
        const { installed, available } = pluginGroups(list);
        for (const p of installed) out.push(line(p));
        /* The marketplaces' other plugins, which Codex has not installed: Codex installs them, not this page. */
        if (available.length) {
          const show = button('link', state.moreShown ? 'Hide' : 'Show', () => { state.moreShown = !state.moreShown; draw(); });
          out.push(group('Not installed', el('span', 'count', `${available.length} in the marketplaces`), show));
          if (state.moreShown) for (const p of available) out.push(line(p));
        }
        for (const e of Array.isArray(d.errors) ? d.errors : []) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
        return out;
      },
    };

    win.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.type === 'show' && SECTIONS.some((s) => s.id === m.section)) {
        state.section = m.section;
        drawNav();
        draw();
      } else if (m.type === 'target') {
        const changed = m.channel !== state.target.channel || m.conversation !== state.target.conversation;
        state.target = { channels: Array.isArray(m.channels) ? m.channels.filter((c) => typeof c === 'string') : [], channel: String(m.channel || ''),
          conversation: m.conversation === true ? true : String(m.conversation || '') };
        if (changed) { state.data = {}; state.draft = null; }
        draw();
      } else if (m.type === 'section') {
        state.busy[m.section] = false;
        if (m.error) { state.error[m.section] = String(m.error); state.data[m.section] = null; } else { state.error[m.section] = ''; state.data[m.section] = m.data || {}; }
        if (m.section === state.section) draw();
      } else if (m.type === 'notice') {
        state.notice[m.section] = { text: String(m.text || ''), ok: m.ok === true };
        if (m.section === state.section) draw();
      }
    });
    drawNav();
    draw();
    send({ type: 'ready' });
  }

  return { SECTIONS, EVENTS, eventName, needsReview, reviewReason, hookGroups, pluginName, pluginGroups, serverState, serverHow, serverGroups, instructionsShown, run };
}));
