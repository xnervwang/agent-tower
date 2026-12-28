// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks of a Claude Code or OpenCode page that are cut out of a fill (chat/media/claude-footer-marks.css,
 * claude-reply-tail.css, chat-composer.css .stop-mark), read with the system's colours forced, for the window steps that
 * emulate forced colours. The browser paints a fill in the page's ground then, so each such mark must take a system
 * colour of its own to show.
 *
 *   read()          in the page: { forced, button, ground, marks: { plus, slash, send, stop, copy } }, each mark's fill
 *                   as the page paints it, or null while the mark is not laid out; `button` is the button text colour
 *                   and `ground` the page's, both as forced colours give them
 *   off(r, names)   the marks of `names` that are laid out and do not show: their fill is not the button text colour,
 *                   or it is the page's ground; and those of `names` that are not laid out at all
 */

/* In the page. */
function read() {
  const probe = (c) => {
    const p = document.createElement('i');
    p.style.cssText = `position: absolute; width: 0; height: 0; forced-color-adjust: none; background-color: ${c};`;
    document.body.append(p);
    const v = getComputedStyle(p).backgroundColor;
    p.remove();
    return v;
  };
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
  const parts = {
    plus: document.querySelector('#attach > .codicon'),
    slash: document.querySelector('#slashBtn > span'),
    send: document.querySelector('#send > .codicon'),
    stop: document.querySelector('#stop .stop-mark'),
  };
  const out = { forced: matchMedia('(forced-colors: active)').matches, button: probe('ButtonText'), ground: probe('Canvas'), marks: {} };
  for (const [k, e] of Object.entries(parts)) out.marks[k] = shown(e) ? getComputedStyle(e).backgroundColor : null;
  const copy = [...document.querySelectorAll('.msg.reply > .reply-acts > .reply-copy > .codicon-copy')].pop();
  out.marks.copy = shown(copy) ? getComputedStyle(copy, '::before').backgroundColor : null;
  return out;
}

function off(r, names) {
  if (!r || !r.marks) return names.slice();
  return names.filter((n) => !r.marks[n] || r.marks[n] !== r.button || r.marks[n] === r.ground);
}

module.exports = { read, off };
