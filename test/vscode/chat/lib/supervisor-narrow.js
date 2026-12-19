// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's rows at 300 and 500 pixels, for test/vscode/chat/run.js. The panel's own page in the bottom
 * panel draws, in place of what it lists, the rows src/supervisors/view.js makes for a fixed list (FIXTURE): a
 * supervisor in front that leads "Cursor quick", whose reply is not read yet, and observes "Prior method context
 * layer", which is working; another supervisor, "Manage global move note"; a conversation with a long title; and a new
 * one with no message yet. The page's body is set to each width, as in a panel that wide, so that its narrow rules
 * apply.
 *
 * Passes when, at each width, every row's state or plan ("finished, not read yet", "working") and every "a supervisor"
 * is drawn whole, neither cut off nor squeezed to nothing, no part of a row is past the page's right edge, and each
 * row's time is beside its title; and the Supervisor box names the new conversation "New conversation (Claude Code)",
 * as its row is named, with no option that is only an id. What was read is written to <out>/supervisor-narrow.json; the
 * page then shows its own list again.
 */
const fs = require('fs');
const path = require('path');
const view = require('../../../../src/supervisors/view');

const WIDTHS = [300, 500];
const BARE_ID = /^\s*(?:[a-z-]+[:/])?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*(?:\([^)]*\))?\s*$/i;

/* The panel's model and body for the fixed list. */
function fixture() {
  const NOW = Date.now();
  const id = (n) => `5e0a0000-0000-4000-8000-00000000000${n}`;
  const cl = (n, title, extra = {}) => ({ key: id(n), sourceId: 'claude-code', sessionId: id(n), label: 'Claude Code', title, open: true, onPanel: true,
    activity: 'stopped', lastActiveAt: NOW - n * 60000, supervises: true, ...extra });
  const list = [cl(1, 'Say the single word REPLY'), cl(2, 'Cursor quick', { unseen: true }), cl(3, 'Manage global move note'),
    cl(4, 'Prior method context layer', { activity: 'working' }), cl(5, 'Guess either apply label write reason back expand ahead kind area branch always against.'),
    cl(6, 'New conversation', { empty: true, cwd: '/nowhere' })];
  const sup = (manages) => ({ manages, names: {}, all: false, since: {} });
  const table = { [id(1)]: sup([id(2), id(4)]), [id(3)]: sup([id(4)]) };
  const leads = { [id(2)]: { lead: id(1) }, [id(4)]: { lead: id(3) } };
  const svc = { sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table, leads }), now: () => NOW };
  const model = view.model(svc, { sourceId: 'claude-code', sessionId: id(1) }, { windows: [] });
  return { model, html: view.body(model), fresh: id(6) };
}

/* In the panel's page: whether it is the Supervisor panel. */
function isPanel() {
  return !!document.getElementById('body') && [...document.querySelectorAll('style')].some((s) => s.textContent.includes('.pick select'));
}

/* In the panel's page: draws `html` in a body `width` pixels wide and reads its rows and its Supervisor box. The rows go
   in a box of their own beside the page's, which is hidden meanwhile, so that the page drawing its own list again, as it
   does when anything in it changes, leaves them in the picture. */
function drawAndRead({ html, width }) {
  const own = document.getElementById('body');
  if (!window.__supNarrowWas) window.__supNarrowWas = { width: document.body.style.width, display: own.style.display };
  let holder = document.getElementById('sup-narrow');
  if (!holder) { holder = document.createElement('div'); holder.id = 'sup-narrow'; own.after(holder); }
  own.style.display = 'none';
  document.body.style.width = `${width}px`;
  holder.innerHTML = html;
  const edge = document.body.getBoundingClientRect().right;
  const part = (el) => {
    const r = el.getBoundingClientRect();
    return { cls: el.className, text: el.textContent, width: Math.round(r.width), cut: el.scrollWidth > el.clientWidth + 1, past: r.right > edge + 0.5 };
  };
  const rows = [...holder.querySelectorAll('li.row')].map((li) => {
    const name = li.querySelector('.name'), when = li.querySelector('.when');
    const n = name ? name.getBoundingClientRect() : null, w = when ? when.getBoundingClientRect() : null;
    return {
      title: name ? name.textContent : '',
      says: [...li.querySelectorAll('.doing, .by')].map(part),
      past: [...li.children].filter((c) => c.getBoundingClientRect().width > 0).some((c) => c.getBoundingClientRect().right > edge + 0.5),
      /* Its time beside its title, not on a line of its own under it. */
      timeBeside: !n || !w || (w.left >= n.right - 1 && w.top < n.bottom),
    };
  });
  const sel = holder.querySelector('select[data-subject]');
  return { width, edge: Math.round(edge), rows, options: sel ? [...sel.options].map((o) => ({ value: o.value, text: o.textContent })) : null };
}

