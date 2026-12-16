// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long paste in a Claude Code conversation's message box, on the stand-in claude program (lib/t3-replies-common.js),
 * as on the Claude Code panel. A paste of more than 50,000 characters does not go into the box: it becomes a Pasted
 * text card above it, named so for a screen reader, which opens the whole text in an editor; the words typed stay in
 * the box. Sent, the message shows the words and the Pasted text card, and the stand-in reads the paste as the words of
 * the message, not as a document (the engine sends it in place, as Claude Code's panel does); that card, clicked or
 * with Enter, opens the whole text too.
 */
const common = require('./t3-replies-common');
const { TURN } = require('../helper/claude-stand-in');

const WORDS = 'Please look over the log I pasted.';
/* Over 50,000 characters, lines of a made-up log, so that the paste goes as a Pasted text card. */
const PASTE = Array.from({ length: 1400 }, (_, i) => `line ${String(i + 1).padStart(4, '0')}: the build step T3-PASTE ran and passed`).join('\n');

/* The cards of the message box and of the last message sent, and the box's words. */
function readCards() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = [...document.querySelectorAll('#attachments .att-chip')].map((c) => ({ name: text(c.querySelector('.att-name')), pasted: c.classList.contains('att-pasted'),
    role: c.getAttribute('role') || '', label: c.getAttribute('aria-label') || '', focusable: c.tabIndex >= 0 }));
  const sent = [...document.querySelectorAll('#log .msg.user')].pop();
  const cards = sent ? [...sent.querySelectorAll('.att-card')].map((c) => ({ name: text(c.querySelector('.att-name')) || text(c), pasted: c.classList.contains('att-pasted'),
    role: c.getAttribute('role') || '', focusable: c.tabIndex >= 0 })) : [];
  const said = sent ? text(sent.querySelector('.bubble')) : '';
  return { box, input: document.getElementById('input').value, sent: sent ? { cards, said } : null };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const c = await common.open(t, 'paste');
  if (!c) return;
  /* The read-only document the page opened last, as the active editor has it. */
  const opened = () => call('const e = vscode.window.activeTextEditor; return e ? { scheme: e.document.uri.scheme, length: e.document.getText().length, text: e.document.getText() } : null;');
  const isPaste = (o) => !!o && o.scheme !== 'file' && o.text.replace(/\r\n/g, '\n') === PASTE;
  const closeEditor = async () => { await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => false); await c.again(); };
  try {
    // P1. Words typed, then a long paste.
    await c.f.fill('#input', WORDS);
    await c.f.evaluate((words) => {
      const box = document.getElementById('input');
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      const dt = new DataTransfer();
      dt.setData('text/plain', words);
      box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, PASTE);
    const carded = await until(async () => { const x = await c.f.evaluate(readCards); return x.box.length === 1 ? x : null; }, 10000);
    const card = carded && carded.box[0];
    check(!!card && card.name === 'Pasted text' && card.pasted && card.role === 'button' && card.label === 'Pasted text' && card.focusable,
      'a paste of over 50,000 characters becomes a Pasted text card above the box, a button named Pasted text', carded || await c.f.evaluate(readCards));
    check(!!carded && carded.input === WORDS, 'the paste does not go into the box: the words typed are all it holds', carded && carded.input.slice(0, 200));
    await shot('t3-paste-card', { features: ['claude-pasted-text'], part: common.EDITOR,
      expect: `A new Claude Code conversation's tab, nothing sent yet (the Claude Code name in the middle of the page, perhaps a list of recent sessions under it). In the top part of the message box a card with a file icon and "Pasted text" and a small × at its right; in the box the words "${WORDS}" and nothing else (none of the pasted log lines). No red error card.` });

    // P2. The box's card opens the whole text.
    await c.f.click('#attachments .att-chip.att-pasted .att-name');
    const fromBox = await until(async () => { const o = await opened(); return isPaste(o) ? o : null; }, 10000);
    check(!!fromBox, "a click on the box's card opens the whole paste in an editor", await opened().then((o) => o && { scheme: o.scheme, length: o.length }));
    if (fromBox) await closeEditor();

    // P3. Sent: the message shows its words and the card, and the paste goes as words of the message.
    await c.f.focus('#input');
    await c.f.press('#input', 'Enter');
    const ended = await c.ended(TURN.closing);
    if (!check(!!ended, "the message is sent and the stand-in's turn ends", await c.state().catch(() => null))) return;
    const sent = (await c.f.evaluate(readCards)).sent;
    const sentCard = sent && sent.cards.find((x) => x.pasted);
    check(!!sentCard && sentCard.name === 'Pasted text' && sentCard.role === 'button' && sentCard.focusable && sent.said.includes(WORDS) && !sent.said.includes('T3-PASTE'),
      'the message sent shows its words and a Pasted text card, not the pasted lines', sent);
    const got = c.received().filter((l) => typeof l.received === 'string').pop();
    check(!!got && got.received.includes(PASTE.split('\n')[0]) && got.received.includes(PASTE.split('\n').pop()) && got.received.includes(WORDS),
      'the program reads the paste and the words as the words of the message', got && { length: got.received.length, start: got.received.slice(0, 120), end: got.received.slice(-120) });

    // P4. The sent message's card opens the whole text, from a click and from Enter.
    await c.f.click('#log .msg.user >> nth=-1 >> .att-card.att-pasted');
    const fromSent = await until(async () => { const o = await opened(); return isPaste(o) ? o : null; }, 10000);
    check(!!fromSent, "a click on the sent message's Pasted text card opens the whole paste", await opened().then((o) => o && { scheme: o.scheme, length: o.length }));
    if (fromSent) await closeEditor();
    await c.f.focus('#log .msg.user >> nth=-1 >> .att-card.att-pasted');
    await c.f.press('#log .msg.user >> nth=-1 >> .att-card.att-pasted', 'Enter');
    const fromKey = await until(async () => { const o = await opened(); return isPaste(o) ? o : null; }, 10000);
    check(!!fromKey, 'and so does Enter on it', await opened().then((o) => o && { scheme: o.scheme, length: o.length }));
    if (fromKey) {
      await shot('t3-paste-opened', { features: ['claude-pasted-text'], part: '#workbench\\.parts\\.editor',
        expect: 'Beside the chat tab, in an editor group to its right, an editor tab whose name starts with "Attachment", showing the pasted log: numbered lines that read "line 0001: the build step T3-PASTE ran and passed", "line 0002: …" and go on in order.' });
      await closeEditor();
    }
    await c.f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); if (u) u.scrollIntoView({ block: 'start' }); });
    await shot('t3-paste-sent', { features: ['claude-pasted-text'], part: common.EDITOR,
      expect: `The chat tab after the message went: your message, a "Pasted text" card with a file icon above its words "${WORDS}", and none of the pasted log lines in it; then the stand-in's reply "${TURN.opening}", rows for Bash, Read and Agent, and "${TURN.closing}". The message box is empty with no card over it. No red error card.` });

    common.drewCleanly(check, await c.state(), 'the conversation with a long paste');
  } finally {
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readCards, PASTE, WORDS };
