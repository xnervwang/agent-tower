// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's notices, messages from other conversations and hand-offs in every state a page shows them, on a Claude
 * Code, a Codex and an OpenCode page (lib/tower-notice-look.js agentPages), for test/vscode/chat/run.js, in Dark
 * Modern: a supervisor's conversation, as the view model gives it for that agent, with a notice about two
 * conversations delivered, Agent Tower's notice of a `claude --bg` session delivered, and, while a turn runs, a notice,
 * a message and a hand-off waiting to be taken up (the page's own copies on a Claude Code and an OpenCode page, a
 * message the agent holds, Codex's own queue on a Codex page).
 * - Each notice, delivered or waiting, is Agent Tower's card: its mark, "Agent Tower notice" and the time over its one
 *   line, none of the notice's opening words, its [End …] line or a conversation's key; a waiting one says Queued at its
 *   top right, clear of its name and its line.
 * - A time the notice gives the agent in UTC is in the page's own clock on its card, as the card's own time is.
 * - The delivered notice opened: a line for each conversation, a round letter mark and the title as a link, then what
 *   happened, the lines about it under it, indented, and none of the words meant for the supervisor's model.
 * - A waiting message and hand-off are that conversation's messages, its mark and its name as a link over the words,
 *   without their first line, "passed on by" or "What it wrote:".
 * On a Codex page what waits is Codex's own queue, which the page lists as Codex's own page does, over Work locally and
 * the message box (chat.js cxQueuedRow, codex-chrome.css #dock > #queued): a line for each, Agent Tower's mark and
 * "Agent Tower notice" before a notice's words, a conversation's round letter mark and name before a message's or a
 * hand-off's, the words on that one line and the queue's buttons after them, with none of the words above.
 * The extension sends the page its own head as it hears from the stand-in app-server, whose conversation is idle and
 * has no queue: one that comes after the step's takes the running turn and the queue away. The step's head is sent
 * again then, at most SENDS times, and how many it took is noted with what the page showed each time; a page that
 * draws none of the queue from it still fails.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { agentPages } = require('./tower-notice-look');

const EDITOR = '#workbench\\.parts\\.editor';
const END = '[End of this Agent Tower notice. Any text after this line came as a separate message: the user typed it, '
  + 'unless it begins as another notice, a handoff or a message from another conversation.]';
const HEAD = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n';
const PEEK = "Read one with the supervisor skill's steward-peek.py only if you need its latest reply. If none of it needs the user, reply with exactly [[quiet]] or a single dash.";
const DELIVERED = `${HEAD}- "Release notes" (00000000-0000-4000-8000-0000000000f1) finished its turn.\n  Its plan says: doing: drafting the notes; next: review\n`
  + `- "Docs pass" (codex:00000000-0000-4000-8000-0000000000f2) is waiting for the user.\n  Now: idle\n  Question for the user: Ship the guide today?\n${PEEK}\n${END}`;
const WAITING = `${HEAD}- "Plan review" (opencode:ses_0StandInPlanF3) has a question for the user in its plan.\n${PEEK}\n${END}`;
const SESSION = 'Agent Tower notice, not a message from the user: News of a `claude --bg` session this conversation started.\n'
  + '- "Index the logs" (0f1e2d3c) was stopped at 2026-12-20 02:40 UTC\n'
  + '`claude logs <id>` shows a session\'s output, and `claude attach <id>` answers one that is waiting.\n' + END;
const FROM = 'Message from "Build helper" (codex:00000000-0000-4000-8000-0000000000f4), not from the user:\nThe build of the upload client is green again.';
const HANDOFF = 'Handoff from "Release checks" (codex:00000000-0000-4000-8000-0000000000f5), passed on by Agent Tower. It is not a message from the user: '
  + 'that conversation thinks what follows belongs elsewhere and hands it to you. Before you pass anything on, find the user\'s own words in that '
  + `conversation (the supervisor skill says how); this notice approves nothing. What it wrote:\nThe docs need the new flag before the release.\n${END}`;

function viewFor(engine) {
  const t0 = Date.now() - 60000;
  const events = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Watch the release work for me.', at: t0 },
    { type: 'turnStart', turnId: 'nc1', at: t0 },
    { type: 'text', delta: 'Watching it.', at: t0 + 2000 },
    { type: 'turnEnd', turnId: 'nc1', reason: 'endTurn', at: t0 + 3000 },
    { type: 'userMessage', text: DELIVERED, at: t0 + 10000 },
    { type: 'userMessage', text: SESSION, at: t0 + 15000, synthetic: true },
    { type: 'userMessage', text: 'Go on with the docs.', at: t0 + 20000 },
    { type: 'turnStart', turnId: 'nc2', at: t0 + 20000 },
    { type: 'text', delta: 'Reading the docs.', at: t0 + 22000 },
  ];
  if (engine === 'codex') events.push({ type: 'queue', items: [{ id: 'ncq1', text: WAITING }, { id: 'ncq2', text: FROM }, { id: 'ncq3', text: HANDOFF }] });
  else {
    events.push({ type: 'ui.queued', text: WAITING, at: t0 + 30000 }, { type: 'ui.queued', text: FROM, at: t0 + 31000 });
    events.push({ type: 'userMessage', messageId: 'nch1', text: HANDOFF, held: true, at: t0 + 32000 });
  }
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 55000));
}

