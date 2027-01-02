// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of the notification that tells the user what the session list archived and deleted on its own
 * (src/session-list.js sweep), shown once on this machine (src/attention.js announce). The passes no window told yet
 * are told together, as one: how many conversations each archived and deleted, added up, with the first MAX_TITLES
 * titles of each, and the conversation an agent did not delete with its reason, or how many such, as a deletion by
 * hand tells them. A notification that tells of archived conversations has SHOW_ARCHIVED, which opens Archived
 * sessions in the list, where they can be unarchived; a deleted one cannot come back, and the words say so.
 *
 * The rows the list hides for their kind (background runs, sub-agents and empty conversations, while
 * agentTower.sessions.hideBackground is on) are not named: a pass's `background` counts them by agent and kind, and
 * the words give those counts in one sentence after the named conversations, or alone, with no titles, when a pass
 * archived or deleted only such rows. A pass of a build that gives no `background` has its titles taken as they are.
 *
 *   wordsOf(passes)   { text, archived } for passes [data] as sweep() gives them, archived the count of conversations
 *                     archived; null when they archived and deleted none
 */
const SHOW_ARCHIVED = 'Show Archived';
const MAX_TITLES = 3;
const MAX_TITLE = 80;
const MAX_LINE = 400;
const MAX_AGENT = 40;

const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/* "A", "A and B", "A, B and C". */
const joined = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0] || '');
/* "“A”", "“A” and “B”", "“A”, “B” and “C”", and with fewer titles than `n`, "“A”, “B”, “C” and 2 more". */
function named(n, titles) {
  const more = n - titles.length;
  if (more > 0) return `${titles.join(', ')} and ${more} more`;
  return joined(titles);
}
const ended = (s) => (/[.?!…]$/.test(s) ? s : `${s}.`);
/* "4 Codex background runs", "1 Codex sub-agent", "2 empty OpenCode conversations", with `before` ahead of the
   agent, as in "2 archived Codex background runs". */
function counted({ agent, kind, n }, before = '') {
  const s = n === 1 ? '' : 's';
  if (kind === 'background') return `${n} ${before}${agent} background run${s}`;
  if (kind === 'subagent') return `${n} ${before}${agent} sub-agent${s}`;
  if (kind === 'empty') return `${n} ${before}empty ${agent} conversation${s}`;
  return `${n} ${before}${agent} conversation${s}`;
}
/* One entry of a pass's `background`, or null for one not so shaped. */
function entryOf(c) {
  if (!c || typeof c !== 'object' || typeof c.agent !== 'string' || !c.agent.trim() || typeof c.kind !== 'string' || !count(c.n)) return null;
  return { agent: c.agent.trim().slice(0, MAX_AGENT), kind: c.kind, n: c.n };
}

function wordsOf(passes) {
  const all = (Array.isArray(passes) ? passes : []).filter((d) => d && typeof d === 'object');
  const sum = (k) => all.reduce((n, d) => n + count(d[k]), 0);
  const archived = sum('archived'), deleted = sum('deleted'), refused = sum('refused');
  if (!archived && !deleted) return null;
  const titles = (k) => all.flatMap((d) => (d.titles && Array.isArray(d.titles[k]) ? d.titles[k] : []))
    .filter((t) => typeof t === 'string' && t.trim()).map((t) => t.slice(0, MAX_TITLE)).slice(0, MAX_TITLES);
  /* The hidden rows of action `k` across the passes, one entry for each agent and kind, in the order they first come. */
  const hidden = (k) => {
    const out = [];
    for (const d of all) {
      for (const c of (d.background && Array.isArray(d.background[k]) ? d.background[k] : []).map(entryOf).filter(Boolean)) {
        const had = out.find((x) => x.agent === c.agent && x.kind === c.kind);
        if (had) had.n += c.n; else out.push(Object.assign({}, c));
      }
    }
    return out;
  };
  const parts = [];
  if (archived) {
    /* The days of the rule, while every pass that archived went by the same. */
    const days = [...new Set(all.filter((d) => count(d.archived)).map((d) => d.days))];
    const rule = days.length === 1 && count(days[0]) ? `inactive for ${plural(days[0], 'day')} or more` : '';
    const ts = titles('archived');
    const bg = hidden('archived');
    const shown = Math.max(0, archived - bg.reduce((n, c) => n + c.n, 0));
    const counts = joined(bg.map((c) => counted(c)));
    if (!shown) parts.push(`Archived ${counts}${rule ? ` ${rule}` : ''}.`);
    else {
      parts.push(shown === 1 && ts.length ? `Archived ${ts[0]}${rule ? `, ${rule}` : ''}. You can unarchive it in Archived sessions.`
        : `Archived ${plural(shown, 'conversation')}${rule ? ` ${rule}` : ''}${ts.length ? `: ${named(shown, ts)}` : ''}. You can unarchive them in Archived sessions.`);
      if (bg.length) parts.push(`Also archived ${counts}.`);
    }
  }
  if (deleted) {
    const ts = titles('deleted');
    const bg = hidden('deleted');
    const shown = Math.max(0, deleted - bg.reduce((n, c) => n + c.n, 0));
    const counts = joined(bg.map((c) => counted(c, 'archived ')));
    if (!shown) parts.push(`Deleted ${counts}.`);
    else {
      parts.push(shown === 1 && ts.length ? `Deleted the archived conversation ${ts[0]}.`
        : `Deleted ${plural(shown, 'archived conversation')}${ts.length ? `: ${named(shown, ts)}` : ''}.`);
      if (bg.length) parts.push(`Also deleted ${counts}.`);
    }
    parts.push('This can’t be undone.');
  }
  if (refused) {
    const line = refused === 1 ? all.map((d) => d.refusedLine).find((l) => typeof l === 'string' && l.trim()) : '';
    /* The one not deleted, when it is a hidden row: its agent and kind, and the reason. */
    const hiddenOne = (r) => (r && typeof r === 'object' && typeof r.why === 'string' && r.why.trim() && entryOf({ agent: r.agent, kind: r.kind, n: 1 })
      ? `${counted(entryOf({ agent: r.agent, kind: r.kind, n: 1 }))}: ${r.why.slice(0, MAX_LINE)}` : '');
    const other = refused === 1 && !line ? all.map((d) => hiddenOne(d.refusedBackground)).find(Boolean) : '';
    parts.push(line ? ended(`Couldn’t delete ${line.slice(0, MAX_LINE)}`)
      : other ? ended(`Couldn’t delete ${other}`)
        : `Couldn’t delete ${plural(refused, 'conversation')}. The Agent Tower output channel lists them with the reasons.`);
  }
  return { text: parts.join(' '), archived };
}

module.exports = { wordsOf, SHOW_ARCHIVED, MAX_TITLES };
