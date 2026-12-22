// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Your message pinned over the top of the log and a long one folded, for test/vscode/chat/run.js on the stand-ins: a
 * Claude Code conversation on the stand-in claude (lib/t3-replies-common.js), an OpenCode one on the fake backend and a
 * Codex one on the stand-in app-server (lib/cx-timeline-rows.js), each opened in a tab in turn and posted a made-up
 * conversation the way the extension posts one (chat/src/ui/view-model.js): six turns of a message, a reply, a
 * command's card with its output (none on the Codex page) and a last reply, the fourth message long enough to fold. A
 * box of yours counts as pinned where the page pins one (chat.js pinPlace(), 0.5px over the pin's place):
 *
 *   PF1 relaid   (Claude Code, OpenCode) the log at its end in Dark Modern, then the theme set to Default High
 *                Contrast, which lays the rows out again with no scroll: the log is still at its end, the pin shows the
 *                last message scrolled out above it, and that message's box is under the pin, not again below it; then,
 *                in that theme, the fifth message's box 2px under the pin's place and the theme set back: the pin shows
 *                the last message scrolled out above it, whose turn is the one under it
 *   PF2 clear    (Claude Code, OpenCode) a command's card brought to the log's top by the browser (scrollIntoView,
 *                start), in the tab and with the tab about 300px wide, where the pin takes two lines; and a reply reached
 *                from the Bookmarks panel's Show in session: each with the message of its turn pinned, its top under the
 *                pin's foot
 *   PF3 fold     (all three) the long message folded, then words past its fold brought into view by the browser
 *                (scrollIntoView, centre, as the Claude Code comparison scrolls to words) and by the page's own Find in
 *                session: each time the message is opened, without scrolling inside its fold, and the words show in the
 *                log, on a Claude Code or OpenCode page clear of the pin; Show less folds it again from its first line,
 *                for good as the log scrolls. VS Code's find box, which a page shows only where its own find is off,
 *                scrolls the log to a match past the fold but neither the fold nor the message's box: the message
 *                stays folded, its fold not scrolled inside
 *   PF4 corners  (all three) with a message pinned, in Dark Modern and Default High Contrast, the log and its rows dyed
 *                magenta: no magenta shows in the strip between the log's top and the pin or past the pin's round
 *                corners inside its box, so no row scrolling under it shows there; none either beside the pin, from
 *                the log's top to the pin's foot across the whole log from its left edge to the scrollbar, as the
 *                Claude Code panel's sticky message has its background across the panel, so that a row wider than the
 *                pin, such as a Codex page's summary card, shows past neither of its sides; and the same with the tab
 *                about 300px wide; in the high contrast theme, where the pin has a frame along its top edge, the frame
 *                is drawn there, as along its other edges. Read in screen pixels where the window is zoomed out
 *                (middlePicture()); a failed check keeps the dyed picture it was read from in <out>/failures
 *   PF5 words    (all three) with a message pinned, its words given less width than its time and its first word take on
 *                one line but more than either: the first word starts the second line, whole, rather than being cut
 *                after a letter or two at the end of the time's line
 *   PF6 room     (all three) with a message pinned, the bottom bar grown until the log shows about 120px above it: no
 *                message is pinned, as the Claude Code panel pins none where the log has no room for it and its turn;
 *                the bar back to its height, the message is pinned again
 *   PF7 box      (all three, where a message is pinned with the log at its end) the conversation with a short last
 *                turn, the log at its end, that turn's message brought by a taller bottom bar to 20px short of where it
 *                takes the pin's place; four lines typed into the message box and then taken out, the page read on every
 *                frame after its layout and before it is drawn: the log, following its end, moves as the box grows and
 *                shrinks, and the pin changes in the same frame as the rows, as the Claude Code panel's sticky message
 *                does: no frame in which the pin moves, shows, hides or changes its message while the log and its rows
 *                have not moved since the frame before
 *
 * The theme is put back, the bookmark taken off and the tabs closed.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const pixels = require(path.join(ROOT, 'test', 'vscode', 'lib', 'pixels.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');
const { widthTo } = require('./editor-room');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const DARK = 'Default Dark Modern';
const HC = 'Default High Contrast';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
/* Words of the long message past its fold: one each for the browser, VS Code's find box and Find in session. */
const PAST = ['cherrywood', 'plumtree', 'quincefield'];
const LONG = Array.from({ length: 30 }, (_, i) => {
  const n = i + 1;
  const word = n === 16 ? ` The ${PAST[0]} line.` : n === 22 ? ` The ${PAST[1]} line.` : n === 28 ? ` The ${PAST[2]} line.` : '';
  return `Line ${n} of the long message about the orchard rows.${word}`;
}).join('\n');
const MESSAGES = ['Look at the first batch of pin notes.', 'Now the second batch of pin notes.', 'And the third batch of pin notes.', LONG,
  'Check the fifth batch of pin notes.', 'Last, the sixth batch of pin notes.'];
/* The last turn's reply opens with more sentences, so that with the log at its end the sixth message's box is well past
   the pin's place in either theme and the pin shows it (PF1). A last turn about as tall as the log's view leaves that box
   just under the place, where the page rightly shows no pin, the sixth message having pushed the fifth's out of sight;
   a reply's time line over its words made each turn taller and brought the box there. */
const OPENING = (i) => `Reading batch ${i + 1}. `.concat('The notes are listed one by one, each with its owner and the day it was written, so that the reader can follow them. '.repeat(i === MESSAGES.length - 1 ? 12 : 3));
const CLOSING = (i) => `Batch ${i + 1} is read: the notes agree with the totals.\n\n\`\`\`\n${Array.from({ length: 8 }, (_, k) => `note ${i + 1}.${k + 1}  owner ${k}  ok`).join('\n')}\n\`\`\``;
const OUTPUT = (i) => Array.from({ length: 24 }, (_, k) => `pin-${i + 1}/note-${String(k + 1).padStart(2, '0')}.txt`).join('\n');
const CARD = (i) => `List the pin ${i + 1} files`;

/* The conversation posted to a page of `engine`; with `short`, one more turn after it, a message of a line and a reply
   of a line, which shows under the pin with the log at its end. */
function viewFor(engine, short) {
  const t0 = Date.now() - 600000;
  const shell = engine === 'claude' ? 'Bash' : engine === 'opencode' ? 'bash' : '';
  const events = [{ type: 'ui.agent', engine }];
  MESSAGES.forEach((text, i) => {
    const at = t0 + i * 30000;
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `pf${i}`, at }, { type: 'text', delta: OPENING(i), at: at + 1000 });
    if (shell) {
      events.push({ type: 'toolCall', id: `pf-call-${i}`, name: shell, input: { command: `ls pin-${i + 1}`, description: CARD(i) }, at: at + 2000 },
        { type: 'toolResult', id: `pf-call-${i}`, content: OUTPUT(i), isError: false, at: at + 3000 });
    }
    events.push({ type: 'text', delta: CLOSING(i), at: at + 4000 }, { type: 'turnEnd', turnId: `pf${i}`, reason: 'endTurn', at: at + 5000 });
  });
  if (short) {
    const at = t0 + MESSAGES.length * 30000;
    events.push({ type: 'userMessage', text: 'One short note to end with.', at }, { type: 'turnStart', turnId: 'pf-short', at },
      { type: 'text', delta: 'Noted.', at: at + 1000 }, { type: 'turnEnd', turnId: 'pf-short', reason: 'endTurn', at: at + 2000 });
  }
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 600000));
}

