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
 *
 * Each editor the step opens it closes by its document (CLOSE_DOC), finds among the editors shown in any group
 * (OPENED), and the page's controls it clicks or presses keys on it first waits to take a click (kit().ready()). An
 * error in the step fails this step alone: run() takes it as a failed check, so the steps after it still run.
 */
const common = require('./t3-replies-common');
const { TURN } = require('../helper/claude-stand-in');

const WORDS = 'Please look over the log I pasted.';
/* Over 50,000 characters, lines of a made-up log, so that the paste goes as a Pasted text card. */
const PASTE = Array.from({ length: 1400 }, (_, i) => `line ${String(i + 1).padStart(4, '0')}: the build step T3-PASTE ran and passed`).join('\n');
/* The Pasted text card of the message box (its name, which a click opens from) and of the last message sent. */
const BOX_CARD = '#attachments .att-chip.att-pasted .att-name';
const BOX_CHIP = '#attachments .att-chip.att-pasted';
const SENT_CARD = '#log .msg.user >> nth=-1 >> .att-card.att-pasted';

/* Bodies of call(), run in the extension host as an async function of (vscode, require, arg). */
/* The tab of conversation `arg` (its id): whether it is in front of its group, the group's column and whether that group
   is the active one; null when no tab has it. */
const CHAT_TAB = `const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
  return t ? { front: t.isActive, column: t.group.viewColumn, groupActive: t.group.isActive } : null;`;
/* A read-only editor shown in any group whose text is `arg.text` and whose document is none of `arg.seen` (URIs): its
   URI, scheme, length and column, or null. Any group, and not the active editor alone, since the group VS Code holds
   active is not always the one the focus is in (CLOSE_DOC). */
const OPENED = `const e = vscode.window.visibleTextEditors.find((x) => x.document.uri.scheme !== "file"
    && !arg.seen.includes(x.document.uri.toString()) && x.document.getText().replace(/\\r\\n/g, "\\n") === arg.text);
  return e ? { uri: e.document.uri.toString(), scheme: e.document.uri.scheme, length: e.document.getText().length, column: e.viewColumn } : null;`;
/* The text editors shown, for a failed check's details. */
const SHOWN = `return vscode.window.visibleTextEditors.map((e) => ({ uri: e.document.uri.toString(), scheme: e.document.uri.scheme,
  length: e.document.getText().length, column: e.viewColumn }));`;
/* Closes every tab of the document at `arg` (its URI) in whatever group it is and answers how many are left. Closing the
   active editor instead closes the active group's tab, and VS Code can make the conversation's group the active one just
   after an editor opened beside it took the focus, when the chat page had taken the focus back just before: the active
   editor is then the conversation's tab. */
const CLOSE_DOC = `const of = (t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === arg;
  const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter(of);
  if (tabs.length) await vscode.window.tabGroups.close(tabs);
  return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter(of).length;`;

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

/* In the page: pastes `words` at the end of the message box, as a paste from the clipboard. */
function pasteInto(words) {
  const box = document.getElementById('input');
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
  const dt = new DataTransfer();
  dt.setData('text/plain', words);
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}

/* In the page: where `el` is and what a click at its middle would reach, for a failed check's details. */
function pointAt(el) {
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { rect: { x: r.x, y: r.y, width: r.width, height: r.height }, hit: !hit ? null : hit === el || el.contains(hit) ? 'itself' : String(hit.className || hit.tagName),
    visibility: document.visibilityState, focused: document.hasFocus() };
}

/* What a step on conversation `c` (lib/t3-replies-common.js open()) uses around the editors a Pasted text opens and the
   page's controls. t: { call, check, until }. */
function kit(t, c) {
  const { call, check, until } = t;
  const seen = [];
  const tab = () => call(CHAT_TAB, c.id).catch(() => null);
  const shown = () => call(SHOWN).catch((e) => String(e && e.message));
  return {
    tab,
    shown,
    /* The editor of the paste opened since the last one this kit found, or null after `ms`. */
    async opened(ms = 10000) {
      const o = await until(() => call(OPENED, { text: PASTE, seen }), ms);
      if (o) seen.push(o.uri);
      return o || null;
    },
    /* Closes the paste's editor `o` by its document, then waits for the conversation's tab to be in front again and
       finds its page; true, else false with a failed check saying what was left. */
    async close(o, what) {
      const left = await call(CLOSE_DOC, o.uri).catch((e) => String(e && e.message));
      const back = await until(async () => { const x = await tab(); return x && x.front ? x : null; }, 10000);
      const page = back ? await c.again(15000) : null;
      return check(left === 0 && !!back && !!page, `${what}: closing it leaves the conversation's tab open and in front, with its page`,
        { left, tab: back || await tab(), page: !!page, shown: await shown() });
    },
    /* Waits until `sel` on the page can take a click or a key: the conversation's tab in front of its group and
       Playwright's checks for a click passing without one (attached, visible, stable, enabled, nothing over it). True,
       else false with a failed check saying what stood in the way. */
    async ready(sel, what, ms = 15000) {
      const ok = await until(async () => {
        const x = await tab();
        if (!x || !x.front || !c.f) return null;
        await c.f.locator(sel).first().click({ trial: true, timeout: 1000 });
        return true;
      }, ms);
      if (ok) return true;
      const at = c.f ? await c.f.locator(sel).first().evaluate(pointAt, undefined, { timeout: 2000 }).catch((e) => String(e && e.message).slice(0, 300)) : 'no page';
      check(false, `${what} can be clicked: the conversation's tab in front and nothing over it`, { tab: await tab(), at, shown: await shown() });
      return false;
    },
  };
}

