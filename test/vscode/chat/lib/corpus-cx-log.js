// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-cx-log of test/vscode/chat/run.js: on a conversation corpus, Agent Tower's Codex page draws the log
 * of a conversation an older Codex wrote (a rollout of the corpus's own writer, test/corpus/codex.js, which records a
 * command only as the model's shell call and its output, and a file change only as its call of apply_patch and its
 * output) with the parts Codex's own page draws, in a separate VS Code with OpenAI's Codex extension, whose codex
 * program reads the conversation.
 *
 * Three conversations of the window's folder, the newest of each kind, are each opened in a tab:
 *   replies    one whose last turn has a shell call between two of the model's messages;
 *   message    one whose last turn's user message holds fenced code over several lines;
 *   patch      one whose last turn has a call of apply_patch between two of the model's messages, which is also opened
 *              in Codex's own page, for a picture of how that page draws it.
 *
 * Passes when:
 *   - replies: after the last turn's message, the rows of the model's messages, of its commands and of its file changes
 *     come in the order the rollout has them, each message a row of its own with its words alone, each command a call's
 *     row naming its command and each file change one naming its files; and no row of a reply on the page holds the
 *     words of two of the conversation's messages, as when they ran together ("simple.Simple"); and the turn's first
 *     reply, once the log is scrolled to bring it into sight, shows its words, as the page skips drawing rows out of
 *     sight;
 *   - message: in each of the user's messages with no time over it, the first line starts within a pixel of where its
 *     box starts, as the lines under it do, also when the message is pinned at the top of the log after scrolling out
 *     of sight; its fenced code is a block in its own font, and the fence lines take no room;
 *   - patch: after the last turn's message its rows come in the order the rollout has them, as for replies, and each
 *     file change is drawn as a file change card that names its files and shows the patch's removed and added lines.
 * What was read is written to <out>/corpus-cx-log.json; the pictures of Codex's own page to <out>/corpus-cx-log/.
 */
const fs = require('fs');
const path = require('path');
const corpusHome = require('../../lib/corpus');
const compare = require('./cx-compare');

/* How far a line may start from where it should, in px. */
const SLACK = 1;
/* How many conversations of each kind are tried, newest first, to find one that Agent Tower's page draws. */
const TRIES = 3;

/* Reads a rollout's turns as the corpus's writer for an older Codex writes them: [{ user, users, items: [{ kind: 'M',
   text } | { kind: 'C', command } | { kind: 'P', files, del, add }] }], `users` the count of the turn's messages from
   the user (one typed while it ran and a hook's words among them), a file change's `files` the names of the files its
   patch names and `del` and `add` the lines it removes and adds; null for a rollout a newer Codex wrote (one with
   item_completed events). */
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
    } else if (p.type === 'custom_tool_call' && p.name === 'apply_patch') t.items.push(patchOf(String(p.input || '')));
  }
  return turns;
}

/* A patch's files, by name, and the lines it removes and adds. */
function patchOf(text) {
  const lines = text.split('\n');
  const files = lines.map((l) => /^\*\*\* (?:Add|Update|Delete) File: (.+)$/.exec(l)).filter(Boolean).map((m) => m[1].trim().split(/[\\/]/).pop());
  const body = lines.filter((l) => !l.startsWith('***'));
  return { kind: 'P', files, del: body.filter((l) => l.startsWith('-')).map((l) => l.slice(1)), add: body.filter((l) => l.startsWith('+')).map((l) => l.slice(1)) };
}

/* Whether a turn has shell calls, and nothing else, between two of the model's messages. */
const callBetween = (t) => /MC+M/.test(t.items.map((i) => i.kind).join(''));
/* Whether a turn calls apply_patch between two of the model's messages. */
const patchBetween = (t) => /M[CP]*P[CP]*M/.test(t.items.map((i) => i.kind).join(''));
/* A turn's rows as the page should show them, starting at the user's last message in the turn: a message's words, a
   command, and the names of the files a file change touches. */
const rowsWanted = (turn, words) => turn.items.map((i) => (i.kind === 'M' ? `M:${words(i.text)}` : i.kind === 'C' ? `C:${i.command}` : `P:${i.files.join(',')}`));
/* The rows the page shows, in rowsWanted()'s form wherever a row matches the one wanted in its place. */
const rowsSeen = (got, want) => got.tail.map((r, k) => {
  if (r.kind === 'M') return `M:${r.words}`;
  const w = want[k] || '';
  if (w.startsWith('C:') && r.text.includes(w.slice(2))) return w;
  if (w.startsWith('P:') && w.slice(2).split(',').every((f) => r.text.includes(f))) return w;
  return `C:${r.text}`;
});

