// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row the chat page cannot draw, for test/vscode/chat/run.js. Rows are posted to a new conversation's page the way
 * the extension posts them, and the page is made to throw while it draws one reply (its innerHTML throws for one word):
 * that reply alone gives way to the card the Claude Code panel's new look draws for a part it could not show, a box
 * with Something went wrong, Couldn't show this part., Show logs and the error, with the rows before and after it drawn
 * as usual, and the extension's log has the error, which Show logs opens. The page is an OpenCode one, whose reply's
 * one-line text before a call stays a reply, so the card is a box at the column's edge, off the line of the calls. The
 * same reply, posted again with words that render, is drawn in place of the card. Reloaded, the page shows the
 * conversation as the extension has it. Then, on the pages of a new Claude Code conversation (its channel the stand-in
 * claude program, lib/claude-program.js) and a new OpenCode one,
 * three turns whose remark throws arrive in each order a real conversation can bring them in, update by update as the
 * extension posts a turn's events: all at once; the remark first, its words drawn and thrown before its call comes; and
 * the call in the same moment as the remark, before its words are drawn. On the Claude Code page, where a reply's
 * one-line text before its call is a step, each card is the remark's step, a red dot on the line down to the call; on
 * the OpenCode page, whose replies' one-line texts before a call stay replies, a box at the column's edge; drawn the
 * same in all three.
 */
const fs = require('fs');
const path = require('path');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { withClaudeProgram } = require('./claude-program');

const WORD = 'PART_BROKEN_HERE';
const WHY = 'row made to throw by the window test';

