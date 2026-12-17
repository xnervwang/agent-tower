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
 *                     the information and sound buttons and the context ring under the card at its left edge, as tall
 *                     as each other and level, none over another; the
 *                     card's words as Codex's page words them; in the log "codex_settings requests information" while
 *                     it waits and "codex_settings requested information" once answered, as Codex's page draws a line
 *                     for each MCP server's form; then an MCP server's own form (docs) in the same place with the same
 *                     row under it, and two forms waiting at once: one card over the box, the latest, the other's line
 *                     in the log until the first is answered; a question of Codex's own and an approval waiting at
 *                     once: one card at a time, the question first, the approval once it is answered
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

/* In the page: the request cards over the message box, Work locally, the box and its row, the forms' lines in the log
   and how many forms' cards the log shows. */
function readForms() {
  const box = (n) => { if (!n) return null; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return { left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), right: Math.round(r.right), height: Math.round(r.height), width: Math.round(r.width), shown: s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden }; };
  const dock = document.getElementById('dock');
  const cards = dock ? [...dock.children].filter((n) => n.classList.contains('question') && box(n).shown) : [];
  const card = cards[0] || null;
  const where = dock ? dock.querySelector(':scope > .cx-where') : null;
  const composer = document.getElementById('composer');
  const tools = document.getElementById('tools');
  const inRow = (id) => { const n = document.getElementById(id); return n ? { id, hidden: n.hidden, ...box(n) } : null; };
  const heading = card ? card.querySelector('.perm-heading, .cx-settings-title') : null;
  return {
    cards: cards.map((n) => ({ cls: String(n.className), ...box(n) })), card: box(card), where: box(where), composer: box(composer),
    input: box(document.getElementById('input')), heading: heading ? heading.textContent.trim() : null,
    order: dock ? [...dock.children].filter((n) => n === card || n === where || n === composer).map((n) => (n === card ? 'card' : n === where ? 'where' : 'box')) : [],
    kept: ['infoBtn', 'sound', 'ring'].map(inRow),
    others: tools ? [...tools.children].filter((n) => !['infoBtn', 'sound', 'ring'].includes(n.id) && !n.hidden).map((n) => ({ id: n.id || n.className, shown: box(n).shown })) : [],
    lines: [...document.querySelectorAll('#log .cx-form-wait, #log .cx-form-line')].filter((n) => box(n).shown).map((n) => n.textContent.trim()),
    inLog: [...document.querySelectorAll('#log .question.cx-form, #log .question.cx-settings')].filter((n) => box(n).shown && !n.classList.contains('cx-form-done')).length,
    sideways: document.scrollingElement ? document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth : 0,
  };
}

/* A turn that asks with an MCP server's form (docs); `two`, with Codex's suggestion of settings asked before it;
   `answered`, the form answered. */
function formEvents(at, { two = false, answered = false } = {}) {
  const fields = { scope: { type: 'string', title: 'Scope', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 3, minimum: 1, maximum: 12 } };
  const out = [
    { type: 'userMessage', text: 'Open the page on settings in the docs.', at: at(1) }, { type: 'turnStart', turnId: 'f1', at: at(1) },
    { type: 'text', delta: 'I’ll ask the docs server.', at: at(2) },
  ];
  if (two) out.push({ type: 'question', requestId: 'set2', server: 'codex_settings', message: 'Update my settings?\n\nSubagent limit · 3 → 3',
    schema: { type: 'object', required: Object.keys(fields), properties: fields }, at: at(3) });
  out.push({ type: 'question', requestId: 'doc1', server: 'docs', message: 'Which page should I open?',
    schema: { type: 'object', required: ['page'], properties: { page: { type: 'string', title: 'Page' } } }, at: at(4) });
  if (answered) out.push({ type: 'questionSettled', requestId: 'doc1', action: 'decline', at: at(5) });
  return out;
}

/* In the page: the requests that wait and are shown (in the dock or in the log), those held back in the log, the
   rows of the log, and the box's words. */
function readAsks() {
  const shown = (n) => { if (!n) return false; const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return s.display !== 'none' && s.visibility !== 'hidden' && r.height > 0 && !n.hidden; };
  const dock = document.getElementById('dock');
  const open = [...document.querySelectorAll('#dock > .question, #log .question, #log .permission')].filter((n) => !n.classList.contains('settled') && shown(n));
  return {
    open: open.map((n) => ({ cls: String(n.className), inDock: n.parentElement === dock, words: n.innerText.replace(/\s+/g, ' ').trim().slice(0, 90) })),
    held: [...document.querySelectorAll('#log .permission, #log .question')].filter((n) => !n.classList.contains('settled') && n.hidden).length,
    rows: [...document.querySelectorAll('#log .tool.tl')].filter(shown).map((r) => ((r.querySelector('.tool-name') || {}).textContent || '').trim()),
    input: shown(document.getElementById('input')),
  };
}
const ASK = 'Which date format should the report use?';
const ASK_SCHEMA = { type: 'object', properties: { date_format: { type: 'string', title: 'Date format', description: ASK,
  oneOf: [{ const: 'ISO 8601', title: 'ISO 8601', description: 'Dates like 2024-03-09' }, { const: 'US', title: 'US', description: 'Dates like 03/09/2024' }] } } };
