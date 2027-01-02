// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent filter's pill leads the right-hand buttons of the row under the message box, for test/vscode/chat/run.js:
 * right after the row's spacer, before the prompt cache's clock on a Claude Code page and before the information and
 * sound buttons, so that its words, which change with what it shows, move no other part of the row. On a Claude Code
 * page on the stand-in claude program (lib/t3-replies-common.js, the turn of stand-in-turns/t3-replies-subagent.js: an
 * Agent call, its subagent's reply and a last answer), with the cache's record a cold one so that the clock shows, and
 * then on an OpenCode page on the fake backend's subagent demo (chat/test/vscode/fake-backend.js):
 *   first         the pill is the first part shown after the spacer, and on a Claude Code page left of the clock
 *   steady        the pill shows "Show: All", then "Show: Main", then "Show: " and the subagent's title, then "Show: All"
 *                 again: every other
 *                 part of the row keeps its left and right edges within a page pixel, while the pill's own words
 *                 change its width
 *   menu          each time its menu opens, the menu's right edge is at the pill's right edge, within a page pixel
 *   coming        on the Claude Code page, read on every frame from before the message to after the turn, as the pill
 *                 and the agent map's pill come into the row: every part shown before the message keeps its left and
 *                 right edges within a page pixel (the agent map's pill goes last of the left-hand parts, next to the
 *                 spacer, and the filter's first of the right-hand ones)
 * Every name and word is made up.
 */
const common = require('./t3-replies-common');
const { AGENT, CLOSING } = require('../helper/stand-in-turns/t3-replies-subagent');

const EDITOR = '#workbench\\.parts\\.editor';
/* The fake backend's subagent demo (fake-backend.js PROMPTS.subagent) and the title of its subagent. */
const OC_PROMPT = 'Demo: subagent';
const OC_CHILD = 'Look through the notes';

/* In the page: the filter's pill, every other part of the row shown (by name, with its edges and whether it comes after
   the spacer), the first part shown after the spacer, the clock's box and the row's fitting. */
function readRow() {
  const tools = document.getElementById('tools');
  const sub = document.getElementById('subBtn');
  const spacer = tools && tools.querySelector(':scope > .spacer');
  if (!tools || !sub || !spacer) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const shown = (e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const name = (e) => e.id || ['cl-cache', 'cl-review', 'model-pill', 'ctx-pill', 'channel-pick', 'send-group'].find((c) => e.classList.contains(c)) || e.className || e.tagName;
  const parts = [];
  let after = false, first = null;
  for (const e of tools.children) {
    if (e === spacer) { after = true; continue; }
    if (!shown(e)) continue;
    if (after && !first) first = name(e);
    if (e === sub) continue;
    const b = e.getBoundingClientRect();
    parts.push({ name: name(e), after, left: r2(b.left), right: r2(b.right), top: r2(b.top) });
  }
  const box = (e) => { if (!e || !shown(e)) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top) }; };
  const menu = document.getElementById('subMenu');
  return { label: shown(sub) ? sub.textContent.trim() : null, sub: box(sub), parts, first, clock: box(tools.querySelector('.cl-cache')),
    menu: menu && !menu.hidden ? box(menu) : null, lowered: tools.dataset.lowered || '', fit: tools.dataset.fit || '', width: innerWidth };
}

/* In the page: reads the row on every frame from now on (window.__rowWatch): each part shown, by name, with its edges. */
function startRowWatch() {
  const st = { on: true, frames: [] };
  window.__rowWatch = st;
  const shown = (e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  const name = (e) => e.id || ['cl-cache', 'cl-review', 'model-pill', 'ctx-pill', 'channel-pick', 'send-group'].find((c) => e.classList.contains(c)) || e.className || e.tagName;
  const tick = () => {
    if (!st.on) return;
    const tools = document.getElementById('tools');
    if (tools) {
      const f = {};
      for (const e of tools.children) if (!e.classList.contains('spacer') && shown(e)) { const b = e.getBoundingClientRect(); f[name(e)] = [Math.round(b.left * 100) / 100, Math.round(b.right * 100) / 100]; }
      st.frames.push(f);
      if (st.frames.length > 20000) st.frames.splice(1, 10000);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopRowWatch() {
  const st = window.__rowWatch;
  if (!st) return null;
  st.on = false;
  return { frames: st.frames, px: 1 / (window.devicePixelRatio || 1) };
}
/* Of the frames `got`, the parts of the first frame that moved later by more than `tol`: [name, how far]; and the
   parts that came later. */
function movedFromFirst(got, tol) {
  const [first, ...rest] = got.frames;
  const off = new Map();
  const came = new Set();
  for (const f of rest) {
    for (const [k, [l, r]] of Object.entries(f)) {
      if (!first[k]) { came.add(k); continue; }
      const d = Math.max(Math.abs(l - first[k][0]), Math.abs(r - first[k][1]));
      if (d > tol) off.set(k, Math.max(off.get(k) || 0, Math.round(d * 100) / 100));
    }
  }
  return { off: [...off], came: [...came] };
}

/* The parts of `b` whose left or right edge is more than a page pixel from where `a` has them, or that one of the two
   does not show. */
function moved(a, b) {
  const at = new Map(a.parts.map((p) => [p.name, p]));
  const out = [];
  for (const p of b.parts) {
    const q = at.get(p.name);
    if (!q) out.push(`${p.name} not shown before`);
    else if (Math.abs(q.left - p.left) > 1 || Math.abs(q.right - p.right) > 1) out.push(`${p.name} ${q.left}-${q.right} -> ${p.left}-${p.right}`);
    at.delete(p.name);
  }
  for (const name of at.keys()) out.push(`${name} gone`);
  return out;
}

/* Checks one page: `f` its frame, `views` the filter's entries to pick in turn with the words its pill then shows,
   `what` the page's name, `clock` whether the cache's clock is to show. */
async function steady(t, f, views, what, clock) {
  const { check, until, sleep } = t;
  const settle = () => f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const read = async (label) => {
    let last = '';
    /* Read once its words are the ones wanted and two readings a frame apart agree. */
    return until(async () => {
      await settle();
      const x = await f.evaluate(readRow).catch(() => null);
      const k = x && x.label === label ? JSON.stringify(x) : '';
      if (k && k === last) return x;
      last = k;
      return null;
    }, 8000, 150);
  };
  const open = async () => {
    await f.click('#subBtn');
    return until(async () => { await settle(); const x = await f.evaluate(readRow).catch(() => null); return x && x.menu ? x : null; }, 5000, 150);
  };
  const pick = async (view) => {
    const at = await open();
    const ok = !!at && Math.abs(at.menu.right - at.sub.right) <= 1;
    check(ok, `${what}: with the pill saying "${at ? at.label : '?'}" its menu opens above it, its right edge at the pill's`, at && { menu: at.menu, sub: at.sub });
    const value = await f.evaluate((v) => {
      const rows = [...document.querySelectorAll('#subMenu .menu-item.sub-view')];
      const row = v === 'child' ? rows.find((r) => r.dataset.view !== 'all' && r.dataset.view !== 'main') : rows.find((r) => r.dataset.view === v);
      if (!row) return null;
      row.click();
      return row.dataset.view;
    }, view);
    await sleep(100);
    return value;
  };
  const first = await read(views[0].label);
  if (!check(!!first, `${what}: the filter's pill shows "${views[0].label}"`, await f.evaluate(readRow).catch(() => null))) return;
  check(first.first === 'subBtn', `${what}: the pill is the first part shown after the row's spacer`, { first: first.first, parts: first.parts });
  if (clock) {
    check(!!first.clock && !!first.sub && first.sub.right <= first.clock.left + 0.5, `${what}: the pill is left of the prompt cache's clock`, { sub: first.sub, clock: first.clock });
  }
  const labels = [first.label];
  const widths = [first.sub ? first.sub.right - first.sub.left : 0];
  for (const v of views.slice(1)) {
    const value = await pick(v.view);
    const r = await read(v.label);
    if (!check(!!value && !!r, `${what}: picking ${v.view} makes the pill say "${v.label}"`, { value, now: await f.evaluate(readRow).catch(() => null) })) return;
    labels.push(r.label);
    widths.push(r.sub ? r.sub.right - r.sub.left : 0);
    const off = moved(first, r);
    check(!off.length && r.lowered === first.lowered && r.fit === first.fit,
      `${what}: with the pill saying "${r.label}" no other part of the row moves (${off.join(', ') || 'none'})`, { before: first, now: r });
  }
  /* The check above means something only if the pill's width did change between the entries. */
  check(Math.max(...widths) - Math.min(...widths) > 4, `${what}: the pill's width changes with its words (${labels.map((l, i) => `${l} ${Math.round(widths[i])}px`).join(', ')})`, { labels, widths });
  const last = await open();
  check(!!last && Math.abs(last.menu.right - last.sub.right) <= 1, `${what}: back at "${last ? last.label : '?'}" the menu's right edge is at the pill's`, last && { menu: last.menu, sub: last.sub });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const c = await common.open(t, 'subview-first');
  if (c) {
    try {
      /* The page done with its opening (the model's name in, the row drawn whole) before the row is watched. */
      let lastRow = '';
      await until(async () => {
        const r = await c.f.evaluate(() => (/Loading/.test((document.getElementById('model') || {}).textContent || '') ? null : JSON.stringify([...document.getElementById('tools').children].map((e) => [e.id || e.className, Math.round(e.getBoundingClientRect().left)]))))
          .catch(() => null);
        const same = !!r && r === lastRow;
        lastRow = r || '';
        return same || null;
      }, 20000, 400);
      await c.f.evaluate(startRowWatch);
      await c.send('[turn:t3-replies-subagent]');
      if (check(!!(await c.ended(CLOSING)), "the message plays the stand-in's turn, an Agent call and a last reply", await c.state().catch(() => null))) {
        await sleep(500);
        const watched = await c.f.evaluate(stopRowWatch).catch(() => null);
        const m = watched && watched.frames.length > 1 ? movedFromFirst(watched, Math.max(1, watched.px) + 0.01) : null;
        console.log(`  note  Claude Code: the row read in ${watched ? watched.frames.length : 0} frames through the turn; parts that came ${JSON.stringify(m && m.came)}, moved ${JSON.stringify(m && m.off)}`);
        check(!!m && m.came.includes('subBtn'), 'Claude Code: the filter\'s pill comes into the row during the turn', m);
        check(!!m && !m.off.length, `Claude Code: and as it and the agent map's pill come, no part shown before the message moves (${m ? m.off.map(([k, d]) => `${k} ${d}px`).join(', ') || 'none' : '?'})`, m);
        /* A record of the prompt cache written 20 minutes ago, its 5 minutes long gone: the clock shows alone, cold, and
           its width does not change from minute to minute. */
        await c.f.evaluate((at) => window.postMessage({ type: 'claudeCache', record: { anchorAt: at, ttl: '5m' } }, '*'), Date.now() - 20 * 60000);
        const cold = await until(() => c.f.evaluate(() => { const k = document.querySelector('#tools .cl-cache'); return (!!k && !k.hidden && k.dataset.cacheWindow === 'cold') || null; }), 10000);
        check(!!cold, "Claude Code: the prompt cache's clock shows, cold", await c.f.evaluate(readRow));
        await steady(t, c.f, [{ view: 'all', label: 'Show: All' }, { view: 'main', label: 'Show: Main' }, { view: 'child', label: `Show: ${AGENT.description}` }, { view: 'all', label: 'Show: All' }], 'Claude Code', true);
        await shot('claude-subview-first-01-menu', { features: ['claude-subview-first'], part: EDITOR,
          expect: 'A Claude Code chat tab after a turn with one subagent. In the row under the message box, right of the row\'s middle, the filter\'s pill "Show: All" comes first of the right-hand buttons, then a grey watch icon (the prompt cache\'s clock), the information and sound buttons, then the mode and the send button at the right end. The pill\'s menu is open just above it, its right edge level with the pill\'s, listing All (checked), Main and "Look for the README". Not: the watch icon or the information button left of the pill.' });
        await c.f.evaluate(() => { const m = document.getElementById('subMenu'); if (m && !m.hidden) document.getElementById('subBtn').click(); });
        common.drewCleanly(check, await c.state(), 'the Claude Code conversation with its subagent filter');
      }
    } finally {
      await c.close();
      await sleep(300);
    }
  }

  // The same on an OpenCode page, on the fake backend.
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");').catch(() => {});
  const id = await until(() => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat" ? t.input.uri.path.split("/")[1] : null;'), 30000);
  const f = id ? await frameWith(page, '#input', 30000, id) : null;
  if (!check(!!f, 'an OpenCode conversation opens in a tab', { id })) return;
  try {
    const agent = await f.evaluate(() => document.body.dataset.agent || '');
    check(agent === 'OpenCode', "its page is an OpenCode conversation's", { agent });
    const users = () => f.evaluate(() => document.querySelectorAll('#log .msg.user').length);
    const before = await users();
    await f.fill('#input', OC_PROMPT);
    await f.press('#input', 'Enter');
    const went = await until(async () => ((await users()) > before ? true : null), 20000);
    const idle = went && await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && !!document.getElementById('subBtn') && !document.getElementById('subBtn').hidden) || null).catch(() => null), 30000);
    if (check(!!idle, 'OpenCode: the subagent demo plays and the filter\'s pill shows', await f.evaluate(readRow).catch(() => null))) {
      await steady(t, f, [{ view: 'all', label: 'Show: All' }, { view: 'main', label: 'Show: Main' }, { view: 'child', label: `Show: ${OC_CHILD}` }, { view: 'all', label: 'Show: All' }], 'OpenCode', false);
      await f.evaluate(() => { const m = document.getElementById('subMenu'); if (m && !m.hidden) document.getElementById('subBtn').click(); });
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  }
}

module.exports = { run, readRow, moved, movedFromFirst };
