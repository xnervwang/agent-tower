// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box and the page's frame while a Claude Code conversation from a corpus opens, for
 * test/vscode/chat/run.js run on a corpus (--corpus, test/vscode/lib/corpus.js) with the stand-in claude program. A
 * conversation of the corpus with subagents is opened twice, with its page 393 pixels wide and as wide as the editor
 * area:
 *   opening   from the first frame the page draws to 2.5 seconds after it is found, as the page's buffered layout shifts
 *             tell it, neither the message box nor any part of the row moves up or down: a part that comes into the
 *             row comes in on its line (chat/media/composer-fit.js fits the row before the frame is drawn). The one
 *             shift of the whole page while its styles are still loading, which the page draws while its frame is
 *             hidden, is left to the next check
 *   frame     each time the page's frame is made visible, its styles are in: the body has no padding of its own and the
 *             conversation's part starts at the page's left edge
 *   places    once it has settled, the agent map's pill is the last of the left-hand parts, next to the spacer, and the
 *             filter's pill the first of the right-hand ones
 *   filter    the filter set on a subagent, its pill showing the subagent's title from the corpus, and back to
 *             All: no other part of the row moves (within a page pixel)
 * Without a corpus it says so and runs nothing. The tabs are closed and the channel setting put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readRow, moved } = require('./claude-subview-first');

const EDITOR = '#workbench\\.parts\\.editor';
const LOADING = 'Loading models\u2026';

