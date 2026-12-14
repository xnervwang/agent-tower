// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel, in VS Code's bottom panel, while Agent Tower keeps the supervisors. It is about the conversation
 * in front (the one the Work plan view shows), of any agent: it lists the other conversations Agent Tower knows on this
 * machine, one group per agent, those a VS Code window shows first and the others after them, the most recent first,
 * each saying how long ago it was active, with an envelope when it has a reply the user has not seen, and its title a
 * link that opens it; the ticked rows are what the conversation in front manages. It shows what
 * the supervisors service has (src/supervisors/service.js) and hands it what the user does: a tick, the two switches,
 * Select all and Clear, unticking the conversations no window shows, and making the conversation in front the lead of
 * one it observes. Everything it draws comes from model(), which the tests read too.
 *
 * A conversation can be a supervisor when its source gives it the supervisor's tools (`supervises` in the core's list);
 * one that a supervisor manages cannot until every supervisor that manages it unticks it.
 */
const crypto = require('crypto');
const keys = require('./keys');
const leads = require('./leads');
const table = require('./table');
const titleMarks = require('../title-marks');
const envelope = require('../envelope');
const processLines = require('../process-lines');

const VIEW = 'agentTower.supervisor';
const MAX_ROWS = 500;

/* How long ago a row's conversation was active: '' when its time is not known. */
function agoOf(ms, at) {
  if (!at) return '';
  const m = Math.floor(Math.max(0, ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (t) => titleMarks.withoutMarks(String(t || '')).trim();
const DOT = { working: 'working', background: 'background', waiting: 'waiting' };
/* What a managed conversation a window shows is doing, as Claude Code Plus's Supervisor panel words it. */
const STATE = { working: 'working', background: 'running background work', waiting: 'waiting for you' };
const stateOf = (c) => STATE[c.activity] || (c.unseen ? 'finished, not read yet' : 'idle');
const ENVELOPE_TEXT = 'Reply not read yet';
/* A process's start, as the session list's hover writes it. */
const stampOf = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

/*
 * What the panel shows for the conversation `front` ({ sourceId, sessionId } or null), from the service `svc`:
 *   { front: { key, title } | null, why: '' | 'none' | 'cannot' | 'managed', managers: [title], all, newer, groups:
 *     [{ label, rows: [{ key, title, dot, ticked, role, leadTitle, supervisor, others, open, ago, unseen, state, processes,
 *     processesText }] }], count, closed, full }
 * `ago` says how long ago the conversation was active ('5m ago'), '' when that is not known; `unseen` whether it has a
 * reply not read yet, which the row shows as `envelope` (the theme's form of it, opts.envelope); `state` what a ticked
 * one a window shows is doing; `processes` how many processes have it open when more than one, as Claude Code Plus's
 * panel marks it, and `processesText` the hover that names each of them (src/process-lines.js).
 */
function model(svc, front, opts = {}) {
  const out = { front: null, why: 'none', managers: [], all: false, newer: false, groups: [], count: 0, closed: 0, full: false,
    envelope: opts.envelope || envelope.COLOUR };
  if (!svc || !front || !front.sourceId || !front.sessionId) return out;
  const key = keys.keyOf(front.sourceId, front.sessionId);
  if (!key) return out;
  const list = svc.sessions();
  const me = list.find((c) => c.key === key);
  out.front = { key, title: plain((me && me.title) || svc.titleOf(key)) || key };
  const st = svc.state(), t = st.table;
  const mine = t[key];
  const managers = table.stewardsOf(t, key);
  if (!mine && managers.length) { out.why = 'managed'; out.managers = managers.map((s) => plain(svc.titleOf(s)) || s); return out; }
  if (!mine && !(me && me.supervises)) { out.why = 'cannot'; return out; }
  out.why = '';
  out.all = !!(mine && mine.all);
  out.newer = !!(mine && mine.newSince);
  out.count = mine ? mine.manages.length : 0;
  const open = new Set(list.filter((c) => c.open).map((c) => c.key));
  out.closed = mine ? mine.manages.filter((k) => !open.has(k)).length : 0;
  out.full = !!(mine && table.fullReason(mine)) && !svc.roomOf(key).length;
  const groups = new Map();
  const nowMs = typeof svc.now === 'function' ? svc.now() : Date.now();
  const activeAt = (c) => Number(c.lastActiveAt) || 0;
  const others = list.filter((x) => x.key !== key).sort((a, b) => (!!b.open - !!a.open) || (a.open ? 0 : activeAt(b) - activeAt(a)));
  for (const c of others.slice(0, MAX_ROWS)) {
    const ticked = !!mine && table.manages(t, key, c.key);
    const role = ticked ? leads.roleOf(t, st.leads, key, c.key) || (out.all ? (leads.leadNow(t, st.leads, c.key, table.stewardsOf(t, c.key)) === key ? 'lead' : 'observer') : '') : '';
    const lead = leads.leadNow(t, st.leads, c.key, table.stewardsOf(t, c.key));
    const others = table.stewardsOf(t, c.key).filter((s) => s !== key).map((s) => plain(svc.titleOf(s)) || s);
    const label = c.label || keys.labelOf(c.key) || c.sourceId;
    const procs = processLines.processLines(label, c.procs, stampOf);
    const row = { key: c.key, title: plain(c.title) || c.sessionId, dot: c.open ? DOT[c.activity] || '' : '', ticked, role, supervisor: !!t[c.key],
      leadTitle: lead && lead !== key ? plain(svc.titleOf(lead)) || lead : '', others, open: !!c.open, ago: agoOf(nowMs - activeAt(c), activeAt(c)),
      unseen: c.unseen === true, state: ticked && c.open ? stateOf(c) : '', processes: procs.length ? procs.length - 1 : 0, processesText: procs.join('\n') };
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  for (const [label, rows] of groups) {
    /* Ticked first; then the open ones by title and the others in the order above, the most recent first. */
    const at = new Map(rows.map((r, i) => [r.key, i]));
    rows.sort((a, b) => (b.ticked - a.ticked) || (b.open - a.open) || (a.open ? a.title.localeCompare(b.title) : at.get(a.key) - at.get(b.key)));
    out.groups.push({ label, rows });
  }
  return out;
}

/* The panel's body for `m`, a model(). */
function body(m) {
  if (m.why === 'none') return '<p class="note">Bring a conversation to the front to choose the conversations it manages as their supervisor.</p>';
  const head = `<h2>Supervisor: ${esc(m.front.title)}</h2>`;
  if (m.why === 'cannot') return `${head}<p class="note">This conversation cannot be a supervisor: its extension does not give it the supervisor's tools.</p>`;
  if (m.why === 'managed') {
    return `${head}<p class="note">${esc(m.managers.join(', '))} ${m.managers.length === 1 ? 'manages' : 'manage'} this conversation, so it cannot be a supervisor `
      + 'until every supervisor that manages it unticks it in its own Supervisor panel.</p>';
  }
  const sw = (which, on, label) => `<label class="switch"><input type="checkbox" data-switch="${which}"${on ? ' checked' : ''}> ${esc(label)}</label>`;
  const lines = [head, '<div class="bar">', sw('all', m.all, 'All, including new ones'), sw('new', m.newer, 'New conversations'),
    `<button data-act="selectAll"${m.all ? ' disabled' : ''}>Select all</button>`, `<button data-act="clear"${m.all ? ' disabled' : ''}>Clear</button>`, '</div>',
    `<p class="count">Manages ${m.count}${m.closed ? `, ${m.closed} not open` : ''}${m.closed ? ' <button data-act="untickClosed">Untick those not open</button>' : ''}</p>`];
  if (m.full) lines.push('<p class="note">This supervisor\'s list is full, and every conversation on it is in use or joined it in the last hour; untick one to add another.</p>');
  if (!m.groups.length) lines.push('<p class="note">Agent Tower lists no other conversation on this machine.</p>');
  for (const g of m.groups) {
    lines.push(`<h3>${esc(g.label)}</h3><ul>`);
    for (const r of g.rows) {
      const disabled = m.all || r.supervisor;
      const role = r.role === 'lead' ? '<span class="role">Lead</span>' : r.role === 'observer'
        ? `<span class="role" title="${esc(r.leadTitle ? `${r.leadTitle} leads it` : 'No supervisor leads it')}">Observer</span>` : '';
      const take = r.role === 'observer' ? ` <button data-lead="${esc(r.key)}">Lead it from here</button>` : '';
      const eye = r.others.length ? ` <span class="eye" title="${esc(`Also managed by ${r.others.join(', ')}`)}">👁 ${r.others.length}</span>` : '';
      const env = r.unseen ? ` <span class="env" title="${ENVELOPE_TEXT}" aria-label="${ENVELOPE_TEXT}">${esc(m.envelope)}</span>` : '';
      const twice = r.processes ? ` <span class="twice" title="${esc(r.processesText)}">${r.processes} processes</span>` : '';
      const said = [r.open ? r.state : 'not open', r.ago].filter(Boolean).join(' · ');
      lines.push(`<li><label><input type="checkbox" data-key="${esc(r.key)}"${r.ticked ? ' checked' : ''}${disabled ? ' disabled' : ''}>`
        + ` <span class="dot ${r.dot}"></span>${role} <a class="title" href="#" data-open="${esc(r.key)}" title="Go to the conversation">${esc(r.title)}</a>${env}${twice}${r.supervisor ? ' <span class="dim">a supervisor</span>' : ''}`
        + `${said ? ` <span class="dim">${esc(said)}</span>` : ''}</label>${take}${eye}</li>`);
    }
    lines.push('</ul>');
  }
  return lines.join('\n');
}

const STYLE = `body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);padding:0 8px}
h2{font-size:1.05em;margin:.5em 0 .3em}h3{font-size:.95em;margin:.5em 0 .1em;opacity:.8}p{margin:.3em 0}ul{list-style:none;margin:0;padding:0}
li{display:flex;align-items:center;gap:.4em;padding:1px 0}.bar{display:flex;flex-wrap:wrap;gap:.8em;align-items:center}
.note,.count,.dim,.eye{opacity:.75}.twice{color:var(--vscode-errorForeground,#f14c4c)}.role{font-size:.85em;border:1px solid var(--vscode-panel-border,#8884);border-radius:3px;padding:0 4px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%}.dot.working{background:var(--vscode-charts-green,#3c3)}
.dot.background{border:2px solid var(--vscode-charts-green,#3c3);width:5px;height:5px}.dot.waiting{background:var(--vscode-charts-red,#c33)}
button{font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:none;padding:1px 8px;cursor:pointer}
button:disabled{opacity:.5;cursor:default}a.title{color:inherit;text-decoration:none}a.title:hover{text-decoration:underline}`;

function shell(content, nonce, cspSource) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>${STYLE}</style></head><body><div id="body">${content}</div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
window.addEventListener('message', (e) => { if (e.data && e.data.type === 'body') document.getElementById('body').innerHTML = e.data.html; });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.key) vscode.postMessage({ type: 'tick', key: t.dataset.key, on: t.checked });
  else if (t.dataset.switch) vscode.postMessage({ type: 'switch', which: t.dataset.switch, on: t.checked });
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-open]');
  if (a) { e.preventDefault(); vscode.postMessage({ type: 'open', key: a.dataset.open }); return; }
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.lead) vscode.postMessage({ type: 'lead', key: t.dataset.lead });
  else if (t.dataset.act) vscode.postMessage({ type: t.dataset.act });
});
</script></body></html>`;
}

/* deps: vscode, host, front() -> { sourceId, sessionId }, service() -> the supervisors service or null, say(line). */
function create({ vscode, front, service, say = () => {} }) {
  let view = null, shown = null;
  const m = () => model(service(), front(), { envelope: envelope.envelope(vscode) });
  const paint = () => {
    if (!view || !view.visible) return;
    const html = body(m());
    if (shown === null) {
      view.webview.html = shell(html, crypto.randomBytes(16).toString('hex'), view.webview.cspSource);
      shown = html;
    } else if (html !== shown) {
      shown = html;
      view.webview.postMessage({ type: 'body', html });
    }
  };
  const act = async (msg) => {
    const svc = service(), f = front();
    const me = f ? keys.keyOf(f.sourceId, f.sessionId) : '';
    if (!svc || !me || !msg || typeof msg !== 'object') return;
    const cur = m();
    if (cur.why) return;
    if (msg.type === 'open' && typeof msg.key === 'string') {
      const p = keys.parse(msg.key), row = cur.groups.flatMap((g) => g.rows).find((r) => r.key === msg.key);
      if (p && row) await Promise.resolve(vscode.commands.executeCommand('agentTower.openConversation', { sourceId: p.sourceId, sessionId: p.sessionId, title: row.title })).catch(() => {});
      return;
    }
    /* The service's panel calls answer at once in a window that keeps the supervisors, and as a promise when the
       conversation host keeps them (src/supervisors/window.js). */
    if (msg.type === 'tick' && typeof msg.key === 'string') {
      const r = await svc.panel.tick(me, msg.key, msg.on === true);
      if (r && (r.outcome === 'full' || r.outcome === 'failed')) vscode.window.showInformationMessage(`Not ticked: ${r.reason}.`);
    } else if (msg.type === 'switch' && (msg.which === 'all' || msg.which === 'new')) await svc.panel.setSwitch(me, msg.which, msg.on === true);
    /* Select all ticks the rows a window shows, not every conversation listed below them. */
    else if (msg.type === 'selectAll') await svc.panel.selectAll(me, cur.groups.flatMap((g) => g.rows).filter((r) => !r.supervisor && r.open).map((r) => r.key));
    else if (msg.type === 'clear') await svc.panel.clear(me);
    else if (msg.type === 'untickClosed') await svc.panel.untickClosed(me);
    else if (msg.type === 'lead' && typeof msg.key === 'string') {
      const row = cur.groups.flatMap((g) => g.rows).find((r) => r.key === msg.key);
      const take = 'Take Over';
      const pick = await vscode.window.showWarningMessage(`Make "${cur.front.title}" the lead supervisor of "${row ? row.title : msg.key}"?`
        + (row && row.leadTitle ? ` ${row.leadTitle} hands it over first, or within 10 minutes it changes hands without a note.` : ''), { modal: true }, take);
      if (pick === take) await svc.panel.leadFromHere(me, msg.key);
    }
    shown = shown === null ? null : '';
    paint();
  };
  const provider = {
    resolveWebviewView(v) {
      view = v;
      shown = null;
      v.webview.options = { enableScripts: true };
      v.webview.onDidReceiveMessage((msg) => { act(msg).catch((e) => say(`supervisor panel: ${(e && e.message) || e}`)); });
      v.onDidChangeVisibility(() => { shown = null; paint(); });
      v.onDidDispose(() => { view = null; });
      paint();
    },
  };
  let reg = null;
  try { reg = vscode.window.registerWebviewViewProvider(VIEW, provider, { webviewOptions: { retainContextWhenHidden: false } }); } catch (e) { say(`supervisor panel: ${(e && e.message) || e}`); }
  let tabs = null, theme = null;
  try { tabs = vscode.window.tabGroups.onDidChangeTabs(() => paint()); } catch (_) { tabs = null; }
  try { theme = envelope.onEnvelopeChange(vscode, () => paint()); } catch (_) { theme = null; }
  return {
    paint, model: m, act,
    dispose() { if (reg) reg.dispose(); if (tabs) tabs.dispose(); if (theme) theme.dispose(); view = null; },
  };
}

module.exports = { create, model, body, VIEW };
