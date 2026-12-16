// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row the chat page cannot draw, for test/vscode/chat/run.js. Rows are posted to a new conversation's page the way the
 * extension posts them, and the page is made to throw while it draws one reply (its innerHTML throws for one word): that
 * reply alone gives way to the card the Claude Code panel's new look draws for a part it could not show, a box with
 * Something went wrong, Couldn't show this part., Show logs and the error, with the rows before and after it drawn as
 * usual, and the extension's log has the error, which Show logs opens. The reply is a one-line remark on the call
 * after it, a step of the turn's line, so the card is that step: a red dot, and the line down to the call's dot. The same reply posted again with words that draw
 * is drawn in its place and the card goes. Reloaded, the page shows the conversation as the extension has it.
 */
const fs = require('fs');
const path = require('path');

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
          edge: box.borderTopWidth, fill: box.backgroundColor, headColor: css('.part-broken-head', 'color'), whatColor: css('.part-broken-what', 'color'),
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
  check(!!card && !card.mark && card.edge === '1px' && !/rgba\(0, 0, 0, 0\)|transparent/.test(card.fill) && card.headColor !== card.whatColor && card.headWeight === '500'
    && /rgba\(0, 0, 0, 0\)|transparent/.test(card.whyFill),
  "as in a message's row of the new look: a box with an edge and a fill, no error mark, its head in another colour at weight 500, the error with no fill", card);
  /* The hidden reply was a remark on the call after it, a step of the turn's line: the card is that step, with a red dot
     and indented as the steps are, and the line runs from it down to the call. */
  const after = (broken || []).find((x) => x.id === 'pb4');
  const red = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(String(c || '')); return !!m && Number(m[1]) > 150 && Number(m[1]) > Number(m[2]) + 60 && Number(m[1]) > Number(m[3]) + 40; };
  check(!!card && card.step && card.steps === 'first' && red(card.dot) && card.indent >= 15 && !!after && after.steps === 'last',
    "in place of a remark on the call after it the card is a step of the turn's line: a red dot, indented, the line down to the call", { card, after });
  /* The extension's log, as Show Logs opens it, has the error once. */
  const chatLog = () => {
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
    const last = fs.existsSync(logs) ? fs.readdirSync(logs).sort().pop() : '';
    if (!last) return '';
    return fs.readdirSync(path.join(logs, last)).filter((d) => d.startsWith('window')).map((d) => read(path.join(logs, last, d, 'exthost', id, 'Agent Tower Chat.log'))).join('\n');
  };
  const logged = await until(() => { const l = chatLog().split('\n').filter((x) => x.includes(`could not draw a text row: TypeError: ${WHY}`)); return l.length ? l : null; }, 10000, 250);
  check(!!logged && logged.length === 1 && /\(chat\.js:\d+:\d+\)$/.test(logged[0]), "the extension's log has the error once, with where in the page's script it was thrown",
    { logged, end: chatLog().split('\n').slice(-8) });
  if (broken) {
    await chat.evaluate(() => { const c = document.querySelector('#log .part-broken'); const l = document.getElementById('log'); if (c) l.scrollTop += c.getBoundingClientRect().top - l.getBoundingClientRect().top - 120; });
    await page.mouse.move(2, 450);
    await shot('pb1-part-broken', { features: ['part could not be drawn'],
      expect: 'In the log the user message "Write three short replies." and the reply "The first reply is drawn as usual.", then in place of the second reply a box with rounded corners, a thin edge and a darker fill, holding on four lines "Something went wrong" in a light red, "Couldn\'t show this part.", an underlined "Show logs" and "Error rendering content: row made to throw by the window test" in small grey code type with no fill of its own; no error icon in the box. The box is indented as the bash row\'s words are, with a red dot at the left of its first line, and a thin line runs from that dot down to the green dot of the bash row "echo after" under it; then the reply "The last reply is drawn as usual too.". No other reply is missing.',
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
    'posted again with words that draw, the reply is drawn in its place and the card goes', { rows: redrawn || await rows() });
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
}

module.exports = { run };
