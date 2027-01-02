// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The status line of a turn that OpenCode is about to retry, for test/vscode/chat/run.js, which runs it after its other
 * steps. Only the fake backend runs it: a real provider is not made to fail on purpose. Its turn reports attempt 2 with
 * a wait and an overloaded server, clears it when the attempt starts, then replies; meanwhile the working line says
 * "Server overloaded" in place of the turn's word, as the Claude Code panel's new look shows that reason on its spinner
 * row, and has a note under it with the wait and the attempt, but not the error's own words. The next turns' retries
 * follow errors that name no such reason, a rate limit and a token that expired: the working line keeps the turn's
 * word, and the note ends with the error's words, as OpenCode's TUI shows a retry. Then the failed turns, drawn as the Claude Code panel's new look draws them: a
 * turn the provider fails is a row with a red dot, its time, its first words in red, Copy and Switch model, and no
 * figures (Switch model opens the model list with no focus ring on its highlighted row until a key moves it, even
 * though the message was just sent with Enter); one whose program quits is a red box over the log with Details, Show
 * logs and ×, gone with the next message. Last, a click on the log's empty room gives the log the focus, as the Claude
 * Code panel's list of messages takes it, a letter typed then going to the message box; one on a reply's words does not
 * put the focus in the box.
 */

/* t: { page, call, check, shot, until, sleep, frameWith, real } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, real } = t;
  if (real) return;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  const chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the retry')) return;
  await chat.fill('#input', 'Retry once, then reply with only the word ready.');
  await chat.press('#input', 'Enter');
  /* Where the line is: in the log after the rows, over the queue, starting at the left of your message. */
  const status = () => chat.evaluate(() => {
    const s = document.getElementById('status');
    if (!s || s.hidden) return null;
    const mine = [...document.querySelectorAll('#log .msg.user')].pop();
    const q = document.getElementById('queued');
    const note = s.querySelector(':scope > .st-note');
    const word = s.querySelector('.st-word');
    return { cls: s.className, text: s.textContent, note: note ? note.textContent : '', word: word ? word.textContent : '', retry: s.dataset.retry || '',
      inLog: s.parentElement === document.getElementById('log'), beforeQueue: s.nextElementSibling === q,
      left: Math.round(s.getBoundingClientRect().left), mineLeft: mine ? Math.round(mine.getBoundingClientRect().left) : null,
      below: !!mine && s.getBoundingClientRect().top >= mine.getBoundingClientRect().bottom };
  });
  const retrying = await until(async () => { const s = await status(); return s && s.note ? s : null; }, 15000, 100);
  check(!!retrying && retrying.cls === 'working' && retrying.word === 'Server overloaded' && retrying.retry === 'quiet'
    && /^Retrying in \d+s · attempt 2$/.test(retrying.note) && !/Overloaded \(fake backend\)/.test(retrying.text),
    'while OpenCode waits to retry a call the server is overloaded for, the working line says Server overloaded in place of its word and the note under it gives the seconds left and the attempt', retrying);
  check(!!retrying && retrying.inLog && retrying.beforeQueue && retrying.below && retrying.left === retrying.mineLeft,
    'the status line is in the log, under your message and at its left, over the queue', retrying);
  if (retrying) {
    await page.mouse.move(2, 450);
    await shot('r1-retrying', { features: ['retry notice'],
      expect: 'In the log, right under the user message, the working line: three dots standing still and "Server overloaded", with no time after it; on the line under it, in smaller grey figures starting under those words, "Retrying in Ns · attempt 2". No error words about the server being overloaded, no reply yet.',
      part: '#workbench\\.parts\\.editor', settle: 0 });
  }
  /* "ready" is in the message too, so the reply is the second one. */
  const replied = await until(() => chat.evaluate(() => (document.querySelector('#log').textContent.split('ready').length > 2 ? true : null)), 20000);
  const after = await until(async () => { const s = await status(); return !s || !s.note ? (s || 'hidden') : null; }, 5000, 100);
  check(!!replied && !!after, 'once the attempt starts, the notice disappears and the reply arrives', { replied: !!replied, after });

  /* Whether a computed colour is a red: its red well above its green and blue. A colour mixed in CSS comes as
     color(srgb r g b), in 0 to 1. */
  const reddish = (c) => {
    const m = /rgba?\((\d+), (\d+), (\d+)/.exec(String(c || '')) || /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(String(c || ''));
    if (!m) return false;
    const [r, g, b] = m.slice(1, 4).map((v) => (m[0].startsWith('color') ? Number(v) * 255 : Number(v)));
    return r > 120 && r > g + 50 && r > b + 40;
  };
  const idle = () => until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)), 20000);
  const send = async (text) => { await idle(); await chat.fill('#input', text); await chat.press('#input', 'Enter'); };
  /* A retry after a rate limit, and one after an error that names none of the reasons: the working line keeps its
     word, the note ends with the error's words. The word to reply with is in the message too, so the reply is the
     second one. */
  await send('Retry once after a rate limit, then reply with only the word steady.');
  const limited = await until(async () => { const s = await status(); return s && s.note ? s : null; }, 15000, 100);
  check(!!limited && limited.cls === 'working' && /…$/.test(limited.word) && !limited.retry
    && /^Retrying in \d+s · attempt 2 · Too many requests \(fake backend\)$/.test(limited.note),
  "while OpenCode waits to retry a rate-limited call, the working line keeps the turn's word and the note under it ends with the provider's words", limited);
  const steady = await until(() => chat.evaluate(() => (document.querySelector('#log').textContent.split('steady').length > 2 ? true : null)), 20000);
  check(!!steady, 'once that attempt starts, the reply arrives');
  await send('Retry once after an expired token, then reply with only the word onward.');
  const worded = await until(async () => { const s = await status(); return s && s.note ? s : null; }, 15000, 100);
  check(!!worded && worded.cls === 'working' && /…$/.test(worded.word) && !worded.retry
    && /^Retrying in \d+s · attempt 2 · The security token included in the request is expired \(fake backend\)$/.test(worded.note),
  "while OpenCode waits to retry after an error with no named reason, the working line keeps the turn's word and the note under it ends with the error's text", worded);
  const onward = await until(() => chat.evaluate(() => (document.querySelector('#log').textContent.split('onward').length > 2 ? true : null)), 20000);
  check(!!onward, 'once that attempt starts, the reply arrives');

  /* Whether the error turn's figures, the last figures row in the log, are drawn. */
  const figuresShown = () => chat.evaluate(() => { const r = [...document.querySelectorAll('#log .figures-row')].pop(); return !!r && getComputedStyle(r).display !== 'none'; });

  /* A turn the provider fails: one row with a red dot, the time and delay, the error's first words in red and the rest
     in the text's colour, Copy, Bookmark and Switch model under it, and no figures, as the Claude Code panel's new look draws a
     failed reply. Switch model opens the model list on a click rather than a key, so its lit row has no ring until a
     key moves it, whatever keys came before (the message was sent with Enter). */
  await send('Fail with a model the provider does not serve.');
  const failed = await until(() => chat.evaluate(() => {
    const r = [...document.querySelectorAll('#log .notice.turn-error')].pop();
    if (!r || document.body.dataset.status !== 'idle') return null;
    const shown = (s) => { const e = r.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; };
    const head = r.querySelector('.error-head');
    return { head: head.textContent, rest: r.querySelector('.error-rest').textContent, headColor: getComputedStyle(head).color,
      restColor: getComputedStyle(r.querySelector('.error-rest')).color, dot: getComputedStyle(r, '::before').backgroundColor,
      time: shown('.meta .time') ? r.querySelector('.meta .time').textContent : '', elapsed: shown('.meta .elapsed') ? r.querySelector('.meta .elapsed').textContent : '',
      copy: shown('.error-copy'), mark: shown('.error-bookmark'), model: shown('.error-model'), again: shown('.error-again'), errors: document.querySelectorAll('#log .notice.level-error').length };
  }), 20000, 100);
  check(!!failed && failed.head === 'Model not enabled' && /^: The provided model identifier is invalid\./.test(failed.rest) && failed.headColor !== failed.restColor
    && /\d\d:\d\d:\d\d/.test(failed.time) && /^\d+s$/.test(failed.elapsed),
  "a failed turn's error is one row: its time and delay, its first words in red and the rest in the text's colour", failed);
  check(!!failed && reddish(failed.dot) && reddish(failed.headColor) && !reddish(failed.restColor), 'its dot and first words are red, the rest is not', failed);
  check(!!failed && failed.copy && failed.mark && failed.model && !failed.again, 'under it Copy, Bookmark and Switch model, for a model the provider does not serve', failed);
  check(!(await figuresShown()), 'a failed turn has no figures');
  if (failed) {
    await page.mouse.move(2, 450);
    await shot('r2-turn-error', { features: ['turn error row'],
      expect: 'Under the user message "Fail with a model the provider does not serve." one row: a red dot, the time and "0s" in small grey type, "Model not enabled" in red and ": The provided model identifier is invalid. (fake backend)" in the text\'s colour; under it a copy icon, a bookmark icon right next to it and a bordered "Switch model" button. No line of figures under the turn.',
      part: '#workbench\\.parts\\.editor', settle: 0 });
    await chat.click('#log .notice.turn-error .error-model');
    const opened = await until(() => chat.evaluate(() => (document.getElementById('modelMenu').hidden ? null : true)), 5000, 100);
    check(!!opened, 'Switch model opens the model list');
    /* The lit row's ring, as model-menu-focus.css draws it. */
    const litRing = () => chat.evaluate(() => { const r = document.querySelector('#modelMenu .menu-item.active'); return r ? getComputedStyle(r).outlineStyle : ''; });
    /* What a ring that is not as expected is read with: the lit row, the row under the pointer, the marks the menu has
       for the pointer and for a press (model-menu-focus.css) and where the focus is. */
    const litState = () => chat.evaluate(() => {
      const m = document.getElementById('modelMenu');
      const r = m.querySelector('.menu-item.active');
      const under = [...m.querySelectorAll('.menu-item:hover')].pop();
      const f = document.activeElement;
      return { ring: r ? getComputedStyle(r).outlineStyle : '', lit: r ? r.textContent : '', underPointer: under ? under.textContent : '',
        pointerLeads: m.hasAttribute('data-pointer-leads'), pressedLast: m.hasAttribute('data-pressed-last'),
        focus: f ? `${f.tagName.toLowerCase()}${f.id ? `#${f.id}` : ''}${f.className ? `.${String(f.className).trim().split(/\s+/).join('.')}` : ''}` : '' };
    });
    const unringed = await until(async () => ((await litRing()) === 'none' ? true : null), 3000, 100);
    check(!!unringed, 'its lit row has no ring round it even though the message was just sent with Enter, as when the model button opens the list', await litState());
    /* Up: the row in use is the last model's row; Down would light the Effort row. The pointer moves off the menu first,
       onto the message box under it: it is still where Switch model was, which the list opened over, and the lit row
       under the pointer has no ring, as on the Claude Code panel, whose lit model row is ringed only while the pointer
       is not on it. A move out of the page would leave the row under the pointer as the page last saw it. */
    await chat.hover('#input');
    await page.keyboard.press('ArrowUp');
    const ringed = await until(async () => ((await litRing()) === 'solid' ? true : null), 3000, 100);
    check(!!ringed, 'Up moves the lit row to the model before it and rings it', await litState());
    await page.keyboard.press('Escape');
    await until(() => chat.evaluate(() => (document.getElementById('modelMenu').hidden ? true : null)), 3000, 100);
  }

  /* A turn a limit of the account's stopped: the same row, with a dot in the warning colour and its first words in the
     text's colour, as the panel's new look draws a reply that stopped at a limit; Copy and Switch model under it, and no
     Try again, as OpenCode's TUI points to its model list at a limit. */
  await send('Stop at a usage limit.');
  const atLimit = await until(() => chat.evaluate(() => {
    const r = [...document.querySelectorAll('#log .notice.turn-error.limit')].pop();
    if (!r || document.body.dataset.status !== 'idle') return null;
    const shown = (s) => { const e = r.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; };
    return { words: r.querySelector('.error-words').textContent, headColor: getComputedStyle(r.querySelector('.error-head')).color,
      restColor: getComputedStyle(r.querySelector('.error-rest')).color, dot: getComputedStyle(r, '::before').backgroundColor,
      copy: shown('.error-copy'), model: shown('.error-model'), again: shown('.error-again') };
  }), 20000, 100);
  check(!!atLimit && atLimit.words === 'You exceeded your current quota (fake backend)' && !reddish(atLimit.dot) && !!failed && atLimit.dot !== failed.dot
    && atLimit.headColor === atLimit.restColor,
  "a turn stopped at a limit of the account's: its words alone, a dot that is not the failed row's red, and its first words in the text's colour", atLimit);
  check(!!atLimit && atLimit.copy && atLimit.model && !atLimit.again, 'under it Copy and Switch model, and no Try again', atLimit);
  if (atLimit) {
    await page.mouse.move(2, 450);
    await shot('r2b-limit-row', { features: ['turn error row'],
      expect: 'Under the user message "Stop at a usage limit." one row: a dot in the warning colour (yellow or orange, not red), the time and "0s" in small grey type, then "You exceeded your current quota (fake backend)" all in the text\'s colour, none of it red; under it a copy icon, a bookmark icon and a Switch model button, and no Try again.',
      part: '#workbench\\.parts\\.editor', settle: 0 });
  }

  /* The program quits while a turn runs: no error row in the log but a red box over it, OpenCode stopped unexpectedly.,
     Send a message to continue this session., Details · SIGKILL that opens to what the engine said, Show logs and ×; the
     reply it cut short has no figures and ends in a grey line saying it was cut off. The next message takes the box away
     and leaves the line; × closes the box too. */
  const box = () => chat.evaluate(() => {
    const b = document.getElementById('exitBox');
    if (!b || b.hidden) return null;
    const logs = b.querySelector('.exit-logs');
    return { title: b.querySelector('.exit-title').textContent, next: b.querySelector('.exit-next').textContent, fold: b.querySelector('.exit-fold').textContent.trim(),
      detail: b.querySelector('.exit-detail').hidden ? null : b.querySelector('.exit-detail').textContent, logs: !!logs && !logs.hidden && logs.textContent,
      help: !!b.querySelector('.exit-help'), close: !!b.querySelector('.exit-close'), overLog: b.nextElementSibling === document.getElementById('middle'), border: getComputedStyle(b).borderTopColor,
      boxTop: Math.round(b.getBoundingClientRect().bottom), logTop: Math.round(document.getElementById('log').getBoundingClientRect().top),
      /* The sizes that claude-exit-look.css gives the box on a Claude Code or OpenCode page, the same as the Claude
         Code panel's banner. */
      chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
      logsSize: logs ? parseFloat(getComputedStyle(logs).fontSize) : null, foldSize: parseFloat(getComputedStyle(b.querySelector('.exit-fold')).fontSize),
      markLeft: (() => { const m = b.querySelector(':scope > .codicon-error'); return m ? m.getBoundingClientRect().left - b.getBoundingClientRect().left : null; })() };
  });
  const before = await chat.evaluate(() => document.querySelectorAll('#log .notice.level-error').length);
  await send('Write a little, then quit.');
  const quit = await until(async () => { const b = await box(); return b && (await chat.evaluate(() => document.body.dataset.status === 'idle')) ? b : null; }, 20000, 100);
  check(!!quit && quit.title === 'OpenCode stopped unexpectedly.' && quit.next === 'Send a message to continue this session.' && quit.fold === 'Details · SIGKILL'
    && quit.logs === 'Show logs' && !quit.help && quit.close && quit.overLog && quit.boxTop <= quit.logTop + 1 && reddish(quit.border),
  'a program that quit while its turn ran is a red box over the log, naming the signal, with Show logs (no Troubleshooting, which is Claude Code\'s page) and ×', quit);
  check(!!quit && Math.abs(quit.logsSize - quit.chat * 12 / 13) < 0.1 && Math.abs(quit.foldSize - quit.chat * 12 / 13) < 0.1 && Math.abs(quit.markLeft - 12) <= 0.5,
    'its Show logs and Details are 12/13 of the chat\'s size and its error mark is 11px in from the box\'s 1px edge, as in the Claude Code panel\'s banner (claude-exit-look.css)', quit);
  const notices = await chat.evaluate(() => document.querySelectorAll('#log .notice.level-error').length);
  check(notices === before, 'and no error in the log', { before, notices });
  check(!(await figuresShown()) && !(await chat.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); return !!r && !!r.querySelector('.figures'); })),
    'the reply it cut short has no figures');
  /* The reply it cut short ends in a grey line saying so, the log's next row after it: whole, under the reply's words
     and not over them, in the quiet colour of an information notice. */
  const CUT = 'The reply was cut off because OpenCode stopped unexpectedly.';
  const cutLine = () => chat.evaluate((words) => {
    const rows = [...document.querySelectorAll('#log > *')].filter((e) => e.offsetParent !== null);
    const line = rows.filter((e) => e.matches('.notice') && e.textContent.trim() === words).pop();
    if (!line) return null;
    const replies = [...document.querySelectorAll('#log .msg.reply')].filter((m) => /Lighthouses/.test(m.textContent));
    const reply = replies.pop();
    const lb = line.getBoundingClientRect(), rb = reply ? reply.getBoundingClientRect() : null, log = document.getElementById('log').getBoundingClientRect();
    const after = !!reply && !!(reply.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING);
    const between = reply ? rows.filter((e) => (reply.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING) && (e.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
    return { info: line.classList.contains('level-info'), error: line.classList.contains('level-error'), after, next: between.every((e) => e.matches('.figures-row')),
      under: !!rb && lb.top >= rb.bottom - 1, whole: line.scrollWidth <= line.clientWidth + 1 && lb.right <= log.right + 0.5,
      grey: getComputedStyle(line).color !== getComputedStyle(reply).color };
  }, CUT);
  const cut = await until(cutLine, 5000, 100);
  check(!!cut && cut.info && !cut.error && cut.after && cut.next && cut.under && cut.whole && cut.grey,
    `the reply it cut short ends in a grey line, "${CUT}", right after it, whole and under its words, not an error row`, cut);
  if (quit) {
    await chat.click('#exitBox .exit-fold');
    const open = await until(async () => { const b = await box(); return b && b.detail != null ? b : null; }, 3000, 100);
    check(!!open && open.detail === 'OpenCode exited (SIGKILL)', 'Details opens to what the engine said', open);
    await page.mouse.move(2, 450);
    await shot('r3-exit-box', { features: ['program quit box'],
      expect: 'Over the log, under the top of the tab, a box with a thin red border on a dark red ground: a red error mark, "OpenCode stopped unexpectedly." and under it "Send a message to continue this session.", then "Details · SIGKILL" with an arrow turned down and, under it, "OpenCode exited (SIGKILL)" in a small monospace well, then an underlined "Show logs"; × at its top right. In the log the reply about lighthouses is cut off, with no line of figures under it and no red error row after it (the red row above belongs to the turn before); right under it a grey italic line, "The reply was cut off because OpenCode stopped unexpectedly.", whole and clear of the reply.',
      part: '#workbench\\.parts\\.editor', settle: 0 });
  }
  await send('Say: back again');
  const gone = await until(async () => ((await box()) ? null : true), 10000, 100);
  check(!!gone, 'the next message takes the box away');
  check(!!(await cutLine()), 'and the grey line under the reply it cut short stays', await cutLine());
  await send('Write a little, then quit.');
  const again = await until(async () => ((await box()) && (await chat.evaluate(() => document.body.dataset.status === 'idle')) ? true : null), 20000, 100);
  if (check(!!again, 'the box comes back the next time the program quits')) {
    await chat.click('#exitBox .exit-close');
    check(!!(await until(async () => ((await box()) ? null : true), 3000, 100)), '× closes it');
  }

  /* A click on the log's empty room gives the log the focus, and a letter typed then goes to the message box; one on a
     reply's words does not put the focus in the box. */
  const focused = () => chat.evaluate(() => (document.activeElement && document.activeElement.id) || document.activeElement.tagName);
  await chat.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  const log = await chat.$('#log');
  await log.click({ position: { x: 6, y: 120 } });
  const onLog = await until(async () => ((await focused()) === 'log' ? true : null), 3000, 100);
  check(!!onLog, "a click on the log's empty room focuses the log", await focused());
  await page.keyboard.press('q');
  const typedIn = () => chat.evaluate(() => ({ at: (document.activeElement && document.activeElement.id) || '', value: document.getElementById('input').value }));
  const inBox = await until(async () => { const x = await typedIn(); return x.at === 'input' && x.value === 'q' ? x : null; }, 3000, 100);
  check(!!inBox, 'a letter typed then goes to the message box', inBox || await typedIn());
  if (inBox) {
    await page.mouse.move(2, 450);
    await shot('r4-log-click', { features: ['log click focus'],
      expect: 'After a click on the empty strip at the left of the log and the letter q typed, the message box has the focus and holds "q": its border is lit in the focus colour and the caret is after the q. No ring round the log, which is as before.',
      part: '#workbench\\.parts\\.editor', settle: 0 });
  }
  await chat.evaluate(() => { const i = document.getElementById('input'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await chat.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  const words = await chat.evaluate(() => {
    const md = [...document.querySelectorAll('#log .msg.reply .md')].find((m) => /Lighthouses/.test(m.textContent));
    const walker = md && document.createTreeWalker(md, NodeFilter.SHOW_TEXT);
    const node = walker && walker.nextNode();
    if (!node) return null;
    const r = document.createRange();
    r.setStart(node, 0);
    r.setEnd(node, Math.min(10, node.textContent.length));
    const b = r.getBoundingClientRect();
    const l = document.getElementById('log').getBoundingClientRect();
    return { x: Math.round(b.left - l.left + b.width / 2), y: Math.round(b.top - l.top + b.height / 2) };
  });
  if (check(!!words, 'a reply with words to click')) {
    await log.click({ position: words });
    await sleep(300);
    const at = await focused();
    check(at !== 'input', "a click on a reply's words leaves the focus where it is", at);
  }
}

module.exports = { run };
