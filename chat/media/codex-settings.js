// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
    { id: 'configuration', label: 'Configuration', icon: 'settings', subtitle: 'Configure approval policy and sandbox settings' },
    { id: 'personalization', label: 'Personalization', icon: 'person', subtitle: 'Choose what the assistant remembers and how it responds' },
    { id: 'usage', label: 'Usage & billing', icon: 'graph', subtitle: 'Track your usage and check your limits' },
    { id: 'mcp', label: 'MCP servers', icon: 'server', subtitle: 'Connect external tools and data sources' },
    { id: 'hooks', label: 'Hooks', icon: 'zap', subtitle: 'Manage lifecycle hooks from config and enabled plugins' },
    { id: 'plugins', label: 'Plugins', icon: 'extensions', subtitle: 'Manage plugins, skills, and MCPs' },
    { id: 'skills', label: 'Skills', icon: 'lightbulb', subtitle: 'Extend Codex with task-specific skills' },
  ]);

  /*
   * The sections the page lists, as Codex's page decides in VS Code: Usage & billing with a ChatGPT sign-in
   * (`nav.usage`), and Plugins while Codex's plugins feature is on (`nav.plugins`, on until Codex says otherwise),
   * Skills in its place while it is off.
   */
  function visibleSections(nav = {}) {
    return SECTIONS.filter((s) => (s.id === 'usage' ? nav.usage === true : s.id === 'plugins' ? nav.plugins !== false : s.id === 'skills' ? nav.plugins === false : true));
  }

  /* When a limit resets, as Codex's Usage & billing says it: the minutes rounded up. */
  function resetsIn(at, now = Date.now()) {
    if (!(Number(at) > 0)) return '';
    const mins = Math.max(0, Math.ceil((at - now) / 60000));
    if (mins <= 0) return 'Resets now';
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d >= 1) return `Resets in ${d}d ${h}h`;
    if (h >= 1) return `Resets in ${h}h ${m}m`;
    return `Resets in ${m}m`;
  }
  /* The reset's whole date and time, the countdown's tooltip on Codex's page. */
  const resetsAtWords = (at) => (Number(at) > 0 ? new Date(at).toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'long' }) : '');

  /* Codex's names of a limit's window by its length, give or take 5%: "5-hour limit", "Weekly limit", "Daily usage
     limit", "Monthly usage limit", else "<length> usage limit" (2h, 3d, 2 Weeks, Annual). */
  const near = (m, at) => Number.isFinite(m) && m > 0 && Math.abs(m - at) <= 0.05 * at;
  function durationWords(mins) {
    const m = Number(mins) || 0;
    for (const [at, one, many] of [[525600, 'Annual', 'Years'], [43200, 'Monthly', 'Months']]) {
      const n = Math.round(m / at);
      if (n > 0 && m >= 0.95 * n * at && m <= 1.05 * n * at) return n === 1 ? one : `${n} ${many}`;
    }
    if (m >= 10079) { const n = Math.ceil(m / 10080); return n === 1 ? 'Weekly' : `${n} Weeks`; }
    if (m >= 1439) return `${Math.ceil(m / 1440)}d`;
    if (m >= 60) return `${Math.ceil(m / 60)}h`;
    return m > 0 ? `${Math.ceil(m)}m` : 'Usage remaining';
  }
  function windowLabel(mins) {
    const m = Number(mins);
    if (near(m, 43200)) return 'Monthly usage limit';
    if (near(m, 300)) return '5-hour limit';
    if (near(m, 10080)) return 'Weekly limit';
    if (near(m, 1440)) return 'Daily usage limit';
    return `${durationWords(m)} usage limit`;
  }

  /* A limit's name as Codex's page compares them: "GPT-5.3 Codex_Spark" and "gpt-5-3-codex-spark" are one. */
  const limitKey = (n) => (n == null ? null : String(n).trim().toLowerCase().replace(/[_\s.]+/g, '-') || null);
  const SPARK = limitKey('gpt-5.3-codex-spark');
  /* Usage & billing's limits as Codex's page has them: Plan limits the main limit's windows, the Spark model's apart,
     no other. */
  function limitGroups(limits) {
    const list = Array.isArray(limits) ? limits.filter(Boolean) : [];
    return { plan: list.filter((l) => !l.limitName), spark: list.filter((l) => l.limitName && limitKey(l.limitName) === SPARK) };
  }

  /* Personal ChatGPT plans, the only ones Your plan is drawn for, and their names there. */
  const PLAN_TITLES = Object.freeze({ free: 'ChatGPT Free', go: 'ChatGPT Go', plus: 'ChatGPT Plus', prolite: 'ChatGPT Pro 100', pro: 'ChatGPT Pro 200', promax: 'ChatGPT Pro 500' });
  /* The plan as Your plan names it, or '' for one it is not drawn for. */
  function planTitle(signIn) {
    const plan = String((signIn && signIn.plan) || '').toLowerCase();
    return PLAN_TITLES[plan] || '';
  }

  /* A usage reset's expiry as Codex's page writes it: "Expires Dec 20, 3:00 PM PST", without the year. */
  const expiresWords = (at) => (Number(at) > 0
    ? `Expires ${new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}` : '');
  /* The resets to offer: those still available, one automatic row when Codex gives only their count, or none. */
  function resetRows(r) {
    if (!r) return null;
    const count = Number(r.available) || 0;
    if (!Array.isArray(r.credits)) return count > 0 ? [null] : [];
    const list = r.credits.filter((c) => c && c.status === 'available');
    return list.length ? list : count > 0 ? [null] : [];
  }

  /* A monthly limit's use: "$12.50 of $100 used" for dollars, "120 of 500 credits used" for credits. */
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

  /* Which layer of Codex's configuration a hook's source belongs to, as Codex's settings page groups hooks. */
  const HOOK_LAYERS = Object.freeze({ plugin: 'plugin', user: 'user', admin: 'admin', system: 'admin', mdm: 'admin', cloudRequirements: 'admin',
    cloudManagedConfig: 'admin', legacyManagedConfigFile: 'admin', legacyManagedConfigMdm: 'admin', project: 'project', sessionFlags: 'sessionFlags',
    unknown: 'unknown' });
  const layerOf = (source) => (Object.prototype.hasOwnProperty.call(HOOK_LAYERS, source) ? HOOK_LAYERS[source] : 'unknown');
  /* The layer that every source in `sources` maps to, which Codex's Hook feedback link opens; '' when they map to none
     or to more than one. */
  function hooksLayer(sources) {
    const layers = new Set((Array.isArray(sources) ? sources : []).filter((x) => typeof x === 'string' && x).map(layerOf));
    return layers.size === 1 ? [...layers][0] : '';
  }
  const hookLayer = (h) => (h && (h.pluginId || h.source === 'plugin') ? 'plugin' : layerOf(h && h.source));

  /* The hooks by where they come from, in Codex's order: each plugin's, the user's config, the projects', the rest. */
  function hookGroups(hooks, pluginNames = {}) {
    const groups = new Map();
    const add = (key, title, kind, h) => {
      if (!groups.has(key)) groups.set(key, { key, title, kind, hooks: [], review: 0, layers: [] });
      const g = groups.get(key);
      g.hooks.push(h);
      if (!g.layers.includes(hookLayer(h))) g.layers.push(hookLayer(h));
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

  /* config.toml's servers and the ones plugins bring, each list sorted by name as Codex's page sorts it (by character
     code, not by state). */
  const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  function serverGroups(servers) {
    const list = Array.isArray(servers) ? servers.filter((s) => s && s.name) : [];
    return { mine: list.filter((s) => s.configured).sort(byName), plugins: list.filter((s) => !s.configured).sort(byName) };
  }

  /* The plugins Codex installed, and the marketplaces' others. */
  const pluginGroups = (list) => ({ installed: list.filter((p) => p.installed), available: list.filter((p) => !p.installed) });

  const isMac = (platform) => platform === 'darwin';
  /* A shortcut as Codex's page writes it: "Ctrl+Shift+⏎", and on macOS "⇧⌘⏎". `keys` is in Electron's form,
     CmdOrCtrl+Shift+Enter. */
  function keyLabel(keys, platform) {
    const mac = isMac(platform);
    const MODS = { CmdOrCtrl: mac ? 'Command' : 'Ctrl', Cmd: 'Command', Command: 'Command', Ctrl: 'Ctrl', Control: 'Ctrl', Alt: 'Alt', Option: 'Alt', Shift: 'Shift' };
    const mods = new Set();
    const rest = [];
    for (const k of String(keys || '').split('+').filter(Boolean)) {
      if (MODS[k]) mods.add(MODS[k]);
      else rest.push(k === 'Enter' ? '⏎' : k === 'Escape' ? 'Esc' : k);
    }
    if (mac) return ['Ctrl', 'Alt', 'Shift', 'Command'].filter((m) => mods.has(m)).map((m) => ({ Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘' })[m]).join('') + rest.join('+');
    return [...['Ctrl', 'Alt', 'Shift'].filter((m) => mods.has(m)), ...(mods.has('Command') ? [platform === 'linux' ? 'Super' : 'Win'] : []), ...rest].join('+');
  }

  /* General's three ways for Enter, as Codex's Send message names them, its modifier ⌘ on macOS; the middle one only
     once the setting has it. */
  const sendChoices = (platform) => {
    const mod = isMac(platform) ? '⌘' : 'Ctrl';
    return [{ value: 'enter', label: 'Enter' }, { value: 'cmdIfMultiline', label: `${mod} + Enter for multiline prompts` }, { value: 'cmdAlways', label: `${mod} + Enter always` }];
  };
  const SEND_CHOICES = Object.freeze(sendChoices('linux'));
  /* Send message's description for the way chosen. */
  const sendDescription = (send, platform) => (send === 'cmdIfMultiline'
    ? `Use Enter to send a single line or ${keyLabel('CmdOrCtrl+Enter', platform)} to send a multiline message`
    : 'Choose when Enter sends a prompt or inserts a new line');
  /* Follow-up behavior's description, with the shortcut that does the other one for one message: Ctrl+Enter while Enter
     sends, else Ctrl+Shift+Enter. */
  const followUpDescription = (send, platform) => `Queue follow-ups while Codex runs or steer the current run. Press ${
    keyLabel(send === 'cmdIfMultiline' || send === 'cmdAlways' ? 'CmdOrCtrl+Shift+Enter' : 'CmdOrCtrl+Enter', platform)} to do the opposite for one message`;

  /* The marketplaces of a plugins reading: those Codex lists, else those its plugins name. */
  function marketplacesOf(plugins) {
    if (!plugins) return null;
    if (Array.isArray(plugins.marketplaces)) return plugins.marketplaces.filter((m) => m && m.name);
    const by = new Map();
    for (const p of Array.isArray(plugins.plugins) ? plugins.plugins : []) {
      if (!p || !p.marketplace) continue;
      if (!by.has(p.marketplace)) by.set(p.marketplace, { name: p.marketplace, path: p.marketplacePath || null, pluginCount: 0 });
      by.get(p.marketplace).pluginCount++;
    }
    return [...by.values()];
  }

  /* Whether a skill's file is one a plugin brings, as Codex's page reads its path: under a plugins folder, not under a
     .codex or .agents skills folder. */
  function pluginSkillPath(file) {
    const parts = String(file || '').replace(/\\/g, '/').split('/').filter(Boolean).map((p) => p.toLowerCase());
    for (let i = 0; i + 1 < parts.length; i++) if ((parts[i] === '.codex' || parts[i] === '.agents') && parts[i + 1] === 'skills') return false;
    return parts.includes('plugins');
  }
  /* The skills the Skills tab of MCP servers and Plugins counts and lists, as Codex's page has them: the user's own,
     not the built-in ones, a project's or those a plugin brings. */
  const userSkills = (list) => (Array.isArray(list) ? list : []).filter((s) => s && s.name && (s.scope || 'user') === 'user' && !s.pluginId && !pluginSkillPath(s.path));

  /* The marketplaces the Marketplace tab counts and lists, as Codex's page has them: those config.toml names, not
     Codex's own ones. */
  const ownMarketplaces = (list) => (Array.isArray(list) ? list : []).filter((m) => m && m.configured !== false && !m.builtIn);

  /* Puts the section's new `parts` in `main` keeping its search row where it is when `main` already shows the same
     search (the row's data-search), so that the field being typed in is never taken out of the page: the browser's
     history of the typing, which Undo and Redo go through, belongs to that field and goes with it. The field holds
     `words(search)`. Drawn for `typing` in the field, a part (the row's tabs among them) drawn as the one in its place
     already is stays that one: the browser ends a run of typing as one step of that history when the page's nodes
     change, so a letter that leaves what the section shows as it was changes no node. Otherwise the row's tabs and
     the parts are the new ones. Whether the row was kept. */
  function keepSearchRow(main, parts, words, typing = false) {
    const fresh = parts.find((p) => p && p.classList && p.classList.contains('tabs-row'));
    const was = [...main.children];
    const old = fresh && was.find((c) => c.classList.contains('tabs-row') && c.dataset.search === fresh.dataset.search);
    if (!old) return false;
    const field = old.querySelector('.search input');
    const want = words(fresh.dataset.search);
    if (field && field.value !== want) field.value = want;
    const tabs = old.querySelector('.tabs');
    const next = fresh.querySelector('.tabs');
    if (!(typing && tabs.isEqualNode(next))) tabs.replaceWith(next);
    /* The parts before the row are those of the same places only when the row is at the same place. */
    const same = typing && was.indexOf(old) === parts.indexOf(fresh);
    const put = parts.map((p, i) => (p === fresh ? old : same && was[i] && was[i] !== old && was[i].isEqualNode(p) ? was[i] : p));
    for (const c of [...main.childNodes]) if (!put.includes(c)) c.remove();
    let at = main.firstChild;
    for (const n of put) {
      if (n === at) at = at.nextSibling;
      else main.insertBefore(n, at);
    }
    return true;
  }

  /* The counts of the tabs over MCP servers and Plugins: the plugins installed, the apps, config.toml's servers, the
     user's skills, config.toml's marketplaces; null for one whose section has not been read. */
  function tabCounts(mcp, plugins, skills) {
    const list = plugins && Array.isArray(plugins.plugins) ? plugins.plugins.filter((p) => p && p.id) : null;
    const markets = marketplacesOf(plugins);
    return { plugins: list ? list.filter((p) => p.installed).length : null, apps: 0, mcps: mcp && Array.isArray(mcp.servers) ? serverGroups(mcp.servers).mine.length : null,
      skills: skills && Array.isArray(skills.skills) ? userSkills(skills.skills).length : null, marketplace: markets ? ownMarketplaces(markets).length : null };
  }
  /* The tabs Codex's page shows of those: MCPs always, the others while the plugins feature is on and they count one or
     more. */
  const TABS = Object.freeze([['plugins', 'Plugins'], ['apps', 'Apps'], ['mcps', 'MCPs'], ['skills', 'Skills'], ['marketplace', 'Marketplace']]);
  const tabsShown = (counts, pluginsOn = true) => TABS.filter(([id]) => id === 'mcps' || (pluginsOn && Number(counts[id]) > 0)).map(([id, label]) => ({ id, label, count: counts[id] }));

  /* The form of an MCP server as Codex's page edits it, from config.toml's table for it (`config`) or a new one. */
  function mcpForm(server) {
    const c = server && server.config && typeof server.config === 'object' ? server.config : null;
    const s = server || {};
    const http = c ? typeof c.url === 'string' : s.transport === 'http';
    const pairs = (o) => { const e = Object.entries(o && typeof o === 'object' ? o : {}).map(([key, value]) => ({ key, value: String(value) })); return e.length ? e : [{ key: '', value: '' }]; };
    const list = (a) => (Array.isArray(a) && a.length ? a.map(String) : ['']);
    return {
      existing: !!server, name: s.name || '', transport: http ? 'http' : 'stdio', base: c ? { ...c } : { enabled: true },
      command: c ? String(c.command || '') : s.command || '', args: list(c ? c.args : s.args), env: pairs(c && c.env), envVars: list(c && c.env_vars), cwd: c ? String(c.cwd || '') : '',
      url: c ? String(c.url || '') : s.url || '', bearer: c ? String(c.bearer_token_env_var || '') : '', headers: pairs(c && c.http_headers), envHeaders: pairs(c && c.env_http_headers),
    };
  }
  /* What Save writes for the form, as Codex's page builds it, or the duplicate key that stops it: { config } or
     { duplicate: { field, key } }. */
  function mcpConfig(f) {
    const record = (rows, field) => {
      const out = {};
      const seen = new Set();
      for (const { key, value } of rows) {
        const k = field === 'env' ? key : key.trim();
        const v = field === 'env_http_headers' ? value.trim() : value;
        if (!k || (field === 'env_http_headers' && !v)) continue;
        const id = field === 'env' ? k : k.toLowerCase();
        if (seen.has(id)) return { duplicate: { field, key: k } };
        seen.add(id);
        out[k] = v;
      }
      return { record: Object.keys(out).length ? out : undefined };
    };
    const base = { ...f.base };
    for (const k of ['command', 'args', 'env', 'env_vars', 'cwd', 'url', 'bearer_token_env_var', 'http_headers', 'env_http_headers']) delete base[k];
    const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
    if (f.transport === 'http') {
      const h = record(f.headers, 'http_headers');
      const eh = record(f.envHeaders, 'env_http_headers');
      if (h.duplicate || eh.duplicate) return { duplicate: h.duplicate || eh.duplicate };
      return { config: clean({ ...base, url: f.url, bearer_token_env_var: f.bearer.trim() || undefined, http_headers: h.record, env_http_headers: eh.record }) };
    }
    const env = record(f.env, 'env');
    if (env.duplicate) return { duplicate: env.duplicate };
    const args = f.args.filter((a) => a.length > 0);
    const envVars = f.envVars.map((v) => v.trim()).filter(Boolean);
    return { config: clean({ ...base, command: f.command, args: args.length ? args : undefined, env: env.record, env_vars: envVars.length ? envVars : undefined, cwd: f.cwd || undefined }) };
  }
  /* The form's title, as Codex's page has it: a name of lower case only gets its first letter in capital. */
  const mcpFormTitle = (f) => {
    const n = String((f && f.existing && f.name) || '');
    return n.trim() ? `Update ${n === n.toLowerCase() ? n.charAt(0).toUpperCase() + n.slice(1) : n} MCP` : 'Connect to a custom MCP';
  };

  /* Whether `query`'s words are all in one of `texts`, in any case. */
  function matchesQuery(query, ...texts) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const all = texts.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => all.includes(w));
  }

  /* A group of hooks folded into one line as Codex's Hooks page has it: its count, and what wants attention, the
     problems Codex had loading the hooks of its folder (`loadIssues`) and the hooks that wait for trust apart:
     "2 issues · 1 needs review". */
  function hookLine(g, loadIssues = 0) {
    const n = g.hooks.length;
    const issues = Number(loadIssues) > 0 ? `${loadIssues} ${loadIssues === 1 ? 'issue' : 'issues'}` : '';
    const review = g.review > 0 ? `${g.review} ${g.review === 1 ? 'needs review' : 'need review'}` : '';
    return { count: `${n} ${n === 1 ? 'hook' : 'hooks'}`, issues: [issues, review].filter(Boolean).join(' · ') };
  }

  /* The problems Codex had loading the hooks of a folder, each once as Codex's page counts them: a warning by its words,
     an error by its file and message. */
  function loadIssues(d) {
    const warnings = [...new Set((d && Array.isArray(d.warnings) ? d.warnings : []).filter((w) => typeof w === 'string'))];
    const byKey = new Map();
    for (const e of (d && Array.isArray(d.errors) ? d.errors : [])) if (e) byKey.set(`${e.path}:${e.message}`, e);
    return { warnings, errors: [...byKey.values()] };
  }
  const loadIssueCount = (d) => { const l = loadIssues(d); return l.warnings.length + l.errors.length; };

  /* Where Learn more of the Hooks section goes. */
  const HOOKS_DOCS = 'https://developers.openai.com/codex/hooks';
  /* Where Configuration's Learn more and Docs go, and Personalization's two Learn more. */
  const CONFIG_DOCS = 'https://developers.openai.com/codex/config-basic';
  const AGENTS_DOCS = 'https://developers.openai.com/codex/guides/agents-md/#create-global-guidance';
  const MEMORY_DOCS = 'https://developers.openai.com/codex/memories';
  const MCP_DOCS = 'https://developers.openai.com/codex/mcp/';
  const PLUGINS_DOCS = 'https://developers.openai.com/codex/plugins/build';
  /* The computer Codex's page names in Personalization: in VS Code, the local one, which it calls Local. */
  const HOST_NAME = 'Local';

  /* A config.toml or rules warning's file line, as Codex's Configuration says it: "File: <path> (line 3, column 7)". */
  function warningFile(w) {
    if (!w || !w.path) return '';
    const at = w.range && w.range.start && Number(w.range.start.line) > 0 ? ` (line ${w.range.start.line}, column ${w.range.start.column})` : '';
    return `File: ${w.path}${at}`;
  }

  /* The text the instructions box shows: the draft being edited, or what AGENTS.md holds. */
  const instructionsShown = (draft, saved) => (typeof draft === 'string' ? draft : String(saved || ''));
  /* The heading of Personalization's box of AGENTS.md, as Codex's page names it in VS Code. */
  const INSTRUCTIONS_TITLE = 'Codex instructions';

  /* General's Speed as Codex's page offers it: Standard and each speed Codex gives the model, its words those of
     Codex's Speed menu; null, and no row, while Codex offers no speed besides standard. The page names the agent
     Codex throughout, so the description does too where Codex's page says ChatGPT. */
  const SPEED_WORDS = 'Choose how quickly Codex runs across chats, subagents, and compaction';
  function speedChoices(speed) {
    const tiers = speed && Array.isArray(speed.tiers) ? speed.tiers.filter((t) => t && typeof t.id === 'string' && t.id) : [];
    if (!tiers.length) return null;
    return [{ value: '', label: 'Standard', description: 'Default speed' },
      ...tiers.map((t) => ({ value: t.id, label: t.name || t.id, description: t.kind === 'fast' ? 'faster speed, increased usage' : t.description || '' }))];
  }

  /* ---------- the page ---------- */

  function run(win) {
    const doc = win.document;
    const vsapi = win.acquireVsCodeApi();
    /* The editing keys and the right-click menu of the page's boxes (media/edit-keys.js), as on a Codex page. */
    if (win.EditKeys) win.EditKeys.install(doc, { mac: /^Mac/.test((win.navigator && win.navigator.platform) || ''), codex: true, post: (m) => vsapi.postMessage(m) });
    const nav = doc.getElementById('nav');
    const main = doc.getElementById('main');
    const state = { section: 'general', pluginView: 'installed', query: { mcp: '', plugins: '' }, open: {}, peeked: {}, target: { channels: [], channel: '', conversation: '' }, data: {}, error: {}, notice: {}, busy: {}, draft: null,
      confirming: '', resetKeys: {}, nav: { usage: false, plugins: true }, navFolded: false, form: null, market: null };
    /* AGENTS.md's edits, sent to be saved; they stay until Codex took them, so a save that failed can be tried again. */
    const saveDraft = () => {
      const ins = (state.data.personalization || {}).instructions || {};
      if (typeof state.draft === 'string' && state.draft !== String(ins.contents || '')) send({ type: 'saveInstructions', contents: state.draft });
    };
    /* Ctrl+S, Cmd+S on a Mac, saves AGENTS.md, as on Codex's page. */
    doc.addEventListener('keydown', (e) => {
      if (state.section !== 'personalization' || !(e.ctrlKey || e.metaKey) || e.altKey || String(e.key).toLowerCase() !== 's') return;
      e.preventDefault();
      saveDraft();
    });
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

    /* The sections down the left as Codex's page lists them: each its icon and name, and above them the button that
       folds the list to the icons, the names then their tooltips. The list is unfolded each time the tab opens, as
       there. */
    function drawNav() {
      const folded = state.navFolded === true;
      nav.classList.toggle('folded', folded);
      const words = folded ? 'Expand settings navigation' : 'Collapse settings navigation';
      const fold = button('nav-fold', '', () => { state.navFolded = !folded; drawNav(); }, words);
      fold.setAttribute('aria-label', words);
      fold.setAttribute('aria-expanded', folded ? 'false' : 'true');
      fold.append(icon(folded ? 'layout-sidebar-left-off' : 'layout-sidebar-left'));
      nav.replaceChildren(fold, ...visibleSections(state.nav).map((s) => {
        const b = button(`nav-item${s.id === state.section ? ' on' : ''}`, '', () => show(s.id), folded ? s.label : '');
        b.setAttribute('aria-label', s.label);
        b.append(icon(s.icon));
        if (!folded) b.append(el('span', 'nav-name', s.label));
        if (s.id === state.section) b.setAttribute('aria-current', 'page');
        return b;
      }));
    }

    function show(id) {
      if (!visibleSections(state.nav).some((s) => s.id === id)) return;
      if (id !== state.section) { state.notice[state.section] = null; state.form = null; state.market = null; }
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
      if (s.id === 'configuration') sub.append(' ', button('link', 'Learn more', () => send({ type: 'openDocs', url: CONFIG_DOCS })));
      titles.append(el('h1', '', s.label), sub);
      const side = el('div', 'head-side');
      if (s.id === 'general') { h.append(titles); return h; }
      if (s.id === 'plugins') {
        /* Codex's directory of plugins is ChatGPT's, in the browser. */
        side.append(button('secondary', 'Browse directory', () => send({ type: 'openBrowse' })));
        const add = button('primary add', '', () => openAdd(add));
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
      /* Codex's Reload hooks, which says when it has read them again; Codex's page has no such button in the other
         sections, which are read each time they are shown. */
      if (s.id === 'hooks') {
        const again = button('icon-btn', '', () => send({ type: 'read', section: 'hooks', refresh: true }), 'Reload hooks');
        again.setAttribute('aria-label', 'Reload hooks');
        again.append(icon('refresh'));
        side.append(again);
      }
      h.append(titles, side);
      return h;
    }

    /* Draws the section shown; `typing` when its search field's words changed as they were typed (keepSearchRow). */
    function draw(typing = false) {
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
      if (!keepSearchRow(main, parts, (id) => state.query[id] || '', typing)) main.replaceChildren(...parts);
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
    /* A row's choice of a list as Codex's page draws it: a small button with the choice in use and a chevron, the list
       opening under it at its right, each choice with its words and the one in use checked. */
    const picker = (label, choices, now, onPick, { disabled = [] } = {}) => {
      const cur = choices.find((c) => c.value === now) || choices[0];
      const b = button('pick', '', () => openChoices(b, label, choices, cur.value, onPick, disabled));
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-label', `${label}: ${cur.label}`);
      b.append(el('span', 'pick-now', cur.label), icon('chevron-down'));
      return b;
    };
    /* A list under its button, opening at the button's right. A list that would stick out past the page's left or right
       edge, as happens in a narrow column where the button sits under its label, is moved sideways until it is in
       view. */
    const keepInView = (m) => {
      const room = doc.documentElement ? doc.documentElement.clientWidth : 0;
      if (!(room > 0)) return;
      const r = m.getBoundingClientRect();
      const shift = r.left < 0 ? -r.left : r.right > room ? room - r.right : 0;
      if (shift) m.style.right = `${-Math.round(shift)}px`;
    };
    function openChoices(anchor, label, choices, now, onPick, disabled) {
      const was = doc.querySelector('.menu');
      if (was) {
        const same = was.parentNode === anchor.parentNode;
        was.remove();
        anchor.setAttribute('aria-expanded', 'false');
        if (same) return;
      }
      const m = el('div', 'menu choices');
      m.setAttribute('role', 'menu');
      m.setAttribute('aria-label', label);
      let off = null;
      const close = (refocus) => {
        m.remove();
        anchor.setAttribute('aria-expanded', 'false');
        if (off) doc.removeEventListener('mousedown', off, true);
        if (refocus) anchor.focus();
      };
      const items = choices.map((c) => {
        const it = button('menu-item choice', '', () => { close(true); if (c.value !== now) onPick(c.value); });
        it.setAttribute('role', 'menuitemradio');
        it.setAttribute('aria-checked', c.value === now ? 'true' : 'false');
        it.disabled = disabled.includes(c.value);
        const words = el('span', 'choice-words');
        words.append(el('span', 'choice-name', c.label), c.description ? el('span', 'choice-desc', c.description) : '');
        it.append(words, c.value === now ? icon('check') : el('span', 'choice-mark'));
        return it;
      });
      m.append(...items);
      /* The arrows go up and down the choices, Escape closes the list and Tab leaves it. */
      m.addEventListener('keydown', (e) => {
        const live = items.filter((i) => !i.disabled);
        const at = live.indexOf(doc.activeElement);
        const down = e.key === 'ArrowDown';
        if (e.key === 'Escape') { e.preventDefault(); close(true); }
        else if ((down || e.key === 'ArrowUp') && live.length) {
          e.preventDefault();
          live[at < 0 ? (down ? 0 : live.length - 1) : (at + (down ? 1 : live.length - 1)) % live.length].focus();
        } else if (e.key === 'Tab') close(false);
      });
      anchor.parentNode.append(m);
      keepInView(m);
      anchor.setAttribute('aria-expanded', 'true');
      off = (e) => { if (!m.contains(e.target) && !anchor.contains(e.target)) close(false); };
      doc.addEventListener('mousedown', off, true);
      const first = items.find((i) => i.getAttribute('aria-checked') === 'true' && !i.disabled) || items.find((i) => !i.disabled);
      if (first) first.focus();
    }
    /* The tabs over MCP servers and Plugins, with their counts, and the section's search field. */
    function tabsRow(id) {
      const counts = tabCounts(state.data.mcp, state.data.plugins, state.data.skills);
      for (const other of ['mcp', 'plugins', 'skills']) {
        if (!state.data[other] && !state.peeked[other]) { state.peeked[other] = true; send({ type: 'peek', section: other }); }
      }
      const tabs = el('div', 'tabs');
      tabs.setAttribute('aria-label', 'Manage extensions');
      const tab = (label, n, on, go) => {
        const b = button(`tab${on ? ' on' : ''}`, '', go);
        b.append(el('span', '', label), el('span', 'tab-count', n == null ? '' : String(n)));
        return b;
      };
      const onPlugins = (view) => () => { state.pluginView = view; state.market = null; if (state.section === 'plugins') draw(); else show('plugins'); };
      const go = { plugins: onPlugins('installed'), apps: onPlugins('installed'), mcps: () => show('mcp'), skills: onPlugins('skills'), marketplace: onPlugins('marketplace') };
      const now = id === 'mcp' ? 'mcps' : state.pluginView === 'installed' ? 'plugins' : state.pluginView;
      const pluginsOn = !state.data.plugins || state.data.plugins.featureEnabled !== false;
      for (const t of tabsShown(counts, pluginsOn)) tabs.append(tab(t.label, t.count, t.id === now, go[t.id]));
      const find = el('label', 'search');
      const input = el('input', '');
      input.type = 'search';
      input.placeholder = id === 'mcp' ? 'Search MCP servers' : 'Search plugins';
      input.setAttribute('aria-label', input.placeholder);
      input.value = state.query[id] || '';
      input.addEventListener('input', () => { state.query[id] = input.value; draw(true); });
      find.append(icon('search'), input);
      const r = el('div', 'tabs-row');
      r.dataset.search = id;
      r.append(tabs, find);
      return r;
    }
    /* Add server's form, or config.toml where this Codex cannot write a server. */
    const addServer = () => {
      if (!(state.data.mcp && state.data.mcp.can && state.data.mcp.can.writeMcpServer)) { send({ type: 'openConfig' }); return; }
      if (state.section !== 'mcp') show('mcp');
      state.form = mcpForm(null);
      draw();
    };
    /* The Add menu of Plugins: an MCP server's form and the Add plugin marketplace form, as on Codex's page. */
    function openAdd(anchor) {
      const was = doc.querySelector('.menu');
      if (was) { was.remove(); return; }
      const m = el('div', 'menu');
      m.setAttribute('role', 'menu');
      const item = (label, go) => { const b = button('menu-item', label, () => { m.remove(); go(); }); b.setAttribute('role', 'menuitem'); return b; };
      const canMarket = state.data.plugins && state.data.plugins.can && state.data.plugins.can.addMarketplace;
      m.append(item('MCP server', addServer), item('Marketplace', () => {
        if (!canMarket) { send({ type: 'openConfig' }); return; }
        state.pluginView = 'marketplace';
        state.market = { source: '', refName: '', sparsePaths: '', error: '' };
        draw();
      }));
      anchor.parentNode.append(m);
      keepInView(m);
      const off = (e) => { if (!m.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { m.remove(); doc.removeEventListener('mousedown', off, true); } };
      doc.addEventListener('mousedown', off, true);
    }

    /* Inputs of the forms below: what is typed goes into the form's state, a row added or taken out draws it again. */
    const textInput = (value, onEdit, { placeholder = '', aria = '', disabled = false } = {}) => {
      const i = el('input', 'text');
      i.type = 'text';
      i.value = value;
      i.placeholder = placeholder;
      i.disabled = disabled;
      if (aria) i.setAttribute('aria-label', aria);
      i.addEventListener('input', () => onEdit(i.value));
      return i;
    };
    const field = (label, ...parts) => { const w = el('div', 'field'); w.append(el('div', 'row-title', label), ...parts.filter(Boolean)); return w; };
    const remover = (onClick, label) => { const b = button('icon-btn', '', onClick, label); b.setAttribute('aria-label', label); b.append(icon('close')); return b; };
    const adder = (label, onClick) => { const b = button('link add-row', '', onClick); b.append(icon('add'), el('span', '', label)); return b; };
    /* A list of values, one input each, with a button that adds one. */
    function listField(label, values, addLabel, { placeholder = '' } = {}) {
      const box = el('div', 'list');
      values.forEach((v, i) => {
        const r = el('div', 'list-row');
        r.append(textInput(v, (x) => { values[i] = x; }, { placeholder, aria: label }), remover(() => { values.splice(i, 1); if (!values.length) values.push(''); draw(); }, 'Remove'));
        box.append(r);
      });
      return field(label, box, adder(addLabel, () => { values.push(''); draw(); }));
    }
    /* A list of key and value pairs, as environment variables and headers are edited. */
    function pairField(label, pairs, addLabel, error) {
      const box = el('div', 'list');
      pairs.forEach((p, i) => {
        const r = el('div', 'list-row');
        r.append(textInput(p.key, (x) => { p.key = x; }, { placeholder: 'Key', aria: `${label} key` }), textInput(p.value, (x) => { p.value = x; }, { placeholder: 'Value', aria: `${label} value` }),
          remover(() => { pairs.splice(i, 1); if (!pairs.length) pairs.push({ key: '', value: '' }); draw(); }, 'Remove'));
        box.append(r);
      });
      return field(label, box, error ? el('div', 'row-desc bad', error) : null, adder(addLabel, () => { pairs.push({ key: '', value: '' }); draw(); }));
    }

    /* An MCP server's form, Codex's Connect to a custom MCP, or Update <name> MCP for one config.toml has. */
    function drawMcpForm(d) {
      const f = state.form;
      const can = d.can || {};
      const out = [];
      const back = button('link back', '', () => { state.form = null; draw(); });
      back.append(icon('arrow-left'), el('span', '', 'Back'));
      const docs = button('link quiet', '', () => send({ type: 'openDocs', url: MCP_DOCS }), 'Open MCP documentation');
      docs.append(el('span', '', 'Docs'), icon('link-external'));
      const head = el('div', 'group-head');
      head.append(el('h2', '', mcpFormTitle(f)), docs);
      out.push(back, head);
      const ready = () => !!f.name.trim() && (f.transport === 'http' ? !!f.url.trim() : !!f.command.trim()) && !f.saving;
      const save = button('primary', 'Save', () => {
        const r = mcpConfig(f);
        if (r.duplicate) { f.error = { field: r.duplicate.field, text: `Rename or remove the duplicate key “${r.duplicate.key}”` }; draw(); return; }
        f.error = null;
        f.saving = true;
        send({ type: 'saveMcp', name: f.name.trim(), config: r.config });
        draw();
      });
      const check = () => { save.disabled = !ready(); };
      const edit = (k) => (v) => { f[k] = v; check(); };
      out.push(field('Name', textInput(f.name, edit('name'), { aria: 'Name', disabled: f.existing })));
      const type = segmented('MCP server type', [{ value: 'stdio', label: 'STDIO' }, { value: 'http', label: 'Streamable HTTP' }], f.transport, (v) => { f.transport = v; draw(); });
      if (f.existing) for (const b of type.querySelectorAll('button')) b.disabled = true;
      out.push(field('Type', el('div', 'row-desc', 'How the app connects to this MCP server'), type, f.existing ? el('div', 'row-desc', 'If you would like to switch MCP server type, please uninstall first.') : null));
      const err = (k) => (f.error && f.error.field === k ? f.error.text : '');
      if (f.transport === 'http') {
        out.push(field('URL', textInput(f.url, edit('url'), { aria: 'URL' })));
        out.push(field('Bearer token env var', textInput(f.bearer, edit('bearer'), { aria: 'Bearer token env var' })));
        out.push(pairField('Headers', f.headers, 'Add header', err('http_headers')));
        out.push(pairField('Headers from environment variables', f.envHeaders, 'Add variable', err('env_http_headers')));
      } else {
        out.push(field('Command to launch', textInput(f.command, edit('command'), { aria: 'Command to launch' })));
        out.push(listField('Arguments', f.args, 'Add argument'));
        out.push(pairField('Environment variables', f.env, 'Add environment variable', err('env')));
        out.push(listField('Environment variable passthrough', f.envVars, 'Add variable'));
        out.push(field('Working directory', textInput(f.cwd, edit('cwd'), { aria: 'Working directory' })));
      }
      check();
      const bar = el('div', 'form-bar');
      if (f.existing && can.writeMcpServer) bar.append(button('danger', 'Uninstall', () => { f.saving = true; send({ type: 'removeMcp', name: f.name }); draw(); }));
      bar.append(save);
      out.push(bar);
      return out;
    }

    /* Add plugin marketplace, Codex's form for a marketplace from a GitHub repo, a Git URL or a folder. */
    function drawMarketForm() {
      const f = state.market;
      const out = [];
      const head = el('div', 'group-head');
      head.append(el('h2', '', 'Add plugin marketplace'));
      const sub = el('div', 'row-desc group-desc', 'Add from a GitHub repo, Git URL, or local folder. ');
      sub.append(button('link', 'Learn more', () => send({ type: 'openDocs', url: PLUGINS_DOCS })));
      out.push(head, sub);
      out.push(field('Source', textInput(f.source, (v) => { f.source = v; }, { placeholder: 'openai/plugins or git@github.com:org/repo.git', aria: 'Source' }), f.error ? el('div', 'row-desc bad', f.error) : null));
      out.push(field('Git ref', textInput(f.refName, (v) => { f.refName = v; }, { placeholder: 'main', aria: 'Git ref' })));
      out.push(field('Sparse paths', textInput(f.sparsePaths, (v) => { f.sparsePaths = v; }, { placeholder: 'plugins/codex', aria: 'Sparse paths' })));
      const bar = el('div', 'form-bar');
      bar.append(button('secondary', 'Cancel', () => { state.market = null; draw(); }), button('primary', 'Add marketplace', () => {
        if (!f.source.trim()) { f.error = 'Enter a marketplace source'; draw(); return; }
        f.error = '';
        send({ type: 'addMarketplace', source: f.source.trim(), refName: f.refName.trim(), sparsePaths: f.sparsePaths.split(/[\s,]+/).filter(Boolean) });
      }));
      out.push(bar);
      return out;
    }

    /* The skills of a skills reading (`d`, null before it is read), each with where it comes from and its switch where
       Codex can turn it off; with `own`, only those the Skills tab counts. */
    function skillRows(d, q, own = false) {
      if (!d) return [el('div', 'muted', 'Loading…')];
      const can = d.can || {};
      const all = Array.isArray(d.skills) ? d.skills : [];
      const list = (own ? userSkills(all) : all).filter((s) => s && s.name && matchesQuery(q, s.displayName, s.name, s.description));
      const out = [];
      if (!list.length) out.push(el('div', 'muted', 'No skills found'));
      for (const s of list) {
        const title = el('div', 'row-title');
        title.append(el('span', '', s.displayName || s.name), s.source && s.source.label ? el('span', 'tag', s.source.label) : '');
        out.push(row(title, s.description || null, can.setSkillEnabled
          ? toggle(s.enabled !== false, `Turn ${s.displayName || s.name} on`, (on) => send({ type: 'setSkill', path: s.path, enabled: on })) : null));
      }
      for (const e of Array.isArray(d.errors) ? d.errors : []) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
      return out;
    }

    const DRAW = {
      general(d) {
        const out = [];
        out.push(row('App language', 'Choose the language for menus and controls',
          picker('App language', [{ value: 'auto', label: 'Auto detect' }], 'auto', () => {}, {})));
        out.push(row('Review delivery', 'Start /review in the current chat when possible or launch a separate review chat',
          segmented('Review delivery', [{ value: 'inline', label: 'Inline' }, { value: 'detached', label: 'Detached' }], d.reviewDelivery, (v) => send({ type: 'setGeneral', key: 'reviewDelivery', value: v }))));
        /* Standard when the speed in use is not one Codex offers the model, as Codex's Speed menu shows it. */
        const speeds = speedChoices(d.speed);
        if (speeds) {
          const now = speeds.some((c) => c.value && c.value === d.speed.selected) ? d.speed.selected : '';
          out.push(row('Speed', SPEED_WORDS, picker('Speed', speeds, now, (v) => send({ type: 'setGeneral', key: 'speed', value: v }))));
        }
        out.push(group('Composer'));
        out.push(row('Show context usage', 'See how close the current chat is to its context limit',
          toggle(d.contextMeter !== false, 'Show context usage', (on) => send({ type: 'setGeneral', key: 'contextMeter', value: on }))));
        const platform = d.platform || (win.navigator && /^Mac/.test(win.navigator.platform || '') ? 'darwin' : '');
        out.push(row('Send message', sendDescription(d.send, platform),
          picker('Send message', sendChoices(platform), d.send, (v) => send({ type: 'setGeneral', key: 'send', value: v }), { disabled: d.threeSends ? [] : ['cmdIfMultiline'] })));
        out.push(row('Follow-up behavior', followUpDescription(d.send, platform),
          segmented('Follow-up behavior', [{ value: 'queue', label: 'Queue' }, { value: 'steer', label: 'Steer' }], d.followUp, (v) => send({ type: 'setGeneral', key: 'followUp', value: v }))));
        return out;
      },
      configuration(d) {
        const out = [];
        /* Each warning Codex gave about config.toml or its rules, in a box of its own with the file to open. */
        for (const w of Array.isArray(d.warnings) ? d.warnings : []) {
          if (!w || !w.summary) continue;
          const box = el('div', 'caution');
          box.setAttribute('role', 'alert');
          const words = el('div', 'caution-words');
          words.append(el('div', 'caution-summary', w.summary), w.details ? el('div', 'row-desc', w.details) : '', w.path ? el('div', 'row-desc mono', warningFile(w)) : '');
          box.append(icon('warning'), words);
          if (w.path) box.append(button('secondary', 'Open file', () => send({ type: 'openFile', path: w.path, ...(w.range && w.range.start ? { line: w.range.start.line, column: w.range.start.column } : {}) })));
          out.push(box);
        }
        const open = button('secondary', 'Open config.toml', () => send({ type: 'openConfig' }));
        const desc = el('div', 'row-desc', 'Edit your config to customize agent behavior');
        const note = el('div', 'row-desc', 'Restart Codex after editing to apply changes ');
        const docs = button('link quiet', '', () => send({ type: 'openDocs', url: CONFIG_DOCS }));
        docs.append(el('span', '', 'Docs'), icon('link-external'));
        note.append(docs);
        out.push(group('Custom config.toml settings'), row('config.toml', [desc, note], open));
        return out;
      },
      personalization(d) {
        const out = [];
        const ins = d.instructions || {};
        const saved = String(ins.contents || '');
        const dirty = () => typeof state.draft === 'string' && state.draft !== saved;
        const save = button(dirty() ? 'primary' : 'secondary', 'Save', () => saveDraft());
        save.disabled = !dirty();
        /* Codex instructions as Codex's page has them in VS Code: this computer's AGENTS.md in a box to edit, with Save. */
        const title = el('div', 'row-text');
        const desc = el('div', 'row-desc', 'Applies on the selected computer. Edit its AGENTS.md file to set instructions for Codex. Repository instructions may also apply. ');
        desc.append(button('link', 'Learn more', () => send({ type: 'openDocs', url: AGENTS_DOCS })));
        title.append(el('h2', '', INSTRUCTIONS_TITLE), desc);
        const head = el('div', 'group-head instructions-head');
        head.append(title, save);
        out.push(head);
        if (ins.hasOverride) out.push(el('div', 'notice', 'These instructions are overridden by AGENTS.override.md'));
        const text = el('textarea', 'instructions');
        text.placeholder = 'Add your custom instructions…';
        text.setAttribute('aria-label', INSTRUCTIONS_TITLE);
        text.rows = 7;
        text.value = instructionsShown(state.draft, saved);
        text.addEventListener('input', () => { state.draft = text.value === saved ? null : text.value; save.disabled = !dirty(); save.className = dirty() ? 'primary' : 'secondary'; });
        out.push(text);
        const m = d.memories || {};
        if (m.available === true) {
          const sub = el('div', 'row-desc group-desc', `Configure how Codex manages memory for ${HOST_NAME}. `);
          sub.append(button('link', 'Learn more', () => send({ type: 'openDocs', url: MEMORY_DOCS })));
          out.push(group('Codex memory'), sub);
          out.push(row('Enable Codex memories', `Create memories from chats on ${HOST_NAME} and use them to personalize future chats on ${HOST_NAME}`,
            toggle(m.enabled === true, 'Enable Codex memories', (on) => send({ type: 'setMemories', enabled: on }))));
          out.push(row('Allow memories from tool-assisted chats', 'Generate memories from chats that used MCP tools or web search',
            toggle(m.fromToolAssisted === true, 'Allow memories from tool-assisted chats', (on) => send({ type: 'setMemories', fromToolAssisted: on }))));
          out.push(row('Delete Codex memories', `Delete all Codex memories for ${HOST_NAME}`, button('danger', 'Delete', () => send({ type: 'resetMemories' }))));
        }
        return out;
      },
      mcp(d) {
        if (state.form) return drawMcpForm(d);
        const can = d.can || {};
        const q = state.query.mcp;
        const every = Array.isArray(d.servers) ? d.servers : [];
        const { mine, plugins } = serverGroups(every.filter((s) => s && matchesQuery(q, s.name)));
        const out = [tabsRow('mcp')];
        const addButton = () => { const b = button('secondary add', '', addServer); b.append(icon('add'), el('span', '', 'Add server')); return b; };
        /* As Codex's page lays Servers out: a search that finds nothing says so and offers nothing; with no server at all
           the empty line holds Add server; else Add server is in the heading, and the list is left out while only
           plugins bring servers. */
        const found = !(String(q || '').trim() && !mine.length && !plugins.length);
        const any = serverGroups(every).mine.length > 0 || plugins.length > 0;
        /* After a change Codex's page offers to restart, which starts the servers again with it. */
        let restart = null;
        if (d.restart === true && can.reloadMcpServers) {
          restart = button('icon-btn', '', () => send({ type: 'restartMcp' }), 'Restart extension');
          restart.setAttribute('aria-label', 'Restart extension');
          restart.append(icon('debug-restart'));
        }
        const listed = !found || mine.length > 0 || !any;
        const headAdd = found && any ? addButton() : null;
        if (listed || restart || headAdd) out.push(group('Servers', restart, headAdd));
        if (listed && !mine.length) out.push(row(found ? 'No MCP servers connected' : 'No MCP servers found', null, found ? addButton() : null));
        /* A failure's whole text is the line's tooltip; the line shows two lines of it. */
        const stateLine = (s) => { const t = serverState(s); const x = el('div', /^Failed/.test(t) ? 'row-desc bad clamp' : 'row-desc', t); x.title = t; return x; };
        /* Authenticate for a server that waits for its OAuth sign-in. */
        const login = (s) => (s.authStatus === 'notLoggedIn' && can.loginMcpServer ? button('secondary', 'Authenticate', () => send({ type: 'loginMcp', name: s.name })) : null);
        for (const s of mine) {
          let gear = null;
          if (can.writeMcpServer) {
            gear = button('icon-btn', '', () => { state.form = mcpForm(s); draw(); }, 'Settings');
            gear.setAttribute('aria-label', 'Settings');
            gear.append(icon('settings-gear'));
          }
          /* A server's row shows only its name and state; how it starts is in its form (the gear). Codex's page does
             the same. */
          out.push(row(s.name, stateLine(s), login(s), gear,
            toggle(s.enabled, 'Enable', (on) => send({ type: 'setMcp', name: s.name, enabled: on }))));
        }
        if (plugins.length) {
          out.push(group('From plugins'));
          for (const s of plugins) out.push(row(s.name, stateLine(s), login(s)));
        }
        return out;
      },
      hooks(d) {
        const out = [];
        const groups = hookGroups(d.hooks, d.pluginNames || {});
        /* When Hook feedback opens the page at a layer (show { source }), that layer's lists open and the others fold,
           as Codex's page goes to that layer's hooks. */
        if (state.hookLayer) {
          for (const g of groups) state.open[g.key] = g.layers.includes(state.hookLayer);
          state.hookLayer = '';
        }
        /* Codex reads the hooks of one folder: each source counts that folder's load problems. */
        const problems = loadIssues(d);
        const issueCount = problems.warnings.length + problems.errors.length;
        if (groups.some((g) => g.review)) out.push(el('div', 'notice', 'Hooks run outside of the sandbox and may be unsafe'));
        if (!groups.length) out.push(row('No hooks found', 'Configured hooks will appear here'));
        /* Each source is one line, as on Codex's page, under From Plugins or From Config; a click opens its hooks. */
        let heading = '';
        for (const g of groups) {
          const under = g.kind === 'plugin' ? 'From Plugins' : 'From Config';
          if (under !== heading) { heading = under; out.push(group(under)); }
          const line = hookLine(g, issueCount);
          const opened = state.open[g.key] === true;
          const fold = button(`fold${opened ? ' open' : ''}`, '', () => { state.open[g.key] = !opened; draw(); });
          fold.setAttribute('aria-expanded', opened ? 'true' : 'false');
          const words = el('span', 'fold-words');
          words.append(el('span', 'row-title', g.detail ? `${g.title} · ${g.detail}` : g.title), el('span', 'row-desc', line.count));
          const side = el('span', 'fold-side');
          if (line.issues) { const i = el('span', 'issues'); i.append(icon('warning'), el('span', '', line.issues)); side.append(i); }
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
        for (const e of problems.errors) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
        for (const w of problems.warnings) out.push(el('div', 'row-desc warn', w));
        return out;
      },
      usage(d) {
        const out = [];
        const now = Date.now();
        const si = d.signIn || {};
        const chatgpt = si.kind === 'chatgpt';
        if (!chatgpt) return [el('div', 'muted', d.why || 'Codex reads usage and billing only for a ChatGPT sign-in')];
        const plans = (Array.isArray(d.links) ? d.links : []).find((l) => l && l.id === 'plans' && l.url);
        /* One window of a limit, as a row of Codex's box: its name, then when it resets (its whole date the countdown's
           tooltip) on the left and what it has left on the right, then its bar. */
        const limitRow = (label, left, resetsAt, used) => {
          const share = Math.max(0, Math.min(100, Math.round(Number(left) || 0)));
          const bar = el('div', 'bar');
          const fill = el('div', `bar-fill${share <= 10 ? ' low' : ''}`);
          fill.style.width = `${share}%`;
          bar.append(fill);
          bar.setAttribute('role', 'img');
          bar.setAttribute('aria-label', `${label}: ${share}% left`);
          const when = el('span', 'limit-when', [used, resetsAt ? resetsIn(resetsAt, now) : ''].filter(Boolean).join(' · '));
          if (resetsAt) when.title = resetsAtWords(resetsAt);
          const line = el('div', 'limit-line row-desc');
          line.append(when, el('span', 'limit-left', `${share}% left`));
          const r = el('div', 'limit');
          r.append(el('div', 'limit-title', label), line, bar);
          return r;
        };
        const card = (rows) => { const c = el('div', 'limit-card'); c.append(...rows); return c; };
        /* Plan limits: the monthly limit first when the plan has one, then the main limit's windows. */
        const { plan, spark } = limitGroups(d.limits);
        const cap = d.spendCap && !d.spendCap.unlimited ? d.spendCap : null;
        const windows = plan.filter((l) => !(cap && near(Number(l.windowMins), 43200)));
        if (cap || windows.length) {
          out.push(group('Plan limits'));
          /* Codex's words for the products that share the plan, in the form its page has while the ChatGPT backend has
             not switched it to the one shared with all of ChatGPT. */
          const shared = el('div', 'row-desc group-desc', 'Shared across Codex, Work, Workspace Agents, and ChatGPT for Excel. Chat conversations are not included.');
          if (plans) shared.append(' To increase usage, ', button('link', 'upgrade your plan', () => send({ type: 'openPlans', url: plans.url })));
          out.push(shared);
          const rows = [];
          if (cap) rows.push(limitRow('Monthly usage limit', cap.remainingPercent, cap.resetsAt, spendText(cap)));
          for (const l of windows) rows.push(limitRow(windowLabel(l.windowMins), l.remainingPercent, l.resetsAt));
          out.push(card(rows));
        }
        if (spark.length) {
          out.push(group('GPT-5.3-Codex-Spark usage limits'));
          out.push(card(spark.map((l) => limitRow(windowLabel(l.windowMins), l.remainingPercent, l.resetsAt))));
        }
        /* Your plan, for a personal plan only. */
        const title = planTitle(si);
        if (title) {
          out.push(group('Your plan'));
          out.push(row(title, null, plans ? button('secondary', 'View plans', () => send({ type: 'openPlans', url: plans.url })) : null));
        }
        /* Usage limit resets. */
        const r = d.resets;
        if (r) {
          out.push(group('Usage limit resets'));
          out.push(el('div', 'row-desc group-desc', 'Use a reset to restore your 5-hour limit, weekly limit, or both'));
          const rows = resetRows(r);
          const use = (id) => {
            const confirming = state.confirming === (id || '*');
            return button(confirming ? 'primary' : 'secondary', confirming ? 'Confirm' : 'Use reset', () => {
              if (!confirming) { state.confirming = id || '*'; draw(); return; }
              state.confirming = '';
              send({ type: 'useReset', ...(id ? { creditId: id } : {}), key: keyOf(id || '*') });
            });
          };
          /* The count on hand, as the Available tab of Codex's page names it (its History tab is not drawn). */
          const count = el('div', 'reset-count');
          count.append('Available ', el('span', 'count', String(Number.isFinite(Number(r.available)) ? Number(r.available) : rows.length)));
          out.push(count);
          if (!rows.length) out.push(el('div', 'muted', 'No resets available'));
          for (const c of rows) {
            const name = c && typeof c.title === 'string' && c.title.trim() ? c.title.trim() : 'Usage reset';
            out.push(row(name, c && c.expiresAt ? expiresWords(c.expiresAt) : null, use(c ? c.id : '')));
          }
        }
        return out;
      },
      plugins(d) {
        const can = d.can || {};
        const all = Array.isArray(d.plugins) ? d.plugins.filter((p) => p && p.id) : [];
        const q = state.query.plugins;
        const out = [tabsRow('plugins')];
        if (state.pluginView === 'skills') return [...out, ...skillRows(state.data.skills, q, true)];
        if (state.pluginView === 'marketplace') {
          if (state.market) return [...out, ...drawMarketForm()];
          /* Marketplace lists the marketplaces, each to upgrade or take out as Codex's page lets it. */
          const markets = ownMarketplaces(marketplacesOf(d)).filter((m) => matchesQuery(q, m.name, m.path));
          if (!markets.length) out.push(el('div', 'muted', 'No marketplaces found'));
          for (const m of markets) {
            const n = Number(m.pluginCount) || 0;
            const up = can.upgradeMarketplace ? button('secondary', 'Upgrade', () => send({ type: 'upgradeMarketplace', name: m.name }),
              m.builtIn ? 'Built-in marketplaces update automatically' : m.git ? 'Upgrade marketplace' : 'Only Git marketplaces can be upgraded') : null;
            if (up) up.disabled = !m.git || !!m.builtIn;
            let rm = null;
            if (can.removeMarketplace) {
              rm = button('icon-btn', '', () => send({ type: 'removeMarketplace', name: m.name }),
                m.builtIn ? 'Built-in marketplaces cannot be removed' : m.configured ? 'Remove marketplace' : 'Only configured marketplaces can be removed');
              rm.setAttribute('aria-label', 'Remove marketplace');
              rm.append(icon('trash'));
              rm.disabled = !m.configured || !!m.builtIn;
            }
            out.push(row(m.name, [`${n} ${n === 1 ? 'plugin' : 'plugins'}`, m.path ? el('div', 'row-desc mono', m.path) : null], up, rm));
          }
          for (const e of Array.isArray(d.errors) ? d.errors : []) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
          return out;
        }
        /* Plugins lists those Codex installed, each with its switch, and Uninstall where Codex can. */
        const list = all.filter((p) => p.installed && matchesQuery(q, p.displayName, p.name, p.id, p.description));
        if (!list.length) out.push(el('div', 'muted', 'No plugins found'));
        for (const p of list) {
          const { name, detail } = pluginName(p, list);
          const title = el('div', 'row-title');
          title.append(el('span', '', name), detail ? el('span', 'tag', detail) : '', p.marketplace ? el('span', 'tag', p.marketplace) : '');
          const off = can.uninstallCodexPlugin ? button('secondary', 'Uninstall', () => send({ type: 'uninstallPlugin', id: p.id })) : null;
          out.push(row(title, p.description || null, off, toggle(p.enabled, `Turn ${name} on`, (on) => send({ type: 'setPlugin', id: p.id, enabled: on }))));
        }
        for (const e of Array.isArray(d.errors) ? d.errors : []) out.push(el('div', 'row-desc bad', `${e.path}: ${e.message}`));
        return out;
      },
      /* Skills, the section Codex's page lists in place of Plugins while its plugins feature is off. */
      skills(d) {
        return skillRows(d, '');
      },
    };

    win.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.type === 'show' && SECTIONS.some((s) => s.id === m.section)) {
        state.section = m.section;
        state.hookLayer = m.section === 'hooks' && Object.values(HOOK_LAYERS).includes(m.source) ? m.source : '';
        drawNav();
        draw();
      } else if (m.type === 'target') {
        const changed = m.channel !== state.target.channel || m.conversation !== state.target.conversation;
        state.target = { channels: Array.isArray(m.channels) ? m.channels.filter((c) => typeof c === 'string') : [], channel: String(m.channel || ''),
          conversation: m.conversation === true ? true : String(m.conversation || '') };
        if (changed) { state.data = {}; state.draft = null; state.peeked = {}; state.form = null; state.market = null; }
        draw();
      } else if (m.type === 'nav') {
        /* Which of Usage & billing, Plugins and Skills this Codex has; a section it does not have gives way to General. */
        state.nav = { usage: m.usage === true, plugins: m.plugins !== false };
        if (!visibleSections(state.nav).some((s) => s.id === state.section)) {
          const swap = { plugins: 'skills', skills: 'plugins' }[state.section];
          state.section = swap && visibleSections(state.nav).some((s) => s.id === swap) ? swap : 'general';
          send({ type: 'read', section: state.section });
        }
        drawNav();
        draw();
      } else if (m.type === 'section') {
        state.busy[m.section] = false;
        if (m.error) { state.error[m.section] = String(m.error); state.data[m.section] = null; } else { state.error[m.section] = ''; state.data[m.section] = m.data || {}; }
        /* MCP servers and Plugins count each other's, and the skills, in their tabs. */
        const counted = ['mcp', 'plugins', 'skills'].includes(m.section) && (state.section === 'mcp' || state.section === 'plugins');
        if (m.section === state.section || counted) draw();
      } else if (m.type === 'notice') {
        state.notice[m.section] = { text: String(m.text || ''), ok: m.ok === true };
        if (m.section === 'personalization' && m.what === 'instructions' && m.ok === true) state.draft = null;
        /* A form that Codex took closes; one it did not stays, to be tried again. */
        if (m.section === 'mcp' && state.form) { if (m.ok === true && (m.what === 'mcpSaved' || m.what === 'mcpRemoved')) state.form = null; else state.form.saving = false; }
        if (m.section === 'plugins' && state.market && m.ok === true && m.what === 'marketAdded') state.market = null;
        /* A use of a reset that got an answer is over; a new one gets a new key. */
        if (m.section === 'usage' && typeof m.key === 'string') state.resetKeys = Object.fromEntries(Object.entries(state.resetKeys).filter(([, k]) => k !== m.key));
        if (m.section === state.section) draw();
      }
    });
    /* A control named only by its title (the list's fold, a section in a folded list, Reload, a row's remove, a
       server's settings) has its title drawn as Codex's tooltip while the pointer is on it, as the browser does not
       show a webview's title in every VS Code: lent as data-tip, and given back when the pointer leaves. While the tip
       shows, the control refers to it with aria-describedby, as Codex's tooltip is referred to by its trigger, and a
       change to the page that takes the control out (a section drawn again) or hides it takes the tip away, which would
       otherwise stay until the pointer next moves. That check reads no layout. */
    let tipBox = null, lent = null, tipWatch = null;
    const describedBy = (node, id, on) => {
      const ids = String(node.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
      if (on) ids.push(id);
      if (ids.length) node.setAttribute('aria-describedby', ids.join(' '));
      else node.removeAttribute('aria-describedby');
    };
    const giveBack = () => {
      if (tipWatch) { tipWatch.disconnect(); tipWatch = null; }
      if (lent && tipBox) describedBy(lent, tipBox.id, false);
      if (lent && lent.getAttribute('title') === null && lent.dataset.tip) lent.setAttribute('title', lent.dataset.tip);
      if (lent) delete lent.dataset.tip;
      lent = null;
      if (tipBox) tipBox.hidden = true;
    };
    const watchTip = () => {
      if (tipWatch || typeof win.MutationObserver !== 'function') return;
      tipWatch = new win.MutationObserver(() => { if (lent && (!lent.isConnected || lent.closest('[hidden]'))) giveBack(); });
      tipWatch.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    };
    doc.addEventListener('mouseover', (e) => {
      const node = e.target && e.target.closest ? e.target.closest('button[title], [role="button"][title], label[title], [data-tip]') : null;
      if (node === lent) return;
      giveBack();
      if (!node || !node.getAttribute('title')) return;
      node.dataset.tip = node.getAttribute('title');
      node.removeAttribute('title');
      lent = node;
      if (!tipBox) { tipBox = doc.createElement('div'); tipBox.className = 'cs-tip'; tipBox.setAttribute('role', 'tooltip'); tipBox.id = 'cs-tip'; doc.body.append(tipBox); }
      tipBox.textContent = node.dataset.tip;
      tipBox.hidden = false;
      const at = node.getBoundingClientRect(), w = tipBox.offsetWidth, h = tipBox.offsetHeight;
      const pageW = doc.documentElement.clientWidth, pageH = doc.documentElement.clientHeight;
      tipBox.style.left = `${Math.round(Math.max(6, Math.min(at.left + at.width / 2 - w / 2, pageW - w - 6)))}px`;
      tipBox.style.top = `${Math.round(at.bottom + 6 + h <= pageH - 6 ? at.bottom + 6 : Math.max(6, at.top - h - 6))}px`;
      describedBy(node, tipBox.id, true);
      watchTip();
    });
    doc.addEventListener('mouseleave', giveBack);
    doc.addEventListener('mousedown', giveBack, true);
    doc.addEventListener('scroll', giveBack, true);
    drawNav();
    draw();
    send({ type: 'ready' });
  }

  return { SECTIONS, EVENTS, eventName, needsReview, reviewReason, HOOK_LAYERS, layerOf, hooksLayer, hookGroups, pluginName, pluginGroups, serverState, serverHow, serverGroups, instructionsShown,
    INSTRUCTIONS_TITLE, SPEED_WORDS, speedChoices, userSkills, pluginSkillPath, loadIssues, loadIssueCount, ownMarketplaces,
    SEND_CHOICES, sendChoices, sendDescription, followUpDescription, keyLabel, tabCounts, tabsShown, keepSearchRow, marketplacesOf, matchesQuery, hookLine, HOOKS_DOCS,
    CONFIG_DOCS, AGENTS_DOCS, MEMORY_DOCS, MCP_DOCS, HOST_NAME, warningFile, visibleSections, mcpForm, mcpConfig, mcpFormTitle,
    resetsIn, resetsAtWords, windowLabel, durationWords, limitGroups, planTitle, expiresWords, resetRows, spendText, run };
}));
