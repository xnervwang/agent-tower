// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * tables(built, { lang, numbers, facts }) returns [{ key, title, columns: [{ key, text, tip }], rows: [{ id, info, ended, cells, tips }], count }]:
 * `cells` maps a column's key to its words ('' for none), `info` is built.nodes[id], what a click on the row picks;
 * `tips` maps a column's key to the hover of its cell where that says more than the words (what a badge or a count
 * counts, a row's question and since when it waits, the rows that wait on the item, the full time it started), and a
 * column's `tip` says what Count, Rows and Time count. `count` is how many the table lists, for its heading: a row of
 * subagents of one title counts as each of them.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapTables = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const WORDS = Object.freeze({
    en: Object.freeze({
      subagents: 'Subagents', work: 'Background tasks', timers: 'Scheduled',
      cols: { name: 'Name', details: 'Details', pid: 'PID', started: 'Started', state: 'State', count: 'Count', waits: 'Waits on', rows: 'Rows', ran: 'Time', tokens: 'Tokens', acts: '' },
      state: { working: 'working', needs: 'waiting', background: 'work in the background', idle: 'idle', ended: 'ended', doing: 'doing', waits: 'waiting', asks: 'waits on you' },
      empty: 'Nothing to list: this conversation started nothing and nothing links it to another conversation.',
      /* The hovers of the column headers that say what their column counts, and of the cells. */
      colTips: { count: 'Count: the rows on its line, or the messages', rows: 'Rows: the rows of this conversation that wait on it', ran: 'Time: how long it has run' },
      badge: { you: (t) => `${t}: its rows that wait on your answer`, unknown: (t) => `${t}: its rows that wait on a conversation the plan does not name`,
        same: (t) => `${t}: ${t.replace(/^\u00d7/, '')} subagents with this title, in one row` },
      counted: { rows: (n) => `${n} ${Number(n) === 1 ? 'row' : 'rows'} on its line`, messages: (n) => `${n} ${Number(n) === 1 ? 'message' : 'messages'}` },
      question: (q) => `Question: ${q}`, since: (t) => `Since ${t}`, started: (t) => `Started ${t}`,
    }),
    zh: Object.freeze({
      subagents: '子 agent', work: '后台任务', timers: '定时',
      cols: { name: '名字', details: '说明', pid: 'PID', started: '启动时间', state: '状态', count: '次数', waits: '在等', rows: '行', ran: '用时', tokens: 'tokens', acts: '' },
      state: { working: '在做', needs: '在等', background: '后台在跑', idle: '空闲', ended: '已结束', doing: '在做', waits: '在等', asks: '等你' },
      empty: '没有可列的：这个对话没起任何东西，也没有和别的对话的关系。',
      colTips: { count: '次数：它那条线上的行数，或消息条数', rows: '行：本对话在等它的那些行', ran: '用时：它已经跑了多久' },
      badge: { you: (t) => `${t}：它在等你回答的行`, unknown: (t) => `${t}：它在等计划没写名字的对话的行`,
        same: (t) => `${t}：${t.replace(/^\u00d7/, '')} 个同名的子 agent，合在一行` },
      counted: { rows: (n) => `线上有 ${n} 行`, messages: (n) => `${n} 条消息` },
      question: (q) => `问题：${q}`, since: (t) => `开始等于 ${t}`, started: (t) => `开始于 ${t}`,
    }),
    'zh-tw': Object.freeze({
      subagents: '子代理', work: '背景任務', timers: '排程',
      cols: { name: '名稱', details: '說明', pid: 'PID', started: '啟動時間', state: '狀態', count: '次數', waits: '在等', rows: '行', ran: '用時', tokens: 'tokens', acts: '' },
      state: { working: '在做', needs: '在等', background: '背景在執行', idle: '閒置', ended: '已結束', doing: '在做', waits: '在等', asks: '等你' },
      empty: '沒有可列的：這個對話沒啟動任何東西，也沒有和別的對話的關係。',
      colTips: { count: '次數：它那條線上的行數，或訊息則數', rows: '行：本對話在等它的那些行', ran: '用時：它已經執行了多久' },
      badge: { you: (t) => `${t}：它在等你回答的行`, unknown: (t) => `${t}：它在等計畫沒寫名字的對話的行`,
        same: (t) => `${t}：${t.replace(/^\u00d7/, '')} 個同名的子代理，合在一列` },
      counted: { rows: (n) => `線上有 ${n} 行`, messages: (n) => `${n} 則訊息` },
      question: (q) => `問題：${q}`, since: (t) => `開始等於 ${t}`, started: (t) => `開始於 ${t}`,
    }),
  });
  /* The words for `lang`, the plan bar's language (chat.js planLanguage): Traditional Chinese for Taiwan, Hong Kong,
     Macau and zh-Hant as the plan bar tells them apart, Simplified for any other Chinese, English otherwise. */
  const wordsOf = (lang) => (/^zh[-_](tw|hk|mo|hant)\b/i.test(String(lang || '')) ? WORDS['zh-tw'] : /^zh/i.test(String(lang || '')) ? WORDS.zh : WORDS.en);
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const p2 = (n) => (n < 10 ? '0' : '') + n;
  /* The full date and time of `ms`, for a hover: 2026-12-23 14:05. */
  const full = (ms) => { if (!(ms > 0)) return ''; const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const lines = (...parts) => parts.flat().map((x) => str(x)).filter(Boolean).join('\n');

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
    /* The count on the line that joins item `id` to this conversation or to the rows, as the picture writes it, and the
       line it is on. */
    const lineOf = (id) => edges.find((e) => (e.from === id || e.to === id) && e.label) || null;
    const countOf = (id) => { const e = lineOf(id); return e ? str(e.label) : ''; };
    /* The rows whose lines come into item `id`, as the picture's lines (and buses) join them. */
    const rowIdsInto = (id) => {
      const out = [];
      for (const e of edges) {
        if (e.to !== id) continue;
        for (const r of e.bus || [e.from]) if (nodes[r] && nodes[r].kind === 'row' && !out.includes(r)) out.push(r);
      }
      return out;
    };
    const rowsInto = (id) => rowIdsInto(id).map((r) => nodes[r].row).join(', ');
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
          /* A card's second line given as several ways of saying it, longest first (a timer's), is the longest here. */
          details: str(Array.isArray(x.meta) ? x.meta[0] : x.meta),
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
        /* The hovers of the cells that say more than their words: what each badge counts, a row's question and since
           when it waits, the rows that wait on an item, what a count counts, when it started. */
        const counted = lineOf(id);
        const startMs = Number(info.startMs) > 0 ? Number(info.startMs) : 0;
        const tips = {
          state: lines(cells.state, (x.badges || []).map((b) => (W.badge[b.kind] ? W.badge[b.kind](str(b.text)) : ''))),
          waits: info.kind === 'row' ? lines(cells.waits, info.question ? W.question(str(info.question)) : '', Number(info.since) > 0 ? W.since(full(Number(info.since))) : '') : '',
          rows: lines(rowIdsInto(id).map((r) => `${nodes[r].row}. ${str(nodes[r].title)}`)),
          count: counted ? (counted.kind === 'relay' ? W.counted.messages(str(counted.label)) : W.counted.rows(str(counted.label))) : '',
          started: startMs ? full(startMs) : '',
          ran: cells.ran && startMs ? lines(cells.ran, W.started(full(startMs))) : '',
        };
        rows.push({ id, info, ended: str(x.cls).split(' ').includes('am-ended'), cells, tips });
      }
      if (!rows.length) continue;
      const title = t.key === 'subagents' || t.key === 'work' || t.key === 'timers' ? W[t.key] : str(sec.text);
      const cols = t.cols.filter((k) => k === 'name' || k === 'acts' || rows.some((r) => r.cells[k]));
      /* How many it lists: a row of subagents of one title (its ×n badge) counts as each of them, as the background
         pill counts subagents. */
      const count = rows.reduce((n, r) => {
        const same = (byId.get(r.id).badges || []).find((b) => b.kind === 'same');
        return n + (same ? Number(str(same.text).replace(/^\u00d7/, '')) || 1 : 1);
      }, 0);
      out.push({ key: t.key, title, columns: cols.map((k) => ({ key: k, text: W.cols[k], tip: W.colTips[k] || '' })), rows, count });
    }
    return out;
  }

  return { tables, wordsOf, WORDS, ORDER };
}));
