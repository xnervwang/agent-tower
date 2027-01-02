// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of the chat page's timeline that Claude Code and OpenCode pages share, for test/vscode/chat/run.js on the fake
 * backend, whose demo turns (chat/test/vscode/fake-backend.js page-*) play what an engine reports:
 *   - commands moved to the background: a hollow ring while one runs, and once each ended a red dot for one that
 *     failed, a grey hollow ring for one stopped and the row's own dot for one that completed; the ring goes when the
 *     running one ends;
 *   - a reply's one-line text stays a reply, with no dot and off the calls' line, when the same reply of the model goes
 *     on with a call, as OpenCode Agent Plus drew it, so that the call coming after it moves none of its words; each
 *     row of reply text has the model after its time;
 *   - a thinking row's room after a reply's text and after an open call, and before a call and a reply's text, as in
 *     the Claude Code panel's new look;
 *   - the line joining the steps stops short of each dot, so nothing of it shows inside a hollow ring, and the rows on
 *     it never overlap, so no stretch of it is drawn twice;
 *   - the subagent filter's pill is named and hovered in the same words whichever view it shows, after the whole title
 *     of the subagent it shows when it shows one, and a subagent that ended with none of its steps says in the agent map
 *     that its transcript isn't available.
 */
const { railClear } = require('./step-rail');
const SP = require('./screen-px');
const MAP_DIALOG = require('./map-dialog');

