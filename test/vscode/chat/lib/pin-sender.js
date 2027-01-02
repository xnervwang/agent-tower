// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pinned copy of a message someone other than you sent says who sent it, as the message's row does (chat.js
 * P.pinSender), for test/vscode/chat/run.js on the stand-ins: on a Claude Code page (the stand-in claude,
 * lib/t3-replies-common.js), an OpenCode page (the fake backend), a Codex page (the stand-in app-server,
 * lib/cx-timeline-rows.js) and an Antigravity page (the stand-in agy, lib/agy.js). An OpenCode conversation is opened
 * first and named Release desk; each page is then posted a made-up conversation the way the extension posts one
 * (chat/src/ui/view-model.js): a message of yours; a long one Agent Tower passed on from Release desk; one Release desk
 * handed off; one a supervisor passed on for you, naming Release desk as the supervisor; and a last message of yours;
 * each answered by a long reply. Each message in turn is scrolled up until its box has just gone above the log, where
 * the page pins it:
 *
 *   PS1 line     Release desk's message: the copy has the line its row has over its words, the round mark with the
 *                row's letter and colour at its left, the name as the row names it, no tag, and the time on that line,
 *                not before the words; the line over the words and the words in from the mark
 *   PS2 handoff  the hand-off: the same, its line saying "handoff" beside the name
 *   PS3 relay    the supervisor's message: no line over its words, and under them the words its row has under its box,
 *                "Sent by Release desk"
 *   PS4 own      your message: neither
 *   PS5 room     Release desk's message again, the next message's row brought up to just under where the copy, with
 *                its line, would end: the copy keeps clear of that row by the page's room (24px), pushed up or not
 *                shown, so its taller height is measured
 *   PS6 open     a click on the name in the copy brings Release desk's tab to the front, as a click on the row's name
 *                does; and on the supervisor's name in the copy of the supervisor's message, the same as a click on
 *                the row's
 *   PS7 words    the copy draws the words as the row does (chat.js pinWords): in the supervisor's message the sentence
 *                the supervisor added of its own is marked, in the row's fill; in your first message the code in
 *                backquotes is code, in the row's font and fill, with no backquote left
 *
 * Pictures of the pinned copy of Release desk's message in Dark Modern on each page, and in Light Modern on the
 * Claude Code page. The theme is put back and the tabs closed.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const messageLine = require(path.join(ROOT, 'src', 'message-line.js'));
const supervisorLine = require(path.join(ROOT, 'src', 'supervisor-line.js'));
const t3 = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DESK = 'Release desk';
const PEER = 'The release notes are drafted and the changelog is merged. Read the upgrade section before the review, since it changes how the old settings are carried over, and say whether the examples still match the screens. The rest can wait until tomorrow.';
const HANDED = 'Sign off the build before 6 pm; the soak has been green for three hours.';
/* The supervisor's message: your words, then a sentence of the supervisor's own, which its row marks (chat.js
   supervisorParts). */
const RELAYED = "Run the nightly suite again before you merge. Post the pass count in the thread (the supervisor's arrangement)";
const SUP_OWN = "Post the pass count in the thread (the supervisor's arrangement)";
/* Your first message, with code in backquotes, which its row draws as code. */
const OWN_FIRST = 'Look over the `release-notes.md` draft with me.';
const OWN_CODE = 'release-notes.md';
/* Each message's reply: paragraphs enough to leave the turn taller than the log, so that its message is pinned over it. */
const REPLY = (i) => Array.from({ length: 36 }, (_, k) => `Step ${k + 1} of reply ${i + 1}: the notes for this part are read and agree with the totals.`).join('\n\n');

/* The conversation posted to a page of `engine`, the messages from `desk` { source, id, title }. */
function viewFor(engine, desk) {
  const t0 = Date.now() - 600000;
  const key = `${desk.source}:${desk.id}`;
  const messages = [
    OWN_FIRST,
    messageLine.compose({ title: desk.title, sourceId: desk.source, sessionId: desk.id, text: PEER }),
    `Handoff from "${desk.title}" (${key}), passed on by Agent Tower.\nWhat it wrote:\n${HANDED}`,
    `${supervisorLine.firstLine({ title: desk.title, key })}\n${RELAYED}`,
    'Thanks, that is all for now.',
  ];
  const events = [{ type: 'ui.agent', engine }];
  messages.forEach((text, i) => {
    const at = t0 + i * 30000;
    events.push({ type: 'userMessage', text, at }, { type: 'turnStart', turnId: `ps${i}`, at }, { type: 'text', delta: REPLY(i), at: at + 1000 },
      { type: 'turnEnd', turnId: `ps${i}`, reason: 'endTurn', at: at + 5000 });
  });
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 600000));
}

