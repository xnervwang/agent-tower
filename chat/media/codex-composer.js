// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's page adds to its message box, as Codex's own page has it: the `$` list of skills, the
 * Plugins group of the "+" menu, the /status box, the Share feedback dialog and the box it turns into once sent, the
 * Chat memories box of /memories, Persistent mode's list of models, the banners of a retiring model, of the
 * account's usage and of a model provider's monthly spend near or at its limit, the banner of Codex's Windows
 * sandbox setup, a new conversation's first message held back while Codex reads the settings of its folder, the card of a
 * connector or plugin Codex suggests, the line shown while the work plan plugin is set up, and
 * the card that asks to trust the work plan hooks; and around
 * approvals, the suggestion of Approve
 * for me with its two buttons, the row of a reply Codex holds back for a safety check, the banner over the message box
 * of a turn Codex stopped for a cybersecurity or biology request or as a precaution, and of Codex's report that the
 * account's conversations were flagged for cybersecurity risk again and again, the list of /approve, the rows of
 * automatic review folded into each turn's Worked for, and the agent map's Background processes with Stop all
 * background terminals. The host's side is
 * chat/src/host/codex-composer.js. The page loads it as window.CodexComposer; chat.js creates it for a Codex page
 * only, and asks it for the rows of the `$` and "+" menus, which it draws in its own list over the message box.
 *
 * A skill picked from the list is written into the message as `$<name>`, a plugin as `@<name>`; each still in the text
 * when the message goes, or a `$<name>` of a listed skill typed by hand, goes with it as its mention.
 *
 * As on Codex's page, the `$` list has the apps Codex can use after the skills, and the "@" menu ranks its plugins
 * (each with its own icon where it has one) by the words typed, lists the conversation's agents (codex-agents.js, which
 * also draws the background agents panel over the message box) and, once words follow the @, the skills; Review hooks
 * among the box's tools is codex-hooks.js's. Each part says what Codex's says while it loads, fails or finds nothing.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? () => require('./codex-chrome.js') : () => root.CodexChrome);
  if (node) module.exports = api;
  else root.CodexComposer = api;
}(typeof self !== 'undefined' ? self : this, (chromeOf) => {
  /* codex-chrome.js holdDialog, which the page loads after this file, so it is looked up as a dialog opens. Returns
     the function to run as it closes. */
  const holdDialog = (...a) => { const CH = chromeOf(); return CH && typeof CH.holdDialog === 'function' ? CH.holdDialog(...a) : () => {}; };
  /* A skill being typed: `$` at the start or after a space, then no space up to the caret. */
  function dollarToken(text, caret) {
    const t = String(text || '');
    const at = typeof caret === 'number' ? caret : t.length;
    const m = /(^|\s)\$([^\s$]*)$/.exec(t.slice(0, at));
    if (!m) return null;
    return { start: at - m[2].length - 1, end: at, query: m[2] };
  }

  /* Skills matching a query by their name alone, as Codex's list matches them, ranked as it ranks them: a name that
     starts with it first, those Codex comes with after the others, the shorter name before the longer, and alike ones
     in the order Codex lists them. */
  function filterSkills(skills, query, limit = 60) {
    const q = String(query || '').toLowerCase();
    const list = Array.isArray(skills) ? skills.filter((s) => s && typeof s.name === 'string' && s.name) : [];
    const score = (s) => {
      if (!q) return 0;
      const n = s.name.toLowerCase();
      if (n.startsWith(q)) return 0;
      return n.includes(q) ? 1 : -1;
    };
    const builtIn = (s) => (s.source === 'Built-in' ? 1 : 0);
    return list.map((s, i) => [score(s), i, s]).filter((x) => x[0] >= 0)
      .sort((a, b) => a[0] - b[0] || builtIn(a[2]) - builtIn(b[2]) || a[2].name.length - b[2].name.length || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
  }

  /* Whether `token` stands in `text` as a word of its own: followed by the end, a space or a punctuation mark. */
  function hasToken(text, token) {
    if (!token) return false;
    const t = String(text || '');
    for (let i = t.indexOf(token); i >= 0; i = t.indexOf(token, i + 1)) {
      const before = i === 0 ? '' : t.charAt(i - 1);
      const after = t.charAt(i + token.length);
      if ((before === '' || /\s/.test(before)) && (after === '' || /[\s.,;:!?)]/.test(after))) return true;
    }
    return false;
  }

  /* The token a picked skill, app, plugin or agent stands as in the text. */
  const tokenOf = (m) => (m.kind === 'plugin' || m.kind === 'agent' ? `@${m.name}` : `$${m.name}`);

  /* How well `word` answers `query`, as Codex's lists rank their rows: 3 when it starts with it, 2 when a word in it
     does, 1 when it holds it elsewhere, 0 when not; case aside. */
  function matchScore(word, query) {
    const w = String(word || '').toLowerCase();
    const q = String(query || '').trim().toLowerCase();
    if (!q || !w) return 0;
    if (w.startsWith(q)) return 3;
    const at = w.indexOf(q);
    if (at < 0) return 0;
    return /[\s\-_:/.@]/.test(w.charAt(at - 1)) ? 2 : 1;
  }
  const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /*
   * The mentions that go with `text`: each picked one whose token is still in it, and each listed skill typed as
   * `$<name>`; once each. An agent picked from the "@" menu stays in the words alone, as @<name>.
   */
  function mentionsIn(text, picked, skills) {
    const out = [];
    const add = (m) => {
      if (!m || !m.name || !m.path || m.kind === 'agent' || out.some((x) => x.kind === m.kind && x.path === m.path)) return;
      out.push({ kind: m.kind === 'plugin' || m.kind === 'app' ? m.kind : 'skill', name: m.name, path: m.path });
    };
    for (const m of Array.isArray(picked) ? picked : []) if (m && hasToken(text, tokenOf(m))) add(m);
    for (const s of Array.isArray(skills) ? skills : []) if (s && s.mention && hasToken(text, `$${s.mention.name}`)) add(s.mention);
    return out;
  }

  /* The picked mentions as the page's mention marks take them: { token, rel }. */
  function marksOf(picked) {
    return (Array.isArray(picked) ? picked : []).filter((m) => m && m.name).map((m) => ({ token: tokenOf(m), rel: m.name, path: m.path }));
  }

  /*
   * The "+" menu's rows, as Codex's composer has them: the Add group (Files and folders, where the conversation takes
   * files, else Images; Goal; Plan mode; Sketch), the Plugins group, and Files, whose row starts a search for files.
   * `adds` says which of the Add group's rows the page offers: { files, goal, goalWords, plan, planOn, sketch }.
   * `goalWords` are Goal's words while the page's Goal row stands for Persistent mode (media/page-extras.js goalWords),
   * '' or none for Codex's usual ones. `sketch` is Sketch's row (media/sketch.js plusRow) on a page that offers it now,
   * and false elsewhere, such as the sidebar's home page.
   */
  function plusItems({ images = false, plugins = [], adds = null } = {}) {
    const a = adds && typeof adds === 'object' ? adds : {};
    const out = [];
    if (a.files) out.push({ kind: 'action', id: 'files', group: 'Add', name: 'Files and folders', description: '', icon: 'attach' });
    else if (images) out.push({ kind: 'action', id: 'images', group: 'Add', name: 'Images', description: 'Attach images to the message', icon: 'file-media' });
    if (a.goal) out.push({ kind: 'action', id: 'goal', group: 'Add', name: 'Goal', description: typeof a.goalWords === 'string' && a.goalWords ? a.goalWords : 'Set a goal to keep pursuing', icon: 'target' });
    if (a.plan) out.push({ kind: 'action', id: 'plan', group: 'Add', name: 'Plan mode', description: a.planOn ? 'Turn plan mode off' : 'Turn plan mode on', icon: 'lightbulb' });
    if (a.sketch && typeof a.sketch === 'object') out.push(a.sketch);
    /* A plugin's row has the plugin's own icon where it has one (a data: URL from the host), else Codex's mark. */
    for (const p of Array.isArray(plugins) ? plugins : []) {
      if (p && p.mention && p.name) {
        out.push({ kind: 'plugin', group: 'Plugins', name: p.name, description: p.description || '', icon: 'extensions', mention: p.mention,
          ...(typeof p.icon === 'string' && /^data:image\//.test(p.icon) ? { iconImage: p.icon } : {}),
          ...(Array.isArray(p.keywords) ? { keywords: p.keywords.filter((k) => typeof k === 'string') } : {}), ...(p.id ? { pluginId: String(p.id) } : {}) });
      }
    }
    if (a.files) out.push({ kind: 'action', id: 'search', group: 'Files', name: 'Type to search for files', description: '', icon: 'search', hint: true });
    return out;
  }

  /* The plugins of the "@" menu for words typed after the @, as Codex's ranks them: those whose names (its name, its
     plugin's, @<name>) or keywords answer the words, by how well the names do, then the keywords, then by name. */
  function rankPlugins(rows, query) {
    const q = String(query || '').trim();
    if (!q) return rows;
    return rows.map((it, i) => ({ it, i,
      name: Math.max(0, ...[it.name, `@${it.name}`, String(it.pluginId || '').split('@')[0]].map((w) => matchScore(w, q))),
      keyword: Math.max(0, ...(it.keywords || []).map((w) => matchScore(w, q))) }))
      .filter((x) => x.name > 0 || x.keyword > 0)
      .sort((a, b) => b.name - a.name || b.keyword - a.keyword || byText(a.it.name, b.it.name) || a.i - b.i).map((x) => x.it);
  }

  /* The Agents section of the "@" menu, as Codex's lists the live agents of the conversation: each sub-agent with a
     name, by its name and role; without words at most AGENTS_SHOWN, with words those whose name, @<name>, role or state
     (Thinking, Waiting, Done) answers them, the best first. `agents` are codex-agents.js's: [{ id, name, role, status }]. */
  const AGENTS_SHOWN = 5;
  const AGENT_STATES = Object.freeze({ active: 'Thinking', waiting: 'Waiting', done: 'Done' });
  function agentItems(agents, query) {
    const q = String(query || '').trim();
    const list = (Array.isArray(agents) ? agents : []).filter((a) => a && a.id && String(a.name || '').trim());
    const shown = !q ? list.slice(0, AGENTS_SHOWN) : list.map((a, i) => ({ a, i,
      s: Math.max(matchScore(a.name, q), matchScore(`@${a.name}`, q), matchScore(a.role || '', q), matchScore(AGENT_STATES[a.status] || '', q)) }))
      .filter((x) => x.s > 0).sort((x, y) => y.s - x.s || byText(x.a.name, y.a.name) || x.i - y.i).map((x) => x.a);
    return shown.map((a) => ({ kind: 'agent', group: 'Agents', name: String(a.name).trim().replace(/^@/, ''), description: a.role || '',
      agent: { id: String(a.id), name: String(a.name).trim().replace(/^@/, '') } }));
  }

  /* The Skills section of the "@" menu once words follow the @, as Codex's: the skills whose name, shown name or
     @<shown name> holds the words, the best first, without where each comes from. */
  function atSkills(skills, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    return (Array.isArray(skills) ? skills : []).filter((s) => s && s.name && s.mention).map((s, i) => {
      const shown = s.title || s.name;
      const words = [s.name, shown, `@${shown}`];
      return { s, i, shown, hit: words.some((w) => String(w).toLowerCase().includes(q)), score: Math.max(...words.map((w) => matchScore(w, q))) };
    }).filter((x) => x.hit).sort((a, b) => b.score - a.score || byText(a.shown, b.shown) || a.i - b.i)
      .map(({ s }) => ({ kind: 'skill', group: 'Skills', name: s.name, title: s.title || s.name, description: s.description || '', mention: s.mention }));
  }

  /*
   * The "@" menu's rows: the "+" menu's, as Codex's composer opens the same menu for @. With words typed after the @,
   * the Add rows whose name or other words (`keywords`: draw, drawing for Sketch) hold them and the plugins that answer
   * them, best first; then the conversation's agents
   * (also without words), the skills that answer the words, and the files found, under Files; without words no skills
   * and no files, the Files group only saying to type (filesHint). `more` is { agents, skills }.
   */
  function atItems(plus, query, files, more = {}) {
    const q = String(query || '').toLowerCase();
    const rows = (Array.isArray(plus) ? plus : []).filter((it) => it && it.group !== 'Files');
    const holds = (it) => !q || [it.name, ...(Array.isArray(it.keywords) ? it.keywords : [])].some((w) => String(w || '').toLowerCase().includes(q));
    const head = [...rows.filter((it) => it.group !== 'Plugins' && holds(it)), ...rankPlugins(rows.filter((it) => it.group === 'Plugins'), q)];
    const m = more && typeof more === 'object' ? more : {};
    const agents = agentItems(m.agents, q);
    if (!q) return [...head, ...agents];
    return [...head, ...agents, ...atSkills(m.skills, q), ...(Array.isArray(files) ? files : []).filter((f) => f && f.path).map((f) => ({ ...f, file: true, group: 'Files' }))];
  }
  /* What the "@" menu's Files group says while it lists no file, as Codex's: to type, that it searches, that it could
     not; nothing once a search found none, and the group is then left out. */
  const filesHint = (query, loading, error) => (!String(query || '') ? 'Type to search for files' : loading ? 'Searching files…' : error ? 'Unable to search files' : '');

  /* The `$` list's words, as Codex's says them while it lists nothing: loading, could not load (with Try again), none. */
  const SKILL_WORDS = Object.freeze({ loading: 'Loading skills and plugins…', none: 'No skills or apps found', failed: 'Couldn’t load skills.', retry: 'Try again' });

  /* The apps Codex can use (the `apps` of the host's 'codexSkills' answer), as the `$` list has them after the skills:
     by name, each with its developer where the skills have their source. */
  function appItems(apps, query) {
    return filterSkills((Array.isArray(apps) ? apps : []).filter((a) => a && a.name && a.mention), query)
      .map((a) => ({ kind: 'app', name: a.name, title: a.name, description: a.description || '', source: a.developer || '', mention: a.mention }));
  }

  /* Text and caret after putting `insert` at `token` (a span of the text): with a space after it unless one follows,
     and a space before it when the text before it does not end in one. */
  function insertAt(text, token, insert) {
    const t = String(text || '');
    const head = t.slice(0, token.start);
    const rest = t.slice(token.end);
    const lead = head && !/\s$/.test(head) ? ' ' : '';
    const add = `${lead}${insert}${rest.startsWith(' ') ? '' : ' '}`;
    return { text: head + add + rest, caret: head.length + add.length };
  }

  /* The context window in thousands, as Codex's /status writes it: 258000 as "258K", 1050000 as "1,050K"; one under
     500 tokens as its number. */
  function kfmt(n) {
    const v = Number(n) || 0;
    const k = Math.round(v / 1e3);
    return k > 0 ? `${k.toLocaleString('en-US')}K` : Math.round(v).toLocaleString('en-US');
  }

  /* When a limit resets, as Codex's /status says it: "now" once it is due, the time of day ("2:30 PM") within a day,
     else the day ("Dec 15"), in the page's time zone. */
  function resetText(ms, now = Date.now()) {
    if (!(Number(ms) > 0)) return '';
    const secs = Math.floor((ms - now) / 1000);
    if (secs <= 0) return new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' }).format(0, 'second');
    const d = new Date(ms);
    if (secs < 86400) return new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(d);
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d);
  }

  /* A usage banner's reset, as Codex writes its {time}: the time of day ("2:30 PM") on the same calendar day, else
     the day and the time ("Dec 16, 2026, 9:00 AM"), in the page's time zone. */
  function upsellTime(ms, now = Date.now()) {
    if (!(Number(ms) > 0)) return '';
    const d = new Date(ms);
    const n = new Date(now);
    if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) return d.toLocaleTimeString('en-US', { timeStyle: 'short' });
    return d.toLocaleString('en-US', { timeStyle: 'short', dateStyle: 'medium' });
  }
  /* When a model provider's monthly limit resets, as Codex's page writes it in its /status and its spend banner: the
     day and the time ("Dec 31, 2026 at 4:00 PM"), in the page's time zone; '' for none. */
  function spendWhen(ms) {
    if (!(Number(ms) > 0)) return '';
    const d = new Date(ms);
    return `${d.toLocaleDateString('en-US', { dateStyle: 'medium' })} at ${d.toLocaleTimeString('en-US', { timeStyle: 'short' })}`;
  }
  /* Whether a usage banner put away for one reset (epoch milliseconds, or null for none) is the one for another, as
     Codex takes resets within five seconds of each other for the same. */
  const upsellSameReset = (a, b) => (a == null || b == null ? a == null && b == null : Math.abs(Number(a) - Number(b)) <= 5000);

  /* How many of a conversation's subagents the /status box lists before its +N, as Codex's lists them. */
  const STATUS_CHATS_SHOWN = 5;
  /* How little of a limit may be left before its bar takes the warning colour, as on Codex's /status. */
  const STATUS_LOW = 10;

  /*
   * The /status box's rows as Codex's /status writes them: Session/Chat, or Session and its subagents under Chat (one)
   * or Chats (more), one under the other, with no Session/Chat row while there is no conversation yet; Context; then each rate-limit window with what is left and when it resets,
   * another limit's under its heading; "Rate limit: Unavailable" without any, its reason the row's tooltip, and then,
   * when Codex warns of a limit, its Alert after a gap.
   */
  function statusRows(st, now = Date.now()) {
    const s = st && typeof st === 'object' ? st : {};
    const rows = [];
    const subs = Array.isArray(s.threadIds) ? s.threadIds.filter(Boolean) : [];
    if (subs.length) {
      rows.push({ kind: 'text', label: 'Session:', value: s.sessionId || '' });
      rows.push({ kind: 'ids', label: subs.length === 1 ? 'Chat:' : 'Chats:', ids: subs, shown: STATUS_CHATS_SHOWN });
    } else if (s.sessionId) rows.push({ kind: 'text', label: 'Session/Chat:', value: s.sessionId });
    const c = s.context;
    if (c && c.window > 0) {
      rows.push({ kind: 'text', label: 'Context:', value: `${Math.max(0, Math.round(c.percentLeft))}% left`,
        detail: `(${Math.round(c.used).toLocaleString('en-US')} used / ${kfmt(c.window)})` });
    }
    const limits = Array.isArray(s.limits) ? s.limits : [];
    /* A model provider's spend takes the place of the rate limits, as on Codex's /status: Monthly spend with the share
       left and what was spent of the limit, or what was spent and No limit, then when it resets on a line of its own. */
    const sp = s.spend && typeof s.spend === 'object' && typeof s.spend.used === 'string' ? s.spend : null;
    if (sp) {
      if (sp.unlimited) rows.push({ kind: 'text', label: 'Monthly spend:', value: `${sp.used} used · No limit` });
      else {
        const left = Math.max(0, Math.min(100, Math.round(Number(sp.remainingPercent) || 0)));
        rows.push({ kind: 'bar', label: 'Monthly spend:', left, value: `${left}% left`, detail: `${sp.used} of ${sp.limit} used` });
      }
      const when = spendWhen(sp.resetsAt);
      if (when) rows.push({ kind: 'more', value: `Resets ${when}` });
      return rows;
    }
    const sections = new Set();
    for (const l of limits) {
      if (l.section && !sections.has(l.section)) { sections.add(l.section); rows.push({ kind: 'section', label: l.section }); }
      const left = Math.max(0, Math.min(100, Math.round(Number(l.remainingPercent) || 0)));
      const when = resetText(l.resetsAt, now);
      rows.push({ kind: 'bar', label: `${l.label}:`, left, value: `${left}% left`, detail: when ? `resets ${when}` : 'reset time unavailable' });
    }
    if (!limits.length) rows.push({ kind: 'text', label: 'Rate limit:', value: 'Unavailable', title: s.why || '' });
    const a = s.alert && typeof s.alert === 'object' ? s.alert : null;
    if (a && !limits.length && Number.isFinite(Number(a.remainingPercent))) {
      rows.push({ kind: 'spacer' });
      rows.push({ kind: 'text', label: 'Alert:', value: `${Math.round(Number(a.remainingPercent))}% left on ${a.window || 'Rate limit'}` });
    }
    return rows;
  }

  /* Whether the Share feedback dialog can be sent: a kind picked and the required details given. */
  const feedbackReady = (kind, reason) => !!kind && !!String(reason || '').trim();
  /* The Share feedback dialog's words, as Codex's has them in VS Code on a conversation's page and on its home page
     (codex-home.js), and the page its Learn more opens. */
  const FEEDBACK_WORDS = Object.freeze({ title: 'Share feedback', details: 'Share details (required)', logs: 'Include ChatGPT diagnostic logs',
    fine: 'Your feedback can be used to improve ChatGPT.', learn: 'Learn more', submit: 'Submit', close: 'Close dialog' });
  const FEEDBACK_LEARN = 'https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance';
  /* The dialog's marks, drawn inline: the home page loads no icon font. */
  const FEEDBACK_ICONS = Object.freeze({
    plus: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    check: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    copy: '<svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
  });

  /*
   * The Share feedback dialog as Codex's draws it, built the same on a conversation's page and on the sidebar's home
   * page (codex-home.js) and drawn by the same rules, codex-feedback-dialog.css, which the home page embeds: its title
   * with × in the corner, the kinds as round chips, the details it requires, whether Codex's logs go too, a line, the
   * fine print with Learn more, and Submit. As Codex's, it is not modal: a click beside it does not close it and the
   * page under it stays usable; while the focus is in it Tab and Shift+Tab go round its controls and Esc closes it
   * (holdDialog, modal false). Dragging its title moves it; its corner resizes it (resize in codex-feedback-dialog.css).
   * A kind once picked stays picked until another is, and Cmd+Enter in the details submits. send({ classification,
   * reason, includeLogs }) is called once Submit is pressed with a kind and details; learn() for Learn more; closed()
   * once the dialog is gone, by ×, Escape, or done() with an answer that went; copy(text) and open(url), when given,
   * copy the report's ID and open a link of the box it turns into. Returns { cover, focus(), close(), done(r) };
   * `cover` is for the page to add, and done takes the host's answer: { ok, feedbackId } turns the dialog into Codex's
   * Feedback submitted box (feedbackResult), { ok } without an ID closes it, { cancelled } leaves it as it was,
   * { error } says it in the dialog.
   */
  function feedbackDialog({ kinds, send, learn, closed, copy, open }) {
    const W = FEEDBACK_WORDS;
    const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const mark = (cls, name) => { const s = make('span', cls); s.innerHTML = FEEDBACK_ICONS[name]; return s; };
    const cover = make('div', 'cx-fb-cover');
    const box = make('div', 'cx-fb');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'false');
    box.setAttribute('aria-label', W.title);
    const x = make('button', 'cx-fb-x');
    x.type = 'button';
    x.title = W.close;
    x.setAttribute('aria-label', W.close);
    x.append(mark('cx-fb-ico', 'close'));
    const chips = make('div', 'cx-fb-kinds');
    chips.setAttribute('role', 'radiogroup');
    chips.setAttribute('aria-label', 'Feedback options');
    const text = make('textarea', 'cx-fb-details');
    text.placeholder = W.details;
    text.setAttribute('aria-label', W.details);
    text.rows = 5;
    const logs = make('label', 'cx-fb-logs');
    const tick = make('input');
    tick.type = 'checkbox';
    tick.checked = true;
    logs.append(tick, mark('cx-fb-tick', 'check'), make('span', '', W.logs));
    const fine = make('div', 'cx-fb-fine', `${W.fine} `);
    /* A link in the words, as Codex's is, which the keyboard reaches too. */
    const more = make('a', 'cx-fb-learn', W.learn);
    more.tabIndex = 0;
    more.setAttribute('role', 'link');
    fine.append(more, '.');
    const error = make('div', 'cx-fb-error');
    const foot = make('div', 'cx-fb-foot');
    const submit = make('button', 'cx-fb-submit', W.submit);
    submit.type = 'button';
    foot.append(submit);
    const title = make('h2', 'cx-fb-title', W.title);
    box.append(title, x, chips, text, logs, make('div', 'cx-fb-rule'), fine, error, foot);
    cover.append(box);
    /* Its title moves it, as Codex's: dragged with the main button, the dialog follows the pointer. */
    let moved = { x: 0, y: 0 };
    title.addEventListener('pointerdown', (e) => {
      if (!e || e.button !== 0 || e.isPrimary === false) return;
      if (typeof e.preventDefault === 'function') e.preventDefault();
      const from = { x: e.clientX - moved.x, y: e.clientY - moved.y };
      const move = (ev) => {
        moved = { x: ev.clientX - from.x, y: ev.clientY - from.y };
        if (box.style) box.style.transform = `translate(${moved.x}px, ${moved.y}px)`;
      };
      const up = () => {
        title.removeEventListener('pointermove', move);
        title.removeEventListener('pointerup', up);
        title.removeEventListener('pointercancel', up);
      };
      if (typeof title.setPointerCapture === 'function' && e.pointerId !== undefined) { try { title.setPointerCapture(e.pointerId); } catch (_) { /* gone */ } }
      title.addEventListener('pointermove', move);
      title.addEventListener('pointerup', up);
      title.addEventListener('pointercancel', up);
    });
    let kind = '';
    let busy = false;
    let shut = false;
    const paint = () => {
      submit.disabled = busy || !feedbackReady(kind, text.value);
      for (const c of chips.children) {
        const on = c.dataset.kind === kind;
        c.setAttribute('aria-checked', on ? 'true' : 'false');
        c.classList.toggle('on', on);
        c.firstChild.innerHTML = FEEDBACK_ICONS[on ? 'check' : 'plus'];
      }
    };
    for (const k of (Array.isArray(kinds) ? kinds : []).filter((v) => v && v.id && v.label)) {
      const c = make('button', 'cx-fb-kind');
      c.type = 'button';
      c.dataset.kind = k.id;
      c.setAttribute('role', 'radio');
      c.append(mark('cx-fb-ico', 'plus'), make('span', '', k.label));
      c.addEventListener('click', () => { kind = k.id; paint(); });
      chips.append(c);
    }
    let release = null;
    const close = () => {
      if (shut) return;
      shut = true;
      if (release) release();
      cover.remove();
      if (typeof closed === 'function') closed();
    };
    submit.addEventListener('click', () => {
      if (busy || !feedbackReady(kind, text.value)) return;
      busy = true;
      error.textContent = '';
      paint();
      send({ classification: kind, reason: text.value, includeLogs: tick.checked });
    });
    const follow = () => { if (typeof learn === 'function') learn(); };
    more.addEventListener('click', (e) => { e.preventDefault(); follow(); });
    more.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); follow(); } });
    x.addEventListener('click', close);
    text.addEventListener('input', paint);
    /* Cmd+Enter in the details submits, as in Codex's. */
    text.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.metaKey) return;
      e.preventDefault();
      submit.click();
    });
    release = holdDialog(document, box, { modal: false, dismiss: () => { if (!busy) close(); } });
    paint();
    return {
      cover,
      focus: () => text.focus(),
      close,
      done(r) {
        busy = false;
        if (r && r.ok && typeof r.feedbackId === 'string') { feedbackResult(box, r.feedbackId, { close, copy, open, make, mark }); return; }
        if (r && r.ok) { close(); return; }
        error.textContent = r && !r.cancelled ? String(r.error || '') : '';
        paint();
      },
    };
  }

  /* The words of Codex's Feedback submitted box, and where its two links go. */
  const FEEDBACK_DONE = Object.freeze({ title: 'Feedback submitted', before: 'Feedback submitted. If the problem persists, please ', issue: 'open a GitHub issue',
    between: ' or mention this id in an ', existing: 'existing open issue', after: ':', id: 'Feedback ID', copy: 'Copy feedback ID', dismiss: 'Dismiss' });
  const FEEDBACK_ISSUES = 'https://github.com/openai/codex/issues';
  /* A new issue's page, with the report's ID in its steps, as Codex's box links it. */
  const feedbackIssueUrl = (id) => `${FEEDBACK_ISSUES}/new?template=2-extension.yml${id ? `&steps=${encodeURIComponent(`Feedback ID: ${id}`)}` : ''}`;

  /*
   * The dialog `box` turned into Codex's Feedback submitted box: a check and its title; what to do if the problem
   * persists, with its links to open a GitHub issue and to the open issues; the report's ID in a box with Copy feedback
   * ID, when Codex gave one; and Dismiss, which closes it, as × and Escape still do.
   */
  function feedbackResult(box, id, { close, copy, open, make, mark }) {
    const W = FEEDBACK_DONE;
    const go = (a, href) => {
      a.href = href;
      a.target = '_blank';
      a.rel = 'noreferrer';
      if (typeof open === 'function') a.addEventListener('click', (e) => { e.preventDefault(); open(href); });
    };
    const head = make('div', 'cx-fb-done-head');
    const tick = mark('cx-fb-done-mark', 'check');
    head.append(tick, make('h2', 'cx-fb-title', W.title));
    head.lastChild.setAttribute('aria-live', 'polite');
    const x = make('button', 'cx-fb-x');
    x.type = 'button';
    x.title = FEEDBACK_WORDS.close;
    x.setAttribute('aria-label', FEEDBACK_WORDS.close);
    x.append(mark('cx-fb-ico', 'close'));
    x.addEventListener('click', close);
    const words = make('p', 'cx-fb-done-text');
    const issue = make('a', 'cx-fb-learn', W.issue);
    go(issue, feedbackIssueUrl(id));
    const existing = make('a', 'cx-fb-learn', W.existing);
    go(existing, FEEDBACK_ISSUES);
    words.append(W.before, issue, W.between, existing, W.after);
    const parts = [head, x, words];
    if (id) {
      const idBox = make('div', 'cx-fb-id');
      const label = make('div', 'cx-fb-id-words');
      label.append(make('div', 'cx-fb-id-label', W.id), make('code', 'cx-fb-id-value', id));
      const cp = make('button', 'cx-fb-copy');
      cp.type = 'button';
      cp.title = W.copy;
      cp.setAttribute('aria-label', W.copy);
      cp.append(mark('cx-fb-ico', 'copy'));
      cp.addEventListener('click', () => {
        if (typeof copy === 'function') copy(id);
        else if (typeof navigator === 'object' && navigator.clipboard) Promise.resolve(navigator.clipboard.writeText(id)).catch(() => {});
        cp.replaceChildren(mark('cx-fb-ico', 'check'));
      });
      idBox.append(label, cp);
      parts.push(idBox);
    }
    const foot = make('div', 'cx-fb-foot');
    const dismiss = make('button', 'cx-fb-submit', W.dismiss);
    dismiss.type = 'button';
    dismiss.addEventListener('click', close);
    foot.append(dismiss);
    parts.push(foot);
    box.classList.add('cx-fb-done');
    box.setAttribute('aria-label', W.title);
    box.replaceChildren(...parts);
    dismiss.focus();
  }

  /* The conversation's options with Codex's persistent effort named as its composer names it. */
  function namedOptions(options) {
    return (Array.isArray(options) ? options : []).map((o) => (o && o.id === 'effort' && Array.isArray(o.values)
      ? { ...o, values: o.values.map((v) => (v && v.value === 'persistent' && (!v.name || v.name === v.value) ? { ...v, name: 'Persistent' } : v)) } : o));
  }

  /* The title of a retiring model's banner, as Codex's composer words it. */
  function upgradeTitle(u, now = Date.now()) {
    if (!u) return '';
    if (u.hasRetired || (u.retirementAt && u.retirementAt <= now)) return `${u.modelName} was retired`;
    if (u.retirementAt) return `${u.modelName} retires on ${new Date(u.retirementAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`;
    return `${u.modelName} is retiring`;
  }

  /* What a suggestion card says, as Codex's composer has it: its title is the tool's name; the button that opens where
     it is connected or installed says Connect, or Enable for one to switch on; once that is pressed, a suggestion to
     install says what to do next in place of the title (`after`), '' for one to enable. */
  function suggestionWords(sg) {
    const name = sg && sg.name ? sg.name : 'it';
    const enable = !!(sg && sg.action === 'enable');
    const after = enable ? '' : sg && sg.kind === 'plugin' ? `Click Continue when you're done installing the ${name} plugin` : `Click Continue when you're done connecting ${name}`;
    return { open: enable ? 'Enable' : 'Connect', after, title: name };
  }

  /* An address the page may open for a server that asks you to open a link: an https URL with nothing around it, else ''. */
  function httpsUrl(u) {
    const t = typeof u === 'string' ? u.trim() : '';
    return /^https:\/\/[^\s]+$/i.test(t) && t.length <= 4096 ? t : '';
  }

  /* The suggestion of Approve for me in Codex's words, without the sentence that points at the mode menu: its row has
     the button. */
  const NUDGE_KIND = 'autoReviewNudge';
  function nudgeText(t) {
    return String(t || '').replace(/\s*Approve for me is in the approval mode menu\.\s*$/, '').trim();
  }
  /* The link the suggestion's words end with, as Codex's card has it. */
  const NUDGE_LEARN = 'https://developers.openai.com/codex/concepts/sandboxing/auto-review';
  const NUDGE_LEARN_WORDS = 'Learn more.';
  /* How close to now a row's time is for the row to count as just come, rather than drawn again from the log. */
  const FRESH_MS = 10000;

  /* The row of a reply Codex holds back for a safety check, in Codex's words. Its Learn more goes where the safety
     banners' Learn more goes, from the same setting of Codex's panel. */
  const BUFFERING_KIND = 'model/safetyBuffering/updated';
  const BUFFERING_WORDS = Object.freeze({ title: 'Giving this request a little extra thought',
    text: "If you'd rather not wait, retry with a faster model. It may be less capable of handling complex requests.", learn: 'Learn more',
    retry: 'Retry', dismiss: 'Dismiss', thisTime: 'This time', never: 'Don’t show again' });
  const BUFFERING_LEARN = 'https://help.openai.com/en/articles/20001258-openai-daybreak-trusted-access-for-cyber-overview';
  /* Where the held reply's Dismiss menu stands in the window (`view`, its width and height), as Codex places its
     dropdown: 4px under the button `a` (its rect), their right edges together, 6px clear of the window's edges; over
     the button when it does not fit under it and there is more room over it. */
  const BUFFERING_MENU_GAP = 4;
  const BUFFERING_MENU_EDGE = 6;
  function bufferingMenuAt(a, width, height, view) {
    const under = a.bottom + BUFFERING_MENU_GAP;
    const roomUnder = view.height - BUFFERING_MENU_EDGE - under;
    const roomOver = a.top - BUFFERING_MENU_GAP - BUFFERING_MENU_EDGE;
    const side = height <= roomUnder || roomUnder >= roomOver ? 'bottom' : 'top';
    const top = side === 'bottom' ? under : a.top - BUFFERING_MENU_GAP - height;
    return { side,
      top: Math.round(Math.max(BUFFERING_MENU_EDGE, Math.min(top, view.height - BUFFERING_MENU_EDGE - height))),
      left: Math.round(Math.max(BUFFERING_MENU_EDGE, Math.min(a.right - width, view.width - BUFFERING_MENU_EDGE - width))) };
  }

  /* The turns Codex stops for a safety reason that its panel tells of in a banner over the message box, with the
     links of its words. Learn more of a precaution goes to the help article Codex's panel opens. A cybersecurity or
     biology one has × (Dismiss safety banner), which puts it away for that turn; a biology one has Codex's own title,
     with its straight apostrophe. */
  const STOP_BANNERS = Object.freeze({
    cyberPolicy: { icon: 'shield', links: { 'apply for Daybreak': 'https://chatgpt.com/cyber' },
      learn: 'https://help.openai.com/en/articles/20001258-openai-daybreak-trusted-access-for-cyber-overview', buttons: ['feedback', 'learn'], dismiss: true },
    bioPolicy: { icon: 'shield', title: "This content can't be shown",
      links: { 'blog post': 'https://openai.com/index/preparing-for-future-ai-capabilities-in-biology/', 'Model Spec': 'https://openai.com/index/introducing-the-model-spec/' },
      learn: 'https://help.openai.com/en/articles/20001326', buttons: ['feedback', 'learn'], dismiss: true },
    misalignmentPolicyViolation: { icon: 'comment-discussion', learn: 'https://help.openai.com/articles/20001509', inline: true, buttons: ['new'], closes: true },
    /* Codex's report that the account's conversations were flagged for cybersecurity risk again and again
       (src/engines/codex/approvals.js flaggedOf): Continue with GPT-5.6 Terra, which switches the conversation to that
       model while the model list has it, and × (Dismiss cybersecurity banner). It is no row of the log, and it stays
       past the user's next messages until it is dismissed or a later stop takes its place. */
    repeatedBlocks: { icon: 'shield', links: { 'Trusted Access for Cyber': 'https://chatgpt.com/cyber' }, buttons: ['terra'], dismiss: true,
      dismissLabel: 'Dismiss cybersecurity banner', lasting: true, owned: true },
  });
  /* The model Continue with GPT-5.6 Terra switches to, as Codex's panel names it. */
  const TERRA_MODEL = 'gpt-5.6-terra';
  const TERRA_WORDS = 'Continue with GPT-5.6 Terra';
  /* A Markdown link to a web page, as a stop's words from Codex may carry one. */
  const MD_LINK = /\[[^\]\n]+\]\(https:\/\/[^)\s]+\)/;

  /* Whether `it` is the row of Codex's safer suggestions for its turn while they are still being made
     (src/engines/codex/approvals.js recourseRow): it runs, and says it holds no suggestions yet. */
  function recourseMaking(it) {
    if (!it || it.kind !== 'other' || it.otherKind !== 'safetyRecourse' || it.state !== 'running') return false;
    let d = it.detail;
    try { d = typeof d === 'string' && d.trim() ? JSON.parse(d) : d; } catch (_) { d = null; }
    return !!(d && d.recourse && d.recourse.status === 'loading');
  }

  /* The banner the conversation shows now, as { kind, item }, or null: the latest of those stops and reports, a stop
     only while no message of the user's came after it. `items` are the log's items in order; one whose banner was
     dismissed (its id in `dismissed`) still ends a stop before it, though a dismissed report gives way to the stop it
     came after. A stop of a turn whose safer suggestions are still being made shows no banner, as Codex's panel holds
     its banner back until they are there or the turn ends without them. */
  function stopBanner(items, dismissed) {
    const gone = (it) => !!dismissed && dismissed.has(it.id);
    let out = null;
    let stop = null;
    const making = new Set();
    for (const it of Array.isArray(items) ? items : []) {
      if (!it) continue;
      if (recourseMaking(it)) making.add(it.turn);
      if (it.kind === 'user') {
        stop = null;
        if (out && !STOP_BANNERS[out.otherKind].lasting) out = null;
      } else if (it.kind === 'other' && STOP_BANNERS[it.otherKind]) {
        out = it;
        if (!STOP_BANNERS[it.otherKind].lasting) stop = it;
      }
    }
    if (out && gone(out)) out = STOP_BANNERS[out.otherKind].lasting && stop && stop !== out && !gone(stop) ? stop : null;
    if (out && !STOP_BANNERS[out.otherKind].lasting && out.turn != null && making.has(out.turn)) out = null;
    return out ? { kind: out.otherKind, item: out } : null;
  }

  /* Automatic review's rows of a turn (src/engines/codex/approvals.js reviewOf), folded into a line in front of the
     first of them as Codex's panel folds them into the turn's Worked for: by turn, { turn, before (the id of the first
     row), ids, denied (how many actions it denied), startAt, endAt (when the turn's rows began and last ended) }.
     `items` are the log's items in order. */
  const REVIEW_KIND = /^item\/autoApprovalReview\//;
  const DENIED_TITLE = /^(Command|File change) declined by auto-review\b|^Auto-review denied\b/;
  const isReview = (it) => !!it && it.kind === 'other' && REVIEW_KIND.test(String(it.otherKind || ''));
  function reviewFolds(items) {
    const out = new Map();
    const span = new Map();
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || it.turn == null) continue;
      const t = span.get(it.turn) || { startAt: Infinity, endAt: 0 };
      if (it.at) t.startAt = Math.min(t.startAt, it.at);
      t.endAt = Math.max(t.endAt, it.doneAt || it.at || 0);
      span.set(it.turn, t);
      if (!isReview(it)) continue;
      let f = out.get(it.turn);
      if (!f) { f = { turn: it.turn, before: it.id, ids: [], denied: 0 }; out.set(it.turn, f); }
      f.ids.push(it.id);
      if (it.state === 'error' && DENIED_TITLE.test(String(it.title || ''))) f.denied += 1;
    }
    for (const [turn, f] of out) {
      const t = span.get(turn);
      f.startAt = Number.isFinite(t.startAt) ? t.startAt : 0;
      f.endAt = t.endAt;
    }
    return out;
  }
  /* What a fold's line says, as Codex's panel words it: Working for while its turn runs, Worked for once it is over,
     and how many actions automatic review denied, with the line's tooltip. `secs` writes a span of milliseconds. */
  function foldWords(f, running, now, secs) {
    const n = f.denied;
    const time = f.startAt ? secs(Math.max(0, (running ? now : f.endAt) - f.startAt)) : '';
    return {
      label: time ? `${running ? 'Working' : 'Worked'} for ${time}` : running ? 'Working' : 'Worked',
      denied: n ? `${n} denied action${n === 1 ? '' : 's'}` : '',
      tip: !n ? '' : n === 1 ? 'Auto-review denied 1 action. View the action and why it was denied.'
        : `Auto-review denied ${n} actions. View the actions and why they were denied.`,
    };
  }
  /* The icon before how many actions automatic review denied, Codex's own: a shield with a prompt in it, 16px. */
  const DENIED_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M10.7625 7.975c0.2875 0 0.525 0.2375 0.525 0.525 0 0.2875-0.2375 0.525-0.525 0.525h-2.0625c-0.2875 0-0.525-0.2375-0.525-0.525 0-0.2875 0.2375-0.525 0.525-0.525h2.0625z" fill="currentColor"/> <path d="M5.025 5.4625c0.2125-0.2 0.5375-0.2 0.75 0l1.2125 1.2125c0.2625 0.275 0.2625 0.7125 0 0.975l-1.2125 1.225c-0.2125 0.2-0.5375 0.2-0.75 0-0.2-0.2125-0.2-0.5375 0-0.75l0.9625-0.9625-0.9625-0.9625c-0.2-0.2-0.2-0.5375 0-0.7375z" fill="currentColor"/> <path fill-rule="evenodd" clip-rule="evenodd" d="M7.25 1.1375c0.475-0.2125 1.025-0.2125 1.5 0l3.9875 1.75c0.675 0.2875 1.1125 0.9625 1.1125 1.7v3.8c0 1.8-0.625 3.2-1.65 4.275-1 1.075-2.3625 1.8-3.8 2.3l0 0c-0.25 0.0875-0.5375 0.075-0.7875-0.0125-1.4375-0.5-2.8-1.2125-3.8125-2.275-1.0125-1.0875-1.65-2.4875-1.65-4.2875v-3.8c0-0.7375 0.4375-1.4125 1.1125-1.7l3.9875-1.75zM8.325 2.1c-0.2-0.1-0.4375-0.1-0.65 0l-4 1.75c-0.2875 0.125-0.475 0.4125-0.475 0.7375v3.8c0 1.525 0.525 2.675 1.3625 3.5625 0.75 0.7875 1.75 1.375 2.9 1.825l0.5 0.1875 0 0c0.0375 0.0125 0.075 0.0125 0.1 0 1.3375-0.4625 2.525-1.1125 3.375-2.0125 0.8375-0.8875 1.3625-2.0375 1.3625-3.5625v-3.8c0-0.325-0.1875-0.6125-0.475-0.75l-4-1.7375z" fill="currentColor"/></svg>';

  /* The agent map's section of the commands Codex still runs after their turn, as Codex's overview panel names it. */
  const TERMINALS_NOTE = 'The commands Codex still runs after their turn. Stop all background terminals, on a card, stops every one of them; '
    + 'Stop stops that one. Click one to show it in the conversation.';
  /* What the page says when they could not all be stopped, as Codex's panel says it. */
  const STOP_ALL_FAILED = 'Unable to stop background terminals';

  /* What /approve's list says above the denied actions, in Codex's words. */
  const APPROVE_WORDS = 'Select an auto-review denial to approve one retry. The retry will still go through auto-review.';
  /* What a row of it says under an action automatic review gave no reason for, in Codex's words. */
  const NO_RATIONALE = 'Auto-review did not include a rationale';
  /* The start of the id of each row of /approve's list, the row's place in it after it. */
  const APPROVE_ROW_ID = 'cx-approve-row-';
  /* The hover of denied action `it`'s row, which cuts the action and its reason to a line each: the whole action over
     the whole reason, as the page's other words cut to a line have theirs whole in their hover. */
  const approveTip = (it) => `${(it && it.action) || 'Action'}\n${(it && it.rationale) || NO_RATIONALE}`;

  /* The banner of Codex's Windows sandbox setup, in the words of Codex's page (its codex.windowsSandboxBanner ones). */
  const WIN_SANDBOX_WORDS = Object.freeze({
    title: 'Finish Windows setup to continue', detail: 'Finish setup before creating files, editing code, or taking actions', setup: 'Continue',
    pending: 'Finishing Windows setup', pendingDetail: 'ChatGPT is creating a sandbox needed to run on your computer. This can take a few minutes',
    failed: 'Windows setup didn’t finish', retry: 'Retry setup', backup: 'Continue without administrator access',
    success: 'Windows setup is complete', successDetail: 'ChatGPT can now create files, edit code, and take actions', dismiss: 'Dismiss Windows setup status',
    checkFailed: 'Couldn’t check Windows setup', checkFailedDetail: 'Try again to continue Windows setup', tryAgain: 'Try again',
    updateUnavailable: 'Sandbox update unavailable', updateUnavailableDetail: 'You can keep chatting, but ChatGPT can’t create files, edit code, or take actions',
  });
  /* Why a setup did not finish, by the first part of its error code, as Codex's page says it. */
  const WIN_SANDBOX_ERRORS = Object.freeze({ config_load: 'Failed to load config', uac_canceled: 'Approval was canceled', helper_launch: 'Failed to start setup',
    helper_failed: 'Setup could not complete', setup_timeout: 'Setup timed out', config_write: 'Failed to write config' });
  /* The title of the dialog a message kept back is said in, as for any other the page does not send. */
  const UNSENT_TITLE = 'Unable to send message';

  /*
   * What the banner shows for the engine's view `v` (src/engines/codex/windows-sandbox.js viewOf()), as Codex's page
   * draws its card: { mark, title, detail, action, spinner, dismiss } or null for no banner. `mark` is the card's icon:
   * 'windows' (Windows's logo), 'success' or 'error'; `action` { label, type } the button and the message it posts;
   * `spinner` while the setup runs; `dismiss` the × of a finished setup.
   */
  function winSandboxWords(v) {
    if (!v || typeof v !== 'object' || !v.show) return null;
    const W = WIN_SANDBOX_WORDS;
    if (v.readinessError || v.requirementsError) {
      return { mark: 'error', title: W.checkFailed, detail: W.checkFailedDetail, action: { label: W.tryAgain, type: 'codexWinSandboxRetry' }, spinner: false, dismiss: false };
    }
    if (v.updateUnavailable) return { mark: 'error', title: W.updateUnavailable, detail: W.updateUnavailableDetail, action: null, spinner: false, dismiss: false };
    const success = !!v.success && !v.pending;
    const pending = !success && !!v.pending;
    const retry = !!v.retry;
    const failedWhy = () => WIN_SANDBOX_ERRORS[String(v.errorCode || 'setup_failed').split(':', 1)[0]] || 'Setup stopped';
    return {
      mark: success ? 'success' : retry ? 'error' : 'windows',
      title: success ? W.success : pending ? W.pending : retry ? W.failed : W.title,
      detail: pending ? W.pendingDetail : success ? W.successDetail : retry ? failedWhy() : v.requirement === 'update' ? '' : W.detail,
      action: success || pending ? null : { label: v.backup ? W.backup : retry ? W.retry : W.setup, type: 'codexWinSandboxSetup' },
      spinner: pending,
      dismiss: success,
    };
  }

  /* The Chat memories box of /memories, in Codex's words for a conversation that has started. */
  const MEMORY_WORDS = Object.freeze({ title: 'Chat memories', subtitle: 'These switches apply to the current chat',
    subtitleNew: 'These switches apply to the chat started from this composer', use: 'Use memories',
    useDesc: "Let ChatGPT bring existing memories into this chat's context", useStarted: 'Cannot be changed after conversation has started',
    generate: 'Generate memories', generateDesc: 'Allow ChatGPT to use this chat when creating new memories later', done: 'Done' });

  /* ---------- the page part ---------- */

  /*
   * deps: { api (the webview's), input, dock, form, el(tag, cls, text), icon(name), matchName(lead, name, query),
   * showNote(text), images() (whether the conversation takes images), attachImages(), refresh(kind) (draws the open
   * menu of that kind again), RailOver (rail-over.js; the page's own by default) }.
   */
  function create(deps) {
    const { api, el, icon } = deps;
    /* Keeps the rail clear of the Approve for me suggestion, which waits in the message box's place as a request there
       does (rail-over.js counts it as one). */
    const RO = deps.RailOver || (typeof self !== 'undefined' ? self.RailOver : null);
    const railOver = RO && typeof RO.create === 'function' ? RO.create() : null;
    /* The Undo on the card of a turn's edits (codex-undo.js). */
    const undo = typeof self !== 'undefined' && self.CodexUndo ? self.CodexUndo.create(deps) : null;
    /* The prompt to reconnect an MCP server whose sign-in expired (codex-mcp-reauth.js). */
    const reauth = typeof self !== 'undefined' && self.CodexMcpReauth ? self.CodexMcpReauth.create(deps) : null;
    /* The conversation's sub-agents, for the "@" menu's Agents and the background agents panel (codex-agents.js). */
    const agentsPart = typeof self !== 'undefined' && self.CodexAgents ? self.CodexAgents.create(deps) : null;
    /* Review hooks in the message box's tools (codex-hooks.js). */
    const hooks = typeof self !== 'undefined' && self.CodexHooks ? self.CodexHooks.create(deps) : null;
    /* The model's questions in a reply, answered in a card over the message box (codex-ask.js). */
    const askPart = typeof self !== 'undefined' && self.CodexAsk ? self.CodexAsk.create(deps) : null;
    let skills = null;
    let skillsError = '';
    let skillsSeq = 0;
    let skillsAsked = 0;
    let apps = null;
    let plugins = null;
    let pluginsSeq = 0;
    let pluginsAsked = 0;
    let picked = [];
    /* /approve's list while it is open, and the rows it was last drawn with. */
    let approveMenu = null;
    let approveRows = [];
    /* The keyboard stays in the message box as Up and Down move the light through /approve's list, so the box names the
       lit row to a screen reader (aria-activedescendant, with the list as aria-controls), which then reads the row
       whole, though the row cuts its words to a line. The names go once no row of the list is left under that id (the
       list closed or another drawn in its place, chat.js's #menu or `deps.list`), and only names of this list's: another
       list over the box names its own rows. */
    const listEl = deps.list || (typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('menu') : null);
    let listWatch = null;
    const litId = () => (deps.input && typeof deps.input.getAttribute === 'function' ? String(deps.input.getAttribute('aria-activedescendant') || '') : '');
    function forgetLit() {
      const input = deps.input;
      if (listWatch) { listWatch.disconnect(); listWatch = null; }
      if (!litId().startsWith(APPROVE_ROW_ID)) return;
      input.removeAttribute('aria-activedescendant');
      if (input.getAttribute('aria-controls') === 'menu') input.removeAttribute('aria-controls');
    }
    function nameLit(row) {
      const input = deps.input;
      if (!row || !input || typeof input.setAttribute !== 'function') { forgetLit(); return; }
      if (input.getAttribute('aria-controls') !== 'menu') input.setAttribute('aria-controls', 'menu');
      if (litId() !== row.id) input.setAttribute('aria-activedescendant', row.id);
      if (listWatch || !listEl || typeof MutationObserver !== 'function') return;
      listWatch = new MutationObserver(() => {
        const id = litId();
        if (!id.startsWith(APPROVE_ROW_ID)) { forgetLit(); return; }
        if (listEl.hidden || !listEl.querySelector(`[id="${id}"]`)) forgetLit();
      });
      listWatch.observe(listEl, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    }

    const askSkills = () => {
      if (skillsAsked && skillsAsked === skillsSeq) return;
      skillsAsked = ++skillsSeq;
      api.postMessage({ type: 'codexSkills', seq: skillsSeq });
    };
    /* Try again under "Couldn’t load skills.": the list is asked for once more. */
    const retrySkills = () => {
      skills = null;
      skillsError = '';
      skillsAsked = 0;
      askSkills();
      deps.refresh('skill');
    };
    const askPlugins = () => {
      if (pluginsAsked && pluginsAsked === pluginsSeq) return;
      pluginsAsked = ++pluginsSeq;
      api.postMessage({ type: 'codexPlugins', seq: pluginsSeq });
    };

    /* ---- the `$` and "+" menus ---- */

    /* The `$` list: the skills, then the apps Codex can use, that answer the words after the `$`. */
    function skillMenu(token) {
      if (skills === null) askSkills();
      const items = [...filterSkills(skills || [], token.query).map((s) => ({ kind: 'skill', ...s })), ...appItems(apps || [], token.query)];
      return { items, loading: skills === null, error: skills === null ? '' : skillsError };
    }
    const adds = () => (typeof deps.adds === 'function' ? deps.adds() : null);
    function plusMenu() {
      if (plugins === null) askPlugins();
      return { items: plusItems({ images: deps.images(), plugins: plugins || [], adds: adds() }), loading: plugins === null };
    }
    /* The "@" menu's rows for `query`, with the files found for it (null while they are looked for), the conversation's
       agents and, once words follow the @, its skills. */
    function atMenuItems(query, files) {
      if (plugins === null) askPlugins();
      if (String(query || '').trim() && skills === null) askSkills();
      return atItems(plusItems({ images: deps.images(), plugins: plugins || [], adds: adds() }), query, files,
        { agents: agentsPart ? agentsPart.list() : [], skills: skills || [] });
    }

    /* The rows of an open `$`, "+", /approve or Persistent mode menu ({ kind, items, index, token, loading, error }),
       drawn as chat.js draws its own: a row per item, the group names of the "+" menu above their rows, /approve's words
       above its denied actions, each with why it was denied, as Codex's composer lists them; while one is being
       approved, it says so and every row waits. Persistent mode's lists the models that take its effort by name. */
    function rows(menu) {
      const out = [];
      if (menu.kind === 'approve') {
        out.push(el('div', 'cx-menu-note', APPROVE_WORDS));
        let lit = null;
        menu.items.forEach((it, i) => {
          const busy = !!menu.recording;
          const row = el('div', `menu-item approve${i === menu.index ? ' active' : ''}${busy ? ' disabled' : ''}`);
          row.dataset.index = String(i);
          row.id = `${APPROVE_ROW_ID}${i}`;
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', i === menu.index ? 'true' : 'false');
          if (busy) row.setAttribute('aria-disabled', 'true');
          row.title = approveTip(it);
          row.append(el('span', 'menu-name', it.action || 'Action'),
            el('span', 'menu-desc', menu.recording === it.reviewId ? 'Recording approval…' : it.rationale || NO_RATIONALE));
          if (i === menu.index) lit = row;
          out.push(row);
        });
        approveRows = out;
        nameLit(lit);
        return out;
      }
      forgetLit();
      if (menu.kind === 'persistent') {
        menu.items.forEach((it, i) => {
          const row = el('div', `menu-item plus${i === menu.index ? ' active' : ''}`);
          row.dataset.index = String(i);
          row.setAttribute('role', 'option');
          row.append(el('span', 'menu-name', it.name || it.model));
          out.push(row);
        });
        return out;
      }
      const q = menu.kind === 'skill' || menu.kind === 'at' ? menu.token.query : '';
      const grouped = menu.kind === 'plus' || menu.kind === 'at';
      /* While the skills are read, the "@" menu's Skills section says so, before Files. */
      const skillsWait = menu.kind === 'at' && !!String(q || '').trim() && skills === null;
      let waitShown = false;
      const showWait = () => { if (skillsWait && !waitShown) { waitShown = true; out.push(el('div', 'model-group-label', 'Skills'), el('div', 'menu-empty', 'Loading skills…')); } };
      menu.items.forEach((it, i) => {
        if (it.group === 'Files') showWait();
        if (grouped && (i === 0 || it.group !== menu.items[i - 1].group)) out.push(el('div', 'model-group-label', it.group));
        const row = el('div', `menu-item ${menu.kind === 'skill' ? 'skill' : 'plus'}${i === menu.index ? ' active' : ''}${it.hint ? ' cx-menu-hint' : ''}`);
        row.dataset.index = String(i);
        row.setAttribute('role', 'option');
        if (it.file) row.append(icon(it.folder ? 'folder' : 'file'), deps.matchName('', it.name, q), el('span', 'menu-desc', it.rel === it.name ? '' : it.rel));
        else if (menu.kind === 'skill') {
          row.append(icon(it.kind === 'app' ? 'plug' : 'package'), deps.matchName('', it.title || it.name, q), el('span', 'menu-desc', it.description || ''), el('span', 'menu-source', it.source || ''));
          row.title = `$${it.mention.name}${it.description ? `\n${it.description}` : ''}`;
        } else if (it.kind === 'agent') {
          row.append(agentsPart ? agentsPart.mark(it.agent.id) : icon('hubot'), deps.matchName('', it.name, q), el('span', 'menu-desc', it.description || ''));
        } else if (it.kind === 'skill') {
          /* A skill in the "@" menu is named and described, without where it comes from. */
          row.append(icon('package'), deps.matchName('', it.title || it.name, q), el('span', 'menu-desc', it.description || ''));
          row.title = `$${it.mention.name}`;
        } else if (it.hint) row.append(el('span', 'menu-name', it.name));
        else {
          let mark = icon(it.icon || 'add');
          if (it.iconImage) {
            mark = el('img', 'cx-plugin-icon');
            mark.setAttribute('src', it.iconImage);
            mark.setAttribute('alt', '');
          }
          row.append(mark, deps.matchName('', it.name, menu.kind === 'at' ? q : ''), el('span', 'menu-desc', it.description || ''));
        }
        out.push(row);
      });
      showWait();
      if (menu.kind === 'at' && !menu.items.some((it) => it.file)) {
        const hint = filesHint(menu.token.query, menu.loading, menu.error);
        if (hint) out.push(el('div', 'model-group-label', 'Files'), el('div', 'menu-empty cx-menu-hint', hint));
      }
      /* Nothing at all answers the words: the menu says so, as Codex's says it. */
      if (menu.kind === 'at' && !out.length) out.push(el('div', 'menu-empty', 'No results'));
      if (menu.kind === 'plus' && menu.loading) {
        out.push(el('div', 'model-group-label', 'Plugins'), el('div', 'menu-empty', 'Loading plugins…'));
      }
      if (menu.kind === 'skill' && !menu.items.length) {
        if (menu.loading) out.push(el('div', 'menu-empty', SKILL_WORDS.loading));
        else if (menu.error) {
          const box = el('div', 'menu-empty cx-menu-failed');
          const again = el('button', 'cx-text-btn cx-menu-retry', SKILL_WORDS.retry);
          again.type = 'button';
          /* The message box keeps the focus, and the list stays where it is. */
          again.addEventListener('mousedown', (e) => { if (e && e.preventDefault) e.preventDefault(); });
          again.addEventListener('click', () => retrySkills());
          box.append(el('span', '', SKILL_WORDS.failed), ' ', again);
          out.push(box);
        } else out.push(el('div', 'menu-empty', SKILL_WORDS.none));
      }
      return out;
    }

    /* Picks item `it` of an open menu: the text and caret to put in the box, or null when the item did its own thing. */
    function accept(menu, it, text) {
      /* A pick in /approve's list leaves it open, as Codex's does, until Codex has answered (codexApproveDone): chat.js
         closes the list once a pick is made, so it is drawn again at once. */
      if (menu.kind === 'approve') {
        if (!menu.recording && it && it.reviewId) {
          menu.recording = it.reviewId;
          api.postMessage({ type: 'codexApproveDenied', reviewId: it.reviewId });
        }
        approveMenu = menu;
        Promise.resolve().then(() => { if (approveMenu === menu && typeof deps.openMenu === 'function') deps.openMenu(menu); });
        return null;
      }
      if (menu.kind === 'persistent') {
        if (it && it.model) api.postMessage({ type: 'codexUsePersistent', model: it.model });
        return null;
      }
      /* A file found by the "@" menu goes in as chat.js puts one, @<path>, a folder as @<folder>/, and is picked there. */
      if (it.file) {
        const token = it.folder ? `@${it.rel}/` : `@${it.rel}`;
        if (typeof deps.pickFile === 'function') deps.pickFile({ path: it.path, rel: it.rel, name: it.name, ...(it.folder ? { token, folder: true } : {}) });
        return insertAt(text, menu.token, token);
      }
      /* From the "@" menu an action takes the @ and the words after it out of the box. */
      const bare = menu.kind === 'at' && menu.token
        ? { text: text.slice(0, menu.token.start) + text.slice(menu.token.end).replace(/^ /, ''), caret: menu.token.start } : null;
      if (it.kind === 'action') {
        /* Files in the "+" menu: an @ at the caret, whose menu then searches the words typed after it. */
        if (it.id === 'search') {
          const at = menu.token ? menu.token.start : text.length;
          const head = text.slice(0, at);
          const lead = head && !/\s$/.test(head) ? ' ' : '';
          setTimeout(() => deps.input.dispatchEvent(new Event('input')), 0);
          return { text: `${head}${lead}@${text.slice(menu.token ? menu.token.end : at)}`, caret: at + lead.length + 1 };
        }
        if (it.id === 'images') deps.attachImages();
        else if (it.id === 'files' && typeof deps.pickFiles === 'function') deps.pickFiles();
        else if (it.id === 'goal' && typeof deps.setGoal === 'function') deps.setGoal();
        else if (it.id === 'plan' && typeof deps.togglePlan === 'function') deps.togglePlan();
        else if (it.id === 'sketch' && typeof deps.openSketch === 'function') deps.openSketch();
        return bare;
      }
      /* An agent goes in as @<its name>, as Codex's composer tags it. */
      if (it.kind === 'agent' && it.agent) {
        if (agentsPart) agentsPart.tagged(it.agent);
        return insertAt(text, menu.token, `@${it.agent.name}`);
      }
      if (menu.kind === 'at' && it.mention) {
        const m = it.mention;
        if (!picked.some((x) => x.kind === m.kind && x.path === m.path)) picked.push({ kind: m.kind, name: m.name, path: m.path });
        return insertAt(text, menu.token, tokenOf(m));
      }
      const m = it.mention;
      if (!m) return null;
      if (!picked.some((x) => x.kind === m.kind && x.path === m.path)) picked.push({ kind: m.kind, name: m.name, path: m.path });
      return insertAt(text, menu.token, tokenOf(m));
    }

    /* ---- the banner of a retiring model ---- */

    /* Laid out as Codex's composer lays out its banners (codex-composer.css): in a row where the banner is 434 pixels
       wide or more, the icon, the words, Switch now and dismiss; in a narrower one, as in the sidebar, the icon over the
       words, Switch now across the banner's width under them and dismiss in its top right corner. The wrapper is the
       container the width is measured on. Its icon is the warning one, in the warning colour, as Codex's for a model
       from its catalog. The × and Switch now are kept by the host for every conversation (codexUpgradeDecided), which
       sends no banner for that pair of models again. */
    let banner = null;
    function showUpgrade(u) {
      if (banner) banner.remove();
      banner = null;
      if (!u) return;
      const decide = () => api.postMessage({ type: 'codexUpgradeDecided', model: u.model, replacement: u.replacement.model });
      const wrap = el('div', 'cx-upgrade-wrap');
      const box = el('div', 'cx-upgrade');
      box.setAttribute('role', 'status');
      const body = el('div', 'cx-upgrade-body');
      const visual = el('div', 'cx-upgrade-visual');
      visual.append(icon('warning'));
      const text = el('div', 'cx-upgrade-text');
      text.append(el('div', 'cx-upgrade-title', upgradeTitle(u)), el('div', 'cx-upgrade-desc', `This conversation will automatically switch to ${u.replacement.displayName}`));
      body.append(visual, text);
      const acts = el('div', 'cx-upgrade-acts');
      const now = el('button', 'primary', 'Switch now');
      now.type = 'button';
      now.addEventListener('click', () => { api.postMessage({ type: 'setModel', id: `codex/${u.replacement.model}` }); decide(); });
      acts.append(now);
      const x = el('button', 'cx-icon-btn cx-upgrade-x');
      x.type = 'button';
      x.title = 'Dismiss';
      x.setAttribute('aria-label', 'Dismiss model upgrade banner');
      x.append(icon('close'));
      x.addEventListener('click', () => { decide(); showUpgrade(null); });
      box.append(body, acts, x);
      wrap.append(box);
      deps.dock.insertBefore(wrap, overBox());
      banner = wrap;
    }

    /* ---- the usage banner Codex's backend gives ---- */

    /* As Codex's composer draws a rateLimitUpsell over the message box: its usage icon, its title and words ({time}
       written as the limit's reset, as Codex writes it there), the links of its words, its buttons (a link's opens it
       in the browser, New chat starts one; the ones that need ChatGPT's own pages open their address when the backend
       gives one), and × (Dismiss usage banner) when it may be dismissed, which puts away what the host's `dismissal`
       names: with the backend's policy that banner for its scope, else that kind of banner for the reset it names. */
    let upsellBox = null;
    const upsellGone = () => { const st = api.getState() || {}; return Array.isArray(st.cxUpsellDismissed) ? st.cxUpsellDismissed.filter((d) => d && typeof d.key === 'string') : []; };
    const upsellDismissed = (d) => !!d && upsellGone().some((g) => g.key === d.key && upsellSameReset(g.resetAt, d.resetAt));
    function withLinks(text) {
      const out = [];
      const re = /\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g;
      let at = 0;
      let m;
      while ((m = re.exec(text))) { out.push(text.slice(at, m.index), link(m[1], m[2])); at = m.index + m[0].length; }
      out.push(text.slice(at));
      return out.filter((x) => x !== '');
    }
    function showUpsell(u) {
      if (upsellBox) upsellBox.remove();
      upsellBox = null;
      if (!u || upsellDismissed(u.dismissal)) return;
      const when = u.resetAt ? upsellTime(u.resetAt, typeof deps.now === 'function' ? deps.now() : Date.now()) : '';
      const fill = (t) => (when ? String(t || '').split('{time}').join(when) : String(t || ''));
      const box = el('div', 'cx-upsell');
      box.setAttribute('role', 'status');
      const words = el('div', 'cx-upsell-words');
      if (u.title) words.append(el('div', 'cx-upsell-title', fill(u.title)));
      const desc = el('div', 'cx-upsell-desc');
      desc.append(...withLinks(u.markdown ? u.markdown : fill(u.description)));
      words.append(desc);
      const inline = new Set();
      if (u.markdown) for (const m of u.markdown.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)) inline.add(m[1]);
      const acts = el('div', 'cx-upsell-acts');
      const ctas = u.ctas.filter((c) => !(c.url && inline.has(c.url)) && (c.action === 'new_chat' || c.url));
      const primary = ctas.findIndex((c) => c.action !== 'new_chat');
      ctas.forEach((c, i) => {
        const b = el('button', i === primary ? 'primary' : 'secondary', c.label);
        b.type = 'button';
        b.addEventListener('click', () => {
          if (c.action === 'new_chat') api.postMessage({ type: 'pageCommand', name: 'new' });
          else api.postMessage({ type: 'openLink', href: c.url });
        });
        acts.append(b);
      });
      if (u.dismissible && u.dismissal && typeof u.dismissal.key === 'string') {
        const x = el('button', 'cx-icon-btn cx-upsell-x');
        x.type = 'button';
        x.title = 'Dismiss';
        x.setAttribute('aria-label', 'Dismiss usage banner');
        x.append(icon('close'));
        x.addEventListener('click', () => {
          const st = api.getState() || {};
          api.setState({ ...st, cxUpsellDismissed: [...upsellGone(), { key: u.dismissal.key, resetAt: u.dismissal.resetAt ?? null }].slice(-20) });
          showUpsell(null);
        });
        acts.append(x);
      }
      box.append(icon('dashboard'), words, acts);
      deps.dock.insertBefore(box, overBox());
      upsellBox = box;
      /* The model provider's spend banner goes before it, as on Codex's composer. */
      if (spendBox) box.hidden = true;
    }

    /* ---- the banner of the model provider's monthly spend ---- */

    /* As Codex's composer draws its gateway banner over the message box, in the usage banner's layout: at 70% and 85%
       of a finite limit (the host's 'codexSpend' { kind: 'warning' }) the usage icon, "You’re approaching the
       <provider> spending limit", how much was used and when the limit resets, and Dismiss, which the host keeps for
       that limit and billing period until the next threshold; once the provider says the limit is reached (kind
       'reached'), "<provider> spending limit reached", when sending can go on, and Check again, which has the host read
       the spend anew. While it shows, the backend's usage banner waits behind it. */
    let spendBox = null;
    const SPEND_WORDS = Object.freeze({
      warning: (b) => `You\u2019re approaching the ${b.name} spending limit`,
      warningDetail: (b, when) => `You\u2019ve used at least ${b.threshold}% of your monthly limit.${when ? ` It resets on ${when}.` : ''}`,
      reached: (b) => `${b.name} spending limit reached`,
      reachedDetail: (when) => `You can send again when the limit resets${when ? ` on ${when}` : ''}, or ask your administrator to raise it.`,
      dismiss: 'Dismiss',
      check: 'Check again',
    });
    function showSpend(b) {
      if (spendBox) spendBox.remove();
      spendBox = null;
      if (upsellBox) upsellBox.hidden = false;
      const reached = !!b && b.kind === 'reached';
      if (!b || (!reached && (b.kind !== 'warning' || !b.key))) return;
      const name = String(b.name || 'model provider');
      const when = spendWhen(b.resetsAt);
      const box = el('div', `cx-upsell cx-spend${reached ? ' reached' : ''}`);
      box.setAttribute('role', 'status');
      const words = el('div', 'cx-upsell-words');
      words.append(el('div', 'cx-upsell-title', reached ? SPEND_WORDS.reached({ name }) : SPEND_WORDS.warning({ name })),
        el('div', 'cx-upsell-desc', reached ? SPEND_WORDS.reachedDetail(when) : SPEND_WORDS.warningDetail(b, when)));
      const acts = el('div', 'cx-upsell-acts');
      const act = el('button', 'secondary', reached ? SPEND_WORDS.check : SPEND_WORDS.dismiss);
      act.type = 'button';
      act.addEventListener('click', () => {
        if (reached) { api.postMessage({ type: 'codexSpendRead', fresh: true }); return; }
        api.postMessage({ type: 'codexSpendDismiss', key: b.key, threshold: b.threshold });
        showSpend(null);
      });
      acts.append(act);
      if (!reached) box.append(icon('dashboard'));
      box.append(words, acts);
      deps.dock.insertBefore(box, overBox());
      spendBox = box;
      if (upsellBox) upsellBox.hidden = true;
    }
    /* As Codex's page reads the spend again whenever its window gets the focus. */
    if (typeof window === 'object' && window && typeof window.addEventListener === 'function') window.addEventListener('focus', () => api.postMessage({ type: 'codexSpendRead' }));

    /* ---- waiting for the work plan plugin ---- */

    /* Once the line goes the hooks are read again: the plugin may have been installed meanwhile and its hooks left
       untrusted. */
    const CHECKING_WORDS = 'Waiting for the work plan plugin to be set up in Codex';
    let trustWaitLine = null;
    function showTrustWait(checking) {
      if (checking !== true) {
        if (!trustWaitLine) return;
        trustWaitLine.remove();
        trustWaitLine = null;
        api.postMessage({ type: 'codexHooksRead' });
        return;
      }
      if (!trustWaitLine) {
        trustWaitLine = el('div', 'cx-trust-wait checking');
        trustWaitLine.setAttribute('role', 'status');
        trustWaitLine.setAttribute('aria-live', 'polite');
      }
      trustWaitLine.textContent = CHECKING_WORDS;
      deps.dock.insertBefore(trustWaitLine, overBox());
    }

    /* ---- the ask to trust the work plan hooks ---- */

    /* The host asks every Codex page of the window to trust the work plan hooks ('codexTrustAsk') when a turn is about
       to run them, and sends null once it no longer needs to. Nothing takes the focus from the message box: the message
       has gone already, and the ask may come up while the user types the next one. */
    const TRUST_ASK_WORDS = Object.freeze({ show: 'Show the hooks', later: 'Not now', trust: 'Trust them' });
    let trustAskBox = null;
    function showTrustAsk(a) {
      const title = a && typeof a.title === 'string' ? a.title.trim().slice(0, 300) : '';
      if (!title) {
        if (!trustAskBox) return;
        trustAskBox.remove();
        trustAskBox = null;
        api.postMessage({ type: 'codexHooksRead' });
        return;
      }
      const busy = a.busy === true;
      const answer = (pick) => () => { if (!busy) api.postMessage({ type: 'codexTrustAnswer', pick }); };
      const wrap = el('div', 'cx-trust-ask-wrap');
      const box = el('div', `cx-trust-ask${busy ? ' busy' : ''}`);
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      const visual = el('div', 'cx-trust-ask-visual');
      visual.append(icon('shield'));
      const words = el('div', 'cx-trust-ask-words');
      words.append(el('div', 'cx-trust-ask-title', title));
      const detail = typeof a.detail === 'string' ? a.detail.trim().slice(0, 600) : '';
      const desc = el('div', 'cx-trust-ask-desc', detail);
      const show = el('button', 'cx-trust-ask-show', TRUST_ASK_WORDS.show);
      show.type = 'button';
      show.disabled = busy;
      show.addEventListener('click', answer('show'));
      if (detail) desc.append(' ');
      desc.append(show);
      words.append(desc);
      const acts = el('div', 'cx-trust-ask-acts');
      const later = el('button', 'secondary cx-trust-ask-later', TRUST_ASK_WORDS.later);
      const trust = el('button', 'primary cx-trust-ask-trust', TRUST_ASK_WORDS.trust);
      for (const [b, pick] of [[later, 'later'], [trust, 'trust']]) {
        b.type = 'button';
        b.disabled = busy;
        b.addEventListener('click', answer(pick));
        acts.append(b);
      }
      box.append(visual, words, acts);
      wrap.append(box);
      if (trustAskBox) trustAskBox.replaceWith(wrap);
      else deps.dock.insertBefore(wrap, overBox());
      trustAskBox = wrap;
    }

    /* ---- the banner of Codex's Windows sandbox setup ---- */

    /* Over the message box, as Codex's page draws its card (winSandboxWords): its icon, its title and words, and its
       button, the spinner while the setup runs, or × once it finished. In a row while the banner is 434 pixels wide or
       more; in a narrower one, as in the sidebar, the button goes under the words. While the engine says a message is
       kept back (its `block`), the page does not send it and says why in its dialog (refuse()). */
    let winView = null;
    let winBox = null;
    function winMark(mark) {
      if (mark === 'success') return icon('pass-filled');
      if (mark === 'error') return icon('error');
      const logo = el('span', 'cx-win-logo');
      logo.setAttribute('aria-hidden', 'true');
      for (const k of ['a', 'b', 'c', 'd']) logo.append(el('span', `cx-win-logo-${k}`));
      return logo;
    }
    function showWinSandbox(v) {
      winView = v && typeof v === 'object' ? v : null;
      if (winBox) winBox.remove();
      winBox = null;
      const w = winSandboxWords(winView);
      if (!w) return;
      const wrap = el('div', 'cx-winsandbox-wrap');
      const box = el('div', `cx-winsandbox cx-winsandbox-${w.mark}`);
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      const visual = el('div', 'cx-winsandbox-visual');
      visual.append(winMark(w.mark));
      const words = el('div', 'cx-winsandbox-words');
      words.append(el('div', 'cx-winsandbox-title', w.title));
      if (w.detail) words.append(el('div', 'cx-winsandbox-desc', w.detail));
      const acts = el('div', 'cx-winsandbox-acts');
      if (w.spinner) {
        const spin = icon('loading');
        spin.classList.add('codicon-modifier-spin', 'cx-winsandbox-spin');
        spin.setAttribute('aria-hidden', 'true');
        acts.append(spin);
      } else if (w.dismiss) {
        const x = el('button', 'cx-icon-btn cx-winsandbox-x');
        x.type = 'button';
        x.title = 'Dismiss';
        x.setAttribute('aria-label', WIN_SANDBOX_WORDS.dismiss);
        x.append(icon('close'));
        x.addEventListener('click', () => api.postMessage({ type: 'codexWinSandboxDismiss' }));
        acts.append(x);
      } else if (w.action) {
        const b = el('button', 'primary', w.action.label);
        b.type = 'button';
        const type = w.action.type;
        b.addEventListener('click', () => { if (!b.disabled) { b.disabled = true; api.postMessage({ type }); } });
        acts.append(b);
      }
      box.append(visual, words, acts);
      wrap.append(box);
      deps.dock.insertBefore(wrap, overBox());
      winBox = wrap;
    }
    /* Whether the message in the box is kept back, the dialog then saying why. */
    function refuseWinSandbox() {
      const why = winView && typeof winView.block === 'string' ? winView.block : '';
      if (!why) return false;
      if (typeof self !== 'undefined' && self.SendBlocked && typeof self.SendBlocked.show === 'function') self.SendBlocked.show({ title: UNSENT_TITLE, message: why });
      else deps.showNote(why);
      return true;
    }

    /* ---- a new conversation's first message, held back ---- */

    /* Codex's composer holds a new chat's first message until Codex has given the requirements and permission profiles
       of its folder, and the host says when that hold applies here ('codexFirstHold'). Meanwhile the send button is
       Codex's spinner (#send data-cx-reading, codex-composer.css). */
    let holding = false;
    let heldBack = false;
    const sendButton = () => (deps.form && typeof deps.form.querySelector === 'function' ? deps.form.querySelector('#send') : null);
    function paintHold() {
      const b = sendButton();
      if (!b) return;
      const spin = b.querySelector('.cx-send-reading');
      if (holding) {
        if (b.dataset.cxReading === undefined) b.dataset.cxReading = '';
        b.setAttribute('aria-disabled', 'true');
        if (!spin) {
          const s = icon('loading');
          s.classList.add('codicon-modifier-spin', 'cx-send-reading');
          s.setAttribute('aria-hidden', 'true');
          b.append(s);
        }
      } else {
        if (b.dataset.cxReading !== undefined) delete b.dataset.cxReading;
        b.removeAttribute('aria-disabled');
        if (spin) spin.remove();
      }
    }
    function setHold(on) {
      holding = on === true;
      paintHold();
      if (holding || !heldBack) return;
      heldBack = false;
      const f = deps.form;
      if (f && typeof f.requestSubmit === 'function') f.requestSubmit();
      else if (f && typeof f.dispatchEvent === 'function') f.dispatchEvent(new Event('submit', { cancelable: true }));
    }
    /* A message refused here is submitted by setHold once the hold ends. */
    function refuseHeld() {
      if (!holding) return false;
      heldBack = true;
      return true;
    }

    /* ---- the Chat memories box of /memories ---- */

    /* As Codex's composer has it: its title and what the switches apply to; Use memories, which cannot change once the
       conversation has started (`started`); Generate memories, which Codex sets for this conversation
       (codexMemoryMode), each switch waiting while its change is set; and the Done button. A click beside it closes it
       too. */
    let memBox = null;
    function closeMemories() {
      if (!memBox) return;
      if (memBox.release) memBox.release();
      memBox.cover.remove();
      memBox = null;
      deps.input.focus();
    }
    function memorySwitch(on, disabled) {
      const b = el('button', `cx-switch${on ? ' on' : ''}`);
      b.type = 'button';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.disabled = !!disabled;
      b.append(el('span', 'cx-switch-thumb'));
      return b;
    }
    function memoryRow(label, desc, sw) {
      const row = el('div', 'cx-mem-row');
      const words = el('div', 'cx-mem-words');
      words.append(el('div', 'cx-mem-label', label), el('div', 'cx-mem-desc', desc));
      sw.setAttribute('aria-label', label);
      row.append(words, sw);
      return row;
    }
    function openMemories(m) {
      closeMemories();
      const W = MEMORY_WORDS;
      const cover = el('div', 'cx-fb-cover');
      const box = el('div', 'cx-fb cx-mem');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', W.title);
      const head = el('div', 'cx-mem-head');
      const words = el('div', 'cx-mem-heading');
      const started = m.started !== false;
      words.append(el('h2', 'cx-fb-title', W.title), el('div', 'cx-mem-sub', started ? W.subtitle : W.subtitleNew));
      head.append(icon('book'), words);
      const use = memorySwitch(m.use !== false, started);
      const gen = memorySwitch(m.generate !== false, false);
      const flip = (sw, msg) => sw.addEventListener('click', () => {
        if (sw.disabled) return;
        const want = sw.getAttribute('aria-checked') !== 'true';
        sw.disabled = true;
        sw.classList.toggle('on', want);
        sw.setAttribute('aria-checked', want ? 'true' : 'false');
        api.postMessage({ type: 'codexMemoryMode', ...msg(want) });
      });
      flip(gen, (want) => ({ enabled: want }));
      if (!started) flip(use, (want) => ({ use: want }));
      const rows = el('div', 'cx-mem-rows');
      rows.append(memoryRow(W.use, started ? W.useStarted : W.useDesc, use), memoryRow(W.generate, W.generateDesc, gen));
      const foot = el('div', 'cx-fb-foot');
      const done = el('button', 'secondary', W.done);
      done.type = 'button';
      done.addEventListener('click', closeMemories);
      foot.append(done);
      box.append(head, rows, foot);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) closeMemories(); });
      memBox = { cover, gen, use, started, release: null };
      document.body.append(cover);
      done.focus();
      memBox.release = holdDialog(document, box, { dismiss: closeMemories });
    }
    function memoriesDone(m) {
      if (!memBox) return;
      const show = (sw, on, fixed) => { sw.disabled = fixed; sw.classList.toggle('on', on); sw.setAttribute('aria-checked', on ? 'true' : 'false'); };
      show(memBox.gen, m.generate !== false, false);
      if (typeof m.use === 'boolean') show(memBox.use, m.use, memBox.started || m.started === true);
    }

    /* A note in the toasts' place at the top of the page: green for 'success', red for 'danger'. */
    const toast = (text, level) => { if (reauth && typeof reauth.toast === 'function') reauth.toast(text, level); else deps.showNote(text); };

    /* ---- a connector or plugin Codex suggests ---- */

    /* Draws question `item`, which carries a `suggestion`, as Codex's suggestion card: the name and why, a button that
       opens where it is installed or connected, then Continue; Not now declines. */
    function createSuggestion(entry, item) {
      const sg = item.suggestion;
      const words = suggestionWords(sg);
      entry.item = item;
      entry.suggestionCard = true;
      entry.el = el('div', 'question cx-suggestion');
      const meta = el('div', 'meta');
      entry.time = el('span', 'time');
      meta.append(entry.time);
      entry.heading = el('div', 'perm-title');
      entry.heading.append(el('span', 'perm-label', 'Suggestion'), el('span', 'perm-summary', words.title));
      const reason = el('div', 'cx-suggestion-reason', sg.reason || '');
      entry.hint = el('div', 'prompt-hint', '');
      entry.result = el('div', 'perm-result');
      entry.errors = el('div', 'q-errors');
      entry.actions = el('div', 'perm-actions');
      entry.open = el('button', 'primary', words.open);
      entry.open.type = 'button';
      entry.open.hidden = !sg.installUrl;
      entry.submit = el('button', sg.installUrl ? '' : 'primary', 'Continue');
      entry.submit.type = 'button';
      entry.cancel = el('button', '', 'Not now');
      entry.cancel.type = 'button';
      const answer = (action) => {
        if (entry.sent || (entry.item && entry.item.decision)) return;
        entry.sent = true;
        entry.submit.disabled = true;
        entry.cancel.disabled = true;
        api.postMessage({ type: 'question', requestId: entry.item.requestId, action, values: {} });
      };
      entry.open.addEventListener('click', () => {
        api.postMessage({ type: 'openLink', href: entry.item.suggestion.installUrl });
        if (words.after) entry.heading.lastChild.textContent = words.after;
        entry.submit.classList.add('primary');
        entry.open.classList.remove('primary');
      });
      entry.submit.addEventListener('click', () => answer('accept'));
      entry.cancel.addEventListener('click', () => answer('decline'));
      entry.actions.append(entry.open, entry.submit, entry.cancel);
      entry.el.append(meta, entry.heading, reason, entry.result, entry.actions, entry.errors, entry.hint);
    }
    function fillSuggestion(entry, item) {
      entry.item = item;
      if (typeof deps.stamp === 'function') entry.time.textContent = deps.stamp(item.at);
      const decided = !!item.decision;
      entry.el.classList.toggle('settled', decided);
      entry.result.textContent = item.decision === 'answered' ? 'Continued' : decided ? 'Not now' : '';
      entry.actions.hidden = decided;
      entry.hint.hidden = decided;
      if (!decided && !entry.sent) { entry.submit.disabled = false; entry.cancel.disabled = false; }
    }

    /* ---- the suggestion of Approve for me ---- */

    /* As Codex's panel draws it, in the message box's place, the message box hidden meanwhile with what is written in
       it: the question with its shield, why with Learn more., and under a rule at its foot Keep manual approvals and
       Approve for me ⏎, which takes the focus as the card appears, so Enter chooses it, unless the user is typing in
       another field then (nudgeTakesFocus). Approve for me puts the conversation in that mode; Keep manual approvals
       tells the host, which keeps it for every conversation, and the suggestion is not shown again; either one puts the
       message box back. Its row in the log has no height. Only the last suggestion has a card. None shows once that one
       is chosen, while the conversation is in Approve for me mode, or once the engine takes it back: its row is then
       marked `withdrawn` (answered here or in another page, or withdrawn as the conversation goes on in another
       app-server), and a page rebuilt from the log reads that mark too. */
    let nudgeOff = false;
    let mode = '';
    const nudges = new Set();
    /* The suggestion whose card is in the dock, or null. */
    let nudgeShown = null;
    const ownsOther = (item) => !!item && item.kind === 'other' && (item.otherKind === NUDGE_KIND || item.otherKind === BUFFERING_KIND
      || !!(STOP_BANNERS[item.otherKind] && STOP_BANNERS[item.otherKind].owned));
    /* A card that appears now, rather than one drawn again from the log, takes the focus. */
    const fresh = (item) => typeof deps.now === 'function' && Number(item && item.at) > 0 && Math.abs(deps.now() - Number(item.at)) < FRESH_MS;
    /* Whether the card that has just appeared takes the focus onto Approve for me: from the message box, which the card
       replaces and hides, as Codex's card does with its box; from what takes no typed text, such as the page itself,
       the log or a button; and with nothing focused. Not from another field the user may be typing in, such as the
       Find in session bar, a rename box or an editable part, where pressing Enter to finish what they type would choose
       Approve for me. An approval that comes in leaves the focus in those same fields (codex-chrome.js askTakesFocus),
       which is looked up here when the card appears, since the page loads that file after this one. */
    const nudgeTakesFocus = () => {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      const CH = typeof self !== 'undefined' ? self.CodexChrome : null;
      return active === deps.input || !CH || CH.askTakesFocus(active, deps.input);
    };
    /* What a banner over the message box goes before: the suggestion's card while it takes the message box's place, and
       over the panel joined to the top of either, the goal's row and Work locally (goal-bar.js, codex-chrome.js), not
       between that panel and the box. */
    const joinedToBox = (n) => !!n && !!n.classList && (n.classList.contains('cx-where') || n.classList.contains('goal-bar'));
    const overBox = () => {
      let at = nudgeShown ? nudgeShown.card : deps.form;
      while (at && joinedToBox(at.previousElementSibling)) at = at.previousElementSibling;
      return at;
    };
    /* The message box is hidden while a stop's banner closes it or the suggestion's card is in its place. */
    const paintForm = () => { deps.form.hidden = !!(stopBox && stopBox.closes) || !!nudgeShown; };
    function createOther(entry, item) {
      if (item.otherKind === BUFFERING_KIND) { createBuffering(entry, item); return; }
      /* A report told only in its banner (paintTimeline) holds a place in the log that shows nothing. */
      if (STOP_BANNERS[item.otherKind] && STOP_BANNERS[item.otherKind].owned) {
        entry.cxOwn = true;
        entry.bannerOnly = true;
        entry.el = el('div', 'cx-banner-slot');
        entry.el.hidden = true;
        entry.item = item;
        return;
      }
      entry.cxOwn = true;
      entry.el = el('div', 'cx-nudge-slot');
      entry.el.hidden = true;
      const card = el('div', 'cx-nudge-card');
      card.setAttribute('role', 'group');
      const body = el('div', 'cx-nudge-body');
      const head = el('div', 'cx-nudge-head');
      entry.title = el('span', 'cx-nudge-title');
      head.append(icon('shield'), entry.title);
      entry.text = el('div', 'cx-nudge-text');
      body.append(head, entry.text);
      entry.actions = el('div', 'cx-nudge-actions');
      const keep = el('button', 'secondary', 'Keep manual approvals');
      keep.type = 'button';
      const approve = el('button', 'primary', 'Approve for me');
      approve.type = 'button';
      approve.append(el('kbd', 'cx-key', '⏎'));
      const chosen = (how) => { entry.cxChoice = how; paintNudgeCard(); deps.input.focus(); };
      keep.addEventListener('click', () => { api.postMessage({ type: 'codexNudgeOff' }); chosen('keep'); });
      approve.addEventListener('click', () => {
        api.postMessage({ type: 'setOption', id: 'mode', value: 'auto-review' });
        api.postMessage({ type: 'codexNudgeDismiss' });
        chosen('approve');
      });
      entry.actions.append(keep, approve);
      entry.approve = approve;
      card.append(body, entry.actions);
      entry.card = card;
      nudges.add(entry);
      fillOther(entry, item);
      if (fresh(item) && nudgeShown === entry) setTimeout(() => { if (nudgeShown === entry && nudgeTakesFocus()) approve.focus(); }, 0);
    }
    function fillOther(entry, item) {
      if (entry.buffering) { fillBuffering(entry, item); return; }
      if (entry.bannerOnly) { entry.item = item; return; }
      entry.item = item;
      const title = item.title || 'Want fewer approval prompts?';
      entry.title.textContent = title;
      entry.card.setAttribute('aria-label', title);
      const words = nudgeText(item.text);
      entry.text.replaceChildren(...(words ? [words, ' '] : []), link(NUDGE_LEARN_WORDS, NUDGE_LEARN));
      paintNudgeCard();
    }
    /* A row the page has let go of (its log was drawn again) is forgotten, its menu put away with it. */
    function letGo(e) {
      if (e.el.isConnected) e.seen = true;
      else if (e.seen) { if (e.closeMenu) e.closeMenu(false); nudges.delete(e); return true; }
      return false;
    }
    function paintNudgeCard() {
      let latest = null;
      for (const e of nudges) if (!e.buffering && !letGo(e)) latest = e;
      const show = latest && !latest.cxChoice && !(latest.item && latest.item.withdrawn === true) && !nudgeOff && mode !== 'auto-review' ? latest : null;
      const was = nudgeShown;
      const held = !!was && was !== show && typeof document !== 'undefined' && typeof was.card.contains === 'function' && was.card.contains(document.activeElement);
      if (was && was !== show) was.card.remove();
      if (show && show !== was) deps.dock.insertBefore(show.card, deps.form);
      nudgeShown = show;
      paintForm();
      if (held) deps.input.focus();
      /* The rail measured again once the card comes or goes: with no room for it over the card, the bottom bar leaves
         its column, as for a request in the box's place. */
      if (railOver && show !== was) for (const e of [was, show]) if (e) railOver.request(e.rail || (e.rail = { el: e.card }));
    }
    const paintNudges = () => {
      for (const e of nudges) if (e.buffering && !letGo(e)) paintBuffering(e);
      paintNudgeCard();
    };

    /* ---- the row of a reply Codex holds back for a safety check ---- */

    /* As Codex's panel draws it while the turn runs: its title; with a faster model to retry with, why one might and
       Learn more; Retry, which the host asks about before it stops the turn and sends its message again with that
       model; and Dismiss, with This time (this turn's row) and Don’t show again (kept by the host for every
       conversation). Gone once the turn is over. */
    let buffering = { retry: false, off: false };
    const bufferingDismissed = new Set();
    function fasterOf(item) {
      try { const d = typeof item.detail === 'string' && item.detail ? JSON.parse(item.detail) : item.detail; return d && typeof d.fasterModel === 'string' ? d.fasterModel.trim() : ''; } catch (_) { return ''; }
    }
    const turnOf = (item) => String(item && item.id || '').replace(/^buffering:/, '') || String(item && item.turn || '');
    function createBuffering(entry, item) {
      entry.cxOwn = true;
      entry.buffering = true;
      entry.el = el('div', 'cx-nudge cx-buffering');
      entry.el.setAttribute('role', 'status');
      const head = el('div', 'cx-nudge-head');
      head.append(icon('warning'), el('span', 'cx-nudge-title', BUFFERING_WORDS.title));
      entry.text = el('div', 'cx-nudge-text');
      entry.actions = el('div', 'cx-nudge-actions');
      entry.retryBtn = el('button', 'primary', BUFFERING_WORDS.retry);
      entry.retryBtn.type = 'button';
      entry.retryBtn.addEventListener('click', () => {
        const model = fasterOf(entry.item);
        if (model) api.postMessage({ type: 'codexRetryBuffered', turnId: turnOf(entry.item), model });
      });
      const dismiss = el('button', 'secondary cx-menu-btn', BUFFERING_WORDS.dismiss);
      dismiss.type = 'button';
      dismiss.setAttribute('aria-haspopup', 'menu');
      dismiss.append(icon('chevron-down'));
      const menu = el('div', 'cx-pop-menu');
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      const wrap = el('span', 'cx-menu-wrap');
      const options = [];
      const option = (words, fn) => {
        const b = el('button', 'menu-item', words);
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.addEventListener('click', () => { closeMenu(true); fn(); });
        options.push(b);
        return b;
      };
      menu.append(el('div', 'model-group-label', BUFFERING_WORDS.dismiss),
        option(BUFFERING_WORDS.thisTime, () => { bufferingDismissed.add(entry.item.id); paintBuffering(entry); }),
        option(BUFFERING_WORDS.never, () => { buffering = { ...buffering, off: true }; api.postMessage({ type: 'codexBufferingOff' }); paintNudges(); }));
      /* As Codex's dropdown: open, the menu stands in the page's body over Dismiss's row (Codex's is a portal), since
         the log clips a row it skips painting to the row's box; it keeps by Dismiss as the log scrolls or the window
         changes size. Pressing outside it or moving the focus out of it puts it away, leaving the focus where it went;
         Esc puts it away before the page takes the key to stop the turn, and gives the focus back to Dismiss, as
         choosing an option does. Opened from the keyboard it focuses its first option; Up and Down move between them
         and Tab stays in it. */
      let unhear = null;
      const win = () => (typeof window !== 'undefined' ? window : null);
      const outside = (t) => !menu.contains(t) && !dismiss.contains(t);
      function placeMenu() {
        const w = win();
        if (!w || typeof dismiss.getBoundingClientRect !== 'function') return;
        const at = bufferingMenuAt(dismiss.getBoundingClientRect(), menu.offsetWidth, menu.offsetHeight, { width: w.innerWidth, height: w.innerHeight });
        menu.style.left = `${at.left}px`;
        menu.style.top = `${at.top}px`;
      }
      function closeMenu(refocus) {
        if (menu.hidden) return;
        menu.hidden = true;
        dismiss.setAttribute('aria-expanded', 'false');
        if (unhear) { unhear(); unhear = null; }
        wrap.append(menu);
        if (refocus && dismiss.isConnected) dismiss.focus({ preventScroll: true });
      }
      function openMenu(keyboard) {
        if (!menu.hidden || typeof document === 'undefined' || !document.body) return;
        document.body.append(menu);
        menu.hidden = false;
        dismiss.setAttribute('aria-expanded', 'true');
        const w = win();
        const onKey = (e) => {
          if (e.key !== 'Escape' || e.isComposing) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          closeMenu(true);
        };
        const onPress = (e) => { if (outside(e.target)) closeMenu(false); };
        const onFocus = (e) => { if (outside(e.target)) closeMenu(false); };
        /* Its row gone from the page, or hidden, it goes too. */
        const follow = () => { if (!dismiss.isConnected || entry.el.hidden) closeMenu(false); else placeMenu(); };
        if (w) {
          w.addEventListener('keydown', onKey, true);
          w.addEventListener('pointerdown', onPress, true);
          w.addEventListener('scroll', follow, true);
          w.addEventListener('resize', follow);
        }
        document.addEventListener('focusin', onFocus, true);
        unhear = () => {
          if (w) {
            w.removeEventListener('keydown', onKey, true);
            w.removeEventListener('pointerdown', onPress, true);
            w.removeEventListener('scroll', follow, true);
            w.removeEventListener('resize', follow);
          }
          document.removeEventListener('focusin', onFocus, true);
        };
        placeMenu();
        if (keyboard && !menu.hidden && options[0]) options[0].focus({ preventScroll: true });
      }
      menu.addEventListener('keydown', (e) => {
        if (e.key === 'Tab') { e.preventDefault(); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const i = options.indexOf(e.target);
        const next = options[Math.max(0, Math.min(options.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) next.focus({ preventScroll: true });
      });
      dismiss.addEventListener('click', (e) => { if (menu.hidden) openMenu(!!e && e.detail === 0); else closeMenu(false); });
      dismiss.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown') return;
        e.preventDefault();
        if (menu.hidden) openMenu(true);
        else if (options[0]) options[0].focus({ preventScroll: true });
      });
      entry.closeMenu = closeMenu;
      wrap.append(dismiss, menu);
      entry.actions.append(entry.retryBtn, wrap);
      entry.el.append(head, entry.text, entry.actions);
      nudges.add(entry);
      fillBuffering(entry, item);
    }
    function fillBuffering(entry, item) {
      entry.item = item;
      paintBuffering(entry);
    }
    function paintBuffering(entry) {
      const item = entry.item;
      const canRetry = buffering.retry && !!fasterOf(item);
      entry.el.hidden = item.state !== 'running' || buffering.off || bufferingDismissed.has(item.id);
      if (entry.el.hidden && entry.closeMenu) entry.closeMenu(false);
      entry.text.replaceChildren(...(canRetry ? [BUFFERING_WORDS.text, ' '] : []), link(BUFFERING_WORDS.learn, BUFFERING_LEARN));
      entry.retryBtn.hidden = !canRetry;
    }

    /* ---- the banner of a turn stopped for a safety reason ---- */

    /* Over the message box, as Codex's panel draws it: the stop's title and words, with their links; Give feedback and
       Learn more for a cybersecurity request; Start new chat, in place of the message box, after a precaution;
       Continue with GPT-5.6 Terra for Codex's report of repeated cybersecurity flags. A stop's own row takes no room in
       the log, before or after its banner is put away, as Codex's page draws no row for it; nor does the report. */
    let stopBox = null;
    /* The stops whose banner the user dismissed, by their row's id: for that turn, as Codex's × puts it away. */
    const stopsDismissed = new Set();
    function link(text, href) {
      const a = el('a', 'cx-link', text);
      a.setAttribute('href', href);
      a.addEventListener('click', (e) => { if (e && e.preventDefault) e.preventDefault(); api.postMessage({ type: 'openLink', href }); });
      return a;
    }
    function wordsWithLinks(text, links) {
      const box = el('span', 'cx-stop-text');
      let rest = String(text || '');
      for (const [words, href] of Object.entries(links || {})) {
        const at = rest.indexOf(words);
        if (at < 0) continue;
        box.append(rest.slice(0, at), link(words, href));
        rest = rest.slice(at + words.length);
      }
      box.append(rest);
      return box;
    }
    /* Give feedback shows while the page has /feedback, which may come after the banner. */
    const paintFeedback = () => { if (stopBox && stopBox.feedback) stopBox.feedback.hidden = typeof deps.hasCommand === 'function' && !deps.hasCommand('feedback'); };
    /* The id the model list has for the model Continue with GPT-5.6 Terra switches to, or '' while it has none. */
    function terraId() {
      const ids = typeof deps.models === 'function' ? deps.models() : [];
      return (Array.isArray(ids) ? ids : []).map(String).find((id) => id === TERRA_MODEL || id.endsWith(`/${TERRA_MODEL}`)) || '';
    }
    /* Continue with GPT-5.6 Terra can be pressed while the model list has the model, which may come after the banner. */
    const paintTerra = () => { if (stopBox && stopBox.terra) stopBox.terra.disabled = !terraId(); };
    function showStop(b) {
      const key = b ? `${b.kind}:${b.item.id}` : '';
      if (stopBox && stopBox.dataset.key === key) { paintFeedback(); paintTerra(); return; }
      if (stopBox) stopBox.remove();
      stopBox = null;
      if (!b) { paintForm(); return; }
      const how = STOP_BANNERS[b.kind];
      const box = el('div', `cx-stop cx-stop-${b.kind}`);
      box.dataset.key = key;
      box.setAttribute('role', 'status');
      const text = el('div', 'cx-stop-words');
      const desc = el('div', 'cx-stop-desc');
      /* Codex's own message, when it is the stop's words, with its Markdown links drawn as links. */
      const said = String(b.item.text || '');
      if (MD_LINK.test(said)) {
        const span = el('span', 'cx-stop-text');
        span.append(...withLinks(said));
        desc.append(span);
      } else desc.append(wordsWithLinks(said, how.links));
      if (how.inline) desc.append(' ', link('Learn more', how.learn));
      text.append(el('div', 'cx-stop-title', how.title || b.item.title || ''), desc);
      const acts = el('div', 'cx-stop-acts');
      let feedback = null;
      let terra = null;
      for (const k of how.buttons) {
        const words = k === 'feedback' ? 'Give feedback' : k === 'new' ? 'Start new chat' : k === 'terra' ? TERRA_WORDS : 'Learn more';
        const btn = el('button', k === 'new' || k === 'terra' ? 'primary' : 'secondary', words);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (k === 'learn') api.postMessage({ type: 'openLink', href: how.learn });
          else if (k === 'terra') {
            const id = terraId();
            if (!id) return;
            api.postMessage({ type: 'setModel', id });
            stopsDismissed.add(b.item.id);
            repaint();
          } else api.postMessage({ type: 'pageCommand', name: k });
        });
        if (k === 'feedback') feedback = btn;
        if (k === 'terra') terra = btn;
        acts.append(btn);
      }
      if (how.dismiss) {
        const x = el('button', 'cx-icon-btn cx-stop-x');
        x.type = 'button';
        x.title = 'Dismiss';
        x.setAttribute('aria-label', how.dismissLabel || 'Dismiss safety banner');
        x.append(icon('close'));
        x.addEventListener('click', () => { stopsDismissed.add(b.item.id); repaint(); deps.input.focus(); });
        acts.append(x);
      }
      box.append(icon(how.icon), text, acts);
      deps.dock.insertBefore(box, overBox());
      stopBox = box;
      stopBox.closes = !!how.closes;
      stopBox.feedback = feedback;
      stopBox.terra = terra;
      paintForm();
      paintFeedback();
      paintTerra();
    }

    /* ---- automatic review's rows, folded into Worked for ---- */

    /* A turn's fold line goes in front of its first review row. It is open while the turn runs and folded once it is
       over, as Codex's panel folds a turn's work, until the user opens or folds it; the rows it holds show only while it
       is open. */
    const foldOf = new Map();
    const opened = new Map();
    let busyWas = null;
    const busyNow = () => (typeof deps.busy === 'function' ? !!deps.busy() : false);
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const secsOf = (ms) => (typeof deps.secs === 'function' ? deps.secs(ms) : `${Math.round(ms / 1000)}s`);
    function foldRow(turn) {
      const r = { turn, el: el('div', 'cx-worked tl') };
      r.el.setAttribute('role', 'button');
      r.el.tabIndex = 0;
      r.label = el('span', 'cx-worked-label');
      r.chev = el('span', 'chev');
      r.denied = el('span', 'cx-worked-denied');
      r.deniedWords = el('span', '');
      const shield = el('span', 'cx-worked-mark');
      shield.setAttribute('aria-hidden', 'true');
      shield.innerHTML = DENIED_SVG;
      r.denied.append(shield, r.deniedWords);
      r.el.append(r.label, r.chev, r.denied);
      const toggle = () => { opened.set(turn, !r.open); repaint(); };
      r.el.addEventListener('click', toggle);
      r.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      return r;
    }
    function paintFold(r) {
      const w = foldWords(r.fold, r.running, now(), secsOf);
      const cls = `cx-worked tl${r.open ? ' open' : ''}${r.running ? ' running' : ''}`;
      if (r.el.className !== cls) r.el.className = cls;
      if (r.label.textContent !== w.label) r.label.textContent = w.label;
      r.denied.hidden = !w.denied;
      if (r.deniedWords.textContent !== w.denied) r.deniedWords.textContent = w.denied;
      r.el.title = w.tip || (r.open ? 'Fold automatic review away' : 'Show what automatic review did');
      r.el.setAttribute('aria-expanded', r.open ? 'true' : 'false');
    }
    function placeFolds(entries) {
      const items = entries.map((e) => e && e.item);
      const folds = reviewFolds(items);
      const byId = new Map();
      let last = null;
      for (const e of entries) {
        if (!e || !e.item) continue;
        byId.set(e.item.id, e);
        if (e.item.turn != null) last = e.item.turn;
      }
      const busy = busyNow();
      busyWas = busy;
      for (const [turn, r] of foldOf) {
        if (folds.has(turn)) continue;
        r.el.remove();
        foldOf.delete(turn);
      }
      for (const [turn, f] of folds) {
        const anchor = byId.get(f.before);
        if (!anchor || !anchor.el) continue;
        let r = foldOf.get(turn);
        if (!r) { r = foldRow(turn); foldOf.set(turn, r); }
        r.fold = f;
        r.running = busy && turn === last;
        r.open = opened.has(turn) ? opened.get(turn) : r.running;
        paintFold(r);
        if (anchor.el.previousElementSibling !== r.el) anchor.el.before(r.el);
        for (const id of f.ids) { const e = byId.get(id); if (e && e.el) e.el.classList.toggle('cx-review-out', !r.open); }
      }
    }
    /* Each second while a turn runs: the time on its fold, and the folds again once the conversation is idle. */
    function tickTimeline() {
      if (busyWas !== null && busyNow() !== busyWas) { repaint(); return; }
      for (const r of foldOf.values()) if (r.running) paintFold(r);
    }

    /* What the log's rows say beyond each row: the stop banner, with every stop's row folded away, and the folds of
       automatic review, unless the page folds each turn's whole work (deps.ownFolds), automatic review's rows with it. */
    /* A repaint of its own (a click, the turn starting or ending), after which the page draws its line again over the
       row the stop banner puts away. */
    function repaint() {
      paintTimeline();
      if (typeof deps.lines === 'function') deps.lines();
    }
    function paintTimeline() {
      const entries = typeof deps.entries === 'function' ? deps.entries() : [];
      const b = stopBanner(entries.map((e) => e && e.item), stopsDismissed);
      showStop(b);
      for (const e of entries) if (e && e.el && e.item && e.item.kind === 'other' && STOP_BANNERS[e.item.otherKind]) e.el.classList.add('cx-in-banner');
      placeFolds(typeof deps.ownFolds === 'function' && deps.ownFolds() ? [] : entries);
      /* The background agents panel follows the log: which sub-agents the latest turn started, and what waits. */
      if (agentsPart) agentsPart.paint(entries);
      if (askPart) askPart.paint(entries);
      paintNudgeCard();
    }

    /* ---- the agent map's Background processes ---- */

    /* Each card of a command Codex still runs after its turn gets Stop all background terminals, as on Codex's overview
       panel: a stop button shown while the pointer is over the card or the focus in it, which stops every one of them.
       While they are being stopped every such button is disabled, the one pressed spinning; a failure is said. The
       card's own Stop still stops that one alone. */
    let stoppingAll = '';
    const stopAllButtons = new Set();
    /* The map is drawn with each update while a turn runs, each time with a button of its own for each card, and only
       those of a card new to the page stay on it, the others drawn into the cards already there (keep-drawn.js): once
       the map is drawn, the buttons the page does not show leave the set, which would grow with every update until the
       next click. */
    let pruneDue = false;
    function pruneSoon() {
      if (pruneDue) return;
      pruneDue = true;
      queueMicrotask(() => {
        pruneDue = false;
        for (const x of stopAllButtons) if (!x.isConnected) stopAllButtons.delete(x);
      });
    }
    function paintStopAll(b) {
      b.disabled = !!stoppingAll;
      b.classList.toggle('busy', stoppingAll === b.dataset.key);
      b.glyph.className = stoppingAll === b.dataset.key ? 'codicon codicon-loading codicon-modifier-spin' : 'codicon codicon-debug-stop';
    }
    function withStopAll(item, key) {
      const acts = [...(item.children || [])].find((c) => c && c.classList && c.classList.contains('map-acts'));
      if (!acts) return item;
      const b = el('button', 'map-act cx-stop-all');
      b.type = 'button';
      b.dataset.key = String(key || '');
      b.title = 'Stop all background terminals';
      b.setAttribute('aria-label', 'Stop all background terminals');
      b.glyph = icon('debug-stop');
      b.append(b.glyph);
      b.addEventListener('click', (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (stoppingAll) return;
        stoppingAll = b.dataset.key || 'all';
        for (const x of stopAllButtons) { if (x.isConnected) paintStopAll(x); else stopAllButtons.delete(x); }
        paintStopAll(b);
        api.postMessage({ type: 'codexStopAll' });
      });
      stopAllButtons.add(b);
      pruneSoon();
      paintStopAll(b);
      acts.append(b);
      return item;
    }

    /* ---- the /status card ---- */

    /* The card while it is open. */
    let statusBox = null;
    function closeStatus() {
      if (statusBox) statusBox.remove();
      statusBox = null;
    }
    /* Esc closes the card, as on Codex's own /status, before the page takes it to stop a turn. */
    if (typeof document === 'object' && document) document.addEventListener('keydown', (e) => {
      if (!statusBox || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeStatus();
      deps.input.focus();
    }, true);
    /* A row's ids one under the other, the first STATUS_CHATS_SHOWN of them, then +N, which shows the rest and folds
       them away again, as Codex's /status lists the subagents. */
    function statusIds(r) {
      const box = el('span', 'cx-status-ids');
      const list = el('span', `cx-status-idlist${r.ids.length > 1 ? ' many' : ''}`);
      box.append(list);
      let open = false;
      const more = r.ids.length - r.shown;
      const btn = more > 0 ? el('button', 'cx-text-btn cx-status-more') : null;
      const paint = () => {
        list.replaceChildren(...(open ? r.ids : r.ids.slice(0, r.shown)).map((id) => el('span', 'cx-status-id', id)));
        if (!btn) return;
        btn.replaceChildren(...(open ? [] : [el('span', '', `+${more.toLocaleString('en-US')}`)]), icon('chevron-right'));
        btn.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', open ? 'Collapse chat list' : `Show ${more} more chat${more === 1 ? '' : 's'}`);
      };
      if (btn) {
        btn.type = 'button';
        btn.addEventListener('click', () => { open = !open; paint(); });
        box.append(btn);
      }
      paint();
      return box;
    }
    /* The /status card: over the message box, where Codex's own cards stand; its title Status
       with Close at its right, then the rows of Codex's /status (statusRows) in the
       editor's font, each label and its value: the share left with Codex's bar and when it resets, the
       subagents one under the other, another limit's windows under its heading. Close and Esc put it away and give the
       message box the focus; opening it leaves the focus where it was, in the box the command was typed in. */
    function showStatus(m) {
      closeStatus();
      const box = el('div', 'cx-status');
      box.id = 'codexStatus';
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'Status');
      const head = el('div', 'cx-status-head');
      const close = el('button', 'cx-text-btn cx-status-close', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => { closeStatus(); deps.input.focus(); });
      head.append(el('span', 'cx-status-title', 'Status'), close);
      box.append(head);
      if (m.error) {
        const e = el('div', 'cx-status-error', `Codex could not be asked: ${m.error}`);
        e.setAttribute('role', 'alert');
        box.append(e);
      } else {
        const grid = el('div', 'cx-status-rows');
        for (const r of statusRows(m.status, typeof m.now === 'number' ? m.now : Date.now())) {
          if (r.kind === 'section') { grid.append(el('div', 'cx-status-section', r.label)); continue; }
          if (r.kind === 'spacer') { const gap = el('div', 'cx-status-gap'); gap.setAttribute('aria-hidden', 'true'); grid.append(gap); continue; }
          /* A second line of the row above, under its value in the quiet colour. */
          if (r.kind === 'more') {
            const none = el('span', 'cx-status-label', '');
            none.setAttribute('aria-hidden', 'true');
            const more = el('span', 'cx-status-value');
            more.append(el('span', 'cx-status-detail', r.value));
            grid.append(none, more);
            continue;
          }
          const label = el('span', 'cx-status-label', r.label);
          const value = el('span', `cx-status-value${r.warn ? ' warn' : ''}`);
          if (r.kind === 'ids') {
            value.append(statusIds(r));
            grid.append(label, value);
            continue;
          }
          if (r.kind === 'bar') {
            const track = el('span', 'cx-status-track');
            const fill = el('span', `cx-status-fill${r.left <= STATUS_LOW ? ' low' : ''}`);
            fill.style.width = `${r.left}%`;
            track.append(fill);
            track.setAttribute('role', 'img');
            track.setAttribute('aria-label', `${r.label.replace(/:\s*$/, '')} ${r.value}`);
            value.append(track, el('span', '', r.value));
          } else value.append(el('span', '', r.value));
          if (r.detail) value.append(el('span', 'cx-status-detail', r.detail));
          if (r.title) value.title = r.title;
          grid.append(label, value);
        }
        box.append(grid);
      }
      deps.dock.insertBefore(box, overBox());
      statusBox = box;
    }

    /* ---- the Share feedback dialog (feedbackDialog) ---- */

    let dialog = null;
    function openFeedback(m) {
      if (dialog) dialog.close();
      const d = feedbackDialog({
        kinds: m.kinds,
        send: (o) => api.postMessage({ type: 'codexFeedback', action: 'send', ...o }),
        learn: () => api.postMessage({ type: 'codexOpenUrl', url: FEEDBACK_LEARN }),
        closed: () => { if (dialog === d) dialog = null; deps.input.focus(); },
        copy: (text) => api.postMessage({ type: 'copy', text }),
        open: (url) => api.postMessage({ type: 'codexOpenUrl', url }),
      });
      dialog = d;
      document.body.append(d.cover);
      d.focus();
    }

    /* Tells the host the page is there, for what the sign-in and the model offer. */
    api.postMessage({ type: 'codexReady' });

    return {
      dollarToken,
      skillMenu,
      plusMenu,
      atItems: atMenuItems,
      rows,
      accept,
      /* Puts the keyboard on what is in the message box's place while the box is hidden (paintForm): Approve for me on
         the suggestion's card, which the card focuses as it appears, else the first button of a banner that closes the
         box. False while the box shows, or when nothing in its place can take it. For a bar or a dialog that gives the
         keyboard back to the message box as it closes (chat.js boxBack). */
      focusInPlace() {
        if (!deps.form.hidden) return false;
        const to = nudgeShown && nudgeShown.approve && nudgeShown.approve.isConnected ? nudgeShown.approve
          : stopBox && stopBox.closes ? [...stopBox.querySelectorAll('button')].find((b) => !b.disabled && !b.hidden) || null : null;
        if (!to) return false;
        to.focus();
        return true;
      },
      /* The menus this part draws in chat.js's list; the "@" menu is the "+" menu's, with the files found. */
      owns: (kind) => kind === 'skill' || kind === 'plus' || kind === 'approve' || kind === 'persistent' || kind === 'at',
      /* The conversation's options as the page draws them; their approval mode decides what the suggestion of Approve
         for me shows. */
      namedOptions(options) {
        const m = (Array.isArray(options) ? options : []).find((o) => o && o.id === 'mode');
        const now = m ? String(m.value || '') : '';
        if (now !== mode) { mode = now; paintNudges(); }
        return namedOptions(options);
      },
      ownsOther,
      createOther,
      fillOther,
      paintTimeline,
      tickTimeline,
      withStopAll,
      TERMINALS_NOTE,
      createSuggestion,
      fillSuggestion,
      /* Whether the message in the box is held back while Codex's Windows sandbox is not set up, or while a new
         conversation's page waits for the settings of its folder (chat.js asks before it sends). */
      refuse: () => refuseWinSandbox() || refuseHeld(),
      holds: () => holding,
      /* The mentions that go with the message `text`; the picked ones are let go of. */
      take(text) {
        const out = mentionsIn(text, picked, skills || []);
        picked = [];
        if (agentsPart) agentsPart.sent();
        return out;
      },
      marks: () => [...marksOf(picked), ...(agentsPart ? agentsPart.marks() : [])],
      undoMount: (entry) => { if (undo) undo.mount(entry); },
      undoFill: (entry, item) => { if (undo) undo.fill(entry, item); },
      undoTurns: (ended) => { if (undo) undo.turns(ended); },
      handles: (type) => /^codex[A-Z]/.test(String(type || '')),
      onMessage(m) {
        if (undo && undo.onMessage(m)) return;
        if (reauth && reauth.onMessage(m)) return;
        if (agentsPart && agentsPart.onMessage(m)) { deps.refresh('at'); return; }
        if (hooks && hooks.onMessage(m)) return;
        if (askPart && askPart.onMessage(m)) return;
        if (m.type === 'codexFirstHold') { setHold(m.on === true); return; }
        if (m.type === 'codexSkills') {
          if (m.seq !== skillsSeq) return;
          skills = Array.isArray(m.skills) ? m.skills.filter((s) => s && s.name && s.mention) : [];
          skillsError = typeof m.error === 'string' ? m.error : '';
          apps = Array.isArray(m.apps) ? m.apps.filter((a) => a && a.name && a.mention) : [];
          deps.refresh('skill');
          deps.refresh('at');
        } else if (m.type === 'codexPlugins') {
          if (m.seq !== pluginsSeq) return;
          plugins = Array.isArray(m.plugins) ? m.plugins.filter((p) => p && p.name && p.mention) : [];
          deps.refresh('plus');
        } else if (m.type === 'codexStale') {
          if (m.what === 'skills' || m.what === 'apps') { skills = null; apps = null; skillsAsked = 0; deps.refresh('skill'); }
          if (m.what === 'plugins') { plugins = null; pluginsAsked = 0; deps.refresh('plus'); }
        } else if (m.type === 'codexUpgrade') {
          showUpgrade(m.upgrade && m.upgrade.replacement ? m.upgrade : null);
        } else if (m.type === 'codexWinSandbox') {
          showWinSandbox(m.sandbox);
        } else if (m.type === 'codexTrustWait') {
          showTrustWait(m.checking === true);
        } else if (m.type === 'codexTrustAsk') {
          showTrustAsk(m.ask && typeof m.ask === 'object' ? m.ask : null);
        } else if (m.type === 'codexUpsell') {
          showUpsell(m.upsell && typeof m.upsell === 'object' && Array.isArray(m.upsell.ctas) ? m.upsell : null);
        } else if (m.type === 'codexSpend') {
          showSpend(m.banner && typeof m.banner === 'object' ? m.banner : null);
        } else if (m.type === 'codexBuffering') {
          buffering = { retry: m.retry === true, off: m.off === true };
          paintNudges();
        } else if (m.type === 'codexToast') {
          if (typeof m.text === 'string' && m.text) toast(m.text, m.level === 'success' ? 'success' : 'danger');
        } else if (m.type === 'codexApproveDone') {
          toast(String(m.text || (m.ok ? 'Approval recorded' : 'Could not record auto-review approval')), m.ok ? 'success' : 'danger');
          const menu = approveMenu;
          if (!menu || menu.recording !== m.reviewId) return;
          menu.recording = null;
          const open = approveRows.length > 0 && approveRows[approveRows.length - 1].isConnected;
          if (m.ok) approveMenu = null;
          if (open && typeof deps.openMenu === 'function') deps.openMenu(m.ok ? null : menu);
        } else if (m.type === 'codexPersistentModels') {
          const items = (Array.isArray(m.models) ? m.models : []).filter((x) => x && typeof x.model === 'string' && x.model);
          if (items.length && typeof deps.openMenu === 'function') deps.openMenu({ kind: 'persistent', items, index: 0 });
        } else if (m.type === 'codexMemoriesOpen') {
          openMemories(m);
        } else if (m.type === 'codexMemoriesDone') {
          memoriesDone(m);
        } else if (m.type === 'codexStatus') {
          showStatus(m);
        } else if (m.type === 'codexFeedbackOpen') {
          openFeedback(m);
        } else if (m.type === 'codexDenials') {
          const items = (Array.isArray(m.denials) ? m.denials : []).filter((d) => d && d.reviewId);
          approveMenu = null;
          if (items.length && typeof deps.openMenu === 'function') deps.openMenu({ kind: 'approve', items, index: 0 });
        } else if (m.type === 'codexStopAllDone') {
          stoppingAll = '';
          for (const x of stopAllButtons) { if (x.isConnected) paintStopAll(x); else stopAllButtons.delete(x); }
          /* Codex's words alone; why it failed is in the extension's log. */
          if (m.ok !== true) deps.showNote(STOP_ALL_FAILED);
        } else if (m.type === 'codexNudge') {
          nudgeOff = m.off === true;
          paintNudges();
        } else if (m.type === 'codexFeedbackDone') {
          if (dialog) dialog.done(m);
        }
      },
    };
  }

  return { dollarToken, filterSkills, hasToken, mentionsIn, marksOf, plusItems, atItems, filesHint, insertAt, kfmt, resetText, upsellTime, upsellSameReset, spendWhen, statusRows, feedbackReady, FEEDBACK_WORDS, FEEDBACK_LEARN, FEEDBACK_ICONS, feedbackDialog, tokenOf, namedOptions,
    upgradeTitle, suggestionWords, httpsUrl, nudgeText, stopBanner, STOP_BANNERS, APPROVE_WORDS, reviewFolds, foldWords, STATUS_LOW, STATUS_CHATS_SHOWN,
    NUDGE_LEARN, BUFFERING_KIND, BUFFERING_WORDS, BUFFERING_LEARN, bufferingMenuAt, MEMORY_WORDS, FEEDBACK_DONE, feedbackIssueUrl, create,
    matchScore, rankPlugins, agentItems, atSkills, appItems, SKILL_WORDS, AGENTS_SHOWN, STOP_ALL_FAILED, winSandboxWords, WIN_SANDBOX_WORDS, WIN_SANDBOX_ERRORS };
}));
