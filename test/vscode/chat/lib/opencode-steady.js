// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What an OpenCode page draws while a turn comes in leaves in its place what was drawn before, for
 * test/vscode/chat/run.js, on the run's fake backend (lib/opencode-turns.js), read on every animation frame of the page:
 *   - a reply's one line, once written out, keeps its words and its time line where they are when a call of its reply
 *     comes after it: it stays a reply, with no dot (chat.js markLines);
 *   - a code block still being written names its fence's language in its head from its second line on, and its first
 *     line of code does not move from then on, nor when the block closes (chat.js markdownHtml's data-lang);
 *   - a Mermaid block, once closed, changes its height at most once, from its code to its picture, never down to the
 *     line that says it is being drawn, and a log that was at its end is at its end once the picture is in
 *     (media/mermaid-view.js);
 *   - a shell command whose result says it exited with a non-zero code is a failed call naming the code at its row's
 *     end (OpenCode gives the code in its result's metadata; chat/src/opencode/mapper.js gives it as display.exitCode);
 *   - a thinking row whose thought lasted 3 seconds (the engine's durationMs, which chat/src/opencode/mapper.js and
 *     times.js give live and reopened) says so, and still does once the conversation is closed and opened again;
 *   - with Focus view on, a turn of three texts and two runs of calls between them keeps all three texts and hides the
 *     calls, which show again with Focus view off; and the grey line the host writes into a conversation (There is
 *     nothing to fork yet., for a /fork in an empty one, a row of kind localCommand) stays, as chat.js focusKept keeps it.
 * The tab is closed at the end.
 */
const oc = require('./opencode-turns');

const LINE = 'Reading the notes file first.';
const CODE = ['const first = 1;', 'const second = 2;', 'const third = 3;'];
/* Lines enough to put a log of a tab's height past its end, before the diagram. */
const FILLER = Array.from({ length: 40 }, (_, i) => `- Note ${i + 1} about the diagram below.`).join('\n');
/* The grey line the host writes for /fork in a conversation with nothing in it yet (chat/index.js forkWhole). */
const NOTHING_TO_FORK = 'There is nothing to fork yet.';
const MERMAID = 'flowchart TD\n  A[Start] --> B[Read]\n  B --> C[Write]\n  C --> D[Done]';

/* In the page: reads, on every animation frame from now on into window.__steady, what `what` names. */
function watch(what) {
  const read = {
    line: (words) => {
      const r = [...document.querySelectorAll('#log .msg.reply')].find((n) => (n.querySelector(':scope > .md') || n).textContent.trim() === words);
      if (!r) return null;
      const md = r.querySelector(':scope > .md');
      const first = md && md.firstElementChild;
      const meta = r.querySelector(':scope > .meta');
      const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10]; };
      const log = document.getElementById('log');
      const top = log ? log.getBoundingClientRect().top - log.scrollTop : 0;
      const rel = (p) => (p ? [p[0], Math.round((p[1] - top) * 10) / 10] : null);
      return { words: rel(box(first)), meta: rel(box(meta)), remark: r.classList.contains('remark'), dot: getComputedStyle(r, '::before').display,
        calls: document.querySelectorAll('#log .tool').length };
    },
    code: () => {
      const box = [...document.querySelectorAll('#log .msg.reply .code')].pop();
      if (!box) return null;
      const head = box.querySelector(':scope > .code-lang');
      const line = box.querySelector('pre code .code-line') || box.querySelector('pre code');
      const lines = (box.querySelector('pre code') || { textContent: '' }).textContent.split('\n').filter(Boolean).length;
      return { head: head ? head.textContent : '', lines, y: line ? Math.round((line.getBoundingClientRect().top - box.getBoundingClientRect().top) * 10) / 10 : null };
    },
    diagram: () => {
      const box = [...document.querySelectorAll('#log .msg.reply .code')].pop();
      const log = document.getElementById('log');
      return { state: box ? box.dataset.diagram || '' : '', height: box ? Math.round(box.getBoundingClientRect().height) : null,
        end: log ? Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) : null };
    },
  };
  const S = window.__steady = { samples: [] };
  const tick = () => {
    let v = null;
    try { v = read[what.kind](what.arg); } catch (_) { v = null; }
    S.samples.push({ t: Math.round(performance.now()), status: document.body.dataset.status || '', v });
    if (S.samples.length < 5000 && !S.stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
const samples = (f) => f.evaluate(() => { const S = window.__steady; if (S) S.stop = true; return S ? S.samples : []; });

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { check, shot, sleep } = t;
  const c = await oc.open(t);
  if (!c) return;
  try {
    // OS1. A reply's one line, then a call of the same reply: its words and time line stay where they are.
    await c.f.evaluate(watch, { kind: 'line', arg: LINE });
    const reply = 'msg_os_1';
    await c.play([{ type: 'text', delta: 'Reading the notes ', replyId: reply }, { wait: 150 }, { type: 'text', delta: 'file first.', replyId: reply },
      { wait: 700 }, { type: 'toolCall', id: 'os-read', name: 'read', input: { filePath: '/work/notes.txt' }, replyId: reply }, { wait: 300 },
      { type: 'toolResult', id: 'os-read', content: 'notes', isError: false }, { wait: 300 }], 'The notes are read.', 'A line before a call.');
    await c.ended('The notes are read.');
    await sleep(300);
    const lines = (await samples(c.f)).filter((s) => s.v && s.v.words);
    const written = lines.filter((s) => s.v.meta);
    const last = written[written.length - 1];
    const moved = written.filter((s) => JSON.stringify([s.v.words, s.v.meta]) !== JSON.stringify([last.v.words, last.v.meta]));
    const before = written.filter((s) => !s.v.calls), after = written.filter((s) => s.v.calls > 0);
    check(before.length > 0 && after.length > 0 && !moved.length && !last.v.remark && last.v.dot === 'none',
      "a reply's one line keeps its words and its time line where they are when a call of its reply comes after it, and stays a reply with no dot",
      { before: before.length, after: after.length, moved: moved.slice(0, 2), last: last && last.v });
    await t.page.mouse.move(2, 450);
    await shot('os1-line-before-call', { features: ['reply before a call'], part: oc.EDITOR,
      expect: `An OpenCode conversation: your message "A line before a call.", the reply "${LINE}" at the column's left edge with no dot, its time and the model in small grey type on the line under it, then a read row for notes.txt with its dot, then the reply "The notes are read."` });

    // OS2. A code block written line by line: its head and its first line stay as they come.
    await c.f.evaluate(watch, { kind: 'code' });
    const code = 'msg_os_2';
    const parts = ['Here it is:\n\n```js\n', `${CODE[0]}\n`, `${CODE[1]}\n`, `${CODE[2]}\n`, '```\n\nThat is the code.'];
    await c.play(parts.flatMap((p) => [{ type: 'text', delta: p, replyId: code }, { wait: 250 }]), null, 'Write a short block of code.');
    await c.ended('That is the code.');
    await sleep(300);
    const blocks = (await samples(c.f)).filter((s) => s.v && s.v.y !== null);
    const named = blocks.filter((s) => s.v.head);
    const two = blocks.filter((s) => s.v.lines >= 2);
    const lastBlock = blocks[blocks.length - 1];
    check(named.length > 0 && named.every((s) => s.v.head === 'JavaScript') && !!lastBlock && lastBlock.v.head === 'JavaScript',
      'a code block being written names its language in its head as soon as it has one, never Text, and keeps it once closed', { heads: [...new Set(blocks.map((s) => s.v.head))] });
    check(two.length > 0 && two.every((s) => s.v.y === lastBlock.v.y),
      'from its second line on, its first line of code stays where it is, as more lines come and when the block closes', { ys: [...new Set(two.map((s) => s.v.y))], last: lastBlock && lastBlock.v });

    // OS3. A Mermaid block at the end of a log longer than its view.
    await c.f.evaluate(watch, { kind: 'diagram' });
    const dia = 'msg_os_3';
    await c.play([{ type: 'text', delta: `${FILLER}\n\n\`\`\`mermaid\n${MERMAID}\n`, replyId: dia }, { wait: 200 }, { type: 'text', delta: '```\n\nThe diagram is drawn.', replyId: dia }, { wait: 200 }],
      null, 'Draw a diagram after a long list.');
    await c.ended('The diagram is drawn.', 30000);
    const drawn = await t.until(() => c.f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .code')].pop(); return b && b.dataset.diagram ? b.dataset.diagram : null; }), 20000);
    await sleep(1500);
    const shots = (await samples(c.f)).filter((s) => s.v && s.v.state);
    const heights = [];
    for (const s of shots) if (!heights.length || heights[heights.length - 1] !== s.v.height) heights.push(s.v.height);
    const waiting = shots.filter((s) => s.v.state === 'waiting');
    const codeHeight = waiting.length ? waiting[0].v.height : null;
    const finalDia = shots[shots.length - 1];
    check(!!drawn && heights.length <= 2 && waiting.every((s) => s.v.height === codeHeight),
      'a Mermaid block changes its height at most once, from its code to its picture, and keeps its code\'s height while its picture is drawn', { states: [...new Set(shots.map((s) => s.v.state))], heights });
    check(!!finalDia && finalDia.v.end !== null && finalDia.v.end <= 2, 'a log that was at its end is at its end once the picture is in', finalDia && finalDia.v);
    await t.page.mouse.move(2, 450);
    await shot('os3-diagram', { features: ['Mermaid diagram'], part: oc.EDITOR,
      expect: 'An OpenCode conversation scrolled to its end: the end of a list of notes, then a diagram of four boxes Start, Read, Write and Done joined top to bottom, in a box with Show source and Open diagram in editor at its top right, then nothing cut off under it above the message box.' });

    // OS4. A shell command that exited with a non-zero code.
    await c.play([{ type: 'toolCall', id: 'os-false', name: 'bash', input: { command: 'false', description: 'Run false' } }, { wait: 200 },
      { type: 'toolResult', id: 'os-false', content: 'nothing went right', isError: true, display: { title: 'false', kind: 'execute', exitCode: 2 } }], 'It failed.', 'Run a command that fails.');
    await c.ended('It failed.');
    const failed = await c.f.evaluate(() => {
      const r = [...document.querySelectorAll('#log .tool')].pop();
      const exit = r && r.querySelector('.tool-exit, .exit-code');
      const words = r ? r.textContent.replace(/\s+/g, ' ') : '';
      return r ? { error: r.classList.contains('state-error'), exit: /Exit code 2/.test(words), words: words.slice(0, 120), exitShown: !!exit } : null;
    });
    check(!!failed && failed.error && failed.exit, "a command that exited with code 2 is a failed call whose row says Exit code 2", failed);

    // OS5. A thought the engine says lasted 3 seconds keeps its time when the conversation is opened again.
    const think = 'msg_os_5';
    await c.play([{ type: 'reasoning', delta: 'Count the notes before answering.', replyId: think }, { wait: 200 },
      { type: 'reasoning', delta: '', durationMs: 3000, replyId: think }, { type: 'text', delta: 'There are three.', replyId: think }], null, 'How many notes are there?');
    await c.ended('There are three.');
    const label = () => c.f.evaluate(() => { const r = [...document.querySelectorAll('#log details.reasoning .label')].pop(); return r ? r.textContent : null; });
    const live = await label();
    await c.close();
    await t.call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', c.id);
    const back = await c.again();
    const reopened = back ? await t.until(async () => { const x = await label(); return x || null; }, 20000) : null;
    check(live === 'Thought for 3s' && reopened === 'Thought for 3s', 'a thinking row says how long the model thought, and still does when the conversation is opened again', { live, reopened });

    // OS6. Focus view on an OpenCode page: every text stays and the calls go; in a new conversation the grey line the
    //      host writes for /fork with nothing to fork yet stays too.
    if (back) {
      const TEXTS = ['Before the calls.', 'Between the calls.', 'After the calls.'];
      await c.play([{ type: 'text', delta: TEXTS[0] }, { type: 'toolCall', id: 'os-f1', name: 'read', input: { filePath: 'notes.txt' } }, { wait: 100 },
        { type: 'toolResult', id: 'os-f1', content: 'Some notes.', isError: false }, { type: 'text', delta: TEXTS[1] },
        { type: 'toolCall', id: 'os-f2', name: 'bash', input: { command: 'true', description: 'Run true' } }, { wait: 100 },
        { type: 'toolResult', id: 'os-f2', content: '', isError: false }], TEXTS[2], 'Read the notes, then run true.');
      await c.ended(TEXTS[2]);
      const read = (f) => f.evaluate((a) => {
        const seen = (e) => !!e && e.getClientRects().length > 0;
        const replies = [...document.querySelectorAll('#log .msg.reply')];
        const row = [...document.getElementById('log').children].filter((e) => e.textContent.includes(a.line)).pop() || null;
        return { on: document.body.classList.contains('focus-view'), texts: a.texts.map((x) => replies.some((r) => seen(r) && r.textContent.includes(x))),
          calls: [...document.querySelectorAll('#log .tool')].filter(seen).length, line: !!row && seen(row), out: !!row && row.classList.contains('focus-out') };
      }, { texts: TEXTS, line: NOTHING_TO_FORK });
      const focus = async (f, on) => { await f.click('#focusBtn'); return t.until(async () => { const x = await read(f); return x.on === on ? x : null; }, 10000); };
      const on = await focus(c.f, true);
      check(!!on && on.texts.every(Boolean) && on.calls === 0,
        'with Focus view on, an OpenCode turn keeps its three texts, the earlier two between calls too, and hides its calls', on);
      const off = await focus(c.f, false);
      check(!!off && off.calls >= 2 && off.texts.every(Boolean), 'with Focus view off again the calls show', off);
      const d = await oc.open(t);
      if (d) {
        try {
          /* /fork with words goes to the host as typed (page-extras.js typedPageCommand), which has nothing to fork in an
             empty conversation and says so in a grey line. */
          const sent = await d.f.evaluate(() => {
            const box = document.getElementById('input');
            box.value = '/fork go on from here';
            box.dispatchEvent(new Event('input', { bubbles: true }));
            document.getElementById('composer').requestSubmit();
            return box.value;
          });
          const lined = await t.until(async () => { const x = await read(d.f); return x.line ? x : null; }, 15000);
          const kept = lined ? await focus(d.f, true) : null;
          check(!!lined && !!kept && kept.line && !kept.out, 'with Focus view on, the grey line the host wrote into an OpenCode conversation stays', { sent, lined, kept });
          if (kept) await focus(d.f, false);
        } finally {
          await d.close();
        }
      }
    }
  } finally {
    await c.close();
  }
}

module.exports = { run };