/* t: { page, call, check, shot, until, sleep, frameWith, real, logs, id } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, real, logs, id } = t;
  if (real) return;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  let chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the row that cannot be drawn')) return;
  await chat.evaluate(({ word, why }) => {
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    window.__partBrokenInnerHtml = own;
    Object.defineProperty(Element.prototype, 'innerHTML', {
      configurable: true,
      get() { return own.get.call(this); },
      set(v) { if (String(v).includes(word)) throw new TypeError(why); own.set.call(this, v); },
    });
  }, { word: WORD, why: WHY });
  /* Every row at the same time, the reply posted again too, as the extension posts a row that changes. */
  const at = Date.now();
  const post = (items) => chat.evaluate(({ list, now }) => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'update', now, items: list.map((x) => ({ ...x, at: now })) } }));
  }, { list: items, now: at });
  const turn = 'pb-turn';
  await post([
    { id: 'pb1', kind: 'user', turn, text: 'Write three short replies.' },
    { id: 'pb2', kind: 'text', turn, text: 'The first reply is drawn as usual.' },
    { id: 'pb3', kind: 'text', turn, text: `The second reply cannot be drawn: ${WORD}.` },
    { id: 'pb4', kind: 'tool', turn, name: 'bash', summary: 'echo after', input: '{"command":"echo after"}', state: 'done', result: 'after' },
    { id: 'pb5', kind: 'text', turn, text: 'The last reply is drawn as usual too.' },
  ]);
  /* The log's rows from pb1 on, in order: each row's id, shown or not, and a card with its words. */
  const rows = () => chat.evaluate(() => {
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && !!e.getClientRects().length;
    /* A 1px border as this page draws it: zoomed out, as the macOS runs are (run.js fitZoom), a border is drawn in whole
       device pixels, 1px at level -2 coming to 1.44px. */
    const probe = document.createElement('div');
    probe.style.cssText = 'position: absolute; visibility: hidden; border-top: 1px solid';
    document.body.appendChild(probe);
    const thin = getComputedStyle(probe).borderTopWidth;
    probe.remove();
    const out = [];
    for (const n of document.getElementById('log').children) {
      if (n.classList.contains('turn-broken')) {
        const part = (s) => n.querySelector(s) || null;
        const css = (s, k) => (part(s) ? getComputedStyle(part(s))[k] : '');
        const box = part('.part-broken') ? getComputedStyle(part('.part-broken')) : {};
        out.push({ card: true, shown: shown(n), role: n.getAttribute('role'), step: n.classList.contains('tl') && n.classList.contains('part-broken-step'), steps: n.dataset.steps || '',
          dot: getComputedStyle(n, '::before').backgroundColor, indent: part('.part-broken') ? Math.round(part('.part-broken').getBoundingClientRect().left - n.getBoundingClientRect().left) : null,
          mark: shown(part('.codicon-error')), head: (part('.part-broken-head') || {}).textContent,
          what: (part('.part-broken-what') || {}).textContent, logs: (part('a.part-broken-logs') || {}).textContent, why: (part('.part-broken-why') || {}).textContent,
          edge: box.borderTopWidth, thin, fill: box.backgroundColor, headColor: css('.part-broken-head', 'color'), whatColor: css('.part-broken-what', 'color'),
          headWeight: css('.part-broken-head', 'fontWeight'), whyFill: css('.part-broken-why', 'backgroundColor') });
      } else if (n.dataset && /^pb\d$/.test(n.dataset.id || '')) out.push({ id: n.dataset.id, shown: shown(n), steps: n.dataset.steps || '', text: n.textContent.replace(/\s+/g, ' ').trim() });
    }
    return out;
  });
  const broken = await until(async () => { const r = await rows(); return r.some((x) => x.card) && r.filter((x) => x.id).length === 5 ? r : null; }, 10000, 100);
  const ids = (r) => (r || []).map((x) => (x.card ? 'card' : x.shown ? x.id : `[${x.id}]`)).join(' ');
  const card = (broken || []).find((x) => x.card);
  check(!!broken && ids(broken) === 'pb1 pb2 card [pb3] pb4 pb5',
    'a reply the page cannot draw gives way to a card in its place; the message, the reply before it, the call and the reply after it are drawn', { rows: broken || await rows() });
  check(!!card && card.shown && card.role === 'alert' && card.head === 'Something went wrong' && card.what === "Couldn't show this part." && card.logs === 'Show logs'
    && card.why === `Error rendering content: ${WHY}`, "the card says Something went wrong, Couldn't show this part., Show logs and the error", card);
  check(!!card && !card.mark && card.edge === card.thin && !/rgba\(0, 0, 0, 0\)|transparent/.test(card.fill) && card.headColor !== card.whatColor && card.headWeight === '500'
    && /rgba\(0, 0, 0, 0\)|transparent/.test(card.whyFill),
  "as in a message's row of the new look: a box with an edge and a fill, no error mark, its head in another colour at weight 500, the error with no fill", card);
  /* The hidden reply's one line before the call after it stays a reply on an OpenCode page: its card is a box at the
     column's edge, not a step of the turn's line. */
  check(!!card && !card.step && !card.steps && card.indent < 15,
    "an OpenCode reply's one-line text before a call is replaced by a card at the column's edge, not on the calls' line", card);
  /* The extension's log, as Show Logs opens it, has the error once: read from every session folder's windows, since a
     step before this one that opened a window of its own left a newer folder than this window's (lib/key-times.js
     chatLog). VS Code writes its logs with the system's line ends, \r\n on Windows. */
  const chatLog = () => {
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
    if (!logs || !fs.existsSync(logs)) return '';
    const windows = (dir) => { try { return fs.readdirSync(dir).filter((d) => d.startsWith('window')); } catch (_) { return []; } };
    return fs.readdirSync(logs).sort().flatMap((s) => windows(path.join(logs, s)).map((d) => read(path.join(logs, s, d, 'exthost', id, 'Agent Tower Chat.log')))).join('\n');
  };
  const logged = await until(() => { const l = chatLog().split(/\r?\n/).filter((x) => x.includes(`could not draw a text row: TypeError: ${WHY}`)); return l.length ? l : null; }, 10000, 250);
  check(!!logged && logged.length === 1 && /\(chat\.js:\d+:\d+\)$/.test(logged[0]), "the extension's log has the error once, with where in the page's script it was thrown",
    { logged, end: chatLog().split(/\r?\n/).slice(-8) });
  if (broken) {
    await chat.evaluate(() => { const c = document.querySelector('#log .part-broken'); const l = document.getElementById('log'); if (c) l.scrollTop += c.getBoundingClientRect().top - l.getBoundingClientRect().top - 120; });
    await page.mouse.move(2, 450);
    await shot('pb1-part-broken', { features: ['part could not be drawn'],
      expect: 'In the log the user message "Write three short replies." and the reply "The first reply is drawn as usual.", then in place of the second reply a box with rounded corners, a thin edge and a darker fill, holding on four lines "Something went wrong" in a light red, "Couldn\'t show this part.", an underlined "Show logs" and "Error rendering content: row made to throw by the window test" in small grey code type with no fill of its own; no error icon in the box. The box starts at the column\'s left edge, where the replies\' words do, with no dot and no line, and the bash row "echo after" under it has its green dot; then the reply "The last reply is drawn as usual too.". No other reply is missing.',
      part: '#workbench\\.parts\\.editor' });
  }
  /* Show logs opens the extension's log in the Output panel. */
  if (card) {
    await chat.click('#log .part-broken a.part-broken-logs');
    const opened = await until(() => call('return vscode.workspace.textDocuments.some((d) => d.uri.scheme === "output" && decodeURIComponent(d.uri.toString()).includes(arg)) || null;', id), 10000);
    check(!!opened, "Show logs on the card opens the extension's log in the Output panel");
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
  }
  /* The reply comes again with words that draw: it is drawn where it was and the card goes. */
  await post([{ id: 'pb3', kind: 'text', turn, text: 'The second reply is drawn now.' }]);
  /* Its words are drawn a frame after the row comes back. */
  const redrawn = await until(async () => {
    const r = await rows();
    return !r.some((x) => x.card) && r.filter((x) => x.id && x.shown).length === 5 && r[2].text.includes('The second reply is drawn now.') ? r : null;
  }, 10000, 100);
  check(!!redrawn && ids(redrawn) === 'pb1 pb2 pb3 pb4 pb5' && redrawn[2].text.includes('The second reply is drawn now.'),
    'posted again with words that render, the reply replaces the card', { rows: redrawn || await rows() });
  if (redrawn) {
    /* Show logs left the pointer over the row that came up under it, and the Output panel took the focus. */
    await chat.hover('#input').catch(() => {});
    await chat.focus('#input').catch(() => {});
    await shot('pb2-part-redrawn', { features: ['part could not be drawn'],
      expect: 'The same part of the log with no card: "Write three short replies.", "The first reply is drawn as usual.", "The second reply is drawn now.", the bash row "echo after" and "The last reply is drawn as usual too.", in that order.',
      part: '#workbench\\.parts\\.editor' });
  }
  /* Those rows were posted to the page only; reloaded, the page draws the conversation as the extension has it. */
  await chat.evaluate(() => { if (window.__partBrokenInnerHtml) Object.defineProperty(Element.prototype, 'innerHTML', window.__partBrokenInnerHtml); }).catch(() => {});
  await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
  chat = await until(async () => {
    const f = await frameWith(page, '#input', 5000);
    return f && await f.evaluate(() => !document.querySelector('#log [data-id^="pb"]')).catch(() => false) ? f : null;
  }, 30000);
  check(!!chat, 'reloaded, the page shows the conversation again, without the rows posted to it');
  /* A new Claude Code conversation opens no tab while no claude program is found: its channel is the stand-in. */
  await withClaudeProgram(t, () => arrival(t, 'Claude Code', (o) => shot('pb3-arrival-claude', o)));
  await arrival(t, 'OpenCode', (o) => shot('pb4-arrival-opencode', o));
}

