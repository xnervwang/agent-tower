// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's dialog for the window steps that read it, now that the pill under the message box shows the agent
 * map as a view in the conversation's place (chat/media/agent-map-view.js) rather than opening the dialog: open(f)
 * clicks the pill, which shows the view, and the view's List, in the column of its buttons at its right, which opens
 * the dialog over it, as the pill opened the dialog before; with nothing listed (no List button) it opens the dialog
 * as /tasks does. When the dialog closes, however the step closes it, the view gives way to the conversation again, so
 * that the step finds the page as the pill left it before.
 */

/* In the page. */
function openInPage() {
  const bg = document.getElementById('background');
  if (!bg) return false;
  const pill = document.querySelector('#background > summary');
  if (pill && !document.body.classList.contains('map-view')) pill.click();
  const list = document.querySelector('#mapView .mv-side .mv-list');
  if (list && !list.hidden) list.click();
  else bg.open = true;
  const leave = () => {
    if (bg.open) return;
    bg.removeEventListener('toggle', leave);
    const back = document.querySelector('#mapView .mv-side .mv-back');
    if (back && document.body.classList.contains('map-view')) back.click();
  };
  bg.addEventListener('toggle', leave);
  return bg.open;
}

/* Opens the dialog on page `f`; resolves to whether it is open. */
const open = (f) => f.evaluate(openInPage);

module.exports = { open, openInPage };