/* In the panel's page: puts back its own list, as it was before drawAndRead. */
function restore() {
  const was = window.__supNarrowWas;
  if (!was) return false;
  const holder = document.getElementById('sup-narrow');
  if (holder) holder.remove();
  document.getElementById('body').style.display = was.display;
  document.body.style.width = was.width;
  delete window.__supNarrowWas;
  return true;
}

/* t: { page, call, check, shot, until, sleep, out } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const { html, fresh, model } = fixture();
  await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
  const f = await until(async () => {
    for (const fr of page.frames()) { try { if (await fr.evaluate(isPanel)) return fr; } catch (_) { /* not that frame */ } }
    return null;
  }, 20000, 300);
  if (!check(!!f, 'supervisor-narrow: the Supervisor panel\'s page is drawn in the bottom panel', null)) return;
  const read = [];
  try {
    for (const width of WIDTHS) {
      const got = await f.evaluate(drawAndRead, { html, width });
      read.push(got);
      const says = got.rows.flatMap((r) => r.says.map((s) => ({ row: r.title, ...s })));
      const bad = says.filter((s) => s.cut || s.width < 8 || s.past);
      check(says.some((s) => s.text === 'finished, not read yet') && says.some((s) => s.text === 'a supervisor') && !bad.length,
        `supervisor-narrow: at ${width}px every row's state ("finished, not read yet", "working") and every "a supervisor" is drawn whole`, { bad, says });
      const past = got.rows.filter((r) => r.past).map((r) => r.title);
      check(!past.length, `supervisor-narrow: at ${width}px nothing of a row is past the panel's right edge`, past);
      const alone = got.rows.filter((r) => !r.timeBeside).map((r) => r.title);
      check(!alone.length, `supervisor-narrow: at ${width}px each row's time is beside its title, not on a line of its own`, alone);
      const look = { on: page, part: '#workbench\\.parts\\.panel', features: ['supervisor-narrow-rows'],
        expect: `The bottom panel shows the Supervisor tab, its list ${width} pixels wide at the left. Under Managed by Say the single word REPLY, the row Cursor quick, ticked with an orange Lead, `
          + `says "finished, not read yet" in full${width <= 420 ? ' on a line of its own under it' : ' after its title'}; Prior method context layer, ticked as Observer, says "working" and has Lead it from here; `
          + 'the row Manage global move note says "a supervisor" in full. Not: a state cut to one or two letters, "a supervisor" missing, a row running past the right edge.' };
      if (width === 300) await shot('supervisor-narrow-300', look); else await shot('supervisor-narrow-500', look);
    }
    const opts = (read[0] && read[0].options) || [];
    const freshOpt = opts.find((o) => o.value === fresh);
    const freshRow = model.groups.flatMap((g) => g.rows).find((r) => r.key === fresh);
    check(!!freshOpt && freshOpt.text === 'New conversation (Claude Code)' && !!freshRow && freshRow.title === 'New conversation',
      'supervisor-narrow: the Supervisor box names a conversation with no message yet "New conversation (Claude Code)", as its row is named', { option: freshOpt || null, row: freshRow ? freshRow.title : null });
    check(!opts.some((o) => BARE_ID.test(o.text)), 'supervisor-narrow: no option of the Supervisor box is only an id', opts.map((o) => o.text));
  } finally {
    await f.evaluate(restore).catch(() => {});
    try { fs.writeFileSync(path.join(t.out, 'supervisor-narrow.json'), JSON.stringify(read, null, 2)); } catch (_) { /* no out */ }
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
  }
}

module.exports = { run, fixture, drawAndRead, BARE_ID };