/* In the page: the layout shifts so far, buffered from its start, with the sources in the row or the box. */
function shiftsOf() {
  return new Promise((resolve) => {
    const out = [];
    const name = (n) => (n && n.nodeType === 1 ? `${n.id ? `#${n.id}` : n.tagName.toLowerCase()}${n.classList && n.classList.length ? `.${[...n.classList].slice(0, 2).join('.')}` : ''}` : '');
    const inRow = (n) => !!n && n.nodeType === 1 && !!n.closest && !!n.closest('#bottom');
    try {
      const po = new PerformanceObserver(() => {});
      po.observe({ type: 'layout-shift', buffered: true });
      setTimeout(() => {
        for (const e of po.takeRecords()) {
          for (const s of e.sources || []) {
            if (!inRow(s.node)) continue;
            const a = s.previousRect, b = s.currentRect;
            out.push({ at: Math.round(e.startTime), value: Math.round(e.value * 10000) / 10000, node: name(s.node), from: [a.x, a.y, a.width, a.height].map(Math.round), to: [b.x, b.y, b.width, b.height].map(Math.round) });
          }
        }
        po.disconnect();
        resolve(out);
      }, 50);
    } catch (_) { resolve(null); }
  });
}

/* In the page, as soon as it is found: on every frame, after layout and before paint, reads how many rows the log
   holds, the message box's top, the top of each part of the row it shows, the model button's name and whether the log
   starts with Show older messages, and keeps each reading that differs from the one before (window.__openRow.seen).
   The reads run in the ResizeObserver of a 1px probe off the page whose width changes on each animation frame. */
function watchOpen() {
  if (window.__openRow) return true;
  const st = window.__openRow = { seen: [], last: '' };
  const name = (e) => e.id || [...e.classList].slice(0, 2).join('.');
  const read = () => {
    const log = document.getElementById('log'), box = document.getElementById('composer'), tools = document.getElementById('tools');
    if (!log || !box || !tools) return;
    const parts = [...tools.children].filter((e) => !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none' && !e.classList.contains('spacer'))
      .map((e) => [name(e), Math.round(e.getBoundingClientRect().top)]);
    const words = document.querySelector('#model .model-name');
    const older = log.querySelector(':scope > .earlier');
    const r = { rows: log.querySelectorAll(':scope > [data-id]').length, box: Math.round(box.getBoundingClientRect().top), parts,
      model: words ? words.textContent : '', older: !!older && !older.hidden };
    const k = JSON.stringify(r);
    if (k === st.last) return;
    st.last = k;
    if (st.seen.length < 400) st.seen.push({ at: Math.round(performance.now()), ...r });
  };
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
  document.body.append(probe);
  new ResizeObserver(read).observe(probe);
  let n = 0;
  const tick = () => { probe.style.width = `${1 + (n++ % 2)}px`; if (n < 600) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  read();
  return true;
}

/* The visible moves in watchOpen's readings (`seen`): a part of the row drawn on one line and then on another, the
   model button back at Loading models… after it named a model, and, once the log holds its rows, the message box's top
   going up or down. */
function openMoves(seen) {
  const out = [];
  const lineOf = new Map();
  let rowsAt = -1, box = null, named = '';
  for (const r of seen) {
    if (r.model && r.model !== LOADING) named = r.model;
    else if (named && r.model === LOADING) { out.push(`model ${JSON.stringify(named)}->${JSON.stringify(LOADING)} at ${r.at}`); named = ''; }
    for (const [n, top] of r.parts) {
      const was = lineOf.get(n);
      if (was !== undefined && Math.abs(was - top) > 1) out.push(`${n} ${was}->${top} at ${r.at}`);
      lineOf.set(n, top);
    }
    if (rowsAt < 0 && r.rows > 0) { rowsAt = r.at; box = r.box; continue; }
    if (rowsAt >= 0 && Math.abs(r.box - box) > 1) { out.push(`box ${box}->${r.box} at ${r.at}`); box = r.box; }
  }
  return out;
}

/* In a webview's outer frame: each time its page's frame is made visible, records the page's body padding and where
   its conversation's part starts (window.__frameShown). */
function watchShown() {
  if (window.__frameShown) return true;
  const out = window.__frameShown = [];
  const watch = (f) => {
    if (f.__shownWatch) return;
    f.__shownWatch = true;
    let was = f.style.visibility;
    new MutationObserver(() => {
      const now = f.style.visibility;
      if (now === was) return;
      was = now;
      if (now !== 'visible') return;
      const d = f.contentDocument, b = d && d.body, mid = d && d.getElementById('middle');
      out.push({ pad: b ? getComputedStyle(b).paddingLeft : null, mid: mid ? Math.round(mid.getBoundingClientRect().left) : null, agent: b ? b.dataset.agent || '' : '' });
    }).observe(f, { attributes: true, attributeFilter: ['style'] });
  };
  for (const f of document.querySelectorAll('iframe')) watch(f);
  new MutationObserver(() => { for (const f of document.querySelectorAll('iframe')) watch(f); }).observe(document.documentElement, { childList: true, subtree: true });
  return true;
}

/* t: { page, call, check, shot, until, sleep, corpus, home, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, corpus, home, folder } = t;
  if (!corpus) { console.log('  note  claude-corpus-row: no corpus, nothing run'); return; }
  /* The corpus's Claude Code conversations with subagents, the window's folder's own sorted first. */
  const man = corpus.manifest || {};
  const proj = path.join(home, '.claude', 'projects');
  const here = folder.replace(/[^A-Za-z0-9]/g, '-');
  const dirOf = new Map();
  for (const d of fs.existsSync(proj) ? fs.readdirSync(proj) : []) {
    let list = [];
    try { list = fs.readdirSync(path.join(proj, d)); } catch (_) { continue; }
    for (const f of list) if (f.endsWith('.jsonl')) dirOf.set(f.slice(0, -6), d);
  }
  const ofShape = (shape) => (((man.shapes || {})[shape] || {}).claude || []).filter((id) => dirOf.has(id)).sort((a, b) => (dirOf.get(b) === here) - (dirOf.get(a) === here));
  const subs = ofShape('subagent');
  const bg = ofShape('bg-job');
  /* The biggest compacted one, whose log starts with Show older messages. */
  const sizeOf = (id) => { try { return fs.statSync(path.join(proj, dirOf.get(id), `${id}.jsonl`)).size; } catch (_) { return 0; } };
  const long = ofShape('compacted').sort((a, b) => sizeOf(b) - sizeOf(a))[0] || '';
  if (!check(subs.length > 0, 'claude-corpus-row: the corpus has Claude Code conversations with subagents', { shapes: Object.keys(man.shapes || {}) })) return;
  const c = await common.open(t, 'corpus-row');
  if (!c) return;
  const outers = () => page.frames().filter((f) => /index\.html\?id=/.test(f.url()));
  const installAll = async () => { for (const f of outers()) await f.evaluate(watchShown).catch(() => {}); };
  const shownAll = async () => { const all = []; for (const f of outers()) all.push(...(await f.evaluate(() => window.__frameShown || []).catch(() => []))); return all; };
  const area = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR).catch(() => 0);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  /* Waits until the editor groups' widths read the same three times in a row after a layout change. */
  const groupsSettled = () => {
    const reads = [];
    return until(async () => {
      reads.push(await page.evaluate(() => [...document.querySelectorAll('.editor-group-container')].map((g) => Math.round(g.getBoundingClientRect().width)).join()).catch(() => ''));
      return reads.length >= 3 && reads.slice(-3).every((x) => x && x === reads[reads.length - 1]) || null;
    }, 10000, 150);
  };
  const pageOf = async (id) => { for (const fr of page.frames()) { try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return fr; } catch (_) { /* not ready */ } } return null; };
  const settled = (f) => {
    let last = '';
    return until(async () => {
      const r = await f.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(JSON.stringify([...document.getElementById('tools').children].map((e) => [e.id || e.className, e.hidden, Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().top)]))))))).catch(() => null);
      const same = !!r && r === last;
      last = r || '';
      return same || null;
    }, 20000, 400);
  };
  try {
    await installAll();
    const SUB = 'the conversation with subagents', BG = 'the conversation with a background task', LONG = 'the longest compacted conversation';
    const opens = [{ id: subs[0], what: SUB, want: 393 }, ...(bg[0] ? [{ id: bg[0], what: BG, want: 393 }] : []), { id: subs[0], what: SUB, want: 0, filter: true },
      ...(long ? [{ id: long, what: LONG, want: 0, watchOnly: true }] : [])];
    check(!!bg[0], 'claude-corpus-row: the corpus has Claude Code conversations with a background task', { shapes: Object.keys(man.shapes || {}) });
    for (const o of opens) {
      const { id, want } = o;
      await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat" && x.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(t); return true;', id).catch(() => {});
      if (want) await layout(area > 0 ? Math.min(0.85, Math.max(0.1, want / area)) : 0.35); else await single();
      await groupsSettled();
      await installAll();
      let on = true;
      const spin = (async () => { while (on) { await installAll(); await sleep(10); } })();
      await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
      let f = null;
      for (let i = 0; i < 800 && !f; i++) { f = await pageOf(id); if (!f) await sleep(10); }
      if (f) await f.evaluate(watchOpen).catch(() => {});
      on = false;
      await spin;
      const label = `claude-corpus-row, ${o.what} ${want ? `${want}px wide` : 'as wide as the editor area'}`;
      if (!check(!!f, `${label}: its page opens`, await tabs())) continue;
      await sleep(2500);
      const shifts = (await f.evaluate(shiftsOf).catch(() => null)) || [];
      const width = await f.evaluate(() => innerWidth).catch(() => 0);
      /* The page's frame is hidden while its styles load; the one whole-page shift then is left to the frame check. */
      const loading = shifts.filter((s) => s.value > 0.5);
      const vertical = shifts.filter((s) => s.value <= 0.5 && (Math.abs(s.from[1] - s.to[1]) > 1 || Math.abs(s.from[3] - s.to[3]) > 1));
      console.log(`  note  ${label} (${width}px): ${shifts.length} shifts in the row or the box; ${loading.length} with the page's styles loading; ${JSON.stringify(shifts.slice(0, 10))}`);
      const seen = (await f.evaluate(() => (window.__openRow || {}).seen || []).catch(() => [])) || [];
      const moves = openMoves(seen);
      console.log(`  note  ${label}: frame by frame from ${seen.length ? seen[0].at : '-'} ms, ${JSON.stringify(seen.slice(0, 16))}`);
      if (o.watchOnly) {
        /* Logged, not checked: when the shared opening shows the rows and then Show older messages (the page's message
           gate). */
        const rowsAt = (seen.find((r) => r.rows > 0) || {}).at, olderAt = (seen.find((r) => r.older) || {}).at;
        console.log(`  note  ${label}: the rows first in the log at ${rowsAt} ms, Show older messages at ${olderAt} ms; moves ${JSON.stringify(moves)}`);
        continue;
      }
      check(seen.length > 0 && !moves.length, `${label}: as it opens no part of the row moves to another line, and once the log holds its rows the message box's top stays put (${moves.join(', ') || 'none'})`, { moves, seen: seen.slice(0, 40) });
      check(!vertical.length, `${label}: no layout shift moves the row or the box up or down as it opens (${vertical.map((s) => `${s.node} ${s.from[1]}->${s.to[1]} at ${s.at}`).join(', ') || 'none'})`, vertical);
      await settled(f);
      const placed = await f.evaluate(() => {
        const tools = document.getElementById('tools');
        const kids = [...tools.children].filter((e) => !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none');
        const spacer = tools.querySelector(':scope > .spacer');
        const i = kids.indexOf(spacer), name = (e) => (e ? e.id || e.className : null);
        return { before: name(kids[i - 1]), after: name(kids[i + 1]), agents: !!document.getElementById('background') && !document.getElementById('background').hidden, filter: !document.getElementById('subBtn').hidden };
      }).catch(() => null);
      if (placed && placed.agents) check(placed.before === 'background', `${label}: the agent map's pill is the last of the left-hand parts, next to the spacer`, placed);
      if (placed && placed.filter) check(placed.after === 'subBtn', `${label}: the filter's pill is the first part on the right`, placed);
      if (!o.filter || !placed || !placed.filter) continue;
      /* The filter set on a subagent, then back to All. */
      const first = await f.evaluate(readRow).catch(() => null);
      await f.click('#subBtn').catch(() => {});
      await sleep(400);
      const title = await f.evaluate(() => {
        const rows = [...document.querySelectorAll('#subMenu .menu-item.sub-view')];
        const row = rows.find((r) => r.dataset.view !== 'all' && r.dataset.view !== 'main');
        if (!row) return null;
        row.click();
        return row.textContent.trim();
      }).catch(() => null);
      if (!check(!!title && !!first, `${label}: its filter lists a subagent to show`, title)) continue;
      let picked = null, lastR = '';
      picked = await until(async () => {
        const r = await f.evaluate(readRow).catch(() => null);
        const k = r && r.label !== first.label ? JSON.stringify(r) : '';
        const ok = k && k === lastR;
        lastR = k;
        return ok ? r : null;
      }, 8000, 200);
      const grow = picked && picked.sub && first.sub ? Math.round(((picked.sub.right - picked.sub.left) - (first.sub.right - first.sub.left)) * 10) / 10 : null;
      console.log(`  note  ${label}: the filter's pill says ${JSON.stringify(picked && picked.label)}, ${grow}px wider than ${JSON.stringify(first.label)}`);
      const off = picked ? moved(first, picked) : ['not read'];
      check(!off.length, `${label}: with the filter on that subagent (${grow}px wider) no other part of the row moves (${off.join(', ') || 'none'})`, { first: first.parts, now: picked && picked.parts });
      await shot('claude-corpus-row-01', { features: ['claude-corpus-row'], part: EDITOR,
        expect: 'A Claude Code chat tab, as wide as the editor area, showing a conversation with subagents from the test corpus. In the row under the message box the agent map\'s pill sits just left of the empty space in the middle, and right of that space the filter\'s pill names one subagent, then the other buttons; all on one line inside the box.' });
      await f.evaluate(() => { const b = document.getElementById('subBtn'); b.click(); }).catch(() => {});
      await sleep(300);
      await f.evaluate(() => { const r = document.querySelector('#subMenu .menu-item.sub-view[data-view="all"]'); if (r) r.click(); }).catch(() => {});
    }
    const shown = await shownAll();
    const bad = shown.filter((x) => x.agent && (x.pad !== '0px' || x.mid !== 0));
    console.log(`  note  claude-corpus-row: the page's frame made visible ${shown.length} times: ${JSON.stringify(shown.slice(0, 8))}`);
    check(shown.length > 0 && !bad.length, 'claude-corpus-row: each time the page\'s frame is made visible its styles are in, the body with no padding and the conversation at the page\'s left edge', { shown, bad });
  } finally {
    await call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat"); await vscode.window.tabGroups.close(t); return true;').catch(() => {});
    await c.close();
    await single();
  }
}

module.exports = { run, shiftsOf, watchShown, watchOpen, openMoves };
