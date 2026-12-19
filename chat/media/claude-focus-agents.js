// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's rows of the subagents that run, on a Claude Code page, as the Claude Code panel's new look draws them
 * under the row of a run of folded calls, whether that run is folded or open (claude-focus-agents.css lays them out):
 *
 *   which      each subagent of the agent map that still runs, in the foreground or the background, under the run that
 *              holds the Agent call that started it, in the order of the calls; one whose call is in no run goes under
 *              the last run, after those of its own, the oldest first; with no run at all they go after the log's rows
 *   a row      a dot like a call at work, the subagent's title and, after a colon, what it is at unless that is its
 *              title (its summary, else its latest step in short); at its right, in small type, its tokens and calls
 *              once the program has counted its tokens, then how long it has run; while one of its requests waits, a
 *              dot that waits and "Needs input" after the time. It cannot be clicked.
 *   many       more than MOST_ALONE under one run: the first MOST_SHOWN, then one row "+N more agents" with the rest's
 *              tokens and calls added up and their times added up, "combined"
 *
 *   group(lines, subs, subOfCall)  { byRun: Map(run key → [subagent]), tail: [subagent] }: `lines` the page's Focus view
 *                                  lines by key (chat.js focusLines()), `subs` the agent map's subagents, `subOfCall(id)`
 *                                  the subagent the call of row `id` started, or null
 *   label(sub, step)               a row's words; `step(progress)` what the subagent is at in short
 *   numbers(sub, now)              { tokens, tools, time }, tokens and tools '' until its tokens are counted
 *   split(list)                    { shown, more }: the subagents drawn a row each, and the rest
 *   moreLabel(n), moreNumbers(list, now)   the last row's words and numbers
 *   tokenWords(n), took(ms)        a count of tokens and a span of time as the panel writes them: "1.2k", "21.5M";
 *                                  "9s", "2m 5s", "1h 12m"
 *   rows({ doc, step, waits, now }) the rows themselves: paint(groups) builds them and fills in their words;
 *   under(key), the rows of a
 *                                  run, which media/focus-view.js puts under its line; tail(), the rows after the log;
 *                                  tick() writes their times again; clear() takes them out
 *
 * The parts without a DOM can be required by the tests; the page loads the file as window.ClaudeFocusAgents before
 * chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeFocusAgents = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* Up to this many under a run get a row each; past it the first MOST_SHOWN do, and one row counts the rest. */
  const MOST_ALONE = 4;
  const MOST_SHOWN = 3;
  /* Shown after the time of a subagent that has a request waiting. */
  const NEEDS_INPUT = 'Needs input';

  const count = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
  const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

  function tokenWords(n) {
    const v = count(n);
    if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
    if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
    return String(v);
  }

  function took(ms) {
    const span = Math.max(0, Number(ms) || 0);
    const minutes = Math.floor(span / 60000);
    if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
    const s = Math.floor(span / 1000);
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
  }

  /* How long subagent `s` has run at `now`, in milliseconds: from its start, none before it. */
  const ran = (s, now) => (count(s && s.startMs) ? Math.max(0, now - count(s.startMs)) : 0);
  /* How many calls subagent `s` has made, by its progress count. */
  const usesOf = (s) => count(s && s.progress && s.progress.toolUses);

  function group(lines, subs, subOfCall) {
    const byRun = new Map();
    const running = (Array.isArray(subs) ? subs : []).filter((x) => x && typeof x === 'object' && x.ended !== true);
    if (!running.length) return { byRun, tail: [] };
    const live = new Set(running);
    const taken = new Set();
    let last = '';
    for (const [key, line] of lines || []) {
      last = key;
      for (const id of (line && Array.isArray(line.ids) ? line.ids : [])) {
        const s = typeof subOfCall === 'function' ? subOfCall(id) : null;
        if (!s || !live.has(s) || taken.has(s)) continue;
        taken.add(s);
        if (!byRun.has(key)) byRun.set(key, []);
        byRun.get(key).push(s);
      }
    }
    const rest = running.filter((s) => !taken.has(s)).sort((a, b) => count(a.startMs) - count(b.startMs));
    if (!rest.length) return { byRun, tail: [] };
    if (!last) return { byRun, tail: rest };
    byRun.set(last, [...(byRun.get(last) || []), ...rest]);
    return { byRun, tail: [] };
  }

  function label(sub, step) {
    const s = sub && typeof sub === 'object' ? sub : {};
    const title = String(s.title || '');
    const p = s.progress && typeof s.progress === 'object' ? s.progress : null;
    const at = (p && typeof p.summary === 'string' && p.summary) || (p && typeof step === 'function' ? String(step(p) || '') : '');
    return !at || at === title ? title : `${title}: ${at}`;
  }

  function numbers(sub, now) {
    const tokens = count(sub && sub.tokens);
    return { tokens: tokens ? `${tokenWords(tokens)} tokens` : '', tools: tokens ? plural(usesOf(sub), 'tool') : '', time: took(ran(sub, now)) };
  }

  function split(list) {
    const all = Array.isArray(list) ? list : [];
    return all.length <= MOST_ALONE ? { shown: all, more: [] } : { shown: all.slice(0, MOST_SHOWN), more: all.slice(MOST_SHOWN) };
  }

  const moreLabel = (n) => { const v = count(n); return `+${v} more ${v === 1 ? 'agent' : 'agents'}`; };

  function moreNumbers(list, now) {
    const all = Array.isArray(list) ? list : [];
    const tokens = all.reduce((n, s) => n + count(s && s.tokens), 0);
    const uses = all.reduce((n, s) => n + usesOf(s), 0);
    const time = `${took(all.reduce((n, s) => n + ran(s, now), 0))} combined`;
    return { tokens: tokens ? `${tokenWords(tokens)} tokens` : '', tools: tokens ? plural(uses, 'tool') : '', time };
  }

  /*
   * The rows on the page. `doc` makes them; `step(progress)` as for label(); `waits(sub)` whether one of its requests
   * waits; `now()` the time to count from. A subagent keeps its row as it moves from one run to another; a run keeps
   * its "+N more agents" row while it has one.
   */
  function rows({ doc, step = null, waits = () => false, now = () => Date.now() }) {
    const own = new Map();
    const extra = new Map();
    let byRun = new Map();
    let tailList = [];
    let timer = 0;
    const make = (tag, cls, text) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    function rowEl() {
      const el = make('div', 'focus-sub');
      const words = make('label', 'focus-sub-words');
      const nums = make('span', 'focus-sub-numbers');
      const tokens = make('i', 'focus-sub-tokens');
      const tools = make('i', 'focus-sub-tools');
      const time = make('i', 'focus-sub-time');
      const took = make('span', 'focus-sub-took');
      const asks = make('span', 'focus-sub-asks', ' \u00b7 ');
      asks.append(make('b', '', NEEDS_INPUT));
      asks.hidden = true;
      time.append(took, asks);
      nums.append(tokens, tools, time);
      el.append(words, nums);
      return { el, words, tokens, tools, took, asks };
    }
    const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    function write(r, n, waiting) {
      put(r.tokens, n.tokens ? `${n.tokens} \u00b7 ` : '');
      put(r.tools, n.tools ? `${n.tools} \u00b7 ` : '');
      put(r.took, n.time);
      r.tokens.hidden = !n.tokens;
      r.tools.hidden = !n.tools;
      r.asks.hidden = !waiting;
    }
    function paintOne(r, sub, at) {
      const waiting = !!waits(sub);
      r.el.classList.toggle('waiting', waiting);
      if (waiting) r.el.setAttribute('data-waiting', ''); else r.el.removeAttribute('data-waiting');
      put(r.words, label(sub, step));
      write(r, numbers(sub, at), waiting);
    }
    function paintMore(r, list, at) {
      r.el.classList.add('focus-sub-more');
      put(r.words, moreLabel(list.length));
      write(r, moreNumbers(list, at), false);
    }
    const idOf = (s) => String(s.key || s.id || '');
    function paint(groups) {
      const g = groups && typeof groups === 'object' ? groups : { byRun: new Map(), tail: [] };
      byRun = g.byRun instanceof Map ? g.byRun : new Map();
      tailList = Array.isArray(g.tail) ? g.tail : [];
      const at = now();
      const keep = new Set();
      const keepMore = new Set();
      const draw = (key, list) => {
        const { shown, more } = split(list);
        for (const s of shown) {
          const id = idOf(s);
          let r = own.get(id);
          if (!r) { r = rowEl(); own.set(id, r); }
          r.sub = s;
          keep.add(id);
          paintOne(r, s, at);
        }
        if (more.length) {
          let r = extra.get(key);
          if (!r) { r = rowEl(); extra.set(key, r); }
          r.list = more;
          keepMore.add(key);
          paintMore(r, more, at);
        }
      };
      for (const [key, list] of byRun) draw(key, list);
      draw('', tailList);
      for (const [id, r] of own) if (!keep.has(id)) { r.el.remove(); own.delete(id); }
      for (const [key, r] of extra) if (!keepMore.has(key)) { r.el.remove(); extra.delete(key); }
      const any = own.size > 0 || extra.size > 0;
      if (any && !timer && typeof setInterval === 'function') timer = setInterval(tick, 1000);
      if (!any && timer) { clearInterval(timer); timer = 0; }
    }
    const elsOf = (list, key) => {
      const { shown, more } = split(list);
      const out = shown.map((s) => own.get(idOf(s))).filter(Boolean).map((r) => r.el);
      if (more.length && extra.get(key)) out.push(extra.get(key).el);
      return out;
    };
    function tick() {
      const at = now();
      for (const r of own.values()) if (r.sub) write(r, numbers(r.sub, at), !!waits(r.sub));
      for (const r of extra.values()) if (r.list) write(r, moreNumbers(r.list, at), false);
    }
    return {
      paint,
      tick,
      under: (key) => (byRun.has(key) ? elsOf(byRun.get(key), key) : []),
      tail: () => elsOf(tailList, ''),
      clear() {
        for (const r of own.values()) r.el.remove();
        for (const r of extra.values()) r.el.remove();
        own.clear();
        extra.clear();
        byRun = new Map();
        tailList = [];
        if (timer) { clearInterval(timer); timer = 0; }
      },
    };
  }

  return { MOST_ALONE, MOST_SHOWN, NEEDS_INPUT, tokenWords, took, group, label, numbers, split, moreLabel, moreNumbers, rows };
}));
