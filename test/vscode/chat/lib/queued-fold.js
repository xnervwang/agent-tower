// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long queued message folds as your sent messages do (chat.js queuedFold, foldButton), for test/vscode/chat/run.js on
 * the stand-ins: a Claude Code conversation on the stand-in claude (lib/t3-replies-common.js) and an OpenCode one on
 * the fake backend, each in a tab in turn, posted a made-up conversation with a long message of yours sent and answered
 * (lib/own-message-fold-room.js viewFor), then heads with messages waiting in its queue, as the extension posts them
 * (chat/src/ui/view-model.js head()): one of yours, a short one, one a supervisor passed on and one from another
 * conversation.
 *
 *   folded    a long queued message shows as many lines as the sent one, its box clipped at the same height, with Show
 *             more at the same place at the end of its fold and in the same style; a short one has neither button
 *   opened    Show more shows all its words, the last of them in sight once its box is scrolled to its foot, and Show
 *             less takes Show more's place
 *   kept      a row stays the same element while what it shows stays the same: one opened stays open, the same
 *             row, when a new message joins the queue, and one folded again with Show less stays folded as the same
 *             queue comes again
 *   relayed   one a supervisor passed on and one from another conversation fold and open the same way
 *   pressed   while heads come every 16 ms with the same queue, as the extension posts them while the agent streams
 *             (chat/src/ui/chat-panel.js FLUSH_MS), a real press of the pointer held 100 ms on Show more opens the
 *             message, and one on Send all now and on Remove from queue has the page do what they say
 *   length    with agentTower.chat.foldedMessageLines changed, the queued messages fold at the new length as the sent one
 *             does
 *
 * The page's own heads can replace the queue drawn from the posted ones (the stand-in's conversation is idle), so each
 * read posts the queue again when its rows are gone. The tabs are closed and the setting put back.
 */
const fr = require('./own-message-fold-room');
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
const FOLD_KEY = 'agentTower.chat.foldedMessageLines';
/* Long words: lines of different lengths, some of which wrap, then a short last line, starting with `start`. */
const long = (start) => [
  `${start} about the October rows.`,
  ...Array.from({ length: 18 }, (_, i) => (i % 3 === 0
    ? `Line ${i + 2}: the October rows and the November rows are checked against the totals of the month, `.repeat(3).trim()
    : `Line ${i + 2} of a queued message about the October rows.`)),
  `The end of ${start.toLowerCase()}.`,
].join('\n');
const OWN = 'First queued message';
const SECOND = 'Second queued message';
const SUP = 'Message the supervisor passed on';
const PEER = 'Message from another conversation';
const SHORT = 'Reply with only the word nine.';
/* Made-up senders: a supervisor and another conversation. */
const LEAD = { sourceId: 'opencode', sessionId: 'ses_queuedfold_lead', title: 'Fleet lead' };
const WORKER = { sourceId: 'claude-code', sessionId: '6f1c2b9e-0d3a-4c71-9e52-7a8b4d0c1f23', title: 'Fleet worker' };

/* When the messages of the queue were sent, the same in every head, as a head gives a queued message's time. */
const SENT_AT = Date.now() - 5000;

/* The head that puts `rows` in the queue: on a Claude Code page your messages are the ones its program holds
   (head.held, with Remove from queue and Send now), on another page the page's own copies (head.queued); a relayed one
   is a page's copy on both. */
function headFor(base, engine, rows) {
  const at = SENT_AT;
  const own = rows.filter((r) => !r.supervisor && !r.sender);
  const relayed = rows.filter((r) => r.supervisor || r.sender);
  const copy = (r) => ({ id: r.id, text: r.text, at, ...(r.supervisor ? { supervisor: r.supervisor } : {}), ...(r.sender ? { sender: r.sender } : {}) });
  const head = { ...base, status: 'working', turnStartedAt: at, queued: relayed.map(copy) };
  if (engine === 'claude') {
    head.held = own.map((r) => ({ messageId: r.id, text: r.text, typed: true, at }));
    head.heldActions = { ids: own.map((r) => r.id), sendNow: true };
  } else head.queued = [...own.map(copy), ...head.queued];
  return head;
}

/* In the page: the message whose words start with `start` in the rows `sel`, its fold, Show more and Show less, as
   rectangles and the buttons' looks, and whether all its words can be seen: opened, its fold as tall as its words,
   and its last words inside its box once the box is scrolled to its foot. `mark` marks the row, which a row drawn anew
   does not carry. */