/* In the page: whether the log is at its end, the pin and what it shows, and the box of yours it should show (the last
   one whose top is past the pin's place), each measured from the log's top; and whether the pointer or the keyboard's
   focus is on the pin (`held`), which keeps it where the log has no room for it (chat.js updatePin). */
function readPin() {
  const log = document.getElementById('log');
  const pin = document.getElementById('pinned');
  const lt = log.getBoundingClientRect().top;
  const place = pin ? parseFloat(getComputedStyle(pin).top) || 0 : 0;
  const boxes = [...log.querySelectorAll(':scope > .msg.user')].filter((m) => m.getClientRects().length).map((m) => {
    const b = (m.querySelector('.user-box') || m).getBoundingClientRect();
    return { id: m.dataset.id || '', words: ((m.querySelector('.bubble') || m).textContent || '').slice(0, 40), top: b.top - lt, bottom: b.bottom - lt };
  });
  const past = boxes.filter((b) => b.top < place - 0.5);
  const p = pin && !pin.hidden ? pin.getBoundingClientRect() : null;
  const c = document.body.classList;
  return {
    theme: c.contains('vscode-high-contrast') ? 'hc' : c.contains('vscode-light') ? 'light' : 'dark',
    atEnd: log.scrollHeight - log.scrollTop - log.clientHeight <= 2, scrollTop: log.scrollTop, place,
    pin: p ? { id: pin.dataset.item || '', words: ((pin.querySelector('.pinned-text') || pin).textContent || '').slice(0, 40), top: p.top - lt, bottom: p.bottom - lt } : null,
    want: past.length ? past[past.length - 1] : null, next: boxes[past.length] || null, boxes,
    held: !!pin && !pin.hidden && pin.matches(':hover, :focus-within'),
  };
}

/* PF7: from now on, until stopPinFrames(), the page read on every frame after its layout and before it is drawn (a 1px
   probe off the page changes its width on each animation frame, and its ResizeObserver, made after the page's own,
   reads the page then, as lib/frame-rows.js reads it): the log's scroll offset, the top of your first message in sight,
   the message box's height and the pin's place, or null while it is hidden. */
