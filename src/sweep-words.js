// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of the notification that tells the user what the session list archived and deleted on its own
 * (src/session-list.js sweep), shown once on this machine (src/attention.js announce). The passes no window told yet
 * are told together, as one: how many conversations each archived and deleted, added up, with the first MAX_TITLES
 * titles of each, and the conversation an agent did not delete with its reason, or how many such, as a deletion by
 * hand tells them. A notification that names archived conversations has SHOW_ARCHIVED, which opens Archived sessions
 * in the list, where they can be unarchived; a deleted one cannot come back, and the words say so.
 *
 *   wordsOf(passes)   { text, archived } for passes [data] as sweep() gives them, archived the count of conversations
 *                     archived; null when they archived and deleted none
 */
const SHOW_ARCHIVED = 'Show Archived';
const MAX_TITLES = 3;
const MAX_TITLE = 80;
const MAX_LINE = 400;

const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/* "“A”", "“A” and “B”", "“A”, “B” and “C”", and with fewer titles than `n`, "“A”, “B”, “C” and 2 more". */
function named(n, titles) {
  const more = n - titles.length;
  if (more > 0) return `${titles.join(', ')} and ${more} more`;
  return titles.length > 1 ? `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}` : titles[0] || '';
}
const ended = (s) => (/[.?!…]$/.test(s) ? s : `${s}.`);

function wordsOf(passes) {
  const all = (Array.isArray(passes) ? passes : []).filter((d) => d && typeof d === 'object');
  const sum = (k) => all.reduce((n, d) => n + count(d[k]), 0);
  const archived = sum('archived'), deleted = sum('deleted'), refused = sum('refused');
  if (!archived && !deleted) return null;
  const titles = (k) => all.flatMap((d) => (d.titles && Array.isArray(d.titles[k]) ? d.titles[k] : []))
    .filter((t) => typeof t === 'string' && t.trim()).map((t) => t.slice(0, MAX_TITLE)).slice(0, MAX_TITLES);
  const parts = [];
  if (archived) {
    /* The days of the rule, while every pass that archived went by the same. */
    const days = [...new Set(all.filter((d) => count(d.archived)).map((d) => d.days))];
    const rule = days.length === 1 && count(days[0]) ? `inactive for ${plural(days[0], 'day')} or more` : '';
    const ts = titles('archived');
    parts.push(archived === 1 && ts.length ? `Archived ${ts[0]}${rule ? `, ${rule}` : ''}. You can unarchive it in Archived sessions.`
      : `Archived ${plural(archived, 'conversation')}${rule ? ` ${rule}` : ''}${ts.length ? `: ${named(archived, ts)}` : ''}. You can unarchive them in Archived sessions.`);
  }
  if (deleted) {
    const ts = titles('deleted');
    parts.push(deleted === 1 && ts.length ? `Deleted the archived conversation ${ts[0]}. This can’t be undone.`
      : `Deleted ${plural(deleted, 'archived conversation')}${ts.length ? `: ${named(deleted, ts)}` : ''}. This can’t be undone.`);
  }
  if (refused) {
    const line = refused === 1 ? all.map((d) => d.refusedLine).find((l) => typeof l === 'string' && l.trim()) : '';
    parts.push(line ? ended(`Couldn’t delete ${line.slice(0, MAX_LINE)}`)
      : `Couldn’t delete ${plural(refused, 'conversation')}. The Agent Tower output channel lists them with the reasons.`);
  }
  return { text: parts.join(' '), archived };
}

module.exports = { wordsOf, SHOW_ARCHIVED, MAX_TITLES };
