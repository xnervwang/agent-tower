// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long compacted Claude Code conversation opened from its transcript, for test/vscode/chat/run.js on the stand-in
 * claude program, as Claude Code's panel opens one (src/engines/claude/history.js): a transcript over 5 MiB opens from
 * its last compaction, the compaction's line in the log with the turns after it below and none of the turns before it;
 * with the log scrolled to its top and Show older messages pressed once, the turns before the compaction come in above
 * its line, in order, and the compaction's line, the row being read, stays in sight where the panel puts it
 * (olderPlace()). Written again under 5 MiB, the transcript opens whole, as the panel opens a short one: the turns
 * before the compaction above its line from the start, with no Show older messages. With a conversation corpus, two of
 * its compacted conversations are opened as well (lib/claude-older-corpus.js). The transcript is made up, with made-up
 * ids, and written where Claude Code keeps the conversation's; the channels and the tab are put back.
 */
const fs = require('fs');
const path = require('path');
const { pointerAway } = require('./pointer-away');
const corpusPart = require('./claude-older-corpus');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
/* Turns before the compaction, and after it: enough of those to fill the log, so that the page does not ask for the
   older ones before it is scrolled. */
const BEFORE = 3;
const AFTER = 24;
/* A record the replay does not read, first in the transcript, that makes it longer than 5 MiB. */
const PAD = Math.round(5.5 * (1 << 20));
const BASE = Date.parse('2026-11-04T10:00:00.000Z');

/* The transcript's lines for conversation `id` in folder `cwd`, its first record `pad` bytes long. With `half`, the
   compaction falls inside turn BEFORE + 1: after its question and the reply's call to a tool, before the tool's result
   and the rest of the reply, so the page the conversation opens to starts with half a turn. */