const EDITOR = '#workbench\\.parts\\.editor';
const SUB_FILTER = 'Whose messages to show: the main conversation, or one of the subagents it ran';

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, until, sleep, frameWith } = t;
  /* One screen pixel in page pixels, more than one in a zoomed-out window. */
  let PX = 1;
  const shot = async (name, opts) => { await page.mouse.move(2, 450); await t.shot(name, opts); };
  const parts = [];
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} ran to its end`, (e && e.stack) || String(e)); }
    parts.push(what);
  };
  const openNew = async () => {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(() => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat" ? t.input.uri.path.split("/")[1] : null;'), 30000);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (f) await until(() => f.evaluate(() => !!document.body.dataset.status).catch(() => false), 20000);
    if (f) PX = await SP.screenPx(f);
    check(!!f, 'a new conversation opens in a tab for the timeline checks', { id });
    return f;
  };
  const users = (f) => f.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  const idle = (f, ms = 30000) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null).catch(() => null), ms);
  const send = async (f, text) => {
    const before = await users(f);
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    const went = await until(async () => ((await users(f)) > before ? true : null), 20000);
    await sleep(300);
    return !!went && !!(await idle(f));
  };
  /* Scrolls the log so that your last message is at its top. */
  const toLast = (f) => f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); const l = document.getElementById('log');
    if (u) l.scrollTop += u.getBoundingClientRect().top - l.getBoundingClientRect().top - 8; });
  /* The line through the steps after your last message: for each step, its place in its run, its dot's middle, where
     its line starts and ends or the stretch it leaves clear (from the row's top), the part under the dot its time
     line draws where it has one (a call between two others, whose dot is placed by its name), the row's height, and
     how far the row overlaps the row shown above it. */
  const stepLines = (f) => f.evaluate(() => {
    const px = (v) => parseFloat(v) || 0;
    const u = [...document.querySelectorAll('#log .msg.user')].pop();
    const out = [];
    let above = null;
    for (let n = u && u.nextElementSibling; n; n = n.nextElementSibling) {
      if (!n.getClientRects().length) continue;
      const box = n.getBoundingClientRect();
      if (n.dataset.steps) {
        const b = getComputedStyle(n, '::before'), a = getComputedStyle(n, '::after');
        const clear = /([\d.]+)px, (?:rgba\(0, 0, 0, 0\)|transparent) 0px, (?:rgba\(0, 0, 0, 0\)|transparent) ([\d.]+)px/.exec(a.backgroundImage);
        const meta = n.querySelector(':scope > .meta');
        const l = meta && meta.getClientRects().length ? getComputedStyle(meta, '::after') : null;
        out.push({ id: n.dataset.id, steps: n.dataset.steps, dot: px(b.top) + px(b.height) / 2, top: px(a.top), end: px(a.top) + px(a.height),
          clear: clear ? [Number(clear[1]), Number(clear[2])] : null,
          low: l && l.content !== 'none' && l.display !== 'none' ? { top: px(l.top), end: px(l.top) + px(l.height) } : null,
          height: box.height, over: above ? Math.round((above.bottom - box.top) * 100) / 100 : 0 });
      }
      above = box;
    }
    return out;
  });
  /* As the Claude Code panel's new look draws its rail: the line stops 7px short of each dot's middle, above it and
     below it, and no row on it overlaps the one above, so no stretch of it is drawn twice (lib/step-rail.js). */
  const linesClear = (rows) => railClear(rows, PX);

  // TT1. Commands moved to the background, and how each ended.
  await part('the background row checks', async () => {
    const f = await openNew();
    if (!f) return;
    const went = await send(f, 'Demo: page-bg-ends');
    const read = () => f.evaluate(() => {
      const probe = (css) => { const d = document.createElement('div'); d.style.color = css; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
      const row = (words) => {
        const r = [...document.querySelectorAll('#log .tool.tl')].find((x) => (x.querySelector('.tool-summary') || x).textContent.includes(words));
        if (!r) return null;
        const d = getComputedStyle(r, '::before');
        const state = r.querySelector(':scope > .tool-head > .tool-state');
        return { runs: r.classList.contains('bg-runs'), failed: r.classList.contains('bg-failed'), stopped: r.classList.contains('bg-stopped'), done: r.classList.contains('state-done'),
          says: state && state.getClientRects().length ? state.textContent.trim() : '', background: d.backgroundColor, style: d.borderTopStyle, width: parseFloat(d.borderTopWidth) || 0, colour: d.borderTopColor };
      };
      /* The red of a failed call's dot: on a Claude Code page the panel's error mark (chat.css --fail-dot). */
      return { fail: probe(document.body.dataset.agent === 'Claude Code' ? 'var(--cc-error-mark)' : 'var(--fail)'), muted: probe('var(--muted)'), watch: row('npm run watch'), test: row('npm test'), sleep: row('sleep 900'), docs: row('make docs') };
    });
    const clear = 'rgba(0, 0, 0, 0)';
    const r = await read();
    const ring = (x, colour) => !!x && x.style === 'solid' && x.width >= 1 && x.width <= 2 && x.background === clear && (!colour || x.colour === colour);
    check(went && !!r.watch && r.watch.runs && ring(r.watch), 'a command still running in the background starts its row with a hollow ring', r.watch);
    check(!!r.test && r.test.done && r.test.failed && !r.test.runs && r.test.background === r.fail && r.test.width === 0,
      'once a background command failed, its row has the red dot of a failed call, as in the Claude Code panel\'s new look', { row: r.test, fail: r.fail });
    check(!!r.sleep && r.sleep.done && r.sleep.stopped && !r.sleep.runs && ring(r.sleep, r.muted),
      'once one was stopped, its row has a grey hollow ring', { row: r.sleep, muted: r.muted });
    check(!!r.test && r.test.says === 'Failed' && !!r.sleep && r.sleep.says === 'Stopped',
      'the failed one says Failed at its row\'s right and the stopped one Stopped, as on a Claude Code page', { test: r.test, sleep: r.sleep });
    check(!!r.docs && r.docs.done && !r.docs.failed && !r.docs.stopped && !r.docs.runs && r.docs.width === 0 && r.docs.background !== clear && r.docs.background !== r.fail,
      'one that completed keeps the row\'s own dot', r.docs);
    const lines = await stepLines(f);
    check(went && lines.length === 4 && linesClear(lines),
      'the line joining the four rows stops 7px short of each dot\'s middle, above it and below it, as the Claude Code panel\'s new look draws its rail, so nothing of it shows inside the hollow rings', lines);
    await toLast(f);
    await shot('tt01-background-ends', { features: ['background row ends', 'step line gaps'], part: EDITOR,
      expect: 'A turn of four bash rows, each opened to its command and "Started in the background.": "Start npm run watch in the background" starts with a small hollow ring in the running blue (a circle line with the page\'s background inside), "Start npm test in the background" with a solid red dot and "Failed" at its right end, "Start sleep 900 in the background" with a grey hollow ring and "Stopped" at its right end, "Start make docs in the background" with the solid green dot of a finished call; a thin line joins the four dots, stopping a few pixels short of each dot above and below it, so that nothing of it shows inside either ring. The reply under them says npm run watch is still running, and the pill under the box reads "1 command".' });
    await send(f, 'Demo: page-bg-last');
    const ended = await until(async () => { const x = await read(); return x.watch && !x.watch.runs ? x.watch : null; }, 10000);
    check(!!ended && ended.width === 0 && ended.background !== clear, 'when the running one ends, its ring gives way to the row\'s own dot', ended);
  });

  // TT2. Remarks, by the reply of the model each text belongs to.
  await part('the remark checks', async () => {
    const f = await openNew();
    if (!f) return;
    const went = await send(f, 'Demo: page-remarks');
    const rows = await f.evaluate(() => [...document.querySelectorAll('#log .msg.reply.tl')].map((n) => {
      const meta = n.querySelector(':scope > .meta');
      return { text: (n.querySelector(':scope > .md') || n).innerText.trim(), remark: n.classList.contains('remark'), dot: getComputedStyle(n, '::before').display, steps: n.dataset.steps || '',
        meta: meta && meta.getClientRects().length ? meta.innerText.replace(/\s+/g, ' ').trim() : '' };
    }));
    /* The id of the model the conversation runs on, as the page writes it after a row's time. */
    const model = await f.evaluate(() => String((document.getElementById('model') || { dataset: {} }).dataset.current || '').split('/').pop());
    const of = (words) => rows.find((r) => r.text.startsWith(words)) || null;
    const first = of('Checking the test first.'), ends = of('That is all this reply says.'), last = of('Both are read');
    check(went && !!first && !first.remark && first.dot === 'none' && !first.steps,
      'a one-line text before a call of the same reply of the model stays a reply: no dot, off the line of the calls', first);
    check(!!ends && !ends.remark && ends.dot === 'none' && !ends.steps && !!last && !last.remark,
      'nor is one that ends its reply, the next reply starting with a call', { ends, last });
    check(!!model && [first, ends, last].every((r) => !!r && /\d\d:\d\d:\d\d/.test(r.meta) && r.meta.endsWith(model)),
      'each row of reply text has its time and the model after it', { model, rows: [first, ends, last] });
    await toLast(f);
    await shot('tt02-remarks', { features: ['reply remarks'], part: EDITOR,
      expect: 'A turn whose first line "Checking the test first." has no dot and starts at the column\'s left edge, as the other replies do, above the read row; the next line "That is all this reply says." has no dot either, though a bash row follows it; then the bash row and the last reply "Both are read: the notes and the source folder." Over each line of reply text, on a line of its own, its time and the model\'s id (fake-small); the first two with their delay ("0s ·") between them, the last, which ends the turn, with the turn\'s figures there instead, which leave out a duration under a second.' });
  });

  // TT3. A thinking row's room after a reply's text and after an open call.
  await part('the thinking row checks', async () => {
    const f = await openNew();
    if (!f) return;
    const went = await send(f, 'Demo: page-think-rows');
    await f.evaluate(() => { const c = [...document.querySelectorAll('#log .tool.tl')].pop(); if (c && !c.classList.contains('open')) c.querySelector('.tool-head').click(); });
    await until(() => f.evaluate(() => { const c = [...document.querySelectorAll('#log .tool.tl')].pop(); const b = c && c.querySelector(':scope > .tool-body');
      return (!!b && c.classList.contains('open') && b.getClientRects().length > 0) || null; }), 5000);
    const m = await f.evaluate(() => {
      const at = (e) => e.getBoundingClientRect();
      const dot = (e) => at(e).top + (parseFloat(getComputedStyle(e, '::before').top) || 0) + 3.5;
      const shown = (e) => !!e && e.getClientRects().length > 0;
      /* The time line written over a call's name, which the call's dot sits under, level with the name. */
      const stamp = (e) => { const x = e.querySelector(':scope > .meta'); return shown(x) ? at(x).height : 0; };
      const nameMid = (e) => { const x = e.querySelector(':scope > .tool-head .tool-name'); return x ? at(x).top + at(x).height / 2 : null; };
      const near = (e, way) => { let n = e && e[way]; while (n && !shown(n)) n = n[way]; return n; };
      const [t1, t2] = [...document.querySelectorAll('#log details.reasoning.tl')].slice(-2);
      const words = near(t1, 'previousElementSibling'), call = near(t1, 'nextElementSibling'), reply = near(t2, 'nextElementSibling');
      const md = (e) => e && e.querySelector(':scope > .md');
      const lastPart = (e) => { const x = md(e); return x ? x.lastElementChild || x : null; };
      const firstPart = (e) => { const x = md(e); return x ? x.firstElementChild || x : null; };
      /* Where a reply's row starts: its first line, the time line over its words where it has one (chat.js puts it
         there on every page), else its words. */
      const start = (e) => { const x = e.querySelector(':scope > .meta'); const w = firstPart(e);
        return shown(x) && at(x).bottom <= at(w).top + 1 ? at(x).top : at(w).top; };
      /* Where a reply's row ends: under the row under its words, its time line's or, with the time line over the words,
         that of its Copy and Bookmark, which keeps the same room whether or not they show. */
      const end = (e) => {
        const w = lastPart(e);
        const under = [e.querySelector(':scope > .meta'), e.querySelector(':scope > .reply-acts')].filter((x) => shown(x) && at(x).top >= at(w).bottom - 4);
        return Math.max(at(w).bottom, ...under.map((x) => at(x).bottom));
      };
      if (!t1 || !t2 || !words || !call || !reply || !words.matches('.msg.reply.tl') || !call.matches('.tool.tl.open') || !reply.matches('.msg.reply.tl')
        || near(call, 'nextElementSibling') !== t2) return { rows: [...document.querySelectorAll('#log > *')].map((e) => e.className) };
      const n = nameMid(call);
      return { wordsToThink: dot(t1) - end(words), thinkToCall: dot(call) - dot(t1), callStamp: stamp(call), callToName: n === null ? null : dot(call) - n,
        callToThink: dot(t2) - at(call.querySelector('.tool-body')).bottom, thinkToWords: start(reply) - dot(t2) };
    });
    const near = (v, want) => typeof v === 'number' && Math.abs(v - want) <= 1.5;
    /* The call's dot is on its name, under the time line written over it: the panel's 30px is to where the name's line
       starts the row, so the time line's height comes on top of it. A reply's 30px is to its first line, its time line
       over its words. */
    check(went && near(m.wordsToThink, 30.3) && near(m.thinkToCall - m.callStamp, 30) && SP.near(m.callToName, 0, PX) && near(m.callToThink, 24.1) && near(m.thinkToWords, 30.3),
      'as in the Claude Code panel\'s new look, a thinking row\'s dot is about 30px below the row under a reply\'s words and 24px below an open call\'s box, the reply\'s first line, its time line over its words, is 30px below its dot, and so is the call after it but for the time line written over the call\'s name, the call\'s dot level with that name', m);
    const lines = await stepLines(f);
    check(went && lines.length === 3 && linesClear(lines),
      'the thinking row under the open call meets the call\'s row without overlapping it, so the line through them is not drawn twice there, and it stops 7px short of each dot', lines);
    await toLast(f);
    await shot('tt03-thinking-rows', { features: ['thinking row spacing', 'step line gaps'], part: EDITOR,
      expect: 'A turn: the reply line "The folder holds README.md, notes.txt and src with sum.js in it.", then a thinking row with a grey dot ("Thought for 1s" and an arrow), a bash row "Show the sum" under its small grey line of times and figures, its green dot level with the name and not with that line, opened to its box with "$ cat src/sum.js" and its output, a second thinking row under that box, and the reply "The sum adds its two numbers and returns the total." Spaced as in the Claude Code panel\'s new look: each thinking row\'s dot is about 30px below the reply\'s words above it, and about 24px below the bash row\'s open box; the last reply\'s words are about 30px below the thinking row\'s dot over them, and the bash row\'s name about 30px and its time line\'s height. So the empty room above a thinking row is not the same as below it. The thin line down the left side that joins the three dots is one even grey, with no brighter stretch where the open box ends, and stops a few pixels short of each dot.' });
  });

  // TT4. The subagent filter's pill, and a subagent whose transcript was not read.
  await part('the subagent checks', async () => {
    const f = await openNew();
    if (!f) return;
    await send(f, 'Demo: subagent');
    const pill = () => f.evaluate(() => { const b = document.getElementById('subBtn'); return b && !b.hidden ? { text: b.textContent.trim(), title: b.title, label: b.getAttribute('aria-label'), margin: getComputedStyle(b).margin } : null; });
    const pick = async (view) => {
      await f.click('#subBtn');
      const rows = await until(() => f.evaluate(() => { const m = document.getElementById('subMenu'); return m && !m.hidden
        ? [...m.querySelectorAll('.menu-item')].map((r) => ({ view: r.dataset.view, name: (r.querySelector('.menu-name') || r).textContent.trim() })) : null; }), 5000);
      const row = (rows || []).find((r) => (view === 'child' ? r.view !== 'all' && r.view !== 'main' : r.view === view));
      if (row) await f.click(`#subMenu .menu-item[data-view="${row.view}"]`);
      await sleep(300);
      return { view: row && row.view, name: row && row.name, entries: rows && rows.map((r) => r.view), pill: await pill() };
    };
    const all = await until(pill, 10000);
    const main = await pick('main');
    const child = await pick('child');
    const back = await pick('all');
    /* The pill says what it shows after "Show: ". Showing one subagent, it has its title, which it may cut, so the
       pill's words come whole before the name. */
    const named = (p, title) => !!p && p.title === (title ? `${title}\n${SUB_FILTER}` : SUB_FILTER) && p.label === p.title;
    check(named(all) && named(main.pill) && named(back.pill) && !!child.view && !!child.name && !!child.pill && child.pill.text === `Show: ${child.name}` && named(child.pill, `Show: ${child.name}`)
      && all.text === 'Show: All' && main.pill.text === 'Show: Main' && back.pill.text === 'Show: All',
      'the subagent filter\'s pill reads Show: All, Show: Main or Show: and the subagent\'s title, and is named and hovered "Whose messages to show: …" after those words when it shows one subagent', { all, main, child, back });
    check(!!all && all.margin === '0px', 'the pill has no margin of its own, as on a Claude Code page (claude-sub-rows.css)', all);
    await f.click('#subBtn');
    await shot('tt04-subagent-pill', { features: ['subagent filter'], part: EDITOR,
      expect: 'Under the message box the subagent filter\'s pill reads "Show: All", and its menu is open above it, listing All, Main and the subagent "Look through the notes".' });
    await f.press('#input', 'Escape').catch(() => {});
    await f.evaluate(() => { const m = document.getElementById('subMenu'); if (m && !m.hidden) document.getElementById('subBtn').click(); });

    await send(f, 'Demo: page-sub-empty');
    const map = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden ? b.querySelector('summary').textContent : null; }), 10000);
    if (map) await f.click('#background summary');
    const card = await until(() => f.evaluate(() => {
      const c = [...document.querySelectorAll('#background .map-card[data-detail]')].find((x) => x.textContent.includes('Count the notes'));
      if (!c) return null;
      /* The row as a Claude Code page lays it out in two lines (claude-sub-rows.css), its counts no box of their own. */
      const nums = c.querySelector(':scope > .map-nums');
      const laid = { display: getComputedStyle(c).display, wrap: getComputedStyle(c).flexWrap, nums: nums ? getComputedStyle(nums).display : null };
      c.click();
      return { text: c.textContent.replace(/\u00a0/g, ' '), laid };
    }), 10000);
    check(!!card && card.laid.display === 'flex' && card.laid.wrap === 'wrap' && (card.laid.nums === null || card.laid.nums === 'contents'),
      'the subagent\'s row in the agent map is laid out in two lines as on a Claude Code page, its counts at the right of the second', card && card.laid);
    const none = await until(() => f.evaluate(() => {
      const n = document.querySelector('#background .map-sub .map-sub-none');
      return n ? { text: n.textContent, role: n.getAttribute('role'), details: document.querySelector('#background .map-sub').innerText.replace(/\s+/g, ' ').slice(0, 300) } : null;
    }), 5000);
    check(!!map && !!card && !!none && none.text === 'This agent’s transcript isn’t available.' && none.role === 'status',
      'a subagent that ended with none of its steps in the log says in its agent map details that its transcript isn\'t available, as the Claude Code panel does', { map, card, none });
    /* The details as a user reaches them on this page: the agent map in the conversation's place, its tables with Show
       ended ticked, since the subagent has ended, and a click on its row, which shows its details beside them. */
    await MAP_DIALOG.leave(f);
    const tables = await MAP_DIALOG.table(f);
    await f.evaluate(() => { const b = document.querySelector('#mapView .mv-all input'); if (b && !b.checked) b.click(); });
    const side = tables ? await MAP_DIALOG.pick(f, /Count the notes/) : '';
    const seen = await until(() => f.evaluate(() => {
      const d = document.body.classList.contains('map-pane') ? document.querySelector('#background[open] .map-dialog') : null;
      const n = d ? d.querySelector('.map-sub-none') : null;
      return n && n.getClientRects().length ? n.textContent : null;
    }), 5000);
    check(tables && side === 'details' && seen === 'This agent’s transcript isn’t available.',
      'with Show ended ticked, a click on its row in the agent map\'s tables shows its details beside them, with that line in sight', { tables, side, seen });
    await shot('tt05-transcript-unavailable', { features: ['subagent transcript unread'], part: EDITOR,
      expect: 'The agent map in the conversation\'s place, its tables shown with Show ended ticked at the top right, and beside them the details of the subagent "Count the notes": a state line starting "Finished", its kind "general", its report "notes.txt has one line." in a box, the Prompt, then the line "This agent’s transcript isn’t available." in small grey type, and a "Show in conversation" button. The message box is under them.' });
    await MAP_DIALOG.leave(f);
  });

  return parts;
}

module.exports = { run };