const TRUST = 'Trust this folder in Claude Code?';
/* Whether Claude Code's sign-in page shows over a page, and its Cancel, which puts it away. */
const signInShown = () => { const p = document.getElementById('clSignIn'); return !!p && !p.hidden && !!p.getClientRects().length; };
async function putSignInAway(chat) {
  await chat.locator('#clSignIn button', { hasText: 'Cancel' }).first().click().catch(() => {});
  for (let i = 0; i < 20 && await chat.evaluate(signInShown).catch(() => false); i++) await new Promise((r) => setTimeout(r, 250));
}
/* A turn's events as an engine gives them: your message, the remark written in two pieces, the second holding WORD,
   then the shell call the remark is on, of the same reply of the model, and its result. */
function turnEvents(n, engine, at) {
  const reply = `pbo-m${n}`;
  return {
    user: { type: 'userMessage', text: `Turn ${n}: print a word.`, at },
    start: { type: 'turnStart', turnId: `pbo${n}`, at },
    said: { type: 'text', delta: 'I will print the word ', replyId: reply, at: at + 100 },
    boom: { type: 'text', delta: `${WORD}.`, replyId: reply, at: at + 200 },
    call: { type: 'toolCall', id: `pbo-c${n}`, name: engine === 'claude' ? 'Bash' : 'bash', input: { command: `echo after${n}` }, replyId: reply, at: at + 300 },
    result: { type: 'toolResult', id: `pbo-c${n}`, content: `after${n}`, at: at + 400 },
    end: { type: 'turnEnd', turnId: `pbo${n}`, reason: 'endTurn', at: at + 500 },
  };
}
/* The orders, each the updates the page gets for one turn, by the names of turnEvents. A name after a + goes in an
   update of its own posted with the one before it, before the page draws a frame. */
