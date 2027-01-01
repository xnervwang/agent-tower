// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's rules, as functions over plain values (docs/protocol.md, Session list): how a row is drawn, which
 * section it goes in, what each filter keeps, and what may be archived or deleted. src/session-list.js gathers the
 * values; the page draws the result.
 *
 * A row here is { key, sourceId, sessionId, title, branch, lastActiveAt, lastReplyAt, lastUserAt, viewedAt, activity,
 * waitingFor, asks, kind, agentUnseen, here, elsewhere, live, pinned, archived, archivedAt, archiveSetAt, group, seenAt,
 * unreadMark, closedAt }: what the source listed, what this window and the other windows show, and what the store keeps
 * for it. `asks` is true when the conversation's plan has a question newer than the user's last message; `archiveSetAt`
 * is when it was last archived or unarchived.
 */

const DAY_MS = 24 * 3600 * 1000;
const DOTS = ['red', 'green', 'greenRing', ''];
const FILTERS = ['all', 'open', 'running', 'needs', 'pinned'];

/* The dot of a conversation's tab (chat/src/host/plan-asks.js dotOf): red for whatever waits on the user, a dialog or a
   question in the plan asked after their last message; but a question while a turn runs keeps the turn's green, as the
   agent is not yet waiting on it. Green for a turn running, a green ring for background work alone. */
function dotOf(row) {
  const a = row && row.activity;
  if (a === 'waiting' || (row && row.asks && a !== 'working')) return 'red';
  if (a === 'working') return 'green';
  if (a === 'background') return 'greenRing';
  return '';
}

/* A dialog: a wait for a permission, a choice, a question form or a plan to review, anything but a question in the
   plan. */
const dialogOf = (row) => !!row && row.activity === 'waiting' && !!row.waitingFor && row.waitingFor.kind !== 'planQuestion';

/* What the session list's Needs you filter, its count and badge, the status bar's "N conversations need you" and the
   Conversations tab's badge all count: a dialog or a question in the plan, including a question asked while a turn
   runs, whose dot stays the turn's green. */
const needsYou = (row) => !!row && (!!row.asks || row.activity === 'waiting');
const runs = (row) => !!row && (row.activity === 'working' || row.activity === 'background');
const busy = (row) => !!row && (runs(row) || row.activity === 'waiting');

/* Where a row is, which places it among the rows of its section (layerOf) and says whether a stripe is drawn at its
   start: 'here' and 'elsewhere' have one (the page's barOf in src/page/session-row.js), the others none. 'live': no
   window or other program shows it, and its agent still runs it (a Session's `live`), as in the conversation host after
   its tab closed, unless the list counts it closed (closedAt), the agent keeping it idle. */
function stripeOf(row) {
  if (!row) return '';
  if (row.here) return 'here';
  if (row.elsewhere && row.elsewhere.length) return 'elsewhere';
  if (row.live && !(row.closedAt > 0)) return 'live';
  if (row.closedAt > 0) return 'closed';
  return '';
}

/* Unread: marked unread by the user, or a reply newer than both the last one seen here and the agent's own record of
   showing it. Seeing a conversation, or marking it read, clears the mark. */
function unread(row) {
  if (!row) return false;
  if (row.unreadMark || row.agentUnseen) return true;
  const seen = Math.max(+row.seenAt || 0, +row.viewedAt || 0);
  return +row.lastReplyAt > 0 && +row.lastReplyAt > seen;
}

/* `elsewhere` holds places such as another VS Code window, a terminal or a command-line run. The page draws a stripe
   for a row open in any of them, as for one open here (stripeOf). A row whose agent still runs it with no tab open
   (`live`) counts as open too, for the Open filter, unless the list counts it closed. */
const isOpen = (row) => !!row && (!!row.here || !!(row.elsewhere && row.elsewhere.length) || (!!row.live && !(row.closedAt > 0)));

/* Whether the conversation's program runs, which the row's icon says, filled while it does and a frame otherwise,
   whether or not a tab shows it (the stripe says that): its source says so for one open here (`alive`), its agent runs
   it with no tab open (`live`), even once the list counts it closed because the agent keeps it idle, a turn or its
   background work runs or waits, or another VS Code window, a terminal or another program has it. One open here whose
   source does not say counts as running; one whose source says its program stopped, with its tab still open, does
   not. */