/* In the page: scrolls the log so that message `i`'s box has just gone above its top, or, with `under` set, so that
   message i + 1's row starts `under` px below the log's top; whether the log could go there. */
function scrollFor([i, under]) {
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(':scope > .msg.user')];
  const lt = log.getBoundingClientRect().top;
  const at = (n) => log.scrollTop + n.getBoundingClientRect().top - lt;
  const box = rows[i] && (rows[i].querySelector('.user-box') || rows[i]);
  if (!box) return false;
  const want = under == null ? log.scrollTop + box.getBoundingClientRect().bottom - lt + 2 : rows[i + 1] ? at(rows[i + 1]) - under : -1;
  if (want < 0 || want > log.scrollHeight - log.clientHeight) return false;
  log.scrollTop = want;
  return true;
}

/* In the page: message `i`'s row and the pin, each measured from the log's top. */
function readPin(i) {
  const log = document.getElementById('log');
  const pin = document.getElementById('pinned');
  const rows = [...log.querySelectorAll(':scope > .msg.user')];
  const row = rows[i], next = rows[i + 1];
  const lt = log.getBoundingClientRect().top;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent : '');
  const css = (n, k) => (n ? getComputedStyle(n)[k] : '');
  const of = (n) => { const r = n.getBoundingClientRect(); return { left: r.left, top: r.top - lt, bottom: r.bottom - lt }; };
  const rowMark = row && row.querySelector(':scope > .peer-mark');
  const rowTag = row && row.querySelector('.peer-tag');
  const rowRelay = row && row.querySelector('.relay-by');
  /* The code and the supervisor's own sentences in words `n`, with the look of the first of each. */
  const marks = (n) => {
    const code = n && n.querySelector('code'), own = n && n.querySelector('.sup-own');
    return { codes: n ? [...n.querySelectorAll('code')].map(text) : [], codeFont: css(code, 'fontFamily'), codeBg: css(code, 'backgroundColor'), codeInk: css(code, 'color'),
      own: n ? [...n.querySelectorAll('.sup-own')].map(text) : [], ownBg: css(own, 'backgroundColor'), ownInk: css(own, 'color'),
      ticks: text(n).includes('`'), focusable: n ? n.querySelectorAll('[tabindex], [role]').length : 0 };
  };
  const out = {
    row: row ? { id: row.dataset.id || '', name: text(row.querySelector('a.peer-name')), tag: shown(rowTag) ? text(rowTag) : '', mark: text(rowMark),
      markBg: css(rowMark, 'backgroundColor'), markInk: css(rowMark, 'color'), time: text(row.querySelector('.meta .time')), relay: shown(rowRelay) ? text(rowRelay) : '',
      marks: marks(row.querySelector('.bubble')) } : null,
    next: next ? Math.min(of(next).top, of(next.querySelector('.user-box') || next).top) : null,
    pin: null,
  };
  if (!shown(pin)) return out;
  const from = pin.querySelector(':scope > .pin-from');
  const words = pin.querySelector(':scope > .pinned-text');
  const mark = from && from.querySelector('.peer-mark');
  const tag = from && from.querySelector('.peer-tag');
  const relay = pin.querySelector(':scope > .relay-by');
  const p = of(pin);
  out.pin = {
    id: pin.dataset.item || '', words: text(words).slice(0, 60), top: p.top, bottom: p.bottom, height: p.bottom - p.top,
    from: shown(from), name: from ? text(from.querySelector('a.peer-name')) : '', link: !!from && from.querySelector('a.peer-name').getAttribute('href') === '#',
    tag: shown(tag) ? text(tag) : '', mark: text(mark), markBg: css(mark, 'backgroundColor'), markInk: css(mark, 'color'),
    round: css(mark, 'borderRadius') === '50%', time: shown(from) ? text(from.querySelector('.time')) : '',
    timeBefore: shown(pin.querySelector(':scope > .time')), relay: shown(relay) ? text(relay) : '',
    over: shown(from) && of(from).bottom <= of(words).top + 1, markLeft: shown(mark) && mark.getBoundingClientRect().right <= words.getBoundingClientRect().left,
    lined: shown(mark) && Math.abs(of(from.querySelector('.peer-from')).left - of(words).left) < 1,
    marks: marks(words),
  };
  return out;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, front, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, front } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const inFront = async () => ((await chatTabs()).find((x) => x.active) || {}).id || '';
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  const newOpenCode = async () => {
    const known = (await chatTabs()).map((x) => x.id);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    return await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  };
  const k = agy.kit(t);
  const agyWas = await k.was();

  /* Release desk: an OpenCode conversation of this extension, which a click on its name brings to the front. */
  await single();
  const deskId = await newOpenCode();
  if (!check(!!deskId, 'pin sender: an OpenCode conversation opens, to be the sender', deskId)) return;
  const desk = { source: (await ext('return api.test.source.id;')) || 'opencode', id: deskId, title: DESK };
  try {
    const deskPage = await frameWith(page, 'body[data-agent="OpenCode"] #input', 20000, deskId);
    if (deskPage) {
      await deskPage.fill('#input', 'Reply with only the word ready.');
      await deskPage.press('#input', 'Enter');
      await until(() => deskPage.evaluate(() => (document.body.dataset.status === 'idle' && !!document.querySelector('#log .msg.reply')) || null), 30000);
    }
    await ext('return api.test.rename(arg.id, arg.title);', { id: deskId, title: DESK });
    const named = await until(async () => (((await ext('return api.test.source.listConversations();')) || []).find((c) => c.sessionId === deskId) || {}).title === DESK || null, 15000);
    check(!!named, `pin sender: the sender is named ${DESK}`, named);
    await theme(DARK);

    const pages = [
      { engine: 'claude', agent: 'Claude Code', dark: (o) => shot('pin-sender-01-claude-dark', o),
        open: async () => { const c = await t3.open(t, 'pin-sender'); return c ? { id: c.id, done: () => c.close() } : null; } },
      { engine: 'opencode', agent: 'OpenCode', dark: (o) => shot('pin-sender-01-opencode-dark', o),
        open: async () => { const id = await newOpenCode(); return id ? { id, done: () => closeChat(id) } : null; } },
      { engine: 'codex', agent: 'Codex', dark: (o) => shot('pin-sender-01-codex-dark', o),
        open: async () => {
          const known = (await chatTabs()).map((x) => x.id);
          const got = await cx.codexPage(t, {}, 'Pin sender stand-in');
          const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
          return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
        } },
      { engine: 'antigravity', agent: 'Antigravity', dark: (o) => shot('pin-sender-01-antigravity-dark', o),
        open: async () => {
          await k.channel({});
          const o = await k.open();
          return o.id ? { id: o.id, done: async () => { await k.close(o.id); await k.putBack(agyWas); } } : null;
        } },
    ];

    for (const p of pages) {
      await single();
      const opened = await p.open();
      const at = (what) => `pin sender, ${p.agent} page: ${what}`;
      if (!check(!!opened && !!opened.id, at('a new conversation opens in a tab'), opened)) { if (opened) await opened.done(); continue; }
      try {
        let chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
        if (!check(!!chat, at('its page'), opened.id)) continue;
        const again = async () => { chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id) || chat; return chat; };
        const frames = () => chat.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))).catch(() => {});
        const settle = async () => { await frames(); await sleep(250); await frames(); };
        const away = async () => {
          const bar = await chat.locator('#bottom').boundingBox().catch(() => null);
          if (bar) await page.mouse.move(bar.x + 2, bar.y + bar.height - 2).catch(() => {});
          await page.mouse.move(2, 2).catch(() => {});
        };
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine, desk));
        const drawn = await until(() => chat.evaluate(() => (document.querySelectorAll('#log > .msg.user').length >= 5
          && !!document.querySelector('#log > .msg.user.peer a.peer-name') && !!document.querySelector('#log > .msg.user .relay-by')) || null).catch(() => null), 15000, 200);
        if (!check(!!drawn, at('the made-up conversation is drawn: your messages, Release desk\'s, the hand-off and the supervisor\'s'), drawn)) continue;
        await settle();
        /* Scrolled so that message i has just gone above the log: the page's pin and message i's row. */
        const pinned = async (i, under) => {
          const ok = await chat.evaluate(scrollFor, [i, under]).catch(() => false);
          await settle();
          const r = await chat.evaluate(readPin, i).catch(() => null);
          return { ok, ...(r || {}) };
        };

        // PS1. Release desk's message.
        const peer = await pinned(1);
        const pp = peer.pin, pr = peer.row;
        check(peer.ok && !!pp && !!pr && pp.id === pr.id, at("scrolled past Release desk's message, its copy is pinned"), peer);
        check(!!pp && pp.from && pp.over && pr.name === DESK && pp.name === pr.name && pp.link && pp.tag === '' && pp.mark === pr.mark && pp.mark === 'R',
          at("the copy has its row's line over its words: Release desk's name, a link, and its round mark's letter"), { pin: pp, row: pr });
        check(!!pp && pp.round && pp.markBg === pr.markBg && pp.markInk === pr.markInk && pp.markLeft && pp.lined,
          at("the mark in the row's colours at the left of the line, the line and the words in from it, as on the row"), { pin: pp, row: pr });
        check(!!pp && !!pr.time && pp.time === pr.time && !pp.timeBefore, at('the time on that line, as on the row, and not again before the words'), { pin: pp, row: pr });
        await away();
        await p.dark({ features: ['pin sender'], part: EDITOR,
          expect: `A ${p.agent} chat tab in Dark Modern, scrolled so that a message from another conversation has just gone above the top of the log. Pinned over the top of the log is its copy: on its first line a small round mark with a white "R" in the sender's colour at the left, then "${DESK}" in bold link colour and the time in small grey; under that line, in from the mark as the line is, two lines of "The release notes are drafted and the changelog is merged. Read the upgrade section…" cut at the end of the second line. The copy has a faint grey fill and a bar on its left in the mark's colour; nothing of the rows under it shows through. Below it the reply's paragraphs ("Step … of reply 2: …"). Not: a copy with only the time and the words, no name; the name or the mark cut off or overlapping the words.` });
        if (p.engine === 'claude') {
          await theme(LIGHT);
          const lit = await until(() => chat.evaluate(() => document.body.classList.contains('vscode-light') || null).catch(() => null), 15000, 200);
          await settle();
          await again();
          const light = await pinned(1);
          check(!!lit && !!light.pin && light.pin.from && light.pin.name === DESK && light.pin.markBg === light.row.markBg,
            at("in Light Modern the copy keeps its row's line and mark colour"), light);
          await away();
          await shot('pin-sender-02-claude-light', { features: ['pin sender', 'light theme'], part: EDITOR,
            expect: `The same Claude Code chat tab in Light Modern: the pinned copy of ${DESK}'s message with its round "R" mark, "${DESK}" in the link colour and the time on its first line, the two lines of its words under it, every word readable on the very faint grey fill.` });
          await theme(DARK);
          await until(() => chat.evaluate(() => document.body.classList.contains('vscode-dark') || null).catch(() => null), 15000, 200);
          await settle();
        }

        // PS2. The hand-off.
        const hand = await pinned(2);
        check(hand.ok && !!hand.pin && hand.pin.id === hand.row.id && hand.pin.from && hand.pin.name === hand.row.name && hand.row.name === DESK
          && hand.row.tag === 'handoff' && hand.pin.tag === 'handoff' && hand.pin.mark === hand.row.mark,
        at('the copy of the hand-off has its row\'s line, saying "handoff" beside the name'), hand);

        // PS3. The supervisor's message.
        const sup = await pinned(3);
        check(sup.ok && !!sup.pin && sup.pin.id === sup.row.id && !sup.pin.from && sup.row.relay === `Sent by ${DESK}` && sup.pin.relay === sup.row.relay,
          at("the copy of the supervisor's message has no line over its words and, under them, the words its row has under its box"), sup);
        // PS7. The copy's words drawn as the row's: the supervisor's own sentence marked.
        const none = 'rgba(0, 0, 0, 0)';
        const sm = sup.pin && sup.pin.marks, sr = sup.row && sup.row.marks;
        check(!!sm && !!sr && sr.own.length === 1 && sr.own[0] === SUP_OWN && sm.own.length === 1 && sm.own[0] === sr.own[0]
          && !!sm.ownBg && sm.ownBg !== none && sm.ownBg === sr.ownBg && sm.ownInk === sr.ownInk && sm.focusable === 0,
        at("the copy of the supervisor's message marks the supervisor's own sentence in the row's fill and ink"), { pin: sm, row: sr });
        if (p.engine === 'claude') {
          await away();
          await shot('pin-sender-03-claude-relay', { features: ['pin sender'], part: EDITOR,
            expect: `A Claude Code chat tab in Dark Modern, scrolled past a message a supervisor passed on: its pinned copy, with a purple bar, shows "Run the nightly suite again before you merge." with its time, then "${SUP_OWN}" on a purple fill, as the row marks it, the words cut at the end of the second line; under them in small grey "Sent by ${DESK}", "${DESK}" in the link colour. No round mark or name line over the words.` });
        }

        // PS4. Your message.
        const own = await pinned(0);
        check(own.ok && !!own.pin && own.pin.id === own.row.id && !own.pin.from && !own.pin.relay, at('the copy of your message has neither'), own);
        // PS7. Its code drawn as code, in the row's font and fill, with no backquote left.
        const om = own.pin && own.pin.marks, or = own.row && own.row.marks;
        check(!!om && !!or && or.codes.length === 1 && or.codes[0] === OWN_CODE && om.codes.length === 1 && om.codes[0] === OWN_CODE && !om.ticks
          && !!om.codeFont && om.codeFont === or.codeFont && om.codeBg === or.codeBg && om.codeInk === or.codeInk,
        at('the copy of your message draws its code in backquotes as the row does, with no backquote left'), { pin: om, row: or });

        // PS5. Room under the copy, with its line, kept clear of the next message.
        const first = await pinned(1);
        const h = first.pin ? first.pin.height : 0;
        const ROOM = 24;
        const close = await pinned(1, Math.ceil(10 + h + ROOM - 6));
        check(close.ok && (!close.pin || (typeof close.next === 'number' && close.pin.bottom <= close.next - ROOM + 0.5)),
          at(`the next message's row brought up to ${Math.ceil(10 + h + ROOM - 6)}px, the copy, ${Math.round(h)}px tall with its line, keeps ${ROOM}px clear of it`), { h, close });

        // PS6. Its names open what the row's open.
        await pinned(1);
        await away();
        await chat.click('#pinned .pin-from a.peer-name').catch((e) => console.log(`  note  ${at('click')}: ${e.message}`));
        const toDesk = await until(async () => ((await inFront()) === deskId ? true : null), 15000);
        check(!!toDesk, at("a click on Release desk's name in the copy brings Release desk's tab to the front"), { front: await inFront(), desk: deskId });
        await front(`agenttowerchat-session:/${opened.id}`).catch(() => {});
        await until(async () => ((await inFront()) === opened.id ? true : null), 10000);
        await again();
        /* The supervisor's name: a click on the row's first, then on the copy's, each from this page. */
        const viaRow = async (sel, scroll) => {
          await chat.evaluate(scrollFor, scroll).catch(() => {});
          await settle();
          await chat.click(sel).catch((e) => console.log(`  note  ${at('click')}: ${e.message}`));
          const went = await until(async () => ((await inFront()) === deskId ? true : null), 10000);
          await front(`agenttowerchat-session:/${opened.id}`).catch(() => {});
          await until(async () => ((await inFront()) === opened.id ? true : null), 10000);
          await again();
          return !!went;
        };
        const rowRelay = await viaRow('#log > .msg.user.supervisor .relay-by a.relay-name', [2, 200]);
        const pinRelay = await viaRow('#pinned > .relay-by a.relay-name', [3, null]);
        check(pinRelay === rowRelay, at(`a click on the supervisor's name in the copy does what a click on the row's does (${rowRelay ? 'brings Release desk to the front' : 'opens nothing here'})`), { rowRelay, pinRelay });
      } finally {
        await opened.done();
      }
    }
  } finally {
    await closeChat(deskId);
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(agyWas).catch(() => {});
  }
}

module.exports = { run, viewFor, readPin, scrollFor };
