// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's suggestion of settings on a Codex page, for test/vscode/chat/run.js on the fake backend: a new Codex
 * conversation in a tab on the stand-in app-server (lib/cx-timeline-rows.js), with a turn that asks it posted to its
 * page the way the extension posts one, then the same turn with it answered.
 *
 *   cx-cx101settings  the card waits under Work locally, in the message box's place: the box's words out of the page,
 *                     the information and sound buttons and the context ring under the card at its left edge; the
 *                     card's words as Codex's page words them; in the log "codex_settings requests information" while
 *                     it waits and "codex_settings requested information" once answered, as Codex's page draws a line
 *                     for each MCP server's form
 */
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: where the settings card, Work locally, the message box's parts and the tools row under it are, and the
   form's line in the log. */
function readSettings() {
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return { left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right), height: Math.round(r.height), width: Math.round(r.width), shown: s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden }; };
  const dock = document.getElementById('dock');
  const card = dock ? dock.querySelector(':scope > .question.cx-settings') : null;
  const where = dock ? dock.querySelector(':scope > .cx-where') : null;
  const composer = document.getElementById('composer');
  const tools = document.getElementById('tools');
  const inRow = (id) => { const n = document.getElementById(id); return n ? { id, hidden: n.hidden, ...box(n) } : null; };
  const kept = ['infoBtn', 'sound', 'ring'].map(inRow);
  const others = tools ? [...tools.children].filter((n) => !['infoBtn', 'sound', 'ring'].includes(n.id) && !n.hidden).map((n) => ({ id: n.id || n.className, shown: box(n).shown })) : [];
  const lines = [...document.querySelectorAll('#log .cx-form-wait, #log .cx-form-line')].filter((n) => box(n).shown).map((n) => n.textContent.trim());
  /* Where the line's words start against the reply's, and whether its row has a timeline dot. */
  const lineAt = (() => { const n = [...document.querySelectorAll('#log .cx-form-wait .cx-line-label, #log .cx-form-line .cx-line-label')].find((x) => box(x).shown); return n ? Math.round(n.getBoundingClientRect().left) : null; })();
  const replyAt = (() => { const n = [...document.querySelectorAll('#log .msg.reply .md')].pop(); return n ? Math.round(n.getBoundingClientRect().left) : null; })();
  const done = document.querySelector('#log .question.cx-form-done');
  const dot = done ? getComputedStyle(done, '::before').display : null;
  const sub = card ? card.querySelector('.cx-settings-sub') : null;
  const title = card ? card.querySelector('.cx-settings-title') : null;
  return {
    card: box(card), where: box(where), composer: box(composer), input: box(document.getElementById('input')),
    order: dock ? [...dock.children].filter((n) => n === card || n === where || n === composer).map((n) => (n === card ? 'card' : n === where ? 'where' : 'box')) : [],
    kept, others, lines,
    title: title ? title.textContent : null, sub: sub ? sub.textContent : null,
    /* Where the card is: the dock's children and the card's ancestors, for a reading that finds it elsewhere. */
    dockKids: dock ? [...dock.children].map((n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.className).trim().replace(/\s+/g, '.')}${n.hidden ? '[hidden]' : ''}`) : [],
    cardPath: (() => { const c = document.querySelector('.cx-settings-card'); const out = []; for (let n = c; n && n !== document.body; n = n.parentElement) out.push(`${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}.${String(n.className).trim().replace(/\s+/g, '.')}`); return out; })(),
    slots: [...document.querySelectorAll('#log .q-slot')].map((n) => ({ hidden: n.hidden, cls: n.className, text: n.textContent.trim() })),
    /* The page scrolls sideways when something is wider than it. */
    lineAt, replyAt, dot,
    sideways: document.scrollingElement ? document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth : 0,
  };
}

/* The turn that asks for the settings, and once answered (`action`) the same turn with its answer. */
function events(at, action) {
  const fields = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
  const out = [
    { type: 'userMessage', text: 'Set the subagent limit to 3 for this session.', at: at(1) }, { type: 'turnStart', turnId: 's1', at: at(1) },
    { type: 'text', delta: 'I’ll propose the setting.', at: at(2) },
    { type: 'question', requestId: 'set1', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
      schema: { type: 'object', required: Object.keys(fields), properties: fields }, at: at(3) },
  ];
  if (action) out.push({ type: 'questionSettled', requestId: 'set1', action, at: at(4) });
  return out;
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  try {
    const opened = await cx.codexPage(t, {}, 'Settings card stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const chat = opened.chat;
    const post = (v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
    const now = Date.now();
    const at = (s) => now - 60000 + s * 1000;
    await post(cx.viewOf(events(at, null), now));

    const w = await until(async () => { const s = await chat.evaluate(readSettings); return s && s.card && s.card.shown ? s : null; }, 8000) || await chat.evaluate(readSettings);
    /* Work locally and the box are one panel, the box over Work locally's foot (codex-chrome.css .cx-where): the card
       stands on it as the box does, and is as wide as the box is once it is back. */
    check(!!w.card && w.card.shown && w.order.join(' ') === 'where card box' && !!w.where && w.card.top > w.where.top + w.where.height / 2 && w.card.top <= w.where.bottom + 1,
      'the settings card waits under Work locally, in the message box\'s place', { order: w.order, card: w.card, where: w.where });
    check(!!w.input && !w.input.shown && w.others.every((o) => !o.shown),
      'the message box\'s words and the rest of its row are out of the page while the card waits', { input: w.input, others: w.others });
    const shown = w.kept.filter((k) => k && !k.hidden);
    check(shown.some((k) => k.id === 'ring') && shown.every((k) => k.shown && k.height === 20 && k.top >= w.card.bottom - 1 && k.left >= w.card.left - 1 && k.right <= w.card.left + 140)
      && shown.every((k, i) => i === 0 || k.left >= shown[i - 1].right - 1),
      'under the card stay the information and sound buttons and the context ring, in that order at its left edge, 20px high', w.kept);
    check(w.title === 'Update settings for better results?' && w.sub === 'ChatGPT suggested these changes based on your request.',
      'the card says Update settings for better results? and ChatGPT suggested these changes based on your request., as Codex\'s page words it', { title: w.title, sub: w.sub });
    check(w.lines.includes('codex_settings requests information') && !w.lines.includes('codex_settings requested information'),
      'while it waits the log says codex_settings requests information', w.lines);
    console.log(`  note  Codex settings card waiting ${JSON.stringify(w)}`);
    await cx.pointerAway(chat);
    await shot('cxst-1-settings-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'A Codex conversation in a tab: your message, a reply line, then a grey line "codex_settings requests information" with no icon. At the foot: Work locally, under it the card "Update settings for better results?" / "ChatGPT suggested these changes based on your request." with Subagent limit 3 → [3], Make this my default, Cancel and Update for this session; under the card at its left edge only the ℹ and ♪ buttons and the context ring. Not there: the message box\'s text area, its + and / buttons, the model pill and the send button.' });

    await post(cx.viewOf(events(at, 'decline'), now));
    const a = await until(async () => { const s = await chat.evaluate(readSettings); return s && s.lines.includes('codex_settings requested information') ? s : null; }, 8000) || await chat.evaluate(readSettings);
    check(a.lines.includes('codex_settings requested information') && !a.lines.includes('codex_settings requests information'),
      'once answered the log says codex_settings requested information', a.lines);
    check(a.dot === 'none' && w.lineAt != null && a.lineAt != null && Math.abs(w.lineAt - a.lineAt) <= 1 && (w.replyAt == null || Math.abs(w.lineAt - w.replyAt) <= 2),
      'the line has no timeline dot and starts where the reply\'s words do, waiting and answered alike', { dot: a.dot, waiting: w.lineAt, answered: a.lineAt, reply: w.replyAt });
    check(!(a.card && a.card.shown) && !!a.input && a.input.shown, 'answered, the card is gone from over the box and the message box is back', { card: a.card, input: a.input });
    check(!!w.card && !!a.composer && Math.abs(w.card.left - a.composer.left) <= 1 && Math.abs(w.card.right - a.composer.right) <= 1 && w.sideways <= 0
      && Math.abs((w.card.top - w.where.bottom) - (a.composer.top - a.where.bottom)) <= 1,
      'the card stood where the box stands, as wide as it and over Work locally\'s foot as it is, the page not scrolling sideways',
      { card: w.card, box: a.composer, sideways: w.sideways, whereThen: w.where, whereNow: a.where });
    console.log(`  note  Codex settings card answered ${JSON.stringify(a)}`);
    await cx.pointerAway(chat);
    await shot('cxst-2-settings-answered', { features: ['codex settings card'], part: EDITOR,
      expect: 'The same conversation: under the reply line a grey row "codex_settings requested information"; the card is gone and the message box is back under Work locally with its row of buttons. Not there: the line "codex_settings requests information".' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readSettings };
