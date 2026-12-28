// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Context usage dialog that a click on the context ring opens, as the Claude Code panel's new look has it, and the
 * words the ring and the box over it share with that dialog. The page loads it as window.ChatUsage, after Agent
 * Tower's kit (window.agentTowerKit), whose token and share formats it uses, claude-signs.js, whose cross the
 * dialog's close button draws, and claude-model-name.js, by which it names a Claude model; the tests require it.
 *
 * One share stands for the ring, as the panel's ring counts it: the tokens in use of what the agent fills before it
 * compacts on its own, the point where it does or the window it counts them in where that is lower, else of the window
 * (ringShare); the window is the one its own account names where it gives one, else the model's. The ring's fill, its
 * name for a screen reader and the box's first line, how much of that is left, all say that share, so none of them
 * disagree. The head line of the box and of the dialog counts the tokens in use of the window, as the panel's dialog
 * does. With no window known the ring is empty and the box's first line says only how many tokens are in use.
 *
 * What the dialog shows comes from the page's head (src/ui/view-model.js head()): its count and window, and when the
 * agent gives one, its account of what fills the window (head.contextDetail, from Claude Code's get_context_usage). An
 * agent that gives no account (OpenCode) has the total alone, with the counts by kind of token it has.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./kit.js') : root.agentTowerKit, node ? require('./claude-signs.js') : root.ClaudeSigns,
    node ? require('./claude-model-name.js') : root.ClaudeModelName);
  if (node) module.exports = api;
  else root.ChatUsage = api;
}(typeof self !== 'undefined' ? self : this, (kit, Signs, Names) => {
  const kfmt = kit && typeof kit.kfmt === 'function' ? kit.kfmt : (n) => String(Math.round(n));
  const share = kit && typeof kit.pct === 'function' ? kit.pct : () => '';
  const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  const detailOf = (h) => (h && h.contextDetail && typeof h.contextDetail === 'object' ? h.contextDetail : {});
  /* The dialog's head writes a round count without its ".0", as the panel's new look does: "22k / 400k tokens". */
  const round = (n) => kfmt(n).replace(/\.0(?=[kM]$)/, '');

  /* The tokens in use, the window and the point where the agent compacts (0 for none it names): the agent's own account
     where it gives one, else the head's. */
  function gauge(h) {
    const d = detailOf(h);
    const used = num(h && h.contextUsed) || num(d.used);
    const window = num(d.window) || num(h && h.contextWindow);
    return { used, window, at: num(d.autoCompactAt) };
  }
  const whole = (v) => Math.max(0, Math.min(100, Math.round(v)));
  /* What the ring is a share of: the size the agent fills before it compacts, the window where that is lower or no
     such point is named, the point alone without a window; 0 with neither. */
  const fullOf = (g) => (g.at && g.window ? Math.min(g.at, g.window) : g.at || g.window);

  /* The ring's share, a whole percent from 0 to 100 of fullOf(), or null before anything is in use or with nothing to
     be a share of; 0 from a Claude Code compaction until a call counts the context again (the head's contextReset). */
  function ringShare(h) {
    const g = gauge(h);
    const of = fullOf(g);
    if (h && h.contextReset) return of ? 0 : null;
    return g.used && of ? whole((100 * g.used) / of) : null;
  }

  /* The first line of the box over the ring, as the panel's: what is left of fullOf(), "until auto-compact" when the
     agent names where it compacts. Before anything is in use all of it is left, as the panel says on a new conversation;
     with no window known, only how many tokens are in use. */
  function remainingLine(h) {
    const g = gauge(h);
    const of = fullOf(g);
    if (!g.used) return '100% of context remaining until auto-compact.';
    if (!of) return `${kfmt(g.used)} tokens in context.`;
    return `${whole(100 - (100 * g.used) / of)}% of context remaining${g.at ? ' until auto-compact' : ''}.`;
  }

  /* The box's line under it: what a click on the ring opens, or Enter while the keyboard's focus is on it, and, where
     the dialog offers to compact (`compact`), that compacting is done from there: a click on the ring compacts nothing. */
  function hintLine(keyboard, compact) {
    const open = `${keyboard ? 'Press Enter' : 'Click'} to see what fills the context.`;
    return compact ? `${open} You can compact from there.` : open;
  }

  /* The ring's name for a screen reader: its share, 0% before anything is in use, and what a click opens. */
  function ringName(s) {
    return `${s == null ? 0 : s}% context used. Opens the context breakdown`;
  }

  /* The dialog's Compact button by what the conversation is doing, as the panel's: null without one, else { label,
     disabled, title, working }. `s`:
       can         the agent has a compact command
       any         the conversation has a message or a reply
       compacting  a compaction runs, or the turn running is the /compact the user sent
       queued      a /compact waits in the queue
       waiting     the turn waits for the user's answer
       done        nothing was said since the last compaction
       own         the agent compacts on a request of its own rather than /compact, which waits for the turn to end
       busy        a turn runs
     A /compact sent while a turn runs waits in the queue, so the button stays live then. */
  function compactButton(s) {
    if (!s || s.can !== true || s.any !== true) return null;
    if (s.compacting) return { label: 'Compacting…', disabled: true, title: '', working: true };
    if (s.queued) return { label: 'Compact queued', disabled: true, title: '', working: false };
    if (s.waiting) return { label: 'Waiting for you', disabled: true, title: 'Answer first, then compact.', working: false };
    if (s.done) return { label: 'Compacted', disabled: true, title: '', working: false };
    if (s.own && s.busy) return { label: 'Compact', disabled: true, title: 'Compacting waits until the turn ends', working: false };
    return { label: 'Compact', disabled: false, title: 'Summarize the conversation now to free context', working: false };
  }

  /* The categories that keep the window free for compacting, last in the table and grey as in the panel's new look.
     Claude Code's account names them so; the view keeps a category's name and whether it is free space. */
  const BUFFER = /^(auto)?compact buffer$/i;
  const categoriesOf = (h) => (Array.isArray(detailOf(h).categories) ? detailOf(h).categories : [])
    .filter((c) => c && typeof c.label === 'string' && c.label && num(c.tokens));
  /* The swatch of each category of the head's account, by its name: one of eight colours in the agent's order for those
     in use (chat.css .sw-0 to .sw-5, context-usage.css .sw-6 and .sw-7), 'sw-buffer' for the buffer and '' for free
     space. The box over the ring and the dialog colour them alike. With it, the colour the panel's new look gives the
     category: by the id Claude Code gives it (context-usage.css .cu-c-<name>, BY_ID), or failing that by its place in
     the table, one of the eight chart colours (.cu-chart-1 to .cu-chart-8); a Codex page keeps the first. */
  const COLOURS = 8;
  const BY_ID = Object.freeze({ system_prompt: 'prompt', system_tools: 'tools', mcp_tools: 'servers', mcp_instructions: 'server-text',
    custom_agents: 'agents', memory_files: 'memory', skills: 'skills', messages: 'messages', autocompact_buffer: 'buffer', compact_buffer: 'buffer' });
  function swatches(h) {
    const out = new Map();
    let i = 0;
    const cats = categoriesOf(h);
    /* The table lists the buffer last (usageView). */
    const table = cats.filter((c) => !BUFFER.test(c.label)).concat(cats.filter((c) => BUFFER.test(c.label)));
    for (const c of cats) {
      if (c.free === true) { out.set(c.label, ''); continue; }
      const buffer = BUFFER.test(c.label);
      const own = Object.prototype.hasOwnProperty.call(BY_ID, c.id) ? BY_ID[c.id] : buffer ? 'buffer' : '';
      out.set(c.label, `${buffer ? 'sw-buffer' : `sw-${i++ % COLOURS}`} ${own ? `cu-c-${own}` : `cu-chart-${(table.indexOf(c) % COLOURS) + 1}`}`);
    }
    return out;
  }
  /* Memory files and custom agents shown before "Show N more", as the panel's new look shows them. */
  const SHOWN = 5;
  /* The dialog's text while the agent's context report loads. */
  const LOADING_WORDS = 'Loading context usage…';
  const homeShort = (p) => String(p || '').replace(/^(\/Users\/[^/]+|\/home\/[^/]+|\/root|[A-Za-z]:[\\/]Users[\\/][^\\/]+)(?=[\\/]|$)/, '~');
  /* A model's id without its provider prefix ("claude/") or the mark of the window it is offered with ("[1m]"). */
  const bareModel = (v) => String(v || '').toLowerCase().replace(/^.*\//, '').replace(/\[[^\]]*\]$/, '');
  /* Whether the agent's account names the model the head has, so that the head's name for it can stand in: the same
     bare id, or an alias the account's id contains ("opus"). */
  function sameModel(head, account) {
    const a = bareModel(head);
    const b = bareModel(account);
    return !!a && !!b && (a === b || b.includes(a));
  }
  /* A model's name without the window it is offered with: "Opus 5.5 (1M context)" is "Opus 5.5". */
  const unwindowed = (name) => String(name).replace(/\s*\([^()]*\bcontext\)$/i, '');
  /* A Claude model's name read from its id, as the panel's dialog names the model of its account: "Opus 5.5", with
     " (1M)" for the [1m] mark (claude-model-name.js fromId); '' for an id that names no Claude model of a known family. */
  const idName = (id) => (Names && typeof Names.fromId === 'function' ? Names.fromId(id, '') : '');
  /* The name the page's model list gives model `id`: the row whose model it is, else one that resolves to it (the
     Default), by the name the model button gives that row (claude-model-name.js pillName) or by its own; '' for none. */
  function listedName(list, id) {
    const want = bareModel(id);
    const rows = Array.isArray(list) ? list.filter((r) => r && typeof r === 'object') : [];
    if (!want || !rows.length) return '';
    const row = rows.find((r) => bareModel(r.id) === want) || rows.find((r) => typeof r.resolvedModel === 'string' && bareModel(r.resolvedModel) === want);
    if (!row) return '';
    const pill = Names && typeof Names.pillName === 'function' ? Names.pillName(row) : '';
    return pill ? unwindowed(pill) : row.name && row.name !== row.id ? unwindowed(row.name) : '';
  }

  /* The model the head line of the dialog and of the box over the ring names, from the head `h` and the page's model
     list `models`: the model the agent's account names, as the panel names it, a Claude model by its family and
     version, read from its id ("claude-opus-5-5" is "Opus 5.5"); an id that names no such model by the head's name when
     the head is on it, else by the row of the page's model list that names it, else as the account gives it. Without
     an account, the head's name for its model where it is a name and not its id ("Opus 5.5"), without the window it is
     offered with ("(1M context)"), since the head line names the window counted; else its id. */
  function modelOf(h, models) {
    const head = h && typeof h === 'object' ? h : {};
    const named = head.model && typeof head.model === 'object' ? head.model : null;
    const accountModel = typeof detailOf(head).model === 'string' ? detailOf(head).model : '';
    const called = named && named.name && named.name !== named.id ? unwindowed(named.name) : '';
    return accountModel
      ? idName(accountModel) || (called && sameModel(named.id, accountModel) ? called : '') || listedName(models, accountModel) || accountModel
      : called || (named ? String(named.name || named.id || '') : '');
  }

  /*
   * What the dialog shows, from the head `h`:
   *   message     '' or what stands in place of the table: the breakdown being read, or nothing in use yet
   *   failed      '' or why the breakdown could not be read ({ state: 'failed', reason } of the host's last word)
   *   model       the model's name, `modelId` the id the agent's account gives when the name differs: the model of the
   *               account as Claude Code's panel names it, read from its id ("Opus 5.5"), else as the head or the
   *               page's model list names it, else its id
   *   figures     "22k / 400k tokens (6%)", or the count alone without a window
   *   bar         { label, width (% of the window), sw } for each category but free space, in the table's order, `sw`
   *               its swatch (swatches()); one segment of the total for an agent with no account
   *   rows        the table's rows in the agent's order, the buffer kept free for compacting last:
   *               { label, tokens, pct, sw ('' for free space), free }
   *   memory      the instruction files read, largest first: { name, title, tokens }; `memoryMore` how many past SHOWN
   *               a "Show N more" holds back, 0 when all show
   *   agents      the custom agents, largest first: { name, tokens }; `agentsMore` as for the memory files
   *   parts       shares of a category the agent counts apart (the work plan's notes): { label, since, line, tokens, pct }
   *   kinds       the counts by kind of token, for an agent with no account
   * `o`: { ask, breakdown (the agent gives an account when asked), near(path) (a path as the page names it), models (the
   * page's model list, [{ id, name, resolvedModel? }]) }.
   */
  function usageView(h, o = {}) {
    const head = h && typeof h === 'object' ? h : {};
    const d = detailOf(head);
    const g = gauge(head);
    const ask = o.ask && typeof o.ask === 'object' ? o.ask : null;
    const cats = categoriesOf(head);
    const sw = swatches(head);
    const ordered = cats.filter((c) => !BUFFER.test(c.label)).concat(cats.filter((c) => BUFFER.test(c.label)));
    /* The categories' shares are of the window the agent counts them in. */
    const of = num(d.window) || g.window;
    const rows = ordered.map((c) => ({ label: c.label, tokens: kfmt(c.tokens), pct: of ? share(c.tokens, of) : '', sw: sw.get(c.label), free: c.free === true }));
    let bar = ordered.filter((c) => c.free !== true).map((c) => ({ label: `${c.label}: ${kfmt(c.tokens)}`, width: of ? Math.min(100, (c.tokens / of) * 100) : 0, sw: sw.get(c.label) }));
    if (!cats.length && g.used && g.window) bar = [{ label: `In use: ${kfmt(g.used)}`, width: Math.min(100, (g.used / g.window) * 100), sw: 'sw-0' }];
    const near = typeof o.near === 'function' ? o.near : (p) => p;
    const files = (Array.isArray(d.memoryFiles) ? d.memoryFiles : []).filter((f) => f && typeof f.path === 'string' && f.path && num(f.tokens))
      .sort((a, b) => b.tokens - a.tokens).map((f) => {
        const here = near(f.path);
        return { name: here && here !== f.path ? here : homeShort(f.path), title: homeShort(f.path), tokens: kfmt(f.tokens) };
      });
    const agents = (Array.isArray(d.agents) ? d.agents : []).filter((a) => a && typeof a.name === 'string' && a.name && num(a.tokens))
      .sort((a, b) => b.tokens - a.tokens).map((a) => ({ name: a.name, tokens: kfmt(a.tokens) }));
    const parts = (Array.isArray(d.parts) ? d.parts : []).filter((p) => p && typeof p.label === 'string' && p.label && num(p.tokens))
      .map((p) => ({ label: p.label, since: typeof p.since === 'string' ? p.since : '', line: num(p.count) ? `Injected ${p.count} time${p.count === 1 ? '' : 's'}` : '',
        tokens: kfmt(p.tokens), pct: of ? share(p.tokens, of) : '' }));
    /* The counts by kind of token are the last call's: an agent that gives an account has its categories in their
       place, and before they come nothing, since after a compaction those counts are of the context before it. */
    const kinds = !cats.length && o.breakdown !== true && typeof head.contextBreakdown === 'string' ? head.contextBreakdown.split('\n').filter(Boolean) : [];
    const more = (n) => (n > SHOWN + 1 ? n - SHOWN : 0);
    /* Before the first reply there is nothing to account for, so an agent that gives no account then has not failed. */
    const failed = ask && ask.state === 'failed' && (g.used || cats.length) ? `Couldn’t load context usage: ${ask.reason || 'no answer came'}` : '';
    let message = '';
    if (!failed && o.breakdown === true && !cats.length && ask && ask.state === 'loading') message = LOADING_WORDS;
    else if (!g.used && !cats.length) message = 'Context usage shows after the first reply.';
    const accountModel = typeof d.model === 'string' ? d.model : '';
    const model = modelOf(head, o.models);
    return {
      message, failed, model, modelId: accountModel && accountModel !== model ? accountModel : '',
      figures: g.used ? `${round(g.used)}${g.window ? ` / ${round(g.window)}` : ''} tokens${g.window ? ` (${head.contextReset ? 0 : whole((100 * g.used) / g.window)}%)` : ''}` : '',
      bar, rows, memory: files, memoryMore: more(files.length), agents, agentsMore: more(agents.length), parts, kinds,
    };
  }

  /* ---------- the dialog ---------- */

  /*
   * The dialog over the page. deps:
   *   el(tag, cls, text)   the page's builder
   *   head()        the page's head
   *   ask()         the host's last word on the breakdown asked for ({ state, reason }) or null
   *   breakdown()   whether the agent gives an account of its context when asked (caps.contextUsage)
   *   request()     asks the host for that account again
   *   state()       what compactButton() takes, and `last`, an id of the latest completed compaction, after which the
   *                 dialog asks for the account again as the panel's does
   *   near(path)    a path as the page names it
   *   models()      optional: the page's model list, which names a model of the account's whose id gives no name
   *   compact()     compacts the conversation, as the button does
   *   focusInput()  takes the focus to the message box
   * open(opener) shows the dialog and asks for the account; `opener`, the ring when the keyboard opened it, has the
   * focus back once the dialog closes, else the message box does. refresh() draws it again for a new head or a new word
   * from the host.
   */
  function create(deps) {
    const el = deps.el;
    let cur = null;
    const focusables = () => (cur ? [...cur.box.querySelectorAll('button')].filter((b) => !b.hidden) : []);
    /* Esc closes the dialog before the page would stop the turn with it; Tab goes round its buttons. */
    const onKey = (e) => {
      if (!cur || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) { e.preventDefault(); cur.box.focus(); return; }
      const at = list.indexOf(document.activeElement);
      const next = e.shiftKey ? (at <= 0 ? list[list.length - 1] : list[at - 1]) : (at < 0 || at === list.length - 1 ? list[0] : list[at + 1]);
      e.preventDefault();
      next.focus();
    };
    function close() {
      if (!cur) return;
      const { cover, opener } = cur;
      cur = null;
      cover.remove();
      document.removeEventListener('keydown', onKey, true);
      if (opener && opener.isConnected) opener.focus();
      else if (typeof deps.focusInput === 'function') deps.focusInput();
    }
    function open(opener) {
      if (cur) close();
      const cover = el('div', 'cl-cover cu-cover');
      const box = el('div', 'cl-dialog-box cu-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', 'Context usage');
      box.tabIndex = -1;
      const top = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(Signs.sign('close'));
      x.addEventListener('click', close);
      top.append(el('h2', 'cl-dialog-title', 'Context usage'), x);
      const content = el('div', 'cl-dialog-content cu-content');
      box.append(top, content);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      cover.addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      const st = deps.state ? deps.state() : {};
      cur = { cover, box, content, opener: opener || null, last: st && st.last, more: { memory: false, agents: false } };
      if (deps.breakdown && deps.breakdown()) deps.request();
      fill();
      box.focus();
    }
    function section(title, hint) {
      const sec = el('div', 'cu-section');
      const h = el('div', 'cu-section-head');
      const t = el('span', 'cu-section-title', title);
      t.setAttribute('role', 'heading');
      t.setAttribute('aria-level', '4');
      h.append(t);
      if (hint) h.append(el('span', 'cu-section-hint', hint));
      sec.append(h);
      return sec;
    }
    function details(sec, items, key, more) {
      const list = el('div', 'cu-details');
      const shown = more && !cur.more[key] ? items.slice(0, SHOWN) : items;
      for (const it of shown) {
        const r = el('div', 'cu-detail');
        const name = el('span', 'cu-detail-name', it.name);
        name.setAttribute('role', 'term');
        name.title = it.title || it.name;
        const n = el('span', 'cu-detail-tokens', it.tokens);
        n.setAttribute('role', 'definition');
        r.append(name, n);
        list.append(r);
      }
      sec.append(list);
      if (more) {
        const b = el('button', 'cu-more', cur.more[key] ? 'Show fewer' : `Show ${more} more`);
        b.type = 'button';
        b.dataset.key = `more-${key}`;
        b.setAttribute('aria-expanded', String(!!cur.more[key]));
        b.addEventListener('click', () => { cur.more[key] = !cur.more[key]; fill(); });
        sec.append(b);
      }
    }
    function fill() {
      if (!cur) return;
      const st = (deps.state && deps.state()) || {};
      /* A compaction since the dialog opened changes what fills the window: the account is read again. */
      if (st.last && st.last !== cur.last) {
        cur.last = st.last;
        if (deps.breakdown && deps.breakdown()) deps.request();
      }
      const v = usageView(deps.head(), { ask: deps.ask ? deps.ask() : null, breakdown: !!(deps.breakdown && deps.breakdown()), near: deps.near,
        models: typeof deps.models === 'function' ? deps.models() : [] });
      const c = compactButton(st);
      const hint = deps.memoryHint ? deps.memoryHint() : '';
      /* A head changes many times a turn; the dialog is drawn again only when what it shows does, and the button that had
         the focus has it again. */
      const sig = JSON.stringify([v, c, cur.more, hint]);
      if (sig === cur.sig) return;
      cur.sig = sig;
      const had = document.activeElement && cur.content.contains(document.activeElement) ? document.activeElement.dataset.key || '' : '';
      const out = [];
      const wrap = el('div', 'cu-body');
      if (c) {
        const b = el('button', 'secondary cu-compact', c.label);
        b.type = 'button';
        b.dataset.key = 'compact';
        if (c.disabled) b.setAttribute('aria-disabled', 'true');
        if (c.title) b.title = c.title;
        if (c.working) b.dataset.working = '';
        b.addEventListener('click', () => {
          if (b.getAttribute('aria-disabled') === 'true') return;
          close();
          deps.compact();
        });
        out.push(b);
      }
      if (v.failed) {
        const f = el('p', 'cu-message cu-failed', v.failed);
        f.setAttribute('role', 'alert');
        out.push(f);
      }
      const done = () => {
        wrap.append(...out);
        cur.content.replaceChildren(wrap);
        if (!had) return;
        const again = [...cur.content.querySelectorAll('button')].find((b) => b.dataset.key === had);
        if (again) again.focus();
        else cur.box.focus();
      };
      if (v.message) {
        /* Loading context usage… is marked as working: a Claude Code page writes it after a spinner, as the
           panel's new look does (media/claude-look.css); an OpenCode page writes it as before. */
        const m = el('p', 'cu-message', v.message);
        if (v.message === LOADING_WORDS) m.setAttribute('data-working', '');
        out.push(m);
        done();
        return;
      }
      const top = el('div', 'cu-section cu-top');
      const head = el('div', 'cu-header');
      const m = el('div', 'cu-model', v.model);
      m.setAttribute('role', 'term');
      if (v.modelId) m.title = v.modelId;
      const fig = el('div', 'cu-figures', v.figures);
      fig.setAttribute('role', 'definition');
      head.append(m, fig);
      top.append(head);
      if (v.bar.length) {
        const track = el('div', 'cu-track');
        track.setAttribute('aria-hidden', 'true');
        for (const s of v.bar) {
          const seg = el('div', `cu-seg ${s.sw}`);
          seg.style.width = `${s.width}%`;
          seg.title = s.label;
          track.append(seg);
        }
        top.append(track);
      }
      out.push(top);
      if (v.rows.length) {
        const table = el('div', 'cu-table');
        table.setAttribute('role', 'table');
        table.setAttribute('aria-label', 'Categories');
        const row = (cells, cls) => {
          const r = el('div', `cu-row${cls ? ` ${cls}` : ''}`);
          r.setAttribute('role', 'row');
          r.append(...cells);
          return r;
        };
        const cell = (cls, text, role) => {
          const s = el('span', cls, text);
          if (role) s.setAttribute('role', role);
          return s;
        };
        const pctHead = cell('cu-pct', '', 'columnheader');
        const sign = el('span', '', '%');
        sign.setAttribute('aria-hidden', 'true');
        pctHead.append(sign, el('span', 'cu-hidden', 'Share of context'));
        table.append(row([cell('cu-sw'), cell('cu-name', 'Category', 'columnheader'), cell('cu-tokens', 'Tokens', 'columnheader'), pctHead], 'cu-head'));
        for (const r of v.rows) {
          table.append(row([cell(r.sw ? `cu-sw ${r.sw}` : 'cu-sw'), cell('cu-name', r.label, 'rowheader'),
            cell('cu-tokens', r.tokens, 'cell'), cell('cu-pct', r.pct, 'cell')], r.free ? 'free' : ''));
        }
        out.push(table);
      }
      if (v.kinds.length) {
        const kinds = el('div', 'cu-kinds');
        kinds.append(...v.kinds.map((t) => el('div', 'cu-kind', t)));
        out.push(kinds);
      }
      for (const p of v.parts) {
        const sec = section(p.label, p.since);
        details(sec, [{ name: p.line || p.label, tokens: p.pct ? `${p.tokens} · ${p.pct}` : p.tokens }], 'parts', 0);
        out.push(sec);
      }
      if (v.memory.length) {
        const sec = section('Memory files', hint);
        details(sec, v.memory, 'memory', v.memoryMore);
        out.push(sec);
      }
      if (v.agents.length) {
        const sec = section('Custom agents', '');
        details(sec, v.agents, 'agents', v.agentsMore);
        out.push(sec);
      }
      done();
    }
    return { open, close, refresh: fill, isOpen: () => !!cur };
  }

  return { ringShare, remainingLine, hintLine, ringName, compactButton, usageView, modelOf, swatches, create, gauge, SHOWN, COLOURS };
}));