const CHOICES = [{ id: 'accept', label: 'Allow once' }, { id: 'decline', label: 'Deny' }, { id: 'cancel', label: 'Deny and stop the turn' }];
/* A turn that asks to run a command, then asks Codex's own question (request_user_input); `answered`, the question
   answered. */
function askEvents(at, { answered = false } = {}) {
  const out = [
    { type: 'userMessage', text: 'Write the monthly report.', at: at(1) }, { type: 'turnStart', turnId: 'q1', at: at(1) },
    { type: 'toolCall', id: 'cxst-cmd', name: 'shell', input: { command: 'touch report.md' }, at: at(2) },
    { type: 'permission', requestId: 'cxst-perm', toolId: 'cxst-cmd',
      request: { kind: 'command', tool: 'shell', title: 'Create the report file', summary: 'touch report.md', command: 'touch report.md', cwd: '/w', choices: CHOICES }, at: at(2) },
    { type: 'question', requestId: 'cxst-ask', message: ASK, schema: ASK_SCHEMA, source: 'requestUserInput', toolId: 'cxst-ask-call', blocking: true, at: at(3) },
  ];
  if (answered) out.push({ type: 'questionSettled', requestId: 'cxst-ask', action: 'accept', answer: { date_format: 'ISO 8601' }, at: at(4) });
  return out;
}

/* Whether the row's parts `kept` that show stand level as a row of one kind of button: each as tall as the first, to
   within 1px, their middles on one line, to within 1px. A part drawn taller or dropped half a line fails. */
