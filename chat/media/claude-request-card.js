// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of Claude Code's request card as the Claude Code panel's new look draws them, for the chat page (media/chat.js,
 * which wires them to its cards). The tests require this file; the page loads it as window.ClaudeRequestCard before
 * chat.js.
 *
 * - A request to edit or write a file (fileCard). Its change keeps one unchanged line with text beside each change:
 *   the unchanged lines before the first change and after the last are left out, and a longer run between two changes
 *   is one row, "N unchanged lines" (cardRows). An edit shows the change of its own old and new strings, without line
 *   numbers; a write the change it makes to the file, numbered. A line removed is marked with a minus sign (signOf).
 *   Under the question go the file's folder and, for a write, what it does to the file: it creates the file,
 *   overwrites it or empties it, or, when the file could not be read, one of two (fileEffect); then the lines it adds
 *   and removes, unless the change is a whole new file. A long folder is cut in its middle to "…" (folderShown) and
 *   its box shows a few lines at most; cut, its box takes the focus and then shows the whole folder, scrolling
 *   (paintFolder).
 * - Changes of it rejected one at a time in its diff tab: the host says how many of Claude's changes there are
 *   (`total`) and how many were rejected, with the change that is left (a 'diffReview' message, reviewOf). The card
 *   then says so (reviewNote) and shows what is left, its own lines counted; Show Claude's version shows the change
 *   Claude asked for, and Hide Claude's version goes back. Once all of it is rejected the card offers no Yes, and the
 *   keys of the two Yes answers press No (rejectsAll, keyedButton).
 * - Where the second answer keeps its grant: a menu of the places the request offers, in the panel's order and words,
 *   the place chosen checked (menuPlaces, openPlaceMenu), put where the panel puts it under what opened it, the place
 *   or the arrow at the answer's end (menuSpot), and closed as the panel closes it.
 * - Enter while the message box is empty, or while nothing has the focus, answers the request with its highlighted
 *   answer (entersAnswer, highlighted). The answer highlighted is the one the focus was last on, as the panel lights
 *   the answer it has the focus on and keeps it lit after the focus leaves (litAnswer).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRequestCard = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The unchanged lines kept beside a change. */
  const CONTEXT = 1;
  const FILE_TOOLS = new Set(['Edit', 'MultiEdit', 'Write']);
  const unchanged = (r) => !!r && (r.k === ' ' || r.k === '~');
  const hasText = (r) => r.k === ' ' && String(r.t == null ? '' : r.t).trim() !== '';
  const hidden = (r) => (r.k === '~' ? Math.max(0, Number(r.count) || 0) : 1);

  /* `rows` of a change ({ k: ' ' | '-' | '+' | '~' | '@' | 'f', t, count }) as the card shows them. */
  function cardRows(rows) {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    if (!list.some((r) => r.k === '+' || r.k === '-')) return list.slice();
    const out = [];
    for (let i = 0; i < list.length;) {
      if (!unchanged(list[i])) { out.push(list[i++]); continue; }
      let j = i;
      while (j < list.length && unchanged(list[j])) j++;
      const run = list.slice(i, j);
      const head = run.slice(0, CONTEXT).filter(hasText);
      const tail = run.slice(-CONTEXT).filter(hasText);
      if (i === 0) out.push(...tail);
      else if (j === list.length) out.push(...head);
      else {
        const left = run.slice(head.length, run.length - tail.length).reduce((n, r) => n + hidden(r), 0);
        if (left > 1) out.push(...head, { k: '~', count: left }, ...tail);
        else out.push(...run);
      }
      i = j;
    }
    return out;
  }

  /* What a write does to its file. `known` says the file was read for the request (the request has its diff): `change`
     of kind 'write' then means there was no file. Edits say nothing. */
  function fileEffect(tool, change, known) {
    if (tool !== 'Write') return '';
    const rows = change && Array.isArray(change.rows) ? change.rows : [];
    const empty = !(change && change.more > 0) && !rows.some((r) => r && (r.k === '+' || r.k === ' ' || r.k === '~'));
    if (!known) return empty ? 'Creates the file or empties it.' : 'Creates the file or overwrites it.';
    if (!change || change.kind === 'write') return 'Creates the file.';
    return empty ? 'Empties the file.' : 'Overwrites the file.';
  }

  /* What the card says of a review that rejected some of Claude's changes; '' for none rejected. */
  function reviewNote(review) {
    const r = review && typeof review === 'object' ? review : null;
    if (!r || !(r.total > 0) || !(r.rejected > 0)) return '';
    if (r.rejected >= r.total) return 'You rejected this in the diff tab. Undo there to bring it back.';
    return `You rejected ${r.rejected} of ${r.total} changes in the diff tab. Choosing Yes applies the rest.`;
  }

  /* A 'diffReview' message from the host as { requestId, total, rejected, change }, or null for anything else. */
  function reviewOf(msg) {
    if (!msg || msg.type !== 'diffReview' || typeof msg.requestId !== 'string' || !msg.requestId) return null;
    const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
    const total = n(msg.total);
    const change = msg.change && typeof msg.change === 'object' && Array.isArray(msg.change.rows) ? msg.change : null;
    return { requestId: msg.requestId, total, rejected: Math.min(total, n(msg.rejected)), change };
  }

  /* The folder a file is in, as the card names it: within the conversation's folder relative to it (`inFolder` gives
     the path the page shows), else in full; the folder in full for a file right in the conversation's folder. */
  function folderOf(path, inFolder) {
    const p = String(path || '');
    const dir = (s) => {
      const t = s.replace(/[\\/]+$/, '');
      const i = Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\'));
      return i < 0 ? '' : t.slice(0, i) || t.slice(0, 1);
    };
    const shown = typeof inFolder === 'function' ? String(inFolder(p) || '') : p;
    return dir(shown) || dir(p);
  }

  /* Folder `folder` cut after each slash or backslash, the pieces the card's folder line may wrap between, as the
     panel's new look wraps a path: "/a/b" is "/", "a/" and "b". */
  function folderParts(folder) {
    return String(folder || '').split(/(?<=[\\/])/).filter(Boolean);
  }

  /* The characters a path shows by their code rather than as themselves, so that it does not read as another path:
     controls, format characters (those that turn the direction of the text among them), characters that draw nothing,
     and the line and paragraph separators. */
  const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
  /* Within one grapheme, the parts of an emoji that keep such characters: the flag of England, Scotland or Wales spelled
     with tag characters; a pictograph with its text or emoji presentation selector or its skin tone, and a joiner to a
     pictograph after it; a keycap's digit, # or * with its selector. Anything else of them is shown by its code. */
  const UNSEEN_OR_EMOJI = new RegExp(`(^\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F}$`
    + '|\\p{Extended_Pictographic}(?:\\uFE0E|[\\uFE0F\\u{1F3FB}-\\u{1F3FF}]?(?:\\u200D(?=\\p{Extended_Pictographic}))?)|^[#*0-9]\\uFE0F(?=\\u20E3$))'
    + `|${UNSEEN.source}`, 'gu');
  /* How character `c` of a path is shown: a control below space, delete, a line break or a tab as its control picture
     (␀ to ␟, ␡, ␤, ␉), any other as <U+XXXX>, its code in at least four hex digits. */
  function codeOf(c) {
    const n = c.codePointAt(0);
    if (n === 10) return '␤';
    if (n === 9) return '␉';
    if (n < 32) return String.fromCodePoint(0x2400 + n);
    if (n === 127) return '␡';
    return `<U+${n.toString(16).toUpperCase().padStart(4, '0')}>`;
  }
  /* Path `text` as the card shows it, its unseen characters by their code (codeOf), emoji whole, as the panel's new look
     shows a path. */
  function pathShown(text) {
    const s = String(text == null ? '' : text);
    if (!UNSEEN.test(s)) return s;
    const graphemes = typeof Intl === 'object' && typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment) : [s];
    return graphemes.map((g) => g.replace(UNSEEN_OR_EMOJI, (m, emoji) => (emoji !== undefined ? m : codeOf(m)))).join('');
  }

  /* The UTF-16 units of a folder the card keeps before and after the "…" it cuts a longer one to. */
  const FOLDER_HEAD = 50;
  const FOLDER_TAIL = 80;
  /* `s` with its first `head` and last `tail` units and "…" between them when it is longer than the two, a character
     of two units never split. */
  function cutMiddle(s, head, tail) {
    if (s.length <= head + tail) return s;
    let a = s.slice(0, head);
    let b = s.slice(-tail);
    if (/[\uD800-\uDBFF]$/.test(a)) a = a.slice(0, -1);
    if (/^[\uDC00-\uDFFF]/.test(b)) b = b.slice(1);
    return `${a}…${b}`;
  }
  /* Folder `folder` in full as the card writes it: an ellipsis of its own written <U+2026>, so that it is not taken for
     the one the card cuts with, and its unseen characters by their code (pathShown). */
  function folderWhole(folder) {
    return pathShown(String(folder || '').replaceAll('…', '<U+2026>'));
  }
  /* Folder `folder` as the card shows it while its box is not open, as the panel's new look shortens a path: one longer
     than FOLDER_HEAD and FOLDER_TAIL units together keeps the first and the last of them with "…" between, cut again
     once its unseen characters are written by their code; the "…" then takes the names it cuts into up to the slashes
     on either side. */
  function folderShown(folder) {
    const once = pathShown(cutMiddle(String(folder || '').replaceAll('…', '<U+2026>'), FOLDER_HEAD, FOLDER_TAIL));
    return cutMiddle(once, FOLDER_HEAD, FOLDER_TAIL + 1).replace(/([\\/])[^\\/]*…[^\\/]*([\\/])/, '$1…$2');
  }

  /* The folder boxes drawn (paintFolder), each with { doc, words, full, shown, open }, and the observer that tells when
     one's words outgrow it. */
  const folders = new WeakMap();
  const folderOwner = new WeakMap();
  let folderWatch = null;
  /* Marks box `box` as cut, so that it takes the focus, when its folder is shortened or its words are taller than it,
     or while it is open. */
  function markFolder(box) {
    const s = folders.get(box);
    if (!s) return;
    const taller = s.words.offsetHeight > box.clientHeight + 1;
    if (s.open || s.shown !== s.full || taller) {
      box.tabIndex = 0;
      box.setAttribute('data-cut', '');
    } else {
      box.removeAttribute('tabindex');
      box.removeAttribute('data-cut');
    }
  }
  function drawFolder(s) {
    const text = s.open ? s.full : s.shown;
    s.words.replaceChildren(...folderParts(text).flatMap((t, i) => [...(i ? [s.doc.createElement('wbr')] : []), s.doc.createTextNode(t)]));
  }
  /*
   * Draws folder `folder` into the card's folder box `box` (chat.css .cc-file-dir), with document `doc`: its words in a
   * span of their own (.cc-file-words), with a place to wrap after each slash, cut short by folderShown. Cut short or
   * too tall for the box, the box takes the focus; while it has it, it shows the whole folder in the height it had, and
   * scrolls, Up and Down by a line, as the panel's new look opens a cut path. A press of the mouse does not focus it, so
   * that a drag selects its words. An empty `folder` stops watching the box.
   */
  function paintFolder(box, folder, doc) {
    let s = folders.get(box);
    if (!folder) {
      if (s && folderWatch) { folderWatch.unobserve(box); folderWatch.unobserve(s.words); }
      return;
    }
    if (!s) {
      s = { doc, words: doc.createElement('span'), full: null, shown: '', open: false };
      s.words.className = 'cc-file-words';
      box.replaceChildren(s.words);
      box.setAttribute('role', 'note');
      folders.set(box, s);
      folderOwner.set(s.words, box);
      box.addEventListener('focus', () => {
        s.open = true;
        box.style.height = `${box.getBoundingClientRect().height}px`;
        box.setAttribute('data-open', '');
        drawFolder(s);
        markFolder(box);
      });
      box.addEventListener('blur', () => {
        s.open = false;
        box.style.height = '';
        box.removeAttribute('data-open');
        box.scrollTop = 0;
        drawFolder(s);
        markFolder(box);
      });
      box.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const view = doc.defaultView;
        const line = (view && parseFloat(view.getComputedStyle(box).lineHeight)) || 18;
        box.scrollBy(0, e.key === 'ArrowDown' ? line : -line);
      });
      box.addEventListener('mousedown', () => {
        if (s.open || box.getAttribute('tabindex') == null) return;
        box.removeAttribute('tabindex');
        setTimeout(() => markFolder(box), 0);
      });
    }
    const view = doc.defaultView;
    if (!folderWatch && view && typeof view.ResizeObserver === 'function') {
      folderWatch = new view.ResizeObserver((list) => { for (const e of list) markFolder(folders.has(e.target) ? e.target : folderOwner.get(e.target)); });
    }
    if (folderWatch) { folderWatch.observe(box); folderWatch.observe(s.words); }
    const full = folderWhole(folder);
    if (s.full !== full) {
      s.full = full;
      s.shown = folderShown(folder);
      drawFolder(s);
    }
    markFolder(box);
  }

  /* A row of a change without its line numbers. */
  const unnumbered = (r) => {
    const { o, n, ...rest } = r;
    return rest;
  };
  /*
   * How the card shows request `req` to edit or write a file, or null for any other request: { change, folder,
   * effect, counts, note, version, notApplied, hidesChange }. `change` is the change it shows, its rows as the card
   * has them; `counts` { added, removed } or null; `note` what it says of a review (`review`, reviewOf's), with
   * `version` the words of its button ('' for none). After a review, Claude's change is not what Yes makes
   * (`notApplied`: drawn without colour), and once all of it is rejected it is not shown at all (`hidesChange`) until
   * the button asks for it. `claudes` says the button has asked for Claude's change. For an Edit, `own` is the change
   * of its own old and new strings, which the card shows as Claude's change; an Edit's rows have no line numbers.
   */
  function fileCard(req, change, review, claudes, inFolder, own) {
    const r = req && typeof req === 'object' ? req : {};
    const tool = String(r.tool || '');
    if (!FILE_TOOLS.has(tool) || !r.path) return null;
    const note = reviewNote(review);
    const all = !!note && review.rejected >= review.total;
    const rest = !!note && !all && !!review.change ? review.change : null;
    const theirs = !rest || !!claudes;
    const edit = tool === 'Edit';
    const asked = edit && own && Array.isArray(own.rows) && own.rows.length ? own : change;
    const base = theirs ? asked : rest;
    const rows = base ? cardRows(base.rows) : [];
    const shown = base ? { ...base, rows: edit ? rows.map(unnumbered) : rows } : null;
    const whole = !base || (tool === 'Write' && base.kind === 'write');
    const counts = !whole && (!note || !theirs) && (base.added || base.removed) ? { added: base.added || 0, removed: base.removed || 0 } : null;
    return {
      change: shown,
      folder: folderOf(r.path, inFolder),
      effect: fileEffect(tool, change, r.hasDiff === true),
      counts,
      note,
      version: note && change && change.rows && change.rows.length ? (claudes ? 'Hide Claude’s version' : 'Show Claude’s version') : '',
      notApplied: !!note && theirs,
      hidesChange: all && !claudes,
    };
  }

  /* Whether every one of Claude's changes in file request `req` was rejected in the diff tab (`review`, reviewOf's).
     The card then offers no Yes, as the panel's does: No is its highlighted answer. */
  function rejectsAll(req, review) {
    const r = req && typeof req === 'object' ? req : {};
    return FILE_TOOLS.has(String(r.tool || '')) && !!review && review.total > 0 && review.rejected >= review.total;
  }
  /* The answer number key `key` presses among `buttons` (each with `dataset.key` and `dataset.decision`), or null. On a
     card whose change was all rejected (`noYes`), the keys of the two Yes answers press No as No's own key does. */
  function keyedButton(key, buttons, noYes) {
    const list = (Array.isArray(buttons) ? buttons : []).filter((b) => b && b.dataset && !b.hidden && !b.disabled);
    if (noYes && /^[123]$/.test(String(key))) return list.find((b) => b.dataset.decision === 'deny') || null;
    return list.find((b) => b.dataset.key === String(key)) || null;
  }

  /* The mark of a row of kind `k` in the card's change: a minus sign (U+2212) for a line removed, a plus for one
     added, none for one unchanged. */
  function signOf(k) {
    return k === '-' ? '−' : k === '+' ? '+' : '';
  }

  /* The pieces of `counts` as the card writes them: "+2" and "−2", each only when it is not nought. */
  function countParts(counts) {
    if (!counts) return [];
    const out = [];
    if (counts.added > 0) out.push({ k: 'add', t: `+${counts.added.toLocaleString('en-US')}` });
    if (counts.removed > 0) out.push({ k: 'del', t: `−${counts.removed.toLocaleString('en-US')}` });
    return out;
  }

  /* Whether Claude Code's second answer names only a switch of mode for this session, which the panel words plainly,
     with no place to keep it. */
  function plainGrant(req) {
    const g = req && typeof req === 'object' && req.allowSession && typeof req.allowSession === 'object' ? req.allowSession : null;
    if (!g) return false;
    const some = (v) => Array.isArray(v) && v.some((x) => typeof x === 'string' && x);
    return !some(g.rules) && !some(g.directories) && g.mode === 'acceptEdits';
  }

  /* The places of the menu, in the panel's order, with their words: [{ place, label, tip, checked }]. */
  const MENU_ORDER = ['session', 'localSettings', 'projectSettings', 'userSettings'];
  const MENU_WORDS = { session: 'This session', localSettings: 'This project (just you)', projectSettings: 'This project (shared)', userSettings: 'All projects' };
  function menuPlaces(places, place, tips) {
    const offered = Array.isArray(places) ? places : [];
    return MENU_ORDER.filter((p) => offered.includes(p)).map((p) => ({ place: p, label: MENU_WORDS[p], tip: (tips && tips[p]) || '', checked: p === place }));
  }
  /* The menu's room in the view, as the panel keeps it: 8px from the view's sides and top, 2px from its bottom and from
     what it opens from. A tip at a menu's side needs 150px, 6px from the menu and 8px from the view's side. */
  const MENU_EDGE = 8;
  const MENU_GAP = 2;
  const TIP_ROOM = 150;
  const TIP_GAP = 6;
  const TIP_EDGE = 8;
  /* Whether a menu `width` wide at `left` leaves room for a tip at its right or at its left in `view`. */
  const tipFits = (left, width, view) => view.width - TIP_EDGE - TIP_GAP - (left + width) >= TIP_ROOM || left - TIP_GAP - TIP_EDGE >= TIP_ROOM;
  /*
   * Where the menu of `size` goes, as the panel puts it: 2px under `anchor` ({ left, top, bottom }), its left edge at the
   * anchor's, both kept inside the `view` ({ width, height }). Without room under it, it moves up until the middle of
   * its checked row, `checked` px under its top, is level with the anchor's middle, as far as the view's bottom lets it,
   * and no higher than the view's top. Under the anchor, a menu that leaves no room for a tip at either of its sides is
   * moved to `cardLeft`, the left edge of the card, when that leaves the room.
   */
  function menuSpot(anchor, size, view, checked = 0, cardLeft) {
    const lowest = view.height - MENU_GAP - size.height;
    const under = anchor.bottom + MENU_GAP;
    const top = Math.max(MENU_EDGE, under <= lowest ? under : Math.min(lowest, (anchor.top + anchor.bottom) / 2 - checked));
    const left = Math.max(MENU_EDGE, Math.min(anchor.left, view.width - MENU_EDGE - size.width));
    const tries = top > anchor.top && Number.isFinite(cardLeft) ? [left, cardLeft] : [left];
    const roomy = tries.find((x) => tipFits(x, size.width, view));
    return { left: roomy === undefined ? left : roomy, top };
  }
  /* The item the keys go to from `at` of `count`: Up and Down round the list, Home and End to its ends; -1 for a key
     that moves nothing. */
  function menuStep(at, key, count) {
    if (!count) return -1;
    if (key === 'ArrowDown') return at < 0 ? 0 : (at + 1) % count;
    if (key === 'ArrowUp') return at < 0 ? count - 1 : (at - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    return -1;
  }
  /* As the panel's menu does, `menu` is marked data-roving="pointer" from each move of the pointer over it, and
     data-roving="keys" once a key moves the focus among `items` or the focus comes into it from the keys; when the
     pointer leaves it, it stays marked "keys" while the focus in it is one the keys put there, and is unmarked
     otherwise. While it is marked "pointer" the row under the pointer is the one lit, and a key moves the focus on from
     that row; while it is marked "keys" the row with the focus is lit and framed (claude-look.css). */
  function rovePlaceMenu(menu, items) {
    const roving = () => menu.getAttribute('data-roving') === 'pointer';
    const keyed = () => items.some((b) => typeof b.matches === 'function' && b.matches(':focus-visible'));
    menu.addEventListener('pointermove', () => { if (!roving()) menu.setAttribute('data-roving', 'pointer'); });
    menu.addEventListener('pointerleave', () => {
      if (keyed()) menu.setAttribute('data-roving', 'keys');
      else menu.removeAttribute('data-roving');
    });
    menu.addEventListener('focusin', () => { if (keyed()) menu.setAttribute('data-roving', 'keys'); });
    menu.addEventListener('keydown', (e) => {
      if (menuStep(0, e.key, items.length) < 0) return;
      const under = roving() ? items.find((b) => typeof b.matches === 'function' && b.matches(':hover')) : null;
      if (under) under.focus();
      menu.setAttribute('data-roving', 'keys');
    }, true);
  }

  let openMenu = null;
  /* Closes the open place menu, if any, picking nothing. */
  function closePlaceMenu() {
    if (openMenu) openMenu.close();
  }
  /*
   * Opens the menu of `places` under `anchor`, the element it is opened from, `place` checked, in document `doc`, and
   * puts it again whenever it or `card`, the request's card, changes size (menuSpot). The anchor is marked data-open
   * while it is open. A click on an item, Enter or Space on it, calls onPick(place) for a place other than the one
   * checked; a click, a turn of the wheel or a right click beside the menu, Esc or Tab picks nothing, the right click
   * showing no menu of its own. Then onClose() is called. The menu also closes, picking nothing, once the focus is
   * somewhere else than in it, as the page's focus moves or its window loses the focus; onClose(true) is then called, the
   * focus left where it went. `el(tag, cls, text)` makes its elements.
   */
  function openPlaceMenu({ doc, el, anchor, card, places, place, tips, onPick, onClose }) {
    closePlaceMenu();
    const view = doc.defaultView || { innerWidth: 800, innerHeight: 600 };
    const cover = el('div', 'cc-place-cover');
    const menu = el('div', 'cc-place-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Where this is saved');
    const items = menuPlaces(places, place, tips).map((p) => {
      const b = el('button', 'cc-place-item');
      b.type = 'button';
      b.tabIndex = -1;
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', p.checked ? 'true' : 'false');
      if (p.tip) { b.title = p.tip; b.setAttribute('aria-description', p.tip); }
      b.dataset.place = p.place;
      b.append(el('span', `cc-place-check${p.checked ? ' codicon codicon-check' : ''}`), el('span', 'cc-place-label', p.label));
      return b;
    });
    menu.append(...items);
    rovePlaceMenu(menu, items);
    cover.append(menu);
    let done = false;
    let watch = null;
    const left = () => { if (!menu.contains(doc.activeElement)) close('', true); };
    /* The focus moving in the page, and the window losing it, are watched while the menu is open. */
    const watchFocus = (how) => {
      for (const [on, type] of [[doc, 'focusin'], [view, 'blur']]) if (typeof on[how] === 'function') on[how](type, left);
    };
    const close = (picked, away) => {
      if (done) return;
      done = true;
      if (watch) watch.disconnect();
      watchFocus('removeEventListener');
      if (openMenu && openMenu.menu === menu) openMenu = null;
      cover.remove();
      if (typeof anchor.removeAttribute === 'function') anchor.removeAttribute('data-open');
      if (picked && picked !== place && typeof onPick === 'function') onPick(picked);
      if (typeof onClose === 'function') onClose(!!away);
    };
    cover.addEventListener('mousedown', (e) => { if (e.target === cover) e.preventDefault(); });
    cover.addEventListener('click', (e) => { if (e.target === cover) close(''); });
    cover.addEventListener('wheel', (e) => { if (e.target === cover) close(''); }, { passive: true });
    cover.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target === cover) close(''); });
    menu.addEventListener('click', (e) => {
      const b = e.target && typeof e.target.closest === 'function' ? e.target.closest('button.cc-place-item') : null;
      if (b) { e.stopPropagation(); close(b.dataset.place); }
    });
    /* The page's own keys (the numbers that answer the request, Esc that declines it) wait while the menu is open. */
    menu.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(''); return; }
      const at = items.indexOf(doc.activeElement);
      const to = menuStep(at, e.key, items.length);
      if (to >= 0) { e.preventDefault(); items[to].focus(); }
    });
    doc.body.append(cover);
    anchor.setAttribute('data-open', '');
    const checked = items.find((b) => b.getAttribute('aria-checked') === 'true');
    /* The menu's size as whole pixels, and the middle of its checked row from its top, as the panel reads them. */
    const put = () => {
      if (done) return;
      const box = menu.getBoundingClientRect();
      const size = { width: menu.offsetWidth || box.width, height: menu.offsetHeight || box.height };
      const mid = checked ? (Number(checked.offsetTop) || 0) + (Number(checked.offsetHeight) || 0) / 2 : 0;
      const cardLeft = card && typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect().left : undefined;
      const spot = menuSpot(anchor.getBoundingClientRect(), size, { width: view.innerWidth, height: view.innerHeight }, mid, cardLeft);
      menu.style.left = `${spot.left}px`;
      menu.style.top = `${spot.top}px`;
    };
    put();
    if (typeof view.ResizeObserver === 'function') {
      watch = new view.ResizeObserver(put);
      watch.observe(menu);
      if (card) watch.observe(card);
    }
    (checked || items[0] || menu).focus();
    watchFocus('addEventListener');
    openMenu = { menu, close };
    return openMenu;
  }

  /* Whether key event `e` answers the open request: Enter with no modifier, not while composing, with the focus in the
     empty message box `box`, or on the page's body or nowhere, and no list of the page open (`listOpen`). */
  function entersAnswer(e, { active, box, body, listOpen } = {}) {
    if (!e || e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (listOpen) return false;
    if (!active || active === body) return true;
    return !!box && active === box && !String(box.value == null ? '' : box.value).trim();
  }
  const pressable = (b) => !!b && !!b.dataset && !!b.dataset.decision && !b.hidden && !b.disabled;
  const lit = (b) => !!b.classList && typeof b.classList.contains === 'function' && b.classList.contains('primary');
  /* The highlighted answer of a request's `buttons`: the one shown lit (class primary) that can be pressed, else the
     first one shown that can be pressed, or null. */
  function highlighted(buttons) {
    const list = (Array.isArray(buttons) ? buttons : []).filter(pressable);
    return list.find(lit) || list[0] || null;
  }
  /* The answer among `buttons` the card lights: the one whose decision is `focused`, the one the focus was last on,
     while it is shown; else No once all of the change was rejected (`noYes`); else the first one shown; null for none.
     One just pressed, and so disabled until the request is settled, stays lit. */
  function litAnswer(buttons, focused, noYes) {
    const list = (Array.isArray(buttons) ? buttons : []).filter((b) => !!b && !!b.dataset && !!b.dataset.decision && !b.hidden);
    return (focused && list.find((b) => b.dataset.decision === focused)) || (noYes && list.find((b) => b.dataset.decision === 'deny')) || list[0] || null;
  }

  return { cardRows, fileEffect, reviewNote, reviewOf, folderOf, folderParts, pathShown, folderWhole, folderShown, paintFolder, fileCard, rejectsAll, keyedButton, signOf, countParts, plainGrant, menuPlaces, menuSpot,
    menuStep, openPlaceMenu, closePlaceMenu, entersAnswer, highlighted, litAnswer, MENU_ORDER, MENU_WORDS };
}));