const programRuns = (row) => !!row && (row.alive === true || !!row.live || busy(row) || !!(row.elsewhere && row.elsewhere.length)
  || (!!row.here && row.alive !== false));

/* Where a row goes in a group or Ungrouped: 0 when open here; 1 when open only somewhere else, or run by its agent
   with no tab (`live`) and not counted closed; 2 for the rest. The page reads the same from a row's stripe
   (layerOfRow in src/page/session-list-page.js). */
function layerOf(row) {
  const s = stripeOf(row);
  return s === 'here' ? 0 : s === 'elsewhere' || s === 'live' ? 1 : 2;
}

/* The start of the 15-minute slot that `ms` falls in, on this machine's clock, whatever the time zone's offset. */
function slotOf(ms) {
  const t = +ms || 0;
  if (!(t > 0)) return 0;
  const d = new Date(t);
  return t - ((d.getMinutes() % 15) * 60e3 + d.getSeconds() * 1e3 + d.getMilliseconds());
}

const byTitle = (a, b) => String(a.title || '').localeCompare(String(b.title || '')) || String(a.key).localeCompare(String(b.key));
const byActivity = (a, b) => (+b.lastActiveAt || 0) - (+a.lastActiveAt || 0) || byTitle(a, b);
/* With no earlier showing to keep, a group or Ungrouped comes out in this order. Neither pinning nor running moves
   a row. */
const compare = (a, b) => (layerOf(a) - layerOf(b)) || byActivity(a, b);
const byArchive = (a, b) => (+b.archivedAt || 0) - (+a.archivedAt || 0) || byTitle(a, b);

/*
 * The rows of one of the first two layers (layerOf) of a group or Ungrouped, newest slot of last activity first.
 * Within a slot, the rows that were in it in this layer at the last showing keep the order they had. Rows new to the
 * slot go by last activity, before those rows if they moved up from an older slot since then or their conversation
 * started within the slot, and after them otherwise, as a conversation just opened does; a row that was in the other
 * layer then is new. `before` is what placesOf() kept of the last showing for this section; with none, every row
 * counts as new and the slot goes by last activity alone.
 */
function openOrder(rows, before, layer) {
  const slot = new Map(rows.map((r) => [r, slotOf(r.lastActiveAt)]));
  const was = (r) => { const b = before && before.get(r.key); return b && b.layer === layer ? b : null; };
  const tier = (r) => {
    const b = was(r);
    if (!b) return before && +r.createdAt >= slot.get(r) ? 0 : 2;
    return b.slot === slot.get(r) ? 1 : b.slot < slot.get(r) ? 0 : 2;
  };
  return rows.slice().sort((a, b) => (slot.get(b) - slot.get(a)) || (tier(a) - tier(b))
    || (tier(a) === 1 ? was(a).at - was(b).at : byActivity(a, b)));
}
const ordered = (list, before) => openOrder(list.filter((r) => layerOf(r) === 0), before, 0)
  .concat(openOrder(list.filter((r) => layerOf(r) === 1), before, 1), list.filter((r) => layerOf(r) === 2).sort(byActivity));

/*
 * The sections: Recently closed, then each group in `groups` order, Ungrouped, Archived. A conversation is in its
 * group, Ungrouped or Archived once; one closed in this window lately is in Recently closed as well, newest closed
 * first, at most `recent` of them. A group shows when it holds a row or was made in this window (`made`), which keeps
 * an empty group the user just made. `groups` is [{ id, name, made }] in the order the user put them.
 */