function readRow({ sel, start, mark = false, foot = false }) {
  const m = [...document.querySelectorAll(sel)].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  if (!m) return null;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height }; };
  const clip = m.querySelector('.fold-clip'), box = m.querySelector('.user-box'), fold = m.querySelector('.fold'), bubble = m.querySelector('.bubble');
  const marked = !!m.__queuedFold;
  if (mark) m.__queuedFold = true;
  const btn = (e) => {
    if (!e || e.hidden || getComputedStyle(e).display === 'none') return null;
    const s = getComputedStyle(e);
    /* Its shape and its words' colour; its fill is its box's own, which a queued box has a shade darker. */
    return { rect: rect(e), text: e.textContent.trim(),
      look: [s.position, s.fontSize, s.fontWeight, s.minHeight, s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft, s.borderTopLeftRadius, s.color].join(' ') };
  };
  /* An opened box at the end of the log grows under the bottom bar, where the log follows it with its next update;
     the row is brought into view as a reader scrolls to it. */
  if (foot && box) { box.scrollTop = box.scrollHeight; m.scrollIntoView({ block: 'center' }); }
  let lastSeen = null;
  if (bubble && box) {
    const range = document.createRange();
    range.selectNodeContents(bubble);
    const rs = [...range.getClientRects()].filter((x) => x.width > 0.5 && x.height > 0.5);
    const last = rs.length ? rs[rs.length - 1] : null;
    const b = box.getBoundingClientRect();
    lastSeen = !!last && last.bottom <= b.bottom + 0.5 && last.top >= b.top - 0.5;
  }
  return { marked, folded: !!clip && clip.classList.contains('folded'), clip: clip ? rect(clip) : null, full: clip ? clip.scrollHeight : 0,
    line: bubble ? parseFloat(getComputedStyle(bubble).lineHeight) : 0, box: box ? rect(box) : null, fold: fold ? rect(fold) : null,
    more: btn(m.querySelector('.fold-more')), less: btn(m.querySelector('.fold-less')), lastSeen, queued: m.classList.contains('queued-msg') };
}

/* The rows of the pressed part: a long message and a short one the agent holds, both of which it can take back or send
   now, on a Claude Code and on an OpenCode page alike. */
const PRESSED = [{ id: 'qf-press-1', text: long(OWN) }, { id: 'qf-press-2', text: SHORT }];
/* How long a press is held, as a person's click holds it. */
const HOLD_MS = 100;

/* How often the extension posts a head while the agent streams (chat/src/ui/chat-panel.js FLUSH_MS), and how many of
   them a press held HOLD_MS has to span. */
const FLUSH_MS = 16;
const HEADS_HELD = 3;

/* In the page: the heads of the stream (`qfStream`) counted as they come, and each row that says it is busy (its
   button pressed), as `<id>:<what>`, recorded as it comes. Also what the pointer's presses reached and when the note
   over the message box showed or hid, as `<event> <element> <ms>`, for the readout of a press that did nothing. */
