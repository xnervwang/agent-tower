// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of Claude Code's request card as the Claude Code panel's new look draws them, for the chat page (media/chat.js,
 * which wires them to its cards). The tests require this file; the page loads it as window.ClaudeRequestCard before
 * chat.js.
 *
 * - A request to edit or write a file (fileCard). Its change keeps one unchanged line with text beside each change:
 *   the unchanged lines before the first change and after the last are left out, and a longer run between two changes
 *   is one row, "N unchanged lines" (cardRows). The unchanged line kept last of a run carries `above`, the text of the
 *   nearest line with text above it in the run, none when a count of lines left out comes first, as the panel keeps it
 *   for colouring the stretch that line begins (claude-card-diff.js codeOf); the rows given in are left as they are.
 *   An edit shows the change of its own old and new strings, without line numbers; a write the change it makes to the
 *   file, numbered. A line removed is marked with a minus sign (signOf).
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
 *   or the arrow at the answer's end (menuSpot), and closed as the panel closes it. While a tip has room at one of its
 *   sides, a place's tip, the file it is saved to, shows there once the pointer rests on the place or the keys move to
 *   it (placeTips, tipSide, tipSpot).
 * - Enter while the message box is empty, or while nothing has the focus, answers the request with its highlighted
 *   answer (entersAnswer, highlighted). The answer highlighted is the one the focus was last on, as the panel lights
 *   the answer it has the focus on and keeps it lit after the focus leaves (litAnswer).
 * - The box for other words is lit as the panel's fourth answer while the focus is in it (REASON), none of the three
 *   then lit, and stays lit once the focus leaves it holding words or for elsewhere on the card; left empty for
 *   anywhere else, the card lights its first answer again (litOnLeaving). While it is lit, Enter from the empty message
 *   box denies with its words (enterDecision). Esc in it, where Esc declines the request, leaves its words to the
 *   message box (escapeWords).
 * - Esc with the focus on the card, out of its text fields, declines the request as Esc in that box does, and does
 *   nothing while the card is folded or the key is held down (cardEscape).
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

  /* The text above the unchanged line last in each run of `rows` that has text: that of the nearest line with text
     before it in the run, by the line; a run where a count of lines left out ({ k: '~' }) comes first has none. */
  function linesAbove(rows) {
    const out = new Map();
    for (let i = 0; i < rows.length;) {
      if (!unchanged(rows[i])) { i++; continue; }
      let j = i;
      while (j < rows.length && unchanged(rows[j])) j++;
      let k = j - 2;
      while (k >= i && rows[k].k !== '~' && !hasText(rows[k])) k--;
      if (hasText(rows[j - 1]) && k >= i && rows[k].k === ' ') out.set(rows[j - 1], String(rows[k].t));
      i = j;
    }
    return out;
  }

  /* `rows` of a change ({ k: ' ' | '-' | '+' | '~' | '@' | 'f', t, count }) as the card shows them, the row that
     carries a line above it a copy of it with `above` (linesAbove). */
  function cardRows(rows) {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const above = linesAbove(list);
    const carry = (r) => (above.has(r) ? { ...r, above: above.get(r) } : r);
    if (!list.some((r) => r.k === '+' || r.k === '-')) return list.map(carry);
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
    return out.map(carry);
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

  /* Path `p` with each run of separators and "." names in it written as its first separator, as the Claude Code panel
     writes a path before it finds the folder: "a//./b" is "a/b". A Windows path, or any path when the conversation's
     folder is a Windows one (`windows`), runs over either slash and keeps the two a share starts with; any other path
     runs over forward slashes only. */
  function singleSeparators(p, windows) {
    const win = !!windows || /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(p);
    return p.replace(win ? /(?!^)([\\/])(\.?[\\/])+/g : /(\/)(\.?\/)+/g, '$1');
  }

  /* The name at the end of a path that the card's folder line leaves out, with the separator before it: one to 64
     letters, digits, "_", ".", "@" or "-" after a forward slash, or after either slash in a Windows path or any path
     when the conversation's folder is a Windows one. A slash the path starts with is not one before a name. */
  const PLAIN_NAME = /(^|(?<=.)\/)[\w.@-]{1,64}$/;
  const PLAIN_NAME_WINDOWS = /(^|(?<=.)[\\/])[\w.@-]{1,64}$/;
  /* A backslash and the name after it that read as the code of a mark that turns the direction of text, "\u200E". */
  const CODED_MARK = /^\\u(?:061C|200[EF]|202[A-E]|206[6-9])/;
  /* The pattern of the name the folder line of a file at `path` leaves out (`windows` as in singleSeparators). */
  function plainNameOf(path, windows) {
    return !!windows || /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(path) ? PLAIN_NAME_WINDOWS : PLAIN_NAME;
  }
  /* Whether the folder line of a file at `path` names the file too, as the Claude Code panel's new look writes one
     whose name is not plain (PLAIN_NAME): a space, a letter of another script, a bracket, a backslash where it is not
     a separator, or more than 64 characters; or one whose name, with the backslash before it, reads as a coded mark
     (CODED_MARK). */
  function namesFile(path, windows) {
    const p = String(path || '');
    const m = plainNameOf(p, windows).exec(p);
    return !m || CODED_MARK.test(m[0]);
  }
  /* The name a request card's title gives the file at `path`, as the Claude Code panel names it there: what follows the
     path's last separator, either slash being one when the conversation's folder is a Windows one, a forward slash
     alone when it is another one (`windows` true or false); on a page with no folder (`windows` null) as the path's
     own form says, either slash for a Windows path. On Linux and macOS "dir/we\ird.txt" is so named "we\ird.txt". */
  function nameOfFile(path, windows) {
    const p = String(path || '');
    const win = windows === null || windows === undefined ? /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(p) : !!windows;
    const parts = p.split(win ? /[\\/]/ : '/');
    return parts[parts.length - 1];
  }

  /* Whether path `rel`, the part of a path after the conversation's folder, climbs out of that folder, which the Claude
     Code panel then takes the path to be outside of: a ".." name in it, between either slash in a Windows path or any
     path when the conversation's folder is a Windows one (`win`), where it is any name of two dots or more with spaces
     around or among them, else between forward slashes. */
  function climbs(rel, win) {
    const s = String(rel || '');
    return win ? s.split(/[\\/]/).some((n) => /^ *\. *\.[. ]*$/.test(n)) : s.trim().split('/').includes('..');
  }

  /* The folder a file is in, as the card names it: within the conversation's folder relative to it (`inFolder` gives
     the path the page shows), else in full, and in full too where the part within it climbs out of it (climbs); the
     folder in full for a file right in the conversation's folder. Its runs of separators and "." names are written as
     one separator first (singleSeparators, `windows` as there). A file whose name the line names too (namesFile) is
     named by its whole path that way, its name at the end. */
  function folderOf(path, inFolder, windows) {
    const raw = String(path || '');
    const p = singleSeparators(raw, windows);
    const plain = plainNameOf(raw, windows);
    const named = namesFile(raw, windows);
    const dir = (s) => (named ? s : s.replace(plain, ''));
    const rel = typeof inFolder === 'function' ? String(inFolder(p) || '') : p;
    const shown = climbs(rel, !!windows || /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(raw)) ? p : rel;
    return dir(shown) || dir(p) || p;
  }

  /* The last name of the conversation's folder `folder` when the file at `path` is outside it, as the Claude Code
     panel's new look writes under a file request's folder ("Outside the <folder> folder."), else ''. The file is
     outside when its path, its runs of separators written as one (singleSeparators), is a full path that `inFolder`
     leaves as it was, or when the part past the folder climbs out of it (climbs). Nothing on a page with no folder.
     `windows` as in folderOf. */
  function outsideOf(path, inFolder, windows, folder) {
    const name = String(folder || '').split(/[\\/]/).filter(Boolean).pop() || '';
    const raw = String(path || '');
    if (!name || !raw || typeof inFolder !== 'function') return '';
    const p = singleSeparators(raw, windows);
    const rel = String(inFolder(p) || '');
    const full = rel === p && /^(?:[\\/]|~(?:[\\/]|$)|[A-Za-z]:)/.test(p.trimStart());
    return full || climbs(rel, !!windows || /^(?:[A-Za-z]:[\\/]|[\\/]{2})/.test(raw)) ? name : '';
  }
  /* Whether file request `req` stays in the conversation's folders, as the Claude Code panel takes one whose
     suggestions switch to accepting edits and open no folder: its card then says nothing of a file being outside. */
  function staysInFolders(req) {
    const g = req && req.allowSession && typeof req.allowSession === 'object' ? req.allowSession : null;
    return !!g && g.mode === 'acceptEdits' && !(Array.isArray(g.directories) && g.directories.length);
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
  /* What a folder shows of a character by its code (pathShown), or of a mark that turns the direction of text written
     as an escape: each is boxed on the folder line, as on the panel's. */
  const CODED = /(\\u(?:061C|200[EF]|202[A-E]|206[6-9])|<U\+[0-9A-F]{4,5}>|\\u\{[0-9A-F]+\})/;
  function drawFolder(s) {
    const text = s.open ? s.full : s.shown;
    s.words.replaceChildren(...text.split(CODED).flatMap((t, n) => {
      if (n % 2) { const odd = s.doc.createElement('span'); odd.className = 'cc-file-odd'; odd.textContent = t; return [odd]; }
      return folderParts(t).flatMap((p, i) => [...(i ? [s.doc.createElement('wbr')] : []), s.doc.createTextNode(p)]);
    }));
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
   * How the card shows request `req` to edit or write a file, or null for any other request: { change, folder, named,
   * effect, counts, note, version, notApplied, hidesChange }. `change` is the change it shows, its rows as the card
   * has them; `counts` { added, removed, rough? } or null, `rough` when the change's lines were too many to compare in
   * full; `note` what it says of a review (`review`, reviewOf's), with
   * `version` the words of its button ('' for none). After a review, Claude's change is not what Yes makes
   * (`notApplied`: drawn without colour), and once all of it is rejected it is not shown at all (`hidesChange`) until
   * the button asks for it. `claudes` says the button has asked for Claude's change. For an Edit, `own` is the change
   * of its own old and new strings, which the card shows as Claude's change; an Edit's rows have no line numbers.
   * `windows` says the conversation's folder is a Windows one (folderOf). `named` says the folder names the file too
   * (namesFile). `outside` is the last name of the conversation's folder `folder` when the file is outside it and the
   * request does not stay in its folders (outsideOf, staysInFolders), else ''.
   */
  function fileCard(req, change, review, claudes, inFolder, own, windows, folder) {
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
    const counts = !whole && (!note || !theirs) && (base.added || base.removed)
      ? { added: base.added || 0, removed: base.removed || 0, ...(base.rough === true ? { rough: true } : {}) } : null;
    return {
      change: shown,
      folder: folderOf(r.path, inFolder, windows),
      named: namesFile(r.path, windows),
      outside: staysInFolders(r) ? '' : outsideOf(r.path, inFolder, windows, folder),
      effect: fileEffect(tool, change, r.hasDiff === true),
      counts,
      note,
      version: note && change && change.rows && change.rows.length ? (claudes ? 'Hide Claude’s version' : 'Show Claude’s version') : '',
      notApplied: !!note && theirs,
      hidesChange: all && !claudes,
    };
  }

  /* The card of Claude Code's request to read a file (a Read's `other` request, which names its file in `path`), as the
     panel's new look draws it under its title: no change, and the folder line naming the folder in full rather than
     relative to the conversation's folder, the file's name too where it is not plain (folderOf, namesFile; `windows` as
     there). Null for any other request. */
  function readCard(req, windows) {
    const r = req && typeof req === 'object' ? req : {};
    if (r.tool !== 'Read' || r.kind !== 'other' || !r.path) return null;
    return { change: null, folder: folderOf(r.path, null, windows), named: namesFile(r.path, windows), effect: '', counts: null, note: '', version: '',
      notApplied: false, hidesChange: false, outside: '' };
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

  /* What a screen reader says for the count of `change` ({ kind, added, removed }), as the panel's new look names its
     count of a change's lines: "1 line added, 1 removed", both numbers said, a nought too, their thousands grouped; for a
     new file (kind 'write', no line removed) its lines alone, "3 lines added". '' for no change. */
  function countLabel(change) {
    if (!change) return '';
    const n = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
    const added = n(change.added);
    const removed = n(change.removed);
    const lines = `${added.toLocaleString('en-US')} line${added === 1 ? '' : 's'} added`;
    return change.kind === 'write' && !removed ? lines : `${lines}, ${removed.toLocaleString('en-US')} removed`;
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
  /* The side of the menu whose box is `menu` ({ left, right }) that a tip `width` wide goes at in `view`, as the panel
     picks it: its right, else its left, where 150px are left, or the tip's own width when that is less; { side, room }
     with the room left at that side, or null. */
  function tipSide(menu, width, view) {
    const need = Math.min(width, TIP_ROOM);
    const right = view.width - TIP_EDGE - TIP_GAP - menu.right;
    if (right >= need) return { side: 'right', room: right };
    const left = menu.left - TIP_GAP - TIP_EDGE;
    return left >= need ? { side: 'left', room: left } : null;
  }
  /* Whether a menu `width` wide at `left` leaves room for a tip at one of its sides in `view`. */
  const tipFits = (left, width, view) => !!tipSide({ left, right: left + width }, Infinity, view);
  /* Where a tip of `size` goes at `side` of the menu's box `menu` in `view`: 6px from the menu, level with `label`
     ({ top, bottom }), the label of its place, and kept 8px inside the view's top and bottom. */
  function tipSpot(menu, label, size, view, side) {
    const top = Math.max(TIP_EDGE, Math.min((label.top + label.bottom - size.height) / 2, view.height - TIP_EDGE - size.height));
    return { left: side === 'right' ? menu.right + TIP_GAP : menu.left - TIP_GAP - size.width, top };
  }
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
  /*
   * As the panel's menu does, `menu` is marked data-roving="pointer" as the pointer moves over it, and "keys" once a key
   * moves the focus among `items` or picks one (keys()), or the focus comes into it shown as the keys put it
   * (:focus-visible). The pointer leaving it marks it "keys" while the focus in it is shown so, else unmarks it. While it
   * is marked "pointer" the row under the pointer is the one lit, a key moves the focus on from that row (from()), and
   * Enter or Space picks it (pressed()); while it is marked "keys" the row with the focus is lit and framed
   * (claude-look.css).
   */
  function rovePlaceMenu(menu, items) {
    const mark = () => menu.getAttribute('data-roving');
    const shown = () => items.some((b) => typeof b.matches === 'function' && b.matches(':focus-visible'));
    const keys = () => { if (mark() !== 'keys') menu.setAttribute('data-roving', 'keys'); };
    const under = () => (mark() === 'pointer' && items.find((b) => typeof b.matches === 'function' && b.matches(':hover'))) || null;
    menu.addEventListener('pointermove', () => { if (mark() !== 'pointer') menu.setAttribute('data-roving', 'pointer'); });
    menu.addEventListener('pointerleave', () => { if (shown()) keys(); else menu.removeAttribute('data-roving'); });
    menu.addEventListener('focusin', () => { if (shown()) keys(); });
    return {
      keys,
      /* The place among `items` a key moves the focus on from: the row under the pointer while the menu is marked
         "pointer", else `active`'s. */
      from: (active) => items.indexOf(under() || active),
      /* While the menu is marked "pointer", the row under the pointer, or null between rows, the mark then "keys";
         undefined otherwise. */
      pressed: () => { if (mark() !== 'pointer') return undefined; const b = under(); keys(); return b; },
    };
  }

  /* How long the pointer rests on a place, or the keys stay on it, before its tip shows; how long a tip the keys showed
     stays. */
  const TIP_WAIT = 500;
  const TIP_KEPT = 10000;
  /*
   * The tips of the places of `menu`, drawn in `host` as the panel draws a tip beside a menu. While the menu leaves room
   * for a tip (room(true)), each place's label carries its tip (data-tip, data-tip-on-keys); without room none does and
   * no tip shows. A tip shows half a second after the pointer last moved on a label, or after Up or Down moved the focus
   * onto a row, at the side of the menu tipSide picks, as wide as its words up to the room there, level with the label
   * (tipSpot). It goes with any key, a press of the pointer, the pointer leaving its label, the focus leaving a row,
   * its label moving (moved()), and ten seconds after the keys showed it; openPlaceMenu puts it away (hide()) as the
   * page's focus moves or its window loses the focus. `rows` are the menu's [{ button, label, tip }].
   */
  function placeTips({ doc, el, view, menu, host, rows }) {
    const box = el('div', 'cc-place-tip');
    box.setAttribute('aria-hidden', 'true');
    box.hidden = true;
    host.append(box);
    let roomy = false;
    let under = null;
    let fresh = false;
    let pending = null;
    let shown = null;
    let shownTop = 0;
    let wait = null;
    let kept = null;
    const words = (label) => (roomy && label && label.dataset && label.dataset.tip) || '';
    const labelOf = (node) => {
      const label = node && typeof node.closest === 'function' ? node.closest('.cc-place-label') : null;
      return words(label) ? label : null;
    };
    const focusedLabel = () => { const r = rows.find((x) => x.button === doc.activeElement); return r ? r.label : null; };
    const hide = () => {
      clearTimeout(wait);
      clearTimeout(kept);
      wait = kept = pending = shown = null;
      box.hidden = true;
      box.textContent = '';
    };
    /* Laid out at the top left first, so that the view's edge does not narrow it while it is measured. */
    const show = (label, keys) => {
      wait = pending = null;
      const text = words(label);
      if (!text || (keys && focusedLabel() !== label)) { hide(); return; }
      box.textContent = text;
      box.style.left = box.style.top = '0px';
      box.style.maxWidth = '';
      box.hidden = false;
      const area = { width: view.innerWidth, height: view.innerHeight };
      const m = menu.getBoundingClientRect();
      const side = tipSide(m, box.offsetWidth, area);
      if (!side) { hide(); return; }
      box.style.maxWidth = `${Math.min(side.room, box.offsetWidth + 1)}px`;
      const at = label.getBoundingClientRect();
      const spot = tipSpot(m, at, { width: box.offsetWidth, height: box.offsetHeight }, area, side.side);
      if (box.scrollHeight > box.clientHeight) { hide(); return; }
      box.style.left = `${spot.left}px`;
      box.style.top = `${spot.top}px`;
      shown = label;
      shownTop = at.top;
      if (keys || (typeof doc.hasFocus === 'function' && !doc.hasFocus())) kept = setTimeout(hide, TIP_KEPT);
    };
    const later = (label, keys) => {
      if (shown && shown !== label) hide();
      clearTimeout(wait);
      pending = label;
      wait = setTimeout(() => show(label, keys), TIP_WAIT);
    };
    /* A label the pointer moves onto puts away the tip shown; each move on it while its own tip is not shown starts the
       wait again, unless a button of the pointer is held. */
    const pointer = (e) => {
      const label = labelOf(e.target);
      if (label !== under) {
        if (under && (pending || shown) === under) hide();
        under = label;
        fresh = true;
      }
      if (!label || e.type !== 'pointermove') return;
      if (fresh) { fresh = false; hide(); }
      if (shown !== label && !e.buttons) later(label, false);
    };
    const keyup = (e) => {
      if (e.isComposing || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      const label = focusedLabel();
      if (words(label)) later(label, true);
    };
    const room = (yes) => {
      if (!!yes === roomy) return;
      roomy = !!yes;
      for (const r of rows) {
        if (roomy && r.tip) { r.label.dataset.tip = r.tip; r.label.setAttribute('data-tip-on-keys', ''); }
        else { delete r.label.dataset.tip; r.label.removeAttribute('data-tip-on-keys'); }
      }
      if (!roomy) hide();
    };
    const moved = () => { if (shown && shown.getBoundingClientRect().top !== shownTop) hide(); };
    host.addEventListener('pointerover', pointer);
    host.addEventListener('pointermove', pointer);
    host.addEventListener('pointerleave', () => pointer({ target: null, type: 'pointerleave' }));
    host.addEventListener('pointerdown', hide);
    menu.addEventListener('keyup', keyup);
    menu.addEventListener('focusout', hide);
    return { box, room, hide, moved, stop: hide };
  }

  let openMenu = null;
  /* Closes the open place menu, if any, picking nothing. */
  function closePlaceMenu() {
    if (openMenu) openMenu.close();
  }
  /*
   * Opens the menu of `places` under `anchor`, the element it is opened from, `place` checked, in document `doc`, and
   * puts it again whenever it or `card`, the request's card, changes size (menuSpot). The anchor is marked data-open
   * while it is open. Each place is described by its tip, `tips[place]`, which shows beside the menu while there is room
   * for it (placeTips). A click on an item, Enter or Space on it, or on the row under the pointer while the pointer roves
   * the menu (rovePlaceMenu), calls onPick(place) for a place other than the one checked; a click, a turn of the wheel or a right click beside the menu, Esc or Tab picks nothing, the right click
   * showing no menu of its own. Then onClose() is called. The menu also closes, picking nothing, once the focus is
   * somewhere else than in it, as the page's focus moves or its window loses the focus; onClose(true) is then called, the
   * focus left where it went. A mouse button pressed anywhere on the menu or beside it moves no focus, so the focus
   * stays on the item it was on, and only the keys move it. Keys reach the page's window, and so VS Code, as from the
   * panel's menu, but for those that move in it; none answers the request. `el(tag, cls, text)` makes its elements.
   */
  function openPlaceMenu({ doc, el, anchor, card, places, place, tips, onPick, onClose }) {
    closePlaceMenu();
    const view = doc.defaultView || { innerWidth: 800, innerHeight: 600 };
    const cover = el('div', 'cc-place-cover');
    const menu = el('div', 'cc-place-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Where this is saved');
    const rows = menuPlaces(places, place, tips).map((p) => {
      const b = el('button', 'cc-place-item');
      b.type = 'button';
      b.tabIndex = -1;
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', p.checked ? 'true' : 'false');
      if (p.tip) b.setAttribute('aria-description', p.tip);
      b.dataset.place = p.place;
      const label = el('span', 'cc-place-label', p.label);
      b.append(el('span', `cc-place-check${p.checked ? ' codicon codicon-check' : ''}`), label);
      return { button: b, label, tip: p.tip };
    });
    const items = rows.map((r) => r.button);
    menu.append(...items);
    const rove = rovePlaceMenu(menu, items);
    cover.append(menu);
    const tip = placeTips({ doc, el, view, menu, host: cover, rows });
    let done = false;
    let watch = null;
    const left = () => { tip.hide(); if (!menu.contains(doc.activeElement)) close('', true); };
    /* The focus moving in the page, and the window losing it, are watched while the menu is open; either puts a place's
       tip away. */
    const watchFocus = (how) => {
      for (const [on, type] of [[doc, 'focusin'], [view, 'blur']]) if (typeof on[how] === 'function') on[how](type, left);
    };
    const close = (picked, away) => {
      if (done) return;
      done = true;
      tip.stop();
      if (watch) watch.disconnect();
      watchFocus('removeEventListener');
      if (openMenu && openMenu.menu === menu) openMenu = null;
      cover.remove();
      if (typeof anchor.removeAttribute === 'function') anchor.removeAttribute('data-open');
      if (picked && picked !== place && typeof onPick === 'function') onPick(picked);
      if (typeof onClose === 'function') onClose(!!away);
    };
    /* A press of any button, on the menu as beside it, leaves the focus where it is; a click still picks. */
    cover.addEventListener('mousedown', (e) => { e.preventDefault(); });
    cover.addEventListener('click', (e) => { if (e.target === cover) close(''); });
    cover.addEventListener('wheel', (e) => { if (e.target === cover) close(''); }, { passive: true });
    cover.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target === cover) close(''); });
    menu.addEventListener('click', (e) => {
      const b = e.target && typeof e.target.closest === 'function' ? e.target.closest('button.cc-place-item') : null;
      if (b) { e.stopPropagation(); close(b.dataset.place); }
    });
    /* Keys go on to the page's window, and so to VS Code, as from the panel's menu, save Up, Down, Home and End
       without a modifier, which move in the menu and go no further. Esc and Tab close it, and they and any other key
       without Ctrl, Meta or Alt are marked taken (default prevented), so that the page's own keys, the numbers that
       answer the request and Esc that declines it, skip them; Enter and Space are left to press the item with the
       focus, except that with no modifier, while the pointer roves the menu, they click the row under it in place of
       that item, and are taken too. */
    menu.addEventListener('keydown', (e) => {
      tip.hide();
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(''); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'Enter' || e.key === ' ') && !e.shiftKey) {
        const b = rove.pressed();
        if (b) { e.preventDefault(); b.click(); }
        return;
      }
      const to = e.shiftKey ? -1 : menuStep(rove.from(doc.activeElement), e.key, items.length);
      if (to >= 0) { e.preventDefault(); e.stopPropagation(); items[to].focus(); rove.keys(); return; }
      if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
    });
    doc.body.append(cover);
    anchor.setAttribute('data-open', '');
    const checked = items.find((b) => b.getAttribute('aria-checked') === 'true');
    /* The menu's size as whole pixels, and the middle of its checked row from its top, as the panel reads them; the
       places' tips while the menu where it is put leaves room for one. */
    const put = () => {
      if (done) return;
      const box = menu.getBoundingClientRect();
      const size = { width: menu.offsetWidth || box.width, height: menu.offsetHeight || box.height };
      const mid = checked ? (Number(checked.offsetTop) || 0) + (Number(checked.offsetHeight) || 0) / 2 : 0;
      const cardLeft = card && typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect().left : undefined;
      const area = { width: view.innerWidth, height: view.innerHeight };
      const spot = menuSpot(anchor.getBoundingClientRect(), size, area, mid, cardLeft);
      menu.style.left = `${spot.left}px`;
      menu.style.top = `${spot.top}px`;
      tip.room(tipFits(spot.left, size.width, area));
      tip.moved();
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
  /* What the card has lit while it is its box for other words rather than one of the three answers. */
  const REASON = 'reason';
  /* The answer among `buttons` the card lights: the one whose decision is `focused`, the one the focus was last on,
     while it is shown; none while that is the box for other words (REASON); else No once all of the change was
     rejected (`noYes`); else the first one shown; null for none. One just pressed, and so disabled until the request
     is settled, stays lit. */
  function litAnswer(buttons, focused, noYes) {
    if (focused === REASON) return null;
    const list = (Array.isArray(buttons) ? buttons : []).filter((b) => !!b && !!b.dataset && !!b.dataset.decision && !b.hidden);
    return (focused && list.find((b) => b.dataset.decision === focused)) || (noYes && list.find((b) => b.dataset.decision === 'deny')) || list[0] || null;
  }
  /* What the card has lit, `lit`, once the focus leaves its box for other words, which holds `words`: the box stays
     lit while it holds words or while the focus goes to elsewhere on the card (`onCard`); an empty box left for
     anywhere else gives the light back to the card's first answer (''). */
  function litOnLeaving(lit, words, onCard) {
    return lit === REASON && !onCard && !String(words == null ? '' : words).trim() ? '' : lit;
  }
  /* The decision Enter from the empty message box, or with the focus nowhere, gives a request whose card lights `lit`
     among `buttons`: with the box for other words lit and open (`reasonOpen`), a denial, which carries its words;
     else the highlighted answer's; '' for none. */
  function enterDecision(buttons, lit, reasonOpen) {
    if (lit === REASON) return reasonOpen ? 'deny' : '';
    const b = highlighted(buttons);
    return b ? b.dataset.decision : '';
  }
  /* The message box's text `text` once Esc in the box for other words, declining the request, leaves it the box's
     `words`: on a line of their own after what it held, or alone when it held nothing. */
  function escapeWords(text, words) {
    const w = String(words == null ? '' : words).trim();
    const t = String(text == null ? '' : text);
    if (!w) return t;
    return t.trim() ? `${t}\n${w}` : w;
  }
  /* What Esc does with the focus on a waiting card (`onCard`), as the panel's card takes the key: '' leaves it to the
     page, with the focus off the card or in a text field on it, or with Alt held; 'claim' takes it and does nothing,
     while the key is held down (a repeat) or the card is folded to its title; 'decline' declines the request as Esc in
     the box for other words does, on any of its answers as on the card itself. */
  function cardEscape({ onCard = false, inText = false, folded = false, repeat = false, alt = false } = {}) {
    if (!onCard || inText) return '';
    if (repeat) return 'claim';
    if (alt) return '';
    return folded ? 'claim' : 'decline';
  }

  return { cardRows, fileEffect, reviewNote, reviewOf, folderOf, outsideOf, staysInFolders, namesFile, nameOfFile, readCard, folderParts, pathShown, folderWhole, folderShown, paintFolder, fileCard, rejectsAll, keyedButton, signOf, countParts, countLabel, plainGrant, menuPlaces, menuSpot,
    menuStep, openPlaceMenu, closePlaceMenu, entersAnswer, highlighted, litAnswer, litOnLeaving, enterDecision, escapeWords, cardEscape, REASON, MENU_ORDER, MENU_WORDS, tipSide, tipSpot, TIP_WAIT, TIP_KEPT };
}));