const level = (kept) => kept.length > 0 && kept.every((k) => Math.abs(k.height - kept[0].height) <= 1
  && Math.abs((k.top + k.height / 2) - (kept[0].top + kept[0].height / 2)) <= 1);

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
    check(shown.some((k) => k.id === 'ring') && shown.every((k) => k.shown && k.top >= w.card.bottom - 1 && k.left >= w.card.left - 1 && k.right <= w.card.left + 140)
      && shown.every((k, i) => i === 0 || k.left >= shown[i - 1].right - 1) && level(shown),
      'under the card stay the information and sound buttons and the context ring, in that order at its left edge, as tall as each other and level, none over another or over the card', w.kept);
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

    /* An MCP server's own form: the same place over the box, the same row under it. */
    await post(cx.viewOf(formEvents(at), now));
    const f = await until(async () => { const s = await chat.evaluate(readForms); return s && s.card && s.card.shown && s.lines.includes('docs requests information') ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(f.cards.length === 1 && /\bcx-form\b/.test(f.cards[0].cls) && f.order.join(' ') === 'where card box' && !!f.where && f.card.top > f.where.top + f.where.height / 2 && f.card.top <= f.where.bottom + 1,
      'an MCP server\'s form waits under Work locally, in the message box\'s place, as the settings card does', { order: f.order, cards: f.cards, where: f.where });
    check(f.inLog === 0 && f.lines.includes('docs requests information'), 'in the log only its line: docs requests information', { lines: f.lines, inLog: f.inLog });
    const fk = f.kept.filter((k) => k && !k.hidden);
    check(!!f.input && !f.input.shown && f.others.every((o) => !o.shown) && fk.some((k) => k.id === 'ring')
      && fk.every((k) => k.shown && k.top >= f.card.bottom - 1 && k.left >= f.card.left - 1 && k.right <= f.card.left + 140) && level(fk),
      'under the form only the information and sound buttons and the context ring, at its left edge, level with each other and clear of the form, the box\'s words out of the page', { input: f.input, others: f.others, kept: f.kept });
    check(!!w.card && Math.abs(f.card.left - w.card.left) <= 1 && Math.abs(f.card.right - w.card.right) <= 1 && f.sideways <= 0,
      'the form is as wide as the settings card was, the page not scrolling sideways', { form: f.card, settings: w.card, sideways: f.sideways });
    console.log(`  note  MCP form waiting ${JSON.stringify(f)}`);
    await cx.pointerAway(chat);
    await shot('cxst-3-form-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'A Codex conversation: your message, "I’ll ask the docs server.", then a grey line "docs requests information". At the foot: Work locally, under it the form card headed MCP server “docs” asks for your input with "Which page should I open?", a Page box, Send and Decline; under the card at its left edge only the ℹ and ♪ buttons and the context ring. Not there: the message box\'s text area, its + and / buttons, the model pill and the send button, and any form card in the log.' });

    /* Two waiting at once: one card over the box, the latest; the other's line in the log; the next once it is answered. */
    await post(cx.viewOf(formEvents(at, { two: true }), now));
    const two = await until(async () => { const s = await chat.evaluate(readForms); return s && s.lines.includes('codex_settings requests information') && s.lines.includes('docs requests information') ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(two.cards.length === 1 && /\bcx-form\b/.test(two.cards[0].cls) && !/\bcx-settings\b/.test(two.cards[0].cls) && two.inLog === 0,
      'two forms waiting: one card over the box, the latest (docs), none in the log', { cards: two.cards, inLog: two.inLog });
    check(two.lines.indexOf('codex_settings requests information') >= 0 && two.lines.indexOf('codex_settings requests information') < two.lines.indexOf('docs requests information'),
      'each has its line in the log where it was asked, in order', two.lines);
    console.log(`  note  two forms waiting ${JSON.stringify(two)}`);
    await cx.pointerAway(chat);
    await shot('cxst-4-two-waiting', { features: ['codex settings card'], part: EDITOR,
      expect: 'The log shows two grey lines, "codex_settings requests information" then "docs requests information". At the foot one card only, the docs form (MCP server “docs” asks for your input), with ℹ, ♪ and the context ring under it. Not there: the settings card, two cards stacked, or a form card in the log.' });
    await post(cx.viewOf(formEvents(at, { two: true, answered: true }), now));
    const next = await until(async () => { const s = await chat.evaluate(readForms); return s && s.lines.includes('docs requested information') && s.card && s.card.shown ? s : null; }, 8000) || await chat.evaluate(readForms);
    check(next.cards.length === 1 && /\bcx-settings\b/.test(next.cards[0].cls) && next.heading === 'Update settings for better results?' && next.order.join(' ') === 'where card box',
      'the docs form answered: the settings card takes the box\'s place', { cards: next.cards, heading: next.heading, order: next.order });
    check(next.lines.includes('docs requested information') && next.lines.includes('codex_settings requests information') && !next.lines.includes('docs requests information') && next.inLog === 0,
      'the log says docs requested information, and codex_settings requests information still', { lines: next.lines, inLog: next.inLog });
    console.log(`  note  next form over the box ${JSON.stringify(next)}`);

    /* A question of Codex's own and an approval waiting at once: one card at a time, the question first, as Codex's
       page gives a turn's question before its approval; the approval once the question is answered. */
    await post(cx.viewOf(askEvents(at), now));
    const both = await until(async () => { const s = await chat.evaluate(readAsks); return s && s.open.some((o) => o.inDock && o.words.includes(ASK)) ? s : null; }, 8000) || await chat.evaluate(readAsks);
    check(both.open.length === 1 && both.open[0].inDock && both.open[0].words.includes(ASK) && both.held === 1,
      'a question of Codex\'s own and an approval waiting at once: the question alone over the box, the approval held back', both);
    check(both.rows.includes('Question'), 'the log keeps the question\'s Question row while it waits', both.rows);
    console.log(`  note  question and approval waiting ${JSON.stringify(both)}`);
    await cx.pointerAway(chat);
    await shot('cxst-5-ask-first', { features: ['codex-request-one-at-a-time'], part: EDITOR,
      expect: `A Codex conversation: your message "Write the monthly report.", then rows of the turn, among them a row "Question". At the foot, over the message box area, one card only: Codex's question "${ASK}" with its answers ISO 8601 and US. Not there: a second card, the command request "Create the report file" with Allow once and Deny, anywhere on the page.` });
    await post(cx.viewOf(askEvents(at, { answered: true }), now));
    const after = await until(async () => { const s = await chat.evaluate(readAsks); return s && s.open.length === 1 && /\bpermission\b/.test(s.open[0].cls) ? s : null; }, 8000) || await chat.evaluate(readAsks);
    check(after.open.length === 1 && /\bpermission\b/.test(after.open[0].cls) && after.open[0].words.includes('Create the report file') && after.held === 0,
      'the question answered: the approval\'s card, alone', after);
    console.log(`  note  approval after the question ${JSON.stringify(after)}`);
    await cx.pointerAway(chat);
    await shot('cxst-6-approval-next', { features: ['codex-request-one-at-a-time'], part: EDITOR,
      expect: 'The same conversation: the question answered, and one request card only, "Create the report file" with touch report.md, Allow once, Deny and Deny and stop the turn. Not there: the question\'s card with ISO 8601 and US.' });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readSettings, readForms, readAsks };
