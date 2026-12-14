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
    { id: 'general', label: 'General', icon: 'settings-gear', subtitle: 'Set your app language and other preferences' },
    { id: 'configuration', label: 'Configuration', icon: 'settings', subtitle: 'Codex\'s own configuration file' },
    { id: 'personalization', label: 'Personalization', icon: 'person', subtitle: 'Choose what Codex remembers and how it works' },
    { id: 'mcp', label: 'MCP servers', icon: 'server', subtitle: 'Connect external tools and data sources' },
    { id: 'hooks', label: 'Hooks', icon: 'zap', subtitle: 'Manage lifecycle hooks from config and enabled plugins' },
    { id: 'plugins', label: 'Plugins', icon: 'extensions', subtitle: 'Manage plugins, skills, and MCPs' },
    { id: 'usage', label: 'Usage & billing', icon: 'graph', subtitle: 'What your ChatGPT plan has left, its credits and its usage resets' },
  ]);

  /* When a limit resets, as Codex's Usage & billing says it. */
  function resetsIn(at, now = Date.now()) {
    if (!(Number(at) > 0)) return '';
    const mins = Math.floor((at - now) / 60000);
    if (mins <= 0) return 'Resets now';
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d >= 1) return `Resets in ${d}d ${h}h`;
    if (h >= 1) return `Resets in ${h}h ${m}m`;
    return `Resets in ${m}m`;
  }

  /* The plan as Codex's page names it: ChatGPT Free, Go, Plus or Pro, else the name the engine gives. */
  function planTitle(signIn) {
    const si = signIn || {};
    const name = si.planName || (si.plan ? String(si.plan).charAt(0).toUpperCase() + String(si.plan).slice(1) : '');
    return name ? `ChatGPT ${name}` : 'ChatGPT';
  }

  /* 52340000 as "52.3M", 123456 as "123.5K". */
  function tokens(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return String(Math.round(v));
  }

  /* A spend limit's use: "$12.50 of $100 used" for dollars, "120 of 500 credits used" for credits. */
  function spendText(cap) {
    if (!cap) return '';
    if (cap.unlimited) return 'Unlimited';
    const f = (v) => (cap.unit === 'usd' ? `$${Number(v || 0).toFixed(2).replace(/\.00$/, '')}` : String(v == null ? 0 : v));
    return `${f(cap.used)} of ${f(cap.limit)}${cap.unit === 'usd' ? '' : ' credits'} used`;
  }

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

  /* General's three ways for Enter, as Codex's Send message names them; the middle one only once the setting has it. */
  const SEND_CHOICES = Object.freeze([{ value: 'enter', label: 'Enter' }, { value: 'cmdIfMultiline', label: 'Ctrl + Enter for multiline prompts' },
    { value: 'cmdAlways', label: 'Ctrl + Enter always' }]);

  /* The counts of the tabs over MCP servers and Plugins: the plugins installed, config.toml's servers, the marketplaces;
     null for one whose section has not been read. */
  function tabCounts(mcp, plugins) {
    const list = plugins && Array.isArray(plugins.plugins) ? plugins.plugins.filter((p) => p && p.id) : null;
    const markets = list ? new Set(list.map((p) => p.marketplace || '').filter(Boolean)).size : null;
    return { plugins: list ? list.filter((p) => p.installed).length : null, mcps: mcp && Array.isArray(mcp.servers) ? serverGroups(mcp.servers).mine.length : null,
      marketplace: markets };
  }

  /* Whether `query`'s words are all in one of `texts`, in any case. */
  function matchesQuery(query, ...texts) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const all = texts.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => all.includes(w));
  }

  /* A group of hooks folded into one line as Codex's Hooks page has it: its count, and its issues, one for the hooks
     that wait for trust. */
  function hookLine(g) {
    const n = g.hooks.length;
    const issues = g.review ? 1 : 0;
    return { count: `${n} ${n === 1 ? 'hook' : 'hooks'}`, issues: issues ? `${issues} ${issues === 1 ? 'issue' : 'issues'}` : '' };
  }

  /* Where Learn more of the Hooks section goes. */
  const HOOKS_DOCS = 'https://developers.openai.com/codex/hooks';

  /* The text the instructions box shows: the draft being edited, or what AGENTS.md holds. */
  const instructionsShown = (draft, saved) => (typeof draft === 'string' ? draft : String(saved || ''));

  /* ---------- the page ---------- */

  function run(win) {
    const doc = win.document;
    const vsapi = win.acquireVsCodeApi();
    const nav = doc.getElementById('nav');
    const main = doc.getElementById('main');
    const state = { section: 'general', pluginView: 'installed', query: { mcp: '', plugins: '' }, open: {}, peeked: {}, target: { channels: [], channel: '', conversation: '' }, data: {}, error: {}, notice: {}, busy: {}, draft: null,
      confirming: '', resetKeys: {} };
    /* The key of one attempt to use reset `id`, the same for a retry of it. */
    const keyOf = (id) => {
      if (!state.resetKeys[id]) {
        let k = '';
        try { k = win.crypto.randomUUID(); } catch (_) { k = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`; }
        state.resetKeys[id] = k;
      }
      return state.resetKeys[id];
    };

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
      const sub = el('div', 'subtitle', s.subtitle);
      if (s.id === 'hooks') sub.append('. ', button('link', 'Learn more', () => send({ type: 'openDocs', url: HOOKS_DOCS })));
      titles.append(el('h1', '', s.label), sub);
      const side = el('div', 'head-side');
      if (s.id === 'general') { h.append(titles); return h; }
      if (s.id === 'plugins') {
        side.append(button('secondary', 'Browse directory', () => { state.pluginView = 'marketplace'; draw(); }, 'The plugins of Codex\'s marketplaces that are not installed'));
        const add = button('primary add', '', () => openAdd(add), 'Add an MCP server or a marketplace in config.toml');
        add.append(el('span', '', 'Add'), icon('chevron-down'));
        side.append(add);
      }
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

    /* A row's choice of two or three as Codex's segmented control. */
    const segmented = (label, choices, now, onPick) => {
      const box = el('div', 'seg');
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', label);
      for (const c of choices) {
        const b = button(`seg-item${c.value === now ? ' on' : ''}`, c.label, () => { if (c.value !== now) onPick(c.value); });
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', c.value === now ? 'true' : 'false');
        box.append(b);
      }
      return box;
    };
    const picker = (label, choices, now, onPick, { disabled = [] } = {}) => {
      const sel = el('select', 'pick');
      sel.setAttribute('aria-label', label);
      for (const c of choices) {
        const o = el('option', '', c.label);
        o.value = c.value;
        if (c.value === now) o.selected = true;
        if (disabled.includes(c.value)) o.disabled = true;
        sel.append(o);
      }
      sel.addEventListener('change', () => onPick(sel.value));
      return sel;
    };
    /* The tabs over MCP servers and Plugins, with their counts, and the section's search field. */
    function tabsRow(id) {
      const counts = tabCounts(state.data.mcp, state.data.plugins);
      for (const other of ['mcp', 'plugins']) {
        if (!state.data[other] && !state.peeked[other]) { state.peeked[other] = true; send({ type: 'peek', section: other }); }
      }
      const tabs = el('div', 'tabs');
      const tab = (label, n, on, go) => {
        const b = button(`tab${on ? ' on' : ''}`, '', go);
        b.append(el('span', '', label), el('span', 'tab-count', n == null ? '' : String(n)));
        return b;
      };
      tabs.append(tab('Plugins', counts.plugins, id === 'plugins' && state.pluginView === 'installed', () => { state.pluginView = 'installed'; show('plugins'); }),
        tab('MCPs', counts.mcps, id === 'mcp', () => show('mcp')),
        tab('Marketplace', counts.marketplace, id === 'plugins' && state.pluginView === 'marketplace', () => { state.pluginView = 'marketplace'; show('plugins'); }));
      const find = el('label', 'search');
      const input = el('input', '');
      input.type = 'search';
      input.placeholder = id === 'mcp' ? 'Search MCP servers' : 'Search plugins';
      input.setAttribute('aria-label', input.placeholder);
      input.value = state.query[id] || '';
      input.addEventListener('input', () => { state.query[id] = input.value; const at = input.selectionStart; draw(); const again = main.querySelector('.search input'); if (again) { again.focus(); again.setSelectionRange(at, at); } });
      find.append(icon('search'), input);
      const r = el('div', 'tabs-row');
      r.append(tabs, find);
      return r;
    }
    /* The Add menu of Plugins: both are added in config.toml. */
    function openAdd(anchor) {
      const was = doc.querySelector('.menu');
      if (was) { was.remove(); return; }
      const m = el('div', 'menu');
      m.setAttribute('role', 'menu');
      const item = (label, title) => { const b = button('menu-item', label, () => { m.remove(); send({ type: 'openConfig' }); }, title); b.setAttribute('role', 'menuitem'); return b; };
      m.append(item('MCP server', 'Add a server to config.toml\'s [mcp_servers] table'), item('Marketplace', 'Add a marketplace to config.toml'));
      anchor.parentNode.append(m);
      const off = (e) => { if (!m.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { m.remove(); doc.removeEventListener('mousedown', off, true); } };
      doc.addEventListener('mousedown', off, true);
    }

    const DRAW = {
      general(d) {
        const out = [];
        out.push(row('App language', 'Choose the language for menus and controls',
          picker('App language', [{ value: 'auto', label: 'Auto detect' }], 'auto', () => {}, {})));
        out.push(row('Review delivery', 'Start /review in the current chat when possible or launch a separate review chat',
          segmented('Review delivery', [{ value: 'inline', label: 'Inline' }, { value: 'detached', label: 'Detached' }], d.reviewDelivery, (v) => send({ type: 'setGeneral', key: 'reviewDelivery', value: v }))));
        out.push(group('Composer'));
        out.push(row('Show context usage', 'See how close the current chat is to its context limit',
          toggle(d.contextMeter !== false, 'Show context usage', (on) => send({ type: 'setGeneral', key: 'contextMeter', value: on }))));
        out.push(row('Send message', 'Choose when Enter sends a prompt or inserts a new line',
          picker('Send message', SEND_CHOICES, d.send, (v) => send({ type: 'setGeneral', key: 'send', value: v }), { disabled: d.threeSends ? [] : ['cmdIfMultiline'] })));
        out.push(row('Follow-up behavior', 'Queue follow-ups while Codex runs or steer the current run. Press Ctrl+⏎ to do the opposite for one message',
          segmented('Follow-up behavior', [{ value: 'queue', label: 'Queue' }, { value: 'steer', label: 'Steer' }], d.followUp, (v) => send({ type: 'setGeneral', key: 'followUp', value: v }))));
        return out;
      },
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
        const q = state.query.mcp;
        const { mine, plugins } = serverGroups((Array.isArray(d.servers) ? d.servers : []).filter((s) => s && matchesQuery(q, s.name)));
        const out = [tabsRow('mcp')];
        const add = button('secondary add', '', () => send({ type: 'openConfig' }), 'MCP servers are added in config.toml\'s [mcp_servers] table');
        add.append(icon('add'), el('span', '', 'Add server'));
        out.push(group('Servers', add));
        if (!mine.length) out.push(el('div', 'muted', q ? 'No MCP servers found' : 'No MCP servers in config.toml'));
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
        /* Each source is one line, as on Codex's page, under From Plugins or From Config; a click opens its hooks. */
        let heading = '';
        for (const g of groups) {
          const under = g.kind === 'plugin' ? 'From Plugins' : 'From Config';
          if (under !== heading) { heading = under; out.push(group(under)); }
          const line = hookLine(g);
          const opened = state.open[g.key] === true;
          const fold = button(`fold${opened ? ' open' : ''}`, '', () => { state.open[g.key] = !opened; draw(); });
          fold.setAttribute('aria-expanded', opened ? 'true' : 'false');
          const words = el('span', 'fold-words');
          words.append(el('span', 'row-title', g.detail ? `${g.title} · ${g.detail}` : g.title), el('span', 'row-desc', line.count));
          const side = el('span', 'fold-side');
          if (line.issues) { const i = el('span', 'issues'); i.append(icon('warning'), el('span', '', line.issues)); i.title = `${g.review} ${g.review === 1 ? 'hook needs' : 'hooks need'} review`; side.append(i); }
          side.append(icon(opened ? 'chevron-down' : 'chevron-right'));
          fold.append(icon(g.kind === 'plugin' ? 'extensions' : 'file'), words, side);
          out.push(fold);
          if (!opened) continue;
          const all = g.review ? button('secondary', 'Trust all', () => send({ type: 'trustHooks', keys: g.hooks.filter(needsReview).map((h) => h.key) })) : null;
          if (all) { const bar = el('div', 'fold-bar'); bar.append(all); out.push(bar); }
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
      usage(d) {
        if (d.why) return [el('div', 'muted', d.why)];
        const out = [];
        const now = Date.now();
        const plans = (Array.isArray(d.links) ? d.links : []).find((l) => l && l.id === 'plans' && l.url);
        /* Plan limits: what each window has left and when it resets. */
        out.push(group('Plan limits'));
        if (d.reached || d.usageAllowed === false) out.push(el('div', 'notice', d.reached ? `Limit reached: ${d.reached}` : 'The plan\'s usage is used up'));
        const sections = new Set();
        for (const l of Array.isArray(d.limits) ? d.limits : []) {
          if (l.section && !sections.has(l.section)) { sections.add(l.section); out.push(el('div', 'row-desc group-desc', l.section)); }
          const left = Math.max(0, Math.min(100, Math.round(Number(l.remainingPercent) || 0)));
          const bar = el('div', 'bar');
          const fill = el('div', `bar-fill${left <= 20 ? ' low' : ''}`);
          fill.style.width = `${left}%`;
          bar.append(fill);
          bar.setAttribute('role', 'img');
          bar.setAttribute('aria-label', `${l.label}: ${left}% left`);
          out.push(row(l.label, [bar, el('div', 'row-desc', [`${left}% left`, resetsIn(l.resetsAt, now)].filter(Boolean).join(' · '))]));
        }
        if (!(Array.isArray(d.limits) && d.limits.length)) out.push(el('div', 'muted', 'Codex reported no limits for this plan'));
        const shared = el('div', 'row-desc group-desc', 'Shared across all of ChatGPT and Codex.');
        if (plans) shared.append(' For more usage, ', button('link', 'upgrade your plan', () => send({ type: 'openPlans', url: plans.url })), '.');
        out.push(shared);
        /* Your plan, the credits and the spend limit. */
        out.push(group('Your plan'));
        const si = d.signIn || {};
        out.push(row(planTitle(si), [si.email, si.workspace ? `Workspace: ${si.workspace}` : null].filter(Boolean),
          plans ? button('secondary', 'View plans', () => send({ type: 'openPlans', url: plans.url })) : null));
        if (d.credits) out.push(row('Credits', d.credits.unlimited ? 'Unlimited' : `${d.credits.balance == null ? '0' : d.credits.balance} left`));
        if (d.spendCap) out.push(row('Spend limit', [spendText(d.spendCap), resetsIn(d.spendCap.resetsAt, now)].filter(Boolean).join(' · ')));
        /* Usage limit resets. */
        const r = d.resets;
        if (r) {
          out.push(group('Usage limit resets', el('span', 'count', `Available ${Number(r.available) || 0}`)));
          out.push(el('div', 'row-desc group-desc', 'Use a reset to restore your 5-hour limit, weekly limit, or both'));
          const list = Array.isArray(r.credits) ? r.credits.filter((c) => c && c.status !== 'redeemed' && c.status !== 'expired') : null;
          const use = (id) => {
            const confirming = state.confirming === (id || '*');
            return button(confirming ? 'danger' : 'secondary', confirming ? 'Confirm' : 'Use reset', () => {
              if (!confirming) { state.confirming = id || '*'; draw(); return; }
              state.confirming = '';
              send({ type: 'useReset', ...(id ? { creditId: id } : {}), key: keyOf(id || '*') });
            });
          };
          if (list && list.length) {
            for (const c of list) {
              const expires = c.expiresAt ? `Expires ${new Date(c.expiresAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}` : null;
              out.push(row(c.title || 'Usage reset', [c.description || null, expires].filter(Boolean), use(c.id)));
            }
          } else if (!list && Number(r.available) > 0) out.push(row('Usage reset', `${r.available} available`, use('')));
          else out.push(el('div', 'muted', 'No resets available'));
        }
        /* Codex's token counts. */
        const t = d.tokens;
        if (t) {
          out.push(group('Token usage'));
          out.push(row('Today', tokens(t.today)), row('In all', tokens(t.lifetime)));
          if (t.peakDaily) out.push(row('Busiest day', tokens(t.peakDaily)));
          if (t.currentStreakDays || t.longestStreakDays) out.push(row('Days in a row', `${t.currentStreakDays || 0} now, ${t.longestStreakDays || 0} at most`));
          const days = (Array.isArray(t.daily) ? t.daily : []).slice(-7).reverse();
          if (days.length) out.push(row('Last days', days.map((x) => `${x.date}: ${tokens(x.tokens)}`)));
        }
        return out;
      },
      plugins(d) {
        const all = Array.isArray(d.plugins) ? d.plugins.filter((p) => p && p.id) : [];
        const q = state.query.plugins;
        const list = all.filter((p) => matchesQuery(q, p.displayName, p.name, p.id, p.description));
        const out = [tabsRow('plugins')];
        if (!list.length) out.push(el('div', 'muted', q || all.length ? 'No plugins found' : 'No plugins in Codex\'s local marketplaces'));
        const line = (p) => {
          const { name, detail } = pluginName(p, list);
          const title = el('div', 'row-title');
          title.append(el('span', '', name), detail ? el('span', 'tag', detail) : '', p.marketplace ? el('span', 'tag', p.marketplace) : '');
          return row(title, p.description || null, p.installed ? toggle(p.enabled, `Turn ${name} on`, (on) => send({ type: 'setPlugin', id: p.id, enabled: on })) : null);
        };
        const { installed, available } = pluginGroups(list);
        /* Plugins lists those Codex installed; Marketplace, and Browse directory, the marketplaces' others, which Codex
           installs, not this page. */
        if (state.pluginView === 'marketplace') {
          if (list.length && !available.length) out.push(el('div', 'muted', 'Every plugin of the marketplaces is installed'));
          for (const p of available) out.push(line(p));
        } else {
          if (list.length && !installed.length) out.push(el('div', 'muted', 'No plugins installed'));
          for (const p of installed) out.push(line(p));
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
        if (changed) { state.data = {}; state.draft = null; state.peeked = {}; }
        draw();
      } else if (m.type === 'section') {
        state.busy[m.section] = false;
        if (m.error) { state.error[m.section] = String(m.error); state.data[m.section] = null; } else { state.error[m.section] = ''; state.data[m.section] = m.data || {}; }
        /* MCP servers and Plugins each count the other's in their tabs. */
        const counted = (m.section === 'mcp' || m.section === 'plugins') && (state.section === 'mcp' || state.section === 'plugins');
        if (m.section === state.section || counted) draw();
      } else if (m.type === 'notice') {
        state.notice[m.section] = { text: String(m.text || ''), ok: m.ok === true };
        /* A use of a reset that got an answer is over; a new one gets a new key. */
        if (m.section === 'usage' && typeof m.key === 'string') state.resetKeys = Object.fromEntries(Object.entries(state.resetKeys).filter(([, k]) => k !== m.key));
        if (m.section === state.section) draw();
      }
    });
    drawNav();
    draw();
    send({ type: 'ready' });
  }

  return { SECTIONS, EVENTS, eventName, needsReview, reviewReason, hookGroups, pluginName, pluginGroups, serverState, serverHow, serverGroups, instructionsShown,
    SEND_CHOICES, tabCounts, matchesQuery, hookLine, HOOKS_DOCS,
    resetsIn, planTitle, tokens, spendText, run };
}));