/* In the page: the rows of the log shown, from the last message of the user on ({ kind: 'M', words } for a row of the
   model's words, { kind: 'C', text, diff } for a call's row, `diff` the lines its change removes and adds, { del, add },
   null for a row with no change), and the words of every reply's row. A row out of sight that the page skips (chat.css
   content-visibility: auto) has no innerText, so the log's rows are drawn while they are read and given back their own
   content-visibility after; SIGHT checks that the page draws such a row once it comes into sight. */
const READ_ROWS = () => {
  const log = document.getElementById('log');
  const kept = [...log.children].map((r) => [r, r.style.contentVisibility]);
  for (const [r] of kept) r.style.contentVisibility = 'visible';
  try {
    const shown = (n) => n.getClientRects().length > 0;
    const words = (s) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const rows = [...log.querySelectorAll('.msg.user, .msg.reply, .tool.tl')].filter(shown);
    let last = -1;
    rows.forEach((r, i) => { if (r.classList.contains('user')) last = i; });
    const said = (r) => words((r.querySelector('.md') || r).innerText);
    const lines = (r, kind) => [...r.querySelectorAll(`.tool-diff .diff-row.${kind} .diff-text`)].map((e) => e.textContent);
    const diffOf = (r) => (r.querySelector('.tool-diff') ? { del: lines(r, 'd-del'), add: lines(r, 'd-add') } : null);
    return {
      tail: rows.slice(last + 1).map((r) => (r.classList.contains('reply') ? { kind: 'M', words: said(r) }
        : { kind: 'C', text: String(r.innerText || r.textContent || '').replace(/\s+/g, ' ').trim(), diff: diffOf(r) })),
      replies: rows.filter((r) => r.classList.contains('reply')).map(said),
    };
  } finally {
    for (const [r, v] of kept) r.style.contentVisibility = v;
  }
};

/* In the page: the first reply after the user's last message, read as the page draws it, with no row made to be drawn:
   whether it is in sight and its words where the log opened ({ before }), then after the log is scrolled to put it a
   third of the way down, polled for up to 4 s until it has words ({ after }); the log is scrolled back after. { none }
   when no reply comes after the user's last message. */
const SIGHT = async () => {
  const log = document.getElementById('log');
  const words = (s) => String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rows = [...log.querySelectorAll('.msg.user, .msg.reply, .tool.tl')].filter((n) => n.getClientRects().length > 0);
  let last = -1;
  rows.forEach((r, i) => { if (r.classList.contains('user')) last = i; });
  const row = rows.slice(last + 1).find((r) => r.classList.contains('reply'));
  if (!row) return { none: 'no reply after your last message' };
  const said = () => words((row.querySelector('.md') || row).innerText);
  const inSight = () => {
    const a = row.getBoundingClientRect();
    const b = log.getBoundingClientRect();
    return a.bottom > b.top && a.top < b.bottom;
  };
  const before = { inSight: inSight(), words: said() };
  const top = log.scrollTop;
  log.scrollTop += row.getBoundingClientRect().top - log.getBoundingClientRect().top - log.clientHeight / 3;
  let now = said();
  for (let i = 0; i < 40 && !now; i++) { await new Promise((r) => setTimeout(r, 100)); now = said(); }
  const after = { inSight: inSight(), words: now };
  log.scrollTop = top;
  return { before, after };
};

/* The rows of the messages you typed: not a hook's words, a notice folded to a line, a supervisor's or another
   conversation's. */
const OWN = '.msg.user:not(.cx-hook):not(.line-msg):not(.supervisor):not(.peer)';

/* In the page: for each of the user's messages with no time, where its first line starts compared with its box and its
   next line; and its fenced code. */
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