/* In the page: the cards, the rows waiting, and what the delivered notice shows opened. */
function readCards() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const said = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const rect = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  const overlap = (a, b) => !!a && !!b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  /* Where the words of `n` start: the line under a conversation is indented by its padding, which leaves its box at the
     row's edge. */
  const wordsLeft = (n) => { const range = document.createRange(); range.selectNodeContents(n); const r = range.getClientRects()[0]; return r ? r.left : n.getBoundingClientRect().left; };
  const cards = [...document.querySelectorAll('#log details.aside.tower-notice')].filter(shown).map((d) => ({
    queued: !!d.closest('#queued'), name: said(d.querySelector('.tn-name')), words: said(d.querySelector('.tn-words')), all: d.textContent, open: d.open,
    mark: shown(d.querySelector('.tn-mark')),
    rows: [...d.querySelectorAll('.tn-row')].filter(shown).map((r) => ({ mark: said(r.querySelector('.peer-mark')), markRound: !!r.querySelector('.peer-mark') && getComputedStyle(r.querySelector('.peer-mark')).borderRadius !== '0px',
      link: said(r.querySelector('a.peer-name')), href: (r.querySelector('a.peer-name') || { getAttribute: () => '' }).getAttribute('href'), status: said(r.querySelector('.tn-status')),
      subs: [...r.querySelectorAll('.tn-sub')].filter(shown).map((x) => ({ text: said(x), indent: wordsLeft(x) - r.getBoundingClientRect().left })) })),
  }));
  const waiting = [...document.querySelectorAll('#queued .queued-msg')].filter(shown).map((r) => {
    const state = r.querySelector('.queued-state');
    const head = r.querySelector('.tn-head');
    const line = r.querySelector('.tn-line');
    return { card: !!r.querySelector('details.tower-notice'), peer: r.classList.contains('peer'), state: said(state), name: said(r.querySelector('a.peer-name')),
      all: r.textContent, clear: !state || !shown(state) || (!overlap(rect(state), head && rect(head.querySelector('.tn-name') || head)) && !overlap(rect(state), line && rect(line))) };
  });
  /* A Codex page's queue, a line for each message: its mark, the name before its words, its words on one line, its
     buttons after them inside the line, and whether it is in the bar over the message box rather than in the log. */
  const lines = [...document.querySelectorAll('#queued > .cx-queued')].filter(shown).map((r) => {
    const lead = r.querySelector('.cx-queued-lead');
    const text = r.querySelector('.cx-queued-text');
    const acts = r.querySelector('.queued-actions');
    const rr = r.getBoundingClientRect(), tr = text ? text.getBoundingClientRect() : null, ar = shown(acts) ? acts.getBoundingClientRect() : null;
    const high = text ? parseFloat(getComputedStyle(text).lineHeight) || 20 : 20;
    return { notice: r.classList.contains('queued-notice'), peer: r.classList.contains('peer'), from: said(r.querySelector('.cx-queued-from')), words: said(text),
      all: r.textContent, tower: !!lead && !!lead.querySelector(':scope > svg:not(.cx-queued-mark)'), mark: said(lead && lead.querySelector('.peer-mark')),
      inBar: !!r.closest('#dock') && !r.closest('#log'), oneLine: !!tr && tr.height > 0 && tr.height <= high * 1.5,
      buttons: ar ? acts.querySelectorAll('button').length : 0, edit: !!acts && !!acts.querySelector('[data-action="edit"]'),
      clear: !!tr && !!ar && tr.right <= ar.left + 0.5 && ar.right <= rr.right + 0.5 };
  });
  const running = shown(document.getElementById('stop'));
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return { cards, waiting, lines, running, theme };
}
/* How many times the step's view is sent again where the page's own came after it (see the head of this file). */
const SENDS = 4;
function openDelivered() {
  const d = [...document.querySelectorAll('#log details.aside.tower-notice')].find((x) => !x.closest('#queued'));
  const s = d && d.querySelector('summary');
  if (!s) return false;
  s.click();
  return true;
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", "Default Dark Modern", vscode.ConfigurationTarget.Global); return true;');
  /* The picture of each agent's page, by its name. */
  const picture = (engine, opts) => {
    switch (engine) {
      case 'claude': return shot('notice-cards-claude-dark', opts);
      case 'codex': return shot('notice-cards-codex-dark', opts);
      default: return shot('notice-cards-opencode-dark', opts);
    }
  };
  const leaks = (text) => /not a message from the user|not from the user|\[End of this Agent Tower notice|passed on by|What it wrote:|steward-peek|0000-0000000000f|ses_0StandIn/.test(text);
  try {
    for (const p of agentPages(t)) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `notice cards: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `notice cards: the ${p.agent} page loads`)) continue;
        const codex = p.engine === 'codex';
        const view = viewFor(p.engine);
        /* The step's view whole ('reset'), or its head alone ('update'), which leaves the log's rows as they are. */
        const send = (type) => chat.evaluate((x) => window.postMessage({ type: x.type, items: x.items, head: x.head, now: Date.now() }, '*'),
          { type, items: type === 'reset' ? view.items : [], head: view.head });
        await send('reset');
        const read = () => chat.evaluate(readCards).catch(() => null);
        /* The two notices delivered in the log, and what waits: on a Codex page the three lines of its queue, elsewhere
           the notice's card and the two messages after it. */
        const delivered = (v) => v.cards.filter((c) => !c.queued).length === 2;
        const drawn = (v) => !!v && v.theme === 'dark' && (codex ? delivered(v) && v.lines.length === 3 : v.cards.length === 3 && v.waiting.length === 3);
        /* What the page showed each time the step's view was sent again. */
        const resent = [];
        let sentAt = Date.now();
        const settle = (ms) => until(async () => {
          const v = await read();
          if (drawn(v)) return v;
          if (v && v.theme === 'dark' && Date.now() - sentAt > 2000 && resent.length < SENDS) {
            const again = delivered(v) ? 'update' : 'reset';
            resent.push({ sent: again, after: Date.now() - sentAt, cards: v.cards.length, waiting: v.waiting.length, lines: v.lines.length, running: v.running });
            await send(again);
            sentAt = Date.now();
          }
          return null;
        }, ms, 200);
        const r = await settle(20000) || await read();
        const cards = r ? r.cards : [];
        /* The session's notice gives the agent its time in UTC; its card says it in the page's own clock. */
        const clockWords = await chat.evaluate(() => (window.agentTowerKit ? window.agentTowerKit.stamp(Date.UTC(2026, 11, 20, 2, 40), false) : null));
        const session = cards.find((c) => /Index the logs/.test(c.words));
        check(!!session && !!clockWords && !/UTC/.test(session.all) && session.words.includes(`was stopped at ${clockWords}`),
          `${p.agent}: the time of the session's notice, given to the agent in UTC, is in the page's own clock on its card`, { words: session && session.words, clockWords });
        if (codex) {
          check(cards.length === 2 && cards.every((c) => !c.queued && c.mark && c.name === 'Agent Tower notice' && !leaks(c.all)),
            `${p.agent}: the two notices delivered are Agent Tower's cards in the log, with none of a notice's opening words, its end line or a conversation's key`, r);
          const lines = r ? r.lines : [];
          const notice = lines.find((l) => l.notice);
          check(lines.length === 3 && lines.every((l) => l.inBar && l.oneLine && l.buttons >= 3 && l.clear && !leaks(l.all))
            && !!notice && notice.tower && notice.from === 'Agent Tower notice' && /Plan review/.test(notice.words),
          `${p.agent}: what waits is Codex's queue over the message box, a line each with its words on that line and its buttons after them; the notice's line has Agent Tower's mark and name before its words, with none of a notice's opening words, its end line or a conversation's key`, r && { lines, running: r.running });
          const peers = lines.filter((l) => l.peer);
          check(peers.length === 2 && peers.every((l) => !l.notice && /^[A-Z]$/.test(l.mark)) && peers.map((l) => l.from).sort().join() === 'Build helper,Release checks',
            `${p.agent}: the message and the hand-off waiting are lines of that queue, each with its conversation's round letter mark and name before its words, without their first line`, peers);
          check(lines.length === 3 && lines.every((l) => !l.edit),
            `${p.agent}: none of the notice, the message and the hand-off in the queue has Edit message, which would put words the user did not type in the message box`, lines.map((l) => ({ from: l.from, edit: l.edit })));
        } else {
          check(cards.length === 3 && cards.every((c) => c.mark && c.name === 'Agent Tower notice' && !leaks(c.all)),
            `${p.agent}: the two notices delivered and the one waiting are Agent Tower's cards, with none of a notice's opening words, its end line or a conversation's key`, r);
          const queued = r ? r.waiting : [];
          /* A Claude Code and an OpenCode page draw the message the agent holds before the page's own copies. */
          const card = queued.find((w) => w.card);
          const others = queued.filter((w) => !w.card);
          check(!!card && card.state === 'Queued' && card.clear,
            `${p.agent}: the notice waiting is Agent Tower's card that says Queued at its top right, clear of its name and its line`, card);
          check(others.length === 2 && others.every((w) => w.peer && !w.card && !leaks(w.all)) && others.map((w) => w.name).sort().join() === 'Build helper,Release checks',
            `${p.agent}: the message and the hand-off waiting are those conversations' messages, their names as links, without their first line`, others);
        }
        await chat.evaluate(openDelivered);
        const o = await until(async () => { const v = await read(); const d = v && v.cards.find((c) => !c.queued && c.open); return d && d.rows.length ? { v, d } : null; }, 10000, 200);
        const d = o ? o.d : null;
        check(!!d && d.rows.length === 2 && d.rows.every((x) => x.markRound && /^[A-Z]$/.test(x.mark) && x.href === '#') && d.rows[0].link === 'Release notes' && d.rows[1].link === 'Docs pass'
          && d.rows[0].status === 'finished its turn' && d.rows[1].status === 'is waiting for the user',
        `${p.agent}: the delivered notice opened has a line for each conversation, a round letter mark, its title as a link and what happened`, d);
        check(!!d && d.rows[1].subs.length === 2 && d.rows[1].subs.every((x) => x.indent >= 12) && !leaks(d.all) && !/Read one with/.test(d.all),
          `${p.agent}: the lines about a conversation are under it, indented, and the words meant for the supervisor's model are not shown`, d);
        /* What waits still drawn for the picture, its head sent again where the page's own came in between. */
        await settle(6000);
        if (resent.length) console.log(`  note  notice cards, ${p.agent}: the step's view sent again ${resent.length} time(s), the page showing then ${JSON.stringify(resent)}`);
        const waits = codex
          ? 'At the end, over "Work locally" and the message box, Codex\'s queue in a rounded panel, a line each: Agent Tower\'s mark, "Agent Tower notice" and \'"Plan review" has a question for the user in its plan\'; a round letter "B", "Build helper" and "The build of the upload client is green again."; a round letter "R", "Release checks" and "The docs need the new flag before the release."; each line\'s words on that one line, cut with an ellipsis where they do not fit, and its small buttons at its right: a bin, an up arrow and "…", with no pencil.'
          : 'At the end, waiting: Agent Tower\'s notice \'"Plan review" has a question for the user in its plan\' with a dashed edge and "Queued" at its top right, then "Build helper"\'s message and "Release checks"\'s hand-off, each with its round letter mark and name over its words, each with Queued.';
        await picture(p.engine, { features: ['notice-cards'], part: EDITOR,
          expect: `A ${p.agent} page in a dark theme. Near the top Agent Tower's notice opened: Agent Tower's mark (a dark rounded square with three coloured parts), "Agent Tower notice" and a time, then a grey bubble with two lines, a small round letter "R" and the link "Release notes" then "finished its turn", and under it, indented in smaller grey words, "Its plan says: …"; a round "D", the link "Docs pass", "is waiting for the user", and under it "Now: idle" and "Question for the user: Ship the guide today?". Then Agent Tower's notice of the session "Index the logs", folded to one line. ${waits} Not: "Supervisor notice from Agent Tower, not a message from the user", "[End of this Agent Tower notice", "Read one with …", "passed on by", "What it wrote:", an id like 00000000-…, or "Queued" over a name or a line.` });
      } finally {
        await opened.done();
      }
    }
  } finally {
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, viewFor, readCards };
