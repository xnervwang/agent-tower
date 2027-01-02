// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page's coloured code blocks, an edit's change in its row, links to the files a reply names, Focus view and
 * its key, the pinned prompt, folded thinking and a todo list, for test/vscode/chat/run.js after its other steps. With
 * the fake backend the demo turns of chat/test/vscode/fake-backend.js (page-*) play; with a real model it is asked for
 * the same things, and on OpenCode 2 also to keep a todo list with its todowrite tool. The pictures are taken in the
 * dark theme and again in the light one.
 */

const SP = require('./screen-px');

const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, real, line } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, real } = t;
  const v2 = real && t.line >= 2;
  const theme = (name) => call(`await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;`, name);
  const { setting, viaUi } = require('./window').helpers(call);
  const read = (key) => call('return vscode.workspace.getConfiguration("agentTower.chat").get(arg);', key);
  /* The pointer goes to the activity bar's edge before each picture, so that no button looks hovered. */
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, opts); };

  // G1. A conversation of its own, in one editor group across the window.
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  let chat = await frameWith(page, '#input', 30000);
  check(!!chat, 'a new chat page opens for the page checks');
  if (!chat) return;
  /* One screen pixel in page pixels, more than one in a zoomed-out window. */
  const PX = await SP.screenPx(chat);
  const idle = (ms = real ? 240000 : 30000) => until(() => chat.evaluate(() => document.body.dataset.status === 'idle' || null), ms);
  const users = () => chat.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  /* Sends `text` and waits until the turn it starts has ended, answering a permission request with Allow once. */
  const turn = async (text, ms) => {
    const before = await users();
    await chat.fill('#input', text);
    await chat.press('#input', 'Enter');
    await until(async () => ((await users()) > before ? true : null), 30000);
    const end = Date.now() + (ms || (real ? 240000 : 30000));
    for (;;) {
      const state = await chat.evaluate(() => ({ status: document.body.dataset.status, ask: !!document.querySelector('#log .permission:not(.settled) button[data-decision="allowOnce"]') }));
      if (state.ask) await chat.click('#log .permission:not(.settled) button[data-decision="allowOnce"]').catch(() => {});
      else if (state.status === 'idle') return true;
      if (Date.now() > end) return false;
      await sleep(400);
    }
  };
  /* Scrolls the log until your message number `n` (counting from 1) is at the top, which brings the turn after it into
     view. */
  const toUser = (n) => chat.evaluate((i) => { const u = document.querySelectorAll('#log .msg.user')[i - 1]; const l = document.getElementById('log');
    if (u) l.scrollTop += u.getBoundingClientRect().top - l.getBoundingClientRect().top - 8; }, n);

  // G2. Code blocks that name a language are coloured; one without stays plain.
  const codeTurn = real
    ? 'Reply with exactly two fenced code blocks and nothing else: a JavaScript function of about 15 lines in a ```js fence, then a short Python function in a ```python fence. Do not use any tools.'
    : 'Demo: page-code';
  const codeDone = await turn(codeTurn);
  const code = await chat.evaluate(() => {
    const blocks = [...document.querySelectorAll('#log .msg.reply pre code')];
    /* An OpenCode page colours a block in the kinds of a change's lines, as a Claude Code page does (span.cc-code-<kind>). */
    const of = (b) => ({ lang: (/language-(\w+)/.exec(b.className) || [])[1] || '', spans: b.querySelectorAll('[class^="cc-code-"]').length,
      hljs: b.querySelectorAll('[class*="hljs-"]').length,
      keyword: (() => { const k = b.querySelector('.cc-code-declaration'); return k ? getComputedStyle(k).color : ''; })(), plain: getComputedStyle(b).color });
    return blocks.map(of);
  });
  const coloured = code.filter((b) => b.lang && b.spans > 0 && !b.hljs && b.keyword && b.keyword !== b.plain);
  check(codeDone && coloured.some((b) => /^(js|javascript)$/.test(b.lang)) && coloured.some((b) => /^(python|py)$/.test(b.lang))
    && (real || code.some((b) => !b.lang && b.spans === 0)),
  'code blocks that name a language are highlighted, with keywords in their own colour; a block without a language stays plain', code);
  await toUser(1);
  await picture('g01-code-dark', { features: ['code highlighting'], part: EDITOR,
    expect: `The reply holds ${real ? 'a JavaScript and a Python code block' : 'a JavaScript code block and a Python one; a third block without a language follows below them, here or in the next picture'}. In the JavaScript and Python blocks, function, const and def are blue, return purple, strings orange, numbers pale green, comments green and not italic, and the names in function definitions pale yellow, all from the dark theme and readable on the block's dark background. Each block is a filled area with no frame line around it, as in Claude Code.` });

  /* For the next picture, scrolls the last code block up above the bar that floats over the log. */
  await chat.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply pre')].pop(); const l = document.getElementById('log');
    if (b) l.scrollTop += b.getBoundingClientRect().bottom - document.getElementById('bottom').getBoundingClientRect().top + 60; });
  await picture('g01b-code-rest-dark', { features: ['code highlighting'], part: EDITOR,
    expect: real ? 'The end of the reply with code: the Python block, its keywords, strings and numbers coloured from the dark theme like the JavaScript one above it.'
      : 'The end of the reply with code: the Python block coloured from the dark theme (def blue, return purple, the docstring orange), then the line "And its output, a block with no language:" and a last block "sum(2, 3) = 5" in plain grey-white text, no colours.' });

  // G3. An edit's row opens to its change as red and green lines; a long change is cut short and says how many lines
  // it leaves out.
  const editTurn = real
    ? 'Use your edit tool on the file notes.txt to replace the text "Some notes." with three lines: "Some notes.", "Line two." and "Line three.". Then reply "Edited." and nothing else.'
    : 'Demo: page-edit';
  const editDone = await turn(editTurn);
  const editRows = () => chat.evaluate(() => [...document.querySelectorAll('#log .tool:not(.subagent)')].filter((e) => e.querySelector('.tool-diff'))
    .map((e) => ({ name: e.querySelector('.tool-name').textContent, state: e.querySelector('.tool-state').textContent, open: e.classList.contains('open'),
      diff: !e.querySelector('.tool-diff').hidden, adds: e.querySelectorAll('.diff-row.d-add').length, dels: e.querySelectorAll('.diff-row.d-del').length,
      more: (e.querySelector('.diff-more') || {}).textContent || '', fold: (e.querySelector('.diff-foot > .diff-fold-more') || {}).textContent || '',
      inShown: !e.querySelector('.tool-in').hidden })));
  let rows = (await editRows()).filter((r) => r.diff);
  const edit = rows.find((r) => /edit/i.test(r.name));
  if (edit) {
    await chat.evaluate(() => { for (const e of document.querySelectorAll('#log .tool:not(.subagent)')) if (!e.querySelector('.tool-diff').hidden && !e.classList.contains('open')) e.querySelector('.tool-head').click(); });
    await sleep(400);
    rows = (await editRows()).filter((r) => r.diff);
  }
  const opened = rows.find((r) => /edit/i.test(r.name));
  check(editDone && !!opened && opened.open && opened.adds >= 1 && !opened.inShown && /^(\+\d+( \u2212\d+)?|\u2212\d+)$/.test(opened.state) && (real || opened.dels >= 1),
    "an edit's row shows +added and the removed after a minus sign, and opens to its change as red and green lines in place of its input", rows);
  if (!real) {
    const write = rows.find((r) => r.name === 'write');
    const patch = rows.find((r) => r.name === 'apply_patch');
    check(!!write && write.state === '+300' && write.adds === 6 && write.fold === '294 more lines' && !write.more && !!patch && patch.adds === 2,
      "a write's row counts its lines, shows the first 6 of a long one and says how many it leaves out; a patch's row shows its added lines", { write, patch });
    /* The patch changes README.md alone, which its row names: its box names no file again, and shows no bare "@@". */
    const patchBox = await chat.evaluate(() => {
      const e = [...document.querySelectorAll('#log .tool:not(.subagent)')].find((x) => (x.querySelector('.tool-name') || {}).textContent === 'apply_patch');
      const box = e && e.querySelector('.tool-diff');
      return box ? { files: [...box.querySelectorAll('.d-file')].map((r) => r.textContent), hunks: [...box.querySelectorAll('.d-hunk')].map((r) => r.textContent) } : null;
    });
    check(!!patchBox && patchBox.files.length === 0 && patchBox.hunks.every((t) => !/^@@\s*(@@\s*)?$/.test(t)),
      "the patch of one file its row names draws no row naming that file again and no bare @@ line", patchBox);
    /* The first turn's reply follows your message; in the edit turn the open boxes are followed by a call, and the
       last one by the reply. */
    /* A reply has no dot in the Claude Code panel's new look: its first line is measured, its words with its time
       before them, or in a narrow log its time on a line of its own above them. A call's dot is level with its name,
       under the line of times and figures written over the name: the panel's 24.25px is to a dot on the row's first
       line, so that line's height comes on top of it. */
    const gaps = await chat.evaluate(() => {
      const dot = (e) => e.getBoundingClientRect().top + (parseFloat(getComputedStyle(e, '::before').top) || 0) + 3.5;
      const box = (e) => e.querySelector('.tool-body').getBoundingClientRect().bottom;
      const words = (e) => { const m = e.querySelector(':scope > .meta'); const top = e.querySelector(':scope > .md').getBoundingClientRect().top;
        return m && m.getClientRects().length ? Math.min(top, m.getBoundingClientRect().top) : top; };
      const stamp = (e) => { const m = e.querySelector(':scope > .meta'); return m && m.getClientRects().length ? m.getBoundingClientRect().height : 0; };
      const name = (e) => { const n = e.querySelector(':scope > .tool-head .tool-name'); if (!n) return null; const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
      const u = document.querySelector('#log .msg.user'), first = u && u.nextElementSibling;
      const open = [...document.querySelectorAll('#log .tool.open:not(.has-prompt)')].filter((e) => !e.querySelector('.tool-diff').hidden);
      const a = open[0], b = a && a.nextElementSibling, z = open[open.length - 1], after = z && z.nextElementSibling;
      const call = !!b && b.matches('.tool.tl');
      return { userToWords: first && first.matches('.msg.reply.tl') ? words(first) - u.querySelector('.user-box').getBoundingClientRect().bottom : null,
        boxToCall: call ? dot(b) - box(a) - stamp(b) : null, callStamp: call ? stamp(b) : null, callToName: call && name(b) !== null ? dot(b) - name(b) : null,
        boxToWords: after && after.matches('.msg.reply.tl') ? words(after) - box(z) : null, replyDot: first ? getComputedStyle(first, '::before').display : null };
    });
    const near = (v, want, by = 1.5) => v !== null && Math.abs(v - want) <= by;
    check(near(gaps.userToWords, 18, 2) && SP.near(gaps.boxToCall, 24.25, PX) && SP.near(gaps.callToName, 0, PX) && near(gaps.boxToWords, 24.5, 2) && gaps.replyDot === 'none',
      "as in the Claude Code panel's new look, a reply's first line, without a dot, is 18px below your message's box and 24.5px below an open call's box (claude-box-foot.css); a call's dot is 24.25px below an open call's box, level with the call's name, with the time line written over the name between them", gaps);
  }
  const diffBtn = await chat.evaluate(() => document.querySelectorAll('#log .permission button.diff:not([hidden])').length);
  if (real) check(diffBtn >= 1, 'the answered permission request keeps its View diff button', diffBtn);
  await toUser(2);
  await picture('g02-edit-dark', { features: ['edit diff in the tool row'], part: EDITOR,
    expect: `An edit tool row opened under its time: the row reads the tool's name, the file and a green "+n" (and a red "−n", a minus sign, when lines were removed); the open box shows the changed lines, removed ones on a red background with "−", added ones on a green background with "+"${real ? ', with line numbers at the left' : ''}, no IN row.${real ? '' : ' Under it a write row ("+300") opened to its first six lines numbered 1 to 6 in grey, with no green background and no + before them, and under them, small and grey, "294 more lines" with a chevron down; the next picture shows the apply_patch row below.'}` });

  /* For the next picture, scrolls the end of the edit rows up above the floating bar. */
  await chat.evaluate(() => { const rows = [...document.querySelectorAll('#log .tool:not(.subagent)')].filter((e) => !e.querySelector('.tool-diff').hidden); const e = rows.pop(); const l = document.getElementById('log');
    if (e) l.scrollTop += e.getBoundingClientRect().bottom - document.getElementById('bottom').getBoundingClientRect().top + 60; });
  await picture('g02b-edit-rest-dark', { features: ['edit diff in the tool row'], part: EDITOR,
    expect: real ? 'The end of the edit row, opened to show its change: green added lines with line numbers, then its OUT row; the reply after it.'
      : 'The end of the write row, its sixth numbered line and under it, small and grey, "294 more lines" with a chevron down, then an apply_patch row ("+2") opened to the unchanged "# Demo project" and two green added lines, with no line naming README.md again and no "@@" line; the reply after them.' });

  // G4. Paths named in a reply, and the file name in a read row, become links that open the file at its line.
  const pathTurn = real
    ? 'Read the file src/sum.js with your read tool, then reply with one sentence that names it as `src/sum.js:1` in backticks and also names README.md. Nothing else.'
    : 'Demo: page-paths';
  const pathDone = await turn(pathTurn);
  const links = await until(async () => {
    const l = await chat.evaluate(() => ({ links: [...document.querySelectorAll('#log .msg.reply a.file-link')].map((a) => ({ path: a.dataset.path, line: a.dataset.line || '', text: a.textContent })),
      tools: [...document.querySelectorAll('#log .tool .tool-summary.file-link')].map((s) => s.dataset.path),
      web: [...document.querySelectorAll('#log .msg.reply a:not(.file-link)')].map((a) => a.getAttribute('href')) }));
    return l.links.some((x) => /src\/sum\.js$/.test(x.path) && x.line === '1') && l.links.some((x) => /README\.md$/.test(x.path)) && l.tools.some((p) => /sum\.js$/.test(p)) ? l : null;
  }, 15000);
  check(pathDone && !!links && (real || (!links.links.some((x) => /missing/.test(x.path)) && links.links.some((x) => x.path === 'notes.txt') && links.web.includes('https://example.com/README.md'))),
    "paths in a reply that are workspace files become links, missing files do not, and the read row's file is also a link", links
      || await chat.evaluate(() => document.getElementById('log').lastElementChild && document.getElementById('log').textContent.slice(-400)));
  if (links) {
    await chat.click('#log .msg.reply a.file-link[data-line="1"] >> nth=-1');
    const shown = await until(() => call(`const e = vscode.window.visibleTextEditors.find((x) => x.document.uri.fsPath.endsWith("sum.js"));
      return e ? { line: e.selection.active.line, column: e.viewColumn } : null;`), 15000);
    check(!!shown && shown.line === 0, 'a click on src/sum.js:1 opens it in an editor beside the chat, at line 1', shown);
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.endsWith("sum.js"));
      await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
    chat = await frameWith(page, '#input', 20000);
  }
  await toUser(3);
  await picture('g03-file-links-dark', { features: ['file links'], part: EDITOR,
    expect: `A read row whose file (src/sum.js) is drawn in the link colour, and a reply in which src/sum.js:1 (in a code span) and README.md are links as well${real ? '' : '; notes.txt is a link too, src/missing.js is plain text, and the https address is an ordinary link'}.` });

  // G5. The thinking row is folded: grey, "Thought for Ns" (or "Thought" when how long is not known), and opens to the
  //     reasoning on a click.
  if (!real) await turn('Demo: page-thinking');
  const thinking = await chat.evaluate(() => {
    const d = [...document.querySelectorAll('#log details.reasoning')].pop();
    return d ? { open: d.open, label: d.querySelector('summary .label').textContent, body: d.querySelector('.md').checkVisibility(), color: getComputedStyle(d).color,
      text: getComputedStyle(document.querySelector('#log .msg.reply .md')).color } : null;
  });
  if (thinking || !real) {
    check(!!thinking && !thinking.open && /^Thought( for \d+s)?$/.test(thinking.label) && !thinking.body && thinking.color !== thinking.text,
      'thinking is one grey "Thought for Ns" row once it ends, folded until clicked', thinking);
  } else {
    console.log('  note  the model gave no reasoning in this conversation, so the thinking row is not checked here');
  }
  const thinkShots = async (mode) => {
    if (!thinking) return;
    await chat.evaluate(() => { const d = [...document.querySelectorAll('#log details.reasoning')].pop(); d.open = false; const l = document.getElementById('log');
      l.scrollTop += d.getBoundingClientRect().top - l.getBoundingClientRect().top - 120; });
    await picture(`g04-thinking-closed-${mode}`, { features: ['thinking folded'], part: EDITOR,
      expect: `In the ${mode} theme, a reply's thinking is one row with its small grey time and the grey words "Thought for" and a number of seconds; the reasoning itself is not shown. The reply's text follows it.` });
    await chat.click('#log details.reasoning >> nth=-1 >> summary');
    const open = await chat.evaluate(() => { const d = [...document.querySelectorAll('#log details.reasoning')].pop(); return d.open && d.querySelector('.md').checkVisibility(); });
    if (mode === 'dark') check(open, 'a click on the thinking row opens it to the reasoning', open);
    await picture(`g04-thinking-open-${mode}`, { features: ['thinking opened'], part: EDITOR,
      expect: `In the ${mode} theme, the "Thought for …s" row is open: under it the model's reasoning in grey, slightly smaller text; the reply's text follows it in the normal colour.` });
  };
  await thinkShots('dark');

  // G6. A todowrite call is a list, open from the start: what is done ticked and struck through, what is under way in
  //     bold, what was dropped struck through and faded.
  let todos = null;
  if (!real || v2) {
    const todoTurn = real
      ? 'Use your todowrite tool to write a todo list of exactly three steps for adding a CSV export to a small app, with the first step in_progress and the other two pending. Do not do the steps and use no other tool. Then reply "Listed." and nothing else.'
      : 'Demo: page-todo';
    const todoDone = await turn(todoTurn);
    todos = await until(() => chat.evaluate(() => {
      const e = [...document.querySelectorAll('#log .tool')].reverse().find((x) => x.querySelector('.todo-list:not([hidden]) .todo'));
      return e ? { open: e.classList.contains('open'), name: e.querySelector('.tool-name').textContent, rows: [...e.querySelectorAll('.todo')].map((r) => ({ state: r.className.replace('todo todo-', ''), text: r.textContent,
        strike: getComputedStyle(r.querySelector('.todo-text')).textDecorationLine, weight: getComputedStyle(r.querySelector('.todo-text')).fontWeight })), inShown: !e.querySelector('.tool-in').hidden } : null;
    }), 15000);
    const states = todos ? todos.rows.map((r) => r.state) : [];
    check(todoDone && !!todos && todos.open && !todos.inShown && todos.name === 'todowrite' && (real ? todos.rows.length >= 3 && states.includes('in_progress')
      : states.join() === 'completed,in_progress,pending,cancelled' && todos.rows[0].strike === 'line-through' && Number(todos.rows[1].weight) >= 600 && todos.rows[3].strike !== 'line-through'),
    "a todowrite call shows its list open: done items struck through, the one under way in bold, dropped ones faded and not struck through", todos);
    await chat.evaluate(() => { const e = [...document.querySelectorAll('#log .tool')].reverse().find((x) => x.querySelector('.todo-list:not([hidden]) .todo')); const l = document.getElementById('log');
      if (e) l.scrollTop += e.getBoundingClientRect().top - l.getBoundingClientRect().top - 80; });
    await picture('g05-todo-dark', { features: ['todo list'], part: EDITOR,
      expect: `A todowrite row open to a list of ${real ? 'three or more items' : 'four items'}, one per line with an icon: ${real ? 'the item under way has a filled blue circle and bold text, the others an empty circle' : 'a green tick and grey struck-through text for "Read the exporter", a filled blue circle and bold text for "Write the CSV export", an empty circle for "Run the tests", and a faded "Ask about an Excel export", not struck through, with a crossed-circle icon'}. No IN or OUT box under the list.` });
  } else {
    console.log('  note  OpenCode 1 has no todowrite tool, so the todo list is checked on OpenCode 2 only');
  }

  // G7. Your message stays pinned at the top while its turn goes by; a click goes back to it. As in the Claude Code
  //     panel's new look, it is pinned once its box has scrolled up past where the pin stands, 10px below the top of
  //     the log, and the next message pushes the pin up rather than taking it away.
  if (!real) await turn('Demo: page-long');
  /* Scrolls the log to `y` and waits until the page has placed the pin for it: the page places it in the frame its
     scroll event asks for, and a frame asked for from a listener added after the page's own comes after that one. A
     wheel event first, as the user's own scroll, ends the hold a jump keeps on its row (chat.js holdAt()), which would
     otherwise scroll the log back to that row. */
  await chat.evaluate(() => {
    window.pinScroll = (y) => new Promise((done) => {
      const l = document.getElementById('log');
      l.dispatchEvent(new WheelEvent('wheel'));
      const before = l.scrollTop;
      const on = () => requestAnimationFrame(() => done(l.scrollTop));
      l.addEventListener('scroll', on, { once: true });
      l.scrollTop = y;
      if (l.scrollTop === before) { l.removeEventListener('scroll', on); done(before); }
    });
  });
  const pinState = () => chat.evaluate(() => {
    const p = document.getElementById('pinned');
    const lt = document.getElementById('log').getBoundingClientRect().top;
    const box = p.dataset.item ? document.querySelector(`#log [data-id="${p.dataset.item}"] .user-box`) : null;
    const paint = (x, words) => (x ? { fill: getComputedStyle(x).backgroundColor, bar: getComputedStyle(x).borderLeftColor, line: words ? getComputedStyle(words).lineHeight : '' } : null);
    const after = getComputedStyle(p, '::after');
    const r = p.getBoundingClientRect();
    /* Where the pin is cut off, from the top of the log: its clip-path's inset from its top, which moves with it. */
    const clip = /^inset\((-?[\d.]+)px/.exec(getComputedStyle(p).clipPath);
    return { shown: !p.hidden && p.getClientRects().length > 0, text: p.querySelector('.pinned-text').textContent, item: p.dataset.item || '',
      stands: parseFloat(getComputedStyle(p).top), top: r.top - lt, bottom: r.bottom - lt, cut: clip ? r.top - lt + Number(clip[1]) : null,
      paint: paint(p, p.querySelector('.pinned-text')), message: paint(box, box && box.querySelector('.bubble')),
      agent: document.body.dataset.agent || '', hc: document.body.classList.contains('vscode-high-contrast'),
      fade: { height: parseFloat(after.height), image: after.backgroundImage } };
  });
  /* Scrolls the log so that one of your messages is just above the top: the last one that has more than 160 px of reply
     after it and is far enough from the end for the log to scroll it out of sight. */
  const pastLast = () => chat.evaluate(async () => {
    const l = document.getElementById('log');
    const us = [...document.querySelectorAll('#log .msg.user')];
    const lt = l.getBoundingClientRect().top;
    const max = l.scrollHeight - l.clientHeight;
    for (let i = us.length - 1; i >= 0; i--) {
      const box = us[i].querySelector('.user-box').getBoundingClientRect();
      const next = us[i + 1] ? us[i + 1].getBoundingClientRect().top : l.scrollHeight + lt - l.scrollTop;
      const want = l.scrollTop + box.bottom - lt + 40;
      if (next - box.bottom > 160 && want <= max) { await window.pinScroll(want); return { index: i, text: us[i].querySelector('.bubble').textContent }; }
    }
    return null;
  });
  const past = await pastLast();
  const pinned = await pinState();
  check(!!past && pinned.shown && pinned.text === past.text, 'scrolled past your message, it stays pinned at the top of the log', { past, pinned });
  check(!!pinned.message && pinned.paint.fill === pinned.message.fill && pinned.paint.bar === pinned.message.bar && pinned.paint.line === pinned.message.line,
    'the pinned box has the same fill, bar and line height as the message it shows', pinned);
  check(pinned.stands === 10 && Math.abs(pinned.top - 10) <= 0.5 && pinned.cut === null, 'with its turn going on below it, the pin stands 10px below the top of the log, as the panel\'s sticky message does', pinned);
  /* On a Claude Code or OpenCode page the pinned box sits 10px under the log's top, as the Claude Code panel's sticky
     message does, with the page's background for 4px under it and then a fade over 14px; on a Codex page it sits 8px
     under the top. */
  if (pinned.shown) {
    const room = pinned.agent === 'Codex' ? 8 : 10;
    check(Math.abs(pinned.top - room) <= 0.5, `the pinned box is ${room}px under the top of the log`, pinned);
    if (pinned.agent !== 'Codex' && !pinned.hc) {
      check(Math.abs(pinned.fade.height - 18) <= 0.5 && /\b4px\b/.test(pinned.fade.image) && /transparent|rgba\(0, 0, 0, 0\)/.test(pinned.fade.image),
        'under the pinned box, 4px of the page\'s background and then a 14px fade, as under the Claude Code panel\'s', pinned.fade);
    }
  }
  await picture('g06-pinned-dark', { features: ['pinned prompt'], part: EDITOR,
    expect: 'At the top of the conversation, over its rows, a box holds your message, which has scrolled out of view. It looks like your messages: the same blue bar down its left edge, the same plainly blue fill and its small time before the text. Its reply is visible below, and at the bottom it runs on behind the message box, which floats over it: the reply\'s rows fade out over a short strip just above the box, and none show beside or below the box.' });
  if (pinned.shown) {
    await chat.click('#pinned');
    /* The jump holds its row for about a second; the reading is done once the box stays at the pin's place. The click
       moves the log at once, but the page places the pin in an animation frame that its scroll handler requests, so
       each reading waits two frames: a callback asked for now runs before the page's own in that frame, and one asked
       for from inside it runs after. */
    const back = await until(() => chat.evaluate(({ id, px }) => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const m = document.querySelector(`#log [data-id="${id}"]`); const l = document.getElementById('log');
      if (!m) { done(null); return; }
      const lt = l.getBoundingClientRect().top;
      const r = { offset: Math.round(m.getBoundingClientRect().top - lt), box: m.querySelector('.user-box').getBoundingClientRect().top - lt, pinned: !document.getElementById('pinned').hidden };
      done(r.box >= 9.95 && r.box - 10 <= Math.max(1, px) + 0.05 ? r : null);
    }))), { id: pinned.item, px: PX }), 5000, 100);
    check(!!back && Math.abs(back.offset) <= 40 && !back.pinned, 'a click on the pinned message scrolls back to it, and the pin goes', back);
    /* A zoomed window scrolls by whole screen pixels: the box lands no higher than the pin's place and within a screen
       pixel under it. */
    check(!!back && back.box >= 9.95 && back.box - 10 <= Math.max(1, PX) + 0.05,
      'it lands where the pin stood, no higher, as the panel\'s Previous Prompt leaves a message at the top of its turn, so it is not pinned over itself', back);
  }
  /* Your message one pixel short of where the pin stands is not pinned; one pixel past it, it is, its box still in
     sight under the pin and its turn's rows under it. A zoomed-out window scrolls by whole screen pixels, so the box
     lands within one screen pixel of the place asked for, still on that side of the pin. */
  const atPin = (dy) => chat.evaluate(async (dy) => {
    const l = document.getElementById('log');
    const us = [...document.querySelectorAll('#log .msg.user')];
    const lt = l.getBoundingClientRect().top;
    for (let i = us.length - 1; i >= 0; i--) {
      const box = us[i].querySelector('.user-box').getBoundingClientRect();
      const next = us[i + 1] ? us[i + 1].getBoundingClientRect().top : l.scrollHeight + lt - l.scrollTop;
      const want = l.scrollTop + box.top - lt - 10 + dy;
      if (next - box.bottom > 160 && box.height < 60 && want >= 0 && want <= l.scrollHeight - l.clientHeight) {
        await window.pinScroll(want);
        return { index: i, id: us[i].dataset.id, top: us[i].querySelector('.user-box').getBoundingClientRect().top - lt };
      }
    }
    return null;
  }, dy);
  const short = await atPin(-1);
  const notYet = await pinState();
  check(!!short && SP.near(short.top, 11, PX) && short.top > 10 && !notYet.shown, 'your message a pixel short of where the pin stands is not pinned', { short, notYet });
  const over = await atPin(1);
  const pinnedOver = await pinState();
  check(!!over && SP.near(over.top, 9, PX) && over.top < 10 && pinnedOver.shown && pinnedOver.item === over.id && Math.abs(pinnedOver.top - 10) <= 0.5,
    'a pixel past it, the message is pinned at once, its box still in sight under the pin', { over, pinnedOver });
  /* The next message 50 px from the top: the one before it stays pinned, pushed up so that its bottom keeps 24px above
     the next message's box, cut off at the top of the log. */
  const close = await chat.evaluate(async () => {
    const l = document.getElementById('log');
    const us = [...document.querySelectorAll('#log .msg.user')];
    const lt = l.getBoundingClientRect().top;
    for (let i = us.length - 1; i >= 1; i--) {
      const prev = us[i - 1].querySelector('.user-box').getBoundingClientRect();
      const top = us[i].querySelector('.user-box').getBoundingClientRect().top;
      const want = l.scrollTop + top - lt - 50;
      if (top - prev.bottom > 60 && want >= 0 && want <= l.scrollHeight - l.clientHeight) {
        await window.pinScroll(want);
        return { index: i, prev: us[i - 1].dataset.id, next: us[i].querySelector('.user-box').getBoundingClientRect().top - lt };
      }
    }
    return null;
  });
  const pushed = await pinState();
  check(!!close && pushed.shown && pushed.item === close.prev && Math.abs(pushed.bottom - (close.next - 24)) <= 0.5 && pushed.top < 10 && Math.abs(pushed.cut) <= 0.5,
    'the message before one 50 px from the top stays pinned, pushed up 24px clear of it and cut off at the top of the log', { close, pushed });
  await picture('g06d-pinned-pushed-dark', { features: ['pinned prompt pushed up'], part: EDITOR,
    expect: 'At the top of the conversation the pinned copy of your earlier message is partly pushed up out of view: only its lower part shows, cut off cleanly at the top edge of the conversation, with nothing of it over the tab\'s header above. In the short gap below it the end of that earlier turn may show (a reply\'s small buttons), then your next message\'s box comes up, whole and unpinned, perhaps with the focus ring of the click on the pin before. No row shows between the top of the conversation and the pinned copy.' });
  /* The last line of a turn 10 px under the pin, the next message below it: the message stays pinned, no higher than
     where it stands and no lower than 24px over the next message's box. */
  const placeTurnEnd = (below) => chat.evaluate(async (below) => {
    const l = document.getElementById('log');
    const p = document.getElementById('pinned');
    const wasHidden = p.hidden;
    p.hidden = false;
    const pinBottom = p.offsetHeight + parseFloat(getComputedStyle(p).top);
    p.hidden = wasHidden;
    const us = [...document.querySelectorAll('#log .msg.user')];
    for (let i = us.length - 1; i >= 1; i--) {
      let last = null;
      for (let n = us[i - 1].nextElementSibling; n && n !== us[i]; n = n.nextElementSibling) if (n.getClientRects().length) last = n;
      if (!last) continue;
      const lt = l.getBoundingClientRect().top;
      const prev = us[i - 1].querySelector('.user-box').getBoundingClientRect();
      const end = last.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(last).paddingBottom) || 0);
      const want = l.scrollTop + (end - lt) - pinBottom - below;
      if (end - prev.bottom > pinBottom + below + 20 && want >= 0 && want <= l.scrollHeight - l.clientHeight) {
        await window.pinScroll(want);
        return { index: i - 1, id: us[i - 1].dataset.id, gap: Math.round(us[i].getBoundingClientRect().top - end), pinBottom,
          next: us[i].querySelector('.user-box').getBoundingClientRect().top - l.getBoundingClientRect().top };
      }
    }
    return null;
  }, below);
  const tailOnly = await placeTurnEnd(10);
  const onTail = await pinState();
  check(!!tailOnly && onTail.shown && onTail.item === tailOnly.id && onTail.top <= 10.5 && onTail.bottom <= tailOnly.next - 24 + 0.5,
    'with only the last line of its turn under the pin, the message stays pinned', { tailOnly, onTail });
  const aLine = await placeTurnEnd(40);
  const onLine = await pinState();
  check(!!aLine && onLine.shown && onLine.item === aLine.id, 'with a whole line of its turn under the pin, the message is pinned', { aLine, onLine });
  await setting('agentTower.chat.pinPrompt', false);
  await until(async () => (await read('pinPrompt')) === false || null, 5000);
  await sleep(400);
  await pastLast();
  await sleep(400);
  const unpinned = await pinState();
  check(!unpinned.shown, 'with agentTower.chat.pinPrompt off, nothing is pinned', unpinned);
  await setting('agentTower.chat.pinPrompt', true);

  // G7b. agentTower.chat.userMessageColor colours the words of your messages at once, and reset they have the theme's
  //      text colour again.
  const ownColor = () => chat.evaluate(() => { const b = document.querySelector('#log .msg.user:not(.supervisor):not(.peer) .bubble'); return b ? getComputedStyle(b).color : ''; });
  const plainColor = await ownColor();
  await setting('agentTower.chat.userMessageColor', 'rgb(144, 238, 144)');
  const green = await until(async () => ((await ownColor()) === 'rgb(144, 238, 144)' ? true : null), 5000);
  await setting('agentTower.chat.userMessageColor', undefined);
  const plainAgain = await until(async () => ((await ownColor()) === plainColor ? true : null), 5000);
  check(!!plainColor && !!green && !!plainAgain, "agentTower.chat.userMessageColor colours the words of your messages, and reset they have the theme's text colour again", { plainColor, now: await ownColor() });

  // G7c. A message longer than agentTower.chat.foldedMessageLines lines (8 by default) folds behind Show more; one no
  //      longer is shown whole. The pinned copy shows as many lines.
  const LONG = [real ? 'Reply with a paragraph of about 200 words on any subject. Do not use any tools.' : 'Demo: page-long', ...Array.from({ length: 13 }, (_, i) => `Line ${i + 2} of a long message.`)].join('\n');
  /* First a message of exactly eight lines, which is shown whole whatever its time makes of its first line's height. */
  const EIGHT = [real ? 'Reply with one short sentence. Do not use any tools.' : 'Demo: page-long', ...Array.from({ length: 7 }, (_, i) => `Line ${i + 2} of an eight-line message.`)].join('\n');
  check(await turn(EIGHT), 'an eight-line message is sent and answered');
  const longDone = await turn(LONG);
  check(longDone, 'a fourteen-line message is sent and answered');
  const folds = () => chat.evaluate(() => [...document.querySelectorAll('#log .msg.user')].map((u) => {
    const c = u.querySelector('.fold-clip'), b = u.querySelector('.bubble'), more = u.querySelector('.fold-more'), less = u.querySelector('.fold-less');
    return { lines: b.textContent.split('\n').length, line: parseFloat(getComputedStyle(b).lineHeight), height: Math.round(c.getBoundingClientRect().height * 10) / 10,
      meta: u.querySelector('.meta').getBoundingClientRect().height,
      full: c.scrollHeight, folded: c.classList.contains('folded'), more: !more.hidden, moreShown: more.hidden ? 0 : Number(getComputedStyle(more).opacity), less: !less.hidden };
  }));
  const lastUser = () => chat.locator('#log .msg.user').last();
  let f = await folds();
  let long = f[f.length - 1];
  check(!!long && long.lines === 14 && long.folded && long.more && !long.less && Math.abs(long.height - 8 * long.line) <= 1 && long.full > long.height,
    'a fourteen-line message folds to eight lines with Show more and no Show less', long);
  check(!!long && long.meta >= long.line - 1 && long.meta <= long.line + 3, "a message has its time in front of its first line, as high as that line", long);
  check(f.slice(0, -1).every((u) => u.lines <= 8 && !u.folded && !u.more && !u.less && u.height >= u.full - 1),
    'a message of eight lines or fewer is shown whole, with neither Show more nor Show less', f.slice(0, -1));
  const eight = f[f.length - 2];
  check(!!eight && eight.lines === 8 && !eight.folded && !eight.more && eight.full >= 8 * eight.line - 1 && eight.full <= 8.5 * eight.line,
    'one of exactly eight lines among them, its first line as tall as its time makes it', eight);
  /* On a Claude Code or OpenCode page, as the Claude Code panel's new look draws its fold: the last 1.2em fading out,
     Show more over the right end of that faded line, taking no row of its own: 3px out into the box's room inside its
     1px edge at the right and 4px at the bottom (11px and 7px), so 9px and 4px from the box's outer edge, a line and
     1.5px high, its top 2.5px under a line over the words' foot. */
  const foot = await chat.evaluate(() => {
    const u = [...document.querySelectorAll('#log .msg.user')].pop();
    const c = u.querySelector('.fold-clip'), m = u.querySelector('.fold-more'), b = u.querySelector('.user-box');
    const cr = c.getBoundingClientRect(), mr = m.getBoundingClientRect(), br = b.getBoundingClientRect(), cs = getComputedStyle(c);
    const r = (v) => Math.round(v * 10) / 10;
    return { agent: document.body.dataset.agent, under: r(mr.top - cr.bottom), right: r(br.right - mr.right), bottom: r(br.bottom - mr.bottom), height: r(mr.height),
      line: parseFloat(getComputedStyle(u.querySelector('.bubble')).lineHeight), mask: cs.maskImage || cs.webkitMaskImage || '' };
  });
  check(foot.agent === 'Codex' || (SP.near(foot.under, 2.5 - foot.line, PX) && SP.near(foot.right, 9, PX) && SP.near(foot.bottom, 4, PX) && SP.near(foot.height, foot.line + 1.5, PX)
    && /calc\(100% - (1\.2em|15\.6px)\)/.test(foot.mask)),
  'the folded message fades out over its last 1.2em and Show more is over the right end of that line, taking no row of its own', foot);
  await lastUser().scrollIntoViewIfNeeded();
  await page.mouse.move(2, 450);
  await sleep(200);
  check(((await folds()).pop() || {}).moreShown === 1, 'Show more is in sight at the bottom right of the folded message with the pointer away from it');
  await lastUser().locator('.user-box').hover();
  await sleep(300);
  check(((await folds()).pop() || {}).moreShown === 1, 'and with the pointer on the message');
  await shot('g06c-folded-dark', { features: ['long messages'], part: EDITOR,
    expect: 'Your last message, a box with a blue bar and fill, shows its first eight lines (its first line, then "Line 2 of a long message." to "Line 8 of a long message."), the last of them fading out at the bottom of the box, and a small rounded "Show more" button at its bottom right in light text on a dark grey, or dark text on a light grey. No line after "Line 8" is visible in it.' });
  await lastUser().locator('.fold-more').click();
  await sleep(300);
  long = (await folds()).pop();
  check(!!long && !long.folded && !long.more && long.less && long.height >= long.full - 1, 'Show more opens the whole message and Show less shows at its end', long);
  await lastUser().locator('.fold-less').click();
  await sleep(300);
  long = (await folds()).pop();
  check(!!long && long.folded && !long.less && Math.abs(long.height - 8 * long.line) <= 1, 'Show less folds it to eight lines again', long);
  await setting('agentTower.chat.foldedMessageLines', 3);
  const at3 = await until(async () => { const l = (await folds()).pop(); return l && Math.abs(l.height - 3 * l.line) <= 1 ? l : null; }, 5000);
  check(!!at3 && at3.folded && at3.more, 'with agentTower.chat.foldedMessageLines 3 the message folds to three lines at once', at3 || (await folds()).pop());
  await setting('agentTower.chat.foldedMessageLines', 20);
  const at20 = await until(async () => { const l = (await folds()).pop(); return l && !l.folded ? l : null; }, 5000);
  check(!!at20 && !at20.more && at20.height >= at20.full - 1, 'and at 20, longer than the message, it is shown whole with no Show more', at20 || (await folds()).pop());
  await setting('agentTower.chat.foldedMessageLines', undefined);
  await until(async () => { const l = (await folds()).pop(); return l && l.folded ? l : null; }, 5000);
  await pastLast();
  await sleep(400);
  /* The pin shows two lines, as the Claude Code panel's does; its arrow opens it to the fold's eight. */
  const pinOf = () => chat.evaluate(() => { const p = document.getElementById('pinned'), t = p.querySelector('.pinned-text'), m = p.querySelector('.pin-more');
    return { shown: !p.hidden, open: p.classList.contains('open'), arrow: !!m && !m.hidden, lines: t.textContent.split('\n').length, height: t.getBoundingClientRect().height,
      line: parseFloat(getComputedStyle(t).lineHeight) }; });
  const pinLong = await pinOf();
  check(pinLong.shown && !pinLong.open && pinLong.arrow && pinLong.lines === 14 && Math.abs(pinLong.height - 2 * pinLong.line) <= 1,
    'the pinned copy of the long message shows two lines of it, with an arrow to open it', pinLong);
  await chat.click('#pinned .pin-more');
  const pinOpened = await until(async () => { const p = await pinOf(); return p.open ? p : null; }, 3000) || await pinOf();
  check(pinOpened.open && Math.abs(pinOpened.height - 8 * pinOpened.line) <= 1, 'the arrow opens the pinned copy to eight lines of it', pinOpened);
  await chat.click('#pinned .pin-more');
  const pinClosed = await until(async () => { const p = await pinOf(); return !p.open ? p : null; }, 3000) || await pinOf();
  check(!pinClosed.open && Math.abs(pinClosed.height - 2 * pinClosed.line) <= 1, 'and again it closes it to two', pinClosed);

  // G7d. A folded message hides its runs of blank lines, though they still count toward its lines, and a message whose
  //      words all show once they are hidden does not fade out; opened, it shows them again. A Codex page keeps them as
  //      typed. The setting is 3 here, so that a message of five lines folds.
  await setting('agentTower.chat.foldedMessageLines', 3);
  const BLANKS = [real ? 'Reply with one short sentence. Do not use any tools.' : 'Demo: page-long', '', '', '', 'The last line, after three blank ones.'].join('\n');
  check(await turn(BLANKS), 'a message with three blank lines is sent and answered');
  const blanks = () => chat.evaluate(() => {
    const u = [...document.querySelectorAll('#log .msg.user')].pop();
    const c = u.querySelector('.fold-clip'), b = u.querySelector('.bubble'), cs = getComputedStyle(c);
    const runs = [...b.querySelectorAll('[data-empty-lines]')];
    return { agent: document.body.dataset.agent, folded: c.classList.contains('folded'), allShown: c.classList.contains('all-shown'),
      more: !u.querySelector('.fold-more').hidden, less: !u.querySelector('.fold-less').hidden, runs: runs.length,
      hidden: runs.filter((r) => getComputedStyle(r).display === 'none').length, line: parseFloat(getComputedStyle(b).lineHeight),
      height: c.getBoundingClientRect().height, mask: cs.maskImage || cs.webkitMaskImage || '', lines: b.textContent.split('\n').length };
  });
  const bf = await blanks();
  if (bf.agent === 'Codex') check(bf.runs === 0 && bf.lines === 5, 'a Codex page keeps the blank lines of your message as typed', bf);
  else {
    check(bf.runs === 1 && bf.hidden === 1 && bf.folded && bf.allShown && bf.more && /^(none)?$/.test(bf.mask) && bf.height < 2.6 * bf.line,
      'a message of two lines with three blank lines between them folds as in the Claude Code panel: the blank lines hidden, both lines shown whole and no fade', bf);
    await chat.locator('#log .msg.user').last().locator('.fold-more').click();
    const bo = await until(async () => { const x = await blanks(); return !x.folded ? x : null; }, 3000) || await blanks();
    check(!bo.folded && bo.less && bo.hidden === 0 && bo.height >= 5 * bo.line - 1, 'Show more brings its blank lines back', bo);
  }
  await setting('agentTower.chat.foldedMessageLines', undefined);

  // G8. Focus view: Ctrl+Alt+F in the chat tab, and the button under the message box, show your messages and every
  //     reply, the steps between two of them, thoughts among calls, folded into one line (media/focus-folds.js), and
  //     the conversation's latest todo list, out of its fold, as a Claude Code page keeps its TodoWrite.
  const todoLists = !real || v2 ? 1 : 0;
  const focusOf = () => chat.evaluate(() => {
    const seen = (e) => !!e && e.getClientRects().length > 0;
    const b = document.getElementById('focusBtn');
    const listed = (e) => !!e.querySelector('.todo-list:not([hidden]) .todo');
    const tools = [...document.querySelectorAll('#log .tool')].filter(seen);
    return { on: document.body.classList.contains('focus-view'), button: seen(b), pressed: b.getAttribute('aria-pressed'),
      users: [...document.querySelectorAll('#log .msg.user')].filter(seen).length, allUsers: document.querySelectorAll('#log .msg.user').length,
      tools: tools.filter((e) => !listed(e)).length, todos: tools.filter(listed).length, thinking: [...document.querySelectorAll('#log details.reasoning')].filter(seen).length,
      folds: [...document.querySelectorAll('#log .focus-line')].filter(seen).length,
      replies: [...document.querySelectorAll('#log .msg.reply')].filter(seen).length,
      early: [...document.querySelectorAll('#log .msg.reply')].filter((r) => /Making a list of the steps first/.test(r.textContent)).map(seen) };
  });
  const before = await focusOf();
  const setBefore = await read('focusView');
  await chat.click('#input');
  await viaUi('agentTower.chat.toggleFocusView', () => page.keyboard.press('Control+Alt+KeyF'));
  const on = await until(async () => { const f = await focusOf(); return f.on ? f : null; }, 10000);
  const set = await read('focusView');
  check(!!on && set === setBefore && on.users === on.allUsers && on.tools === 0 && on.todos === todoLists && on.thinking === 0 && on.folds >= 1 && on.replies >= 1 && on.pressed === 'true'
    && (real || (before.early.join() === 'true' && on.early.join() === 'true')),
  'Ctrl+Alt+F in the chat tab turns Focus view on in this conversation, leaving agentTower.chat.focusView as it was, which keeps your messages and every reply, a turn\'s earlier reply too, and the latest todo list, and folds the steps between them, thoughts with words among the calls, into one row each', { before, on, set, setBefore, todoLists });
  await toUser(3);
  await picture('g07-focus-view-dark', { features: ['focus view'], part: EDITOR,
    expect: `Focus view is on: the conversation shows your messages (boxes with a bar down the left) and every reply row, each with its time (the last of a turn followed by the turn's figures, if any), a reply written between two calls too; each run of a turn's steps between two replies, its thoughts among its calls, has one folded row in their place, a dot then what the calls did in the Claude Code panel's words (such as "Read a file" or "Edited 3 files +306 −1") or "Thought for Ns" for thinking alone, and a chevron pointing right; no thinking row of its own and no open tool rows${todoLists ? ', but for the todo list row, open to its items, under the reply its turn began with' : ''}. The Focus view button under the message box shows as pressed; its icon is a line with two arrows pointing at it. A message of yours may be pinned over the top row.` });
  await chat.click('#focusBtn');
  await chat.hover('#log').catch(() => {});
  const off = await until(async () => { const f = await focusOf(); return !f.on ? f : null; }, 10000);
  check(!!off && off.tools === before.tools && off.pressed === 'false' && (await read('focusView')) === setBefore, 'the Focus button under the message box turns it off again, the setting still as it was', off);
  /* The setting is how a new conversation starts: this one, turned here, keeps its own. The colour of your messages,
     changed after it, comes to the page after anything sent for the setting, so once it shows the page has had that. */
  await setting('agentTower.chat.focusView', true);
  await setting('agentTower.chat.userMessageColor', '#405060');
  const keptOff = await until(async () => ((await chat.evaluate(() => document.body.style.getPropertyValue('--own-text').trim())) === '#405060' ? focusOf() : null), 10000);
  await setting('agentTower.chat.focusView', undefined);
  await setting('agentTower.chat.userMessageColor', undefined);
  check(!!keptOff && !keptOff.on && keptOff.pressed === 'false', 'agentTower.chat.focusView set to true leaves this conversation, whose Focus view was turned here, as it is', keptOff);

  // G8b. In any width the time of each reply takes a line of its own over its text (chat.js, on every page, and on a
  //      Codex page media/codex-timeline.js), so that the text keeps one left edge; your message's time stays at the
  //      start of its first line (chat/media/chat.css).
  const metaOf = () => chat.evaluate(() => { const r = document.querySelector('#log .msg.reply:not(.remark) .meta'); const u = document.querySelector('#log .msg.user .meta');
    const md = r && r.parentElement.querySelector(':scope > .md'); const l = document.getElementById('log');
    const own = !!(r && md && r.getBoundingClientRect().bottom <= md.getBoundingClientRect().top + 1);
    return { width: l.clientWidth, reply: r && getComputedStyle(r).float, over: own, user: u && getComputedStyle(u).float }; });
  const wide = await metaOf();
  await call(`const d = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, "README.md"));
    await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Beside, preview: false }); return true;`);
  chat = await frameWith(page, '#input', 20000);
  const narrow = chat ? await until(async () => { const m = await metaOf(); return m.width <= 600 && m.reply === 'none' ? m : null; }, 10000) : null;
  check(wide.reply === 'none' && wide.over && wide.user === 'left' && !!narrow && narrow.over && narrow.user === 'left',
    "in a wide log and with an editor beside the chat, a reply's time takes a line of its own over its text and your message's time stays before its words", { wide, narrow });
  if (chat) {
    await toUser(3);
    await picture('g08-narrow-dark', { features: ['narrow log'], part: EDITOR,
      expect: 'The chat on the left half of the editor area, a text editor on the right. In the chat, the time of each of your messages stands at the start of its first line, its words wrapping under it, as in the pinned copy; the time (and figures) of each reply row sit on a line of their own over the text, so every line of a reply starts at the same left edge; no text squeezed into a narrow column beside a time.' });
  }
  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.fsPath.endsWith("README.md"));
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
  chat = await frameWith(page, '#input', 20000);

  // G9. The same pictures in the light theme.
  await theme(LIGHT);
  await sleep(1500);
  chat = await frameWith(page, '#input', 20000);
  if (chat) {
    await toUser(1);
    const blocks = await until(() => chat.evaluate(() => {
      const pre = document.querySelector('#log .md pre');
      return pre && document.body.classList.contains('vscode-light') ? { block: getComputedStyle(pre).backgroundColor, page: getComputedStyle(document.body).backgroundColor } : null;
    }), 10000);
    check(!!blocks && blocks.block !== blocks.page, "in the light theme a code block's fill stands out from the page's: in a tab a faint grey on the editor's white, as the call boxes are", blocks);
    await picture('g01-code-light', { features: ['code highlighting'], part: EDITOR,
      expect: 'The light theme. The code blocks of the first reply stand out from the white page on a faint grey fill with a thin frame, and use the theme\'s colours: function, const and def blue, return purple, strings dark red, numbers dark green, comments green and not italic, the names in function definitions brown, all readable.' });
    await toUser(2);
    await picture('g02-edit-light', { features: ['edit diff in the tool row'], part: EDITOR,
      expect: 'The light theme. The edit row is open and shows its change: removed lines on a pale red background with "−", added ones on a pale green background with "+", readable dark text; its row shows a green "+n" and a red "-n".' });
    await thinkShots('light');
    if (todos) {
      await chat.evaluate(() => { const e = [...document.querySelectorAll('#log .tool')].reverse().find((x) => x.querySelector('.todo-list:not([hidden]) .todo')); const l = document.getElementById('log');
        if (e) l.scrollTop += e.getBoundingClientRect().top - l.getBoundingClientRect().top - 80; });
      await picture('g05-todo-light', { features: ['todo list'], part: EDITOR,
        expect: 'The light theme. The todowrite row is open and shows its list: each item with its icon, the one under way in bold with a filled blue circle, done ones ticked in green and struck through in grey, dropped ones struck through and faded; all readable.' });
    }
  }
  await theme(DARK);
  await sleep(800);
}

module.exports = { run };