/* t: the fields run.js gives its corpus steps (corpusT). */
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
  const patched = all.filter((c) => patchBetween(lastOf(c))).slice(0, TRIES);
  const out = { folder: here, replies: [], message: [], patch: [] };
  const done = () => fs.writeFileSync(path.join(t.out, 'corpus-cx-log.json'), JSON.stringify(out, null, 2));
  if (!replies.length) check(false, 'corpus-cx-log: the corpus has a conversation an older Codex wrote in the window\'s folder with a shell call between two messages of its last turn', null);
  if (!message.length) check(false, 'corpus-cx-log: the corpus has a conversation an older Codex wrote in the window\'s folder whose last message holds fenced code', null);
  if (!patched.length) check(false, 'corpus-cx-log: the corpus has a conversation of an older Codex in the window\'s folder with a file change between two messages of its last turn', null);
  if (!replies.length && !message.length && !patched.length) { done(); return; }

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
      const want = rowsWanted(turn, words);
      const seen = rowsSeen(got, want);
      check(JSON.stringify(seen) === JSON.stringify(want),
        `corpus-cx-log: in "${c.title}" the last turn's messages, commands and file changes are rows of their own in the order they came, with each command in a call row that names it and each file change in one that names its files`, { want, seen });
      const own = new Set(c.turns.flatMap((x) => x.items.filter((i) => i.kind === 'M').map((i) => words(i.text))));
      const runTogether = got.replies.filter((r) => r && !own.has(r));
      check(!runTogether.length, `corpus-cx-log: no reply's row in "${c.title}" holds the words of two of its messages run together`, runTogether.slice(0, 4));
      const first = want.find((x) => x.startsWith('M:'));
      const sight = await frame.evaluate(SIGHT).catch((e) => ({ none: e.message }));
      out.replies[out.replies.length - 1].sight = sight;
      check(!sight.none && sight.after.inSight && `M:${sight.after.words}` === first,
        `corpus-cx-log: in "${c.title}" the last turn's first reply shows its words once the log is scrolled to bring it into sight`, { want: first, sight });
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
        `corpus-cx-log: in "${c.title}" in each message of yours with no time, the first line starts where the box and the second line start (within ${SLACK}px)`, got);
      const fenced = got.filter((m) => m.fenced);
      check(fenced.length > 0 && fenced.every((m) => m.code && m.code.font !== m.code.words && m.code.fences.every((x) => x < 1)),
        `corpus-cx-log: in "${c.title}" fenced code in your message is a block in its own font, and the fence lines take no room`, fenced);
      const pins = [];
      /* The page opens at the bottom of the log, so each message is brought to just above the top by scrolling up to
         it, and the pin shows it only while enough of its turn is left in sight under the pin, so each is tried from
         the first. */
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

    /* The file changes of a turn: Codex's own page first, for its picture, then Agent Tower's. */
    drawn = false;
    for (const c of patched) {
      const turn = lastOf(c);
      const said = turn.items.filter((i) => i.kind === 'M');
      const ready = said[said.length - 1].text.slice(0, 30);
      const entry = { id: c.id, key: c.key, want: turn.items };
      out.patch.push(entry);
      const theirs = await compare.openOfficial(at, c.id, ready).catch(() => null);
      if (theirs) {
        const file = await compare.picture(at, path.join(t.out, 'corpus-cx-log', `official-${c.key}.png`), theirs).catch(() => '');
        const text = await theirs.evaluate(() => document.body.innerText).catch(() => '');
        const files = turn.items.filter((i) => i.kind === 'P').flatMap((i) => i.files);
        entry.official = { picture: file, names: files.filter((f) => text.includes(f)), files };
        t.note(`corpus-cx-log: Codex's own page (${compare.official()}) on "${c.title}": names ${entry.official.names.length} of the ${files.length} file(s) its last turn's patches change; picture ${file || 'not taken'}`);
      } else {
        entry.official = null;
        t.note(`corpus-cx-log: Codex's own page (${compare.official()}) did not show "${c.title}"; no picture of it`);
      }
      const frame = await open(c, ready);
      const got = frame ? await frame.evaluate(READ_ROWS).catch((e) => ({ error: e.message })) : null;
      entry.got = got;
      if (!got || got.error) continue;
      drawn = true;
      const want = rowsWanted(turn, words);
      const seen = rowsSeen(got, want);
      check(JSON.stringify(seen) === JSON.stringify(want),
        `corpus-cx-log: in "${c.title}" the last turn's file changes are rows of their own where they came among its messages and commands, each naming its files`, { want, seen });
      const cards = turn.items.map((i, k) => [i, got.tail[k]]).filter(([i]) => i.kind === 'P')
        .map(([i, r]) => ({ files: i.files, want: { del: i.del, add: i.add }, got: r && r.kind === 'C' ? r.diff : null }));
      const same = (a, b) => a.length === b.length && a.every((x, k) => x === b[k] || (b[k].endsWith('\u2026') && x.startsWith(b[k].slice(0, -1))));
      check(cards.length > 0 && cards.every((x) => x.got && same(x.want.del, x.got.del) && same(x.want.add, x.got.add)),
        `corpus-cx-log: in "${c.title}" each file change is drawn as a file change card with the patch's removed and added lines`, cards);
      await t.shot('corpus-cx-log-03-patch', { on: w.page, features: ['corpus-cx-log'],
        expect: 'A Codex conversation an older Codex wrote, in an editor tab: in its last turn, between two replies, a row naming the file the model changed, with its added and removed lines counted, drawn the way a newer Codex\'s file change is. Under the log, a bar saying the conversation is open in another app, as Codex\'s own page opened it first. Not: the replies with nothing between them.' });
      break;
    }
    if (patched.length && !drawn) check(false, 'corpus-cx-log: Agent Tower\'s Codex page draws a conversation that an older Codex wrote with a file change in it', out.patch.map((r) => r.id));
  } finally {
    done();
    await w.close().catch(() => {});
  }
}

module.exports = { run, turnsOf, callBetween, patchBetween, patchOf };