function transcriptLines(id, cwd, half = false, pad = PAD) {
  const out = [JSON.stringify({ type: 'file-history-snapshot', messageId: 'pad', snapshot: { pad: 'p'.repeat(pad) }, isSnapshotUpdate: false })];
  let n = 0, parent = null, clock = BASE;
  const rec = (r) => {
    const uuid = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    clock += 1000;
    out.push(JSON.stringify({ parentUuid: parent, isSidechain: false, ...r, uuid, timestamp: new Date(clock).toISOString(), sessionId: id, cwd }));
    parent = uuid;
  };
  const turn = (i) => {
    rec({ type: 'user', message: { role: 'user', content: `Question ${i}` } });
    rec({ type: 'assistant', message: { id: `msg_${i}`, model: 'claude-fake-1', role: 'assistant', type: 'message', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 },
      content: [{ type: 'text', text: [`Answer ${i}.`, 'One line of it.', 'Another line of it.', 'A third line of it.'].join('\n\n') }] } });
  };
  for (let i = 1; i <= BEFORE; i++) turn(i);
  const split = BEFORE + 1;
  if (half) {
    rec({ type: 'user', message: { role: 'user', content: `Question ${split}` } });
    rec({ type: 'assistant', message: { id: `msg_${split}a`, model: 'claude-fake-1', role: 'assistant', type: 'message', stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 },
      content: [{ type: 'tool_use', id: `toolu_${split}`, name: 'Bash', input: { command: 'echo half', description: 'Print half' } }] } });
  }
  rec({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', level: 'info', parentUuid: null, logicalParentUuid: parent,
    compactMetadata: { trigger: 'manual', preTokens: 150000 } });
  rec({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 'This session is being continued from a previous conversation. The first three questions were answered.' } });
  if (half) {
    rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${split}`, content: 'half', is_error: false }] } });
    rec({ type: 'assistant', message: { id: `msg_${split}b`, model: 'claude-fake-1', role: 'assistant', type: 'message', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 },
      content: [{ type: 'text', text: `Answer ${split}, after the compaction.` }] } });
  }
  for (let i = half ? split + 1 : split; i <= BEFORE + AFTER; i++) turn(i);
  return out;
}

/* In the page: the log's rows in order, 'compaction' for a compaction's line and the number of the question for a
   message of the user's; and where the log is scrolled. `next` is the question after a half turn (0 for none). */
function rowsOf(next = 0) {
  const log = document.getElementById('log');
  const rows = [];
  for (const n of log ? log.querySelectorAll('.msg.user, .compaction') : []) {
    if (n.classList.contains('compaction')) rows.push('compaction');
    else { const m = /Question (\d+)/.exec(n.textContent || ''); if (m) rows.push(Number(m[1])); }
  }
  /* Where the reply of a turn the compaction fell inside is, against the compaction's line and the question after it,
     and the user's messages with no text: a half turn is drawn as its reply alone. */
  /* The page skips drawing rows out of sight (chat.css content-visibility: auto), and a skipped row has no innerText.
     Make every row visible while the log is read, then restore each row's own content-visibility. */
  const kept = log ? [...log.children].map((r) => [r, r.style.contentVisibility]) : [];
  for (const [r] of kept) r.style.contentVisibility = 'visible';
  const text = log ? log.innerText : '';
  for (const [r, v] of kept) r.style.contentVisibility = v;
  const empty = log ? [...log.querySelectorAll('.msg.user')].filter((n) => !(n.textContent || '').trim()).length : -1;
  const at = (re) => { const m = re.exec(text); return m ? m.index : -1; };
  const half = { reply: at(/after the compaction\./), line: at(/Conversation compacted|Compacted/i), next: next ? at(new RegExp(`Question ${next}\\b`)) : -1 };
  return { rows, top: log ? log.scrollTop : -1, status: document.body.dataset.status || '', empty, half };
}

/* In the page: where the log's last compaction line is, from the log's top (null with none), where the bottom of
   the button for older messages is (null when none shows) and what it says, and the log's height, scroll and
   length. With them, as the page works out where to keep the row being read (chat.js readingAt, olderReveal):
   `read`, the first of the log's rows that reaches below its top, with its top and its words; `earlier`, the bottom
   of the block the button is in; and `match`, the top of the last row whose words are `text`, when given. */
function placeOf(text = '') {
  const log = document.getElementById('log');
  if (!log) return null;
  const top = log.getBoundingClientRect().top;
  const words = (n) => (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const lines = log.querySelectorAll('.compaction');
  const line = lines.length ? lines[lines.length - 1] : null;
  const b = [...log.querySelectorAll('button')].find((x) => x.getClientRects().length && (x.classList.contains('earlier-btn') || /older messages/i.test(x.textContent || '')));
  /* The log's rows, those in its blocks (chat.js P.logBlocks) too. */
  const all = [...log.children].flatMap((n) => (n.classList.contains('log-block') ? [...n.children] : [n]));
  const rows = all.filter((n) => n.dataset && n.dataset.id && !/-(?:row|interrupted)$/.test(n.dataset.id) && n.getClientRects().length);
  const read = rows.find((n) => n.getBoundingClientRect().bottom - top > 0);
  const block = [...log.children].find((n) => n.classList.contains('earlier') && n.getClientRects().length);
  const same = text ? rows.filter((n) => words(n) === text) : [];
  return { line: line ? Math.round(line.getBoundingClientRect().top - top) : null, button: b ? Math.round(b.getBoundingClientRect().bottom - top) : null,
    label: b ? (b.textContent || '').trim() : '', view: log.clientHeight, scroll: Math.round(log.scrollTop), height: log.scrollHeight,
    read: read ? { top: Math.round(read.getBoundingClientRect().top - top), text: words(read) } : null,
    earlier: block ? Math.round(block.getBoundingClientRect().bottom - top) : null,
    match: same.length ? Math.round(same[same.length - 1].getBoundingClientRect().top - top) : null };
}

/* In the page: the words of the log's rows between its last compaction line and the user's next message, one entry
   for each row that shows any; null with no compaction line. */
function afterLine() {
  const log = document.getElementById('log');
  const kids = log ? [...log.children].flatMap((n) => (n.classList.contains('log-block') ? [...n.children] : [n])).filter((n) => n.getClientRects().length) : [];
  let i = -1;
  kids.forEach((n, k) => { if (n.classList.contains('compaction') || n.querySelector('.compaction')) i = k; });
  if (i < 0) return null;
  const out = [];
  for (const n of kids.slice(i + 1)) {
    if ((n.classList.contains('msg') && n.classList.contains('user')) || n.querySelector('.msg.user')) break;
    const w = (n.textContent || '').replace(/\s+/g, ' ').trim();
    if (w) out.push(w.slice(0, 120));
  }
  return out;
}

/* In the page: scrolls the log to its top. */
function toTop() {
  const log = document.getElementById('log');
  if (log) log.scrollTop = 0;
  return !!log;
}

/* In the page: presses Show older messages once if it shows, and returns whether it did. */
function pressOlder() {
  const b = [...document.querySelectorAll('#log button')].find((x) => x.getClientRects().length && (x.classList.contains('earlier-btn') || /Show older messages/.test(x.textContent || '')));
  if (b) b.click();
  return !!b;
}

/* Where the row read belongs once Show older messages has brought the older turns in, as Claude Code's panel places
   them (chat.js olderReveal): `before` is placeOf() at the press, with the log at its top, and the row read moves down
   to half the log's height under the button's block, unless the turns that came in are shorter than that, in which
   case the log stays at its top. `after` is placeOf(before.read.text) once they are in; says whether it has that row
   (`match`) within a tenth of the log's height of that place, and in sight. */
function olderPlace(before, after) {
  if (!before || !after || !before.read || before.earlier === null || after.match === null) return { ok: false, want: null };
  const want = before.read.top + Math.max(0, before.view / 2 - before.earlier);
  const there = Math.abs(after.match - want) <= before.view / 10 || (after.scroll === 0 && after.match < want);
  return { ok: there && after.match >= 0 && after.match < after.view, want: Math.round(want) };
}

/* placeOf(text) in frame `f` once it holds still, that is once two reads `gap` ms apart agree. */
async function stillPlace(f, until, text = '', gap = 600) {
  let last = null;
  return until(async () => {
    const v = await f.evaluate(placeOf, text);
    const same = last && v && v.match === last.match && v.line === last.line && v.scroll === last.scroll && v.height === last.height;
    last = v;
    return same ? v : null;
  }, 15000, gap) || last;
}

/* t: { page, call, check, shot, until, frameWith, folder, root, home } */
async function run(t, { half = false } = {}) {
  const { page, call, check, shot, until, frameWith, folder, root, home } = t;
  const name = half ? 'claude-older-half' : 'claude-older-pages';
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], uri: x.input.uri.toString(), active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cut = half ? BEFORE + 1 : BEFORE;
  const after = Array.from({ length: BEFORE + AFTER - cut }, (_, i) => cut + 1 + i);
  const before = Array.from({ length: cut }, (_, i) => 1 + i);
  let id = '';
  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    // OP1. A new Claude Code conversation on the stand-in, its tab closed again.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in older pages', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, `${name}.jsonl`) } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const tab = ((await chatTabs()) || []).find((x) => x.id === id);
    if (!check(!!tab, 'New Claude Code Conversation opens a Claude Code chat tab', { id })) return;
    await closeTab(id);
    const gone = await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
    check(!!gone, 'its tab closes', { id });

    // OP2. Its transcript, over 5 MiB with a compaction, where Claude Code keeps it; the conversation opened again.
    const project = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "sessions.js")).projectName(arg);`, folder);
    const dir = path.join(home, '.claude', 'projects', project);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${id}.jsonl`);
    fs.writeFileSync(file, transcriptLines(id, folder, half).join('\n') + '\n');
    check(fs.statSync(file).size > 5 * (1 << 20), 'the conversation\'s transcript is over 5 MiB', fs.statSync(file).size);
    await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', tab.uri);
    const f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'the conversation opens again in a tab of its own', { id })) return;
    const read = () => f.evaluate(rowsOf, half ? BEFORE + 2 : 0);
    const opened = await until(async () => { const v = await read(); return same(v.rows, ['compaction', ...after]) ? v : null; }, 30000, 300) || await read();
    check(same(opened.rows, ['compaction', ...after]), `it opens from its last compaction: the compaction's line, then questions ${after[0]} to ${after[after.length - 1]}, and none of the ${cut} before it`, opened);
    if (half) {
      const h = opened.half || {};
      check(h.line >= 0 && h.reply > h.line && h.next > h.reply && opened.empty === 0,
        `the half turn the page starts with is its reply alone, under the compaction's line and above question ${BEFORE + 2}, with no empty message of the user's`, opened);
    }

    // OP3. Scrolling to the top and pressing Show older messages once.
    const all = [...before, 'compaction', ...after];
    await f.evaluate(toTop);
    const top = await until(async () => { const v = await f.evaluate(placeOf); return v && v.scroll === 0 && v.line !== null && v.button !== null ? v : null; }, 15000, 300)
      || await f.evaluate(placeOf);
    check(!!top && top.button !== null && /^Show older messages$/.test(top.label) && top.line > top.button,
      'scrolled to its top, the log shows Show older messages above the compaction\'s line', top);
    check(await f.evaluate(pressOlder), 'the log has a Show older messages button');
    const loaded = await until(async () => { const v = await read(); return same(v.rows, all) ? v : null; }, 30000, 300) || await read();
    check(same(loaded.rows, all), `the ${cut} turns before the compaction come in above its line, in order`, loaded);
    const placed = await stillPlace(f, until, top && top.read ? top.read.text : '');
    const where = olderPlace(top, placed);
    check(where.ok, `the row being read is not pushed away: it goes from ${top && top.read ? top.read.top : '?'}px under the log's top to about half the log's height under the button (${where.want}px) and stays there`, { top, placed, want: where.want });
    if (half) check(loaded.empty === 0 && (loaded.half || {}).reply > (loaded.half || {}).line,
      `with the older page in, question ${cut} is above the compaction's line, the rest of its reply below it, and no message of the user's is empty`, loaded);
    /* The half turn's picture has the compaction's line in the middle of the log, the question and the call above it and
       the rest of the reply below. */
    if (half) await f.evaluate(() => { const c = document.querySelector('#log .compaction'); if (c) c.scrollIntoView({ block: 'center' }); });
    else await f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = 0; });
    await pointerAway(page, f, until);
    const picture = half ? (o) => shot('claude-older-half-01', o) : (o) => shot('claude-older-pages-01', o);
    await picture({ features: [name], part: EDITOR,
      expect: half ? 'A Claude Code conversation with the line across its log, "Compacted" and the like, in the middle: above it the message "Question 4" and its reply\'s Bash call, below it the rest of that reply, "Answer 4, after the compaction.", with no empty message box of the user\'s between the line and it, then the message "Question 5" and its reply.' : 'A Claude Code conversation scrolled to the top of its log: the messages "Question 1", "Question 2" and "Question 3", each followed by a reply that begins "Answer <n>." with three short lines, then near the message box a line across the log, "Compacted · manual · from 150k tokens". Not: "Question 4" above that line, a question shown twice, or a message saying older messages could not be read.' });
    if (!half) {
      // OP4. The transcript written again under 5 MiB, with the same compaction: the conversation opens whole.
      await closeTab(id);
      await until(async () => (((await chatTabs()) || []).some((x) => x.id === id) ? null : true), 15000, 300);
      fs.writeFileSync(file, transcriptLines(id, folder, false, 0).join('\n') + '\n');
      check(fs.statSync(file).size < 5 * (1 << 20), 'the transcript written again is under 5 MiB', fs.statSync(file).size);
      await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false }); return true;', tab.uri);
      const g = await frameWith(page, '#input', 30000, id);
      if (check(!!g, 'the conversation opens once more', { id })) {
        const readShort = () => g.evaluate(rowsOf);
        const short = await until(async () => { const v = await readShort(); return same(v.rows, all) ? v : null; }, 30000, 300) || await readShort();
        check(same(short.rows, all), `under 5 MiB it opens whole, as in Claude Code's panel: questions 1 to ${BEFORE}, the compaction's line, then questions ${after[0]} to ${after[after.length - 1]}`, short);
        const between = await g.evaluate(afterLine);
        check(Array.isArray(between) && !between.length, `the compaction's line comes between turn ${BEFORE} and question ${after[0]}`, between);
        await g.evaluate(toTop);
        const shortTop = await stillPlace(g, until);
        check(!!shortTop && shortTop.button === null, 'scrolled to its top, it has no Show older messages button', shortTop);
        await pointerAway(page, g, until);
        await shot('claude-older-pages-02-short', { features: ['claude-older-pages-short'], part: EDITOR,
          expect: 'The same Claude Code conversation opened again from a transcript under 5 MiB, scrolled to the top of its log: the messages "Question 1", "Question 2" and "Question 3", each followed by a reply that begins "Answer <n>." with three short lines, then a line across the log, "Compacted · manual · from 150k tokens". Not: a "Show older messages" button above "Question 1", or the log beginning with the compaction\'s line.' });
      }
    }
    // OP5. With a corpus, two of its compacted conversations, one of each size.
    if (!half && t.corpus) await corpusPart.run({ ...t, closeTab, chatTabs, placeOf, toTop, pressOlder, olderPlace, stillPlace, afterLine, tabUri: tab.uri, ownId: id });
  } finally {
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
  }
}

module.exports = { run, transcriptLines, rowsOf, placeOf, olderPlace, afterLine };