function sections(rows, { groups = [], recent = 10, before = null } = {}) {
  const known = new Set(groups.map((g) => g.id));
  const live = rows.filter((r) => !r.archived);
  const out = [];
  const kept = (key) => (before && before.get(key)) || null;
  const closed = rows.filter((r) => r.closedAt > 0 && !r.here).sort((a, b) => b.closedAt - a.closedAt).slice(0, Math.max(0, recent));
  out.push({ key: 'closed', label: 'Recently closed', rows: closed });
  for (const g of groups) {
    const key = `group:${g.id}`;
    const inside = ordered(live.filter((r) => r.group === g.id), kept(key));
    if (inside.length || g.made) out.push({ key, groupId: g.id, label: g.name, rows: inside, made: !!g.made });
  }
  out.push({ key: 'ungrouped', label: 'Ungrouped', rows: ordered(live.filter((r) => !r.group || !known.has(r.group)), kept('ungrouped')) });
  out.push({ key: 'archived', label: 'Archived sessions', rows: rows.filter((r) => r.archived).sort(byArchive) });
  return out;
}

/* What sections() needs at the next showing to keep this one's order: for each group and Ungrouped, a Map from the
   key of each row in the first two layers to { layer, slot, at }, `at` being its place among those rows. */
function placesOf(parts) {
  const out = new Map();
  for (const p of parts || []) {
    if (p.key !== 'ungrouped' && !String(p.key).startsWith('group:')) continue;
    const m = new Map();
    for (const r of p.rows) { const layer = layerOf(r); if (layer < 2) m.set(r.key, { layer, slot: slotOf(r.lastActiveAt), at: m.size }); }
    out.set(p.key, m);
  }
  return out;
}

/* A row whose state its source has not read yet (`detail` false) draws no dot, so it is not in Needs you either. */
function passes(row, filter) {
  if (filter === 'open') return !!row.here;
  if (filter === 'running') return runs(row);
  if (filter === 'needs') return row.detail !== false && needsYou(row);
  if (filter === 'pinned') return !!row.pinned;
  return true;
}

/* How many rows each filter keeps, counting each conversation once. */
function counts(rows) {
  const out = {};
  for (const f of FILTERS) out[f] = rows.filter((r) => passes(r, f)).length;
  return out;
}

/*
 * Whether the list archives this conversation on its own: inactive for `days` days, and not open anywhere, running or
 * waiting, asking a question, unread, in a group or pinned. One unarchived counts its inactivity from then
 * (`archiveSetAt`), as Claude Code's panel does, so that the next pass does not archive it again at once.
 */
function archiveDue(row, { days, now = Date.now(), groups = null } = {}) {
  if (!(days > 0) || !row || row.archived || row.pinned) return false;
  if (row.group && (!groups || groups.has(row.group))) return false;
  if (row.here || (row.elsewhere && row.elsewhere.length) || busy(row) || dotOf(row) || unread(row)) return false;
  const last = Math.max(+row.lastActiveAt || 0, +row.archiveSetAt || 0);
  return last > 0 && now - last >= days * DAY_MS;
}

/* Whether a conversation still runs with nothing open on it: no tab here and no other window or program has it, and
   its agent still runs it (`live`) with a turn running, a wait for an answer or background work, as the conversation
   host does after its tab closed. Its row's menu then has Stop..., and Delete... stops it first once the user confirms
   (src/session-list.js stopsNow). */
const runsUnshown = (row) => !!row && !row.here && !(row.elsewhere && row.elsewhere.length) && !!row.live && busy(row);
/* Whether all that runs in a conversation nothing has open is work that has left its agent's program, as a command it
   detached: its agent no longer runs it (not `live`), and only background work is said to run. Stop... leaves such
   work running, and the conversation's Agent map stops it. */
const leftRunning = (row) => !!row && !row.here && !(row.elsewhere && row.elsewhere.length) && !row.live && row.activity === 'background';

/* Why a conversation cannot be deleted now, or '' when it can. Any conversation can be deleted by hand, archived or not,
   as in the Claude Code panel's Sessions view; only an archived one is deleted on its own (deleteDueAt). */
function deleteBlocker(row) {
  if (!row) return 'it is not in the list';
  if (row.pinned) return 'it is pinned';
  if (row.here) return 'it is open in this window';
  if (row.elsewhere && row.elsewhere.length) return `it is open in ${row.elsewhere[0].label || 'another place'}`;
  if (busy(row)) return 'it is running';
  return '';
}

