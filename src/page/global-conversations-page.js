// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The page of the Global Conversations tab (src/global-conversations-view.js): every conversation on this machine that a
 * window shows or Agent Tower's background process runs, a row each, grouped by project (the conversation's working
 * folder) or by supervisor, with a filter that holds in both.
 *
 * A row: the agent's icon (its tab's: filled while the program runs, a frame when it does not), the title, then a tag
 * for its supervisor ("Supervisor: <title>", which opens that conversation) or, on a supervisor, how many it leads; its
 * state; where it is (in the By project view, the windows that show it or "no window"; in the By supervisor view its
 * project, which switches to the By project view at that group); what it is doing now; and the buttons Agent map and
 * Dependencies. A click selects a row; a double click, or Enter on the selected row, opens the conversation in its
 * window. The arrow keys move the selection.
 *
 * In the By supervisor view each group is headed by the supervisor's own row, with the conversations it leads under it;
 * those led by none come last under "No lead supervisor".
 *
 * render() and the helpers are plain functions of the model and exported for the tests.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GlobalConversationsPage = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const FILTERS = ['all', 'needs', 'working', 'hideIdle'];
  const VIEWS = ['project', 'supervisor'];

  /* `template` with its `{n}` as `n`, the template for one where `words` has it. */
  function say(words, key, n) {
    const t = n === 1 && words[`${key}One`] ? words[`${key}One`] : words[key] || '';
    return String(t).replace('{n}', String(n));
  }
  /* How long ago `ms` was, as `at` reads it: "40 s", "12 min", "2 h", "3 d". */
  function age(words, from, at) {
    const s = Math.max(0, Math.round((at - from) / 1000));
    const a = words.ages || { s: 's', m: 'min', h: 'h', d: 'd' };
    if (s < 60) return `${s} ${a.s}`;
    if (s < 3600) return `${Math.round(s / 60)} ${a.m}`;
    if (s < 86400) return `${Math.round(s / 3600)} ${a.h}`;
    return `${Math.round(s / 86400)} ${a.d}`;
  }
  /* Whether a conversation in `state` passes `filter`. */
  function passes(filter, state) {
    if (filter === 'needs') return state === 'prompt' || state === 'needs';
    if (filter === 'working') return state === 'working';
    if (filter === 'hideIdle') return state !== 'idle' && state !== 'stopped';
    return true;
  }
  /* What a conversation is doing now, as { text, kind, stale, tag }: `kind` 'ask' for what waits on the user, 'none' for
     nothing written, `tag` the grey note after it. */
  function nowText(words, c, at) {
    const n = c.now || { kind: 'none' };
    if (n.kind === 'approve') return { text: `${words.approve}${n.tool}${n.input ? ` ${n.input}` : ''}`, kind: 'ask' };
    if (n.kind === 'ask') return { text: `${words.asks}${n.text}`, kind: 'ask' };
    if (n.kind === 'wait') return { text: (words.waits || {})[n.reason] || (words.waits || {})[''] || '', kind: 'ask' };
    if (n.kind === 'status') return { text: n.text, kind: 'status', stale: !!n.stale, tag: n.stale && n.writtenAt ? say(words, 'stale', age(words, n.writtenAt, at)) : '' };
    if (n.kind === 'rows') return { text: `${words.noStatus} \u00b7 ${words.doing}${n.rows.map((r) => `${r.number}. ${r.title}`).join('; ')}`, kind: 'rows' };
    return { text: words.noStatus, kind: 'none' };
  }
  /* Where a conversation is, for the By project view: the windows that show it, or no window. */
  function whereText(words, c) {
    if (c.where && c.where.length) return c.where.map((w) => (w.kind === 'here' ? words.here : say(words, 'window', w.name))).join(', ');
    return c.background ? words.noWindow : words.notOpenTip;
  }
  /* The groups of the view: [{ id, name, note, head, keys }], `head` the key of the row that heads it (a supervisor's) or
     '', `keys` the rows under it, filtered. A group with nothing left in it is dropped. */
  function groupsOf(m, view, filter, words) {
    const byKey = new Map((m.convs || []).map((c) => [c.key, c]));
    const ok = (k) => byKey.has(k) && !byKey.get(k).absent && passes(filter, byKey.get(k).state);
    if (view === 'supervisor') {
      const out = [];
      for (const g of m.supervisors || []) {
        const head = byKey.get(g.key);
        const keys = g.keys.filter(ok);
        if (!keys.length && !(head && !head.absent && passes(filter, head.state))) continue;
        out.push({ id: `sup:${g.key}`, name: head ? head.title : g.key, note: say(words, 'count', g.keys.length), head: g.key, keys });
      }
      const rest = (m.noLead || []).filter(ok);
      if (rest.length) out.push({ id: 'sup:', name: words.noLead, note: say(words, 'count', rest.length), head: '', keys: rest });
      return out;
    }
    const out = [];
    for (const p of m.projects || []) {
      const keys = p.keys.filter(ok);
      if (!keys.length) continue;
      out.push({ id: `project:${p.id}`, name: p.name || words.folderUnknown, note: [p.here ? words.here : '', say(words, 'count', keys.length)].filter(Boolean).join(' \u00b7 '),
        path: p.path || '', head: '', keys });
    }
    return out;
  }

  if (!root || !root.document) return { say, age, passes, nowText, whereText, groupsOf, FILTERS, VIEWS };

  const doc = root.document;
  const vscodeApi = typeof root.acquireVsCodeApi === 'function' ? root.acquireVsCodeApi() : { postMessage() {}, getState() { return null; }, setState() {} };
  const words = JSON.parse(doc.getElementById('words').textContent);
  const $ = (id) => doc.getElementById(id);
  const list = $('list');
  const kept = vscodeApi.getState() || {};
  let model = null, icons = {}, view = VIEWS.includes(kept.view) ? kept.view : '', filter = FILTERS.includes(kept.filter) ? kept.filter : 'all';
  let selected = kept.selected || '';
  const folded = new Set(Array.isArray(kept.folded) ? kept.folded : []);
  const keep = () => vscodeApi.setState({ view, filter, selected, folded: [...folded] });
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const light = () => doc.body.classList.contains('vscode-light') || doc.body.classList.contains('vscode-high-contrast-light');
  const send = (type, c) => vscodeApi.postMessage({ type, sourceId: c.sourceId, sessionId: c.sessionId, title: c.title });

  $('heading').textContent = words.title;
  const chips = (host, items, current, pick) => {
    host.replaceChildren();
    for (const [id, label, tip] of items) {
      const b = el('button', `chip${id === current ? ' on' : ''}`, label);
      b.type = 'button';
      b.dataset.id = id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(id === current));
      if (tip) b.title = tip;
      b.addEventListener('click', () => pick(id));
      host.append(b);
    }
  };
  function drawBar() {
    chips($('views'), [['project', words.byProject, words.viewTip], ['supervisor', words.bySupervisor, words.viewTip]], view, (v) => {
      if (v === view) return;
      view = v; keep(); vscodeApi.postMessage({ type: 'view', view }); draw();
    });
    chips($('filters'), [['all', words.all], ['needs', words.needsYou], ['working', words.working], ['hideIdle', words.hideIdle]], filter, (f) => { filter = f; keep(); draw(); });
    if (!model) return;
    $('counts').textContent = [say(words, 'windows', model.windows), say(words, 'conversations', model.conversations), say(words, 'needs', model.needs)].join(' \u00b7 ');
  }
  function iconOf(c) {
    const set = icons[c.sourceId];
    const one = set && (set[c.supervisor ? `steward:${c.state}` : c.state] || set[c.state]);
    const src = one ? (light() ? one.light : one.dark) : '';
    if (src) { const i = el('img', 'icon'); i.src = src; i.alt = ''; return i; }
    const s = el('span', `icon letter${c.running ? '' : ' off'}`, String(c.sourceId || '?').charAt(0).toUpperCase());
    return s;
  }
  function rowOf(c, { head = false } = {}) {
    const r = el('div', `row s-${c.state}${head ? ' head' : ''}${c.key === selected ? ' selected' : ''}`);
    r.dataset.key = c.key;
    r.setAttribute('role', 'option');
    r.setAttribute('aria-selected', String(c.key === selected));
    r.title = words.openTip;
    r.append(iconOf(c));
    const t = el('span', 'title');
    t.append(el('span', 'name', c.title));
    if (c.supervisor) t.append(el('span', 'tag self', say(words, 'leads', c.leads)));
    if (view === 'project' && c.ledBy) {
      const tag = el('button', 'tag lead', say(words, 'supervisorOf', c.ledBy.title || c.ledBy.sessionId));
      tag.type = 'button';
      tag.title = words.supervisorTip;
      tag.addEventListener('click', (e) => { e.stopPropagation(); send('open', c.ledBy); });
      tag.addEventListener('dblclick', (e) => e.stopPropagation());
      t.append(tag);
    }
    r.append(t);
    const stateWords = (words.states || {})[c.state] || c.state;
    const st = el('span', 'state');
    st.title = stateWords;
    st.append(el('span', 'words', stateWords));
    r.append(st);
    const where = el('span', 'where');
    if (view === 'supervisor') {
      const tag = el('button', 'tag project', c.project.name || words.folderUnknown);
      tag.type = 'button';
      tag.title = `${words.projectTip}${c.project.path ? `\n${c.project.path}` : ''}`;
      tag.addEventListener('click', (e) => { e.stopPropagation(); goToProject(c.project.id); });
      tag.addEventListener('dblclick', (e) => e.stopPropagation());
      where.append(tag);
    } else where.textContent = whereText(words, c);
    r.append(where);
    const n = nowText(words, c, model.at);
    const now = el('span', `now k-${n.kind}${n.stale ? ' stale' : ''}`, n.text);
    now.title = n.text;
    if (n.tag) now.append(el('span', 'note', n.tag));
    r.append(now);
    const btns = el('span', 'btns');
    for (const [label, type, tip] of [[words.agentMap, 'openMap', words.mapTip], [words.dependencies, 'openGraph', words.graphTip]]) {
      const b = el('button', 'btn', label);
      b.type = 'button';
      b.title = tip;
      b.addEventListener('click', (e) => { e.stopPropagation(); send(type, c); });
      b.addEventListener('dblclick', (e) => e.stopPropagation());
      btns.append(b);
    }
    r.append(btns);
    r.addEventListener('click', () => select(c.key));
    r.addEventListener('dblclick', () => { select(c.key); send('open', c); });
    return r;
  }
  function draw() {
    drawBar();
    if (!model) return;
    const top = list.scrollTop;
    list.replaceChildren();
    const byKey = new Map(model.convs.map((c) => [c.key, c]));
    const groups = groupsOf(model, view, filter, words);
    if (!model.conversations) list.append(el('div', 'empty', words.empty));
    else if (!groups.length) list.append(el('div', 'empty', words.nothingShown));
    for (const g of groups) {
      const box = el('section', `group${folded.has(g.id) ? ' folded' : ''}`);
      box.dataset.id = g.id;
      const h = el('div', 'ghead');
      const arrow = el('button', 'fold', folded.has(g.id) ? '\u25b8' : '\u25be');
      arrow.type = 'button';
      arrow.title = folded.has(g.id) ? words.expand : words.collapse;
      arrow.setAttribute('aria-label', arrow.title);
      arrow.setAttribute('aria-expanded', String(!folded.has(g.id)));
      arrow.addEventListener('click', () => { if (folded.has(g.id)) folded.delete(g.id); else folded.add(g.id); keep(); draw(); });
      h.append(arrow, el('span', 'gname', g.name), el('span', 'gnote', g.note ? `\u00b7 ${g.note}` : ''));
      if (g.path) h.title = g.path;
      box.append(h);
      if (g.head && byKey.has(g.head)) box.append(rowOf(byKey.get(g.head), { head: true }));
      if (!folded.has(g.id)) for (const k of g.keys) box.append(rowOf(byKey.get(k)));
      list.append(box);
    }
    list.scrollTop = top;
  }
  const rowsShown = () => [...list.querySelectorAll('.row')];
  function select(key) {
    selected = key;
    keep();
    for (const r of rowsShown()) { const on = r.dataset.key === key; r.classList.toggle('selected', on); r.setAttribute('aria-selected', String(on)); }
    list.focus();
  }
  function goToProject(id) {
    view = 'project';
    keep();
    vscodeApi.postMessage({ type: 'view', view });
    folded.delete(`project:${id}`);
    draw();
    const box = [...list.querySelectorAll('.group')].find((b) => b.dataset.id === `project:${id}`);
    /* The group's heading brought to the top of the list by scrolling the list alone: a scrollIntoView() that puts it at
       the top would scroll VS Code's holder of the page too. */
    if (box) { list.scrollTop += box.getBoundingClientRect().top - list.getBoundingClientRect().top; box.classList.add('flash'); setTimeout(() => box.classList.remove('flash'), 1200); }
  }
  list.addEventListener('keydown', (e) => {
    if (!model) return;
    const rows = rowsShown();
    const i = rows.findIndex((r) => r.dataset.key === selected);
    if (e.key === 'Enter' && i >= 0) {
      const c = model.convs.find((x) => x.key === selected);
      if (c) { e.preventDefault(); send('open', c); }
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (next) { select(next.dataset.key); next.scrollIntoView({ block: 'nearest' }); }
    }
  });
  root.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.type !== 'model') return;
    model = m.model;
    icons = m.icons || {};
    if (!view) view = VIEWS.includes(m.view) ? m.view : 'project';
    draw();
  });
  drawBar();
  vscodeApi.postMessage({ type: 'ready' });
  return { say, age, passes, nowText, whereText, groupsOf, FILTERS, VIEWS, draw };
}));
