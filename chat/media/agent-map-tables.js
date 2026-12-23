// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's tables (media/agent-map-view.js, shown in the picture's place): the picture's sections as
 * tables, from what media/agent-map-graph.js build() gives, so that a table says what the picture draws and nothing
 * else. One table a section, in this order: Supervised by, Waiting on this, Messages, this conversation's rows under
 * way, then Started here as three, its subagents, its background work and its timers, then Manages and Waits on. A
 * section with nothing in it has no table, and this conversation's own card none.
 *
 * A table's columns are what the section's cards and chips say: the name; the parts of a card's second line (what it
 * is, where it is, how long ago); its state, from its dot, and its badges; the count on its line; for a row under way,
 * what it waits on; for a subagent or background work, how long it has run and its tokens where the page gives them
 * (`numbers`, from media/agent-map-detail.js subNumbers and taskNumbers); for background work, its process id and when
 * it started, as its card in the map's list says them (`facts`). A column with nothing in any of its rows is left out,
 * the name's aside. The last column holds the row's buttons, which the view puts there: those of a card in the map's
 * list, a timer's too. What ended is in its table only with `showAll` (Show ended), as the picture draws it.
 *
 * tables(built, { lang, numbers, facts }) returns [{ key, title, columns: [{ key, text }], rows: [{ id, info, ended, cells }] }]:
 * `cells` maps a column's key to its words ('' for none), `info` is built.nodes[id], what a click on the row picks.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapTables = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    en: Object.freeze({
      subagents: 'Subagents', work: 'Background tasks', timers: 'Timers',
      cols: { name: 'Name', details: 'Details', pid: 'PID', started: 'Started', state: 'State', count: 'Count', waits: 'Waits on', rows: 'Rows', ran: 'Time', tokens: 'Tokens', acts: '' },
      state: { working: 'working', needs: 'waiting', background: 'work in the background', idle: 'idle', ended: 'ended', doing: 'doing', waits: 'waiting', asks: 'waits on you' },
      empty: 'Nothing to list: this conversation started nothing and nothing links it to another conversation.',
    }),
    zh: Object.freeze({
      subagents: '子 agent', work: '后台任务', timers: '定时器',
      cols: { name: '名字', details: '说明', pid: 'PID', started: '启动时间', state: '状态', count: '次数', waits: '在等', rows: '行', ran: '用时', tokens: 'tokens', acts: '' },
      state: { working: '在做', needs: '在等', background: '后台在跑', idle: '空闲', ended: '已结束', doing: '在做', waits: '在等', asks: '等你' },
      empty: '没有可列的：这个对话没起任何东西，也没有和别的对话的关系。',
    }),
  });
  const wordsOf = (lang) => (/^zh/i.test(String(lang || '')) ? WORDS.zh : WORDS.en);
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /* The tables, their order and their columns: a section of the picture each, Started here split by what its items are. */
  const CONV = ['name', 'details', 'state', 'count', 'acts'];
  const ORDER = [
    { key: 'supervisedBy', from: 'supervisedBy', cols: CONV },
    { key: 'waitingOnThis', from: 'waitingOnThis', cols: CONV },
    { key: 'messages', from: 'messages', cols: CONV },
    { key: 'rows', from: 'rows', cols: ['name', 'state', 'waits'] },
    { key: 'subagents', from: 'started', kinds: ['sub'], cols: ['name', 'details', 'state', 'ran', 'tokens', 'acts'] },
    { key: 'work', from: 'started', kinds: ['work'], cols: ['name', 'details', 'pid', 'started', 'state', 'ran', 'acts'] },
    { key: 'timers', from: 'started', kinds: ['timer'], cols: ['name', 'details', 'acts'] },
    { key: 'manages', from: 'manages', cols: CONV },
    { key: 'waitsOn', from: 'waitsOn', cols: ['name', 'details', 'rows', 'count', 'acts'] },
  ];

  function tables(built, { lang = 'en', numbers = null, facts = null } = {}) {
    const W = wordsOf(lang);
    if (!built || !Array.isArray(built.sections)) return [];
    const nodes = built.nodes || {};
    const byId = new Map([...(built.cards || []), ...(built.chips || [])].map((x) => [x.id, x]));
    const edges = Array.isArray(built.edges) ? built.edges : [];
    const curves = Array.isArray(built.curves) ? built.curves : [];
    /* The count on the line that joins item `id` to this conversation or to the rows, as the picture writes it. */
    const countOf = (id) => {
      for (const e of edges) if ((e.from === id || e.to === id) && e.label) return str(e.label);
      return '';
    };
    /* The rows whose lines come into item `id`: their numbers, as the picture's lines (and buses) join them. */
    const rowsInto = (id) => {
      const out = [];
      for (const e of edges) {
        if (e.to !== id) continue;
        for (const r of e.bus || [e.from]) if (nodes[r] && nodes[r].kind === 'row' && !out.includes(nodes[r].row)) out.push(nodes[r].row);
      }
      return out.join(', ');
    };
    /* What row `id` waits on: the names of what its line, its bus or its curve comes into. */
    const waitsOf = (id) => {
      const to = [];
      for (const e of edges) if (e.from === id || (e.bus || []).includes(id)) to.push(e.to);
      for (const c of curves) if (c.from === id) to.push(c.to);
      return to.map((t) => { const x = byId.get(t), n = nodes[t] || {}; return str((x && (x.title || x.text)) || n.title); }).filter(Boolean).join(', ');
    };
    const stateOf = (x, info) => {
      if (info.kind === 'row') {
        const cls = str(x.cls);
        return cls === 'am-doing' ? W.state.doing : cls === 'am-asks' ? W.state.asks : W.state.waits;
      }
      const ended = str(x.cls).split(' ').includes('am-ended');
      const dot = ended ? W.state.ended : x.dot ? W.state[x.dot] || '' : '';
      const badges = (x.badges || []).map((b) => str(b.text)).filter(Boolean);
      return [dot, ...badges].filter(Boolean).join(' · ');
    };
    const out = [];
    for (const t of ORDER) {
      const sec = built.sections.find((s) => s.key === t.from);
      if (!sec) continue;
      const rows = [];
      for (const id of sec.ids) {
        const info = nodes[id];
        const x = byId.get(id);
        if (!info || !x || info.kind === 'ended' || info.kind === 'me') continue;
        if (t.kinds && !t.kinds.includes(info.kind)) continue;
        const nums = (info.kind === 'sub' || info.kind === 'work') && typeof numbers === 'function' ? (numbers(info) || []) : [];
        const said = info.kind === 'work' && typeof facts === 'function' ? (facts(info) || {}) : {};
        const cells = {
          name: str(x.title || x.text),
          details: str(x.meta),
          pid: str(said.pid),
          started: str(said.started),
          state: stateOf(x, info),
          count: countOf(id),
          waits: info.kind === 'row' ? waitsOf(id) : '',
          rows: rowsInto(id),
          ran: str(nums[0]),
          tokens: str(nums[1]),
          acts: '',
        };
        rows.push({ id, info, ended: str(x.cls).split(' ').includes('am-ended'), cells });
      }
      if (!rows.length) continue;
      const title = t.key === 'subagents' || t.key === 'work' || t.key === 'timers' ? W[t.key] : str(sec.text);
      const cols = t.cols.filter((k) => k === 'name' || k === 'acts' || rows.some((r) => r.cells[k]));
      out.push({ key: t.key, title, columns: cols.map((k) => ({ key: k, text: W.cols[k] })), rows });
    }
    return out;
  }

  return { tables, wordsOf, WORDS, ORDER };
}));
