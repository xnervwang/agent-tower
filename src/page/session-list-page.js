// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/*
 * Page script for the session list (src/session-list-view.js). The host posts { type: 'model' } whenever the list
 * changes, with the model src/session-list.js builds and each agent's logo as data URIs. Rows and sections
 * are kept per key and reused, and a field is
 * written only when its value differs, so a one-row change rewrites one row.
 *
 * A row has the stripe at its start (open here, open somewhere else; none for the others), the agent's logo with the
 * status dot at its top right, the title, its marks, and at its end a window or terminal icon when it is open somewhere
 * else, the envelope of an unread reply, and the time; the row's buttons take the place of those three while it is
 * hovered. The time has a fixed width at the row's end, so the envelopes right before it line up. While a row open
 * somewhere else has an envelope, all such rows leave room for one, so that their window and terminal icons line up
 * too.
 *
 * Collapsed sections, the filter menu's choices, the agents hidden and the search are saved with setState, so they
 * survive VS Code dropping the page while the view is hidden. VS Code also keeps that state across a reload or a
 * restart; the search is restored only for a page drawn by the same extension host (searchToRestore()), so after
 * either it starts empty. Account & usage, Recently closed and Archived start collapsed until they are opened here, and
 * so does a group the model marks `folded`.
 *
 * While the pointer is on the sections, a menu of the list is open, or the arrow keys are on a row, the rows of each
 * section keep the order they are drawn in, so that a row does not move away from under a click; the model's order is
 * drawn once none of these holds. A row new to a section still appears where the model puts it, and so does a row that
 * moved to another layer since it was drawn (turnedOf()), the others keeping their order (heldOrder()).
 *
 * The page tells the host which rows are inside its scrolled view ({ kind: 'inView', keys }), once the view has held
 * still for IN_VIEW_MS and only when they differ from the last it told: some fields a source reads only for rows the
 * user can see, such as a Codex conversation's goal, and the row is drawn again with them once they come.
 */
/* `boot` is the id of the extension host that drew this page, from data-boot on #root. */
function searchToRestore(saved, boot) {
  return saved && typeof saved.search === 'string' && typeof boot === 'string' && boot !== '' && saved.boot === boot ? saved.search : '';
}

/*
 * The order to draw a section's `rows` in while the rows are held: those in `drawn`, the keys of the rows the section
 * draws now in their order, keep that order. A row new to the section, and one whose key is in `moving` (a row that
 * moved to another layer since it was drawn, turnedOf()), goes where the model puts it: a moving row kept in place
 * would sit among the rows of another layer. A sub-agent's rows move with the nearest top-level row above them.
 */
function heldOrder(drawn, rows, moving) {
  const at = new Map(drawn.map((k, i) => [k, i]));
  for (const k of moving || []) at.delete(k);
  const blocks = [];
  for (const row of rows) { if (row.depth && blocks.length) blocks[blocks.length - 1].push(row); else blocks.push([row]); }
  const out = blocks.filter((b) => at.has(b[0].key)).sort((a, b) => at.get(a[0].key) - at.get(b[0].key));
  blocks.forEach((b, i) => { if (!at.has(b[0].key)) out.splice(Math.min(i, out.length), 0, b); });
  return out.flat();
}

/* The layer a row goes in within its section, read from its stripe as layerOf() in src/session-rules.js reads it from
   the row's state: 0 for open here, 1 for open somewhere else or run in the background with no tab, 2 for the rest. */
function layerOfRow(row) {
  const s = row && row.stripe;
  return s === 'here' ? 0 : s === 'elsewhere' || s === 'live' ? 1 : 2;
}

/* The keys of the `rows` drawn before, as `drawnRow(key)` gives them, whose layer has changed since. A row not drawn
   yet is new rather than turned. */
function turnedOf(drawnRow, rows) {
  return rows.filter((row) => { const r = drawnRow(row.key); return !!r && layerOfRow(r) !== layerOfRow(row); }).map((row) => row.key);
}

/* The logos the rows were last drawn with, as { sig, version }. A row's signature carries the version, which goes up
   when the logos in the model change, rather than a logo's data URI of many kilobytes. */
function logosNow(had, logos) {
  const sig = JSON.stringify(logos || {});
  return had && had.sig === sig ? had : { sig, version: (had ? had.version : 0) + 1 };
}

/* What the New bar's agent button and the other places that name an agent draw for a source with row icons `set`
   (rowIcons): { icon, missing }, the grey icon of an agent whose program is not installed while the source gives it
   (`missing`, docs/protocol.md), else the framed icon of a conversation not started (`closed`), or with `solid` the
   filled one of a started conversation (`stopped`), which the two menus that pick an agent for a new conversation draw;
   each with no dot; null when it gives neither. */
function newBarIcon(set, solid = false) {
  if (set && set.missing) return { icon: set.missing, missing: true };
  const icon = set && (solid ? set.stopped : set.closed);
  return icon ? { icon, missing: false } : null;
}

/* The agents the New bar's menu and New Conversation in This Group offer: the model's sources that can start
   conversations, of those its newSources names (agentTower.sessions.newConversationAgents), all of them when it names
   none, as a model built before that list did. */
function newAgentsOf(model) {
  const ids = model && Array.isArray(model.newSources) ? model.newSources : null;
  return ((model && model.sources) || []).filter((s) => (s.create || []).length && (!ids || ids.includes(s.id)));
}

/*
 * The filter menu, as Claude Code's Sessions view has it: Active, then Status, then Tabs, any of them chosen at once,
 * and this list's Pinned and Scheduled after them. A conversation has one status: Needs input while it waits on the user (a red dot
 * or ring), else Working while a turn or background work runs (a green dot or ring), else Completed. Active is Needs
 * input, Working or a reply not read yet. Open is open in this window. Scheduled is a conversation a scheduled task
 * will send its prompt to, the one whose row draws the alarm clock: the same `alarm` flag decides both
 * (src/scheduled-tasks/alarms.js). The flags are the ones the host gives a row:
 * `needs` and `runs` as passes(row, 'needs') and runs() in src/session-rules.js have them, `unread`, `here` and `alarm`.
 */
const STATUSES = [['needs', 'Needs input'], ['working', 'Working'], ['completed', 'Completed']];
const TABS = [['open', 'Open'], ['closed', 'Closed']];
function statusOf(r) { return r.needs ? 'needs' : r.runs ? 'working' : 'completed'; }
function isActive(r) { return !!r.unread || statusOf(r) !== 'completed'; }
/* A filter saved as a single name, 'open', 'running', 'needs' or 'pinned', is the same choice in the menu. */
const CHIP_CHOICE = { open: { tabs: ['open'] }, running: { statuses: ['working'] }, needs: { statuses: ['needs'] }, pinned: { pinned: true } };
/* The filter saved with setState, checked, its choices in the menu's order. */
function filterOf(saved) {
  const f = typeof saved === 'string' ? CHIP_CHOICE[saved] || {} : saved && typeof saved === 'object' ? saved : {};
  const pick = (v, all) => (Array.isArray(v) ? all.map(([k]) => k).filter((k) => v.includes(k)) : []);
  return { active: f.active === true, statuses: pick(f.statuses, STATUSES), tabs: pick(f.tabs, TABS), pinned: f.pinned === true, scheduled: f.scheduled === true };
}
/* The page's folds, filter and search once the host has asked it to show section `key` (the model's showSection, as
   the notification of what the list archived on its own does for Archived sessions): that section open, and no filter
   or search left on, since a filter keeps no archived row and a search can keep none of the section's. The agents
   hidden in the filter menu stay hidden. */
function showingSection(ui, key) {
  return { collapsed: Object.assign({}, ui.collapsed, { [key]: false }), filter: filterOf(null), search: '', searchOpen: false };
}
/* How many choices are on. */
function chosenOf(f) { return (f.active ? 1 : 0) + f.statuses.length + f.tabs.length + (f.pinned ? 1 : 0) + (f.scheduled ? 1 : 0); }
/* What the list says when the filter leaves out every row that the agents shown and the search leave, in Claude Code's
   words: "No active" while Active is the only choice and there is no search. */
function unmatchedWords(f, searching) { return chosenOf(f) === 1 && f.active && !searching ? 'No active conversations' : 'No conversations match the filter'; }
/* Whether the filter keeps a row. With nothing chosen it keeps every row, and otherwise no archived one. Active keeps
   what it counts and the conversation in front (`front`), whatever else is chosen. The other choices keep a row with
   one of the statuses chosen, if any are, one of the tabs chosen, if any are, a pin, if Pinned is, and the alarm
   clock, if Scheduled is. */
function keeps(r, f, front) {
  if (!chosenOf(f)) return true;
  if (r.archived) return false;
  if (f.active && (front || isActive(r))) return true;
  if (!f.statuses.length && !f.tabs.length && !f.pinned && !f.scheduled) return false;
  if (f.statuses.length && !f.statuses.includes(statusOf(r))) return false;
  if (f.tabs.length && !f.tabs.includes(r.here ? 'open' : 'closed')) return false;
  if (f.scheduled && !r.alarm) return false;
  return !f.pinned || !!r.pinned;
}
/* The menu's counts, over `rows` (those of every section but Recently closed, which only repeats rows of the others),
   each conversation once, leaving out archived ones and those of an agent hidden (`shown(row)` false). A search does
   not change them, as in Claude Code's view. */
function filterCounts(rows, shown) {
  const out = { active: 0, needs: 0, working: 0, completed: 0, open: 0, closed: 0, pinned: 0, scheduled: 0 };
  const seen = new Set();
  for (const r of rows) {
    if (!r || seen.has(r.key)) continue;
    seen.add(r.key);
    if (r.archived || !shown(r)) continue;
    out[statusOf(r)]++;
    out[r.here ? 'open' : 'closed']++;
    if (isActive(r)) out.active++;
    if (r.pinned) out.pinned++;
    if (r.alarm) out.scheduled++;
  }
  return out;
}

