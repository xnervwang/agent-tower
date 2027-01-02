// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/*
 * One row of the session list, as the Conversations view (src/page/session-list-page.js) and the chat pages' history
 * list (chat/media/history-list.js) draw it: the stripe at its start, solid for a row open in this window and an
 * outline for one open somewhere else, none for the others (barOf), the agent's logo with the status dot at its top
 * right, or its icon for its state, filled while its program runs and a frame otherwise, a supervisor's gold one for
 * a supervisor, the alarm clock of a conversation a scheduled task will send to (`alarm`), in an element of its own so
 * that the title, its search match and its rename in place never hold it, the title with its marks, and at its end a window or
 * terminal icon when it is open somewhere else or Agent Tower's background process holds it with no tab open, the pin,
 * the envelope of an unread reply, the time, and the row's
 * buttons, which take the place of the last three while the row is hovered. The row's data is what src/session-list.js
 * gives for it (rowView). A field is written only when its value differs, so a one-row change rewrites one row. The
 * row's name for a screen reader (rowName) says what it is doing before its title, as the Claude Code panel's session
 * row's name does.
 *
 * Exported as one global, agentTowerSessionRow, loaded before the page that draws with it; under Node it is also a
 * module, for the tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.agentTowerSessionRow = api;
}(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const SVG = 'http://www.w3.org/2000/svg';
  /* The drawings a row uses, on a 16 px grid: the same paths as the session list page's ICONS. */
  const ICONS = {
    pin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13'],
    unpin: ['M9.5 2.5l4 4', 'M10.5 3.5L7 7H4.5L9 11.5V9l3.5-3.5', 'M6.5 9.5L3 13', 'M2.5 2.5l11 11'],
    pencil: ['M10.5 2.5l3 3-7.5 7.5H3v-3z'],
    archive: ['M2.5 3.5h11v3h-11z', 'M3.5 6.5v6h9v-6', 'M6.5 9h3'],
    restore: ['M6 3.5l-3 3 3 3', 'M3 6.5h7a3 3 0 0 1 0 6H8'],
    /* A bell, the mark of a reply not read. */
    mail: ['M4 11.5V7a4 4 0 0 1 8 0v4.5l1.5 1h-11z', 'M6.5 12.5a1.5 1.5 0 0 0 3 0', 'M8 1.5V3'],
    window: ['M5.5 2.5h8v6h-8z', 'M2.5 6.5h8v7h-8z', 'M2.5 9h8'],
    terminal: ['M2.5 3.5h11v9h-11z', 'M5 6.5l2 1.5-2 1.5', 'M8.5 10h3'],
  };
  /* The alarm clock of a conversation a scheduled task will send to, on the same grid but in colour, as the emoji is
     drawn: its legs, two bells, its body, its face and its hands, each a path of its own that session-row.css fills by
     its class (.sl-al-*), in the same colours in every theme, as the status dots are. */
  const ALARM = [
    ['sl-al-leg', 'M4.9 12.7L3.4 14.4M11.1 12.7l1.5 1.7'],
    ['sl-al-bell', 'M1.3 5.7A3.4 3.4 0 0 1 5.7 1.3z'],
    ['sl-al-bell', 'M10.3 1.3A3.4 3.4 0 0 1 14.7 5.7z'],
    ['sl-al-body', 'M8 3a5.6 5.6 0 1 1 0 11.2a5.6 5.6 0 0 1 0-11.2z'],
    ['sl-al-face', 'M8 4.6a4 4 0 1 1 0 8a4 4 0 0 1 0-8z'],
    ['sl-al-hand', 'M8 6.3v2.5l1.7 1.1'],
  ];
  /* The alarm clock as an svg element of `doc`. */
  function alarmClock(doc) {
    const s = doc.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    s.setAttribute('class', 'sl-clock');
    s.setAttribute('aria-hidden', 'true');
    for (const [cls, d] of ALARM) { const p = doc.createElementNS(SVG, 'path'); p.setAttribute('class', cls); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  }
  /* The hover of a supervisor's icon. */
  const STEWARD_WORDS = 'A supervisor: it looks after other conversations';
  /* The hover of the alarm clock before the title of a conversation a scheduled task will send to. The row draws it
     (ALARM), as it draws the bell, so that it shows without an emoji font; a chat tab's title, which is text,
     has the character instead (src/title-marks.js ALARM). */
  const ALARM_WORDS = 'A scheduled task sends its prompt to this conversation';
  /* The row's buttons, in their order, with their names. */
  const ACTS = [['pin', 'Pin', 'pin'], ['unpin', 'Unpin', 'unpin'], ['rename', 'Rename', 'pencil'], ['archive', 'Archive', 'archive'], ['unarchive', 'Unarchive', 'restore']];
  /* The stripe drawn at a row's start, from where the row is (src/session-rules.js stripeOf): only where a tab of it is
     open, 'here' for this window and 'elsewhere' for another place, '' for a row run in the background with no tab open
     and for one not open anywhere, whose `stripe` still places it among the rows (layerOfRow). */
  const BARS = ['here', 'elsewhere'];
  const barOf = (row) => (row && BARS.includes(row.stripe) ? row.stripe : '');
  const STRIPE_WORDS = { here: 'Open in this window', elsewhere: 'Open somewhere else' };
  /* The stripe's hover, none where no stripe is drawn. */
  const stripeWords = (row) => STRIPE_WORDS[barOf(row)] || '';
  /* Where else a row is open, by the icon at its end (src/session-list.js awayOf); the background process's has the
     terminal drawing, on a row only that process has open and on one it holds idle with no tab open, as the window
     runs its conversations there (src/session-list.js rowView `held`). AWAY_WORDS is that icon's hover. */
  const AWAY_PLACES = { window: 'another VS Code window', terminal: 'a terminal or another program', background: 'the Agent Tower background process',
    panel: "its agent's own panel in this window" };
  const AWAY_WORDS = Object.fromEntries(Object.entries(AWAY_PLACES).map(([k, place]) => [k, `Open in ${place}`]));
  /* Where a row is open: this window, the place its icon names (for the official panel in this window, the panel its
     source names, `awayWhere`), or, for a row whose agent still runs it with no tab open, the background. */
  const placeOf = (row) => (row.here ? 'this window' : (row.away === 'panel' && row.awayWhere) || AWAY_PLACES[row.away] || (row.stripe === 'live' ? 'the background' : ''));
  const awayWords = (row) => (row.away === 'panel' && row.awayWhere ? `Open in ${row.awayWhere}` : AWAY_WORDS[row.away] || '');
  /* The row's name for a screen reader, in the Claude Code panel's order: what it is doing (Needs input for one waiting
     for the user, else Working and where, Unread for a reply not read, or where it is open while idle; nothing for a
     closed idle one), its title, the worktree it is in, the other project it belongs to and its time, joined by commas. */
  function rowName(row) {
    const place = placeOf(row);
    const doing = row.needs ? 'Needs input' : row.runs ? (place ? `Working in ${place}` : 'Working') : row.unread ? 'Unread' : place ? `Open in ${place}` : '';
    return [doing, row.title, row.worktree, row.project ? `in ${row.project}` : '', row.time].filter(Boolean).join(', ');
  }

  /* The index in `title` of the suffix an agent adds to a fork's title, " (fork)" from Claude Code or " (fork #2)" from
     OpenCode, or the title's length when it has none. The row keeps that suffix in view when it cuts the title short, so
     that a fork does not read like the conversation it came from. */
  function forkEnd(title) {
    const m = / \(fork(?: #\d+)?\)$/.exec(title);
    return m && m.index > 0 ? m.index : title.length;
  }

  /* A grey disc with the first letter or digit of a source's name, as a data URI, for a source that gives no logo: an
     empty image would show as a broken one. */
  function letterLogo(label) {
    const ch = (/[A-Za-z0-9]/.exec(String(label || '')) || ['?'])[0].toUpperCase();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.5" fill="#808080"/>'
      + `<text x="8" y="11.5" font-family="sans-serif" font-size="10" font-weight="700" fill="#ffffff" text-anchor="middle">${ch}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  /* The building blocks a row is made of, for a page that has none of its own: el(tag, cls, text), icon(name, cls),
     button(cls, title, ...kids) and setText(e, text), as the session list page has them, and the document they make
     their elements in (doc). */
  function kit(doc) {
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const icon = (name, cls = 'sl-icon') => {
      const s = doc.createElementNS(SVG, 'svg');
      s.setAttribute('viewBox', '0 0 16 16');
      s.setAttribute('class', cls);
      s.setAttribute('aria-hidden', 'true');
      for (const d of ICONS[name] || []) { const p = doc.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.appendChild(p); }
      return s;
    };
    const button = (cls, title, ...kids) => { const b = el('button', cls); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.append(...kids); return b; };
    const setText = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    return { el, icon, button, setText, doc };
  }

  /*
   * The row painter of one page. `o`:
   *   el, icon, button, setText   the page's building blocks (kit())
   *   doc                         the page's document, in which the row's alarm clock is drawn (alarmClock())
   *   themeColor(id)              the CSS colour of a theme colour id, '' for none
   *   setLogo(img, sourceId)      puts the agent's logo in the row's image
   *   rowLogo(img, sourceId, dot, alive, steward)  optional: puts the row's icon for its dot and whether its
   *                               conversation's program runs (`alive`, src/session-rules.js programRuns) in the row's image, which shows both, and returns true, or
   *                               'steward' when it put a supervisor's icon there for a `steward` row; false when the
   *                               source has none, and the row draws its logo and dot
   *   stewardMark(img, sourceId)  optional: puts the source's supervisor icon in `img` and returns true, for a
   *                               supervisor's row that does not draw it as its icon; false when the source has none
   *   term()                      the search typed, whose match in the title is marked
   *   restricted()                true in Restricted Mode, where the row's buttons do not show
   *   sig()                       what else the row's look depends on, compared with the last fill's
   *   filled(r, row)              optional: called after each fill that changed the row
   *   acts                        optional: the names of the buttons the row gets (ACTS), all by default
   *   draggable                   optional: false for rows that are never dragged
   * Returns { makeRow(), fillRow(r, row, place), markTitle(r) }.
   */
  function createRowPainter(o) {
    const { el, icon, button, setText } = o;
    const acts = Array.isArray(o.acts) ? ACTS.filter(([name]) => o.acts.includes(name)) : ACTS;
    const drags = o.draggable !== false;

    function makeRow() {
      const r = el('div', 'sl-row');
      r.tabIndex = -1;
      r.draggable = drags;
      const stripe = el('span', 'sl-stripe');
      const logo = el('span', 'sl-logo');
      const img = el('img', 'sl-logo-img');
      const dot = el('span', 'sl-dot');
      logo.append(img, dot);
      const name = el('span', 'sl-name');
      const alarm = el('span', 'sl-alarm');
      alarm.appendChild(alarmClock(o.doc));
      alarm.hidden = true;
      alarm.title = ALARM_WORDS;
      alarm.setAttribute('aria-hidden', 'true');
      const title = el('span', 'sl-title');
      const marks = el('span', 'sl-marks');
      name.append(alarm, title, marks);
      const procs = el('span', 'sl-procs sl-hidden');
      const pinned = el('span', 'sl-pinned');
      pinned.appendChild(icon('pin'));
      pinned.title = 'Pinned: kept from being archived or deleted on its own';
      const meta = el('span', 'sl-meta');
      const away = el('span', 'sl-away sl-hidden');
      const time = el('span', 'sl-time');
      /* As the Claude Code panel's session row: one waiting for you that is not the current row says so where its time
         goes (session-row.css). */
      const needs = el('span', 'sl-needs', 'Needs input');
      /* The same pill, short, in a row too narrow for the words (session-row.css). */
      const ask = el('span', 'sl-needs-short', '?');
      ask.setAttribute('aria-hidden', 'true');
      const mail = el('span', 'sl-mail');
      const box = el('span', 'sl-actions');
      const parts = { stripe, img, dot, alarm, title, marks, procs, pinned, away, time, needs, mail };
      for (const [act, label, drawing] of acts) {
        const b = button('sl-act', label, icon(drawing));
        b.dataset.act = act;
        /* button() sets a title, and the browser would draw that tooltip over the page's own. */
        b.removeAttribute('title');
        box.appendChild(b);
        parts[act === 'unarchive' ? 'restore' : act] = b;
      }
      /* The time and Needs input, long or short, share one place at the row's end (session-row.css .sl-end). */
      const end = el('span', 'sl-end');
      end.append(time, needs, ask);
      parts.end = end;
      meta.append(away, pinned, mail, end, box);
      r.append(stripe, logo, name, procs, meta);
      r._p = parts;
      r._sig = '';
      return r;
    }

    function fillRow(r, row, place) {
      r._row = row;
      r._place = place;
      const sig = JSON.stringify([row, o.sig()]);
      if (sig === r._sig) return;
      r._sig = sig;
      r.dataset.key = row.key;
      r.dataset.dot = row.dot || 'none';
      r.dataset.stripe = row.stripe || 'none';
      r.dataset.away = row.away || '';
      const name = rowName(row);
      if (r.getAttribute('aria-label') !== name) r.setAttribute('aria-label', name);
      r._p.stripe.className = `sl-stripe s-${barOf(row) || 'none'}`;
      r._p.stripe.title = stripeWords(row);
      const drawn = typeof o.rowLogo === 'function' ? o.rowLogo(r._p.img, row.s, row.dot || '', !!row.alive, !!row.steward) : false;
      const dotted = drawn === true || drawn === 'steward';
      if (!dotted) o.setLogo(r._p.img, row.s);
      if (drawn === 'steward') r._p.img.title = STEWARD_WORDS; else r._p.img.removeAttribute('title');
      r._p.dot.className = `sl-dot d-${(!dotted && row.dot) || 'none'}`;
      r.classList.toggle('sl-elsewhere', !!row.elsewhere);
      r.classList.toggle('sl-needs-input', !!row.needs);
      r.style.paddingLeft = row.depth ? `${8 + Math.min(row.depth, 3) * 16}px` : '';
      if (r._p.alarm.hidden !== !row.alarm) r._p.alarm.hidden = !row.alarm;
      /* A conversation only a command's result wakes says so. */
      const alarmWords = (row.alarm && typeof row.alarmWords === 'string' && row.alarmWords) || ALARM_WORDS;
      if (r._p.alarm.title !== alarmWords) r._p.alarm.title = alarmWords;
      if (!r._editing) markTitle(r);
      r._p.title.style.color = o.themeColor(row.color);
      r._p.title.classList.toggle('sl-tinted', !!row.color);
      const marks = [];
      /* A supervisor's row that draws its logo has its supervisor icon after the title. */
      if (row.steward && drawn !== 'steward' && typeof o.stewardMark === 'function') {
        const img = el('img', 'sl-steward-img');
        img.setAttribute('alt', '');
        if (o.stewardMark(img, row.s) === true) { const c = el('span', 'sl-steward'); c.appendChild(img); c.title = STEWARD_WORDS; marks.push(c); }
      }
      for (const b of row.badges || []) { const x = el('span', b.dim ? 'sl-badge sl-dim' : 'sl-badge', b.text); if (b.tooltip) x.title = b.tooltip; marks.push(x); }
      if (row.worktree) marks.push(el('span', 'sl-badge', row.worktree));
      /* The plan's waits (src/dep-graph.js countsOf): rows waiting on the user, on other conversations, and rows of other
         conversations waiting on this one; the dependency graph tab draws the same. */
      if (row.deps) {
        const d = row.deps;
        const rows = (n) => `${n} row${n === 1 ? '' : 's'}`;
        const wait = (n) => (n === 1 ? 'waits' : 'wait');
        const dep = (cls, text, tip) => { const x = el('span', `sl-dep ${cls}`, text); x.title = tip; marks.push(x); };
        if (d.user > 0) dep('sl-dep-you', String(d.user), `${rows(d.user)} of its plan ${wait(d.user)} on you`);
        if (d.others > 0) dep('sl-dep-out', `\u2192${d.others}`, `${rows(d.others)} of its plan ${wait(d.others)} on other conversations`);
        if (d.waitedBy > 0) dep('sl-dep-in', `\u2190${d.waitedBy}`, `${rows(d.waitedBy)} of other conversations' plans ${wait(d.waitedBy)} on it`);
      }
      if (row.project) { const p = el('span', 'sl-badge sl-project', row.project); p.title = `Belongs to ${row.project}, which is not this window's project`; marks.push(p); }
      r._p.marks.replaceChildren(...marks);
      r.dataset.unread = row.unread ? '1' : '';
      if (!!row.unread !== !!r._p.mail.firstChild) {
        if (row.unread) { const u = el('span', 'sl-unread'); u.appendChild(icon('mail')); u.title = 'Has a reply you have not read'; r._p.mail.replaceChildren(u); }
        else r._p.mail.replaceChildren();
      }
      setText(r._p.procs, row.processes ? `· ${row.processes} processes` : '');
      r._p.procs.classList.toggle('sl-hidden', !row.processes);
      r._p.pinned.classList.toggle('sl-hidden', !row.pinned);
      r.dataset.pinned = row.pinned ? '1' : '';
      r._p.away.classList.toggle('sl-hidden', !row.away);
      if (row.away && r._p.away.dataset.away !== row.away) {
        r._p.away.dataset.away = row.away;
        r._p.away.replaceChildren(icon(row.away === 'window' ? 'window' : 'terminal'));
      }
      if (row.away && r._p.away.title !== awayWords(row)) r._p.away.title = awayWords(row);
      /* The duration with its unit, 3m in "closed 3m" (Recently closed) or 23d in "23d left" (Archived), goes in
         .sl-time-n, the fixed-width span, so that it lines up with the times of the other rows. */
      if (r._p.time.textContent !== (row.time || '') || r._p.time.dataset.due !== (row.due ? '1' : '')) {
        const t = row.due ? /^(\S+)(\s.*)$/.exec(row.time || '') : /^(.*\s)(\S+)$/.exec(row.time || '');
        r._p.time.dataset.due = row.due ? '1' : '';
        r._p.time.replaceChildren(...(!t ? [el('span', 'sl-time-n', row.time || '')] : row.due ? [el('span', 'sl-time-n', t[1]), el('span', '', t[2])]
          : [el('span', '', t[1]), el('span', 'sl-time-n', t[2])]));
      }
      r._p.time.classList.toggle('sl-time-soon', !!row.dueSoon);
      const ro = !!o.restricted();
      const show = (b, on) => { if (b) b.classList.toggle('sl-hidden', !on); };
      show(r._p.pin, !ro && !!row.pinnable);
      show(r._p.unpin, !ro && !!row.pinned);
      show(r._p.rename, !ro && !!(row.ctx && row.ctx.renamable));
      show(r._p.archive, !ro && !row.archived);
      show(r._p.restore, !ro && !!row.archived);
      if (drags && !r._editing) r.draggable = !row.archived && !ro;
      if (typeof o.filled === 'function') o.filled(r, row);
    }

    /* The title, with the search match highlighted; a fork's title in two parts, split at forkEnd(). Each part holds
       its words before the match, the match in a mark and its words after the match, the same three text nodes for as
       long as the title is the same, of which only the text changes as the search is typed: the browser ends a run of
       letters typed in the search box as one step of Undo's history when the page's nodes change, and not when only
       their text does. `_drawn` says what the title element holds; the page clears it when it edits the title in
       place. */
    function markTitle(r) {
      const title = r._row.title;
      const q = o.term();
      const at = q ? title.toLowerCase().indexOf(q.toLowerCase()) : -1;
      const t = r._p.title;
      const cut = forkEnd(title);
      const sig = JSON.stringify([title, at, at < 0 ? 0 : q.length]);
      if (t._drawn === sig && t.textContent === title) return;
      const parts = cut < title.length ? [[0, cut], [cut, title.length]] : [[0, title.length]];
      const words = parts.flatMap(([from, to]) => {
        const a = Math.max(from, at), b = Math.min(to, at + q.length);
        return at < 0 || a >= b ? [title.slice(from, to), '', ''] : [title.slice(from, a), title.slice(a, b), title.slice(b, to)];
      });
      const held = t._words;
      const kept = t._wordsOf === title && Array.isArray(held) && held.length === words.length
        && held.every((n) => n && typeof n === 'object' && typeof n.data === 'string' && typeof t.contains === 'function' && t.contains(n));
      if (kept) words.forEach((w, i) => { if (held[i].data !== w) held[i].data = w; });
      else {
        const nodes = words.map((w) => (o.doc && typeof o.doc.createTextNode === 'function' ? o.doc.createTextNode(w) : w));
        const part = (i) => { const mark = el('mark', 'sl-mark'); mark.append(nodes[i + 1]); return [nodes[i], mark, nodes[i + 2]]; };
        t.textContent = '';
        t.classList.toggle('sl-split', parts.length > 1);
        if (parts.length > 1) {
          const main = el('span', 'sl-title-main'), end = el('span', 'sl-title-end');
          main.append(...part(0));
          end.append(...part(3));
          t.append(main, end);
        } else t.append(...part(0));
        t._words = nodes;
        t._wordsOf = title;
      }
      t._drawn = sig;
    }

    return { makeRow, fillRow, markTitle };
  }

  /* The classes of a list's root that keep the icons at its rows' end in columns (session-row.css), each with whether
     it is on, from the rows the list draws: rows with a window or terminal icon keep the bell's room while one of them
     has a reply not read, and the pin's while one of them is pinned; and pinned rows keep the bell's room while one of
     them has a reply not read. */
  function columnClasses(rows) {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const any = (fn) => list.some(fn);
    return [['sl-away-unread', any((r) => !!r.away && !!r.unread)], ['sl-pinned-unread', any((r) => !!r.pinned && !!r.unread)],
      ['sl-away-pinned', any((r) => !!r.away && !!r.pinned)]];
  }

  /* The rows the classes of columnClasses keep the room of an icon on, with the part of the row that keeps it while the
     row does not have that icon: the bell's and the pin's (session-row.css). */
  const KEPT = [['.sl-away-unread .sl-row:not([data-away=""]), .sl-pinned-unread .sl-row[data-pinned="1"]', 'mail'],
    ['.sl-away-pinned .sl-row:not([data-away=""])', 'pinned']];

  /* Fits each row's end to what it can show (session-row.css .sl-meta). The page calls this once it has drawn or
     filtered its rows and when its width changes; rows under the pointer or the arrow keys, being renamed, or not drawn
     are left as they are.
     First, a row keeps the room of an icon other rows have at their end only while that room costs it nothing it shows.
     Once a badge, a count of its plan's waits, a label, its count of processes or an icon of its end is left out or cut
     short with that room kept, the row keeps none (sl-crowded); it keeps it again once all of those fit and the blank
     before its end with what its title can still give is enough for the room.
     Then what its end wrapped onto the line out of view is left out (sl-out), so that the end is only as wide as what it
     still shows and the title takes back the rest. A row too narrow for its time or Needs input beside its count of
     processes at its shortest leaves that count out as well, and its end is fitted again with the room the count
     leaves, rather than the time running over the count. What an earlier call left out comes back first, to be
     measured afresh. */
  function fitRows(rows) {
    const list = [];
    for (const r of rows || []) {
      const p = r && r._p;
      if (!p || !p.end || !r.isConnected || r._editing || r.matches(':hover') || r.classList.contains('sl-hl')) continue;
      list.push(r);
      for (const c of p.end.parentElement.children) if (c.classList.contains('sl-out')) c.classList.remove('sl-out');
      p.procs.classList.remove('sl-out');
    }
    const turn = [];
    for (const r of list) {
      const p = r._p;
      const lacks = KEPT.filter(([sel, part]) => r.matches(sel) && (part === 'mail' ? !p.mail.firstChild : p.pinned.classList.contains('sl-hidden'))).length;
      const crowded = r.classList.contains('sl-crowded');
      if (!lacks) { if (crowded) turn.push([r, false]); continue; }
      const h = r.offsetHeight;
      if (!h) continue;
      const meta = p.end.parentElement;
      const slot = (c) => (c === p.mail && !p.mail.firstChild) || (c === p.pinned && p.pinned.classList.contains('sl-hidden'));
      /* Drawn, and wrapped onto the line under the row's, out of view. */
      const down = (c) => c.offsetParent !== null && c.offsetTop >= h - 1;
      const lost = [...p.marks.children].some(down) || [...meta.children].some((c) => !slot(c) && down(c))
        || (!p.procs.classList.contains('sl-hidden') && p.procs.scrollWidth > p.procs.clientWidth + 1);
      if (!crowded) { if (lost) turn.push([r, true]); continue; }
      if (lost) continue;
      const name = p.title.parentElement;
      const icon = (p.away.classList.contains('sl-hidden') ? p.pinned : p.away).offsetWidth;
      const room = lacks * (icon + (parseFloat(getComputedStyle(meta).columnGap) || 0));
      const shownProcs = !p.procs.classList.contains('sl-hidden');
      const before = Math.max(name.offsetLeft + name.offsetWidth, shownProcs ? p.procs.offsetLeft + p.procs.offsetWidth : 0);
      const lefts = [...meta.children].filter((c) => c.offsetParent !== null && c.offsetWidth > 0 && !down(c)).map((c) => c.offsetLeft);
      const free = (lefts.length ? Math.min(...lefts) : meta.offsetLeft + meta.offsetWidth) - before - (parseFloat(getComputedStyle(r).columnGap) || 0);
      const give = p.title.offsetWidth - (parseFloat(getComputedStyle(p.title).minWidth) || 0);
      if (free + give >= room + 1) turn.push([r, false]);
    }
    for (const [r, on] of turn) r.classList.toggle('sl-crowded', on);
    const leaveOut = (rs) => {
      const out = [];
      for (const r of rs) {
        const h = r.offsetHeight;
        if (!h) continue;
        for (const c of r._p.end.parentElement.children) if (c !== r._p.end && c.offsetParent !== null && c.offsetTop >= h - 1) out.push(c);
      }
      for (const c of out) c.classList.add('sl-out');
    };
    leaveOut(list);
    /* The end is never narrower than its time or Needs input, which comes first in it: one wider than the end's room is
       running over what is before it. */
    const squeezed = list.filter((r) => {
      const p = r._p;
      return !!r.offsetHeight && !p.procs.classList.contains('sl-hidden') && p.end.offsetWidth > p.end.parentElement.clientWidth + 0.5;
    });
    for (const r of squeezed) {
      r._p.procs.classList.add('sl-out');
      for (const c of r._p.end.parentElement.children) c.classList.remove('sl-out');
    }
    leaveOut(squeezed);
  }

  return { ICONS, ALARM, ACTS, BARS, STRIPE_WORDS, AWAY_WORDS, awayWords, barOf, stripeWords, rowName, forkEnd, letterLogo, kit, createRowPainter, columnClasses, fitRows };
}));