function watchStream() {
  window.__qfHeads = 0;
  window.__qfBusy = [];
  window.__qfSeen = [];
  if (!window.__qfCount) {
    window.__qfCount = true;
    window.addEventListener('message', (e) => { if (e.data && e.data.type === 'update' && e.data.head && e.data.head.qfStream) window.__qfHeads++; });
    const at = () => Math.round(performance.now());
    const name = (t) => {
      const e = t && t.closest ? t.closest('button') || t : t;
      if (!e || !e.tagName) return '?';
      const cls = typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/)[0]}` : '';
      return `${e.tagName.toLowerCase()}${cls}${e.dataset && e.dataset.action ? `[${e.dataset.action}]` : ''}`;
    };
    for (const type of ['pointerdown', 'pointerup', 'click']) window.addEventListener(type, (e) => window.__qfSeen.push(`${type} ${name(e.target)} ${at()}`), true);
    /* A note shown anew with other words counts as shown again. */
    const noteEl = document.getElementById('note');
    if (noteEl) new MutationObserver(() => window.__qfSeen.push(`note ${noteEl.hidden ? 'hidden' : 'shown'} ${at()}`)).observe(noteEl, { attributes: true, attributeFilter: ['hidden'], childList: true });
  }
  const q = document.getElementById('queued');
  const note = () => {
    for (const r of document.querySelectorAll('#queued > .queued-msg[data-busy]')) {
      const k = `${r.dataset.queued}:${r.dataset.busy}`;
      if (!window.__qfBusy.includes(k)) window.__qfBusy.push(k);
    }
  };
  if (window.__qfWatch) window.__qfWatch.disconnect();
  window.__qfWatch = new MutationObserver(note);
  if (q) window.__qfWatch.observe(q, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-busy'] });
  return true;
}
function stopWatch() {
  if (window.__qfWatch) window.__qfWatch.disconnect();
  return { heads: window.__qfHeads || 0, busy: window.__qfBusy || [] };
}

/* Show more, Send all now and Remove from queue each pressed by the pointer for HOLD_MS while heads with the same queue come
   every FLUSH_MS, posted to the page from here as the extension posts them, so that no timer of the page's own, which
   the browser may slow, paces them. */
async function pressedWhileStreaming({ t, chat, at, view }) {
  const { page, check, until, sleep } = t;
  const was = SENT_AT;
  const h = { ...view.head, status: 'working', turnStartedAt: was, queued: [], qfStream: true,
    held: PRESSED.map((r) => ({ messageId: r.id, text: r.text, typed: true, at: was })), heldActions: { ids: PRESSED.map((r) => r.id), sendNow: true } };
  const rowSel = (id) => `#queued > .queued-msg[data-queued="${id}"]`;
  const box = async (sel) => {
    const e = await chat.$(sel).catch(() => null);
    const b = e ? await e.boundingBox().catch(() => null) : null;
    return b && b.width > 0 && b.height > 0 ? b : null;
  };
  const heads = () => chat.evaluate(() => window.__qfHeads || 0).catch(() => 0);
  /* The pointer over the row `id` (which shows its buttons), then down on its `sel` for HOLD_MS and up: whether it was
     pressed, how many heads the page took while it was held, and how far the button had moved down by then (px). */
  const press = async (id, sel) => {
    await chat.evaluate((s) => { const m = document.querySelector(s); if (m) m.scrollIntoView({ block: 'center' }); }, rowSel(id)).catch(() => {});
    const r = await until(() => box(rowSel(id)), 4000, 50);
    if (!r) return { pressed: false };
    await page.mouse.move(r.x + r.width / 2, r.y + Math.min(12, r.height / 2));
    const b = await until(() => box(`${rowSel(id)} ${sel}`), 4000, 50);
    if (!b) return { pressed: false };
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    const from = await heads();
    await sleep(HOLD_MS);
    const to = await heads();
    await page.mouse.up();
    const after = await box(`${rowSel(id)} ${sel}`);
    return { pressed: true, held: to - from, moved: after ? Math.round(after.y - b.y) : null };
  };
  const spans = (p) => !!p && p.pressed && p.held >= HEADS_HELD;
  const opened = () => chat.evaluate((s) => {
    const m = document.querySelector(s);
    const clip = m && m.querySelector('.fold-clip'), less = m && m.querySelector('.fold-less');
    return !!clip && !clip.classList.contains('folded') && !!less && !less.hidden;
  }, rowSel(PRESSED[0].id)).catch(() => false);
  const busy = () => chat.evaluate(() => (window.__qfBusy || []).slice()).catch(() => []);
  const seen = () => chat.evaluate(() => (window.__qfSeen || []).slice(-12)).catch(() => []);
  /* How many times the note over the message box has shown since the presses began. */
  const notes = () => chat.evaluate(() => (window.__qfSeen || []).filter((x) => x.startsWith('note shown')).length).catch(() => 0);
  /* Whether row `id` no longer says it is busy, read once the page has drawn two more frames: the first lays out what
     came before this read, and its resize observer keeps a log at its end there (chat.js `sized`); the second comes
     after that. False if no frame comes within a second. */
  const settled = (id) => chat.evaluate((s) => new Promise((done) => {
    setTimeout(() => done(false), 1000);
    requestAnimationFrame(() => requestAnimationFrame(() => { const m = document.querySelector(s); done(!!m && !m.dataset.busy); }));
  }), rowSel(id)).catch(() => false);
  await chat.evaluate(watchStream);
  let streaming = true;
  const stream = (async () => {
    while (streaming) {
      const from = Date.now();
      await chat.evaluate((x) => window.postMessage({ type: 'update', items: [], head: x }, '*'), h).catch(() => {});
      const left = FLUSH_MS - (Date.now() - from);
      if (left > 0) await sleep(left);
    }
  })();
  try {
    const shown = await until(() => box(`${rowSel(PRESSED[0].id)} .fold-more`), 8000, 100);
    if (!check(!!shown, `${at}, pressed while the agent streams: the long held message is folded with Show more`, shown)) return;
    const more = await press(PRESSED[0].id, '.fold-more');
    const open = more.pressed && await until(async () => ((await opened()) ? true : null), 3000, 100);
    check(spans(more) && !!open, `${at}, pressed while the agent streams: a press of the pointer held ${HOLD_MS} ms on Show more, over ${HEADS_HELD} heads or more, opens the message`, { ...more, seen: await seen() });
    const noted = await notes();
    const send = await press(PRESSED[1].id, '.queued-act[data-action="sendAll"]');
    const sent = send.pressed && await until(async () => ((await busy()).includes(`${PRESSED[1].id}:sendAll`) ? true : null), 3000, 100);
    check(spans(send) && !!sent, `${at}, pressed while the agent streams: a press held ${HOLD_MS} ms on Send all now, over ${HEADS_HELD} heads or more, sends the messages`, { ...send, busy: await busy(), seen: await seen() });
    /* The stand-ins hold none of these made-up messages, so the agent answers Send all now with the rows as they were
       (heldSettled) and a note over the message box that it could not send it (chat-panel.js heldAction). The note makes
       the bottom bar a line taller, and a log at its end keeps its end in sight (chat.js `sized`), which moves the queue
       up by that line: a press held while the answer comes ends off the button it went down on, and no click comes of
       it. So the next press waits for the answer and for the frames that move the queue. */
    const answered = !!sent && !!await until(async () => ((await notes()) > noted && await settled(PRESSED[1].id) ? true : null), 3000, 100);
    const remove = await press(PRESSED[0].id, '.queued-act[data-action="remove"]');
    const removed = remove.pressed && await until(async () => ((await busy()).includes(`${PRESSED[0].id}:remove`) ? true : null), 3000, 100);
    check(spans(remove) && !!removed, `${at}, pressed while the agent streams: a press held ${HOLD_MS} ms on Remove from queue, over ${HEADS_HELD} heads or more, removes the message`, { ...remove, answered, busy: await busy(), seen: await seen() });
  } finally {
    streaming = false;
    await stream;
    const ran = await chat.evaluate(stopWatch).catch(() => null);
    check(!!ran && ran.heads >= 20, `${at}, pressed while the agent streams: heads came all through the presses`, ran);
    await page.mouse.move(2, 450).catch(() => {});
  }
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const helpers = require('./window').helpers(call);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  /* The pictures, each page folded, opened and with the relayed messages. */
  const picture = (key, opts) => {
    switch (key) {
      case 'claude folded': return shot('queued-fold-01-claude-folded', opts);
      case 'claude opened': return shot('queued-fold-01-claude-opened', opts);
      case 'claude relayed': return shot('queued-fold-01-claude-relayed', opts);
      case 'opencode folded': return shot('queued-fold-02-opencode-folded', opts);
      case 'opencode opened': return shot('queued-fold-02-opencode-opened', opts);
      default: return shot('queued-fold-02-opencode-relayed', opts);
    }
  };
  const foldWas = await call(`return vscode.workspace.getConfiguration().inspect(${JSON.stringify(FOLD_KEY)}).globalValue;`).catch(() => undefined);

  const pages = [
    { engine: 'claude', agent: 'Claude Code', tag: 'claude',
      open: async () => { const c = await t3.open(t, 'queued-fold'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode', tag: 'opencode',
      open: async () => {
        const known = (await chatTabs()).map((x) => x.id);
        await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
        const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
        return id ? { id, done: () => closeChat(id) } : null;
      } },
  ];

  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `queued fold: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `queued fold: the ${p.agent} conversation's page`, opened.id)) continue;
        const at = `queued fold, ${p.agent} page`;
        const view = fr.viewFor(p.engine);
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), view);
        let rows = [];
        const post = () => chat.evaluate((h) => window.postMessage({ type: 'update', items: [], head: h }, '*'), headFor(view.head, p.engine, rows));
        const queue = (next) => { rows = next; return post(); };
        /* A queued message read, its queue posted again first if a head of the page's own took its rows away. */
        const read = async (start, opts = {}) => {
          const want = rows.length;
          const have = await chat.evaluate(() => document.querySelectorAll('#queued > .queued-msg').length).catch(() => 0);
          if (have !== want) await post();
          return chat.evaluate(readRow, { sel: '#queued > .queued-msg', start, ...opts }).catch(() => null);
        };
        const when = (start, ok, opts = {}, ms = 8000) => until(async () => { const r = await read(start, opts); return r && ok(r) ? r : null; }, ms, 200);
        const sent = () => chat.evaluate(readRow, { sel: '#log > .msg.user:not(.queued-msg)', start: 'Line 1 of a long message' }).catch(() => null);
        const press = (start, which) => chat.evaluate((x) => {
          const m = [...document.querySelectorAll('#queued > .queued-msg')].find((n) => ((n.querySelector('.bubble') || {}).textContent || '').startsWith(x.start));
          const b = m && m.querySelector(x.which);
          if (!b || b.hidden) return false;
          b.click();
          return true;
        }, { start, which }).catch(() => false);
        const away = () => page.mouse.move(2, 450).catch(() => {});

        const s0 = await until(async () => { const x = await sent(); return x && x.folded && x.more ? x : null; }, 10000, 200);
        if (!check(!!s0, `${at}: the long message sent before is folded with Show more`, s0 || await sent())) continue;

        // Folded: as tall as the sent one, Show more at the same place and in the same style; none on a short one.
        await queue([{ id: 'qf-own-1', text: long(OWN) }, { id: 'qf-short-1', text: SHORT }]);
        const f = await when(OWN, (x) => x.folded && !!x.more);
        if (check(!!f, `${at}: a long queued message of yours is folded with Show more`, f || await read(OWN))) {
          check(near(f.clip.height, s0.clip.height) && f.full > f.clip.height + f.line, `${at}: folded, it shows as many lines as your sent message (${f.clip.height}px against ${s0.clip.height}px)`, { queued: f.clip, sent: s0.clip, full: f.full });
          check(!f.less, `${at}: folded, it has no Show less`, f.less);
          check(f.more.text === s0.more.text && f.more.look === s0.more.look, `${at}: its Show more reads and looks as the sent message's`, { queued: f.more, sent: s0.more });
          check(near(f.fold.right - f.more.rect.right, s0.fold.right - s0.more.rect.right, 1) && near(f.fold.bottom - f.more.rect.bottom, s0.fold.bottom - s0.more.rect.bottom, 1),
            `${at}: its Show more lies at the same place at the end of its fold as the sent message's`, { queued: [f.fold, f.more.rect], sent: [s0.fold, s0.more.rect] });
        }
        const sh = await read(SHORT);
        check(!!sh && !sh.folded && !sh.more && !sh.less && sh.lastSeen, `${at}: a short queued message is shown whole, with neither Show more nor Show less`, sh);
        await away();
        await picture(`${p.tag} folded`, { part: EDITOR, features: ['queued message fold'],
          expect: `A ${p.agent} chat tab: at the end of the conversation, after a long message of yours folded with "Show more" and its reply LONG, a queued message in a dashed box with "Queued" at its top right, holding "First queued message about the October rows." and the lines under it folded to as many lines as the sent message above, the last of them fading out, with "Show more" and a small down arrow at the right end of that faded line, inside the box; under it a short queued message "Reply with only the word nine." whole, with no Show more. Not: a queued box cut off mid-line with no button, or Show more over the Queued label.` });

        // Opened: all its words, Show less in Show more's place.
        await press(OWN, '.fold-more');
        const o = await when(OWN, (x) => !x.folded && !!x.less && !x.more, { foot: true });
        check(!!o && o.lastSeen && o.clip.height >= o.full - 1, `${at}: Show more opens the queued message, all its words seen to the last once its box is scrolled to its foot, with Show less in Show more's place`, o || await read(OWN, { foot: true }));
        await away();
        await picture(`${p.tag} opened`, { part: EDITOR, features: ['queued message fold'],
          expect: `The same tab with the long queued message opened and its box scrolled to its foot: its last line "The end of first queued message." at the bottom of its dashed box, "Show less" with a small up arrow at the right end of that line, and "Queued" still at the box's top right. Not: words cut off with no way on, or Show less over any words.` });

        // Kept: a new message joins the queue and the opened one stays open, the same row.
        await chat.evaluate(readRow, { sel: '#queued > .queued-msg', start: OWN, mark: true });
        await queue([{ id: 'qf-own-1', text: long(OWN) }, { id: 'qf-short-1', text: SHORT }, { id: 'qf-own-2', text: long(SECOND) }]);
        const second = await when(SECOND, (x) => x.folded && !!x.more);
        const r1 = await read(OWN);
        check(!!r1 && r1.marked && !r1.folded && !!r1.less && !r1.more, `${at}: as a new message joins the queue, the queued message you opened stays open, the same row`, r1);
        check(!!second, `${at}: the long message that joined the queue is folded with Show more`, second || await read(SECOND));

        // Folded again with Show less, and still folded once the queue is drawn anew.
        await press(OWN, '.fold-less');
        const back = await when(OWN, (x) => x.folded && !!x.more && !x.less);
        check(!!back && near(back.clip.height, s0.clip.height), `${at}: Show less folds the queued message again, as tall as before`, back || await read(OWN));
        await chat.evaluate(readRow, { sel: '#queued > .queued-msg', start: OWN, mark: true });
        await post();
        const r2 = await read(OWN);
        check(!!r2 && r2.marked && r2.folded && !!r2.more, `${at}: as the same queue comes again, the queued message folded again stays folded, the same row`, r2);

        // Relayed: a supervisor's and another conversation's queued messages fold and open the same way.
        await queue([{ id: 'qf-sup-1', text: long(SUP), supervisor: LEAD }, { id: 'qf-peer-1', text: long(PEER), sender: WORKER }]);
        for (const [start, who] of [[SUP, 'a supervisor passed on'], [PEER, 'from another conversation']]) {
          const rf = await when(start, (x) => x.folded && !!x.more);
          if (!check(!!rf, `${at}: a long queued message ${who} is folded with Show more`, rf || await read(start))) continue;
          check(near(rf.clip.height, s0.clip.height, rf.line / 2) && rf.more.look === s0.more.look, `${at}: the one ${who} folds to as many lines as your sent message, with the same Show more`, { queued: rf.clip, sent: s0.clip, more: rf.more, sentMore: s0.more });
          await press(start, '.fold-more');
          const ro = await when(start, (x) => !x.folded && !!x.less, { foot: true });
          check(!!ro && ro.lastSeen, `${at}: Show more opens the one ${who}, all its words seen to the last`, ro || await read(start, { foot: true }));
        }
        await chat.evaluate(readRow, { sel: '#queued > .queued-msg', start: PEER, mark: true });
        await post();
        const rp = await read(PEER);
        check(!!rp && rp.marked && !rp.folded && !!rp.less, `${at}: as the same queue comes again, the opened message from another conversation stays open, the same row`, rp);
        await away();
        await picture(`${p.tag} relayed`, { part: EDITOR, features: ['queued message fold'],
          expect: `The same tab with two queued messages at the end of the conversation, each in a dashed box with "Queued" at its top right: one with a purple bar holding "Message the supervisor passed on…", with "Sent by Fleet lead" under its box, and one from another conversation under a round mark and the name "Fleet worker". Both are opened, each showing "Show less" with a small up arrow at the right end of its last line. Not: a box cut off mid-line with no button.` });

        // Pressed while the agent streams: real presses held 100 ms as heads with the same queue come every 16 ms.
        await pressedWhileStreaming({ t, chat, at, view });

        // The length: agentTower.chat.foldedMessageLines changes the queued folds as it does the sent one's.
        await queue([{ id: 'qf-own-3', text: long(OWN) }]);
        await when(OWN, (x) => x.folded && !!x.more);
        await helpers.setting('agentTower.chat.foldedMessageLines', 3);
        const s3 = await until(async () => { const x = await sent(); return x && x.folded && x.clip.height < s0.clip.height - x.line ? x : null; }, 8000, 200);
        const q3 = s3 ? await when(OWN, (x) => x.folded && near(x.clip.height, s3.clip.height)) : null;
        check(!!s3 && !!q3, `${at}: with ${FOLD_KEY} 3 the queued message folds at the new length as your sent one does`, { sent: s3 && s3.clip, queued: q3 ? q3.clip : await read(OWN) });
        await helpers.setting('agentTower.chat.foldedMessageLines', foldWas === undefined ? null : foldWas);
        await until(async () => { const x = await sent(); return x && near(x.clip.height, s0.clip.height) ? x : null; }, 8000, 200);
      } finally {
        await opened.done();
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await helpers.setting('agentTower.chat.foldedMessageLines', foldWas === undefined ? null : foldWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  }
}

module.exports = { run, readRow, headFor };
