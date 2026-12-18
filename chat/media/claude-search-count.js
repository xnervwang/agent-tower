// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the right of a Grep's or a Glob's row on a Claude Code page once the call is done, as the Claude Code
 * panel's new look writes them: what the search found, counted by the engine from the whole result
 * (display.search, src/engines/claude/search-count.js), such as "3 lines", "4 files", "12 matches" or
 * "No matches found".
 *
 * Words that open something (`opens`) are a button there, underlined as the row's other words that open a part of the
 * call (chat.css .tool-state[data-opens]): a click on them, Enter or Space opens the call's whole result in an editor
 * tab titled "Grep output" or "Glob output" (chat.js opensPart, the host's openToolPart), and a screen reader is told
 * so (HINT), as the panel's words say it. "No files found" and "No matches found" written alone open nothing.
 *
 * Words that count a list of files the engine gives the page (`list`: the files a Glob found, or a Grep's list of
 * files) fold that list under the row instead, as the panel's do: they are the button with the caret after them that
 * opens and shuts the row (claude-ended-fold.js, given foldOf()), named by the words alone, and the row's box shows the
 * list (paintList), not the call's input and output:
 *
 * - a row for each file: its name, a link in the colour of links that opens the file where its path is a whole one,
 *   then the folder it is in, as the program wrote it, in the quiet ink, cut at its start where the row is too narrow
 *   (claude-search-count.css);
 * - a list of more than SHOWN + 1 files shows its first SHOWN, with "N more files" and its caret under them, which
 *   shows the rest and turns into Show less; the rest is hidden until found, so that the page's find in session shows a
 *   match in it, the button turning into Show less then;
 * - Open in editor at the right under the list opens the whole result as the words of a count that opens do, and so
 *   does a click on the list anywhere but on a link or a button, or Enter while the list has the focus, which Tab gives
 *   it (HINT tells a screen reader).
 *
 * A WebSearch's count of the pages it found ("6 results"), with the pages in display.search.hits
 * (src/engines/claude/web-search-hits.js), folds their list the same way, as on the panel. Each page gets a row: its
 * title as a link to it in the link colour (the site's host if it has no title, plain text if the panel would not link
 * its address, linksTo), and its site at the row's right in the quiet ink, cut at the start. When there are more pages,
 * only the first HITS_SHOWN show above "N more results". While the call's row is folded, the pages' sites show under it
 * (sitesOf(): the first three distinct ones, without www.; claude-web-search.js draws them).
 *
 * The page writes them in chat.js's fill(); the tests require this file; the page loads it as window.ClaudeSearchCount
 * before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeSearchCount = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SEARCHES = new Set(['Grep', 'Glob']);
  const HINT = 'Press Enter to open the full text in an editor tab';
  /* The longest words the engine writes there ("First 1234567 files"); anything longer is not its. */
  const WORDS_MOST = 40;
  /* The most files a list may name (the engine's LISTED_MOST). */
  const LISTED_MOST = 1000;
  /* A list of more than SHOWN + 1 files shows its first SHOWN until its "N more files" is pressed. */
  const SHOWN = 6;
  /* The pages a longer list shows until its "N more results" is pressed. */
  const HITS_SHOWN = 4;
  /* Limits the engine also uses (its HITS_MOST, TEXT_MOST): at most this many pages in a list, and this many
     characters in a page's title or address. */
  const HITS_MOST = 100;
  const TEXT_MOST = 500;
  /* How many sites a folded row lists at most. */
  const SITES_MOST = 3;
  /* An address the panel links a page's title to: http or https, with a host of plain letters, digits, dots and
     dashes. */
  const LINKS = /^https?:\/\/[a-z\d.-]{1,60}(:\d{1,5})?([/?#]|$)/i;
  /* The class of the row's OUT box while it shows a list (claude-search-count.css). */
  const LIST = 'search-list';
  const SHOW_LESS = 'Show less';
  /* A chevron pointing right, which the sheet turns down for "N more files" and up for Show less. */
  const CARET_LINE = 'M6 4l4 4-4 4';
  /* A path that is a whole one on Windows: from a drive, or from a server. */
  const WIN = /^(?:[a-z]:[\\/]|[\\/]{2})/i;

  /* The list `s.list` names, { folder, files }, or null for none or anything not the engine's. */
  function listOf(s) {
    const l = s && s.list && typeof s.list === 'object' ? s.list : null;
    if (!l || typeof l.folder !== 'string' || !l.folder || !Array.isArray(l.files)) return null;
    if (!l.files.length || l.files.length > LISTED_MOST || !l.files.every((f) => typeof f === 'string' && f)) return null;
    return { folder: l.folder, files: l.files };
  }

  /* The pages `s.hits` names, [{ title, url }], or null for none or anything not the engine's. */
  function hitsOf(s) {
    const h = s && Array.isArray(s.hits) ? s.hits : null;
    if (!h || !h.length || h.length > HITS_MOST) return null;
    const page = (p) => !!p && typeof p.title === 'string' && typeof p.url === 'string' && p.title.length <= TEXT_MOST && p.url.length <= TEXT_MOST;
    return h.every(page) ? h.map((p) => ({ title: p.title, url: p.url })) : null;
  }

  /* { words, opens } at the right of call `item`'s row, and `list` or `hits` when the words fold a list, or null for
     none: any other call, one not done, and a result the engine gave no count for. For a WebSearch, the words come
     back only with its list of pages (`hits`). */
  function endOf(item) {
    if (!item || item.kind !== 'tool' || item.state !== 'done' || !(SEARCHES.has(item.name) || item.name === 'WebSearch')) return null;
    const s = item.display && typeof item.display === 'object' ? item.display.search : null;
    if (!s || typeof s !== 'object' || typeof s.words !== 'string' || !s.words || s.words.length > WORDS_MOST) return null;
    if (item.name === 'WebSearch') {
      const hits = hitsOf(s);
      return hits ? { words: s.words, opens: false, hits } : null;
    }
    const list = listOf(s);
    return list ? { words: s.words, opens: false, list } : { words: s.words, opens: s.opens === true };
  }

  /* Whether end `end` (endOf()) folds a list under its row. */
  const folds = (end) => !!(end && (end.list || end.hits));
  /* What claude-ended-fold.js paint() is given for end `end`: the button's name where it folds a list, else false. */
  const foldOf = (end) => (folds(end) ? { name: end.words } : false);

  /* Makes the row's words element `node` the words `end` gives (endOf()), a button when they open the result, or takes
     that away again for no end. The words themselves are the caller's to write. */
  function mark(node, end) {
    if (!node) return;
    if (end && end.opens) {
      node.dataset.opens = 'output';
      node.dataset.searchCount = '';
      node.setAttribute('role', 'button');
      node.setAttribute('aria-description', HINT);
      node.tabIndex = 0;
    } else if ('searchCount' in node.dataset) {
      delete node.dataset.opens;
      delete node.dataset.searchCount;
      node.removeAttribute('role');
      node.removeAttribute('aria-description');
      node.removeAttribute('tabindex');
    }
  }

  /* File `file` of a list, as the program wrote it, made a whole path from folder `folder` where it is not one. */
  function pathOf(file, folder) {
    const win = WIN.test(folder);
    if (win ? /^(?:[\\/]|[a-z]:)/i.test(file) : file.startsWith('/')) return file;
    const sep = win ? '\\' : '/';
    return folder.endsWith(sep) ? folder + file : folder + sep + file;
  }
  /* { name, place } of file `file`, whose whole path is `full`: its name, and the folder before it as written, with the
     separator of a root ('/', 'C:\') kept. */
  function partsOf(file, full) {
    const win = WIN.test(full);
    let at = -1;
    for (const m of file.matchAll(win ? /[\\/]/g : /\//g)) at = m.index;
    const root = at === 0 || (at === 2 && WIN.test(file));
    return { name: file.slice(at + 1), place: file.slice(0, root ? at + 1 : Math.max(at, 0)) };
  }
  /* Whether a file at whole path `full` is one a link opens: a whole path, not one through a server. */
  const opensFile = (full) => (WIN.test(full) ? !/^[\\/]{2}/.test(full) : full.startsWith('/'));

  function caret(doc) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'search-caret');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = doc.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', CARET_LINE);
    svg.append(line);
    return svg;
  }

  /* The row of file `file` of a list from folder `folder`. */
  function rowOf(doc, file, folder) {
    const full = pathOf(file, folder);
    const { name, place } = partsOf(file, full);
    const row = doc.createElement('div');
    row.className = 'search-file';
    const link = opensFile(full);
    const n = doc.createElement(link ? 'a' : 'span');
    n.className = 'search-name';
    n.textContent = name;
    if (link) {
      n.setAttribute('href', '#');
      n.setAttribute('data-path', full);
      if (place) n.setAttribute('aria-description', place);
    }
    row.append(n);
    if (place) {
      const p = doc.createElement('span');
      p.className = 'search-place';
      p.title = place;
      const words = doc.createElement('bdi');
      words.textContent = place;
      p.append(words);
      row.append(doc.createTextNode(' '), p);
    }
    return row;
  }

  /* The site of page address `url`, as the panel names it: the host without www., or the address itself when it has
     no host. */
  function hostOf(url) {
    try { return new URL(url).host.replace(/^www\./, ''); } catch (_) { return String(url); }
  }
  /* Whether a page's title is a link to its address `url`, as the panel's is. */
  const linksTo = (url) => /^[!-~]{1,900}$/.test(url) && LINKS.test(url) && url.length < TEXT_MOST;
  /* The sites listed under a folded row for pages `hits`: the first SITES_MOST distinct web hosts among them that look
     like site names (a dot inside them). */
  function sitesOf(hits) {
    const web = (Array.isArray(hits) ? hits : []).filter((h) => h && typeof h.url === 'string' && /^https?:\/\//i.test(h.url) && h.url.length < TEXT_MOST && (() => {
      try { return !!new URL(h.url); } catch (_) { return false; }
    })());
    return [...new Set(web.map((h) => hostOf(h.url)).filter((s) => /[^.]\.[^.:]/.test(s)))].slice(0, SITES_MOST);
  }

  /* The list row for page `hit`: its title, linked to the page when the panel links its address (linksTo), then its
     site. */
  function rowOfHit(doc, hit) {
    const row = doc.createElement('div');
    row.className = 'search-hit';
    const host = hostOf(hit.url);
    const link = linksTo(hit.url);
    const title = doc.createElement(link ? 'a' : 'span');
    title.className = 'search-title';
    title.textContent = hit.title.replace(/\s+/g, ' ').trim() || host;
    if (link) title.setAttribute('href', hit.url);
    const site = doc.createElement('span');
    site.className = 'search-host';
    const words = doc.createElement('bdi');
    words.textContent = host;
    site.append(words);
    row.append(title, doc.createTextNode(' '), site);
    return row;
  }

  /* The button's label under a list of `n` files, or of `n` pages when `pages` is set: how many are hidden, or Show
     less once all of them show. */
  function moreWords(n, all, pages = false) {
    const rest = n - (pages ? HITS_SHOWN : SHOWN);
    if (all) return SHOW_LESS;
    return pages ? `${rest} more ${rest === 1 ? 'result' : 'results'}` : `${rest} more ${rest === 1 ? 'file' : 'files'}`;
  }

  /* The list's handlers, on `entry`'s OUT box and the button under it, once for each entry; `entry.searchWays` holds
     the page's ways to open a file and the call's result (paintList). */
  function hook(entry, doc) {
    if (entry.searchHooked) return;
    entry.searchHooked = true;
    const pre = entry.outPre;
    const on = () => entry.outBox.classList.contains(LIST);
    const ways = () => entry.searchWays || {};
    pre.addEventListener('click', (e) => {
      if (!on()) return;
      const t = e.target && e.target.closest ? e.target : null;
      const name = t && t.closest('a.search-name[data-path]');
      if (name) {
        e.preventDefault();
        e.stopPropagation();
        if (ways().openFile) ways().openFile(name.getAttribute('data-path'));
        return;
      }
      if (t && t.closest('a, button')) return;
      /* A press that ends a selection in the list keeps it. */
      const sel = doc.defaultView && doc.defaultView.getSelection ? doc.defaultView.getSelection() : null;
      if (sel && !sel.isCollapsed && pre.contains(sel.anchorNode)) return;
      e.stopPropagation();
      if (ways().openResult) ways().openResult();
    });
    pre.addEventListener('keydown', (e) => {
      if (!on() || e.target !== pre || e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      if (ways().openResult) ways().openResult();
    });
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'search-more';
    more.hidden = true;
    more.append(doc.createElement('span'), caret(doc));
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      entry.searchAll = !entry.searchAll;
      showRest(entry);
    });
    /* A double click on it selects nothing. */
    more.addEventListener('mousedown', (e) => { if (e.detail > 1) e.preventDefault(); });
    entry.searchMore = more;
    const foot = entry.outOpen && entry.outOpen.parentNode;
    if (foot) foot.insertBefore(more, entry.outOpen);
  }

  /* The rest of the list shown or hidden as `entry.searchAll` says, and the button's words. */
  function showRest(entry) {
    const rest = [...entry.outPre.children].find((c) => c.classList.contains('search-rest'));
    const more = entry.searchMore;
    if (!rest || !more) return;
    if (entry.searchAll) rest.removeAttribute('hidden');
    else rest.setAttribute('hidden', 'until-found');
    more.classList.toggle('less', !!entry.searchAll);
    more.firstChild.textContent = moreWords(entry.searchCount, !!entry.searchAll, !!entry.searchPages);
  }

  /* Shows list `end.list` (endOf()) in the OUT box of chat.js entry `entry` (its outBox, outPre, outMore and outOpen)
     in place of the output chat.js has just written there: a row for each file, the first SHOWN over the rest's button
     where there are more than SHOWN + 1, and Open in editor. `ways` are the page's ways { openFile(path),
     openResult() }. A list already shown is not drawn again; chat.js's note of what it wrote (outShown) is kept, so
     that it does not write it again over the list. */
  function paintList(entry, end, ways) {
    const hits = end && end.hits;
    const list = end && end.list;
    if (!entry || !entry.outPre || !entry.outBox || !(list || hits)) return;
    const doc = entry.outPre.ownerDocument;
    entry.searchWays = ways || {};
    hook(entry, doc);
    entry.outBox.classList.add(LIST);
    if (entry.outMore) entry.outMore.hidden = true;
    if (entry.outOpen) entry.outOpen.hidden = false;
    const pre = entry.outPre;
    if (pre.getAttribute('tabindex') !== '0') pre.setAttribute('tabindex', '0');
    if (pre.getAttribute('aria-description') !== HINT) pre.setAttribute('aria-description', HINT);
    const key = hits ? JSON.stringify(hits) : `${list.folder}\n${list.files.join('\n')}`;
    const count = hits ? hits.length : list.files.length;
    const shown = hits ? HITS_SHOWN : SHOWN;
    const folded = hits ? count > HITS_SHOWN : count > SHOWN + 1;
    const drawn = !!pre.firstElementChild && pre.firstElementChild.classList.contains(hits ? 'search-hit' : 'search-file');
    if (entry.searchKey !== key || !drawn) {
      entry.searchKey = key;
      entry.searchCount = count;
      entry.searchPages = !!hits;
      const rows = hits ? hits.map((h) => rowOfHit(doc, h)) : list.files.map((f) => rowOf(doc, f, list.folder));
      if (folded) {
        const rest = doc.createElement('div');
        rest.className = 'search-rest';
        /* Hidden until found: the page's find in session shows a match in it, as the panel's find does, and the button
           says Show less then (claude-find.js reveal). */
        rest.addEventListener('beforematch', () => { entry.searchAll = true; showRest(entry); });
        rest.append(...rows.slice(shown));
        pre.replaceChildren(...rows.slice(0, shown), rest);
      } else pre.replaceChildren(...rows);
    }
    entry.searchMore.hidden = !folded;
    if (folded) showRest(entry);
  }

  /* Takes a list away from `entry`'s OUT box, where paintList() put one, and puts back the output chat.js wrote there
     (outShown). */
  function clearList(entry) {
    if (!entry || !entry.outBox || !entry.outBox.classList.contains(LIST)) return;
    entry.outBox.classList.remove(LIST);
    entry.searchKey = null;
    entry.searchAll = false;
    entry.outPre.removeAttribute('tabindex');
    entry.outPre.removeAttribute('aria-description');
    entry.outPre.textContent = typeof entry.outShown === 'string' ? entry.outShown : '';
    if (entry.searchMore) entry.searchMore.hidden = true;
  }

  return { endOf, mark, folds, foldOf, paintList, clearList, pathOf, partsOf, opensFile, moreWords, hostOf, sitesOf, HINT, WORDS_MOST, LISTED_MOST, SHOWN,
    HITS_SHOWN, LIST, SHOW_LESS };
}));