const ORDERS = [
  { name: 'all at once', updates: [['user', 'start', 'said', 'boom', 'call', 'result', 'end']] },
  { name: 'the remark first', updates: [['user', 'start'], ['said'], ['boom'], ['call'], ['result', 'end']] },
  { name: 'the call before the remark is drawn', updates: [['user', 'start'], ['said'], ['boom', '+call'], ['result', 'end']] },
];

/* On a new conversation's page of `agent`, ORDERS one turn each, the page made to throw for WORD as above; `take`
   takes the picture. */
async function arrival(t, agent, take) {
  const { page, call, check, until, sleep, frameWith } = t;
  const engine = agent === 'Claude Code' ? 'claude' : 'opencode';
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call(`return vscode.commands.executeCommand("${engine === 'claude' ? 'agentTower.chat.newClaudeConversation' : 'agentTower.chat.newConversation'}");`).catch(() => {});
  const tab = await until(async () => (await activeId()) || null, 30000);
  const chat = tab ? await frameWith(page, '#input', 30000, tab) : null;
  const on = await (chat ? chat.evaluate(() => document.body.dataset.agent || '') : '');
  if (!check(!!chat && on === agent, `${agent}: a new conversation's page opens for the turns that come in order`, { tab, on })) return;
  if (engine === 'claude') {
    /* Claude Code's question about the folder, which the run's home has no record of: Cancel, so nothing starts. */
    const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
    if (await until(async () => ((await trustBox.count()) > 0) || null, 20000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click();
    await until(async () => ((await trustBox.count()) === 0) || null, 5000);
    /* Where Claude Code finds no sign-in, the sign-in page covers the conversation (claude-signin.js); its Cancel puts
       it away. The stand-in's channel decides the sign-in itself, so with it none shows. */
    if (await until(() => chat.evaluate(signInShown).catch(() => false).then((x) => x || null), 10000)) await putSignInAway(chat);
  }
  await chat.evaluate(({ word, why }) => {
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    Object.defineProperty(Element.prototype, 'innerHTML', {
      configurable: true,
      get() { return own.get.call(this); },
      set(v) { if (String(v).includes(word)) throw new TypeError(why); own.set.call(this, v); },
    });
  }, { word: WORD, why: WHY });
  /* The view the extension keeps, the items an update changed posted as it posts them, with the turn's head. The ids
     are this step's own, apart from any row the extension posts to the page. */
  let st = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  const sent = new Map();
  /* The id each turn's call is posted with, by the turn's number: a Claude Code page heads a command with no
     description by what it does, not by the command, and fills the call's IN box only once it is opened, so the call
     is known on the page by its row's id. */
  const callOf = new Map();
  const apply = (events) => {
    st = vm.reduceAll(events, st, Date.now());
    const view = vm.toView(st);
    const items = view.items.filter((it) => sent.get(it.id) !== JSON.stringify(it));
    for (const it of items) sent.set(it.id, JSON.stringify(it));
    for (const it of items) {
      const m = it.kind === 'tool' ? /echo after(\d+)/.exec(JSON.stringify([it.summary, it.input])) : null;
      if (m) callOf.set(Number(m[1]), `pbo-${it.id}`);
    }
    return { type: 'update', now: Date.now(), items: items.map((it) => ({ ...it, id: `pbo-${it.id}` })), head: view.head };
  };
  const post = (messages) => chat.evaluate((list) => { for (const data of list) window.dispatchEvent(new MessageEvent('message', { data })); }, messages);
  /* Each card of the log with the call after the row it hides: its place on the line, its dot and its box. */
  const cards = () => chat.evaluate(() => {
    const out = [];
    for (const n of document.querySelectorAll('#log > .turn-broken')) {
      let c = n.nextElementSibling;
      while (c && (c.classList.contains('turn-hidden') || !c.classList.contains('tool'))) c = c.nextElementSibling;
      const box = n.querySelector('.part-broken');
      const r = n.getBoundingClientRect();
      out.push({ step: n.classList.contains('tl') && n.classList.contains('part-broken-step'), steps: n.dataset.steps || '',
        dot: getComputedStyle(n, '::before').backgroundColor, line: getComputedStyle(n, '::after').display,
        indent: box ? Math.round(box.getBoundingClientRect().left - r.left) : null, height: Math.round(r.height),
        callSteps: c ? c.dataset.steps || '' : null, callDot: c ? getComputedStyle(c, '::before').backgroundColor : null,
        gap: c ? Math.round(c.getBoundingClientRect().top - r.bottom) : null, callId: c ? c.dataset.id || '' : '',
        call: c ? c.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '' });
    }
    return out;
  });
  const at0 = Date.now() - 60000;
  for (const [i, order] of ORDERS.entries()) {
    const ev = turnEvents(i + 1, engine, at0 + i * 1000);
    const before = (await cards()).length;
    for (const names of order.updates) {
      const go = names.filter((x) => !x.startsWith('+'));
      const also = names.filter((x) => x.startsWith('+')).map((x) => x.slice(1));
      await post([apply(go.map((x) => ev[x])), ...(also.length ? [apply(also.map((x) => ev[x]))] : [])]);
      if (go.includes('said') && names.length === 1) {
        /* Its first words, which draw, are drawn before the rest of them comes. */
        await until(() => chat.evaluate(() => {
          const last = [...document.querySelectorAll('#log > .msg.reply:not(.turn-hidden)')].pop();
          return (!!last && last.textContent.includes('I will print the word')) || null;
        }), 5000);
        await sleep(300);
      }
      if (go.includes('boom') && !also.length && names.length === 1) {
        const alone = await until(async () => { const c = await cards(); return c.length > before ? c[c.length - 1] : null; }, 10000, 100);
        check(!!alone && !alone.step && !alone.steps, `${agent}, ${order.name}: while the remark is the turn's last row, its card is a box at the column's edge`, alone);
        await sleep(300);
      }
    }
    const got = await until(async () => { const c = await cards(); const last = c[c.length - 1]; return c.length > before && last.callSteps !== null && !!last.callId && last.callId === callOf.get(i + 1) ? last : null; }, 10000, 100);
    if (engine === 'claude') {
      /* On a Claude Code page the remark becomes a step once its call arrives, and its card stands as that step. */
      const red = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(String(c || '')); return !!m && Number(m[1]) > 150 && Number(m[1]) > Number(m[2]) + 60 && Number(m[1]) > Number(m[3]) + 40; };
      check(!!got && got.step && got.steps === 'first' && got.callSteps === 'last' && red(got.dot) && got.line === 'block' && got.indent >= 15,
        `${agent}, ${order.name}: once its call arrives the card is the remark's step, a red dot on the line down to the call`, got || (await cards()).slice(before));
    } else {
      /* On an OpenCode page a reply's text stays a reply when its call arrives, and its card stays the same box. */
      check(!!got && !got.step && !got.steps && got.line !== 'block' && got.indent < 15,
        `${agent}, ${order.name}: the card is still a box at the column's edge after its call arrives, not on the call's line`, got || (await cards()).slice(before));
    }
  }
  const all = await cards();
  const same = (c) => JSON.stringify({ ...c, call: undefined, callId: undefined });
  check(all.length === ORDERS.length && all.every((c) => same(c) === same(all[0])), `${agent}: the three cards are drawn the same, whichever came first`, all);
  if (await chat.evaluate(signInShown).catch(() => false)) await putSignInAway(chat);
  check(!await chat.evaluate(signInShown).catch(() => true), `${agent}: nothing covers the conversation for its picture`);
  /* The log at its end: the two turns that came in order whole, the first one above them. */
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  await sleep(500);
  await page.mouse.move(2, 450);
  await take({ features: ['part could not be drawn, in the order a turn comes'], part: '#workbench\\.parts\\.editor',
    expect: `A ${agent} conversation in a tab scrolled to its end: "Turn 2: print a word." and "Turn 3: print a word." whole, with the end of turn 1 above them, each turn drawn the same: under your message a box with rounded corners, a thin edge and a darker fill holding "Something went wrong" in light red, "Couldn't show this part.", an underlined "Show logs" and "Error rendering content: row made to throw by the window test"; ${engine === 'claude' ? 'the box is indented as the Bash row\'s words are, with a red dot at the left of its first line, and a thin line runs from that dot down to the green dot of the Bash row "echo after1" (after2, after3) under it, the line ending at that dot. No box sits at the column\'s edge without a dot, and no Bash row has its line broken above its dot.' : 'the box starts at the column\'s left edge, where the replies\' words do, with no dot and no line, and the bash row "echo after1" (after2, after3) under it has its green dot.'}${engine === 'claude' ? ' No sign-in page over the conversation; a line about the folder not being trusted may show, as the step answered Claude Code\'s question about it with Cancel.' : ''}` });
  await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
}

module.exports = { run };
