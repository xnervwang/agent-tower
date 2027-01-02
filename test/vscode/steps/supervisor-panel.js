// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* Closing, reopening and archiving another agent's conversation (docs/protocol.md, closeConversation(),
   resumeConversation() and archive()). The step calls them through the interface, as Agent Tower's relay does for a
   supervisor. */
/* The Supervisor panel (src/supervisors/view.js). The Codex stand-in offers its conversations as supervisors for this
   step, so the conversation in front can supervise the others. */
module.exports = {
  order: 900,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const API = 'const api = vscode.extensions.getExtension("xnervwang.agent-tower").exports.agentTower;';
    const VIEW_ID = 'agentTower.supervisor';
    /* A wait Playwright gives no time limit of its own (a page read, the pointer's moves) ends with an error naming what
       it waited for (chat/test/hang-guard.js within), marked `stuck`. */
    const { within } = require(path.join(__dirname, '..', '..', 'chat', 'test', 'hang-guard'));
    const WAIT_MS = 30000;
    const bounded = (promise, what, ms = WAIT_MS) => within(promise, ms, what, { linger: false })
      .catch((e) => { if (/still waiting after/.test(String(e && e.message))) e.stuck = true; throw e; });
    await src('return src.configure({ supervise: true, canDeliver: true, outcome: { outcome: "submitted" } });');
    await conversations([conv('svp-lead', 'Release supervisor', 'idle', 'stopped'), conv('svp-a', 'Port the parser', 'working', 'working'),
      conv('svp-b', 'Docs pass', 'idle', 'stopped')]);
    const frameOf = (title) => until(async () => {
      for (const f of page.frames()) {
        try { if (await bounded(f.evaluate((t) => { const h = document.querySelector('#body .who .t'); return !!h && (h.dataset.full || h.textContent) === t; }, title), 'a frame of the window', 10000)) return f; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 20000, 300);
    let roomy = true;
    try {
      await openConv('svp-a');
      await openConv('svp-b');
      await openConv('svp-lead');
      await frontIs('Release supervisor');
      /* The entry is <pid>-<machine>.json, the machine named for the extension host's pid domain. */
      const entries = path.join(profile.shared, 'supervisors', 'windows');
      const hostPid = await call('return process.pid;');
      const kept = await until(() => { try { return fs.readdirSync(entries).find((n) => n.startsWith(`${hostPid}-`) && n.endsWith('.json')) || null; } catch (_) { return null; } }, 90000, 500);
      check(!!kept, 'the window keeps the supervisors in the shared folder and writes its entry beside the table', { entries, hostPid });
      await exec(`${VIEW_ID}.focus`);
      /* Room for the whole list in the pictures; put back at the end. */
      roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
      if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
      let f = await frameOf('Release supervisor');
      check(!!f, 'the Supervisor panel opens in the bottom panel about the conversation in front', f ? 'found' : 'no frame');
      if (!f) return;
      const rows = () => f.evaluate(() => [...document.querySelectorAll('li.row')].map((li) => ({ title: li.querySelector('.name').textContent,
        ticked: li.querySelector('input[data-key]').checked, role: (li.querySelector('.role') || { textContent: '' }).textContent })));
      const before = await until(async () => { const r = await rows(); return r.length === 2 && r; }, 15000, 300);
      check(!!before && before.every((r) => !r.ticked) && sameList(before.map((r) => r.title).sort(), ['Docs pass', 'Port the parser']),
        'it lists the other two open conversations in their agent\'s group, none ticked', before);
      /* The conversation in front is a Codex one: the panel is its own list, with no word of choosing it in the box first. */
      const ownList = await f.evaluate(() => ({ boxes: document.querySelectorAll('li.row input[data-key]').length, text: document.body.innerText }));
      check(ownList.boxes === 2 && !/choose it under Supervisor/i.test(ownList.text),
        'with a Codex conversation in front, the panel gives it its own list to tick, and does not send the user to the Supervisor box first', ownList);
      const heads = await f.evaluate(() => [...document.querySelectorAll('.ghead .gname')].map((g) => g.textContent));
      check(sameList(heads, ['Codex']), 'a Codex conversation is grouped under its agent, whichever window shows it', heads);
      /* The box offers only the conversations counted as open, and the one in front was opened last: it is read once it
         offers all three, or as it stands after a few seconds. */
      const readBox = () => f.evaluate(() => { const b = document.querySelector('select[data-subject]'); return b ? { title: b.title, chosen: b.options[b.selectedIndex].text, all: [...b.options].map((o) => o.text) } : null; });
      const box = (await until(async () => { const b = await readBox(); return b && b.all.length >= 4 ? b : null; }, 10000, 300)) || await readBox();
      check(!!box && box.title === 'The conversation whose list this is' && box.chosen === 'The conversation in front' && box.all[0] === 'The conversation in front'
        && sameList(box.all.slice(1).sort(), ['Docs pass (Codex)', 'Port the parser (Codex)', 'Release supervisor (Codex)']),
      'a Supervisor box at the top offers The conversation in front, chosen, and each conversation that can supervise as its title and agent', box);
      await look('supervisor-panel', { expect: 'The bottom panel shows the Supervisor tab. Its first line reads Supervisor followed by a drop-down box that shows The conversation in front. The next line reads Release supervisor manages no conversations, the title in full, followed on the same line, or together on the line under it where the line has no room for them, by two switches, All, including new ones and New conversations, both off, the buttons Select all and Clear, and the button Archive closed plan rows, greyed out. Under it a group headed Codex, the agent of the stand-in conversations, with an unticked box before the name and 0/2 after it, holds two rows, Docs pass and Port the parser, each with an unticked checkbox, its title in the link colour and, at the right end of the row in grey, how long ago it was active (such as just now); Port the parser has a green dot before its title.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* Where the heading's line has no room for the whole title, the panel cuts it to the letters that fit: its box hides
         no letter, the words after it come one gap (the heading's column gap) after the ellipsis where they are on its
         line, and the whole title is its hover. */
      const head = await f.evaluate(() => {
        const who = document.querySelector('#body .who'), t = who.querySelector('.t'), said = who.querySelector('.said');
        const r = document.createRange();
        r.selectNodeContents(t);
        const words = r.getBoundingClientRect(), after = said.getBoundingClientRect(), box = t.getBoundingClientRect();
        const oneLine = Math.abs(after.top - words.top) < words.height / 2;
        return { text: t.textContent, full: t.dataset.full || t.textContent, hover: t.title, hidden: t.scrollWidth > t.clientWidth, oneLine,
          gap: Math.round(((oneLine ? after.left : box.right) - words.right) * 10) / 10, want: oneLine ? Math.round(parseFloat(getComputedStyle(who).columnGap) * 10) / 10 : 0 };
      });
      check(head.full === 'Release supervisor' && !head.hidden && Math.abs(head.gap - head.want) <= 0.5
        && (head.text === head.full ? !head.hover : head.text.endsWith('…') && head.full.startsWith(head.text.slice(0, -1)) && head.hover === head.full),
      'the heading\'s title hides no letter in its box: whole, or cut to its first letters and an ellipsis with the words after it one gap away and the whole title as its hover', head);
      await f.click('input[data-key="codex:svp-a"]');
      const after = await until(async () => { const r = await rows(); const a = r.find((x) => x.title === 'Port the parser'); return a && a.ticked && a.role === 'Lead' && r; }, 15000, 300);
      const stewards = await call(`${API} return api.stewardsOf('codex', 'svp-a');`);
      check(!!after && sameList((stewards || []).map((s) => [s.sessionId, s.lead, s.title]), [['svp-lead', true, 'Release supervisor']]),
        'a tick in the panel makes the conversation in front its lead supervisor, which the core\'s stewardsOf() reports', { after, stewards });
      /* The heading's words with the whole title, which the panel may have cut short in a narrow line. */
      const count = await f.evaluate(() => { const w = document.querySelector('.who').cloneNode(true), t = w.querySelector('.t'); if (t && t.dataset.full) t.textContent = t.dataset.full; return w.textContent; });
      /* The supervisor's gold crown icon, drawn in the page (an SVG), right after the title. */
      const icon = await f.evaluate(() => {
        const c = document.querySelector('#body .who .steward svg'), t = document.querySelector('#body .who .t');
        if (!c || !t) return null;
        const r = c.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), after: r.left >= tr.right - 1, gold: c.innerHTML.includes('#FFD84A'), crown: !!document.querySelector('#body .crown') };
      });
      check(/^Release supervisor manages 1 conversation\b/.test(count) && !!icon && icon.w === 16 && icon.h === 16 && icon.after && icon.gold && !icon.crown,
        "and the heading counts it, the supervisor now with its gold crown icon drawn right after its title", { count, icon });
      /* Archive closed plan rows hands the core the conversations on the list, whose one dialog lists each with rows to move.
         Port the parser gets a plan with a closed row for it. The stand-in's conversation ids are not of the shape a Codex
         plan is named by, so once Archive is chosen the notice says Port the parser was not archived and why;
         test/parts/46s-archive-closed-rows.js archives real plans. The plan goes again after. */
      const archive = () => f.evaluate(() => { const b = document.querySelector('button[data-act="archivePlans"]'); return b ? { text: b.textContent, off: b.disabled, hover: b.title } : null; });
      const archiveOn = await until(async () => { const b = await archive(); return b && !b.off && b; }, 10000, 300);
      check(!!archiveOn && archiveOn.text === 'Archive closed plan rows' && /^Moves the closed rows of the plans of the conversations on this list/.test(archiveOn.hover),
        'with a conversation on the list, Archive closed plan rows in the heading can be pressed, and its hover says what it does', archiveOn || await archive());
      const svpPlan = path.join(profile.plans, 'svp-a.json');
      writePlan('svp-a', { nodes: [{ title: 'Read the old parser', state: 'done', since: iso(Date.now() - 60e3), closed: iso(Date.now() - 60e3) },
        { title: 'Port the parser', state: 'doing', since: iso(Date.now() - 60e3) }] });
      try {
        await f.click('button[data-act="archivePlans"]');
        const asked = await until(dialog, 10000, 200);
        check(!!asked && asked.message === 'Archive 1 closed row of 1 conversation?' && asked.detail.includes('"Port the parser": 1 closed row')
          && asked.detail.includes('closed folder beside it') && asked.buttons.includes('Archive'),
        'a press opens one dialog that lists each conversation on the list with rows to move and how many, and where they go', asked);
        await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Archive$/ }).first().click({ timeout: 10000 });
        const archived = await toastWith('Not archived: "Port the parser"');
        check(!!archived, 'Archive there runs Archive Closed Rows on those plans, whose notice names the one its plugin refused', archived || await toasts());
      } finally { fs.rmSync(svpPlan, { force: true }); fs.rmSync(path.join(profile.plans, 'closed', 'svp-a.json'), { force: true }); }
      await look('supervisor-panel-ticked', { expect: 'The same Supervisor view: the box still shows The conversation in front, and the line under it now reads Release supervisor manages 1 conversation, the title in full with a small icon right after it, before the word manages: a green square with a bright gold crown on it in place of the letter. Port the parser is ticked, with an orange bold Lead before its dot and, after its title, what it is doing (idle or working); Docs pass is unticked and a little fainter; the group\'s count reads 1/2 and its box shows a dash for part ticked.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* The Lead mark's explanation shows while the pointer is on it, in a box the page draws in VS Code's hover colours above
         or below the mark; the mark carries no native title, and moving off takes the
         box away. */
      await f.hover('li.row .role.lead');
      const tip = await until(() => f.evaluate(() => {
        const b = document.querySelector('[data-sup-why]'), lead = document.querySelector('li.row .role.lead');
        if (!b || !lead) return null;
        const r = b.getBoundingClientRect(), l = lead.getBoundingClientRect(), s = getComputedStyle(b);
        return { text: b.textContent, why: lead.dataset.why, title: lead.getAttribute('title'), bg: s.backgroundColor, border: s.borderTopStyle,
          clear: r.bottom <= l.top + 0.5 || r.top >= l.bottom - 0.5, shown: r.width > 0 && r.height > 0 };
      }), 5000, 200);
      check(!!tip && tip.shown && tip.text === tip.why && /^This supervisor leads it/.test(tip.text) && tip.title === null && tip.bg !== 'rgba(0, 0, 0, 0)'
        && tip.border === 'solid' && tip.clear,
      'pointing at Lead shows its explanation in a box of the hover colours beside the mark, with no native title on it', tip);
      await look('supervisor-panel-hover', { expect: 'The same Supervisor view with the pointer on the orange Lead of Port the parser: a small box with a thin border, in the theme\'s hover colours, sits just above or below Lead and reads This supervisor leads it: only the lead acts on a conversation, and the other supervisors that manage it observe it, wrapped over a few lines; the rest of the panel is as before.' },
        page.locator('#workbench\\.parts\\.panel'));
      await f.hover('.who');
      check(!!(await until(() => f.evaluate(() => !document.querySelector('[data-sup-why]')), 5000, 200)), 'and moving off takes the box away');
      /* Conversations whose changes overlap now, as the place that sends the notices writes it beside the table
         (src/supervisors/overlap-marks.js): Port the parser with Release supervisor in one working tree and with Docs pass
         on another branch. A row that overlaps has two sheets and the count of those conversations, after its time, in
         the eye's fainter colour, focusable, its box saying what the count counts, then each conversation, where it is and
         the files; in a dark and a light theme. The file stays through the widths below, then goes. */
      const ovFile = path.join(profile.shared, 'supervisors', 'overlaps-now.check.1.json');
      const ovAt = Date.now(), A = 'codex:svp-a', B = 'codex:svp-b', LEAD = 'codex:svp-lead';
      fs.writeFileSync(ovFile, JSON.stringify({ v: 1, at: ovAt, titles: { [A]: 'Port the parser', [B]: 'Docs pass', [LEAD]: 'Release supervisor' }, pairs: [
        { kind: 'branch', a: A, b: B, at: ovAt, active: { [A]: ovAt, [B]: ovAt }, trees: { [A]: { root: '/work/parser', branch: 'parser' }, [B]: { root: '/work/docs', branch: 'docs' } },
          files: ['src/lexer.js', 'src/parser.js', 'src/tokens.js'], n: 3 },
        { kind: 'tree', a: A, b: LEAD, at: ovAt, active: { [A]: ovAt, [LEAD]: ovAt }, trees: { [A]: { root: '/work/parser', branch: 'parser' }, [LEAD]: { root: '/work/parser', branch: 'parser' } },
          touched: { [A]: [['src/parser.js', ovAt]], [LEAD]: [['docs/notes.md', ovAt], ['src/parser.js', ovAt]] } }] }));
      const marksNow = () => f.evaluate(() => Object.fromEntries([...document.querySelectorAll('li.row')].map((li) => {
        const o = li.querySelector('.ovl'), when = li.querySelector('.when'), name = li.querySelector('.name');
        if (!o) return [name.textContent, null];
        const svg = o.querySelector('svg').getBoundingClientRect(), r = o.getBoundingClientRect();
        return [name.textContent, { n: o.querySelector('.n').textContent, label: o.getAttribute('aria-label'), tab: o.getAttribute('tabindex'), after: r.left >= when.getBoundingClientRect().right - 1,
          icon: [Math.round(svg.width), Math.round(svg.height)], colour: getComputedStyle(o).color, link: getComputedStyle(name).color, text: getComputedStyle(li).color }];
      })));
      const ov = await until(async () => { const x = await marksNow(); return x['Port the parser'] && x['Docs pass'] && x; }, 15000, 300);
      const pa = (ov || {})['Port the parser'] || {}, pb = (ov || {})['Docs pass'] || {};
      check(!!ov && pa.n === '2' && pb.n === '1' && pa.tab === '0' && pa.after && pa.icon[0] >= 12 && pa.icon[0] <= 18 && pa.icon[0] === pa.icon[1]
        && pa.label === 'Its changes overlap with 2 other conversations: Release supervisor, Docs pass' && pb.label === 'Its changes overlap with 1 other conversation: Port the parser'
        && pa.colour !== pa.link && pa.colour !== pa.text,
      'a row whose changes overlap others has two sheets at the text\'s size and the count of those conversations after its time, focusable, named for a screen reader, in a fainter colour than the row\'s words and not the link colour', ov);
      const popOf = () => f.evaluate(() => { const p = [...document.querySelectorAll('li.row .ovl .pop')].find((x) => getComputedStyle(x).display !== 'none'); const li = p && p.closest('li'); const r = p && p.getBoundingClientRect();
        return p ? { row: li.querySelector('.name').textContent, text: p.innerText, inside: r.right <= innerWidth + 0.5 && r.left >= -0.5 } : null; });
      /* Port the parser's mark, found by its own name: Docs pass's box names Port the parser too. */
      const ovMark = f.locator('li.row .ovl[aria-label^="Its changes overlap with 2 other conversations"]');
      await ovMark.focus();
      const byKey = await until(popOf, 5000, 200);
      check(!!byKey && byKey.row === 'Port the parser', 'the keyboard focus on it opens its box as the pointer does', byKey);
      await ovMark.hover();
      const pop = await until(popOf, 5000, 200);
      const lines = pop ? pop.text.split('\n').map((l) => l.trim()).filter(Boolean) : [];
      check(!!pop && pop.inside && sameList(lines, ['Its changes overlap with 2 other conversations', 'Release supervisor', 'Same working tree, /work/parser: edits and commits there can pick up each other\'s changes',
        'Both changed:', 'src/parser.js', 'Docs pass', 'Branch docs in /work/docs: these files meet when the two branches are merged', 'Both changed:', 'src/lexer.js', 'src/parser.js', 'src/tokens.js']),
      'its box says first what the count counts, then each conversation with its working tree or branch and the files both changed, inside the panel', pop);
      const ovSpec = (tone) => ({ expect: `The Supervisor view in a ${tone} theme with the pointer on a small mark at the right end of Port the parser's row, after its time: two sheets of paper, one over the other, and the number 2, in the same faint grey as the time, not yellow, orange or red. Docs pass's row has the same mark with 1. Under Port the parser's mark a box in the theme's hover colours reads Its changes overlap with 2 other conversations; then Release supervisor in the link colour, Same working tree, /work/parser: edits and commits there can pick up each other's changes, Both changed: and src/parser.js; then Docs pass, Branch docs in /work/docs: these files meet when the two branches are merged, Both changed: and src/lexer.js, src/parser.js, src/tokens.js, each path on a line of its own. Nothing is cut off at the panel's edge.` });
      await look('supervisor-panel-overlap-dark', ovSpec('dark'), page.locator('#workbench\\.parts\\.panel'));
      await theme(THEMES.light);
      await sleep(800);
      await ovMark.hover();
      await until(popOf, 5000, 200);
      await look('supervisor-panel-overlap-light', ovSpec('light'), page.locator('#workbench\\.parts\\.panel'));
      await theme(THEMES.dark);
      await f.hover('.who');
      /* The background work a conversation of this window's chat pages started that ended without finishing, as those
         pages hear of it from its events (src/supervisors/window-events.js, src/views.js), with the conversation host not
         carrying the supervisors out, while the conversation is still in its turn: its lead is not told of it, as that
         turn sees how the work ended (test/parts/64v-supervisor-bg-session-ended.js covers a conversation that has
         stopped, told once). */
      const toldBefore = (await answers()).length;
      await call(`const bus = require(require('path').join(vscode.extensions.getExtension('xnervwang.agent-tower').extensionPath, 'src', 'supervisors', 'window-events.js'));
        const send = (ev) => bus.emit({ key: 'codex:svp-a', ev: Object.assign({ at: Date.now() }, ev) });
        send({ type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'for j in 2a2a2a2a; do "$CC" rm $j; done' } });
        for (const [id, title] of [['8ad5c2bf', 'sleep-900'], ['2a2a2a2a', 'own']]) {
          send({ type: 'background', kind: 'session', id, title, status: 'running' });
          send({ type: 'background', kind: 'session', id, title, status: 'done', outcome: 'stopped' });
        }
        const sid = '5b5b5b5b-1111-4222-8333-444455556666';
        send({ type: 'background', kind: 'worker', id: 'worker:' + sid, sessionId: sid, title: 'worker', status: 'running', state: 'busy' });
        send({ type: 'background', kind: 'worker', id: 'worker:' + sid, sessionId: sid, title: 'worker', status: 'done', outcome: 'ended', finished: false });
        return true;`);
      await new Promise((r) => setTimeout(r, 10000));
      const endedTold = (await answers()).slice(toldBefore).filter((a) => a.sessionId === 'svp-lead').map((a) => a.text).join('\n');
      check(!/8ad5c2bf|5b5b5b5b|2a2a2a2a/.test(endedTold),
        'with the window carrying the supervisors out, the lead is not told of background work that ended without finishing while the conversation is still in its turn',
        endedTold);
      /* The heading at the panel's widths, from as wide as the window allows (at most 1138 px) down to 290 px every 30 px:
         the panel moved beside the editor, the side bars closed, and narrowed by dragging the edge between the editor
         and it. At every width the title is whole, the heading's words being narrower than the panel, and the two
         switches and the two buttons are either after them on their line or together on the lines under them, none past
         the panel's right edge. A picture of the panel at each width goes to shots/supervisor-widths/. All put back
         after.
         Each wait here that has no time limit of its own (the page reads and the pointer's moves) has WAIT_MS. One that
         runs out fails the step with what it waited for and whether the window's page was visible, keeps a picture of
         the window and, on macOS, where the two slots of one virtual machine share one desktop, of the whole screen
         (stuck-window.png, stuck-screen.png), and ends the step there. */
      const shownAs = () => bounded(page.evaluate(() => document.visibilityState), 'reading whether the window\'s page is visible').catch((e) => `unknown (${e.message})`);
      const partOpen = (id) => bounded(page.evaluate((x) => { const e = document.getElementById(x); return !!e && e.offsetWidth > 0 && e.offsetHeight > 0; }, id), `reading whether ${id} is open`);
      const maxed = await bounded(page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; }), 'reading whether the panel is maximized');
      const sideOpen = await partOpen('workbench.parts.sidebar'), auxOpen = await partOpen('workbench.parts.auxiliarybar');
      const widthsDir = path.join(shotsDir, 'supervisor-widths');
      fs.mkdirSync(widthsDir, { recursive: true });
      const pageWidth = () => bounded(f.evaluate(() => innerWidth), 'reading the width of the panel\'s page').catch((e) => { if (e.stuck) throw e; return 0; });
      /* Drags the edge between the editor and the panel until the panel's page is about `want` px wide, or as close as
         the window lets it be; its width after. */
      const panelWidth = async (want) => {
        for (let i = 0; i < 4; i++) {
          const now = await pageWidth();
          if (!now || Math.abs(now - want) <= 2) return now;
          const edge = await bounded(page.evaluate(() => {
            const pr = document.getElementById('workbench.parts.panel').getBoundingClientRect();
            const sr = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
              .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - pr.left) < 4);
            return sr && { x: (sr.left + sr.right) / 2, y: pr.top + pr.height / 2 };
          }), 'finding the edge between the editor and the panel');
          if (!edge) return now;
          await bounded(page.mouse.move(edge.x, edge.y), `the pointer moving onto the edge between the editor and the panel, to make the panel ${want} px wide`);
          await bounded(page.mouse.down(), 'the pointer pressing that edge');
          await bounded(page.mouse.move(edge.x - (want - now), edge.y, { steps: 8 }), `the pointer dragging that edge from ${now} px to ${want} px`);
          await bounded(page.mouse.up(), 'the pointer letting go of that edge');
          await bounded(page.mouse.move(5, 5), 'the pointer moving off the panel');
          await sleep(300);
        }
        return pageWidth();
      };
      /* The title as drawn, where the five controls are (`beside` its words when all five are on their line, `under` when
         all five are below it, `split` otherwise) and how far the furthest of them reaches past the panel's padding. */
      const headAt = () => bounded(f.evaluate(() => {
        const who = document.querySelector('#body .who'), t = who && who.querySelector('.t');
        const parts = [...document.querySelectorAll('#body .head label.every, #body .head .acts button')].map((e) => e.getBoundingClientRect());
        if (!t || parts.length !== 5) return null;
        const w = who.getBoundingClientRect(), mid = (r) => (r.top + r.bottom) / 2;
        const right = Math.max(w.right, ...parts.map((r) => r.right));
        return { width: innerWidth, title: t.textContent, full: t.dataset.full || t.textContent,
          place: parts.every((r) => Math.abs(mid(r) - mid(w)) < 4) ? 'beside' : parts.every((r) => r.top >= w.bottom - 1) ? 'under' : 'split',
          over: Math.round((right - (document.body.getBoundingClientRect().right - parseFloat(getComputedStyle(document.body).paddingRight))) * 10) / 10 };
      }), 'reading the heading of the panel');
      const headSpec = (got) => ({ expect: `The Supervisor view beside the editor, about ${got} pixels wide. Its line under the Supervisor box reads Release supervisor manages 1 conversation with the title in full, not cut short by an ellipsis, and a small icon right after it, before the word manages (which may go onto the line under the title where the view is narrow): a green square with a bright gold crown on it in place of the letter. The two switches, All, including new ones and New conversations, the buttons Select all and Clear, and the button Archive closed plan rows come after it, on the same line or together on the lines under it, wrapping among themselves where narrow; none of them is cut off at the view's right edge. Under them the Codex group with its two rows, each ending with its time and a small mark of two sheets of paper with a number (2 for Port the parser, 1 for Docs pass), inside the view; where the line is short of room the row's title is cut with an ellipsis, not the mark. ${got <= 420 ? 'The panel being 420 pixels wide or narrower, the ticked row Port the parser has its state "working" on a line of its own under its title, starting under the title, so that row is two lines high; Docs pass, not ticked, is one line.' : 'Each row is on one line.'}` });
      const seenAt = [];
      let stuck = null;
      try {
        if (maxed) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
        if (sideOpen) await exec('workbench.action.closeSidebar');
        if (auxOpen) await exec('workbench.action.closeAuxiliaryBar');
        await exec('workbench.action.positionPanelRight');
        await sleep(800);
        await exec(`${VIEW_ID}.focus`);
        f = (await frameOf('Release supervisor')) || f;
        const widest = await panelWidth(1138);
        const wants = [1138];
        for (let x = 1130; x >= 290; x -= 30) wants.push(x);
        const panelBox = page.locator('#workbench\\.parts\\.panel');
        for (const want of wants.filter((x) => x <= widest + 2)) {
          const got = await panelWidth(want);
          await sleep(200);
          const h = await headAt();
          if (h) seenAt.push(h);
          const box = await panelBox.boundingBox({ timeout: WAIT_MS }).catch(() => null);
          if (box) await page.screenshot({ path: path.join(widthsDir, `${String(got).padStart(4, '0')}.png`), clip: box, animations: 'disabled', timeout: WAIT_MS }).catch(() => {});
          if (want === 290) {
            /* The rows with an overlap mark, about 300 px wide: inside the panel, on one line where the row's title is
               cut before the mark and the time. */
            const narrowRows = await bounded(f.evaluate(() => [...document.querySelectorAll('li.row')].filter((li) => li.querySelector('.ovl')).map((li) => {
              const a = li.querySelector('.name'), o = li.querySelector('.ovl').getBoundingClientRect(), r = li.getBoundingClientRect();
              return { title: a.textContent, cut: a.scrollWidth > a.clientWidth, whole: a.scrollWidth <= a.clientWidth, right: Math.round(Math.max(r.right, o.right)), edge: Math.round(document.body.getBoundingClientRect().right),
                oneLine: Math.abs((o.top + o.bottom) / 2 - (a.getBoundingClientRect().top + a.getBoundingClientRect().bottom) / 2) < 4 };
            })), 'reading the rows with an overlap mark');
            check(narrowRows.length === 2 && narrowRows.every((x) => x.right <= x.edge && x.oneLine),
              `at ${got} px the two rows with an overlap mark stay inside the panel, the mark on the title's line, the title cut first where it has no room`, narrowRows);
            await bounded(look('supervisor-panel-heading-290', headSpec(got), panelBox), `the picture of the panel at ${got} px`);
          }
          else if (want === 410) await bounded(look('supervisor-panel-heading-410', headSpec(got), panelBox), `the picture of the panel at ${got} px`);
        }
        check(seenAt.length >= 3 && seenAt.some((h) => h.width <= 320) && seenAt.every((h) => h.title === h.full && h.full === 'Release supervisor' && h.place !== 'split' && h.over <= 0.5),
          `from ${seenAt.length ? seenAt[0].width : '?'} px to ${seenAt.length ? seenAt[seenAt.length - 1].width : '?'} px, the heading's title is whole at every width, and the switches and buttons are after it on its line or together under it, inside the panel`,
          seenAt.map((h) => `${h.width} ${h.title === h.full ? 'whole' : `cut "${h.title}"`} ${h.place} ${h.over}`).join('; '));
      } catch (e) {
        if (!e || !e.stuck) throw e;
        stuck = e;
        const shown = await shownAs();
        await page.screenshot({ path: path.join(widthsDir, 'stuck-window.png'), timeout: 10000 }).catch(() => {});
        if (process.platform === 'darwin') require('child_process').spawnSync('screencapture', ['-x', path.join(widthsDir, 'stuck-screen.png')], { timeout: 15000 });
        const pictures = ['stuck-window.png', 'stuck-screen.png'].filter((n) => fs.existsSync(path.join(widthsDir, n)));
        check(false, `the panel's widths are measured to the end, each wait within ${WAIT_MS / 1000} s`,
          `${e.message}; the window's page reads ${shown}; measured so far: ${seenAt.map((h) => h.width).join(', ') || 'none'}; `
          + `${pictures.length ? `pictures in shots/supervisor-widths/: ${pictures.join(', ')}` : 'no picture could be taken'}`);
      } finally {
        try { fs.unlinkSync(ovFile); } catch (_) { /* gone */ }
        await exec('workbench.action.positionPanelBottom').catch(() => {});
        await sleep(500);
        if (sideOpen) await exec('workbench.action.toggleSidebarVisibility').catch(() => {});
        if (auxOpen) await exec('workbench.action.toggleAuxiliaryBar').catch(() => {});
        await exec(`${VIEW_ID}.focus`).catch(() => {});
        if (maxed) { await exec('workbench.action.toggleMaximizedPanel').catch(() => {}); await sleep(500); }
        f = (await frameOf('Release supervisor')) || f;
      }
      if (stuck) return;
      /* The boxes as VS Code draws its own, in each built-in theme: an unticked row's box has the theme's checkbox
         background and border, at full strength while the rest of its row is fainter, the ticked one a check in the
         checkbox's foreground. Then the Settings editor's box in the same themes, VS Code's own, for the pictures and
         the colours. */
      const boxesOf = () => f.evaluate(() => {
        const root = getComputedStyle(document.documentElement), probe = document.createElement('div');
        document.body.append(probe);
        const colour = (c) => { probe.style.color = ''; probe.style.color = c; return getComputedStyle(probe).color; };
        const un = document.querySelector('li.row:not(.managed) input[data-key]'), on = document.querySelector('li.row.managed input[data-key]');
        const look = (e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { bg: c.backgroundColor, border: c.borderTopColor, width: c.width, radius: c.borderTopLeftRadius,
          size: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] }; };
        let strength = 1;
        for (let e = un; e; e = e.parentElement) strength *= Number(getComputedStyle(e).opacity);
        const out = { un: look(un), on: look(on), strength, check: getComputedStyle(on, '::before').backgroundColor,
          theme: { bg: colour(root.getPropertyValue('--vscode-checkbox-background').trim()), border: colour(root.getPropertyValue('--vscode-checkbox-border').trim()),
            fg: colour(root.getPropertyValue('--vscode-checkbox-foreground').trim()) } };
        probe.remove();
        return out;
      });
      const panelBoxes = {};
      /* Reads the rows' dots as the panel draws them, including the ring the panel's own rule draws for background work
         only. */
      const dotsOf = () => f.evaluate(() => {
        const look = (d) => { const s = getComputedStyle(d); return { cls: d.className, fill: s.backgroundColor, edge: s.borderTopColor, width: s.borderTopWidth }; };
        const rows = Object.fromEntries([...document.querySelectorAll('li.row')].map((li) => [li.querySelector('.name').textContent, li.querySelector('.dot') ? look(li.querySelector('.dot')) : null]));
        const probe = document.createElement('span');
        probe.className = 'dot background';
        (document.querySelector('li.row') || document.body).append(probe);
        const ring = look(probe);
        probe.remove();
        return { rows, ring };
      });
      const DOT_GREEN = 'rgb(34, 197, 94)', DOT_RED = 'rgb(239, 68, 68)';
      /* The panel in theme `name`: its boxes checked against the theme's colours, its dots against the chat tabs' fixed
         colours, and the words for its picture. */
      const panelIn = async (tone, name) => {
        await theme(name);
        const seenBefore = Object.values(panelBoxes).filter(Boolean).map((x) => x.theme.bg);
        const b = await until(async () => { const x = await boxesOf(); return x && !seenBefore.includes(x.theme.bg) && x; }, 15000, 300);
        panelBoxes[tone] = b;
        check(!!b && b.un.bg === b.theme.bg && b.un.border === b.theme.border && b.check === b.theme.fg && b.on.bg === b.theme.bg
          && b.un.width === '18px' && sameList(b.un.size, [18, 18]) && b.un.radius === '3px' && b.strength === 1,
        `in ${name}, an unticked row's box has the theme's checkbox background and border at full strength, 18px and rounded by 3px, and the ticked one a check in the checkbox's foreground`, b);
        const d = await until(async () => { const x = await dotsOf(); return x && x.rows['Docs pass'] && x.rows['Docs pass'].cls === 'dot waiting' && x; }, 15000, 300) || await dotsOf();
        const run = d.rows['Port the parser'] || {}, wait = d.rows['Docs pass'] || {};
        check(run.cls === 'dot working' && run.fill === DOT_GREEN && wait.cls === 'dot waiting' && wait.fill === DOT_RED
          && d.ring.edge === DOT_GREEN && d.ring.width === '2px' && d.ring.fill === 'rgba(0, 0, 0, 0)',
        `in ${name}, the dots are the chat tabs' fixed colours: Port the parser's turn solid ${DOT_GREEN}, Docs pass waiting for you solid ${DOT_RED}, and background work alone a 2px ring of that green`, d);
        const fill = tone === 'light' ? 'nearly white, with a light grey border' : tone === 'hc' ? 'black, with a light blue border' : 'a dark grey a little lighter than the panel, with a thin grey border';
        return { expect: `The same Supervisor view in the ${name} theme. Every checkbox (the two switches, the Codex group's box and the two rows' boxes) is a small square with slightly rounded corners, filled with the theme's checkbox colour (${fill}), as VS Code's own checkboxes are in this theme; none is drawn as a browser's own checkbox (white with a dark ring) or as a flat grey square. Port the parser's box holds a thin check mark in the text colour; the Codex group's box holds a short dash, for a part of it ticked; the two switches are unticked. Docs pass's box is as clear as Port the parser's, while its title is a little fainter. Before its title Port the parser has a small filled green dot, and Docs pass, which now waits for an answer, a small filled red dot, the same bright green and red as in the pictures in the other themes. Select all and Clear, after the switches, each read as a button, with a filled background or an outline round its word (in the high-contrast theme an outline), not as bare words on the panel.` };
      };
      /* VS Code's own box, in the Settings editor, in theme `name`: the same size, colours and corners as the panel's unticked one. */
      const ownIn = async (tone, name) => {
        await theme(name);
        const p = panelBoxes[tone];
        const s = await until(() => page.evaluate(() => {
          const e = document.querySelector('.settings-editor .setting-item-bool .setting-value-checkbox');
          if (!e) return null;
          const c = getComputedStyle(e), r = e.getBoundingClientRect();
          return { bg: c.backgroundColor, border: c.borderTopColor, radius: c.borderTopLeftRadius, size: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10] };
        }).then((x) => (x && p && x.bg === p.theme.bg ? x : null)), 15000, 300);
        check(!!s && !!p && s.bg === p.un.bg && s.border === p.un.border && s.radius === p.un.radius && sameList(s.size, p.un.size),
          `in ${name}, VS Code's own box in the Settings editor has the same size, background, border and corners as the panel's unticked box`, { settings: s, panel: p && p.un });
        return { expect: `VS Code's own Settings editor in the ${name} theme, showing the setting Editor: Mouse Wheel Zoom with its checkbox unticked: a square with slightly rounded corners, filled, bordered and sized as the unticked boxes of the Supervisor view in the ${name} picture of the step before.` };
      };
      const panelPart = page.locator('#workbench\\.parts\\.panel');
      let unmaxed = false;
      /* Docs pass is waiting for an answer while the pictures in the three themes are taken, so that they show the red
         dot too. */
      await patch('svp-b', { state: 'prompt', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } });
      try {
        await look('supervisor-panel-boxes-dark', await panelIn('dark', THEMES.dark), panelPart);
        await look('supervisor-panel-boxes-light', await panelIn('light', THEMES.light), panelPart);
        await look('supervisor-panel-boxes-hc', await panelIn('hc', THEMES.hcDark), panelPart);
        if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); unmaxed = true; }
        await call('await vscode.commands.executeCommand("workbench.action.openSettings", "editor.mouseWheelZoom"); return true;');
        const own = page.locator('.settings-editor .setting-item-bool').first();
        await look('settings-checkbox-dark', await ownIn('dark', THEMES.dark), own);
        await look('settings-checkbox-light', await ownIn('light', THEMES.light), own);
        await look('settings-checkbox-hc', await ownIn('hc', THEMES.hcDark), own);
        await exec('workbench.action.closeActiveEditor');
      } finally {
        if (unmaxed) { await exec(`${VIEW_ID}.focus`).catch(() => {}); await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
        await theme(THEMES.dark);
        await patch('svp-b', { state: 'idle', activity: 'stopped', waitingFor: null }).catch(() => {});
      }
      f = (await frameOf('Release supervisor')) || f;
      await f.click('button[data-act="clear"]');
      await until(async () => (await rows()).every((r) => !r.ticked), 15000, 300);
      /* Another supervisor chosen in the box: the panel is about it, and its ticks are its own. */
      const heading = () => f.evaluate(() => { const t = document.querySelector('#body .who .t'); return t ? t.dataset.full || t.textContent : ''; });
      await f.selectOption('select[data-subject]', 'codex:svp-b');
      /* The heading first: the rows read after it are of the same list or a later one. */
      const chosen = await until(async () => { if ((await heading()) !== 'Docs pass') return null; const r = await rows(); return r.length === 2 && r; }, 15000, 300);
      check(!!chosen && sameList(chosen.map((r) => r.title).sort(), ['Port the parser', 'Release supervisor']),
        'choosing Docs pass there shows its list, with the conversation in front one of the rows', chosen);
      await f.click('input[data-key="codex:svp-a"]');
      const theirs = await until(async () => { const s = await call(`${API} return api.stewardsOf('codex', 'svp-a');`); return s && s.length === 1 && s[0].sessionId === 'svp-b' && s; }, 15000, 300);
      check(!!theirs, 'a tick there makes the chosen conversation its supervisor, not the one in front', theirs);
      await until(async () => { const r = await rows(); const a = r.find((x) => x.title === 'Port the parser'); return a && a.ticked && a.role === 'Lead'; }, 15000, 300);
      await look('supervisor-panel-chosen', { expect: 'The same Supervisor view: the box after Supervisor now shows Docs pass (Codex), and the line under it reads Docs pass manages 1 conversation, with a small icon right after the title, before the word manages: a green square with a bright gold crown on it in place of the letter. '
        + 'Port the parser is ticked, with an orange bold Lead before its dot; Release supervisor is unticked and a little fainter; the group\'s count reads 1/2.' },
        page.locator('#workbench\\.parts\\.panel'));
      await f.click('button[data-act="clear"]');
      await until(async () => (await rows()).every((r) => !r.ticked), 15000, 300);
      await f.selectOption('select[data-subject]', '');
      const back = await until(async () => (await heading()) === 'Release supervisor', 15000, 300);
      check(!!back, 'choosing The conversation in front again shows the list of the conversation in front', await heading());
      /* A row's title is on one line: one with no room for all of it is cut at the end of that line with an ellipsis,
         so that its box is one line high, as a title that fits is, and its hover gives the whole title before what a
         click does; a title that fits is whole, with the hover it had. The room is the same in every window: the page
         is held to 480 px wide while the long title is shown, as a panel that narrow would have it, where these words
         take many times that width. Whether a title has room is read as the page reads it, its scroll width against its
         box's (src/supervisors/view.js, fitNames()): the words go on past the box only where they are cut. The picture
         shows the ellipsis. */
      const LONG = ['Port the parser to the streaming tokenizer and keep the old entry points working for one more release',
        'move every error message it writes into the shared catalogue so that the translations pick them up',
        'measure the memory the new tokenizer saves on the largest fixtures of the benchmark suite and on the nightly corpus',
        'write down each behaviour that changes for the callers in the migration notes before the release branch is cut',
        'and ask the docs team to review them'].join(', ');
      const nameOf = (key) => f.evaluate((k) => {
        const a = document.querySelector(`li.row a.name[data-open="${k}"]`);
        if (!a) return null;
        const s = getComputedStyle(a), r = a.getBoundingClientRect();
        return { text: a.textContent, wrap: s.whiteSpace, overflow: s.overflowX, ending: s.textOverflow, cut: a.scrollWidth > a.clientWidth,
          height: r.height, natural: a.scrollWidth, box: a.clientWidth, page: document.body.getBoundingClientRect().width, hover: a.title };
      }, key);
      const holdWidth = (w) => f.evaluate((x) => { document.body.style.maxWidth = x; }, w);
      /* Renamed as a user would, so that its tab, which the stand-in source finds by its title, is renamed with it. */
      const retitle = (title) => call(`${API} return api.rename({ sourceId: 'codex', sessionId: 'svp-a', title: arg });`, title);
      let renamed = null;
      try {
        await holdWidth('480px');
        renamed = await retitle(LONG);
        const cut = (await until(async () => { const x = await nameOf('codex:svp-a'); return x && x.text === LONG && x.cut && x.hover.startsWith(LONG) && x; }, 15000, 300))
          || await nameOf('codex:svp-a');
        const whole = await nameOf('codex:svp-b');
        check(!!cut && cut.text === LONG && cut.cut && cut.wrap === 'nowrap' && cut.overflow === 'hidden' && cut.ending === 'ellipsis' && cut.hover === `${LONG}\nGo to the conversation`
          && !!whole && whole.text === 'Docs pass' && !whole.cut && Math.abs(cut.height - whole.height) <= 1 && whole.hover === 'Go to the conversation',
        'a row\'s title with no room for all of it ends in an ellipsis on its one line, as high as a title that fits, its hover the whole title and then what a click does; one that fits is whole, its hover as it was',
        { renamed, cut: cut && { ...cut, text: `${cut.text.length} characters: ${cut.text.slice(0, 40)}…`, hover: `${cut.hover.length} characters, ending ${JSON.stringify(cut.hover.slice(-30))}` }, whole, length: LONG.length });
        await look('supervisor-panel-long-title', { expect: 'The Supervisor view, its list held to the left part of the panel, about 480 pixels wide: the title of the row that begins Port the parser to the streaming tokenizer is on one line, as high as the other rows, and ends in an ellipsis (…), the rest of the title not drawn; the row Docs pass is on one line, whole, with no ellipsis.' },
          page.locator('#workbench\\.parts\\.panel'));
      } finally {
        await holdWidth('').catch(() => {});
        await retitle('Port the parser');
        await until(async () => (await rows()).some((r) => r.title === 'Port the parser'), 15000, 300);
      }
      /* With the other two closed, nothing is left to tick: the panel says no other conversation is open in a window
         or runs in the background, Agent Tower counting both as open. */
      const panelText = () => f.evaluate(() => (document.querySelector('#body') || document.body).innerText);
      await src('return src.close(arg);', 'svp-a');
      await src('return src.close(arg);', 'svp-b');
      await frontIs('Release supervisor');
      const alone = await until(async () => { const r = await rows(); const x = await panelText(); return !r.length && /No other conversation/.test(x) && x; }, 15000, 300);
      const boxLeft = await f.evaluate(() => !!document.querySelector('select[data-subject]'));
      check(!!alone && alone.includes('No other conversation is open in a VS Code window or running in the background.') && !boxLeft,
        'with the other conversations closed, the panel says no other conversation is open in a VS Code window or running in the background, with no Supervisor box', alone || await panelText());
      await look('supervisor-panel-alone', { expect: 'The Supervisor view, with no drop-down box at the top. Its first line reads Release supervisor manages no conversations, the title in full, then the two switches, the buttons Select all and Clear, and the button Archive closed plan rows, all three greyed out, on the same line or together on the line under it; under them one line reads "No other conversation is open in a VS Code window or running in the background." There is no row, and no checkbox but the two switches.' },
        page.locator('#workbench\\.parts\\.panel'));
      /* Its agent no longer offers it as a supervisor: the panel says so of it by its title. */
      await src('return src.configure({ supervise: false });');
      const cannot = await until(async () => { const x = await panelText(); return /cannot be a supervisor/.test(x) && x; }, 15000, 300);
      check(!!cannot && cannot.includes('"Release supervisor" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there.'),
        'once its agent does not offer it as a supervisor, the panel says that "Release supervisor" is a Codex conversation, which cannot be a supervisor, and how to have it managed', cannot || await panelText());
      await look('supervisor-panel-cannot', { expect: 'The Supervisor view holds only one paragraph: "Release supervisor" is a Codex conversation, which cannot be a supervisor. To have it managed, bring a conversation that can be a supervisor to the front and tick it there. No drop-down box, no switches, no buttons and no rows.' },
        page.locator('#workbench\\.parts\\.panel'));
    } finally {
      if (!roomy) await exec('workbench.action.toggleMaximizedPanel');
      await src('return src.configure({ supervise: false });');
    }
  })(); },
};
