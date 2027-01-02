// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's whole history of runs, a tab in the editor area: Runs of #<number> "<name>" (words.js labelOf; the
 * name alone for a task that holds no number), its heading the number and the name, opened by the task's Show All
 * Runs in the Scheduled tasks view (view.js). It is a tab, as the form is (form.js), rather than more of the view,
 * because the view sits in the bottom panel a few lines high, where a long list has no room; and a tab keeps its page
 * and where the user scrolled to while they look at another one (retainContextWhenHidden).
 *
 * The runs come from the host's schedules.history (src/schedules/store.js history), HISTORY_PAGE to a page, newest
 * first, each drawn as the view draws those under a task's arrow (view.js runOf and runHtml): when, how it ended and
 * why, the first paragraph of the reply, and Open Conversation for a run that started a conversation. Above and below
 * them, First, Previous, Next and Last, and "Page k of n" with the count of runs. The page numbers stand on the count
 * the first page was read at (the answer's anchor), so that while new runs come the page the user is on keeps its runs
 * and Next goes on from them; the count then says how many are newer. On the first page a new run of the task (the
 * host's schedules.changed for it, changed()) reads that page again where the user scrolled to; on another page it
 * reads nothing. A page the user goes to is shown from its top. The runs a page shows that nobody has seen are marked
 * seen, as the view's arrow marks those it shows. Under the task's name, the conversation it sends to, named as the view
 * names it (deps.nameOf), drawn again when it is renamed (renamed()).
 *
 * The page's words are English, as the view's.
 *
 *   pageModel(answer, { now, name, number, sendsTo }) -> what the page shows for `answer`, the host's answer to
 *     schedules.history (or null while it is read): { state, name, number, sendsTo, text, page, pages, total, newer,
 *     rows: [runOf()], taskId }, `number` the task's (0 for none), the answer's when it gives one,
 *     `sendsTo` the name of the task's conversation, which the page gives in quotes, or where the new conversation it
 *     starts each time is (window.js gives view.js targetText of it); `state` 'ok',
 *     'loading', 'gone' (no host answers), 'refused' (the task is not there) or 'failed', with `text` saying so
 *   pageHtml(m) -> its HTML
 *   titleOf(name, number) -> the tab's title
 *   A task that runs a command says the command it runs, and each run with a log has Open Log (openLog(taskId, run)).
 *   createHistory({ vscode, client, now(), say, openKey(key), openRun(taskId, run), openLog(taskId, run), nameOf(task) }) -> { open(item),
 *     changed(id), renamed(), isOpen(id), dispose }: `client` client.js's (history, markSeen), `item` an entry of
 *     schedules.list, `openKey` opens the conversation of a host key, `openRun` the one a run started, as the view's
 *     Open Conversation does (by default openKey of its key), `nameOf` names a task's conversation ('' for none)
 */
const crypto = require('crypto');
const viewPart = require('./view');

const HISTORY = 'agentTower.scheduledTaskHistory';
const esc = viewPart.esc;
const count = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
const words = require('./words');
const numbered = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
/* The tab's title for the task of `name` and `number`. */
const titleOf = (name, number = 0) => `Runs of ${words.labelOf(name, numbered(number))}`;

function pageModel(answer, { now = Date.now(), name = '', number = 0, sendsTo = '' } = {}) {
  const a = answer && typeof answer === 'object' ? answer : null;
  const task = a && a.task && typeof a.task === 'object' ? a.task : null;
  const named = String((task && task.name) || name || '').trim() || 'Untitled task';
  /* A command that wakes a new conversation each time: `sendsTo` says where it starts, and its runs name it so. */
  const wakesNew = !!task && task.kind === 'command' && !!task.target && task.target.kind === 'new';
  const where = String(sendsTo || '') || (wakesNew ? viewPart.targetText(task.target) : '');
  /* A conversation's title in quotes, as the approval dialog and the cards name it, so that its own punctuation does
     not run into the sentence; where a new conversation starts is words of their own. */
  const title = (s) => (s && !(task && task.target && task.target.kind === 'new') ? `"${s}"` : s);
  const base = { name: named, number: a && Number.isInteger(a.number) ? numbered(a.number) : numbered(number), sendsTo: title(String(sendsTo || '')), page: 1, pages: 1, total: 0, newer: 0, rows: [],
    taskId: task ? String(task.id || '') : '', runs: task && task.kind === 'command' && task.command ? String(task.command.line || '') : '',
    /* Whom a command wakes, and when. */
    wakes: wakesNew ? `${where.charAt(0).toLowerCase()}${where.slice(1)}, ${words.wakeWhenText(task.wake && task.wake.when)}`
      : task && task.kind === 'command' && task.target && task.target.kind === 'conversation' ? `${title(String(sendsTo || '') || viewPart.conversationName(task.target))}, ${words.wakeWhenText(task.wake && task.wake.when)}` : '' };
  if (!a) return Object.assign(base, { state: 'loading', text: 'Reading the runs…' });
  if (!Array.isArray(a.rows)) {
    if (a.gone) return Object.assign(base, { state: 'gone', text: 'The background process is not running, so the runs cannot be read. It starts when a conversation opens.' });
    if (a.refused) return Object.assign(base, { state: 'refused', text: 'This task was deleted.' });
    const why = a.unsupported ? 'the background process runs an earlier build of Agent Tower, which keeps no history' : String(a.failed || 'no answer');
    return Object.assign(base, { state: 'failed', text: `The runs could not be read: ${why}.` });
  }
  const pages = Math.max(1, Number(a.pages) || 1);
  return Object.assign(base, { state: 'ok', text: '', page: Math.min(pages, Math.max(1, Number(a.page) || 1)), pages, total: Number(a.anchor) || Number(a.total) || 0,
    newer: Math.max(0, Number(a.newer) || 0), rows: a.rows.filter((r) => r && typeof r === 'object').map((r) => viewPart.runOf(r, task || {}, now, wakesNew ? '' : String(sendsTo || ''))) });
}

function pageHtml(m) {
  const head = `<h1>${m.number ? `<span class="num">#${m.number}</span> ` : ''}${esc(m.name)}</h1>`;
  if (m.state !== 'ok') {
    const tone = m.state === 'loading' ? '' : m.state === 'gone' ? ' warn' : ' bad';
    const again = m.state === 'gone' || m.state === 'failed' ? ' <button data-page="again">Try Again</button>' : '';
    return `<div class="hist">${head}${m.state === 'loading' ? `<p class="empty">${esc(m.text)}</p>` : `<div class="banner${tone}">${esc(m.text)}${again}</div>`}</div>`;
  }
  const first = m.page <= 1, last = m.page >= m.pages;
  const btn = (to, label, off) => `<button data-page="${to}"${off ? ' disabled' : ''}>${label}</button>`;
  const where = `<span class="where">Page ${count(m.page)} of ${count(m.pages)}</span><span class="sep">·</span>`
    + `<span class="count">${plural(m.total, 'run', 'runs')}${m.newer ? ` · ${count(m.newer)} newer` : ''}</span>`;
  const pager = (cls) => `<div class="pager${cls}">${btn('first', 'First', first)}${btn('prev', 'Previous', first)}${where}${btn('next', 'Next', last)}${btn('last', 'Last', last)}</div>`;
  const runs = m.rows.length ? `<ol class="runs">${m.rows.map((x) => viewPart.runHtml(x, m.taskId)).join('')}</ol>` : '<p class="runs none">No runs yet.</p>';
  const sends = m.runs ? `Runs <code>${esc(m.runs.length > 120 ? `${m.runs.slice(0, 119)}…` : m.runs)}</code>${m.wakes ? ` and wakes ${esc(m.wakes)}` : ''}. ` : m.sendsTo ? `Sends to ${esc(m.sendsTo)}. ` : '';
  return `<div class="hist">${head}<p class="sub">${sends}Every run of this task, newest first.</p>${pager('')}${runs}${m.rows.length > 10 ? pager(' bottom') : ''}</div>`;
}

/* The view's look, the runs as under a task's arrow, in a column as wide as the form's. */
const STYLE = `${viewPart.STYLE}
body{padding:12px 24px 24px;max-width:720px}
.hist h1{font-size:1.4em;font-weight:600;margin:0 0 4px;overflow-wrap:anywhere}.hist h1 .num{font-weight:normal;opacity:.7}
.hist .sub{opacity:.8;margin:0 0 10px}
.pager{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin:6px 0}.pager .where{font-weight:600;margin-left:4px}.pager .count{opacity:.8;margin-right:4px}
.pager.bottom{margin-top:10px}
.hist .runs{margin:4px 0}.hist .run{padding:4px 0}`;

const SCRIPT = `
const vscode = acquireVsCodeApi();
window.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type !== 'body') return;
  document.getElementById('body').innerHTML = m.html;
  if (m.top) window.scrollTo(0, 0);
});
document.addEventListener('click', (e) => {
  const o = e.target.closest('a[data-run]');
  if (o) { e.preventDefault(); vscode.postMessage({ type: 'openRun', runId: o.dataset.run }); return; }
  const g = e.target.closest('a[data-log]');
  if (g) { e.preventDefault(); vscode.postMessage({ type: 'openLog', runId: g.dataset.log }); return; }
  const b = e.target.closest('button[data-page]');
  if (b && !b.disabled) vscode.postMessage({ type: 'page', to: b.dataset.page });
});
`;

function shell(content, nonce, cspSource) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>${STYLE}</style></head><body><div id="body">${content}</div><script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}

function createHistory({ vscode, client, now = () => Date.now(), say = () => {}, openKey = async () => {}, openRun = null, openLog = async () => {}, nameOf = () => '' }) {
  const openOf = typeof openRun === 'function' ? openRun : (taskId, r) => openKey(r.conversationKey);
  const open = new Map();

  /* Reads tab `e`'s page again: from its top when `top`. A read asked for while one is under way follows it. */
  function read(e, top = false) {
    if (e.reading) { e.again = true; e.againTop = e.againTop || top; return e.reading; }
    e.reading = (async () => {
      const r = await client.history(e.id, e.page, e.page > 1 ? e.anchor : 0);
      if (e.closed) return;
      e.answer = r;
      if (r && Array.isArray(r.rows)) {
        e.page = Number(r.page) || 1;
        e.pages = Number(r.pages) || 1;
        e.anchor = Number(r.anchor) || 0;
        if (r.task && typeof r.task.name === 'string' && r.task.name.trim()) e.name = r.task.name.trim();
        if (Number.isInteger(r.number)) e.number = numbered(r.number);
      }
      paint(e, top);
      await markShown(e);
    })().catch((err) => say(`scheduled task history: ${(err && err.message) || err}`)).finally(() => {
      e.reading = null;
      if (e.again && !e.closed) { const t = e.againTop; e.again = false; e.againTop = false; read(e, t); }
    });
    return e.reading;
  }
  function paint(e, top) {
    const task = (e.answer && e.answer.task) || e.task;
    let sendsTo = '';
    try { sendsTo = String(nameOf(task) || ''); } catch (_) { sendsTo = ''; }
    const html = pageHtml(pageModel(e.answer, { now: now(), name: e.name, number: e.number, sendsTo }));
    try { e.panel.title = titleOf(e.name, e.number); } catch (_) { /* closed */ }
    try { e.panel.webview.postMessage({ type: 'body', html, top: !!top }); } catch (_) { /* closed */ }
  }
  /* The runs the page shows that nobody has seen, marked seen once each. */
  async function markShown(e) {
    const rows = e.answer && Array.isArray(e.answer.rows) ? e.answer.rows : [];
    const ids = [...new Set(rows.filter((r) => r && r.seen === false && r.outcome !== 'dispatched' && typeof r.runId === 'string' && !e.marked.has(r.runId)).map((r) => r.runId))];
    if (!ids.length) return;
    for (const id of ids) e.marked.add(id);
    await client.markSeen(e.id, ids);
  }
  function go(e, to) {
    const pages = e.pages || 1;
    const next = to === 'first' ? 1 : to === 'prev' ? e.page - 1 : to === 'next' ? e.page + 1 : to === 'last' ? pages : to === 'again' ? e.page : 0;
    if (!next) return undefined;
    e.page = Math.min(pages, Math.max(1, next));
    return read(e, to !== 'again');
  }

  function show(item) {
    const task = item && item.task;
    const id = task && typeof task.id === 'string' ? task.id : '';
    if (!id) return null;
    if (open.has(id)) { try { open.get(id).panel.reveal(); } catch (_) { /* closed meanwhile */ } return open.get(id); }
    const name = String(task.name || '').trim() || 'Untitled task';
    const number = numbered(item.number);
    const panel = vscode.window.createWebviewPanel(HISTORY, titleOf(name, number), { viewColumn: vscode.ViewColumn ? vscode.ViewColumn.Active : 1, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true });
    const e = { id, name, number, task, panel, page: 1, pages: 1, anchor: 0, answer: null, reading: null, again: false, againTop: false, closed: false, marked: new Set() };
    open.set(id, e);
    panel.webview.html = shell(pageHtml(pageModel(null, { now: now(), name, number })), crypto.randomBytes(16).toString('hex'), panel.webview.cspSource);
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      Promise.resolve().then(async () => {
        if (msg.type === 'page' && typeof msg.to === 'string') { await go(e, msg.to); return; }
        if (msg.type === 'openRun' && typeof msg.runId === 'string') {
          const rows = e.answer && Array.isArray(e.answer.rows) ? e.answer.rows : [];
          const r = rows.find((x) => x && x.runId === msg.runId && typeof x.conversationKey === 'string' && x.conversationKey);
          if (r) await openOf(e.id, r);
        }
        if (msg.type === 'openLog' && typeof msg.runId === 'string') {
          const rows = e.answer && Array.isArray(e.answer.rows) ? e.answer.rows : [];
          const r = rows.find((x) => x && x.runId === msg.runId && x.command && x.command.log && !x.command.logGone);
          if (r) await openLog(e.id, r);
        }
      }).catch((err) => say(`scheduled task history: ${(err && err.message) || err}`));
    });
    panel.onDidDispose(() => { e.closed = true; if (open.get(id) === e) open.delete(id); });
    read(e, true);
    return e;
  }

  return {
    open: (item) => show(item),
    /* The host says task `id` changed ('' for any): its tab on the first page reads it again. */
    changed(id) {
      for (const e of open.values()) if ((!id || e.id === id) && e.page === 1) read(e);
    },
    /* A conversation was renamed: each tab is drawn again with the name, where the user scrolled to. */
    renamed() { for (const e of open.values()) if (e.answer) paint(e, false); },
    isOpen: (id) => open.has(id || ''),
    dispose() { for (const e of [...open.values()]) { try { e.panel.dispose(); } catch (_) { /* closed */ } } open.clear(); },
  };
}

module.exports = { createHistory, pageModel, pageHtml, shell, titleOf, HISTORY, STYLE };
