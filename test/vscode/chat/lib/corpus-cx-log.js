// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-cx-log of test/vscode/chat/run.js: on a conversation corpus, Agent Tower's Codex page draws the log
 * of a conversation an older Codex wrote (a rollout of the corpus's own writer, test/corpus/codex.js, which records a
 * command only as the model's shell call and its output) as Codex's page has its parts, in a VS Code of its own with
 * OpenAI's Codex extension, whose codex program reads the conversation.
 *
 * Two conversations of the window's folder are opened in a tab each, the newest of each kind:
 *   replies    one whose last turn has a shell call between two of the model's messages;
 *   message    one whose last turn's message from the user holds fenced code, over several lines.
 *
 * Passes when:
 *   - replies: after the last turn's message, the rows of the model's messages and of its commands come in the order
 *     the rollout has them, each message a row of its own with its words alone and each command a call's row naming
 *     its command; and no row of a reply on the page holds the words of two of the conversation's messages, as when
 *     they ran together ("simple.Simple");
 *   - message: each message of the user with no time over it starts its first line where its box starts, as the lines
 *     under it do, by less than a pixel, and so does that message pinned at the top of the log once it is scrolled out
 *     of sight; its fenced code is a block in a font of its own, the fences taking no room.
 * What was read is written to <out>/corpus-cx-log.json.
 */
const fs = require('fs');
const path = require('path');
const corpusHome = require('../../lib/corpus');
const compare = require('./cx-compare');

/* How far a line may start from where it should, in px. */
const SLACK = 1;
/* How many of the conversations of each kind are tried, newest first, for one Agent Tower's page draws. */
const TRIES = 3;

/* A rollout's turns, as the corpus's writer for an older Codex writes them: [{ user, users, items: [{ kind: 'M', text } |
   { kind: 'C', command }] }], `users` the count of the turn's messages from the user (one typed while it ran and a
   hook's words among them), or null for a rollout a newer Codex wrote (one with item_completed events). */
function turnsOf(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
  if (text.includes('"item_completed"')) return null;
  const turns = [];
  for (const line of text.split('\n')) {
    let r;
    try { r = JSON.parse(line); } catch (_) { continue; }
    const p = r && r.payload;
    if (!p) continue;
    if (r.type === 'turn_context') { turns.push({ user: '', users: 0, items: [] }); continue; }
    const t = turns[turns.length - 1];
    if (!t || r.type !== 'response_item') continue;
    if (p.type === 'message' && p.role === 'user') { if (!t.users++) t.user = (p.content || []).map((c) => (c && c.text) || '').join(''); }
    else if (p.type === 'message' && p.role === 'assistant') t.items.push({ kind: 'M', text: (p.content || []).map((c) => (c && c.text) || '').join('') });
    else if (p.type === 'function_call' && p.name === 'shell') {
      let a = {};
      try { a = JSON.parse(p.arguments); } catch (_) { /* none */ }
      const c = Array.isArray(a.command) ? a.command : [];
      t.items.push({ kind: 'C', command: c.length === 3 && /^(ba|z)?sh$/.test(c[0]) && c[1] === '-lc' ? c[2] : c.join(' ') });
    }
  }
  return turns;
}

/* Whether a turn has a shell call between two of the model's messages, with nothing but shell calls between them. */
const callBetween = (t) => /MC+M/.test(t.items.map((i) => i.kind).join(''));

/* In the page: the rows of the log shown, from the last message of the user on ({ kind: 'M', words } for a row of the
   model's words, { kind: 'C', text } for a call's row), and the words of every reply's row. */
const READ_ROWS = () => {
  const log = document.getElementById('log');
  const shown = (n) => n.getClientRects().length > 0;
  const words = (s) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rows = [...log.querySelectorAll('.msg.user, .msg.reply, .tool.tl')].filter(shown);
  let last = -1;
  rows.forEach((r, i) => { if (r.classList.contains('user')) last = i; });
  const said = (r) => words((r.querySelector('.md') || r).innerText);
  return {
    tail: rows.slice(last + 1).map((r) => (r.classList.contains('reply') ? { kind: 'M', words: said(r) } : { kind: 'C', text: String(r.innerText || '').replace(/\s+/g, ' ').trim() })),
    replies: rows.filter((r) => r.classList.contains('reply')).map(said),
  };
};

/* The rows of the messages you typed: not a hook's words, a notice folded to a line, a supervisor's or another
   conversation's. */
const OWN = '.msg.user:not(.cx-hook):not(.line-msg):not(.supervisor):not(.peer)';

/* In the page: where each message of the user with no time starts its first line, against its box and its next line;
   and its fenced code. */
const READ_MESSAGES = (OWN) => {
  const log = document.getElementById('log');
  const out = [];
  for (const row of log.querySelectorAll(OWN)) {
    if (!row.getClientRects().length) continue;
    const time = row.querySelector('.meta .time');
    const box = row.querySelector('.bubble');
    if (!box || (time && time.textContent)) continue;
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let first = null;
    for (let n = walk.nextNode(); n && !first; n = walk.nextNode()) if (n.nodeValue.trim()) first = n;
    if (!first) continue;
    const range = document.createRange();
    range.selectNodeContents(box);
    const lines = [...range.getClientRects()].filter((r) => r.height > 0);
    const r1 = document.createRange();
    r1.selectNodeContents(first);
    const at = r1.getClientRects()[0];
    const css = getComputedStyle(box);
    const start = box.getBoundingClientRect().left + (parseFloat(css.paddingLeft) || 0) + (parseFloat(css.borderLeftWidth) || 0);
    const next = lines.find((r) => r.top > at.top + at.height / 2);
    const code = box.querySelector('.user-code-block');
    out.push({ text: first.nodeValue.slice(0, 40), first: at.left - start, next: next ? next.left - start : null,
      code: code ? { font: getComputedStyle(code).fontFamily, words: css.fontFamily, fences: [...code.querySelectorAll('.user-code-mark')].map((m) => m.getBoundingClientRect().width) } : null,
      fenced: /^\s*```/m.test(box.textContent) });
  }
  return out;
};

/* In the page: scrolls the log until message `k` of the user shown is just above its top, so that the pin shows it, and
   reads where the pin's words start against the pin's box; { none } when the pin does not come within 4 s. */
const PIN = async ({ k, own }) => {
  const log = document.getElementById('log');
  const rows = [...log.querySelectorAll(own)].filter((r) => r.getClientRects().length);
  const row = rows[k];
  if (!row) return { none: 'no message' };
  log.scrollTop += row.getBoundingClientRect().bottom - log.getBoundingClientRect().top + 4;
  const pin = document.getElementById('pinned');
  for (let i = 0; i < 40 && (!pin || pin.hidden); i++) await new Promise((r) => setTimeout(r, 100));
  if (!pin || pin.hidden) return { none: 'no pin', scrollTop: log.scrollTop };
  const text = pin.querySelector('.pinned-text');
  const node = [...text.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
  if (!node) return { none: 'no words in the pin' };
  const r = document.createRange();
  r.selectNodeContents(node);
  const css = getComputedStyle(text);
  const start = text.getBoundingClientRect().left + (parseFloat(css.paddingLeft) || 0);
  return { time: text.dataset.time || '', first: r.getClientRects()[0].left - start, text: node.nodeValue.slice(0, 40) };
};

/* t: run.js's corpus steps' fields (corpusT). */
async function run(t) {
  const { check, corpus, corpusDir } = t;
  if (!corpus) { t.note('corpus-cx-log: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return; }
  const home = path.join(t.root, 'home-cx-log');
  const copy = corpusHome.install(corpusDir, home);
  const here = path.resolve(copy.folders[0] || t.folder);
  const all = fs.readFileSync(path.join(corpusDir, 'conversations.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((c) => c.agent === 'codex' && c.kind === 'user' && !c.archived && c.shape !== 'empty' && corpusHome.movedPath(copy, c.folder) === here)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map((c) => ({ ...c, turns: turnsOf(path.join(home, c.file)) })).filter((c) => c.turns && c.turns.length);
  const lastOf = (c) => c.turns[c.turns.length - 1];
  /* A last turn with one message of the user, so that what comes after it on the page is the whole turn. */
  all.splice(0, all.length, ...all.filter((c) => lastOf(c).users === 1));
  const replies = all.filter((c) => callBetween(lastOf(c))).slice(0, TRIES);
  const message = all.filter((c) => /\n```/.test(lastOf(c).user)).slice(0, TRIES);
  const out = { folder: here, replies: [], message: [] };
  const done = () => fs.writeFileSync(path.join(t.out, 'corpus-cx-log.json'), JSON.stringify(out, null, 2));
  if (!replies.length) check(false, 'corpus-cx-log: the corpus has a conversation of an older Codex in the window\'s folder with a shell call between two messages of its last turn', null);
  if (!message.length) check(false, 'corpus-cx-log: the corpus has a conversation of an older Codex in the window\'s folder whose last message holds fenced code', null);
  if (!replies.length && !message.length) { done(); return; }

  let w = null;
  try {
    const homes = corpusHome.envOf(home);
    const extra = { ...homes.set };
    for (const k of homes.unset) extra[k] = undefined;
    w = await t.instance('cx-log', { home, folder: here, extra, settings: { 'agentTower.chat.engine': 'codex' }, install: [compare.official()] });
  } catch (e) {
    check(false, 'corpus-cx-log: a VS Code with OpenAI\'s Codex extension opens on the corpus home', String(e && e.message));
    done();
    return;
  }
  const at = { call: w.call, page: w.page };
  const open = async (c, ready) => {
    const frame = await compare.openTower(at, c.id, ready);
    if (frame) await compare.dismissDialogs(w.page);
    return frame;
  };
  const words = (s) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  try {
    /* The replies of a turn and the commands between them. */
    let drawn = false;
    for (const c of replies) {
      const turn = lastOf(c);
      const said = turn.items.filter((i) => i.kind === 'M');
      const frame = await open(c, said[said.length - 1].text.slice(0, 30));
      const got = frame ? await frame.evaluate(READ_ROWS).catch((e) => ({ error: e.message })) : null;
      out.replies.push({ id: c.id, key: c.key, want: turn.items, got });
      if (!got || got.error) continue;
      drawn = true;
      const want = turn.items.map((i) => (i.kind === 'M' ? `M:${words(i.text)}` : `C:${i.command}`));
      const seen = got.tail.map((r, k) => (r.kind === 'M' ? `M:${r.words}` : want[k] && want[k].startsWith('C:') && r.text.includes(want[k].slice(2)) ? want[k] : `C:${r.text}`));
      check(JSON.stringify(seen) === JSON.stringify(want),
        `corpus-cx-log: in "${c.title}" the last turn's messages and commands are rows of their own in the order they came, each command a call's row naming it`, { want, seen });
      const own = new Set(c.turns.flatMap((x) => x.items.filter((i) => i.kind === 'M').map((i) => words(i.text))));
      const runTogether = got.replies.filter((r) => r && !own.has(r));
      check(!runTogether.length, `corpus-cx-log: no reply's row in "${c.title}" holds the words of two of its messages run together`, runTogether.slice(0, 4));
      await t.shot('corpus-cx-log-01-replies', { on: w.page, features: ['corpus-cx-log'],
        expect: 'A Codex conversation in an editor tab: the last turn\'s replies each a paragraph of its own, with a command\'s row between two of them. Not: two sentences run together with no space ("simple.Simple").' });
      break;
    }
    if (replies.length && !drawn) check(false, 'corpus-cx-log: Agent Tower\'s Codex page draws a conversation an older Codex wrote', out.replies.map((r) => r.id));

    /* Your message: its first line, pinned and in the log, and its fenced code. */
    drawn = false;
    for (const c of message) {
      const turn = lastOf(c);
      const frame = await open(c, turn.user.split('\n')[0].slice(0, 30));
      const got = frame ? await frame.evaluate(READ_MESSAGES, OWN).catch((e) => ({ error: e.message })) : null;
      const entry = { id: c.id, key: c.key, got };
      out.message.push(entry);
      if (!got || got.error) continue;
      drawn = true;
      const lines = got.filter((m) => m.next !== null);
      check(got.length > 0 && lines.length > 0 && got.every((m) => Math.abs(m.first) <= SLACK && (m.next === null || Math.abs(m.next) <= SLACK)),
        `corpus-cx-log: in "${c.title}" each message of yours with no time starts its first line where its box and its next line start (within ${SLACK}px)`, got);
      const fenced = got.filter((m) => m.fenced);
      check(fenced.length > 0 && fenced.every((m) => m.code && m.code.font !== m.code.words && m.code.fences.every((x) => x < 1)),
        `corpus-cx-log: in "${c.title}" fenced code in your message is a block in a font of its own, its fences taking no room`, fenced);
      const pins = [];
      /* The page opens at the bottom of the log: a message is scrolled out above the top by scrolling up to it, and the
         pin shows it only while enough of its turn is left in sight under the pin, so each is tried from the first. */
      for (let k = 0; k < got.length; k++) {
        const p = await frame.evaluate(PIN, { k, own: OWN }).catch((e) => ({ none: e.message }));
        pins.push(p);
        if (!p.none) break;
      }
      entry.pins = pins;
      const pin = pins.find((p) => !p.none);
      if (!pin) t.note(`corpus-cx-log: no message of "${c.title}" could be scrolled to be pinned (${pins.map((p) => p.none).join(', ')}); the pin's first line is not checked`);
      else {
        check(pin.time === '' && Math.abs(pin.first) <= SLACK, `corpus-cx-log: your message pinned at the top, with no time, starts its words where the pin's box does (within ${SLACK}px)`, pin);
      }
      await t.shot('corpus-cx-log-02-message', { on: w.page, features: ['corpus-cx-log'],
        expect: 'A Codex conversation in an editor tab, your message pinned over the top of the log: its first line starts where its second does. Not: the first line indented by a few pixels more than the others.' });
      break;
    }
    if (message.length && !drawn) check(false, 'corpus-cx-log: Agent Tower\'s Codex page draws a conversation whose last message holds fenced code', out.message.map((r) => r.id));
  } finally {
    done();
    await w.close().catch(() => {});
  }
}

module.exports = { run, turnsOf, callBetween };
