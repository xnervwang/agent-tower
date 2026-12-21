// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's picture as Mermaid flowchart code: this conversation in the middle, what it started (subagents,
 * background work, workers, timers) from the agent map the page holds, and what links it to other conversations from
 * the host's 'agentLinks' (core.depGraph.of(); chat-panel.js postLinks): its supervisors, the conversations it
 * supervises, relays and messages, the conversations whose plan rows wait on it, and its own plan rows that are doing or
 * waiting, each waiting row joined to what it waits on. media/agent-map-view.js lays the code out with mermaid and makes
 * the nodes clickable by the ids given here.
 *
 * build({ map, links, me, showAll, palette }) returns { code, nodes }: `nodes` maps each Mermaid node id ('n0', 'n1'…)
 * to what it stands for, { kind, title, tip, key?, sourceId?, sessionId?, detail?, row?, keys? }, `kind` being 'me',
 * 'conv', 'sub', 'work', 'timer', 'row', 'you', 'unknown', 'outside', 'ended' or 'more'. `detail` is the agent map key of
 * the item whose details a click shows. Nothing here reads the page: the tests load it directly.
 *
 * Edges by kind: what this conversation started, solid; a lead supervisor, thick; an observing supervisor, dotted; a
 * relay or a message, dashed; a wait, dotted in the wait colour, red where two conversations wait on each other; a plan
 * row hangs off the conversation on a thin line. Running work is always drawn; what ended is folded into one node
 * unless `showAll`.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapGraph = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TITLE_CHARS = 28;
  /* At most this many other conversations are drawn; the rest are one node that says how many. */
  const MAX_CONVS = 14;
  /* At most this many items of one kind of work are drawn. */
  const MAX_ITEMS = 12;
  const DEFAULT_PALETTE = Object.freeze({
    accent: '#d97757', ink: '#cccccc', line: '#8a8a8a', paper: '#1e1e1e', soft: '#2a2a2a',
    yellow: '#e5c07b', red: '#e5484d', wait: '#d18616', green: '#3fb950', blue: '#4f8ff7', dim: '#6e6e6e',
  });
  const WHERE_WORDS = Object.freeze({ here: 'this window', window: 'another window', background: 'Tower background', none: 'not open' });
  const WAIT_WORDS = Object.freeze({ build: 'CI or a build', someone: 'someone', other: 'something else' });

  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const cut = (text, n = TITLE_CHARS) => {
    const t = str(text).replace(/\s+/g, ' ').trim();
    const chars = [...t];
    return chars.length > n ? `${chars.slice(0, n - 1).join('')}…` : t;
  };
  /* Text for inside a quoted Mermaid label: the characters Mermaid would read as syntax or markup written as its
     entity codes (#quot; and #<number>;). */
  const esc = (text) => str(text).replace(/[#"<>&`|\\]/g, (c) => (c === '"' ? '#quot;' : `#${c.charCodeAt(0)};`));
  const label = (...lines) => lines.filter(Boolean).map(esc).join('<br>');
  /* Edge labels are kept to words, digits and a few signs. */
  const edgeWords = (text) => str(text).replace(/[^\w\s×·:+?-]/g, '').trim();
  const whereOf = (w) => {
    const kind = w && typeof w === 'object' ? str(w.kind) : str(w);
    if (kind === 'window' && w && w.label) return cut(w.label, 24);
    return WHERE_WORDS[kind] || '';
  };
  const whereClass = (w) => {
    const kind = w && typeof w === 'object' ? str(w.kind) : str(w);
    return kind === 'here' ? 'convHere' : kind === 'window' ? 'convWindow' : kind === 'background' ? 'convBg' : 'convNone';
  };

  /* The ended entries of the map's lists, and those still running. A Codex subagent has a dot and no `ended`. */
  const ended = (e) => e.ended === true || (e.kind === 'subagent' && e.dot === 'stopped') || (e.kind === 'session' && ['done', 'failed', 'stopped', 'died'].includes(e.state));

  function build({ map = null, links = null, me = {}, showAll = false, palette = null } = {}) {
    const P = Object.assign({}, DEFAULT_PALETTE, palette || {});
    /* Closer than mermaid's default spacing and a size smaller than the reply's text, so that more of the map fits. */
    const lines = ['%%{init: {"flowchart": {"nodeSpacing": 26, "rankSpacing": 52, "padding": 8}, "themeVariables": {"fontSize": "12px"}}}%%', 'flowchart LR'];
    const nodes = {};
    const classes = new Map();
    const linkStyles = [];
    let seq = 0;
    let edges = 0;
    const node = (shape, text, cls, info) => {
      const id = `n${seq++}`;
      const [open, close] = shape;
      lines.push(`  ${id}${open}"${text}"${close}`);
      if (cls) { if (!classes.has(cls)) classes.set(cls, []); classes.get(cls).push(id); }
      nodes[id] = info;
      return id;
    };
    /* An edge `a` to `b`: `arrow` is Mermaid's ('-->', '==>', '-.->', '---'), `words` its label, `style` the
       linkStyle that sets it apart. */
    const edge = (a, b, arrow, words, style) => {
      const w = edgeWords(words);
      lines.push(`  ${a} ${arrow}${w ? `|${w}|` : ''} ${b}`);
      if (style) linkStyles.push(`  linkStyle ${edges} ${style}`);
      edges++;
    };
    /* Mermaid's brackets for each shape, around the quoted label. */
    const SHAPES = { stadium: ['([', '])'], round: ['(', ')'], rect: ['[', ']'], flag: ['>', ']'], hex: ['{{', '}}'], circle: ['((', '))'], sub: ['[[', ']]'] };
    const shape = (k) => SHAPES[k];

    const m = map && typeof map === 'object' ? map : {};
    const l = links && typeof links === 'object' ? links : null;
    const meTitle = cut(me.title || (l && l.title) || 'This conversation', 34);
    const meDot = str(me.dot);
    const center = node(shape('stadium'), label(meTitle, meDot === 'waiting' ? 'this conversation · waits on you' : meDot === 'working' ? 'this conversation · working' : 'this conversation'),
      meDot === 'waiting' ? 'meWaits' : 'me', { kind: 'me', title: me.title || '', tip: me.title || '', detail: 'me' });

    /* Other conversations, one node each however many ways they are linked. */
    const convs = new Map();
    let moreConvs = 0;
    const convNode = (c, extra = '') => {
      const key = str(c.key) || `${str(c.sourceId)}:${str(c.sessionId)}`;
      if (convs.has(key)) return convs.get(key);
      if (convs.size >= MAX_CONVS) { moreConvs++; return ''; }
      const words = [cut(c.title || '(untitled)'), [whereOf(c.where), extra].filter(Boolean).join(' · ')];
      const cls = Number(c.waitsUser) > 0 ? 'convYou' : whereClass(c.where);
      const id = node(shape('stadium'), label(...words), cls, {
        kind: 'conv', key, sourceId: str(c.sourceId), sessionId: str(c.sessionId), title: str(c.title), tip: [str(c.title), whereOf(c.where)].filter(Boolean).join('\n') });
      convs.set(key, id);
      return id;
    };

    /* What started this conversation's work and is still linked to it: its supervisors on the left. */
    if (l) {
      for (const s of list(l.supervisors)) {
        const id = convNode(s, s.lead ? 'lead supervisor' : 'observes');
        if (!id) continue;
        if (s.lead) edge(id, center, '==>', 'supervises', `stroke:${P.accent},stroke-width:2.5px`);
        else edge(id, center, '-->', 'observes', `stroke:${P.line},stroke-dasharray:2 4`);
      }
    }

    /* The work it started: subagents (the same title running more than once drawn once, ×n), background work, workers,
       claude --bg sessions; then the timers. */
    const endedItems = [];
    const subs = list(m.subagents);
    const running = subs.filter((s) => !ended(s));
    const groups = new Map();
    for (const s of running) {
      const k = str(s.title) || 'Subagent';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
    let drawnItems = 0;
    for (const [title, same] of groups) {
      if (drawnItems++ >= MAX_ITEMS) { endedItems.push(...same); continue; }
      const first = same[0];
      const waiting = same.some((s) => s.dot === 'waiting' || s.waiting === true);
      const id = node(shape('round'), label(cut(title) + (same.length > 1 ? ` ×${same.length}` : ''), waiting ? 'subagent · waits' : 'subagent'), waiting ? 'subWaits' : 'sub', {
        kind: 'sub', title, tip: same.map((s) => s.title || 'Subagent').join('\n'), detail: str(first.key), keys: same.map((s) => str(s.key)),
        sourceId: str(first.source), sessionId: first.source ? str(first.id) : '' });
      edge(center, id, '-->', '', '');
    }
    endedItems.push(...subs.filter(ended));
    const workKinds = [
      ['background', 'background'], ['detached', 'detached'], ['runs', 'opencode run'], ['codexExec', 'codex exec'],
      ['workers', 'claude -p'], ['claudeWorkers', 'claude -p'], ['claudeBg', 'claude --bg'], ['sessions', 'claude --bg'],
    ];
    for (const [field, kindWords] of workKinds) {
      const items = list(m[field]);
      let n = 0;
      for (const e of items) {
        if (ended(e)) { endedItems.push(e); continue; }
        if (n++ >= MAX_ITEMS) continue;
        const what = cut(e.title || e.task || e.command || e.name || e.sessionId || kindWords);
        const id = node(shape('rect'), label(what, kindWords), 'work', {
          kind: 'work', title: what, tip: str(e.commandLine || e.command || e.title || e.task || ''), detail: str(e.key), field });
        edge(center, id, '-->', '', '');
      }
    }
    const timers = [
      ...list(m.scheduled).map((e) => ({ e, words: cut(e.prompt || 'Scheduled prompt'), kind: 'scheduled prompt' })),
      ...list(m.wakeups).map((e) => ({ e, words: cut(e.prompt || 'Wake-up'), kind: 'wake-up' })),
      ...list(m.schedules).map((e) => ({ e, words: cut(e.name || 'Scheduled task'), kind: 'scheduled task' })),
      ...(m.goal && typeof m.goal === 'object' ? [{ e: m.goal, words: cut(m.goal.objective || 'Goal'), kind: `goal · ${str(m.goal.status)}` }] : []),
    ];
    for (const t of timers.slice(0, MAX_ITEMS)) {
      const id = node(shape('flag'), label(t.words, t.kind), 'timer', { kind: 'timer', title: t.words, tip: str(t.e.prompt || t.e.objective || t.e.name || ''), detail: str(t.e.key) });
      edge(id, center, '-.->', '', `stroke:${P.dim}`);
    }
    if (endedItems.length) {
      if (showAll) {
        for (const e of endedItems.slice(0, MAX_ITEMS * 2)) {
          const what = cut(e.title || e.task || e.command || 'Ended');
          const id = node(shape('round'), label(what, e.status === 'failed' || e.state === 'failed' ? 'failed' : 'ended'), 'ended', {
            kind: e.kind === 'subagent' ? 'sub' : 'work', title: what, tip: str(e.summary || e.result || e.title || ''), detail: str(e.key),
            sourceId: str(e.source), sessionId: e.source ? str(e.id) : '' });
          edge(center, id, '-->', '', `stroke:${P.dim}`);
        }
      }
      const id = node(shape('rect'), label(showAll ? 'Hide ended' : `${endedItems.length} ended`), 'more', { kind: 'ended', title: '', tip: showAll ? 'Fold what ended' : 'Show what ended' });
      edge(center, id, '---', '', `stroke:${P.dim},stroke-dasharray:2 3`);
    }

    if (l) {
      /* The conversations it supervises. */
      for (const c of list(l.manages)) {
        const extra = [Number(c.waitsUser) > 0 ? `waits on you ${Number(c.waitsUser)}` : '', Number(c.doing) > 0 ? `doing ${Number(c.doing)}` : ''].filter(Boolean).join(' · ');
        const id = convNode(c, extra);
        if (!id) continue;
        if (c.lead !== false) edge(center, id, '==>', 'supervises', `stroke:${P.accent},stroke-width:2.5px`);
        else edge(center, id, '-->', 'observes', `stroke:${P.line},stroke-dasharray:2 4`);
      }
      /* Relays and messages. */
      for (const r of list(l.relays)) {
        const id = convNode(r);
        if (!id) continue;
        const words = `relayed${Number(r.count) > 1 ? ` ×${Number(r.count)}` : ''}`;
        if (r.direction === 'out') edge(center, id, '-.->', words, `stroke:${P.blue}`);
        else edge(id, center, '-.->', words, `stroke:${P.blue}`);
      }
      for (const t of list(l.talks)) {
        const id = convNode(t);
        if (!id) continue;
        edge(id, center, '-.-', `${Number(t.count) || 1} messages`, `stroke:${P.blue}`);
      }
      /* Which conversations wait on each other: a row of this plan waiting on one that has rows waiting on this one. */
      const mutual = new Set(list(l.rows).filter((r) => r.awaits && r.awaits.kind === 'session' && r.awaits.mutual).map((r) => str(r.awaits.key)));
      const waitedKeys = new Set(list(l.waitedBy).map((w) => str(w.key)));
      for (const r of list(l.rows)) if (r.awaits && r.awaits.kind === 'session' && waitedKeys.has(str(r.awaits.key))) mutual.add(str(r.awaits.key));
      const waitStyle = (key) => (mutual.has(key) ? `stroke:${P.red},stroke-width:2.5px` : `stroke:${P.wait},stroke-width:1.5px,stroke-dasharray:2 3`);
      for (const w of list(l.waitedBy)) {
        const id = convNode(w);
        if (!id) continue;
        const n = list(w.rows).length;
        edge(id, center, '-.->', `waits${n > 1 ? ` ×${n}` : ''}`, waitStyle(str(w.key)));
      }
      /* Its own plan rows that are doing or waiting, and what each waiting one waits on. */
      const rows = list(l.rows).filter((r) => r.state === 'doing' || r.state === 'waiting');
      const rowIds = new Map();
      let you = '', unknown = '';
      const outside = new Map();
      for (const r of rows) {
        const asks = r.state === 'waiting' && r.waitingOn === 'user';
        const cls = r.state === 'doing' ? 'rowDoing' : asks ? 'rowYou' : 'rowWaits';
        const id = node(shape('sub'), label(`${str(r.number)}. ${cut(r.title, 26)}`, r.state), cls, {
          kind: 'row', row: str(r.number), title: str(r.title), tip: [`${str(r.number)}. ${str(r.title)}`, asks && r.question ? `Asks: ${str(r.question)}` : ''].filter(Boolean).join('\n') });
        rowIds.set(str(r.number), id);
        edge(center, id, '---', '', `stroke:${P.dim}`);
      }
      for (const r of rows) {
        if (r.state !== 'waiting') continue;
        const from = rowIds.get(str(r.number));
        const a = r.awaits && typeof r.awaits === 'object' ? r.awaits : null;
        if (r.waitingOn === 'user') {
          if (!you) you = node(shape('hex'), label('You'), 'you', { kind: 'you', title: 'You', tip: '' });
          if (r.question) nodes[you].tip = [nodes[you].tip, str(r.question)].filter(Boolean).join('\n');
          edge(from, you, '-.->', 'asks', `stroke:${P.yellow},stroke-width:1.5px,stroke-dasharray:2 3`);
        } else if (a && a.kind === 'session') {
          const id = convNode(a);
          if (id) edge(from, id, '-.->', mutual.has(str(a.key)) ? 'waits · each other' : 'waits', waitStyle(str(a.key)));
        } else if (a && a.kind === 'row') {
          let to = rowIds.get(str(a.row));
          if (!to) {
            to = node(shape('sub'), label(`${str(a.row)}. ${cut(a.title || '', 26)}`, a.state || 'open'), 'rowOther', { kind: 'row', row: str(a.row), title: str(a.title), tip: `${str(a.row)}. ${str(a.title)}` });
            rowIds.set(str(a.row), to);
          }
          edge(from, to, '-.->', 'waits', waitStyle(''));
        } else if (r.waitingOn === 'session') {
          if (!unknown) unknown = node(shape('circle'), label('?'), 'unknown', { kind: 'unknown', title: '?', tip: 'Waits on another conversation the plan does not name' });
          edge(from, unknown, '-.->', 'waits', waitStyle(''));
        } else {
          const what = WAIT_WORDS[r.waitingOn] || 'not said';
          if (!outside.has(what)) outside.set(what, node(shape('rect'), label(what), 'outside', { kind: 'outside', title: what, tip: '' }));
          edge(from, outside.get(what), '-.->', 'waits', waitStyle(''));
        }
      }
      if (moreConvs > 0) {
        const id = node(shape('stadium'), label(`${moreConvs} more`), 'more', { kind: 'more', title: '', tip: `${moreConvs} more linked conversations` });
        edge(id, center, '-.-', '', `stroke:${P.dim}`);
      }
    }

    const fill = (c, a) => `${c}${a}`;
    const defs = {
      me: `fill:${fill(P.accent, '33')},stroke:${P.accent},stroke-width:2.5px,color:${P.ink},font-weight:bold`,
      meWaits: `fill:${fill(P.yellow, '55')},stroke:${P.accent},stroke-width:2.5px,color:${P.ink},font-weight:bold`,
      convHere: `fill:${P.soft},stroke:${P.ink},stroke-width:1.5px,color:${P.ink}`,
      convWindow: `fill:${P.soft},stroke:${P.line},stroke-width:1px,color:${P.ink}`,
      convBg: `fill:${P.soft},stroke:${P.line},stroke-width:1px,stroke-dasharray:5 3,color:${P.ink}`,
      convNone: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,stroke-dasharray:1 3,color:${P.ink}`,
      convYou: `fill:${fill(P.yellow, '55')},stroke:${P.yellow},stroke-width:1.5px,color:${P.ink}`,
      sub: `fill:${fill(P.green, '22')},stroke:${P.green},stroke-width:1px,color:${P.ink}`,
      subWaits: `fill:${fill(P.yellow, '44')},stroke:${P.yellow},stroke-width:1.5px,color:${P.ink}`,
      work: `fill:${P.soft},stroke:${P.green},stroke-width:1px,stroke-dasharray:4 2,color:${P.ink}`,
      timer: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,color:${P.ink}`,
      ended: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,color:${P.dim}`,
      more: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,stroke-dasharray:2 2,color:${P.dim}`,
      rowDoing: `fill:${fill(P.green, '18')},stroke:${P.green},stroke-width:1px,color:${P.ink},font-size:12px`,
      rowWaits: `fill:${fill(P.wait, '1f')},stroke:${P.wait},stroke-width:1px,color:${P.ink},font-size:12px`,
      rowYou: `fill:${fill(P.yellow, '55')},stroke:${P.yellow},stroke-width:1.5px,color:${P.ink},font-size:12px`,
      rowOther: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,stroke-dasharray:2 2,color:${P.ink},font-size:12px`,
      you: `fill:${P.yellow},stroke:${P.yellow},stroke-width:1.5px,color:#1e1e1e,font-weight:bold`,
      unknown: `fill:${P.paper},stroke:${P.wait},stroke-width:1.5px,color:${P.ink}`,
      outside: `fill:${P.paper},stroke:${P.dim},stroke-width:1px,color:${P.ink}`,
    };
    for (const [cls, ids] of classes) {
      if (defs[cls]) lines.push(`  classDef ${cls} ${defs[cls]}`);
      lines.push(`  class ${ids.join(',')} ${cls}`);
    }
    lines.push(...linkStyles);
    return { code: lines.join('\n'), nodes };
  }

  /* The Mermaid node id an SVG node's element id names, as mermaid writes it (<diagram id>-flowchart-<id>-<n>, or
     flowchart-<id>-<n>), or ''. */
  function nodeIdOf(elementId) {
    const m = /(?:^|-)flowchart-(n\d+)-\d+$/.exec(str(elementId));
    return m ? m[1] : '';
  }

  return { build, nodeIdOf, cut, esc, DEFAULT_PALETTE, MAX_CONVS, MAX_ITEMS };
}));
