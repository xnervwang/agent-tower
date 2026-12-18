// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A WebSearch call's row on a Claude Code page, as the Claude Code panel's new look draws it (media/chat.js fill(),
 * claude-web-search.css). The search's count of the pages it found, which folds their list under the row, comes from
 * claude-search-count.js; this file draws the rest:
 *
 * - The row has no input box in any state: its query is in its head.
 * - A search that ended without a list of pages (the program's record of the call lists none) shows what it gave the
 *   model in its output box from the start (opensAtOnce), without the program's first line, which repeats the query,
 *   without its reminder to the model at the end and without empty lines (bodyText); a text that cannot be read this
 *   way is shown unchanged. A first line worded differently from the program's usual one (bodyText) counts as the
 *   program's only when its query is the one the program's record says the call ran (the engine's display.query), as on
 *   the panel. A click on that box opens the whole result in an editor (boxOpens), as on the panel. The box has no OUT
 *   label over it, though a screen reader still reads the label (claude-web-search.css).
 * - A search whose result is not an error but says in the program's words that it failed ("Web search error: <code>",
 *   the engine's `failed`) gets a failed call's row, whose box shows its text read the same way; a result the program
 *   marked as an error is shown unchanged, as on the panel.
 * - While the count folds the list, the pages' sites show under the head (claude-search-count.js sitesOf) with " · "
 *   between them; a screen reader skips the dots, and the first site's whole name shows on hover. The line goes away
 *   once the row opens on the list.
 * - The sites a search is limited to or excludes (its input's allowed_domains and blocked_domains) get a line of their
 *   own under the head, worded for the page's look: "Only on a, b · Not on c", or "Allowed: a, b · Blocked: c" in the
 *   older look (limitsOf). A declined search shows neither line.
 *
 * The tests require this file; the page loads it as window.ClaudeWebSearch before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeWebSearch = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The class of a WebSearch's row on a page in the new look (claude-web-search.css). */
  const ROW = 'web-search';
  /* What the program ends a search's text with, for the model. */
  const REMINDER = 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
  /* How far past the query the first line may run and still count as the program's. */
  const LINE_PAST = 60;
  /* The longest first site name under a folded row that is not cut at its start. */
  const SITE_LONG = 24;

  const isSearch = (item) => !!item && item.kind === 'tool' && item.name === 'WebSearch';
  const inputOf = (raw) => {
    try {
      const v = JSON.parse(String(raw || ''));
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch (_) { return {}; }
  };
  /* The query in WebSearch input `raw` (its JSON); '' for none. */
  const queryOf = (raw) => (typeof inputOf(raw).query === 'string' ? inputOf(raw).query : '');

  /* Search text `text` for query `query` after the program's first line, without the reminder at its end and with no
     empty lines; '' when that first line is not the program's or nothing else is left. A first line worded other than
     "Web search results for query: …" counts only when `ran`, the query the program's record says the call ran,
     equals `query`. */
  function bodyText(text, query, ran = '') {
    const t = String(text || '');
    const q = String(query || '');
    const at = q && q === ran && !t.startsWith('<') ? t.indexOf(q) : -1;
    const end = at === -1 ? -1 : t.indexOf('\n', at + q.length);
    let rest = '';
    if (end !== -1 && end - q.length <= LINE_PAST && !t.slice(0, at).includes('\n')) rest = t.slice(end + 1);
    else {
      const head = `Web search results for query: "${q}"\n`;
      rest = t.startsWith(head) ? t.slice(head.length) : '';
    }
    const kept = (rest.endsWith(REMINDER) ? rest.slice(0, -REMINDER.length) : rest).trim();
    return kept.replace(/\n+/g, '\n');
  }

  /* What call `item`'s box shows of its result `result`. For a WebSearch that ended, unless the program marked the
     result an error, it is the text bodyText() keeps, read with the query the engine says it ran (display.query);
     otherwise, or when that leaves nothing, the result unchanged. */
  function shownText(item, result) {
    if (!isSearch(item) || !(item.state === 'done' || (item.state === 'error' && item.failed === true))) return result;
    const ran = item.display && typeof item.display.query === 'string' ? item.display.query : '';
    return bodyText(result, queryOf(item.input), ran) || result;
  }

  /* The line naming the sites WebSearch input `raw` is limited to or excludes, worded for the new look or the older
     one; '' for none. */
  function limitsOf(raw, newLook) {
    const v = inputOf(raw);
    const [only, not] = newLook ? ['Only on', 'Not on'] : ['Allowed:', 'Blocked:'];
    const sites = (x) => [x].flat().filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim());
    const a = sites(v.allowed_domains);
    const b = sites(v.blocked_domains);
    return [a.length ? `${only} ${a.join(', ')}` : '', b.length ? `${not} ${b.join(', ')}` : ''].filter(Boolean).join(' \u00b7 ');
  }

  /* Whether call `item`'s row opens by itself once it ends: a finished WebSearch whose count folds no list
     (`o.listed` is false) and that was not declined. */
  const opensAtOnce = (item, o = {}) => isSearch(item) && item.state === 'done' && !o.listed && !o.declined;
  /* Whether a click on call `item`'s output box opens the whole result in an editor, even when the box shows only
     part. */
  const boxOpens = (item) => isSearch(item) && item.state === 'done';

  /* Writes sites `sites` into line `line` under a folded row. */
  function writeSites(line, sites, doc) {
    const key = sites.join('\n');
    if (line.dataset.sites === key) return;
    line.dataset.sites = key;
    line.replaceChildren(...sites.map((s, i) => {
      const part = doc.createElement('span');
      const name = doc.createElement('bdi');
      name.textContent = s;
      if (i === 0) {
        part.title = s;
        if (s.length > SITE_LONG) part.className = 'search-host';
        part.append(name);
        return part;
      }
      const dot = doc.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = '\u00b7';
      part.append(doc.createTextNode(' '), dot, doc.createTextNode(' '), name);
      return part;
    }));
  }

  /* Draws the lines under WebSearch call `item`'s head in chat.js entry `entry` (its el, head and bodyBox): the sites
     `o.sites` while its count folds the list of pages, the limits of its input; neither for one declined
     (`o.declined`). `o.newLook` is whether the page has the new look, `o.doc` its document. */
  function paint(entry, item, o = {}) {
    if (!entry || !entry.el || !entry.bodyBox || !isSearch(item)) return;
    const doc = o.doc || entry.el.ownerDocument;
    entry.el.classList.toggle(ROW, !!o.newLook);
    const sites = o.declined ? [] : (o.sites || []);
    const limits = o.declined ? '' : limitsOf(item.input, !!o.newLook);
    if (!entry.searchSites && (sites.length || limits)) {
      entry.searchSites = doc.createElement('div');
      entry.searchSites.className = 'search-sites';
      entry.searchLimits = doc.createElement('div');
      entry.searchLimits.className = 'search-limits';
      entry.bodyBox.before(entry.searchSites, entry.searchLimits);
    }
    if (!entry.searchSites) return;
    writeSites(entry.searchSites, sites, doc);
    entry.searchSites.hidden = !sites.length;
    if (entry.searchLimits.textContent !== limits) entry.searchLimits.textContent = limits;
    entry.searchLimits.hidden = !limits;
  }

  return { bodyText, shownText, queryOf, limitsOf, opensAtOnce, boxOpens, paint, ROW, REMINDER };
}));
