// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Whether a page's style sheets have all loaded. The chat page links its style sheets in its head, so the webview
   paints nothing before they load, but its DOM, #input included, is there to read while they are still on their way:
   a computed style read then is the unstyled one (the send button's 0.4 opacity of #send.empty is chat.css's). A step
   that reads how the page looks right after it opens waits for this first. */

/* Runs in the page (frame.evaluate), so it uses nothing from this module: true once the head has been read and each
   <link rel="stylesheet"> has its sheet, which a link gets when its file has loaded. */
function stylesIn() {
  if (document.readyState === 'loading') return false;
  return [...document.querySelectorAll('link[rel="stylesheet"]')].every((l) => !!l.sheet);
}

module.exports = { stylesIn };