/* When an archived conversation is due for deletion, counting from the later of when it was first seen archived and
   its last activity, or null for one that will not be deleted. */
function deleteDueAt(row, { days, on = true } = {}) {
  if (!on || !(days > 0) || !row || !row.archived || row.pinned) return null;
  const from = Math.max(+row.archivedAt || 0, +row.lastActiveAt || 0);
  return from > 0 ? from + days * DAY_MS : null;
}

function deleteDue(row, { days, on = true, now = Date.now() } = {}) {
  const at = deleteDueAt(row, { days, on });
  return at !== null && now >= at && !deleteBlocker(row);
}

/* deletionOf() marks a countdown of 7d left or less `soon`, for the theme's warning colour. */
const SOON_MS = 7 * DAY_MS;
const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
/* As "2026-01-05", in this machine's zone: the date as the same hover writes Started and Last active
   (src/session-list.js stampOf), without the time. */
function dayOf(ms) {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/*
 * An archived row's countdown. `left` is '' when the row shows its last activity instead, and `hover` then says why.
 * `refused` is why its source cannot delete it now, as of an agent whose program is too old to (src/session-list.js
 * capsOf deleteWhy): it is not deleted, and shows no countdown.
 */
function deletionOf(row, { days, on = true, now = Date.now(), refused = '' } = {}) {
  if (!row || !row.archived) return null;
  if (!on) return { left: '', soon: false, hover: 'Not deleted automatically: agentTower.sessions.deleteArchived is off' };
  if (row.pinned) return { left: '', soon: false, hover: 'Not deleted automatically: it is pinned' };
  if (refused && days > 0) return { left: '', soon: false, hover: `Not deleted automatically: ${refused}` };
  const at = deleteDueAt(row, { days, on });
  if (at === null) return null;
  const rule = `${plural(days, 'day')} after it was archived or last active, whichever is later`;
  const ms = at - now, why = deleteBlocker(row);
  if (ms <= 0 && why) return { left: '', soon: false, hover: `Deleted once it is closed or stops: ${why}\nDue on ${dayOf(at)}: ${rule}` };
  /* Rounded, so that a conversation archived a moment ago shows the full `days`, such as 90d. */
  const d = ms >= DAY_MS ? Math.round(ms / DAY_MS) : 0;
  const h = !d && ms >= 3600e3 ? Math.min(23, Math.round(ms / 3600e3)) : 0;
  const m = !d && !h ? Math.min(59, Math.max(0, Math.round(ms / 60e3))) : 0;
  const left = d ? `${d}d` : h ? `${h}h` : `${m}m`;
  const until = ms <= 0 ? 'now' : `in ${d ? plural(d, 'day') : h ? plural(h, 'hour') : m ? plural(m, 'minute') : 'less than a minute'}`;
  /* One open or running is not deleted, so it shows no countdown, as one pinned does not. */
  if (why) return { left: '', soon: false, hover: `Not deleted while ${why}\nDue on ${dayOf(at)} (${until}): ${rule}` };
  return { left, soon: !d || d * DAY_MS <= SOON_MS, hover: `Deleted on ${dayOf(at)} (${until}): ${rule}` };
}

/* Search: the title or branch holds the text, ignoring case; a query of four or more characters with no space also
   matches part of the id, which is how ids of every agent are searched (hex and hyphens, or OpenCode's ses_ ids). */
function matches(row, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if (String(row.title || '').toLowerCase().includes(q) || String(row.branch || '').toLowerCase().includes(q)) return true;
  return matchesIds(q) && String(row.sessionId || '').toLowerCase().includes(q);
}
/* Whether matches() also looks for `query` in conversation ids. */
function matchesIds(query) {
  const q = String(query || '').trim();
  return q.length >= 4 && !/\s/.test(q);
}

module.exports = { dotOf, dialogOf, needsYou, runs, busy, stripeOf, unread, isOpen, programRuns, layerOf, slotOf, compare, sections, placesOf, passes, counts, archiveDue,
  runsUnshown, leftRunning, deleteBlocker, deleteDueAt, deleteDue, deletionOf, matches, matchesIds, DAY_MS, SOON_MS, DOTS, FILTERS };