/* The relative luminance of a colour [r, g, b] in 0-255, and the contrast ratio of two colours, as WCAG defines them. */
function luminance(c) {
  return c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrastOf(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

/* A dimmed title is drawn in the theme's text colour `fg` mixed with the list's background `bg`. This gives the share
   of `fg` in that mix as a whole percentage: `least`, the style sheet's share for the kind of theme, if that keeps
   4.5:1 against `bg` (the contrast WCAG asks of text), else the smallest share above it that does. Text with less than
   4.5:1 to begin with is not dimmed. The aim is a little above 4.5, so that rounding the mix to whole values does not
   take it below. */
const DIM_RATIO = 4.6;
function dimShare(fg, bg, least) {
  for (let p = Math.max(0, Math.ceil(least)); p < 100; p++) {
    if (contrastOf(fg.map((v, i) => Math.round((v * p + bg[i] * (100 - p)) / 100)), bg) >= DIM_RATIO) return p;
  }
  return 100;
}

/* The words of a note under the New bar in parts: [{ text }] and { wbr: true } for a place to break after each dot
   inside a dotted name, such as a setting's (agentTower.chat.opencode.path), so that a list too narrow for the name
   breaks it between its parts. The words still wrap anywhere (session-list-page.css .sl-note-text) where a line has no
   such place. */
function noteParts(text) {
  const out = [];
  String(text == null ? '' : text).split(/((?<![\w.])[A-Za-z][\w-]*(?:\.[A-Za-z][\w-]*)+)/).forEach((p, i) => {
    if (!p) return;
    if (i % 2 === 0) { out.push({ text: p }); return; }
    p.split(/(?<=\.)/).forEach((q, k) => { if (k) out.push({ wbr: true }); out.push({ text: q }); });
  });
  return out;
}

(function () {
  'use strict';
  const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : { postMessage() {}, getState() { return null; }, setState() {} };
  const root = document.getElementById('root');
  if (!root) return;
  const send = (msg) => { try { host.postMessage(msg); } catch (_) { /* the host is gone */ } };
  /* The search box's and the names' editing keys and right-click menu, as VS Code's own boxes have them
     (chat/media/edit-keys.js, loaded before this file). */
  const EK = window.EditKeys || null;
  const MAC = /Mac/.test(navigator.platform || '');
  if (EK) EK.install(document, { mac: MAC, post: send });
  /* The notifications of the operating system that the core sends while no VS Code window has the focus
     (chat/media/system-notices.js, loaded before this file). */
  if (window.SystemNotices) window.SystemNotices.follow({ post: send, listen: (fn) => window.addEventListener('message', (e) => fn(e.data)), root: window });

  const saved = host.getState() || {};
  const boot = root.dataset.boot || '';
  const search = searchToRestore(saved, boot);
  const ui = {
    collapsed: Object.assign({ account: true, closed: true, archived: true }, saved.collapsed || {}),
    filter: filterOf(saved.filter),
    hidden: Object.assign({}, saved.hidden || {}),
    search,
    searchOpen: search !== '',
  };
  const keep = () => { try { host.setState({ collapsed: ui.collapsed, filter: ui.filter, hidden: ui.hidden, search: ui.search, boot }); } catch (_) { /* not kept */ } };

  /* ── building blocks ── */
  const SVG = 'http://www.w3.org/2000/svg';
  /* Line drawings on a 16 px grid, in the manner of VS Code's own icons. */
  const ICONS = {
    chevron: ['M6 4l4 4-4 4'],
    plus: ['M8 3v10', 'M3 8h10'],
    caret: ['M5 6.5l3 3 3-3'],
    search: ['M7 3a4 4 0 1 1 0 8a4 4 0 0 1 0-8z', 'M10 10l3.5 3.5'],
    close: ['M4.5 4.5l7 7', 'M11.5 4.5l-7 7'],
    check: ['M3.5 8.5l3 3 6-7'],
    pin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13'],
    unpin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13', 'M2.5 2.5l11 11'],
    pencil: ['M10.5 2.5l3 3-7.5 7.5H3v-3z'],
    archive: ['M2.5 3.5h11v3h-11z', 'M3.5 6.5v6h9v-6', 'M6.5 9h3'],
    /* Conversations in no group, a list of rows. */
    list: ['M5.5 4.5h8', 'M5.5 8h8', 'M5.5 11.5h8', 'M2.5 4.5h.5', 'M2.5 8h.5', 'M2.5 11.5h.5'],
    restore: ['M6 3.5l-3 3 3 3', 'M3 6.5h7a3 3 0 0 1 0 6H8'],
    history: ['M3 8a5 5 0 1 0 1.5-3.5', 'M3 2.5V5h2.5', 'M8 5.5V8l2 1.5'],
    folder: ['M2 4.5A1 1 0 0 1 3 3.5h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z'],
    account: ['M8 2.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5z', 'M3 13.5c.5-2.5 2.5-4 5-4s4.5 1.5 5 4'],
    filter: ['M2.5 3h11L9.5 8v4.5l-3 1V8z'],
    /* A bell, the mark of a reply not read. */
    mail: ['M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', 'M6.5 12.5a1.5 1.5 0 0 0 3 0', 'M8 1.5V3'],
    window: ['M5.5 2.5h8v6h-8z', 'M2.5 6.5h8v7h-8z', 'M2.5 9h8'],
    terminal: ['M2.5 3.5h11v9h-11z', 'M5 6.5l2 1.5-2 1.5', 'M8.5 10h3'],
    /* The server-process and extensions codicons (@vscode/codicons 0.0.45), their paths as the codicon font draws them:
       solid shapes, filled rather than stroked (session-row.css .sl-away), for the Agent Tower background process and for
       an agent's own panel in this window at a row's end. */
    'server-process': ['M10.5 12.499C10.5 13.051 10.052 13.499 9.5 13.499C8.948 13.499 8.5 13.051 8.5 12.499C8.5 11.947 8.948 11.499 9.5 11.499C10.052 11.499 10.5 11.947 10.5 12.499ZM13.5 8C13.224 8 13 8.224 13 8.5C13 8.776 13.224 9 13.5 9C13.776 9 14 8.776 14 8.5C14 8.224 13.776 8 13.5 8ZM15.852 9.331L15.798 9.464C15.758 9.56 15.712 9.652 15.661 9.741C15.601 9.844 15.544 9.929 15.482 10.011L15.398 10.122C15.304 10.246 15.141 10.295 14.994 10.243L14.502 10.069C14.472 10.059 14.438 10.061 14.409 10.077L14.345 10.184L14.257 10.674C14.235 10.782 14.165 10.875 14.066 10.925C14.029 10.943 13.945 10.961 13.812 10.978C13.704 10.992 13.595 10.999 13.487 10.999C13.386 10.999 13.285 10.994 13.185 10.981L13.043 10.963C12.888 10.944 12.763 10.826 12.736 10.672L12.643 10.154C12.638 10.123 12.617 10.093 12.591 10.078C12.568 10.064 12.542 10.06 12.516 10.064L12.152 10.193C12.161 10.202 12.17 10.214 12.17 10.214L12.299 10.38C12.478 10.614 12.626 10.868 12.741 11.139L12.824 11.335C12.842 11.378 12.851 11.424 12.851 11.47C12.851 11.641 12.727 11.737 12.727 11.737L12.134 12.238C12.028 12.328 12.014 12.445 12.014 12.497C12.014 12.603 12.061 12.678 12.094 12.718V12.72L12.724 13.261C12.724 13.261 12.848 13.357 12.848 13.528C12.848 13.575 12.839 13.621 12.821 13.664L12.739 13.858C12.625 14.129 12.477 14.385 12.299 14.619L12.172 14.784C12.155 14.807 12.064 14.921 11.895 14.921C11.856 14.921 11.816 14.914 11.778 14.901L11.04 14.641C11.004 14.629 10.966 14.623 10.929 14.623C10.896 14.623 10.685 14.631 10.602 14.847L10.447 15.662C10.42 15.812 10.298 15.927 10.147 15.946L9.937 15.972C9.795 15.99 9.652 15.999 9.508 15.999H9.49C9.345 15.999 9.2 15.99 9.056 15.972L8.85 15.946C8.7 15.928 8.578 15.815 8.549 15.666L8.409 14.904C8.379 14.742 8.237 14.624 8.072 14.624L7.957 14.644L7.224 14.9C7.186 14.913 7.146 14.92 7.106 14.92C6.937 14.92 6.846 14.805 6.829 14.783L6.702 14.618C6.522 14.384 6.373 14.128 6.258 13.857L6.176 13.662C6.158 13.619 6.149 13.572 6.149 13.526C6.149 13.355 6.273 13.259 6.273 13.259L6.866 12.758C6.99 12.656 6.989 12.516 6.989 12.498C6.989 12.445 6.976 12.357 6.909 12.278L6.279 11.736C6.279 11.736 6.155 11.64 6.155 11.469C6.155 11.422 6.164 11.376 6.182 11.333L6.264 11.139C6.377 10.869 6.523 10.613 6.699 10.379L6.826 10.214C6.843 10.191 6.934 10.076 7.104 10.076C7.145 10.076 7.185 10.083 7.224 10.097L7.959 10.357C7.995 10.369 8.033 10.375 8.07 10.375C8.103 10.375 8.314 10.366 8.397 10.151L8.551 9.336C8.579 9.186 8.7 9.071 8.852 9.052L9.062 9.026C9.209 9.007 9.356 8.998 9.503 8.998C9.65 8.998 9.797 9.007 9.943 9.026L10.153 9.052C10.304 9.07 10.426 9.185 10.454 9.335L10.594 10.097C10.624 10.259 10.765 10.377 10.93 10.377L11.039 10.357L11.622 10.151C11.615 10.144 11.609 10.137 11.603 10.129L11.515 10.016C11.387 9.848 11.281 9.667 11.198 9.475L11.144 9.341C11.086 9.199 11.125 9.035 11.242 8.935L11.645 8.589C11.676 8.548 11.706 8.489 11.657 8.429L11.244 8.076C11.128 7.975 11.089 7.812 11.148 7.67L11.203 7.537C11.244 7.439 11.291 7.344 11.343 7.254C11.395 7.164 11.453 7.076 11.517 6.992L11.605 6.877C11.699 6.752 11.864 6.703 12.009 6.757L12.503 6.933C12.533 6.944 12.567 6.94 12.596 6.924L12.657 6.821L12.744 6.329C12.773 6.179 12.893 6.064 13.044 6.042L13.187 6.021C13.399 5.994 13.609 5.992 13.815 6.018L13.958 6.036C14.114 6.055 14.239 6.174 14.266 6.328L14.358 6.846C14.364 6.877 14.383 6.905 14.412 6.921C14.434 6.934 14.463 6.939 14.486 6.934L15.001 6.752C15.145 6.702 15.303 6.749 15.398 6.869L15.487 6.982C15.618 7.153 15.723 7.336 15.804 7.529L15.858 7.661C15.917 7.804 15.877 7.969 15.76 8.069L15.356 8.414C15.324 8.458 15.297 8.516 15.344 8.574L15.756 8.928C15.872 9.028 15.91 9.19 15.852 9.331ZM12.073 11.368C11.991 11.181 11.888 11.005 11.766 10.841L11.276 11.016H11.273C11.234 11.03 11.095 11.078 10.918 11.078C10.876 11.078 10.047 11.055 9.901 10.224L9.807 9.715C9.705 9.704 9.602 9.699 9.499 9.699C9.396 9.699 9.293 9.704 9.191 9.715L9.098 10.222C9.088 10.278 9.074 10.333 9.055 10.386C8.806 11.043 8.164 11.071 8.063 11.071C7.95 11.071 7.836 11.053 7.726 11.016L7.236 10.841C7.115 11.005 7.012 11.182 6.929 11.368L7.325 11.702C7.602 11.939 7.694 12.252 7.694 12.497C7.694 12.797 7.564 13.09 7.324 13.292L6.929 13.626C7.011 13.812 7.114 13.989 7.235 14.153L7.728 13.978C7.78 13.959 7.834 13.945 7.888 13.935C7.956 13.921 8.026 13.914 8.095 13.914C8.706 13.914 9.042 14.391 9.102 14.775L9.191 15.282C9.293 15.293 9.396 15.299 9.499 15.299C9.602 15.299 9.705 15.294 9.807 15.282L9.9 14.775C9.911 14.719 9.925 14.664 9.944 14.61C10.197 13.953 10.84 13.926 10.941 13.926C11.055 13.926 11.168 13.944 11.278 13.98L11.768 14.154L11.766 14.152C11.887 13.988 11.989 13.811 12.072 13.625L11.675 13.289C11.395 13.046 11.307 12.743 11.307 12.496C11.307 12.196 11.437 11.904 11.676 11.702L12.073 11.368ZM14.713 8.085C14.758 8.008 14.816 7.938 14.884 7.877L15.093 7.699C15.061 7.635 15.026 7.574 14.986 7.514L14.666 7.625C14.422 7.675 14.223 7.641 14.054 7.543C13.842 7.421 13.697 7.214 13.654 6.975L13.609 6.719C13.538 6.713 13.466 6.714 13.396 6.719L13.277 7.194C13.179 7.368 13.075 7.472 12.952 7.543C12.742 7.665 12.49 7.687 12.263 7.607L12.018 7.519C11.999 7.549 11.98 7.58 11.962 7.611C11.95 7.631 11.94 7.651 11.93 7.67L11.917 7.696L11.91 7.71L12.169 7.936C12.479 8.309 12.419 8.691 12.287 8.919C12.243 8.995 12.186 9.064 12.115 9.127L11.907 9.306C11.938 9.368 11.974 9.429 12.014 9.488L12.335 9.377C12.578 9.328 12.778 9.363 12.946 9.46C13.155 9.58 13.305 9.794 13.346 10.033L13.391 10.285C13.461 10.29 13.532 10.289 13.605 10.285L13.727 9.81C13.818 9.641 13.923 9.535 14.051 9.461C14.26 9.34 14.511 9.316 14.74 9.397L14.983 9.483C15.004 9.452 15.024 9.42 15.044 9.385C15.06 9.356 15.076 9.326 15.091 9.295L14.832 9.069H14.83C14.522 8.697 14.581 8.313 14.713 8.085ZM4 14H5V15H4C2.343 15 1 13.657 1 12V4C1 2.343 2.343 1 4 1H12C13.657 1 15 2.343 15 4V5H2V12C2 13.105 2.895 14 4 14ZM2 4H14C14 2.895 13.105 2 12 2H4C2.895 2 2 2.895 2 4Z'],
    extensions: ['M15 4.95703C15 4.58711 14.8563 4.24054 14.5949 3.97992L12.0096 1.39234C11.4879 0.86922 10.5788 0.86922 10.0571 1.39234L8 3.45119V3.32321C8 2.55068 7.37187 1.922 6.6 1.922H2.4C1.62813 1.922 1 2.55068 1 3.32321V13.5988C1 14.3713 1.62813 15 2.4 15H12.6667C13.4385 15 14.0667 14.3713 14.0667 13.5988V9.39514C14.0667 8.62261 13.4385 7.99393 12.6667 7.99393H12.5379L14.5949 5.93508C14.8553 5.67445 15 5.32602 15 4.95703ZM2.4 2.85521H6.6C6.85667 2.85521 7.06667 3.06446 7.06667 3.32228V7.99299H1.93333V3.32228C1.93333 3.06446 2.14333 2.85521 2.4 2.85521ZM1.93333 13.5979V8.92714H7.06667V14.0649H2.4C2.14333 14.0649 1.93333 13.8547 1.93333 13.5979ZM13.1333 9.39421V13.5979C13.1333 13.8547 12.9233 14.0649 12.6667 14.0649H8V8.92714H12.6667C12.9233 8.92714 13.1333 9.13638 13.1333 9.39421ZM8 7.99299V6.46287L9.5288 7.99299H8ZM13.9351 5.2737L11.3488 7.86221C11.1789 8.03223 10.8859 8.03223 10.716 7.86221L8.12973 5.2737C8.0448 5.18963 7.99813 5.07753 7.99813 4.95796C7.99813 4.83839 8.0448 4.7263 8.12973 4.64129L10.716 2.05278C10.8009 1.96777 10.9129 1.92106 11.0324 1.92106C11.1519 1.92106 11.2639 1.96777 11.3488 2.05278L13.9351 4.64129C14.02 4.72536 14.0667 4.83746 14.0667 4.95703C14.0667 5.0766 14.02 5.1887 13.9351 5.2737Z'],
    tab: ['M2.5 12.5v-8h4l1 1.5h6v6.5z'],
    side: ['M2.5 3.5h11v9h-11z', 'M6.5 3.5v9'],
    /* An hourglass, drawn rather than the emoji, which a machine without a colour emoji font shows as a box. */
    hourglass: ['M4 2.5h8', 'M4 13.5h8', 'M5 2.5c0 3 3 3.5 3 5.5s-3 2.5-3 5.5', 'M11 2.5c0 3-3 3.5-3 5.5s3 2.5 3 5.5'],
    hourglassSolid: ['M4 2.5h8', 'M4 13.5h8', 'M5 2.5c0 3 3 3.5 3 5.5s-3 2.5-3 5.5h6c0-3-3-3.5-3-5.5s3-2.5 3-5.5z'],
  };
  const icon = (name, cls = 'sl-icon') => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('class', cls);
    s.setAttribute('aria-hidden', 'true');
    for (const d of ICONS[name]) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  /* `e` holding a note's words, with their places to break (noteParts()). */
  const worded = (e, text) => { for (const x of noteParts(text)) e.append(x.wbr ? document.createElement('wbr') : document.createTextNode(x.text)); return e; };
  const button = (cls, title, ...kids) => { const b = el('button', cls); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.append(...kids); return b; };
  /* `e`'s words set to `text`, in place in the text node that holds them alone, so that the page's nodes stay as they
     are (session-row.js markTitle says why). */
  const setText = (e, text) => {
    if (e.textContent === text) return;
    const n = e.firstChild;
    if (n && n.nodeType === 3 && !n.nextSibling) n.data = text;
    else e.textContent = text;
  };
  const themeColor = (id) => (id ? `var(--vscode-${String(id).replace(/\./g, '-')})` : '');
  const light = () => /\bvscode-(light|high-contrast-light)\b/.test(document.body.className);
  const logoOf = (sourceId) => { const l = model && model.logos && model.logos[sourceId]; return l ? (light() ? l.light : l.dark) || '' : ''; };
  const labelOf = (sourceId) => { const s = model && (model.sources || []).find((x) => x.id === sourceId); return s ? s.label : sourceId; };
  /* A row's icon for its dot and whether its conversation's program runs (`alive`, session-row.js), when its source
     gives one for each state (rowIcons): the icon its conversation's tab has in that state while it runs, and the framed
     one otherwise, each with the state's dot; a supervisor's (`steward`) row the supervisor's of
     that state, when the source gives those, and then the answer is 'steward'. False when there is none, and the row
     draws the logo and its own dot. Where an agent and no conversation is named, newLogo() draws its icon. */
  const ROW_STATE = { '': 'stopped', none: 'stopped', green: 'working', red: 'waiting', greenRing: 'background' };
  const NOT_STARTED = { stopped: 'closed', working: 'closedWorking', background: 'closedWorking', waiting: 'closedWaiting' };
  const stewardIconOf = (state) => `steward${state.charAt(0).toUpperCase()}${state.slice(1)}`;
  const rowLogo = (img, sourceId, dot, alive = false, steward = false) => {
    const set = model && model.rowIcons && model.rowIcons[sourceId];
    const known = Object.prototype.hasOwnProperty.call(ROW_STATE, dot || '') ? ROW_STATE[dot || ''] : '';
    const state = known && !alive ? NOT_STARTED[known] : known;
    const own = steward && set && state ? set[stewardIconOf(state)] : null;
    const icon = own || (set && state && set[state]);
    const src = icon ? (light() ? icon.light : icon.dark) || '' : '';
    if (!src) return false;
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.alt = labelOf(sourceId);
    return own ? 'steward' : true;
  };
  const setLogo = (img, sourceId) => { const src = logoOf(sourceId) || agentTowerSessionRow.letterLogo(labelOf(sourceId)); if (img.getAttribute('src') !== src) img.setAttribute('src', src); img.alt = labelOf(sourceId); };
  /* Whether the source's agent is not installed: its source gives the New bar the grey icon (newBarIcon). */
  const notInstalled = (sourceId) => { const n = newBarIcon(model && model.rowIcons && model.rowIcons[sourceId]); return !!(n && n.missing); };
  /* The icon of a source where an agent and no conversation is named, as the New bar's agent button draws it
     (newBarIcon): there, in the filter's menu of the agents shown and at the head of its Account &
     usage block; with `solid`, the filled one, in the New bar's agent menu and the agents of New Conversation in This
     Group; its logo when its source gives no row icons. */
  const newLogo = (img, sourceId, solid = false) => {
    const n = newBarIcon(model && model.rowIcons && model.rowIcons[sourceId], solid);
    const src = n ? (light() ? n.icon.light : n.icon.dark) || '' : '';
    if (!src) { setLogo(img, sourceId); return; }
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    img.alt = n.missing ? `${labelOf(sourceId)} (not installed)` : labelOf(sourceId);
  };

  /* ── the parts above the sections ── */
  const top = el('div', 'sl-top');
  /* The temporary toggle sits outside the New bar's frame, so that it does not read as one of the bar's halves. */
  const newRow = el('div', 'sl-new-row');
  const newBar = el('div', 'sl-new');
  const newAgent = button('sl-new-agent', 'Choose the agent of a new conversation');
  const newAgentLogo = el('img', 'sl-logo-img');
  newAgent.append(newAgentLogo, icon('caret'));
  newAgent.dataset.tool = 'agent';
  /* Each half has the solid hourglass beside its plus, shown in the plus's place while the half starts a temporary
     conversation (drawTop marks it sl-temp). */
  const newTab = button('sl-new-half', 'Start a conversation in a new editor tab', icon('plus', 'sl-icon sl-add'), icon('hourglassSolid', 'sl-icon sl-temp-mark'), el('span', '', 'New in tab'), icon('tab', 'sl-icon sl-place'));
  newTab.dataset.where = 'tab';
  const newSide = button('sl-new-half', 'Start a conversation in the sidebar', icon('plus', 'sl-icon sl-add'), icon('hourglassSolid', 'sl-icon sl-temp-mark'), el('span', '', 'New in sidebar'), icon('side', 'sl-icon sl-place'));
  newSide.dataset.where = 'sidebar';
  /* While it is pressed, the next conversation started in this window is temporary, from either half of the bar or from
     any other New Conversation entry of the window; then it turns off. */
  const newTemp = button('sl-new-temp', 'Temporary conversation: off. Click to make the next conversation you start temporary',
    icon('hourglass', 'sl-icon sl-hollow'), icon('hourglassSolid', 'sl-icon sl-solid'));
  newTemp.dataset.tool = 'temp';
  newTemp.setAttribute('aria-pressed', 'false');
  /* The hourglass belongs to the window and is kept by the host (src/session-list.js armTemp), which turns it off when
     another entry starts the temporary conversation. A click turns it on or off here at once and tells the host the
     click's number, and a model's hourglass is drawn only once the host has taken the latest click (takeTemp), so that
     a model sent before that click does not turn it back. */
  let tempOn = false;
  let tempSeq = 0;
  const drawTemp = () => { newTemp.classList.toggle('sl-on', tempOn); newTemp.setAttribute('aria-pressed', String(tempOn)); };
  const setTempOn = (on) => {
    const next = !!on && !newTemp.disabled;
    if (next === tempOn) return;
    tempOn = next;
    send({ kind: 'tempNext', on: tempOn, seq: ++tempSeq });
    drawTemp();
  };
  const takeTemp = (m) => {
    const t = m && m.tempNext;
    if (!t || !Number.isInteger(t.seq) || t.seq < tempSeq) return;
    tempSeq = t.seq;
    if (tempOn !== (t.on === true)) { tempOn = t.on === true; drawTemp(); }
  };
  /* A conversation from a half of the New bar, in the agent the bar shows: a click on the half, or New Session in the
     view's title bar. A click starts at most one conversation, as on the Claude Code panel: until the host answers that
     the one asked for has started (the 'created' message with its number), the bar starts no other, and the second
     click of a double click counts as part of the first (the click handler below). */
  let starting = 0;
  let startSeq = 0;
  function startNew(half) {
    if (!model || !half || half.disabled || starting) return;
    starting = ++startSeq;
    send({ kind: 'create', id: starting, sourceId: model.newSource, where: half.dataset.where, temporary: tempOn });
    setTempOn(false);
    drawTop();
  }
  newBar.append(newAgent, newTab, newSide);
  newRow.append(newBar, newTemp);
  /* A webview's native tooltip does not show in every VS Code, and where it does it would be drawn over the list's
     hover box, so these buttons name themselves in that box. */
  for (const b of [newAgent, newTab, newSide, newTemp]) b.removeAttribute('title');
  const nameButton = (b, text) => { if (b.getAttribute('aria-label') !== text) b.setAttribute('aria-label', text); };
  /* A bar too narrow for both labels keeps the default half's label and shows the other half as an icon, rather than
     as a label cut down to a letter or two. Narrower still, the agent's button drops its arrow, and then the default
     half's label is cut. */
  function fitNew() {
    newBar.classList.remove('sl-tight', 'sl-tighter', 'sl-tightest');
    const other = [newTab, newSide].find((b) => !b.classList.contains('sl-primary'));
    const label = other && other.querySelector('span');
    if (!label || label.scrollWidth <= label.clientWidth + 1) return;
    newBar.classList.add('sl-tight');
    for (const next of ['sl-tighter', 'sl-tightest']) {
      if (newBar.scrollWidth <= newBar.clientWidth + 1) return;
      newBar.classList.add(next);
    }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitNew()).observe(newBar);
  /*
   * The colour under the pointer of the New bar's default half, the one drawn in the button colour. Where the theme's
   * button hover colour is hard to tell from the button's own, as in VS Code's default themes or a theme that gives
   * both the same, it is the button's colour mixed 18% with black, or with white under dark text, so that the text
   * stays as readable.
   */
  const HOVER_MIN_RATIO = 1.3;
  /* Each named theme colour as [r, g, b], or null where the theme does not set it. */
  function themeColors(...names) {
    const css = getComputedStyle(document.documentElement);
    const probe = el('span');
    probe.style.display = 'none';
    root.appendChild(probe);
    const out = names.map((name) => {
      if (!css.getPropertyValue(name).trim()) return null;
      probe.style.color = `var(${name})`;
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(getComputedStyle(probe).color);
      return m ? m.slice(1, 4).map(Number) : null;
    });
    probe.remove();
    return out;
  }
  function fitHover() {
    const [bg, over, fg] = themeColors('--vscode-button-background', '--vscode-button-hoverBackground', '--vscode-button-foreground');
    if (bg && (!over || contrastOf(bg, over) < HOVER_MIN_RATIO)) {
      root.style.setProperty('--sl-primary-hover', `color-mix(in srgb, var(--vscode-button-background) 82%, ${fg && luminance(fg) < 0.4 ? '#ffffff' : '#000000'})`);
    } else root.style.removeProperty('--sl-primary-hover');
  }
  /* --sl-dim, the share of the text colour a title keeps on a row open somewhere else: the style sheet's for the kind of
     theme, raised by dimShare() where this theme's colours would leave the title under 4.5:1 against the list. */
  function fitDim() {
    const [fg, bg] = themeColors('--vscode-foreground', '--vscode-sideBar-background');
    const least = parseFloat(getComputedStyle(document.body).getPropertyValue('--sl-dim'));
    if (fg && bg && Number.isFinite(least)) root.style.setProperty('--sl-dim', `${dimShare(fg, bg, least)}%`);
    else root.style.removeProperty('--sl-dim');
  }
  const fitTheme = () => { fitHover(); fitDim(); };
  fitTheme();
  new MutationObserver(fitTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
  new MutationObserver(fitTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  /* The filter button, at the right of a row of its own, as in Claude Code's Sessions view. It names itself in the
     hover box, as the New bar's buttons do. */
  const tools = el('div', 'sl-tools');
  const filterBtn = button('sl-tool', 'Filter by status', icon('filter'));
  filterBtn.removeAttribute('title');
  filterBtn.dataset.tool = 'statusFilter';
  filterBtn.setAttribute('aria-haspopup', 'menu');
  filterBtn.setAttribute('aria-expanded', 'false');
  tools.append(filterBtn);
  const searchBox = el('div', 'sl-search sl-hidden');
  const searchInput = el('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search conversations…';
  searchInput.setAttribute('aria-label', 'Search conversations');
  searchInput.spellcheck = false;
  const clearBtn = button('sl-clear', 'Clear search', icon('close'));
  clearBtn.dataset.tool = 'clear';
  /* It names itself in the list's hover box, as the tool buttons do. */
  clearBtn.removeAttribute('title');
  searchBox.append(icon('search'), searchInput, clearBtn);
  const notes = el('div', 'sl-notes');
  top.append(newRow, tools, searchBox, notes);
  const body = el('div', 'sl-body');
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitColumns()).observe(body);
  const nullText = el('div', 'sl-empty sl-hidden', 'No conversations yet');
  /* Until the agents have listed their conversations once: a turning ring over the words, as Claude Code's view. */
  const loadingBox = el('div', 'sl-loading sl-hidden');
  loadingBox.setAttribute('role', 'status');
  loadingBox.append(el('div', 'sl-spinner'), el('div', 'sl-loading-text', 'Loading conversations\u2026'));
  const noneText = el('div', 'sl-empty sl-hidden', 'No conversations match');
  /* When the filter leaves out every row that the agents shown and the search leave, it says so, with a button that
     clears the filter, as Claude Code's view does. */
  const unmatched = el('div', 'sl-unmatched sl-hidden');
  const unmatchedText = el('div', 'sl-empty', '');
  const clearFilterBtn = button('sl-note-btn', '', 'Clear filter');
  clearFilterBtn.dataset.tool = 'clearFilter';
  unmatched.append(unmatchedText, clearFilterBtn);
  const hoverBox = el('div', 'sl-hover sl-hidden');
  root.append(top, body, loadingBox, nullText, noneText, unmatched, hoverBox);

  /* ── sections ── */
  /* Ungrouped and Archived have no icon; a blank as wide as one takes its place, so that every section's label starts
     in one column. */
  /* Each section's icon before its name, in the line style of the others: Archived sessions has the drawing of a row's
     Archive button. */
  const SECTION_ICON = { account: 'account', closed: 'history', group: 'folder', ungrouped: 'list', archived: 'archive' };
  function makeSection(key, kind) {
    const s = el('div', 'sl-section');
    s.dataset.key = key;
    const head = el('div', 'sl-head');
    head.dataset.toggle = key;
    head.tabIndex = -1;
    const name = el('span', 'sl-head-label');
    const count = el('span', 'sl-head-count');
    head.append(icon('chevron', 'sl-icon sl-chevron'));
    head.append(SECTION_ICON[kind] ? icon(SECTION_ICON[kind]) : el('span', 'sl-head-gap'));
    head.append(name, count);
    const list = el('div', 'sl-list');
    list.setAttribute('role', 'list');
    s.append(head, list);
    s._p = { head, name, count, list, rows: new Map() };
    return s;
  }
  const account = makeSection('account', 'account');
  account._p.name.textContent = 'Account & usage';
  account._p.count.remove();
  account._p.list.className = 'sl-accounts';
  account._p.list.removeAttribute('role');
  body.appendChild(account);
  const sectionEls = new Map();

  /* ── rows ── */
  /* Each row is drawn by src/page/session-row.js, which the chat pages' history list draws its rows with too. Here a
     section's rows are a list and each row an item of it, so that a screen reader reads the name the row is given
     (rowName); the buttons in a row stay buttons of their own. */
  const { makeRow, fillRow, markTitle } = agentTowerSessionRow.createRowPainter({
    el, icon, button, setText, doc: document, themeColor, setLogo, rowLogo,
    term: () => term(),
    restricted: () => !!model.restricted,
    sig: () => [ui.searchOpen && ui.search, logos.version, light(), model.restricted],
    /* An open hover box for this row is updated with it. */
    filled: (r, row) => { if (r === hoverRow && !hoverBox.classList.contains('sl-hidden')) hoverBox.textContent = row.hover || row.title; },
  });
  function reconcile(list, cache, rows, place) {
    const seen = new Set();
    let i = 0;
    for (const row of rows) {
      seen.add(row.key);
      let r = cache.get(row.key);
      if (!r) { r = makeRow(); r.setAttribute('role', 'listitem'); cache.set(row.key, r); if (viewWatch) viewWatch.observe(r); }
      fillRow(r, row, place);
      const at = list.children[i];
      if (at !== r) list.insertBefore(r, at || null);
      i++;
    }
    for (const [k, r] of cache) {
      if (seen.has(k)) continue;
      if (r === hl) hl = null;
      if (r === ctxRow) ctxRow = null;
      if (viewWatch) viewWatch.unobserve(r);
      inViewRows.delete(r);
      r.remove();
      cache.delete(k);
    }
  }

  /* ── the rows inside the scrolled view ── */
  /* The rows the view shows are told once it has held still this long, not every row a scroll passes over. */
  const IN_VIEW_MS = 200;
  const inViewRows = new Set();
  let inViewTold = null;
  let inViewTimer = 0;
  /* VS Code's webviews all have IntersectionObserver; it calls back only when a row comes into the view or leaves it,
     a section folding or the filter hiding rows included. */
  const viewWatch = typeof IntersectionObserver === 'function' ? new IntersectionObserver((seen) => {
    for (const x of seen) { if (x.isIntersecting) inViewRows.add(x.target); else inViewRows.delete(x.target); }
    clearTimeout(inViewTimer);
    inViewTimer = setTimeout(tellInView, IN_VIEW_MS);
  }, { root }) : null;
  function tellInView() {
    const keys = [...new Set([...inViewRows].filter((r) => r.isConnected && r.dataset.key).map((r) => r.dataset.key))].sort().slice(0, 200);
    const sig = keys.join('\n');
    if (sig === inViewTold) return;
    inViewTold = sig;
    send({ kind: 'inView', keys });
  }

  /* ── the model ── */
  let model = null;
  let logos = null;
  let hl = null;
  let ctxRow = null;
  let selection = new Set();
  let anchor = '';
  let aimed = null;
  let shownFront = '';
  let pendingGroupRename = '';
  let lastDetail = '';
  /* Set when a section was last drawn in the held order rather than the model's, so that letting go has something to
     redraw. */
  let held = false;
  /* The token of the last section shown as the host asked (apply). */
  let sectionShown = '';
  const still = () => body.matches(':hover') || !!cm || (!!hl && document.hasFocus() && root.contains(document.activeElement));
  function letRowsMove() {
    if (!held || still() || !model) return;
    held = false;
    apply(model);
  }

  function apply(next) {
    model = next || { sections: [], counts: {}, sources: [], accounts: [], menu: [], colors: [], logos: {}, empty: true };
    logos = logosNow(logos, { logos: model.logos, rowIcons: model.rowIcons });
    drawTop();
    drawAccounts(model.accounts || []);
    const hold = still();
    if (!hold) held = false;
    const keys = new Set();
    let i = 1;
    for (const sec of model.sections || []) {
      keys.add(sec.key);
      let se = sectionEls.get(sec.key);
      if (!se) { se = makeSection(sec.key, sec.kind); sectionEls.set(sec.key, se); }
      se._s = sec;
      if (sec.folded && !(sec.key in ui.collapsed)) { ui.collapsed[sec.key] = true; keep(); }
      se.dataset.kind = sec.kind;
      if (!se._p.name.isContentEditable) setText(se._p.name, sec.label);
      se._p.head._ctx = sec.kind === 'group' ? { group: true, made: !!sec.made, first: !!sec.first, last: !!sec.last } : null;
      se._p.head._groupId = sec.groupId || '';
      const rows = sec.rows || [];
      /* While the rows are held, a row that moved to another layer since it was drawn still moves into that layer,
         and the other rows stay where they are. */
      const turned = hold ? turnedOf((k) => { const r = se._p.rows.get(k); return (r && r._row) || null; }, rows) : [];
      const drawn = hold ? heldOrder([...se._p.list.children].map((r) => r.dataset.key), rows, turned) : rows;
      if (drawn.some((row, j) => row !== rows[j])) held = true;
      reconcile(se._p.list, se._p.rows, drawn, sec.key);
      const at = body.children[i];
      if (at !== se) body.insertBefore(se, at || null);
      i++;
    }
    for (const [k, se] of sectionEls) if (!keys.has(k)) { se.remove(); sectionEls.delete(k); }
    /* A section the host asks to be shown (showSection), once this page has it: opened, and scrolled to below. */
    const ask = model.showSection;
    const asked = ask && typeof ask.key === 'string' && typeof ask.token === 'string' && ask.token !== sectionShown && sectionEls.has(ask.key) ? ask : null;
    if (asked) { sectionShown = asked.token; Object.assign(ui, showingSection(ui, asked.key)); keep(); }
    for (const se of [account, ...sectionEls.values()]) se.classList.toggle('sl-open', !ui.collapsed[se.dataset.key]);
    /* So that the icons at the rows' end stand in columns, as the chat pages' history list keeps them too
       (session-row.js columnClasses). */
    for (const [cls, on] of agentTowerSessionRow.columnClasses((model.sections || []).flatMap((sec) => sec.rows || []))) root.classList.toggle(cls, on);
    filter();
    front();
    /* Its last row shown, then its header, each brought in with the block nearest: the header ends at the top of the list
       with as many of the rows as fit under it. */
    if (asked) {
      const se = sectionEls.get(asked.key), shownRows = [...se._p.list.children].filter((r) => !r.classList.contains('sl-hidden'));
      if (shownRows.length) shownRows[shownRows.length - 1].scrollIntoView({ block: 'nearest' });
      se._p.head.scrollIntoView({ block: 'nearest' });
      send({ kind: 'sectionShown', token: asked.token });
    }
    selection = new Set([...selection].filter((k) => rowsOf(k).length));
    paintSelection();
    if (pendingGroupRename) startRenameGroup(pendingGroupRename);
    /* Last, once the list is drawn: opening the menu again closes the open one first, which can draw the list. */
    if (cm && cm.agents && cm.agentsKey !== agentsKey()) cm.agents();
  }

  function drawTop() {
    const srcs = (model.sources || []).filter((s) => (s.create || []).length);
    const cur = srcs.find((s) => s.id === model.newSource) || srcs[0];
    newRow.classList.toggle('sl-hidden', !cur || !!model.restricted);
    if (cur) {
      newLogo(newAgentLogo, cur.id);
      nameButton(newAgent, notInstalled(cur.id) ? `New conversations start in ${cur.label}, which is not installed. Click to choose another agent`
        : `New conversations start in ${cur.label}. Click to choose another agent`);
      takeTemp(model);
      newTemp.disabled = !cur.temporary;
      if (newTemp.disabled) setTempOn(false);
      const at = tempOn ? (cur.temporaryAt || []) : cur.create;
      newTab.disabled = !at.includes('tab');
      newSide.disabled = !at.includes('sidebar');
      newTab.classList.toggle('sl-primary', model.newWhere !== 'sidebar' && !newTab.disabled);
      newSide.classList.toggle('sl-primary', model.newWhere === 'sidebar' && !newSide.disabled);
      /* While the hourglass is on, a half that can start one says it starts a temporary conversation, and shows the
         hourglass in place of its plus. */
      for (const [b, w] of [[newTab, 'tab'], [newSide, 'sidebar']]) {
        b.classList.toggle('sl-temp', tempOn && !b.disabled);
        if (tempOn && b.disabled && cur.create.includes(w)) nameButton(b, `${cur.label} starts temporary conversations only in ${w === 'tab' ? 'the sidebar' : 'a tab'}`);
        else if (tempOn && !b.disabled) nameButton(b, w === 'tab' ? 'Start a temporary conversation in a new editor tab' : 'Start a temporary conversation in the sidebar');
        else nameButton(b, w === 'tab' ? 'Start a conversation in a new editor tab' : 'Start a conversation in the sidebar');
      }
      nameButton(newTemp, cur.temporary ? (tempOn ? 'Temporary conversation: on. The next one you start is temporary. Click to turn off'
        : 'Temporary conversation: off. Click to make the next conversation you start temporary. It stays out of this list and is deleted after it is closed')
        : `${cur.label} cannot start temporary conversations${cur.temporaryWhy ? `: ${cur.temporaryWhy}` : ''}`);
      fitNew();
    }
    /* The lines under the New bar are drawn again only when what they show changes, as the accounts are: a model comes
       on every change in the list, and lines made anew under a pointer pressed on one of their buttons, or a button with
       the keyboard focus, would lose the click or the focus. */
    const label = (id) => { const s = (model.sources || []).find((x) => x.id === id); return s ? s.label : ''; };
    const sig = JSON.stringify([(model.problems || []).map((p) => p.text),
      (model.notices || []).map((n) => [n.id, label(n.id), n.text, (n.actions || []).map((a) => [a.label, a.i])]),
      (model.temps || []).map((c) => [c.key, c.text]), !!model.restricted, light(), logos ? logos.version : 0]);
    if (notes._sig === sig) return;
    notes._sig = sig;
    const lines = (model.problems || []).map((p) => worded(el('div', 'sl-note sl-warn'), p.text));
    for (const n of model.notices || []) {
      const line = el('div', 'sl-note sl-notice');
      const img = el('img', 'sl-logo-img');
      /* The agent's own logo, as its rows draw it: the New bar's grey icon of an agent not installed would read, alone
         before the words, as a button that closes the note. */
      setLogo(img, n.id);
      line.append(img, worded(el('span', 'sl-note-text'), n.text));
      for (const a of n.actions) { const b = button('sl-note-btn', '', a.label); b.dataset.notice = n.id; b.dataset.i = String(a.i); line.append(b); }
      lines.push(line);
    }
    /* A temporary conversation counting down to its deletion: Keep, Delete Now and Open, its notification's buttons. */
    for (const c of model.temps || []) {
      const line = el('div', 'sl-note sl-notice sl-countdown');
      line.append(el('span', 'sl-note-text', c.text));
      for (const [act, label] of [['keep', 'Keep'], ['deleteNow', 'Delete Now'], ['open', 'Open']]) {
        const b = button(act === 'keep' ? 'sl-note-btn sl-primary' : 'sl-note-btn', '', label);
        b.dataset.tempKey = c.key;
        b.dataset.tempAct = act;
        line.append(b);
      }
      lines.push(line);
    }
    if (model.restricted) {
      const line = el('div', 'sl-note sl-notice');
      const b = button('sl-note-btn', '', 'Manage Workspace Trust');
      b.dataset.tool = 'trust';
      line.append(el('span', 'sl-note-text', 'Restricted Mode: the list shows conversations and changes nothing. Some agents start only in a trusted workspace.'), b);
      lines.unshift(line);
    }
    notes.replaceChildren(...lines);
  }

  /* A bar near or at its limit by its source's own grading (`level`), as Claude Code grades its usage meter. */
  const nearLimit = (b) => b.level === 'high' || b.level === 'full';
  function drawAccounts(list) {
    account.classList.toggle('sl-hidden', !list.length);
    /* Folded, the section still shows the bars near or at their limit, as Claude Code's session list opens its usage
       meter by itself for one (session-list-page.css). */
    account.classList.toggle('sl-near', list.some((a) => (a.info.bars || []).some(nearLimit)));
    /* A head's icon is the New bar's (newLogo), which turns grey while the agent is not installed. */
    const icons = Object.entries(model.rowIcons || {}).map(([id, set]) => [id, !!set, !!(set && set.missing)]);
    const sig = JSON.stringify([list, light(), Object.keys(model.logos || {}).length, icons]);
    if (account._sig === sig) return;
    account._sig = sig;
    const kv = (r) => { const d = el('div', 'sl-kv'); d.append(el('span', 'sl-kv-k', r.label), el('span', 'sl-kv-v', r.value)); if (r.tooltip) d.title = r.tooltip; return d; };
    const parts = [];
    for (const a of list) {
      const block = el('div', 'sl-acct');
      const head = el('div', 'sl-acct-head');
      const img = el('img', 'sl-logo-img');
      newLogo(img, a.id);
      head.append(img, el('span', 'sl-acct-name', a.label));
      for (const l of a.info.links || []) {
        const b = button('sl-link', '', l.label);
        b.dataset.link = String(l.i);
        b.dataset.source = a.id;
        head.append(b);
      }
      block.append(head);
      const info = a.info;
      for (const r of info.rows) block.append(kv(r));
      for (const b of info.bars) {
        const u = el('div', 'sl-bar');
        const h = el('div', 'sl-kv');
        h.append(el('span', 'sl-kv-k', b.label), el('span', 'sl-kv-v', `${Math.round(b.percent)}%`));
        /* A bar its source grades takes the colours of that grading in place of the orange from 80%. */
        const track = el('div', 'sl-track'), fill = el('div', !b.level && b.percent >= 80 ? 'sl-fill sl-high' : 'sl-fill');
        if (nearLimit(b)) u.dataset.level = b.level;
        fill.style.width = `${b.percent}%`;
        track.appendChild(fill);
        u.append(h, track);
        if (b.resetsAt) u.append(el('div', 'sl-reset', resetText(b.resetsAt)));
        if (b.tooltip) u.title = b.tooltip;
        block.append(u);
      }
      if (info.bars.some(nearLimit)) block.classList.add('sl-acct-near');
      /* The conversation's own figures come last, under a heading of their own, so that the account's lines above are not
         read as the conversation's. */
      if (info.conversation) {
        block.append(el('div', 'sl-acct-sub', 'This conversation'));
        if (info.conversation.title) { const t = el('div', 'sl-acct-conv', info.conversation.title); t.title = info.conversation.title; block.append(t); }
        for (const r of info.conversation.rows) block.append(kv(r));
      }
      parts.push(block);
    }
    account._p.list.replaceChildren(...parts);
  }
  const pad = (n) => String(n).padStart(2, '0');
  function resetText(ms) {
    const d = new Date(ms);
    const left = ms - Date.now();
    if (left <= 0) return 'resets now';
    if (left < 24 * 3600e3) { const m = Math.round(left / 60e3); return `resets ${m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`}`; }
    return `resets ${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /* The conversation in front is drawn as the current one, and scrolled to once. */
  function front() {
    const k = (model && model.front) || '';
    for (const r of root.querySelectorAll('.sl-row.sl-current')) if (r.dataset.key !== k) r.classList.remove('sl-current');
    if (!k) { shownFront = ''; return; }
    const rs = rowsOf(k).filter((r) => r._place !== 'closed');
    for (const r of rs) r.classList.add('sl-current');
    if (k === shownFront) return;
    shownFront = k;
    const r = rs.find(onScreen);
    if (r) r.scrollIntoView({ block: 'nearest' });
  }

  function rowsOf(k) {
    const out = [];
    for (const se of sectionEls.values()) if (se._p.rows.has(k)) out.push(se._p.rows.get(k));
    return out;
  }

  /* ── filtering and searching ── */
  const term = () => (ui.searchOpen ? ui.search.trim() : '');
  function matches(row, q) {
    const s = q.toLowerCase();
    if (row.title.toLowerCase().includes(s) || (row.branch && row.branch.toLowerCase().includes(s))) return true;
    return s.length >= 4 && !/\s/.test(s) && row.id.toLowerCase().includes(s);
  }
  /* Whether a row is shown with nothing chosen in the filter: its agent is not hidden and it matches the search. */
  function inView(row) {
    if (ui.hidden[row.s]) return false;
    const q = term();
    return !q || matches(row, q);
  }
  const passes = (row) => inView(row) && keeps(row, ui.filter, !!model && row.key === model.front);
  const narrowing = () => !!(term() || Object.keys(ui.hidden).some((k) => ui.hidden[k]));
  const filtering = () => narrowing() || chosenOf(ui.filter) > 0;
  /* The rows the filter menu counts: those of every section but Recently closed. */
  const listedRows = () => [...sectionEls.values()].filter((se) => se.dataset.key !== 'closed').flatMap((se) => [...se._p.rows.values()].map((r) => r._row));
  function filter() {
    if (!model) return;
    const on = filtering();
    let shown = 0, viewed = 0;
    for (const se of sectionEls.values()) {
      let n = 0;
      for (const r of se._p.rows.values()) {
        const ok = passes(r._row);
        if (r._shown !== ok) { r._shown = ok; r.classList.toggle('sl-hidden', !ok); }
        if (!r._editing) markTitle(r);
        if (ok) n++;
        if (se.dataset.key !== 'closed' && inView(r._row)) viewed++;
      }
      if (se.dataset.key !== 'closed') shown += n;
      setText(se._p.count, String(n));
      const kind = se._s.kind;
      const empty = model.empty || (n === 0 && (on || kind === 'closed' || kind === 'archived' || (kind === 'group' && !se._s.made)
        || (kind === 'ungrouped' && (model.sections || []).length > 3)));
      se.classList.toggle('sl-hidden', empty);
      se.classList.toggle('sl-empty-group', kind === 'group' && n === 0);
    }
    const chosen = chosenOf(ui.filter);
    tools.classList.toggle('sl-hidden', !!model.empty);
    filterBtn.classList.toggle('sl-on', chosen > 0);
    nameButton(filterBtn, chosen ? `Filter by status, ${chosen} selected` : 'Filter by status');
    if (cm && cm.opener === filterBtn) setStatusCounts();
    searchBox.classList.toggle('sl-hidden', !ui.searchOpen);
    clearBtn.classList.toggle('sl-hidden', !ui.search);
    if (searchInput.value !== ui.search) searchInput.value = ui.search;
    loadingBox.classList.toggle('sl-hidden', !model.loading);
    nullText.classList.toggle('sl-hidden', !model.empty || on || !!model.loading);
    const byFilter = on && shown === 0 && !model.empty && chosen > 0 && viewed > 0;
    setText(unmatchedText, unmatchedWords(ui.filter, !!term()));
    unmatched.classList.toggle('sl-hidden', !byFilter);
    noneText.classList.toggle('sl-hidden', !(on && shown === 0 && !model.empty) || byFilter);
    wantDetail();
    fitColumns();
  }

  /* A row keeps the room of the icons other rows have at their end only while it costs the row nothing it shows
     (session-row.js fitRows): once the rows are drawn or filtered, and when the list's width changes. */
  function fitColumns() { agentTowerSessionRow.fitRows(body.querySelectorAll('.sl-row')); }

  /* The host asks the source to read the dot and unread mark of rows on screen that it has not read yet. */
  function wantDetail() {
    const keys = visibleRows().filter((r) => r._row.detail === false).map((r) => r._row.key).slice(0, 200);
    const sig = keys.join('\n');
    if (sig === lastDetail) return;
    lastDetail = sig;
    if (keys.length) send({ kind: 'wantDetail', keys });
  }

  /* ── menus ── */
  /*
   * The page draws its menus itself: VS Code's native menu can list only the commands in
   * package.json, so it cannot offer the user's groups, the agents or a colour swatch. The model carries the items and
   * when each is offered (menuItems in src/session-list.js).
   */
  const EDGE = 8;
  const SUB_CLOSE_MS = 150;
  const SUB_OPEN_MS = 250;
  let cm = null;
  let swallowClick = false;
  const inCtx = (t) => !!(cm && t && t.closest && t.closest('.sl-ctx'));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* A when clause: `key` and `!key`, joined by &&. */
  function holds(when, ctx) {
    return String(when || '').split('&&').map((p) => p.trim()).filter(Boolean).every((p) => (p.charAt(0) === '!' ? !ctx[p.slice(1)] : !!ctx[p]));
  }
  function colorItems(keys) {
    const of = (k) => { const r = rowsOf(k)[0]; return r ? String(r._row.color || '').replace(/^charts\./, '') : ''; };
    const first = keys.length ? of(keys[0]) : '';
    const current = keys.every((k) => of(k) === first) ? first : null;
    return [{ label: 'Default', pick: '', swatch: '', checked: current === '' },
      ...(model.colors || []).map((c, i) => ({ label: cap(c.name), pick: c.name, swatch: themeColor(c.color), checked: current === c.name, separatorBefore: i === 0 }))];
  }
  /* Add to Group's submenu: the groups, except one that already holds every conversation in `keys`. */
  function groupItems(keys) {
    const holdsAll = (g) => keys.every((k) => { const se = sectionEls.get(`group:${g.id}`); return !!se && se._p.rows.has(k); });
    return (model.groups || []).filter((g) => !holdsAll(g)).map((g) => ({ label: g.name, pick: g.id }));
  }
  const agentItems = () => newAgentsOf(model).map((s) => ({ label: s.label, pick: s.id, logo: s.id, solid: true }));
  /* The agents the menus for a new conversation offer now, as one string: a menu of them that is open is drawn again
     when it changes (apply), as once the window has looked for their programs again. */
  const agentsKey = () => newAgentsOf(model).map((s) => s.id).join('\n');
  function itemsFor(ctx, keys) {
    const out = [];
    let last = '';
    for (const m of model.menu || []) {
      if (!holds(m.when, ctx)) continue;
      if (model.restricted && !['openTab', 'openSidebar', 'switchTo', 'resume', 'markUnread', 'markRead'].includes(m.name)) continue;
      const sub = m.submenu === 'color' ? colorItems(keys) : m.submenu === 'group' ? groupItems(keys) : m.submenu === 'agent' ? agentItems() : null;
      if (sub && !sub.length) continue;
      let label = m.title;
      if (m.rows) {
        const n = keys.filter((k) => { const rs = rowsOf(k); return rs.length > 0 && rs.every((r) => r._row && r._row[m.rows]); }).length;
        if (!n) continue;
        if (n > 1) label = String(m.plural || m.title).replace('{n}', String(n));
      }
      out.push({ label, name: m.name, submenu: sub, separatorBefore: out.length > 0 && m.group !== last });
      last = m.group;
    }
    return out;
  }
  function mainLeft(x, w, hasSub) {
    const left = Math.max(EDGE, Math.min(x, window.innerWidth - w - EDGE));
    if (!hasSub || left + w - 2 + w <= window.innerWidth - EDGE || left - w + 2 >= EDGE) return left;
    return Math.max(EDGE, window.innerWidth - EDGE - w + 2 - w);
  }
  /* The left edge of a submenu beside its item, on its right or else its left, or null when the list is too narrow for
     either. */
  function subBeside(at, w) {
    if (at.right - 2 + w <= window.innerWidth - EDGE) return at.right - 2;
    if (at.left - w + 2 >= EDGE) return at.left - w + 2;
    return null;
  }
  const SUB_UNCOVERED = 48;
  /* The left edge of a submenu laid over part of its menu against the window's right edge, so that the item's label, at
     its start, stays in view; null when that leaves less than SUB_UNCOVERED pixels of the item. */
  function subOver(at, w) {
    const left = Math.max(EDGE, window.innerWidth - EDGE - w);
    return left - at.left >= SUB_UNCOVERED ? left : null;
  }
  const fitTop = (y, h) => Math.max(EDGE, Math.min(y, window.innerHeight - h - EDGE));
  /* `ticks`: the menu marks a choice, so each item has a column for its tick. */
  function itemButton(it, ticks) {
    const b = el('button', 'sl-ctx-item');
    b.type = 'button';
    b.setAttribute('role', it.checkbox ? 'menuitemcheckbox' : 'menuitem');
    if (it.checkbox) b.setAttribute('aria-checked', it.checked ? 'true' : 'false');
    const label = el('span', 'sl-ctx-label');
    if (ticks) { const c = el('span', it.checked ? 'sl-check sl-checked' : 'sl-check'); c.appendChild(icon('check')); label.append(c); }
    if (typeof it.swatch === 'string') { const s = el('span', it.swatch ? 'sl-swatch' : 'sl-swatch sl-swatch-none'); if (it.swatch) s.style.background = it.swatch; label.append(s); }
    if (it.logo) { const img = el('img', 'sl-logo-img'); newLogo(img, it.logo, !!it.solid); label.append(img); }
    label.append(it.label);
    b.append(label);
    if (it.filter) b.dataset.filter = it.filter;
    if (typeof it.count === 'number') { const n = el('span', 'sl-ctx-count'); b.append(n); countInto(n, it.count, it.dot); }
    if (it.submenu) { b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); b.append(el('span', 'sl-ctx-chevron', '›')); }
    return b;
  }
  /* An item's count at its end, after a dot like the rows' (`dot`, 'red' or 'green') while the count is not 0. */
  function countInto(n, count, dot) {
    const kids = dot && count > 0 ? [el('span', `sl-ctx-dot d-${dot}`), el('span', '', String(count))] : [el('span', '', String(count))];
    if (n.textContent !== String(count) || n.childNodes.length !== kids.length) n.replaceChildren(...kids);
  }
  /* `kind` names a menu of its own look, as the filter menu's square boxes. An item with a `heading` starts a group
     under that heading, after its separator; a separator ends a group. */
  function menuBox(items, sub, kind = '') {
    const box = el('div', `${sub ? 'sl-ctx sl-ctx-sub' : 'sl-ctx'}${kind ? ` sl-ctx-${kind}` : ''}`);
    box.setAttribute('role', 'menu');
    const ticks = items.some((it) => it.checkbox || it.checked);
    let group = box;
    const buttons = items.map((it, i) => {
      if (it.separatorBefore) { box.append(el('div', 'sl-ctx-sep')); group = box; }
      if (it.heading) {
        group = el('div', 'sl-ctx-group');
        group.setAttribute('role', 'group');
        const head = el('div', 'sl-ctx-head', it.heading);
        head.id = `sl-ctx-head-${i}`;
        group.setAttribute('aria-labelledby', head.id);
        group.append(head);
        box.append(group);
      }
      const b = itemButton(it, ticks);
      group.append(b);
      return b;
    });
    /* The item under the pointer takes the focus, so only one item at a time looks chosen. */
    box.addEventListener('mouseover', (e) => { const b = e.target.closest('.sl-ctx-item'); if (b && document.activeElement !== b) b.focus({ preventScroll: true }); });
    return { box, buttons };
  }
  /* A menu that marks a single choice opens on its ticked item, because the focus is drawn like a choice too and two
     items would look chosen; any other menu opens on its first item. */
  const startOf = (items, buttons) => buttons[items.findIndex((it) => it.checked && !it.checkbox)] || buttons[0];
  const rectOf = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.left + b.width, top: b.top, bottom: b.top + b.height }; };
  /* A menu given `rebuild` stays open after a pick and is drawn again from it, as the agents' checkboxes are. One given
     `right` ends there instead of starting at `x`. `opener`, the button that opened the menu, reads as expanded while
     it is open. One given `agents`, a menu that offers the agents for a new conversation, is opened again with it once
     the agents it offers change while it is open (agentsKey). */
  function openCtx(x, y, items, run, { rebuild = null, right = null, opener = null, kind = '', agents = null, place = null } = {}) {
    closeCtx();
    hideHover();
    const { box, buttons } = menuBox(items, false, kind);
    buttons.forEach((b, i) => { b.addEventListener('mouseenter', () => hoverItem(i)); b.addEventListener('mouseleave', (e) => leaveSub(e, i)); });
    box.addEventListener('scroll', () => closeSub(false));
    /* A menu opened by a right-click appears under a still pointer, and the item there must not open its submenu over
       the rest of the menu. */
    box.addEventListener('mousemove', (e) => {
      if (!cm || cm.box !== box || cm.moved || Math.abs(e.clientX - cm.x) + Math.abs(e.clientY - cm.y) < 4) return;
      cm.moved = true;
      const i = cm.buttons.indexOf(e.target.closest && e.target.closest('.sl-ctx-item'));
      if (i >= 0) hoverItem(i);
    });
    root.appendChild(box);
    cm = { box, buttons, items, run, rebuild, right, opener, kind, place, back: document.activeElement || null, sub: null, subButtons: [], subAt: -1, timer: 0, x, y,
      moved: false, opening: -1, openTimer: 0, agents, agentsKey: agents ? agentsKey() : '' };
    if (opener) opener.setAttribute('aria-expanded', 'true');
    box.style.left = `${mainLeft(right === null ? x : right - box.offsetWidth, box.offsetWidth, items.some((it) => it.submenu))}px`;
    box.style.top = `${fitTop(y, box.offsetHeight)}px`;
    const first = startOf(items, buttons);
    if (first) first.focus();
  }
  const stopTimer = () => { if (cm && cm.timer) { clearTimeout(cm.timer); cm.timer = 0; } };
  const stopOpen = () => { if (cm && cm.openTimer) { clearTimeout(cm.openTimer); cm.openTimer = 0; } if (cm) cm.opening = -1; };
  const closeSoon = () => { stopTimer(); cm.timer = setTimeout(() => { if (cm) { cm.timer = 0; closeSub(false); } }, SUB_CLOSE_MS); };
  function hoverItem(i) {
    if (!cm) return;
    if (cm.items[i].submenu) {
      if (cm.subAt === i) { stopTimer(); stopOpen(); return; }
      if (cm.sub && !cm.subInPlace) closeSoon();
      if (!cm.moved) return;
      stopOpen();
      cm.opening = i;
      cm.openTimer = setTimeout(() => { if (cm && cm.opening === i) { cm.openTimer = 0; cm.opening = -1; openSub(i, false, true); } }, SUB_OPEN_MS);
      return;
    }
    stopOpen();
    if (!cm.sub) return;
    closeSoon();
  }
  /* The pointer moved off a submenu or its item to somewhere outside both: the submenu closes after SUB_CLOSE_MS unless
     the pointer comes back first. A submenu that took the menu's place (see openSub below) is left open. */
  function leaveSub(e, i) {
    if (cm && cm.opening === i) stopOpen();
    if (!cm || !cm.sub || cm.subAt !== i || cm.subInPlace) return;
    const to = e.relatedTarget;
    if (to && (cm.sub.contains(to) || cm.buttons[i].contains(to))) return;
    stopTimer();
    cm.timer = setTimeout(() => { if (cm) { cm.timer = 0; closeSub(false); } }, SUB_CLOSE_MS);
  }
  /*
   * Opens item i's submenu beside it; resting the pointer on the item opens it, as do the right arrow key, Enter, Space
   * and a click. Where the list is too narrow for that, the submenu is laid over part of the menu, leaving the start of
   * the item in view. Where even that does not fit, it takes the menu's place, under a first line naming the item that
   * goes back to the menu; it then opens only on a click or a key, since one opened by the pointer passing over the
   * item would cover the rest of the menu.
   */
  function openSub(i, focus, byPointer = false) {
    stopTimer();
    stopOpen();
    if (cm.subAt !== i) {
      if (byPointer && cm.inPlace && cm.inPlace.has(i)) { closeSub(false); return; }
      closeSub(false);
      const parent = cm.buttons[i];
      const { box, buttons } = menuBox(cm.items[i].submenu, true);
      box.addEventListener('mouseenter', stopTimer);
      box.addEventListener('mouseleave', (e) => leaveSub(e, i));
      root.appendChild(box);
      const at = rectOf(parent);
      const beside = subBeside(at, box.offsetWidth);
      const left = beside === null ? subOver(at, box.offsetWidth) : beside;
      cm.subInPlace = left === null;
      if (left === null) {
        (cm.inPlace || (cm.inPlace = new Set())).add(i);
        if (byPointer) { box.remove(); return; }
        const back = el('button', 'sl-ctx-item sl-ctx-back');
        back.type = 'button';
        back.setAttribute('role', 'menuitem');
        back.append(el('span', 'sl-ctx-label', `‹ ${cm.items[i].label}`));
        box.prepend(back, el('div', 'sl-ctx-sep'));
        box.style.minWidth = `${cm.box.offsetWidth}px`;
        box.style.left = cm.box.style.left;
        box.style.top = `${fitTop(parseFloat(cm.box.style.top) || EDGE, box.offsetHeight)}px`;
        cm.box.style.visibility = 'hidden';
      } else {
        box.style.left = `${left}px`;
        box.style.top = `${fitTop(at.top - 3, box.offsetHeight)}px`;
      }
      parent.classList.add('sl-ctx-open');
      parent.setAttribute('aria-expanded', 'true');
      Object.assign(cm, { sub: box, subButtons: buttons, subAt: i });
    }
    const first = focus && startOf(cm.items[i].submenu, cm.subButtons);
    if (first) first.focus();
  }
  function closeSub(focusParent) {
    stopTimer();
    if (!cm || !cm.sub) return;
    const parent = cm.buttons[cm.subAt];
    cm.sub.remove();
    cm.box.style.visibility = '';
    Object.assign(cm, { sub: null, subButtons: [], subAt: -1, subInPlace: false });
    parent.classList.remove('sl-ctx-open');
    parent.setAttribute('aria-expanded', 'false');
    if (focusParent) parent.focus();
  }
  function closeCtx() {
    if (!cm) return;
    const was = cm;
    stopTimer();
    stopOpen();
    const a = document.activeElement;
    const had = !a || a === document.body || was.box.contains(a) || (!!was.sub && was.sub.contains(a));
    if (was.sub) was.sub.remove();
    was.box.remove();
    if (was.opener) was.opener.setAttribute('aria-expanded', 'false');
    cm = null;
    if (had && was.back && was.back.isConnected) was.back.focus({ preventScroll: true });
    letGoAim();
    letRowsMove();
  }
  function pressItem(b) {
    if (!cm) return;
    if (b.classList.contains('sl-ctx-back')) { closeSub(true); return; }
    const j = cm.subButtons.indexOf(b);
    const i = j >= 0 ? cm.subAt : cm.buttons.indexOf(b);
    const it = cm.items[i];
    if (!it) return;
    if (j < 0 && it.submenu) { openSub(i, true); return; }
    const run = cm.run, pick = j >= 0 ? it.submenu[j].pick : undefined;
    if (cm.rebuild) {
      run(it, pick);
      /* Drawn again where its opener is now: a pick that shortens the list takes away its scrollbar, and the button the
         menu hangs from moves with the list's right edge. */
      const { rebuild, back, opener, kind, place } = cm;
      const at = place ? place() : { x: cm.x, y: cm.y, right: cm.right };
      openCtx(at.x, at.y, rebuild(), run, { rebuild, right: at.right, opener, kind, place });
      cm.back = back;
      if (cm.buttons[i]) cm.buttons[i].focus();
      return;
    }
    closeCtx();
    hoverQuiet = true;
    run(it, pick);
  }
  function ctxKey(e) {
    const inSub = !!cm.sub && cm.sub.contains(e.target);
    const list = inSub ? cm.subButtons : cm.buttons;
    const b = e.target.closest('.sl-ctx-item');
    const at = b ? list.indexOf(b) : -1;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      if (!inSub) closeSub(false);
      const n = list.length, down = k === 'ArrowDown';
      const next = list[at < 0 ? (down ? 0 : n - 1) : (at + (down ? 1 : n - 1)) % n];
      if (next) next.focus();
    } else if (k === 'ArrowRight') {
      if (!inSub && at >= 0 && cm.items[at].submenu) openSub(at, true);
    } else if (k === 'ArrowLeft') {
      if (inSub) closeSub(true);
    } else if (k === 'Enter' || k === ' ') {
      if (b) pressItem(b);
    } else if (k === 'Escape') {
      if (cm.sub) closeSub(inSub); else closeCtx();
    } else if (k !== 'Tab') return;
    e.preventDefault();
  }
  /* A row's menu acts on the whole selection when the row is part of it. */
  const keysFor = (r) => (selection.has(r._row.key) ? [...selection] : [r._row.key]);
  function openRowMenu(r, e) {
    if (!model || !r._row || r._editing) return false;
    const keys = keysFor(r);
    const items = itemsFor({ ...(r._row.ctx || {}), single: keys.length === 1 }, keys);
    if (!items.length) return false;
    /* Delete... left out of an archived row's menu goes to the Agent Tower output channel with the reason this page was
       given, so that a missing one can be told apart from a stale one afterwards. */
    if (!items.some((it) => it.name === 'delete')) {
      const left = keys.map((k) => rowsOf(k)[0]).filter((x) => x && x._row && x._row.archived).map((x) => ({ key: x._row.key, why: x._row.deleteWhy || '' }));
      if (left.length) send({ kind: 'noDelete', rows: left });
    }
    const at = rectOf(r);
    const pointer = !!e && typeof e.clientX === 'number' && !!(e.clientX || e.clientY);
    openCtx(pointer ? e.clientX : at.left + 8, pointer ? e.clientY : at.bottom, items, (it, pick) => {
      if (it.name === 'rename') startRename(r);
      else send({ kind: 'act', name: it.name, keys, pick });
    });
    return true;
  }
  /* The keys of the rows of section `se` that the list shows now and that can be archived. */
  const shownArchivable = (se) => [...se._p.rows.values()].filter((r) => r._shown !== false && r._row && r._row.archivable).map((r) => r._row.key);
  /* A group's menu. One with New Conversation in This Group has the window look for the agents' programs again as it
     opens, and is opened again (`again`) once the agents it offers change. */
  function openGroupMenu(head, e, again = false) {
    if (!model || !head._ctx || head.querySelector('.sl-editing')) return false;
    const se = [...sectionEls.values()].find((x) => x._p.head === head);
    const archive = se ? shownArchivable(se) : [];
    const items = itemsFor({ ...head._ctx, archivable: archive.length > 0, searching: !!term() }, []);
    if (!items.length) return false;
    const offers = items.some((it) => it.name === 'newInGroup');
    const at = rectOf(head);
    const pointer = !!e && typeof e.clientX === 'number' && !!(e.clientX || e.clientY);
    const groupId = head._groupId;
    openCtx(pointer ? e.clientX : at.left + 8, pointer ? e.clientY : at.bottom, items, (it, pick) => {
      if (it.name === 'renameGroup') startRenameGroup(groupId);
      else if (it.name === 'archiveGroup' || it.name === 'archiveMatching') send({ kind: 'act', name: 'archive', keys: archive });
      else send({ kind: 'groupAct', name: it.name, groupId, pick });
    }, { agents: offers ? () => openGroupMenu(head, e, true) : null });
    if (offers && !again) send({ kind: 'agentsWanted' });
    return true;
  }
  /* The New bar's agent menu. As it opens the window looks for the agents' programs again, and it is opened again
     (`again`) once the agents it offers change: an agent installed since the last look comes into it, and one removed
     goes. */
  function openAgentMenu(again = false) {
    const srcs = newAgentsOf(model);
    const items = srcs.map((s) => ({ label: s.label, pick: s.id, logo: s.id, solid: true, checked: s.id === model.newSource || (!model.newSource && s === srcs[0]) }));
    const at = rectOf(newBar);
    openCtx(at.left, at.bottom + 2, items, (it) => send({ kind: 'newSource', sourceId: it.pick, where: model.newWhere }), { agents: () => openAgentMenu(true) });
    if (!again) send({ kind: 'agentsWanted' });
  }
  /* The filter button's menu: each choice ticks on and off and the menu stays open, as in Claude Code's view. Needs
     input and Working have the dot of their rows before a count that is not 0. */
  const statusCounts = () => filterCounts(listedRows(), (r) => !ui.hidden[r.s]);
  function statusItems() {
    const c = statusCounts(), f = ui.filter;
    const item = (k, label, checked, more) => Object.assign({ label, filter: k, checkbox: true, checked, count: c[k] }, more);
    return [item('active', 'Active', f.active, {}),
      ...STATUSES.map(([k, label], i) => item(k, label, f.statuses.includes(k), { separatorBefore: i === 0, heading: i === 0 ? 'Status' : '',
        dot: k === 'needs' ? 'red' : k === 'working' ? 'green' : '' })),
      ...TABS.map(([k, label], i) => item(k, label, f.tabs.includes(k), { separatorBefore: i === 0, heading: i === 0 ? 'Tabs' : '' })),
      item('pinned', 'Pinned', f.pinned, { separatorBefore: true }), item('scheduled', 'Scheduled', f.scheduled, {})];
  }
  function toggleChoice(k) {
    const f = ui.filter;
    const flip = (list) => (list.includes(k) ? list.filter((x) => x !== k) : list.concat(k));
    if (k === 'active') f.active = !f.active;
    else if (k === 'pinned') f.pinned = !f.pinned;
    else if (k === 'scheduled') f.scheduled = !f.scheduled;
    else if (STATUSES.some(([s]) => s === k)) f.statuses = flip(f.statuses);
    else f.tabs = flip(f.tabs);
    ui.filter = filterOf(f);
    keep();
    filter();
  }
  function openStatusMenu() {
    const place = () => { const at = rectOf(filterBtn); return { x: at.left, y: at.bottom + 2, right: at.right }; };
    const at = place();
    openCtx(at.x, at.y, statusItems(), (it) => toggleChoice(it.filter), { rebuild: statusItems, right: at.right, opener: filterBtn, kind: 'filter', place });
  }
  /* The open menu's counts, kept current as the list changes under it. */
  function setStatusCounts() {
    const c = statusCounts();
    for (const b of cm.buttons) {
      const n = b.querySelector('.sl-ctx-count');
      const it = cm.items[cm.buttons.indexOf(b)];
      if (n && it && it.filter) countInto(n, c[it.filter], it.dot);
    }
  }
  function clearFilter() {
    ui.filter = filterOf(null);
    keep();
    filter();
    filterBtn.focus();
  }
  /* Which agents' conversations the list shows: the filter tool in the view's title bar. */
  function openSourceMenu() {
    const items = () => (model.sources || []).map((s) => ({ label: s.label, pick: s.id, logo: s.id, checkbox: true, checked: !ui.hidden[s.id] }));
    const list = items();
    if (!list.length) return;
    const place = () => ({ x: root.clientWidth - 8, y: 4, right: null });
    openCtx(place().x, 4, list, (it) => { if (ui.hidden[it.pick]) delete ui.hidden[it.pick]; else ui.hidden[it.pick] = true; keep(); filter(); }, { rebuild: items, place });
  }
  function aimAt(r, pointer) {
    ctxRow = r;
    aimed = { row: r, alone: !selection.has(r._row.key), pointer: !!pointer };
    if (aimed.alone) { anchor = r._row.key; select([r._row.key]); }
    highlight(r, false);
  }
  function letGoAim() {
    const a = aimed;
    aimed = null;
    if (!a) return;
    if (a.alone && selection.size === 1 && selection.has(a.row._row.key)) select([]);
    if (a.pointer && hl === a.row) highlight(null);
  }

  /* ── selection ── */
  const onScreen = (r) => !r.closest('.sl-hidden, .sl-section:not(.sl-open)');
  const visibleRows = () => [...root.querySelectorAll('.sl-row')].filter(onScreen);
  function paintSelection() {
    for (const r of root.querySelectorAll('.sl-row.sl-selected')) if (!selection.has(r.dataset.key)) r.classList.remove('sl-selected');
    for (const k of selection) for (const r of rowsOf(k)) r.classList.add('sl-selected');
  }
  function select(keys) {
    selection = new Set(keys);
    paintSelection();
    send({ kind: 'select', keys: [...selection] });
  }
  function highlight(r, scroll = true) {
    if (hl && hl !== r) hl.classList.remove('sl-hl');
    hl = r || null;
    if (hl) { hl.classList.add('sl-hl'); if (scroll) hl.scrollIntoView({ block: 'nearest' }); }
    else letRowsMove();
  }
  const openRow = (r) => { if (r && r._row) send({ kind: 'open', key: r._row.key }); };

  /* ── renaming in place ── */
  /* Edits the words of `span` in place, from `was`; `done(words)` gets what Enter or leaving the name renames it to ('' for
     nothing), and `tell(words)` the same as they change and '' once it is over, which the page sends to the view: VS
     Code drops a hidden page of the view, and the view renames it then with what the page told it last
     (src/session-list-view.js keepRenaming). */
  function editText(span, was, done, tell = () => {}) {
    /* Undo takes back only what is typed from now on, not a name edited here before (chat/media/edit-keys.js fresh). */
    if (EK && typeof EK.fresh === 'function') EK.fresh(span);
    span.textContent = was;
    span._drawn = '';
    span.classList.remove('sl-split');
    span.contentEditable = 'plaintext-only';
    span.classList.add('sl-editing');
    span.focus();
    const range = document.createRange();
    range.selectNodeContents(span);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    let over = false;
    const words = () => { const text = span.textContent.replace(/\s+/g, ' ').trim(); return text && text !== was ? text : ''; };
    const finish = (commit) => {
      if (over) return;
      over = true;
      span.removeEventListener('keydown', onKey);
      span.removeEventListener('blur', onBlur);
      span.removeEventListener('input', onInput);
      const text = words();
      span.contentEditable = 'false';
      span.classList.remove('sl-editing');
      span.scrollLeft = 0;
      tell('');
      done(commit ? text : '');
    };
    const onInput = () => { if (!over) tell(words()); };
    const onKey = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); root.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); root.focus(); }
      /* The list's keys are not the name's; the editing keys go on, to EditKeys and to VS Code. */
      if (!(EK && EK.goesOn(e, MAC))) e.stopPropagation();
    };
    /* The name stays open while its own right-click menu has the keyboard (EditKeys.menuHolds). */
    const onBlur = () => { if (!(EK && EK.menuHolds(span))) finish(true); };
    span.addEventListener('keydown', onKey);
    span.addEventListener('blur', onBlur);
    span.addEventListener('input', onInput);
  }
  function rowFor(k) {
    if (ctxRow && ctxRow.isConnected && ctxRow._row.key === k) return ctxRow;
    const all = rowsOf(k).filter((r) => r._place !== 'closed');
    return all.find(onScreen) || all[0] || null;
  }
  /* Only a row whose agent can rename it, as its pencil and its menu's Rename are drawn only for one: F2 and the host's
     startRename come here too. */
  function startRename(r) {
    if (!r || r._editing || model.restricted || !(r._row && r._row.ctx && r._row.ctx.renamable)) return;
    const k = r._row.key;
    expand(r);
    r._editing = true;
    r.draggable = false;
    hideHover();
    editText(r._p.title, r._row.title, (title) => {
      r._editing = false;
      r.draggable = !r._row.archived;
      /* The row is drawn again from the next model even when that model has it as before, as after a refused rename. */
      if (title) { r._row = Object.assign({}, r._row, { title }); r._sig = ''; send({ kind: 'rename', key: k, title }); }
      markTitle(r);
    }, (title) => send({ kind: 'renaming', key: k, title }));
  }
  function startRenameGroup(groupId) {
    const se = sectionEls.get(`group:${groupId}`);
    if (!se) { pendingGroupRename = groupId; return; }
    pendingGroupRename = '';
    if (se._p.name.isContentEditable) return;
    se.classList.remove('sl-hidden');
    se._p.head.scrollIntoView({ block: 'nearest' });
    editText(se._p.name, se._s.label, (name) => {
      se._p.name.textContent = name || se._s.label;
      if (name) send({ kind: 'renameGroup', groupId, name });
    }, (title) => send({ kind: 'renaming', groupId, title }));
  }
  function expand(r) {
    const s = r.closest('.sl-section');
    if (s && !s.classList.contains('sl-open')) toggle(s.dataset.key);
  }
  function toggle(key) {
    ui.collapsed[key] = !ui.collapsed[key];
    keep();
    const s = key === 'account' ? account : sectionEls.get(key);
    if (s) s.classList.toggle('sl-open', !ui.collapsed[key]);
    wantDetail();
  }
  function openSearch() {
    ui.searchOpen = !ui.searchOpen;
    if (!ui.searchOpen) ui.search = '';
    keep();
    filter();
    if (ui.searchOpen) searchInput.focus();
  }

  /* ── the hover box ── */
  const HOVER_MS = 600;
  let hoverTimer = 0, hoverRow = null;
  function hideHover() {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0; }
    hoverRow = null;
    hoverBox.classList.add('sl-hidden');
  }
  /* After a menu's item is picked, no hover box opens until the pointer moves: the row the pointer is left on would
     otherwise put one up, behind whatever the pick opens (a confirmation dialog). */
  let hoverQuiet = false;
  document.addEventListener('mousemove', (e) => {
    if (!hoverQuiet || !(e.movementX || e.movementY)) return;
    hoverQuiet = false;
    const r = e.target && e.target.closest ? e.target.closest('.sl-row') : null;
    if (r && !r._editing && !cm) showHover(r);
  });
  function showHover(r) {
    hideHover();
    if (hoverQuiet) return;
    hoverRow = r;
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      if (!r.isConnected || hoverRow !== r || !r._row || cm || !r.matches(':hover')) return;
      hoverBox.textContent = r._row.hover || r._row.title;
      hoverBox.classList.remove('sl-hidden');
      const b = r.getBoundingClientRect();
      const w = hoverBox.offsetWidth, h = hoverBox.offsetHeight;
      hoverBox.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, b.left + 24)))}px`;
      hoverBox.style.top = `${Math.round(b.bottom + 4 + h <= window.innerHeight - 8 ? b.bottom + 4 : Math.max(8, b.top - h - 4))}px`;
    }, HOVER_MS);
  }

  /* A row's buttons show their own name in the hover box instead of the conversation's details. */
  const TIP_MS = 400;
  function showTip(b) {
    hideHover();
    if (hoverQuiet) return;
    hoverRow = b;
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      if (!b.isConnected || hoverRow !== b || cm || !b.matches(':hover')) return;
      hoverBox.textContent = b.getAttribute('aria-label') || '';
      hoverBox.classList.remove('sl-hidden');
      const at = b.getBoundingClientRect();
      const w = hoverBox.offsetWidth, h = hoverBox.offsetHeight;
      hoverBox.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, at.left + at.width / 2 - w / 2)))}px`;
      hoverBox.style.top = `${Math.round(at.bottom + 4 + h <= window.innerHeight - 8 ? at.bottom + 4 : Math.max(8, at.top - h - 4))}px`;
    }, TIP_MS);
  }

  /* ── events ── */
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (swallowClick) { swallowClick = false; e.preventDefault(); return; }
    const ctxItem = t.closest('.sl-ctx-item');
    if (ctxItem) { pressItem(ctxItem); return; }
    if (t.closest('.sl-ctx')) return;
    const act = t.closest('.sl-act');
    if (act) {
      e.stopPropagation();
      const r = act.closest('.sl-row');
      if (!r || !r._row) return;
      if (act.dataset.act === 'rename') startRename(r);
      else send({ kind: 'act', name: act.dataset.act, keys: [r._row.key] });
      return;
    }
    const nb = t.closest('[data-notice]');
    if (nb) { send({ kind: 'noticeAction', sourceId: nb.dataset.notice, i: Number(nb.dataset.i) }); return; }
    const tb = t.closest('[data-temp-act]');
    if (tb) { send({ kind: 'tempAction', key: tb.dataset.tempKey, act: tb.dataset.tempAct }); return; }
    if (t.closest('[data-tool="trust"]')) { send({ kind: 'trust' }); return; }
    const link = t.closest('[data-link]');
    if (link) {
      send({ kind: 'accountLink', sourceId: link.dataset.source, i: Number(link.dataset.link) });
      return;
    }
    if (t.closest('[data-tool="agent"]')) { openAgentMenu(); return; }
    if (t.closest('[data-tool="temp"]')) { if (!newTemp.disabled) { setTempOn(!tempOn); drawTop(); } return; }
    const half = t.closest('[data-where]');
    if (half && !half.disabled) { if (!(e.detail > 1)) startNew(half); return; }
    if (t.closest('[data-tool="statusFilter"]')) { openStatusMenu(); return; }
    if (t.closest('[data-tool="clearFilter"]')) { clearFilter(); return; }
    if (t.closest('[data-tool="clear"]')) { ui.search = ''; keep(); filter(); searchInput.focus(); return; }
    const head = t.closest('[data-toggle]');
    if (head && !t.closest('.sl-editing')) { toggle(head.dataset.toggle); return; }
    const r = t.closest('.sl-row');
    if (!r || r._editing) return;
    const k = r._row.key;
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selection);
      if (next.has(k)) next.delete(k); else next.add(k);
      anchor = k;
      select([...next]);
      highlight(r);
      return;
    }
    if (e.shiftKey && anchor) {
      const list = visibleRows();
      const a = list.findIndex((x) => x._row.key === anchor), b = list.indexOf(r);
      if (a >= 0 && b >= 0) { select([...new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x._row.key))]); highlight(r); return; }
    }
    anchor = k;
    select([]);
    highlight(null);
    openRow(r);
  });
  /* A right-click on a row or a group header opens the page's menu and cancels the event, which VS Code would otherwise
     answer with its own menu. */
  root.addEventListener('contextmenu', (e) => {
    hideHover();
    /* In the search box or a name being edited, the box's own menu (EditKeys). */
    if (EK && EK.fieldOf(e.target)) return;
    if (inCtx(e.target)) { e.preventDefault(); return; }
    closeCtx();
    const r = e.target.closest('.sl-row');
    ctxRow = r || null;
    if (r) { aimAt(r, true); if (openRowMenu(r, e)) e.preventDefault(); else letGoAim(); return; }
    const head = e.target.closest('.sl-head');
    if (head && openGroupMenu(head, e)) e.preventDefault();
  });
  root.addEventListener('mousedown', (e) => {
    swallowClick = false;
    if (cm && !inCtx(e.target)) { swallowClick = e.button === 0; closeCtx(); }
    hideHover();
  });
  root.addEventListener('wheel', (e) => { if (cm && (e.deltaX || e.deltaY) && !inCtx(e.target)) closeCtx(); }, { passive: true });
  root.addEventListener('mouseover', (e) => {
    const act = e.target.closest('.sl-row .sl-act, .sl-new > button, .sl-new-row > button, .sl-tools > button, .sl-search > button');
    if (act) { if (act !== hoverRow) showTip(act); return; }
    const r = e.target.closest('.sl-row');
    if (r && r !== hoverRow && !r._editing) showHover(r);
    else if (!r && hoverRow) hideHover();
  });
  root.addEventListener('mouseleave', hideHover);
  body.addEventListener('mouseleave', letRowsMove);
  document.documentElement.addEventListener('mouseleave', letRowsMove);
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) letRowsMove(); });
  root.addEventListener('focusout', () => setTimeout(letRowsMove, 0));
  root.addEventListener('scroll', () => { hideHover(); closeCtx(); }, { passive: true });

  searchInput.addEventListener('input', () => { ui.search = searchInput.value; keep(); filter(); });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (ui.search) ui.search = ''; else ui.searchOpen = false; keep(); filter(); root.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); root.focus(); highlight(visibleRows()[0]); }
    else if (e.key === 'Enter') { e.preventDefault(); const first = hl || visibleRows().find((r) => r._place !== 'closed'); if (first) openRow(first); }
  });

  root.addEventListener('keydown', (e) => {
    if (e.target === searchInput || e.target.isContentEditable) return;
    if (inCtx(e.target)) { ctxKey(e); return; }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const r = (e.target.closest && e.target.closest('.sl-row')) || hl;
      if (r && r._row && onScreen(r)) { e.preventDefault(); closeCtx(); aimAt(r); if (!openRowMenu(r, null)) letGoAim(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = visibleRows();
      if (!list.length) return;
      const at = hl ? list.indexOf(hl) : -1;
      highlight(list[e.key === 'ArrowDown' ? Math.min(list.length - 1, at + 1) : Math.max(0, at < 0 ? 0 : at - 1)]);
      return;
    }
    if (e.key === 'Enter' && hl) { e.preventDefault(); openRow(hl); return; }
    if (e.key === 'F2' && hl) { e.preventDefault(); startRename(hl); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCtx();
      /* The first Escape in the search box empties it and hands the keys to the list, so this one closes the box. */
      if (ui.search) { ui.search = ''; keep(); filter(); } else if (ui.searchOpen) { ui.searchOpen = false; keep(); filter(); }
      else if (selection.size) select([]); else highlight(null);
      return;
    }
    /* Typing in the list starts a search, as in Claude Code's list. */
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
      ui.searchOpen = true;
      ui.search += e.key;
      keep();
      filter();
      searchInput.focus();
      e.preventDefault();
    }
  });

  /* ── dragging rows onto a group, or onto Ungrouped ── */
  const DRAG = 'application/x-agent-tower-sessions';
  let dragging = null, dragImage = null;
  const dropImage = () => { if (dragImage) { dragImage.remove(); dragImage = null; } };
  root.addEventListener('dragstart', (e) => {
    const r = e.target.closest && e.target.closest('.sl-row');
    if (!r || r._editing || r._row.archived || model.restricted) return;
    hideHover();
    const keys = (selection.has(r._row.key) ? [...selection] : [r._row.key]).filter((k) => !rowsOf(k).some((x) => x._row && x._row.archived));
    dragging = keys;
    e.dataTransfer.setData(DRAG, JSON.stringify(keys));
    e.dataTransfer.effectAllowed = 'move';
    dropImage();
    dragImage = el('div', 'sl-drag', keys.length === 1 ? r._row.title : `${keys.length} conversations`);
    root.appendChild(dragImage);
    if (typeof e.dataTransfer.setDragImage === 'function') e.dataTransfer.setDragImage(dragImage, -12, -12);
  });
  root.addEventListener('dragend', () => { dragging = null; dropImage(); for (const h of root.querySelectorAll('.sl-drop')) h.classList.remove('sl-drop'); });
  /* Dropping on a group's rows works like dropping on its header; the section is lit as one block while a drag is over it. */
  const target = (e) => {
    const s = e.target.closest && e.target.closest('.sl-section');
    const se = s && sectionEls.get(s.dataset.key);
    return se === s && (se._s.kind === 'group' || se._s.kind === 'ungrouped') ? s : null;
  };
  root.addEventListener('dragover', (e) => {
    const h = target(e);
    if (!h || !dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    h.classList.add('sl-drop');
  });
  root.addEventListener('dragleave', (e) => { const h = target(e); if (h && !h.contains(e.relatedTarget)) h.classList.remove('sl-drop'); });
  root.addEventListener('drop', (e) => {
    const h = target(e);
    if (!h) return;
    e.preventDefault();
    h.classList.remove('sl-drop');
    let keys = dragging;
    try { keys = JSON.parse(e.dataTransfer.getData(DRAG) || 'null') || keys; } catch (_) { /* the drag's own list */ }
    dragging = null;
    if (Array.isArray(keys) && keys.length) send({ kind: 'move', keys, section: h.dataset.key });
  });

  /* Account and usage of a Claude Code conversation, drawn in place over the list as Claude Code's Sessions view opens
     it: `view` is the chat page's (chat/media/claude-extras.js usageView), the account's lines, then the plan's usage
     bars 16px apart and the usage credits row under them, or the session's figures and its models, or why there are
     none. A bar near or at its limit carries its level (data-level), and under a bar that resets, how long until then
     follows when, as on the chat page. Until the program's figures come, the dialog shows what the host gives to wait
     with (waitingUsageView): the windows the meter holds with Loading usage data… at its foot, or those words alone;
     the figures then take their place in the same box. Escape, the cross or a click outside closes it. */
  let usageBox = null;
  /* The number of the last View details the host told of. */
  let usageSeq = 0;
  const closeUsage = () => { if (usageBox) { usageBox.remove(); usageBox = null; } };
  /* What the host says of View details `msg.seq`: the dialog to wait with (`waiting`) or its figures (`view`), which
     fill the dialog opened for it in place and are dropped once it was closed; or that it gave none (`close`), which
     closes the one it opened to wait. A View details clicked since makes the others' answers stale. */
  function usageDialog(msg) {
    const seq = Number.isInteger(msg.seq) ? msg.seq : 0;
    if (seq < usageSeq) return;
    const fresh = seq > usageSeq || !seq;
    usageSeq = seq;
    if (msg.close === true) { if (!fresh) closeUsage(); return; }
    if (!fresh && !usageBox) return;
    if (!fresh) fillUsage(msg.view);
    else openUsageDialog(msg.view);
  }
  function openUsageDialog(view) {
    closeUsage();
    if (!view || typeof view !== 'object') return;
    const back = el('div', 'sl-dialog-back');
    const box = el('div', 'sl-dialog sl-usage-box');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Account and usage');
    box.tabIndex = -1;
    const head = el('div', 'sl-dialog-head');
    const close = el('button', 'sl-dialog-close', '\u00d7');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeUsage);
    /* The dialog is outside the list, whose pointer the hover box follows, so its close names itself here. */
    close.addEventListener('mouseenter', () => showTip(close));
    close.addEventListener('mouseleave', hideHover);
    head.append(el('span', 'sl-dialog-title', 'Account and usage'), close);
    const content = el('div', 'sl-dialog-body');
    box.append(head, content);
    back.append(box);
    back.addEventListener('mousedown', (ev) => { if (ev.target === back) closeUsage(); });
    back.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); closeUsage(); } });
    document.body.append(back);
    usageBox = back;
    usageBox._content = content;
    fillUsage(view);
    box.focus();
  }
  /* A bar of the dialog: its name and share over its track, graded by its `level`. */
  function usageBar(label, percent, level, cls = 'sl-usage-bar') {
    const bar = el('div', cls);
    if (level === 'high' || level === 'full') bar.dataset.level = level;
    const top = el('div', 'sl-usage-row');
    top.append(el('span', 'sl-usage-label', String(label)), el('span', 'sl-usage-value', `${Math.floor(Number(percent) || 0)}%`));
    const track = el('div', 'sl-usage-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', String(label));
    const fill = el('div', 'sl-usage-fill');
    fill.style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`;
    track.append(fill);
    bar.append(top, track);
    return bar;
  }
  /* The usage credits row under the bars, as the chat page draws it (claude-extras.js creditsRow): a bar with its share,
     or its name and what it says in place of one, then its notes, those that say no more can be spent after a warning
     sign (sl-usage-stop). */
  function creditsRow(c) {
    let row;
    if (c.percent === null || c.percent === undefined) {
      row = el('div', 'sl-usage-bar sl-usage-credits');
      const top = el('div', 'sl-usage-row');
      top.append(el('span', 'sl-usage-label', String(c.label)), el('span', 'sl-usage-value', String(c.value || '')));
      row.append(top);
    } else row = usageBar(c.label, c.percent, c.level, 'sl-usage-bar sl-usage-credits');
    for (const n of Array.isArray(c.notes) ? c.notes : []) row.append(el('span', n.stop ? 'sl-usage-note sl-usage-stop' : 'sl-usage-note', String(n.text)));
    return row;
  }
  /* The dialog's body for `view`. */
  function fillUsage(view) {
    if (!usageBox || !view || typeof view !== 'object') return;
    const rowsOf = (pairs, cls) => {
      const list = el('div', `sl-usage-rows ${cls}`);
      for (const [label, value] of Array.isArray(pairs) ? pairs : []) {
        const r = el('div', 'sl-usage-row');
        r.append(el('span', 'sl-usage-label', String(label)), el('span', 'sl-usage-value', String(value)));
        list.append(r);
      }
      return list;
    };
    const content = usageBox._content;
    const parts = [rowsOf(view.account, 'sl-usage-account')];
    const u = view.usage && typeof view.usage === 'object' ? view.usage : {};
    if (u.kind === 'limits') {
      const bars = el('div', 'sl-usage-bars');
      for (const b of Array.isArray(u.bars) ? u.bars : []) {
        const bar = usageBar(b.label, b.percent, b.level);
        if (b.reset) {
          const reset = el('span', 'sl-usage-note sl-usage-reset');
          reset.append(document.createTextNode(`Resets ${b.reset}`));
          if (b.left) reset.append(el('span', 'sl-usage-left', ` in ${b.left}`));
          bar.append(reset);
        }
        bars.append(bar);
      }
      if (u.credits && typeof u.credits === 'object' && typeof u.credits.label === 'string') bars.append(creditsRow(u.credits));
      parts.push(bars);
    } else if (u.kind === 'session') {
      parts.push(el('div', 'sl-usage-sub', 'Session'), rowsOf(u.rows, 'sl-usage-session'));
      if (Array.isArray(u.models) && u.models.length) {
        const title = el('div', 'sl-usage-sub sl-usage-models-title', 'Usage by model');
        title.setAttribute('role', 'heading');
        title.setAttribute('aria-level', '6');
        parts.push(title);
        for (const m of u.models) {
          const r = el('div', 'sl-usage-model');
          const top = el('div', 'sl-usage-row');
          top.append(el('span', 'sl-usage-label', String(m.label)), el('span', 'sl-usage-value', String(m.cost || '')));
          r.append(top, el('span', 'sl-usage-note', String(m.tokens || '')));
          parts.push(r);
        }
      }
    } else if (u.kind === 'loading' && u.text) parts.push(el('p', 'sl-usage-note sl-usage-loading', String(u.text)));
    else if (u.text) parts.push(el('p', 'sl-usage-note', String(u.text)));
    /* Manage usage on claude.ai, with a claude.ai sign-in: VS Code opens a web link of the page in the browser. */
    if (view.manage && typeof view.manageUrl === 'string' && /^https:\/\//.test(view.manageUrl)) {
      const a = el('a', 'sl-link sl-usage-manage', 'Manage usage on claude.ai');
      a.href = view.manageUrl;
      parts.push(a);
    }
    /* What's contributing to your limits usage? once the figures have come, under the usage, as on the chat page. */
    if (view.insights && typeof view.insights === 'object') parts.push(insightsPart(view.insights));
    /* While the figures are awaited over the windows the meter holds, the words that say so come last. */
    if (typeof view.loading === 'string' && view.loading) parts.push(el('p', 'sl-usage-note sl-usage-loading sl-usage-foot', view.loading));
    content.replaceChildren(...parts);
  }
  /* The period What's contributing to your limits usage? shows, and whether its list shows all its rows (Show N more),
     kept while the page is open, as on the chat page. */
  let insightPeriod = 'day';
  let insightAll = false;
  const INSIGHT_PERIODS = Object.freeze([['day', 'Day', 'Last 24h \u00b7 shares overlap'], ['week', 'Week', 'Last 7d \u00b7 shares overlap']]);
  const INSIGHT_SHOWN = 5;
  /*
   * What's contributing to your limits usage? (`v`, the chat page's insightsView) as the chat page draws it under Usage
   * (chat/media/claude-extras.js drawInsights): its heading, that it is approximate, Day and Week with the period's span,
   * the period's advice after its share, and its skills, subagents, plugins and MCP servers after theirs, each with its
   * kind, the first INSIGHT_SHOWN and Show N more when more than one is over that, with Claude Code's small caret after
   * its words, turned down and up on Show less (session-list-page.css); or that nothing is over a tenth. A
   * period's fix is Open session to fix here, as Claude Code's session list words it: it closes the dialog and opens the
   * Account and usage of the conversation the dialog was opened for (the host keeps that link with the dialog's number,
   * usageSeq: session-list-view.js accountOpen), whose Fix sends it.
   */
  function insightsPart(v) {
    const part = el('div', 'sl-insights');
    const title = el('div', 'sl-usage-sub sl-insights-title', 'What\u2019s contributing to your limits usage?');
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '4');
    const group = el('div', 'sl-insights-period');
    const pick = el('div', 'sl-insights-pick');
    pick.setAttribute('role', 'group');
    pick.setAttribute('aria-label', 'Usage window');
    const span = el('span', 'sl-usage-note sl-insights-span');
    const body = el('div', 'sl-insights-body');
    const row = (cls, words, pct) => {
      const r = el('div', `sl-insight-row ${cls}`);
      r.append(el('span', 'sl-insight-pct', `${Number(pct) || 0}%`), words);
      return r;
    };
    const paint = () => {
      const w = v[insightPeriod] && typeof v[insightPeriod] === 'object' ? v[insightPeriod] : {};
      const advice = Array.isArray(w.advice) ? w.advice : [];
      const uses = Array.isArray(w.uses) ? w.uses : [];
      for (const b of pick.children) b.setAttribute('aria-pressed', String(b.dataset.period === insightPeriod));
      span.textContent = (INSIGHT_PERIODS.find(([k]) => k === insightPeriod) || INSIGHT_PERIODS[0])[2];
      const out = [];
      if (!advice.length && !uses.length) out.push(el('p', 'sl-usage-note sl-insights-empty', 'Nothing over 10% in this period. Try the other period.'));
      for (const a of advice) {
        const words = el('span', 'sl-insight-title', String(a.title || ''));
        if (a.detail) words.append(el('span', 'sl-usage-note sl-insight-detail', String(a.detail)));
        out.push(row('sl-insight-advice', words, a.pct));
      }
      if (w.fix && (advice.length || uses.length)) {
        const fix = el('button', 'sl-insight-fix', 'Open session to fix');
        fix.type = 'button';
        fix.addEventListener('click', () => {
          const seq = usageSeq;
          closeUsage();
          send({ kind: 'accountOpen', seq });
        });
        out.push(fix);
      }
      if (uses.length) {
        const list = el('div', 'sl-insight-uses');
        list.append(el('span', 'sl-usage-note sl-insight-share', '% of usage'));
        const folds = uses.length > INSIGHT_SHOWN + 1;
        for (const u of folds && !insightAll ? uses.slice(0, INSIGHT_SHOWN) : uses) {
          const name = el('span', 'sl-insight-name');
          const term = el('span', 'sl-insight-term', String(u.name || ''));
          term.title = String(u.name || '');
          name.append(term, el('span', 'sl-usage-note sl-insight-kind', String(u.kind || '')));
          list.append(row('sl-insight-use', name, u.pct));
        }
        if (folds) {
          const more = el('button', 'sl-insight-more', insightAll ? 'Show less' : `Show ${uses.length - INSIGHT_SHOWN} more`);
          more.type = 'button';
          more.setAttribute('aria-expanded', String(insightAll));
          more.append(icon('chevron', 'sl-icon sl-insight-caret'));
          more.addEventListener('click', () => { insightAll = !insightAll; paint(); const b = body.querySelector('.sl-insight-more'); if (b) b.focus(); });
          list.append(more);
        }
        out.push(list);
      }
      body.replaceChildren(...out);
    };
    for (const [key, label] of INSIGHT_PERIODS) {
      const b = el('button', 'sl-insights-choice', label);
      b.type = 'button';
      b.dataset.period = key;
      b.addEventListener('click', () => { if (insightPeriod !== key) { insightPeriod = key; insightAll = false; paint(); } });
      pick.append(b);
    }
    group.append(pick, span);
    part.append(title, el('p', 'sl-usage-note sl-insights-note', 'Approximate \u00b7 sessions on this machine only'), group, body);
    paint();
    return part;
  }

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'usageDialog') usageDialog(msg);
    else if (msg.type === 'model') apply(msg.model);
    else if (msg.type === 'search') openSearch();
    else if (msg.type === 'filter') { if (cm) closeCtx(); else openSourceMenu(); }
    else if (msg.type === 'created') { if (msg.id === starting) starting = 0; }
    /* New Session from the title bar: with no model yet, the host starts it instead. */
    else if (msg.type === 'newSession') { if (!model) send({ kind: 'newSessionMissed' }); else startNew([newTab, newSide].find((b) => b.classList.contains('sl-primary')) || [newTab, newSide].find((b) => !b.disabled)); }
    else if (msg.type === 'startRename' && typeof msg.key === 'string') startRename(rowFor(msg.key));
    else if (msg.type === 'startRenameGroup' && typeof msg.groupId === 'string') startRenameGroup(msg.groupId);
  });
  /* VS Code changes the body's theme class when the theme changes; the logos have a light and a dark form. */
  new MutationObserver(() => { if (model) { account._sig = ''; apply(model); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('blur', () => { hideHover(); closeCtx(); highlight(null); letRowsMove(); });
  window.addEventListener('resize', closeCtx);
  send({ kind: 'ready' });
}());