/* The step's checks on conversation `c`; t: { call, check, shot, until }. */
async function steps(t, c) {
  const { check, shot, until } = t;
  const k = kit(t, c);
  // P1. Words typed, then a long paste.
  await c.f.fill('#input', WORDS);
  await c.f.evaluate(pasteInto, PASTE);
  const carded = await until(async () => { const x = await c.f.evaluate(readCards); return x.box.length === 1 ? x : null; }, 10000);
  const card = carded && carded.box[0];
  check(!!card && card.name === 'Pasted text' && card.pasted && card.role === 'button' && card.label === 'Pasted text' && card.focusable,
    'a paste of over 50,000 characters becomes a Pasted text card above the box, a button named Pasted text', carded || await c.f.evaluate(readCards));
  check(!!carded && carded.input === WORDS, 'the paste does not go into the box: the words typed are all it holds', carded && carded.input.slice(0, 200));
  await shot('t3-paste-card', { features: ['claude-pasted-text'], part: common.EDITOR,
    expect: `A new Claude Code conversation's tab, nothing sent yet (the Claude Code name in the middle of the page, perhaps a list of recent sessions under it). In the top part of the message box a card with a file icon and "Pasted text" and a small × at its right; in the box the words "${WORDS}" and nothing else (none of the pasted log lines). No red error card.` });

  // P2. The box's card opens the whole text.
  if (!await k.ready(BOX_CARD, "the box's Pasted text card")) return;
  await c.f.click(BOX_CARD, { timeout: 5000 });
  const fromBox = await k.opened();
  check(!!fromBox, "a click on the box's card opens the whole paste in an editor", await k.shown());
  if (fromBox && !await k.close(fromBox, "the editor the box's card opened")) return;

  // P3. Sent: the message shows its words and the card, and the paste goes as words of the message.
  if (!await k.ready('#input', 'the message box')) return;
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
  if (!await k.ready(SENT_CARD, "the sent message's Pasted text card")) return;
  await c.f.click(SENT_CARD, { timeout: 5000 });
  const fromSent = await k.opened();
  check(!!fromSent, "a click on the sent message's Pasted text card opens the whole paste", await k.shown());
  if (fromSent && !await k.close(fromSent, "the editor the sent message's card opened")) return;
  if (!await k.ready(SENT_CARD, "the sent message's Pasted text card, for a key")) return;
  await c.f.focus(SENT_CARD, { timeout: 5000 });
  await c.f.press(SENT_CARD, 'Enter', { timeout: 5000 });
  const fromKey = await k.opened();
  check(!!fromKey, 'and so does Enter on it', await k.shown());
  if (fromKey) {
    await shot('t3-paste-opened', { features: ['claude-pasted-text'], part: '#workbench\\.parts\\.editor',
      expect: 'Beside the chat tab, in an editor group to its right, an editor tab whose name starts with "Attachment", showing the pasted log: numbered lines that read "line 0001: the build step T3-PASTE ran and passed", "line 0002: …" and go on in order.' });
    if (!await k.close(fromKey, 'the editor Enter on the card opened')) return;
  }
  await c.f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); if (u) u.scrollIntoView({ block: 'start' }); });
  await shot('t3-paste-sent', { features: ['claude-pasted-text'], part: common.EDITOR,
    expect: `The chat tab after the message went: your message, a "Pasted text" card with a file icon above its words "${WORDS}", and none of the pasted log lines in it; then the stand-in's reply "${TURN.opening}", rows for Bash, Read and Agent, and "${TURN.closing}". The message box is empty with no card over it. No red error card.` });

  common.drewCleanly(check, await c.state(), 'the conversation with a long paste');
}

/* Opens the conversation, runs `body(t, c)` on it and closes it. A throw on the way is a failed check of the step,
   named by `what`, rather than the end of the whole run. */
async function contained(t, name, what, body) {
  const { call, check, until } = t;
  let c = null;
  try {
    c = await common.open(t, name);
    if (c) await body(t, c);
  } catch (e) {
    check(false, `${what} ran to its end`, (e && e.stack) || String(e));
  } finally {
    if (c) {
      await c.close();
      await until(async () => (await call(CHAT_TAB, c.id).catch(() => undefined)) === null, 10000);
    }
  }
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  await contained(t, 'paste', 'the long paste in a Claude Code conversation', steps);
}

module.exports = { run, contained, kit, readCards, pasteInto, PASTE, WORDS, BOX_CARD, BOX_CHIP, SENT_CARD, CHAT_TAB, OPENED, SHOWN, CLOSE_DOC };
