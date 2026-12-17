// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code command running in the foreground has printed so far, in a box joined under its card while it
 * runs, as the Claude Code panel's new look shows it once the command has run long enough to be a task of the
 * program's (the row's `movable`, chat/src/ui/view-model.js). The page asks the host for it ({ type: 'commandOutput',
 * toolId }, chat/src/ui/chat-panel.js), and again EVERY_MS after each answer while the command runs and the page is
 * seen; TRIES failed answers in a row end the asking, as the panel's do. The box shows once something is in it; the
 * card is then marked `cc-live` (and `cc-live-one` while its command takes one row, claude-shell-box.js), which joins
 * the two (claude-row-look.css). The call's result takes the box away, the card showing the output in its own box.
 *
 * What the box shows (linesOf): the output with a terminal's escape sequences taken out and each line from after its
 * last carriage return; when the program sent only its end, that end's first line, which is cut, is dropped and
 * "Showing the end of <size> of output." (sizeOf) follows. Each line is a block of its own, the rows after its first
 * set in under it by the spaces it starts with and two characters more (hangOf), not at all for a line with a tab in it.
 * The box stays scrolled to its end unless it was scrolled up, and each time what it shows changes the page is told
 * (paint's `grew`), so that a log at its end follows the box as it grows, as the panel's does.
 *
 * Its functions but paint and answer have no DOM, so the tests can require it. The pages load it as
 * window.ClaudeLiveBox.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.ClaudeLiveBox = api;
    if (root.addEventListener) root.addEventListener('message', (e) => api.answer(e && e.data));
  }
}(typeof self !== 'undefined' ? self : this, () => {
  /* How long after an answer the page asks again, and how many failed answers in a row end the asking. */
  const EVERY_MS = 1000;
  const TRIES = 3;
  /* The most spaces at its start a line is set in by, before the two characters more. */
  const HANG_MOST = 8;
  /* A terminal's escape sequences: colours and the other CSI sequences, OSC ones (a title, a link), and the
     two-character ones. */
  const ESCAPES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[@-Z\\-_]/g;

  /* The lines of `text`, what the program says the command printed, as the box shows them; `cut` when the program sent
     only the end of it. None for an output with nothing but white space in it. */
  function linesOf(text, cut) {
    let s = typeof text === 'string' ? text : '';
    if (cut) {
      const n = s.indexOf('\n');
      s = n !== -1 && n < s.length - 1 ? s.slice(n + 1) : s.replace(/^\uFFFD+/, '');
    }
    s = s.replace(ESCAPES, '');
    const lines = s.split('\n').map((l) => {
      const a = l.endsWith('\r') ? l.slice(0, -1) : l;
      return a.slice(a.lastIndexOf('\r') + 1);
    });
    const shown = lines.join('\n').trimEnd();
    return shown ? shown.split('\n') : [];
  }

  /* How many characters the rows of `line` after its first are set in by. */
  function hangOf(line) {
    const s = String(line);
    if (s.includes('\t')) return 0;
    return Math.min(s.search(/[^ ]|$/), HANG_MOST) + 2;
  }

  /* `bytes` in the words the panel says how much output there was in: bytes, then KB, MB, GB to one decimal. */
  function sizeOf(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    const short = (x) => x.toFixed(1).replace(/\.0$/, '');
    const kb = n / 1024;
    if (kb < 1) return `${n} bytes`;
    if (Number(kb.toFixed(1)) < 1024) return `${short(kb)}KB`;
    const mb = kb / 1024;
    if (Number(mb.toFixed(1)) < 1024) return `${short(mb)}MB`;
    return `${short(mb / 1024)}GB`;
  }

  /* Whether the row of `item`, a shell call (`shell`), has a box of its output while it runs. */
  const wants = (item, shell) => !!shell && !!item && item.state === 'running' && item.movable === true
    && typeof item.toolId === 'string' && !!item.toolId;

  /* The cards that ask, by their call's id. */
  const asking = new Map();

  function marks(entry) {
    const s = entry.liveBox;
    const shown = !!s && !s.box.hidden;
    entry.el.classList.toggle('cc-live', shown);
    entry.el.classList.toggle('cc-live-one', shown && !!entry.inBox && entry.inBox.classList.contains('one-row'));
  }

  function drop(entry) {
    const s = entry.liveBox;
    if (!s) return;
    clearTimeout(s.timer);
    if (s.onSeen) s.box.ownerDocument.removeEventListener('visibilitychange', s.onSeen);
    s.box.remove();
    entry.liveBox = null;
    if (asking.get(s.toolId) === entry) asking.delete(s.toolId);
    marks(entry);
  }

  function ask(entry) {
    const s = entry.liveBox;
    if (!s || s.waiting) return;
    const doc = s.box.ownerDocument;
    if (!s.box.isConnected) { drop(entry); return; }
    /* A page out of sight asks again once it is seen. */
    if (doc.visibilityState === 'hidden') {
      if (!s.onSeen) {
        s.onSeen = () => {
          if (doc.visibilityState === 'hidden') return;
          doc.removeEventListener('visibilitychange', s.onSeen);
          s.onSeen = null;
          ask(entry);
        };
        doc.addEventListener('visibilitychange', s.onSeen);
      }
      return;
    }
    s.waiting = true;
    s.post({ type: 'commandOutput', toolId: s.toolId });
  }

  function later(entry) {
    const s = entry.liveBox;
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { s.timer = 0; ask(entry); }, EVERY_MS);
  }

  function show(entry, msg) {
    const s = entry.liveBox;
    const lines = linesOf(msg.output, msg.truncated === true);
    /* An answer with nothing in it leaves what an earlier one showed. */
    if (!lines.length) return;
    const key = `${msg.truncated === true ? 1 : 0}${msg.totalBytes}\u0000${lines.join('\n')}`;
    if (s.key === key) return;
    s.key = key;
    const doc = s.box.ownerDocument;
    s.pre.replaceChildren(...lines.map((line, i) => {
      const span = doc.createElement('span');
      const h = hangOf(line);
      if (h !== 2) span.style.setProperty('--hang', `${h}ch`);
      span.textContent = i < lines.length - 1 ? `${line}\n` : line;
      return span;
    }));
    const cut = msg.truncated === true;
    s.note.hidden = !cut;
    s.note.textContent = cut ? `Showing the end of ${sizeOf(msg.totalBytes)} of output.` : '';
    s.box.classList.toggle('cc-live-cut', cut);
    s.box.hidden = false;
    marks(entry);
    if (s.atEnd) s.pre.scrollTop = s.pre.scrollHeight;
    if (typeof s.grew === 'function') s.grew();
  }

  /*
   * The box of the card `entry` (its el, bodyBox and inBox) for `item`, a shell call when `shell`, after the page drew
   * the card; `post` sends the page's messages to the host, `grew` is called once what the box shows has changed. Made,
   * asked for and taken away as the call runs and ends.
   */
  function paint(entry, item, shell, post, grew) {
    const s = entry.liveBox;
    if (!wants(item, shell)) { drop(entry); return; }
    if (s && s.toolId === item.toolId) { marks(entry); return; }
    drop(entry);
    const doc = entry.el.ownerDocument;
    const box = doc.createElement('div');
    box.className = 'cc-live-box';
    box.hidden = true;
    const pre = doc.createElement('pre');
    pre.className = 'cc-live-out';
    pre.tabIndex = 0;
    pre.setAttribute('role', 'group');
    pre.setAttribute('aria-label', 'Command output');
    const note = doc.createElement('div');
    note.className = 'cc-live-note';
    note.hidden = true;
    box.append(pre, note);
    entry.bodyBox.after(box);
    const live = { toolId: item.toolId, box, pre, note, post, grew, fails: 0, timer: 0, waiting: false, atEnd: true, key: '', onSeen: null };
    pre.addEventListener('scroll', () => { live.atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 4; });
    entry.liveBox = live;
    asking.set(item.toolId, entry);
    ask(entry);
  }

  /* The host's answer to the page's asking, { type: 'commandOutput', toolId, output, totalBytes, truncated } or with
     `failed`; true when it was one. */
  function answer(msg) {
    if (!msg || msg.type !== 'commandOutput' || typeof msg.toolId !== 'string') return false;
    const entry = asking.get(msg.toolId);
    const s = entry && entry.liveBox;
    if (!s) return true;
    s.waiting = false;
    if (msg.failed === true || typeof msg.output !== 'string') {
      s.fails += 1;
      if (s.fails < TRIES) later(entry);
      return true;
    }
    s.fails = 0;
    show(entry, msg);
    later(entry);
    return true;
  }

  return { linesOf, hangOf, sizeOf, wants, paint, answer, EVERY_MS, TRIES, HANG_MOST };
}));