function startPinFrames() {
  const st = { on: true, frames: [] };
  window.__pinFrames = st;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;pointer-events:none;';
  document.body.append(probe);
  const log = document.getElementById('log'), pin = document.getElementById('pinned'), box = document.getElementById('input');
  const r2 = (v) => Math.round(v * 100) / 100;
  new ResizeObserver(() => {
    if (!st.on) return;
    const lt = log.getBoundingClientRect().top;
    const first = [...log.querySelectorAll(':scope > .msg.user')].map((m) => (m.querySelector('.user-box') || m).getBoundingClientRect())
      .find((b) => b.bottom > lt);
    const p = pin && !pin.hidden ? pin.getBoundingClientRect() : null;
    st.frames.push({ t: r2(performance.now()), scroll: r2(log.scrollTop), row: first ? r2(first.top - lt) : null, box: box ? r2(box.getBoundingClientRect().height) : 0,
      pin: p ? { top: r2(p.top - lt), bottom: r2(p.bottom - lt), words: ((pin.querySelector('.pinned-text') || pin).textContent || '').slice(0, 30) } : null });
  }).observe(probe);
  let w = 1;
  const tick = () => { if (!st.on) { probe.remove(); return; } w = w === 1 ? 2 : 1; probe.style.width = `${w}px`; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  return true;
}
function stopPinFrames() {
  const st = window.__pinFrames;
  if (!st) return null;
  st.on = false;
  return st.frames;
}
/* Puts `text` in the message box as typing does, so that the page sizes the box. */
function typeBox(text) {
  const box = document.getElementById('input');
  if (!box) return false;
  box.value = text;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
/* The frames of `frames` in which the pin moved, showed or hid while the log and its first row in sight had not moved
   since the frame before. */
function pinLags(frames) {
  const out = [];
  const same = (a, b) => Math.abs(a - b) <= 0.5;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    const still = same(a.scroll, b.scroll) && (a.row === null ? b.row === null : b.row !== null && same(a.row, b.row));
    const moved = !a.pin !== !b.pin || (!!a.pin && !!b.pin && (!same(a.pin.top, b.pin.top) || !same(a.pin.bottom, b.pin.bottom) || a.pin.words !== b.pin.words));
    if (still && moved) out.push({ at: i, before: a, now: b });
  }
  return out;
}

/* Scrolls the log so that your message `k`'s box is `at` px under the log's top. */
function putBox([k, at]) {
  const log = document.getElementById('log');
  const m = [...log.querySelectorAll(':scope > .msg.user')][k];
  if (!m) return false;
  const b = (m.querySelector('.user-box') || m).getBoundingClientRect();
  log.scrollTop += b.top - log.getBoundingClientRect().top - at;
  return true;
}

/* Brings the card of the command with description `words` to the log's top the way the browser does it
   (scrollIntoView, start); its head's top against the log's top. */
function cardToTop(words) {
  const log = document.getElementById('log');
  const card = [...log.querySelectorAll('.tool')].find((e) => (e.textContent || '').includes(words));
  if (!card) return null;
  const head = card.querySelector('.tool-head') || card;
  head.scrollIntoView({ block: 'start' });
  return true;
}
function cardTop(words) {
  const log = document.getElementById('log');
  const card = [...log.querySelectorAll('.tool')].find((e) => (e.textContent || '').includes(words));
  if (!card) return null;
  const head = card.querySelector('.tool-head') || card;
  return head.getBoundingClientRect().top - log.getBoundingClientRect().top;
}

/* The row of the reply whose words include `words`, against the log's top, and its Bookmark button pressed or not. */
function replyRow(words) {
  const log = document.getElementById('log');
  const row = [...log.children].find((e) => e.classList.contains('reply') && (e.textContent || '').includes(words));
  if (!row) return null;
  const mark = row.querySelector('.reply-mark');
  return { top: row.getBoundingClientRect().top - log.getBoundingClientRect().top, mark: !!mark, on: !!mark && mark.classList.contains('on') };
}
function pressMark(words) {
  const row = [...document.getElementById('log').children].find((e) => e.classList.contains('reply') && (e.textContent || '').includes(words));
  const mark = row && row.querySelector('.reply-mark');
  if (mark) mark.click();
  return !!mark;
}

/* The long message: folded or not, its fold's scroll, and where word `w` is drawn against the log, the log's part
   above the bottom bar and the box's own view. */
function readFold(w) {
  const log = document.getElementById('log');
  const m = [...log.querySelectorAll(':scope > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith('Line 1 of the long'));
  if (!m) return null;
  const clip = m.querySelector('.fold-clip'), box = m.querySelector('.user-box'), less = m.querySelector('.fold-less');
  const l = log.getBoundingClientRect(), b = box.getBoundingClientRect(), c = clip.getBoundingClientRect();
  const bottom = document.getElementById('bottom');
  const floor = bottom ? Math.min(l.bottom, bottom.getBoundingClientRect().top) : l.bottom;
  let word = null;
  const walk = document.createTreeWalker(m, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const i = n.nodeValue.indexOf(w);
    if (i < 0) continue;
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + w.length);
    const x = r.getBoundingClientRect();
    word = { top: x.top - l.top, bottom: x.bottom - l.top };
    break;
  }
  const pin = document.getElementById('pinned');
  const p = pin && !pin.hidden ? pin.getBoundingClientRect() : null;
  return {
    folded: clip.classList.contains('folded'), opened: !!less && !less.hidden, clipScroll: clip.scrollTop,
    word, box: { top: Math.max(b.top, c.top) - l.top, bottom: Math.min(b.bottom, clip.classList.contains('folded') ? c.bottom : b.bottom) - l.top },
    view: { top: 0, bottom: floor - l.top }, pin: p ? { top: p.top - l.top, bottom: p.bottom - l.top } : null,
  };
}
/* Brings the element that holds word `w` of the long message into view the way the browser does it (scrollIntoView,
   centre). */
function wordToCentre(w) {
  const walk = document.createTreeWalker(document.getElementById('log'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.nodeValue.includes(w) || !n.parentElement) continue;
    n.parentElement.scrollIntoView({ block: 'center' });
    return true;
  }
  return false;
}
function foldBack() {
  const m = [...document.querySelectorAll('#log > .msg.user')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith('Line 1 of the long'));
  const less = m && m.querySelector('.fold-less');
  if (less && !less.hidden) less.click();
  return !!m;
}
const toEnd = () => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; return true; };
/* From now on, for the next `ms`: each scroll event in the page (when, on what, its scroll offset) and the log's
   scroll offset on each animation frame, for a check's detail. */
function recordScrolls(ms) {
  const t0 = performance.now();
  const seen = { events: [], frames: [] };
  window.__pfSeen = seen;
  const name = (e) => (e === document ? 'document' : e.id ? `#${e.id}` : typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).join('.')}` : e.tagName);
  if (!window.__pfHeard) {
    window.__pfHeard = true;
    document.addEventListener('scroll', (e) => { const w = window.__pfSeen; if (w && w.events.length < 60) w.events.push([Math.round(performance.now() - w.t0), name(e.target), Math.round(e.target.scrollTop || 0)]); }, true);
  }
  seen.t0 = t0;
  const log = document.getElementById('log');
  const tick = () => { if (performance.now() - t0 > ms || seen.frames.length > 90) return; seen.frames.push([Math.round(performance.now() - t0), Math.round(log.scrollTop)]); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  return true;
}
const recorded = () => { const w = window.__pfSeen || {}; const f = w.frames || []; return { events: w.events || [], frames: f.filter((x, i) => i === 0 || x[1] !== f[i - 1][1]) }; };
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));

/* PF5: sets the pinned words' width to `width`, which the caller picks between the widths of the time (with the room
   after it) and of the first word and their sum, or with no `width` only reads those widths; then gives where the first
   word is drawn: in how many pieces, and how far under the top of the words. With `width` null the words get their
   width back. */
function pinWords(width) {
  const pin = document.getElementById('pinned');
  const words = pin && !pin.hidden ? pin.querySelector('.pinned-text') : null;
  if (!words || !words.firstChild) return null;
  if (width === null) { words.style.flex = ''; words.style.width = ''; return true; }
  const text = words.firstChild.nodeValue || '';
  const r = document.createRange();
  r.setStart(words.firstChild, 0);
  r.setEnd(words.firstChild, text.search(/\s|$/));
  const before = getComputedStyle(words, '::before');
  const probe = document.createElement('span');
  probe.style.cssText = `position: absolute; visibility: hidden; white-space: pre; font: ${before.fontStyle} ${before.fontWeight} ${before.fontSize} ${before.fontFamily}`;
  probe.textContent = words.dataset.time || '';
  document.body.append(probe);
  const time = probe.getBoundingClientRect().width + (parseFloat(before.marginRight) || 0);
  probe.remove();
  if (width !== undefined) { words.style.flex = 'none'; words.style.width = `${width}px`; }
  const pieces = [...r.getClientRects()].filter((x) => x.width > 0);
  return { time: words.dataset.time || '', timeWidth: time, word: r.toString(), wordWidth: r.getBoundingClientRect().width, width: words.getBoundingClientRect().width,
    pieces: pieces.length, wordTop: pieces.length ? pieces[0].top - words.getBoundingClientRect().top : null, line: parseFloat(getComputedStyle(words).lineHeight) || 0 };
}
/* PF6: the room the log shows above the bottom bar, after a block `grow` px tall is put at the top of the bar (0 takes
   it away). */
function growBar(grow) {
  const bottom = document.getElementById('bottom');
  let s = document.getElementById('pf-grow');
  if (grow > 0 && !s) { s = document.createElement('div'); s.id = 'pf-grow'; bottom.prepend(s); }
  if (s) { if (grow > 0) s.style.height = `${grow}px`; else s.remove(); }
  const l = document.getElementById('log').getBoundingClientRect();
  return Math.min(l.bottom, bottom.getBoundingClientRect().top) - l.top;
}

/* The rectangles PF4 reads against the top left of #middle, the pin's corner radii, the log's edges and its scrollbar's
   width, and the pin's top edge: its width and colour. */
function cornerParts() {
  const mid = document.getElementById('middle'), log = document.getElementById('log'), pin = document.getElementById('pinned');
  if (!mid || !pin || pin.hidden) return null;
  const m = mid.getBoundingClientRect(), p = pin.getBoundingClientRect(), l = log.getBoundingClientRect();
  const s = getComputedStyle(pin);
  return { middle: { width: m.width, height: m.height }, logTop: l.top - m.top, logLeft: l.left - m.left, logRight: l.right - m.left, sb: log.offsetWidth - log.clientWidth,
    pin: { left: p.left - m.left, top: p.top - m.top, right: p.right - m.left, bottom: p.bottom - m.top },
    radii: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((x) => parseFloat(x) || 0),
    topEdge: { width: parseFloat(s.borderTopWidth) || 0, color: s.borderTopColor } };
}
function dye(on) {
  let s = document.getElementById('pf-dye');
  if (on && !s) {
    s = document.createElement('style');
    s.id = 'pf-dye';
    s.textContent = '#log, #log * { background: rgb(255, 0, 255) !important; color: rgb(255, 0, 255) !important; border-color: rgb(255, 0, 255) !important; }';
    document.head.append(s);
  }
  if (!on && s) s.remove();
  return true;
}
/* The colour at pixel (x, y) of decoded picture `img`, [r, g, b], or null outside it. */
function dot(img, x, y) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null;
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}
/* A picture of #middle as PF4 reads it: at(x, y), the colour drawn at point (x, y) of #middle, in its page's pixels from
   its top left (null outside the picture); `scale`, the picture's pixels to a page pixel; `px`, a screen pixel in page
   pixels (lib/screen-px.js); and the PNG. In a window zoomed out, where a screen pixel is more than a page pixel, a
   picture of an element is taken from its place in page pixels read as screen pixels, which is somewhere else: #middle's
   picture then shows the log well under the pin, all of it dyed. There the picture is of the whole window, which has the
   window's screen pixels from its top left (as lib/claude-mode-line-hc-focus.js grab() reads one), and a point of
   #middle is at its box in the window's page pixels, over a screen pixel. Elsewhere it is #middle's own picture. */
async function middlePicture(page, chat, width) {
  const px = await SP.screenPx(chat);
  if (px > 1) {
    const box = await chat.locator('#middle').boundingBox().catch(() => null);
    const png = box ? await page.screenshot({ animations: 'disabled' }).catch(() => null) : null;
    if (!png) return null;
    const img = pixels.decode(png);
    return { png, scale: 1 / px, px, at: (x, y) => dot(img, Math.floor((box.x + x) / px), Math.floor((box.y + y) / px)) };
  }
  const png = await chat.locator('#middle').screenshot({ scale: 'css', animations: 'disabled' }).catch(() => null);
  if (!png) return null;
  const img = pixels.decode(png);
  const k = img.width / width;
  return { png, scale: k, px, at: (x, y) => dot(img, Math.floor(x * k), Math.floor(y * k)) };
}
/* Counts the magenta pixels of picture `pic` of #middle (middlePicture()) in the strip above the pin and outside its
   round corners within its box; with `beside`, also those beside the pin from the log's top to the pin's foot, across
   the log from its left edge to the scrollbar, outside the pin's round box; and counts how many of the pixels along the
   middle of the pin's top edge, between its round corners, are in the colour `edge` ([r, g, b]) when it is given.
   The slack round an edge is a pixel, or a screen pixel where that is more: in a window zoomed out an edge is drawn on
   the nearest whole screen pixel, so the pin's frame can be on the screen row under its box's top; and the scrollbar,
   whose width the page gives as the difference of two lengths each rounded to a whole page pixel (offsetWidth less
   clientWidth), can start up to a page pixel and a screen pixel left of where that puts it, its track showing the
   log's own background, which is dyed too. */
function magentaAround(pic, parts, { beside = false, edge = null } = {}) {
  const magenta = (x, y) => {
    const c = pic.at(x, y);
    if (!c) return false;
    const [r, g, b] = c;
    return r > 150 && b > 150 && g < 110 && Math.abs(r - b) < 60;
  };
  const px = pic.px > 1 ? pic.px : 1;
  const { pin, radii } = parts;
  const strip = [], corners = [];
  for (let y = Math.ceil(parts.logTop) + 0.5; y < pin.top - 0.5; y += 1) {
    for (let x = Math.ceil(pin.left) + 0.5; x < pin.right - 0.5; x += 1) if (magenta(x, y)) strip.push([x, y]);
  }
  /* Each corner: the pixels inside the box more than that slack outside its arc. */
  const spots = [[pin.left, pin.top, 1, 1, radii[0]], [pin.right, pin.top, -1, 1, radii[1]], [pin.right, pin.bottom, -1, -1, radii[2]], [pin.left, pin.bottom, 1, -1, radii[3]]];
  for (const [cx0, cy0, dx, dy, r] of spots) {
    if (r < 2) continue;
    const ox = cx0 + dx * r, oy = cy0 + dy * r;
    for (let i = 0.5; i < r; i += 1) {
      for (let j = 0.5; j < r; j += 1) {
        const x = cx0 + dx * i, y = cy0 + dy * j;
        if (Math.hypot(x - ox, y - oy) > r + px && magenta(x, y)) corners.push([Math.round(x), Math.round(y)]);
      }
    }
  }
  const side = [];
  if (beside) {
    const r = Math.max(...radii);
    /* Whether a point is inside the pin's box with its round corners, or within that slack of its edge. */
    const inPin = (x, y) => {
      if (x < pin.left - px || x > pin.right + px || y < pin.top - px || y > pin.bottom + px) return false;
      const cx = Math.min(Math.max(x, pin.left + r), pin.right - r), cy = Math.min(Math.max(y, pin.top + r), pin.bottom - r);
      return Math.hypot(x - cx, y - cy) <= r + px;
    };
    const end = parts.logRight - parts.sb - (px > 1 ? 1 + px : 0.5);
    for (let y = Math.ceil(parts.logTop) + 0.5; y < pin.bottom - 0.5; y += 1) {
      for (let x = Math.ceil(parts.logLeft) + 0.5; x < end; x += 1) {
        if (y < pin.top - 0.5 && x > pin.left && x < pin.right) continue;
        if (!inPin(x, y) && magenta(x, y)) side.push([x, y]);
      }
    }
  }
  let edgeIn = null, edgeOf = 0;
  if (edge) {
    edgeIn = 0;
    /* The row under the box's top, and in a window zoomed out the screen row under that one as well. */
    const rows = px > 1 ? [pin.top + 0.5, pin.top + px] : [pin.top + 0.5];
    const near = (x) => rows.some((y) => {
      const c = pic.at(x, y);
      return !!c && Math.abs(c[0] - edge[0]) < 60 && Math.abs(c[1] - edge[1]) < 60 && Math.abs(c[2] - edge[2]) < 60;
    });
    for (let x = pin.left + radii[0] + 2.5; x < pin.right - radii[1] - 2.5; x += 1) { edgeOf++; if (near(x)) edgeIn++; }
  }
  return { strip: strip.length, corners: corners.length, beside: side.length, edgeIn, edgeOf, at: [...strip.slice(0, 3), ...corners.slice(0, 3), ...side.slice(0, 3)], scale: pic.scale, px: pic.px };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

  const pages = [
    { engine: 'claude', agent: 'Claude Code', pinned: true,
      open: async () => { const c = await t3.open(t, 'pin-fold'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode', pinned: true,
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
    { engine: 'codex', agent: 'Codex', pinned: false,
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        const got = await cx.codexPage(t, {}, 'Pin and fold stand-in');
        const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
        return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
      } },
  ];

  try {
    for (const p of pages) {
      await single();
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `pin and fold: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        let chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `pin and fold: the ${p.agent} conversation's page`, opened.id)) continue;
        const again = async () => { chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id) || chat; return chat; };
        const at = (what) => `pin and fold, ${p.agent} page: ${what}`;
        const settle = async () => { await chat.evaluate(frames).catch(() => {}); await sleep(300); await chat.evaluate(frames).catch(() => {}); };
        const inTheme = async (name, tag) => {
          await theme(name);
          const ok = await until(() => chat.evaluate((want) => document.body.classList.contains(want) || null, tag === 'hc' ? 'vscode-high-contrast' : 'vscode-dark').catch(() => null), 15000, 200);
          check(!!ok, at(`the page takes ${name}`), ok);
          await settle();
          await sleep(400);
        };
        /* Moves the pointer off the page, so that no row shows its hover state: first onto the bottom bar's corner, then
           off the window's tab. Not a hover over the log: one there scrolls the log to the point it is given, as
           Playwright brings that point into view. Going over the bar first leaves the page's last pointer place there,
           never on the pin: a page the pointer leaves at a single move can keep its last hover, which keeps the pin
           where the log has no room for it (chat.js updatePin, PF6). */
        const away = async () => {
          const bar = await chat.locator('#bottom').boundingBox().catch(() => null);
          if (bar) await page.mouse.move(bar.x + 2, bar.y + bar.height - 2).catch(() => {});
          await page.mouse.move(2, 2).catch(() => {});
        };
        await inTheme(DARK, 'dark');
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
        const drawn = await until(() => chat.evaluate((n) => document.querySelectorAll('#log > .msg.user').length >= n || null, MESSAGES.length).catch(() => null), 15000, 200);
        if (!check(!!drawn, at('the made-up conversation is drawn, six messages of yours'), drawn)) continue;
        await settle();
        const read = () => chat.evaluate(readPin).catch(() => null);
        const shows = (r) => !!r && !!r.pin && !!r.want && r.pin.id === r.want.id && r.want.bottom <= r.pin.bottom + 0.5;
        /* As shows(), or no pin where the next message is close enough under the pin's place to have pushed it out of
           sight (within PUSHED of it, which is more than a two-line pin and the room under it). */
        const PUSHED = 90;
        const placed = (r) => shows(r) || (!!r && !r.pin && (!r.want || (!!r.next && r.next.top < r.place + PUSHED)));

        if (p.pinned) {
          // PF1. Laid out again with no scroll.
          await chat.evaluate(toEnd);
          await settle();
          const end0 = await read();
          check(!!end0 && end0.atEnd && shows(end0), at('at the log\'s end in Dark Modern, the last message scrolled out above is pinned'), end0);
          await inTheme(HC, 'hc');
          const end1 = await read();
          console.log(`  note  ${at('High Contrast at the end')}: scrollTop ${end0 && end0.scrollTop} -> ${end1 && end1.scrollTop}, pin ${end1 && end1.pin && end1.pin.words}`);
          check(!!end1 && end1.atEnd, at('the theme set to High Contrast, a log at its end stays at its end'), end1);
          check(shows(end1), at('and the pin shows the last message scrolled out above it, whose box is under the pin and not again below it'), end1);
          await away();
          if (p.engine === 'claude') {
            await shot('pin-fold-01-claude-hc-end', { features: ['pin and fold'], part: EDITOR,
              expect: 'A Claude Code chat tab in the Default High Contrast theme, scrolled to its end: at the top of the log the pinned copy of "Last, the sixth batch of pin notes." with its time, and under it the rest of that last turn: the card "List the pin 6 files" or its output, then "Batch 6 is read: the notes agree with the totals." and a code block of notes 6.1 to 6.8, the message box at the bottom. Not: a pinned message whose turn is not the one under it, or the same message again in the log just under the pin.' });
          } else {
            await shot('pin-fold-03-opencode-hc-end', { features: ['pin and fold'], part: EDITOR,
              expect: 'An OpenCode chat tab in the Default High Contrast theme, scrolled to its end: at the top of the log the pinned copy of "Last, the sixth batch of pin notes." and under it the rest of that last turn, ending with "Batch 6 is read: the notes agree with the totals." and a code block of notes 6.1 to 6.8 above the message box. Not: a pinned message whose turn is not the one under it, or the same message again just under the pin.' });
          }
          /* The fifth message 1.5px under the pin's place: not pinned yet, and close enough to have pushed the fourth's pin
             out of sight. A theme whose rows above it are shorter moves it past the place, where it is pinned. */
          await chat.evaluate(putBox, [4, (end1 && end1.place || 10) + 1.5]);
          await settle();
          const mid0 = await read();
          check(!!mid0 && !mid0.atEnd && placed(mid0), at('in High Contrast, the fifth message 1.5px under the pin\'s place, the pin is where the page puts it'), mid0);
          await inTheme(DARK, 'dark');
          const mid1 = await read();
          const fifth = (r) => r && r.boxes[4] ? Math.round(r.boxes[4].top * 10) / 10 : null;
          console.log(`  note  ${at('back to Dark Modern scrolled up')}: the fifth message's box ${fifth(mid0)} -> ${fifth(mid1)}px, pin ${mid1 && mid1.pin ? mid1.pin.words : 'none'}`);
          check(placed(mid1), at('the theme set back with the log scrolled up, the pin shows the last message scrolled out above it, whose turn is under it, or none where the next message has pushed it out'), mid1);

          // PF2. Brought into view clear of the pin.
          const clear = async (where) => {
            const ok = await chat.evaluate(cardToTop, CARD(2)).catch(() => null);
            await settle();
            const r = await read(), top = await chat.evaluate(cardTop, CARD(2)).catch(() => null);
            check(!!ok && !!r && !!r.pin && typeof top === 'number' && top >= r.pin.bottom - 0.5,
              at(`${where}: the card "${CARD(2)}" brought to the log's top by the browser lands with its head under the pin's foot`), { top, pin: r && r.pin, want: r && r.want });
            return r;
          };
          await clear('in the tab');
          if (p.engine === 'claude') {
            await away();
            await shot('pin-fold-02-claude-card-clear', { features: ['pin and fold'], part: EDITOR,
              expect: 'A Claude Code chat tab in Dark Modern: at the top of the log the pinned copy of "And the third batch of pin notes." and, just below it without touching it, the head of the card "List the pin 3 files" with its output under it. Not: the card\'s head under the pinned message, half of it cut.' });
          }
          const narrow = await widthTo(t, () => again(), 300);
          console.log(`  note  ${at('about 300px')}: the page ${narrow.width}px wide`);
          if (check(Math.abs(narrow.width - 300) < 40, at('the tab laid out about 300px wide'), narrow)) {
            const r = await clear('about 300px wide');
            check(!!r && !!r.pin && r.pin.bottom - r.pin.top > 40, at('about 300px wide the pin takes two lines'), r && r.pin);
          }
          await single();
          await again();
          await settle();
          const marked = await chat.evaluate(pressMark, 'Batch 2 is read').catch(() => false);
          if (check(!!marked, at('the reply of the second turn is bookmarked with its Bookmark button'), marked)) {
            await chat.evaluate(toEnd);
            await settle();
            await chat.click('#headMarks', { timeout: 5000 }).catch(() => {});
            const row = await until(async () => ((await chat.locator('.marks-row').count()) > 0) || null, 8000, 200);
            if (check(!!row, at('the Bookmarks panel lists it'), row)) {
              await chat.locator('.marks-row').first().click({ timeout: 5000 }).catch(() => {});
              const link = await until(async () => ((await chat.locator('.marks-link').count()) > 0) || null, 5000, 200);
              if (check(!!link, at('and shows it with Show in session'), link)) {
                await chat.locator('.marks-link').first().click({ timeout: 5000 }).catch(() => {});
                await sleep(1600);
                const r = await read(), reply = await chat.evaluate(replyRow, 'Batch 2 is read').catch(() => null);
                check(!!r && !!r.pin && !!reply && reply.top >= r.pin.bottom - 0.5,
                  at('Show in session puts the reply with its top under the pin\'s foot, the message of its turn pinned'), { reply, pin: r && r.pin, want: r && r.want });
              }
              await chat.click('.marks-close', { timeout: 5000 }).catch(() => {});
            }
            await chat.evaluate(pressMark, 'Batch 2 is read').catch(() => false);
            /* The panel gone, the log is wider and its rows lay out again: the checks after this wait until the log has
               stopped moving, with three readings 200ms apart the same. */
            let last = null, same = 0;
            await until(async () => {
              const now = await chat.evaluate(() => document.getElementById('log').scrollTop).catch(() => null);
              same = now !== null && now === last ? same + 1 : 0;
              last = now;
              return same >= 2 || null;
            }, 5000, 200);
          }
        }

        // PF3. Words past the fold.
        const fold = (w) => chat.evaluate(readFold, w).catch(() => null);
        const wordShows = (f) => !!f && !!f.word && f.word.top >= f.box.top - 0.5 && f.word.bottom <= f.box.bottom + 0.5
          && f.word.top >= (p.pinned && f.pin ? f.pin.bottom - 0.5 : f.view.top) && f.word.bottom <= f.view.bottom + 0.5;
        const opensTo = (f) => !!f && !f.folded && f.opened && f.clipScroll === 0;
        const f0 = await fold(PAST[0]);
        if (check(!!f0 && f0.folded && !f0.opened, at('the long message is folded'), f0)) {
          await chat.evaluate(recordScrolls, 1500);
          await chat.evaluate(wordToCentre, PAST[0]);
          await settle();
          await sleep(1200);
          const f1 = await fold(PAST[0]);
          const r1 = await chat.evaluate(recorded).catch(() => null);
          check(opensTo(f1), at(`"${PAST[0]}", past the fold, brought into view by the browser: the message is opened and its fold is not scrolled inside`), { ...f1, scrolls: r1 });
          check(wordShows(f1), at(`and "${PAST[0]}" shows in the log`), { ...f1, scrolls: r1 });
          await chat.evaluate(foldBack);
          await settle();

          await chat.evaluate(toEnd);
          await settle();
          await call('await vscode.commands.executeCommand("editor.action.webvieweditor.showFind"); return true;').catch(() => {});
          await sleep(600);
          await chat.evaluate(recordScrolls, 3000);
          await page.keyboard.type(PAST[1]);
          await sleep(300);
          await page.keyboard.press('Enter');
          await sleep(800);
          await settle();
          const f2 = await fold(PAST[1]);
          const r2 = await chat.evaluate(recorded).catch(() => null);
          console.log(`  note  ${at(`"${PAST[1]}" found with VS Code's find box`)}: ${f2 && f2.folded ? 'the message stays folded' : 'the message is opened'}, the word ${f2 && wordShows(f2) ? 'in sight' : 'out of sight'}`);
          check(!!f2 && f2.clipScroll === 0 && (f2.folded || opensTo(f2)), at(`"${PAST[1]}" found with VS Code's find box: the message's fold is not scrolled inside`), { ...f2, scrolls: r2 });
          await call('await vscode.commands.executeCommand("editor.action.webvieweditor.hideFind"); return true;').catch(() => {});
          await chat.evaluate(foldBack);
          await settle();

          await chat.evaluate(toEnd);
          await settle();
          /* A click on the log beside the rows, clear of the pin, whose strip reaches the log's edges: one on it would
             go to its message and leave the pointer on it. */
          const spot = await chat.evaluate(() => {
            const l = document.getElementById('log').getBoundingClientRect(), p = document.getElementById('pinned');
            return { x: 4, y: p && !p.hidden ? Math.ceil(p.getBoundingClientRect().bottom - l.top) + 30 : 24 };
          }).catch(() => ({ x: 4, y: 24 }));
          await chat.click('#log', { position: spot, timeout: 5000 }).catch(() => {});
          await page.keyboard.press(FIND_KEY);
          const bar = await until(() => chat.evaluate(() => { const b = document.getElementById('claudeFind'); return (b && !b.hidden) || null; }).catch(() => null), 5000, 200);
          if (check(!!bar, at('Ctrl+F opens Find in session'), bar)) {
            await page.keyboard.type(PAST[2]);
            const f3 = await until(async () => { const f = await fold(PAST[2]); return f && opensTo(f) && wordShows(f) ? f : null; }, 5000, 200) || await fold(PAST[2]);
            check(opensTo(f3), at(`"${PAST[2]}" found with Find in session: the message is opened and its fold is not scrolled inside`), f3);
            check(wordShows(f3), at(`and "${PAST[2]}" shows in the log`), f3);
            if (p.engine === 'opencode') {
              await shot('pin-fold-04-opencode-find-open', { features: ['pin and fold'], part: EDITOR,
                expect: `An OpenCode chat tab in Dark Modern with the find bar at its top holding "${PAST[2]}" and "1 of 1": your long message "Line 1 of the long message…" is opened (Show less at its foot), its line 28 "${PAST[2]}" lit as the match and in sight in the log, not under the pinned message at the top. Not: the message still folded with Show more, or its box showing its middle lines with its first line cut at the top.` });
            } else if (p.engine === 'codex') {
              await shot('pin-fold-05-codex-find-open', { features: ['pin and fold'], part: EDITOR,
                expect: `A Codex chat tab in Dark Modern with the find bar at its top holding "${PAST[2]}": your long message "Line 1 of the long message…" opened, its line 28 "${PAST[2]}" lit as the match and in sight. Not: the message still folded, or its box showing its middle lines with its first line cut at the top.` });
            }
            await page.keyboard.press('Escape');
          }
          /* With the message opened and its box scrolled to the match, Show less folds it again, and it stays folded,
             without scrolling inside its fold, when the log scrolls afterwards. */
          await chat.evaluate(foldBack);
          await settle();
          const b0 = await fold(PAST[0]);
          await chat.evaluate(() => { document.getElementById('log').scrollTop -= 40; return true; });
          await settle();
          const b1 = await fold(PAST[0]);
          check(!!b0 && b0.folded && b0.clipScroll === 0 && !!b1 && b1.folded && b1.clipScroll === 0,
            at('Show less on the opened message, scrolled in its box, folds it from its first line, and it stays folded as the log scrolls'), { now: b0, scrolled: b1 });
        }

        // PF4. Nothing under the pin shows past its corners or above it.
        for (const [name, tag] of [[DARK, 'dark'], [HC, 'hc']]) {
          await inTheme(name, tag);
          await chat.evaluate(putBox, [2, 140]);
          await settle();
          await away();
          const parts = await until(() => chat.evaluate(cornerParts).catch(() => null), 5000, 200);
          if (!check(!!parts, at(`${tag}: a message is pinned over the second turn`), parts || await read())) continue;
          if (tag === 'dark' && p.engine === 'codex') {
            await shot('pin-fold-06-codex-pinned', { features: ['pin and fold'], part: EDITOR,
              expect: 'A Codex chat tab in Dark Modern: at the top of the log the pinned copy of "Now the second batch of pin notes." in its rounded box with the green bar at its left, the rows of that turn passing under it. Over the strip between the header and the pinned box and past its four round corners only the page\'s background shows. Not: bits of the rows under it showing above it or at its corners.' });
          }
          /* Dyed and pictured at the tab's width, and about 300px wide too. */
          const own = p.engine !== 'codex';
          for (const wide of [0, 300]) {
            const where = wide ? `${tag}, about ${wide}px wide` : tag;
            if (wide) {
              const narrow = await widthTo(t, () => again(), wide);
              if (!check(Math.abs(narrow.width - wide) < 40, at(`${where}: the tab laid out that wide`), narrow)) continue;
              await chat.evaluate(putBox, [2, 140]);
              await settle();
              await away();
            }
            const before = wide ? await until(() => chat.evaluate(cornerParts).catch(() => null), 5000, 200) : parts;
            if (!check(!!before, at(`${where}: a message is pinned`), before || await read())) continue;
            await chat.evaluate(dye, true);
            await chat.evaluate(frames).catch(() => {});
            const pic = await middlePicture(page, chat, before.middle.width);
            const now = await chat.evaluate(cornerParts).catch(() => null) || before;
            await chat.evaluate(dye, false);
            if (!check(!!pic, at(`${where}: #middle pictured with its rows dyed`), null)) continue;
            const rgb = (c) => (String(c).match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number);
            const frame = own && tag === 'hc' && now.topEdge.width >= 1 ? rgb(now.topEdge.color) : null;
            const seen = magentaAround(pic, now, { beside: true, edge: frame });
            console.log(`  note  ${at(`${where} corners`)}: pin ${JSON.stringify(now.pin)}, radii ${now.radii.join('/')}, log top ${now.logTop}, log ${now.logLeft}-${now.logRight} sb ${now.sb}, top edge ${JSON.stringify(now.topEdge)}, scale ${seen.scale}, screen pixel ${seen.px}`);
            const held = [
              check(seen.strip === 0, at(`${where}: no row shows in the strip between the log's top and the pinned message`), seen),
              check(seen.corners === 0, at(`${where}: no row shows past the pinned message's round corners`), seen),
              check(seen.beside === 0, at(`${where}: no row shows beside the pinned message, from the log's top to its foot, across the log from its left edge to the scrollbar`), seen),
              !frame || check(seen.edgeOf > 0 && seen.edgeIn >= seen.edgeOf - 2, at(`${where}: the pinned message's frame is drawn along its top edge, ${now.topEdge.width}px in ${now.topEdge.color}`), seen),
            ];
            /* The dyed picture these were read from, which the window's own picture of a failed check does not show,
               with what was measured on it: <out>/failures/pin-fold-<page>-<theme>[-<width>].png and .json. */
            if (held.includes(false) && t.out) {
              try {
                const base = path.join(t.out, 'failures', `pin-fold-${p.engine}-${tag}${wide ? `-${wide}` : ''}`);
                fs.mkdirSync(path.dirname(base), { recursive: true });
                fs.writeFileSync(`${base}.png`, pic.png);
                fs.writeFileSync(`${base}.json`, `${JSON.stringify({ parts: now, seen, picture: pic.px > 1 ? 'the window, in screen pixels' : '#middle, at the scale given' }, null, 1)}\n`);
              } catch (e) { console.log(`  note  ${at(`${where}: the dyed picture was not kept`)}: ${e.message}`); }
            }
          }
          await single(); await again(); await settle();
        }
        await inTheme(DARK, 'dark');

        // PF5. The pinned words wrap after the time, not inside their first word.
        await chat.evaluate(putBox, [2, 140]);
        await settle();
        await away();
        const sizes = await until(() => chat.evaluate(pinWords).catch(() => null), 5000, 200);
        if (check(!!sizes && !!sizes.time && sizes.timeWidth > 0 && sizes.wordWidth > 0, at('a message is pinned, with its time'), sizes || await read())) {
          const width = Math.max(sizes.timeWidth, sizes.wordWidth) + Math.min(sizes.timeWidth, sizes.wordWidth) / 2;
          const w = await chat.evaluate(pinWords, width).catch(() => null);
          check(!!w && w.pieces === 1 && w.wordTop >= w.line / 2,
            at(`its words ${Math.round(width)}px wide, too narrow for the time and "${sizes.word}" on one line: "${sizes.word}" starts the second line, whole`), w);
          await chat.evaluate(pinWords, null).catch(() => {});
          await settle();
        }

        // PF6. With no room left in the log, no message is pinned.
        await chat.evaluate(putBox, [2, 140]);
        await settle();
        await away();
        const room = await chat.evaluate(growBar, 0).catch(() => null);
        const before = await read();
        check(!!before && !before.held, at('the pointer and the keyboard\'s focus are off the pinned message, which keeps a pin they are on'), before && { held: before.held, pin: before.pin });
        if (check(!!before && !!before.pin && typeof room === 'number' && room > 160, at('a message is pinned, the log showing more than 160px above the bottom bar'), { room, before })) {
          const short = await chat.evaluate(growBar, room - 120).catch(() => null);
          await settle();
          const r = await until(async () => { const x = await read(); return x && !x.pin ? x : null; }, 3000, 200) || await read();
          check(typeof short === 'number' && Math.abs(short - 120) < 4 && !!r && !r.pin,
            at(`the bottom bar grown until the log shows ${Math.round(short)}px above it: no message is pinned over the turn`), { short, pin: r && r.pin, want: r && r.want, held: r && r.held });
          await chat.evaluate(growBar, 0).catch(() => {});
          await settle();
          const back = await until(async () => { const x = await read(); return x && x.pin ? x : null; }, 3000, 200) || await read();
          check(!!back && !!back.pin, at('the bar back to its height, the message is pinned again'), back);
        }

        // PF7. The pin moves in the same frame as the rows when the message box grows and shrinks.
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine, true));
        await settle();
        await chat.evaluate(toEnd);
        await settle();
        await sleep(300);
        await away();
        let atEnd = await until(async () => { const x = await read(); return x && x.atEnd && x.pin && x.next ? x : null; }, 3000, 200) || await read();
        if (atEnd && atEnd.pin && atEnd.next) {
          /* The short turn's message 20px short of where it takes the pin's place (pinPlace: the pin's foot and the room
             under it), the log following its end as the bar grows. */
          const grow = atEnd.next.top - (atEnd.pin.bottom + 14) - 20;
          if (grow > 0) { await chat.evaluate(growBar, grow); await settle(); await sleep(300); }
          atEnd = await read();
        }
        if (!atEnd || !atEnd.pin || !atEnd.next) {
          console.log(`  note  ${at('the box growing')}: no message is pinned with the log at its end and one under it, so the pin is not read as the box grows`);
          check(!p.pinned, at('with the log at its end a message is pinned, the short last turn\'s message under it'), atEnd);
        } else {
          await chat.evaluate(startPinFrames);
          await sleep(200);
          await chat.evaluate(typeBox, 'One more line\nand another\nand a third\nand the fourth');
          await sleep(700);
          await chat.evaluate(typeBox, '');
          await sleep(700);
          const frames = await chat.evaluate(stopPinFrames).catch(() => null) || [];
          const boxes = frames.map((f) => f.box);
          const grew = boxes.length && Math.max(...boxes) - Math.min(...boxes) > 30;
          const scrolled = frames.some((f, i) => i > 0 && Math.abs(f.scroll - frames[i - 1].scroll) > 0.5);
          const pinned = frames.filter((f) => f.pin).length;
          console.log(`  note  ${at('the box growing')}: ${frames.length} frames, the box ${Math.min(...boxes)}..${Math.max(...boxes)}px, pin in ${pinned}`);
          if (check(frames.length > 20 && grew && scrolled && pinned > 0, at('typed into and emptied, the message box grows and shrinks and the log, following its end, moves with it, a message pinned'), { frames: frames.length, grew, scrolled, pinned })) {
            const lags = pinLags(frames);
            check(!lags.length, at('the pin changes in the same frame as the rows as the box grows and shrinks: no frame where it moves, shows, hides or changes its message while the log has not moved'), { lags: lags.slice(0, 4), frames: frames.length });
          }
          await chat.evaluate(growBar, 0).catch(() => {});
          await settle();
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await single();
  }
}

module.exports = { run, viewFor, readPin, readFold, middlePicture, magentaAround, pinWords, growBar, pinLags, MESSAGES, PAST };
