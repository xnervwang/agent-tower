// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map as a user reaches it, for the window steps that read it.
 *   - open(f): on a Claude Code page, /tasks in the message box opens the map's list as a dialog over the page, as
 *     Claude Code's panel does. Resolves to whether the dialog is open. The other pages have no such dialog.
 *   - graph(f): on any page, the pill under the message box shows the agent map in the conversation's place, with the
 *     view's Graph switch pressed (chat/media/agent-map-view.js). Resolves to whether the picture shows this
 *     conversation's own card.
 *   - table(f): the same view with its Table switch pressed, which shows its tables. Resolves to whether they show.
 *   - pick(f, name): a click on the first row of the tables whose name matches `name` (a RegExp), which does what a
 *     click on its card does: an item with no details of its own shows the map's list beside the tables, one with
 *     details shows those. Resolves to 'list', 'details' or '' (no such row, or nothing showed).
 *   - me(f): a click on this conversation's own card in the picture, which on a Codex page shows the map's list beside
 *     it, and on another page the conversation's details. Resolves as pick does.
 *   - leave(f): the picture again for the next visit, and the conversation in place of the view, as a user leaves it.
 */

/* The map's dialog over the page, opened with /tasks as Claude Code's panel opens it. */
async function open(f) {
  await f.fill('#input', '/tasks');
  await f.press('#input', 'Enter');
  for (let i = 0; i < 50; i++) {
    if (await f.evaluate(() => { const bg = document.getElementById('background'); return !!bg && bg.open && !!bg.querySelector('.map-dialog'); })) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/* In the page: the view shown by the pill, then its picture by the Graph switch. */
function graphInPage() {
  const pill = document.querySelector('#background > summary');
  if (pill && !document.body.classList.contains('map-view')) pill.click();
  const cell = document.querySelector('#mapView .mv-mode-graph');
  if (cell && cell.getAttribute('aria-pressed') !== 'true') cell.click();
  return document.body.classList.contains('map-view') && !!document.querySelector('#mapView .mv-canvas .gc-card.gc-me');
}
async function graph(f) {
  for (let i = 0; i < 50; i++) {
    if (await f.evaluate(graphInPage)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/* In the page: the view shown by the pill, then its tables by the Table switch. */
function tablesInPage() {
  const pill = document.querySelector('#background > summary');
  if (pill && !document.body.classList.contains('map-view')) pill.click();
  const cell = document.querySelector('#mapView .mv-mode-table');
  if (cell && cell.getAttribute('aria-pressed') !== 'true') cell.click();
  const t = document.querySelector('#mapView .mv-tables');
  return document.body.classList.contains('map-view') && !!t && !t.hidden;
}
async function table(f) {
  for (let i = 0; i < 50; i++) {
    if (await f.evaluate(tablesInPage)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/* What shows beside the view after a click: the map's list, an item's details, or nothing. */
function sideInPage() {
  const bg = document.getElementById('background');
  const dlg = bg && bg.open ? bg.querySelector('.map-dialog') : null;
  if (!dlg || !document.body.classList.contains('map-pane')) return '';
  return dlg.querySelector('.map-back') ? 'details' : 'list';
}
async function shown(f) {
  for (let i = 0; i < 30; i++) {
    const s = await f.evaluate(sideInPage);
    if (s) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  return '';
}

/* A click on the name of the first row whose name matches `name`. */
async function pick(f, name) {
  const at = await f.evaluate(([src, flags]) => {
    const re = new RegExp(src, flags);
    const rows = [...document.querySelectorAll('#mapView .mv-tables tr.mv-row')];
    const row = rows.find((r) => re.test((r.querySelector('td.mv-col-name') || {}).textContent || ''));
    return row ? row.dataset.key : null;
  }, [name.source, name.flags]);
  if (!at) return '';
  await f.click(`#mapView .mv-tables tr.mv-row[data-key="${at}"] td.mv-col-name`);
  return shown(f);
}

/* A click on this conversation's own card in the picture, the Graph switch pressed first. */
async function me(f) {
  if (!await graph(f)) return '';
  await f.click('#mapView .mv-canvas .gc-card.gc-me').catch(() => {});
  return shown(f);
}

/* In the page: whatever shows beside the view closed, the picture again, and the conversation in place of the view. */
function leaveInPage() {
  const x = document.querySelector('#background .map-close');
  const bg = document.getElementById('background');
  if (x && bg && bg.open) x.click();
  const graph = document.querySelector('#mapView .mv-mode-graph');
  if (graph && graph.getAttribute('aria-pressed') !== 'true') graph.click();
  const back = document.querySelector('#mapView .mv-side .mv-back');
  if (back && document.body.classList.contains('map-view')) back.click();
  return !document.body.classList.contains('map-view');
}
const leave = (f) => f.evaluate(leaveInPage);

module.exports = { open, graph, table, pick, me, leave };
