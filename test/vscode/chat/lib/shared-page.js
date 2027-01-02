// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Parts of the chat page that Claude Code and OpenCode pages share, for test/vscode/chat/run.js on the fake backend,
 * each in a conversation of its own:
 *   - a new conversation's header has no heading before it has a title, its "Untitled" title button not drawn, and
 *     Bookmarks, its only button, ends at the column's right edge as the header lays it out at any width of the editor;
 *     the send button's name and hover text are Send message;
 *   - an empty page left open lists under Recent sessions a conversation whose first message was sent after the page
 *     opened, as the Claude Code panel lists it at once;
 *   - "/" alone and Enter sends nothing and leaves the list open; the list floats over the conversation, the bottom
 *     bar as high as before, its bottom 7px above the box and its left end level with the box's (lib/menu-float.js);
 *   - a long paste: past the message's limit (a model with a small context window) it adds nothing and the banner says
 *     why; within it (Fake Large) it becomes a Pasted text card, which opens its text in an editor named Attachment and
 *     goes with the message, whose card opens them too (the fake backend supplies a Pasted text's words, as an engine
 *     that gives them does); a short paste stays in the box as text; the × of the cards says Remove attachment and
 *     shows with the pointer away;
 *   - the drop cover as the Claude Code panel's new look draws it, and a folder dropped from the Explorer as @src/;
 *   - Fix with Agent Tower on a problem whose words have a slash: the card and the sent message keep its whole name, as
 *     OpenCode's engine names it (the fake backend names a message's documents through it);
 *   - the page's right-click menu on a file link: Reveal in Explorer View shows the file in the Explorer without an
 *     error, and Quote Reply Text on words selected in a reply quotes them in the box; given the focus back as the
 *     right button opens that menu, the page keeps the focus where the press put it and keeps the words selected;
 *   - a question answered in the page keeps its picked answer when its tab is closed and the conversation opened again
 *     from Agent Tower;
 *   - with no model set for new OpenCode conversations and none used last, the first message asks for a model:
 *     dismissed, the words go back to the box unsent with a notice; picked, the message goes and the model is the last
 *     one used, no setting written. At agentTower.chat.engine auto too, and the next new OpenCode conversation starts
 *     with it without asking. The settings, and the model that was stored, are restored.
 */
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');
const { pickModel, helpers } = require('./window');
const { readFloat, checkFloat } = require('./menu-float');
const { pickMenuItem } = require('./menu-pick');

const EDITOR = '#workbench\\.parts\\.editor';
/* A paste longer than the 50,000 characters past which Claude Code's panel makes a Pasted text of it. */
const LONG = Array.from({ length: 1400 }, (_, i) => `Line ${i + 1} of the build log, pasted to look at.`).join('\n');
const SHORT = Array.from({ length: 120 }, (_, i) => `Short line ${i + 1}.`).join('\n');
const PROBLEM = 'Expected a/b here';

/* A PNG of one colour, size by size. */
function solidPng(r, g, b, size = 16) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, ext, check, until, sleep, frameWith, folder } = t;
  const { setting, viaUi } = helpers(call);
  /* The pointer goes to the activity bar's edge before each picture, so that nothing looks hovered. */
  const shot = async (name, opts) => { await page.mouse.move(2, 450); await t.shot(name, opts); };
  const parts = [];
  /* Runs `body` as one part of the step: if it throws, that part fails its own check and the next part still runs. */
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} ran to its end`, (e && e.stack) || String(e)); }
    parts.push(what);
  };

  /* A new conversation in a tab of its own, alone in the window: its id and its page once the page's scripts have run.
     `start`, the call that starts it: New Conversation, or New OpenCode Conversation where the engine setting is auto. */
  const NEW = 'return vscode.commands.executeCommand("agentTower.chat.newConversation");';
  const NEW_OPENCODE = 'return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");';
  const openNew = async (start = NEW) => {
    await call(`await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); ${start}`).catch(() => {});
    const id = await until(() => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat" ? t.input.uri.path.split("/")[1] : null;'), 30000);
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (f) await until(() => f.evaluate(() => !!document.body.dataset.status).catch(() => false), 20000);
    check(!!f, 'a new conversation opens in a tab for the page checks', { id });
    return { id, f };
  };
  const users = (f) => f.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  const idle = (f, ms = 30000) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null).catch(() => null), ms);
  /* Sends what the box holds, or `text` put in it first, and waits until the turn it starts has ended. */
  const send = async (f, text) => {
    const before = await users(f);
    if (text !== undefined) await f.fill('#input', text);
    await f.press('#input', 'Enter');
    const went = await until(async () => ((await users(f)) > before ? true : null), 20000);
    await sleep(300);
    return !!went && !!(await idle(f));
  };
  /* Dispatches a paste of `text`, or of a PNG named image.png, into the box; true when the page took it (the event's
     default prevented). */
  const paste = (f, { text = '', png = '' }) => f.evaluate(({ words, b64 }) => {
    const dt = new DataTransfer();
    if (words) dt.setData('text/plain', words);
    if (b64) dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    const box = document.getElementById('input');
    box.focus();
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    box.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, { words: text, b64: png });
  /* The cards above the box, with their × as a pointer elsewhere leaves it. */
  const chips = (f) => f.evaluate(() => [...document.querySelectorAll('#attachments .att-chip')].map((c) => {
    const x = c.querySelector('.att-remove');
    const s = x ? getComputedStyle(x) : null;
    return { name: (c.querySelector('.att-name') || {}).textContent || '', kind: c.classList.contains('att-image') ? 'image' : c.classList.contains('att-document') ? 'document' : 'other',
      pasted: c.classList.contains('att-pasted'), role: c.getAttribute('role'), label: c.getAttribute('aria-label'), tab: c.tabIndex,
      xTitle: x ? x.title : '', xLabel: x ? x.getAttribute('aria-label') : '',
      xShown: !!s && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) === 1 && x.getClientRects().length > 0 };
  }));
  /* What the page's live region last told a screen reader; it gets its words a moment after it is cleared, so this waits
     for `words` a little. */
  const said = async (f, words) => (await until(() => f.evaluate((w) => { const l = document.querySelector('.live-say'); return l && l.textContent === w ? w : null; }, words), 3000))
    || f.evaluate(() => { const l = document.querySelector('.live-say'); return l ? l.textContent : ''; });
  /* The editor in front when it is an Attachment one, named as the Claude Code panel's new look names it, Attachment, or
     Attachment (2) beside another: its tab's label, and the length and start of its text. */
  const attachmentEditor = () => call(`const e = vscode.window.activeTextEditor; const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    return e && tab && /^Attachment(?: \\(\\d+\\))?$/.test(tab.label.trim()) ? { label: tab.label, length: e.document.getText().length, start: e.document.getText().slice(0, 48) } : null;`);
  /* The cards on the last message you sent. */
  const sentCards = (f) => f.evaluate(() => {
    const u = [...document.querySelectorAll('#log .msg.user')].pop();
    return u ? [...u.querySelectorAll('.att-card')].map((c) => ({ name: (c.querySelector('.att-name') || c).textContent, tip: c.title, pasted: c.classList.contains('att-pasted'), role: c.getAttribute('role') })) : [];
  });
  const lastReply = (f) => f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); return r ? r.innerText : ''; });
  const toasts = () => page.evaluate(() => [...document.querySelectorAll('.notifications-toasts .notification-list-item-message, .notifications-center .notification-list-item-message')].map((x) => x.innerText));
  /* The items of the menu VS Code shows over the window, once one with `item` in its words is there. */
  const menuWith = async (item) => {
    const hit = page.locator('.context-view .monaco-menu .action-label', { hasText: item }).first();
    await hit.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const items = await page.evaluate(() => [...document.querySelectorAll('.context-view .monaco-menu')].filter((e) => e.getClientRects().length)
      .flatMap((m) => [...m.querySelectorAll('.action-label')].map((x) => (x.innerText || x.getAttribute('aria-label') || '').trim()).filter(Boolean)));
    return { hit, items };
  };
  /* Until VS Code's menu and the layer it puts over the window to take the mouse while the menu is up are both gone, as
     claude-page-menu.js waits: a right-click before then lands on that layer and opens no menu. */
  const menuGone = () => page.waitForFunction(() => ![...document.querySelectorAll('.context-view .monaco-menu, .context-view-block')].some((e) => e.getClientRects().length > 0),
    null, { timeout: 5000 }).catch(() => {});

  // PT1. A new conversation: its header has no heading until it has a title, Bookmarks stays at the right end, and the
  // send button is Send message.
  await part('the header and send button checks', async () => {
    const { f } = await openNew();
    if (!f) return;
    const head = await f.evaluate(() => {
      const h = document.getElementById('pageHead');
      /* The title: the Claude Code panel's title button, whose words are the title once it has one, or a heading. */
      const title = h && h.querySelector('.page-title, .title-text');
      const button = !!title && title.classList.contains('title-text');
      const acts = h && h.querySelector('.page-acts');
      const send = document.getElementById('send');
      const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0 && getComputedStyle(e).opacity !== '0';
      /* The column's side, as claude-page-head.css lays the header out: the page's edge, or on an editor wider than the
         dock half of what the dock leaves; the last button ends 7px past it. */
      const k = h ? getComputedStyle(h) : null;
      const col = h ? Math.max(parseFloat(k.getPropertyValue('--chat-edge')) || 16, (h.clientWidth - (parseFloat(k.getPropertyValue('--dock')) || 1280)) / 2) : null;
      return { head: shown(h), title: title ? (button && !title.hasAttribute('data-named') ? '' : title.textContent) : null, titleShown: shown(title),
        headings: [...document.querySelectorAll('h1, h2, [role="heading"]')].filter(shown).length,
        width: h ? h.clientWidth : null, col, wantRight: col === null ? null : Math.round(col - 7),
        actsRight: h && acts ? Math.round(h.getBoundingClientRect().right - acts.getBoundingClientRect().right) : null,
        buttons: acts ? [...acts.querySelectorAll('button')].filter(shown).map((b) => b.getAttribute('aria-label') || b.title) : [],
        send: send ? { title: send.title, label: send.getAttribute('aria-label') } : null };
    });
    /* The width earlier steps left for this one: the header's width depends on whether the primary side bar is shown.
       */
    const sideBar = await page.evaluate(() => { const s = document.getElementById('workbench.parts.sidebar'); return !!s && s.offsetWidth > 0; }).catch(() => null);
    console.log(`  note  the header is ${head.width}px wide with the primary side bar ${sideBar ? 'shown' : 'closed'}; Bookmarks ends ${head.actsRight}px from its right, the column's side ${head.col}px`);
    check(head.head && head.title === '' && !head.titleShown && head.headings === 0 && head.actsRight !== null && head.wantRight !== null && Math.abs(head.actsRight - head.wantRight) <= 1
      && head.buttons.join() === 'Bookmarks',
      'before a conversation has a title its header shows no heading, empty or not, nor its "Untitled" title, and Bookmarks, its only button, ends 7px past the column\'s right edge', head);
    await f.fill('#input', 'Words to send.');
    const typed = await f.evaluate(() => { const s = document.getElementById('send'); return { title: s.title, label: s.getAttribute('aria-label') }; });
    check(!!head.send && head.send.title === 'Send message' && head.send.label === 'Send message' && typed.title === 'Send message' && typed.label === 'Send message',
      'the send button\'s name and hover text are Send message, with the box empty and with words in it, as in the Claude Code panel\'s new look', { empty: head.send, typed });
    await shot('pt01-untitled-header', { features: ['untitled page header'], part: EDITOR,
      expect: 'A new, empty conversation in a tab. Its header line at the top of the page has no title and no empty heading box: only one icon button, a bookmark, at the right end, over the right edge of the message box, with no clock or plus beside it and no gap where they were. The message box at the bottom holds "Words to send." and its send button, an arrow in a filled square, is no longer dimmed.' });
    await f.fill('#input', '');

    // PT2. "/" alone and Enter: nothing is sent and the list stays open.
    const shut = await f.evaluate(readFloat, 'menu');
    await f.fill('#input', '/');
    const listed = await until(() => f.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden && m.querySelectorAll('.menu-item').length ? true : null; }), 10000);
    if (listed) checkFloat(check, shut, await f.evaluate(readFloat, 'menu'), { name: 'the / list', gap: 7, left: true });
    const before = await users(f);
    await f.press('#input', 'Enter');
    await sleep(800);
    const after = await f.evaluate(() => ({ box: document.getElementById('input').value, open: !document.getElementById('menu').hidden, lit: document.querySelectorAll('#menu .menu-item.active').length }));
    check(!!listed && after.box === '/' && after.open && (await users(f)) === before,
      'with "/" alone in the box and no row lit, Enter sends nothing and the list stays open, as in Claude Code\'s panel', { listed, after });
    await f.press('#input', 'Escape');
    await f.fill('#input', '');
  });

  // PT2b. An empty page left open lists a conversation that was sent its first message after the page opened.
  await part('the empty page\'s Recent sessions after a new conversation', async () => {
    const { id, f } = await openNew();
    if (!f) return;
    const rows = () => f.evaluate(() => [...document.querySelectorAll('#recent .recent-title')].map((e) => e.textContent));
    await sleep(1500);
    const before = await rows();
    /* The other conversation beside it, so that the empty page stays in view and is not drawn again. */
    await call('await vscode.commands.executeCommand("agentTower.chat.newConversation"); return vscode.commands.executeCommand("workbench.action.moveEditorToNextGroup");').catch(() => {});
    const other = await until(() => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; const i = t && t.input; return i instanceof vscode.TabInputCustom && i.viewType === "agentTower.chat.chat" && i.uri.path.split("/")[1] !== arg ? i.uri.path.split("/")[1] : null;', id), 30000);
    const of = other ? await frameWith(page, '#input', 30000, other) : null;
    if (!check(!!of, 'a second conversation opens beside the empty page', { id, other })) return;
    await until(() => of.evaluate(() => !!document.body.dataset.status).catch(() => false), 20000);
    /* "Say: <words>" is answered with the words and nothing else (fake-backend.js), so no request is left waiting. */
    const went = await send(of, 'Say: Recent rows check');
    const after = await until(async () => { const r = await rows(); return r.length && JSON.stringify(r) !== JSON.stringify(before) ? r : null; }, 15000) || await rows();
    check(went && after.length > 0 && JSON.stringify(after) !== JSON.stringify(before),
      'the empty page left open lists under Recent sessions the conversation sent its first message since it opened, as the Claude Code panel does', { went, before, after });
    await call('return vscode.commands.executeCommand("workbench.action.editorLayoutSingle");').catch(() => {});
  });

  // PT3. A long paste becomes a Pasted text card; one past the message's limit adds nothing.
  await part('the Pasted text checks', async () => {
    const { f } = await openNew();
    if (!f) return;
    /* The conversation of the part before was never sent a message; as the Claude Code panel's new look lists only the
       sessions that have a summary, the empty page's Recent sessions leaves it out, and names no row "(untitled)". */
    const recent = await until(() => f.evaluate(() => { const r = [...document.querySelectorAll('#recent .recent-title')].map((e) => e.textContent); return r.length ? r : null; }), 5000)
      || await f.evaluate(() => [...document.querySelectorAll('#recent .recent-title')].map((e) => e.textContent));
    check(!recent.includes('(untitled)') && !recent.includes('New conversation'),
      'the empty page\'s Recent sessions lists no conversation that was never sent a message, as the Claude Code panel lists only the sessions that have a summary', recent);
    const tooLarge = await paste(f, { text: LONG });
    const banner = await until(() => f.evaluate(() => { const b = document.querySelector('.att-banner'); return b && !b.hidden ? b.textContent : null; }), 5000);
    const none = await chips(f);
    check(tooLarge && /over the limit of 50 KB for this message · nothing was added, paste less or @-mention a file/.test(banner || '') && !none.length && (await f.inputValue('#input')) === '',
      'on a model with a small context window, a paste past the message\'s limit adds nothing, and the banner over the box says so in Claude Code\'s words', { tooLarge, banner, none });
    await f.evaluate(() => { const x = document.querySelector('.att-banner .att-banner-close'); if (x) x.click(); });
    await pickModel(f, 'fake/fake-large');
    await until(() => f.evaluate(() => document.getElementById('model').dataset.current === 'fake/fake-large' || null), 15000);
    const short = await paste(f, { text: SHORT });
    check(!short && !(await chips(f)).length, 'a short paste is left to the box, with no card', { taken: short });
    const took = await paste(f, { text: LONG });
    const cards = await until(async () => { const c = await chips(f); return c.length ? c : null; }, 5000);
    const card = (cards || [])[0] || {};
    check(took && (cards || []).length === 1 && card.name === 'Pasted text' && card.pasted && card.role === 'button' && card.label === 'Pasted text' && card.tab === 0
      && (await f.inputValue('#input')) === '' && (await said(f, 'Attached Pasted text')) === 'Attached Pasted text',
    'a paste of more than 50,000 characters becomes a Pasted text card, not words in the box: a button named Pasted text that a screen reader is told of', { took, cards, said: await said(f, 'Attached Pasted text') });
    check(card.xTitle === 'Remove attachment' && card.xLabel === 'Remove attachment Pasted text' && card.xShown,
      'its × is hovered Remove attachment and named with the card, and shows with the pointer away, as in the Claude Code panel\'s new look', card);
    await f.focus('#attachments .att-chip.att-pasted');
    await f.press('#attachments .att-chip.att-pasted', 'Enter');
    const opened = await until(attachmentEditor, 10000);
    check(!!opened && opened.length === LONG.length && LONG.startsWith(opened.start), 'Enter on the card opens its words in a read-only editor named Attachment', opened);
    if (opened) await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");');
    await until(() => frameWith(page, '#input', 5000).then((x) => !!x).catch(() => false), 10000);
    await f.click('#attachments .att-chip.att-pasted .att-remove');
    const gone = await until(async () => (!(await chips(f)).length ? true : null), 5000);
    const told = await said(f, 'Removed Pasted text');
    check(!!gone && told === 'Removed Pasted text', 'its × takes the card away, and a screen reader is told', { gone, said: told });

    await paste(f, { text: LONG });
    await paste(f, { png: solidPng(220, 60, 40).toString('base64') });
    const both = await until(async () => { const c = await chips(f); return c.length === 2 ? c : null; }, 10000);
    const img = (both || []).find((c) => c.kind === 'image') || {};
    check(img.name === 'Image' && img.xTitle === 'Remove attachment' && img.xLabel === 'Remove attachment Image' && img.xShown,
      'a pasted image\'s × too is hovered Remove attachment, named with the card, and shows with the pointer away', both);
    await shot('pt02-pasted-cards', { features: ['pasted text card', 'attachment card remove', 'recent sessions'], part: EDITOR,
      expect: 'A conversation with no messages yet: the empty page with the OpenCode wordmark and a list of recent sessions, each row a title and how long ago, none of them "(untitled)" or "New conversation". Inside the message box, above the empty text area, two small cards on a light fill: "Image" with a red thumbnail, then "Pasted text" with a file icon; each card ends with a × that shows although the pointer is away. The model under the box is Fake Large.' });
    await f.click('#attachments .att-chip.att-image .att-remove');
    await until(async () => ((await chips(f)).length === 1 ? true : null), 5000);
    const went = await send(f, 'Here is the build log.');
    const sent = await sentCards(f);
    const reply = await lastReply(f);
    check(went && sent.some((c) => c.name === 'Pasted text' && c.pasted && c.role === 'button') && /Pasted text reads: Line 1 of the build log/.test(reply),
      'sent, the Pasted text goes with the message as a text file, and the message shows its card', { went, sent, reply: reply.slice(0, 200) });
    await f.click('#log .msg.user .att-card.att-pasted >> nth=-1');
    const reopened = await until(attachmentEditor, 10000);
    check(!!reopened && reopened.length === LONG.length && LONG.startsWith(reopened.start),
      'a click on the sent message\'s Pasted text card opens its words in an Attachment editor, when the engine gives them with the message', reopened);
    await shot('pt03-sent-paste-opened', { features: ['pasted text card'],
      expect: 'A text editor whose tab reads "Attachment", with no code after it, opened beside the chat, in an editor group to its right (the chat\'s group is locked, as its lock button shows); its lines read "Line 1 of the build log, pasted to look at.", "Line 2 of the build log…" and so on. In the chat, the sent message has a "Pasted text" card above its words, and the reply lists what the paste read, cut short by the fake backend after its first 500 characters.' });
    if (reopened) await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");');
  });

  // PT4. The drop cover, and a folder dropped from the Explorer.
  await part('the drop checks', async () => {
    const { f } = await openNew();
    if (!f) return;
    await f.evaluate(() => {
      const log = document.getElementById('log').getBoundingClientRect();
      const x = Math.round(log.left + log.width / 2), y = Math.round(log.top + log.height / 3);
      const stop = (e) => e.stopPropagation();
      /* As run.js's input step drags: Shift held, as VS Code wants for a drop into a page in an editor tab, the
         events stopped at the document, after the page's own listeners. */
      window.t1Drag = (type, { uri = '', file = false } = {}) => {
        const dt = new DataTransfer();
        if (file) dt.items.add(new File([new Uint8Array([1, 2, 3])], 'dropped.txt', { type: 'text/plain' }));
        if (uri) dt.setData('application/vnd.code.uri-list', uri);
        const ev = new DragEvent(type, { dataTransfer: dt, clientX: x, clientY: y, shiftKey: true, bubbles: true, cancelable: true });
        document.addEventListener(type, stop);
        (document.elementFromPoint(x, y) || document.body).dispatchEvent(ev);
        document.removeEventListener(type, stop);
        return ev.defaultPrevented;
      };
      window.t1Cover = () => {
        const c = document.getElementById('dropCover');
        const s = getComputedStyle(c);
        const l = getComputedStyle(c.querySelector('span'));
        const probe = document.createElement('div');
        probe.style.background = 'var(--vscode-editorGroup-dropBackground)';
        document.body.append(probe);
        const want = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return { shown: !c.hidden && s.display !== 'none', border: `${s.borderTopStyle} ${s.borderTopWidth}`, outline: s.outlineStyle, background: s.backgroundColor, want,
          padding: l.padding, radius: l.borderTopLeftRadius, weight: l.fontWeight, shadow: l.boxShadow, label: c.textContent };
      };
    });
    const cover = await f.evaluate(() => { window.t1Drag('dragenter', { file: true }); window.t1Drag('dragover', { file: true }); return window.t1Cover(); });
    check(cover.shown && /^none/.test(cover.border) && cover.outline === 'none' && cover.background === cover.want && cover.padding === '4px 8px' && cover.radius === '4px'
      && cover.weight === '400' && cover.shadow === 'none' && cover.label === 'Drop to attach as context',
    'the drop cover is drawn as in the Claude Code panel\'s new look: VS Code\'s drop colour, no frame, and a small label of regular weight with no shadow', cover);
    await shot('pt04-drop-cover', { features: ['drop cover'], part: EDITOR,
      expect: 'An empty conversation (the OpenCode wordmark and its recent sessions) covered all over by VS Code\'s drop colour, a translucent grey in Dark Modern, with no frame or dashed line round the edge; in the middle of the page a small label "Drop to attach as context" in regular weight with a little padding, on an opaque fill a little lighter than the page\'s own background and so darker than the grey cover round it, with no shadow. The label sits over whatever is in the middle of the page.' });
    await f.evaluate(() => window.t1Drag('dragleave'));
    const src = pathToFileURL(path.join(folder, 'src')).href;
    const dropped = await f.evaluate((uri) => { const over = window.t1Drag('dragover', { uri }); window.t1Drag('drop', { uri }); return over; }, src);
    const named = await until(() => f.evaluate(() => { const v = document.getElementById('input').value; return /(^|\s)@src\/\s/.test(v) ? v : null; }), 10000);
    check(dropped && !!named, 'a folder dragged from the Explorer and dropped on the page goes into the box as @src/, with its slash', { dropped, named, box: await f.inputValue('#input') });
    await f.evaluate(() => { delete window.t1Drag; delete window.t1Cover; });
    await f.fill('#input', '');
  });

  // PT5. A problem whose words have a slash keeps its whole name, on its card and on the sent message.
  await part('the problem card checks', async () => {
    const { f } = await openNew();
    if (!f) return;
    const file = path.join(folder, 'notes.txt');
    /* VS Code works out a file's code actions only once the file is open. */
    const ran = await call(`const uri = vscode.Uri.file(arg[0]);
      await vscode.workspace.openTextDocument(uri);
      const c = vscode.languages.createDiagnosticCollection("shared-page");
      c.set(uri, [new vscode.Diagnostic(new vscode.Range(0, 0, 0, 4), arg[1], vscode.DiagnosticSeverity.Error)]);
      globalThis.__pageTonightProblems = c;
      const all = (await vscode.commands.executeCommand("vscode.executeCodeActionProvider", uri, new vscode.Range(0, 0, 0, 4))) || [];
      const fix = all.find((x) => x.title === "Fix with Agent Tower");
      if (!fix || !fix.command) return { titles: all.map((x) => x.title) };
      await vscode.commands.executeCommand(fix.command.command, ...(fix.command.arguments || []));
      return { ran: true };`, [file, PROBLEM]);
    const named = `Problem: ${PROBLEM}`;
    const card = await until(async () => { const c = await chips(f); return c.some((x) => x.name === named) ? c : null; }, 15000);
    check(!!ran && ran.ran === true && !!card, 'Fix with Agent Tower on a problem whose words have a slash puts a card of its whole name above the box', { ran, card: card || await chips(f) });
    const went = await send(f);
    const sent = await sentCards(f);
    check(went && sent.some((c) => c.name === named && c.tip === named) && !sent.some((c) => c.name === 'b here'),
      'sent, the message\'s card keeps the problem\'s whole name, slash and all, in its words and its hover, as OpenCode\'s engine names a text an editor command attached', { went, sent });
    await shot('pt05-problem-card-sent', { features: ['editor text name'], part: EDITOR,
      expect: `The last message you sent reads "Fix this problem in @notes.txt#L1"; above its words a card with a file icon and a name starting "Problem: Expected", which a sent card no wider than 14em ends with "…" where it runs out of room, and not "b here". The reply under it starts "${named} reads:", the whole name with its slash, then what the problem says and the selection notes.txt:1.` });
    await call('if (globalThis.__pageTonightProblems) { globalThis.__pageTonightProblems.dispose(); delete globalThis.__pageTonightProblems; } return true;').catch(() => {});
  });

  // PT6. The page's right-click menu on a file link and on words selected in a reply.
  await part('the page menu checks', async () => {
    const { f } = await openNew();
    if (!f) return;
    const went = await send(f, 'Demo: page-paths');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.files.action.collapseExplorerFolders").then(() => {}, () => {}); return true;').catch(() => {});
    const link = f.locator('#log .msg.reply a.file-link[data-path$="README.md"]').last();
    /* The menu checks need the reply and its link; without them they stop here, saying so, rather than at a click that
       waits for a link that never comes. */
    const linked = await link.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false);
    if (!check(went && linked, 'the message whose reply names files is sent and answered, its reply showing a link to README.md',
      { went, linked, status: await f.evaluate(() => document.body.dataset.status).catch(() => null), users: await users(f).catch(() => null) })) return;
    await link.scrollIntoViewIfNeeded().catch(() => {});
    await link.click({ button: 'right' });
    const onLink = await menuWith('Reveal in Explorer View');
    check(onLink.items.includes('Reveal in Explorer View') && onLink.items.includes('Copy Link'), 'a right-click on a file link in a reply offers Reveal in Explorer View and Copy Link', onLink.items);
    await shot('pt06-link-menu', { features: ['page menu'],
      expect: 'Over the chat tab, VS Code\'s context menu next to the README.md link in the last reply, with Reveal in Explorer View and Copy Link among its items.' });
    if (await onLink.hit.count()) await viaUi('agentTower.chat.revealLink', () => pickMenuItem(page, onLink.hit, { what: 'Reveal in Explorer View' }));
    else await page.keyboard.press('Escape');
    await menuGone();
    const shown = await until(() => page.evaluate(() => {
      const view = document.querySelector('.explorer-folders-view');
      const rows = [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].filter((r) => r.classList.contains('selected') || r.classList.contains('focused'));
      const names = rows.map((r) => r.getAttribute('aria-label') || r.textContent);
      return view && view.getClientRects().length && names.some((n) => /README\.md/.test(n)) ? names : null;
    }), 10000);
    const said = await toasts();
    check(!!shown && !said.some((x) => /not a function|error/i.test(x)), 'Reveal in Explorer View shows README.md picked in the Explorer, with no error notice', { shown, said });
    await shot('pt07-revealed', { features: ['page menu'],
      expect: 'The Explorer is open in the side bar with README.md picked (highlighted) in its list; the chat tab with the reply that names README.md is still in the editor area; no notification about an error.' });

    const at = await f.evaluate((words) => {
      const r = [...document.querySelectorAll('#log .msg.reply')].pop();
      const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.nodeValue.indexOf(words);
        if (i < 0) continue;
        const g = document.createRange();
        g.setStart(n, i);
        g.setEnd(n, i + words.length);
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(g);
        const b = g.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }
      return null;
    }, 'describes the project');
    /* The right button gives the page the focus back from the Explorer, and the page's handling of that runs in a task
       of its own, which may come before or after VS Code has asked the page for its menu. The check puts it between
       them every time: as the menu is asked for, it gives the page a focus event and runs at once the tasks of no delay
       that the page's handlers start, then notes where the focus is and what is selected, before the event goes on
       to the page's menu and to VS Code. */
    await f.evaluate(() => {
      window.__menuHeld = null;
      const hold = () => {
        window.removeEventListener('contextmenu', hold, true);
        const later = window.setTimeout;
        const due = [];
        window.setTimeout = (fn, ms, ...args) => {
          if (typeof fn === 'function' && !(ms > 0)) { due.push(() => fn(...args)); return 0; }
          return later.call(window, fn, ms, ...args);
        };
        try { window.dispatchEvent(new FocusEvent('focus')); } finally { window.setTimeout = later; }
        for (const run of due) run();
        const a = document.activeElement;
        window.__menuHeld = { ran: due.length, at: a === document.getElementById('input') ? 'message box' : a ? a.id || a.tagName : '', words: String(getSelection()) };
      };
      window.addEventListener('contextmenu', hold, true);
    });
    const frame = at ? await (await f.frameElement()).boundingBox() : null;
    if (frame) await page.mouse.click(frame.x + at.x, frame.y + at.y, { button: 'right' });
    const context = await f.evaluate(() => document.body.dataset.vscodeContext || '');
    const onWords = await menuWith('Quote Reply Text');
    const held = await f.evaluate(() => {
      const a = document.activeElement;
      return { then: window.__menuHeld, at: a === document.getElementById('input') ? 'message box' : a ? a.id || a.tagName : '', words: String(getSelection()) };
    });
    check(!!held.then && held.then.ran > 0 && held.then.at !== 'message box' && held.then.words === 'describes the project'
      && held.at !== 'message box' && held.words === 'describes the project' && onWords.items.includes('Quote Reply Text'),
    'given the focus back as the right button opens its menu on words selected in a reply, the page keeps the focus where the press put it and keeps the words selected, and VS Code\'s menu opens, rather than the focus going to the message box', { held, items: onWords.items });
    await shot('pt06b-words-menu', { features: ['menu on selected words'],
      expect: 'Over the chat tab, VS Code\'s context menu next to the words "describes the project" in the last reply, with Quote Reply Text among its items; those words are still shown selected (a grey highlight) beside the menu, with the page\'s small Quote button over them. The message box at the bottom is empty, with no caret in it and no focus border. Not: the words no longer highlighted, or a caret or focus border in the message box.' });
    check(onWords.items.includes('Quote Reply Text'), 'a right-click on words selected in a reply offers Quote Reply Text', onWords.items);
    /* The item is clicked as a person clicks it: VS Code's menu takes a press on one of its items only from 100ms after
       it is drawn, so that letting go of the right button that opened it picks nothing, and the click is made again
       while the menu stays open (lib/menu-pick.js). */
    if (await onWords.hit.count()) await viaUi('agentTower.chat.quoteSelection', () => pickMenuItem(page, onWords.hit, { what: 'Quote Reply Text' }));
    else await page.keyboard.press('Escape');
    await menuGone();
    const quoted = await until(() => f.evaluate(() => { const v = document.getElementById('input').value; return /^> describes the project/.test(v) ? v : null; }), 10000);
    let straight = null;
    if (!quoted) {
      let ctx = {};
      try { ctx = JSON.parse(context); } catch (_) { ctx = {}; }
      await call('return vscode.commands.executeCommand("agentTower.chat.quoteSelection", arg);', { ...ctx, webview: 'agentTower.chat.chat' }).catch((e) => { straight = String(e.message); });
      straight = straight || await f.inputValue('#input');
    }
    check(!!quoted, 'Quote Reply Text quotes the selected words in the box of that page', { quoted, box: await f.inputValue('#input'), context, straight });
    await f.fill('#input', '');
  });

  // PT7. A question answered in the page keeps its answer picked once its tab is closed and opened again.
  await part('the answered question checks', async () => {
    const { id, f } = await openNew();
    if (!f) return;
    await f.fill('#input', 'Use the question tool to ask me whether I prefer red or blue.');
    await f.press('#input', 'Enter');
    const asked = await until(() => f.evaluate(() => !!document.querySelector('#log .question:not(.settled) label.q-option') || null), 20000);
    if (asked) {
      await f.evaluate(() => {
        const card = [...document.querySelectorAll('#log .question:not(.settled)')].pop();
        const pick = [...card.querySelectorAll('label.q-option')].find((l) => /blue/i.test(l.textContent));
        if (pick) pick.querySelector('input').click();
        card.querySelector('.q-submit').click();
      });
    }
    await idle(f);
    const answered = () => f.evaluate(() => [...document.querySelectorAll('#log .question.settled')].map((q) => ({ result: (q.querySelector('.perm-result') || {}).textContent || '',
      picked: [...q.querySelectorAll('input:checked')].map((i) => i.closest('label') ? i.closest('label').textContent.trim() : i.value) })));
    const before = await until(async () => { const a = await answered(); return a.length ? a : null; }, 10000);
    check(!!before && /Blue/.test(before[0].result) && before[0].picked.some((p) => /Blue/.test(p)), 'the question answered in the page shows Blue picked', before);
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
      await vscode.window.tabGroups.close(tabs); return true;`, id);
    await until(async () => !(await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);', id)), 10000);
    const source = (await ext('return api.test.source ? api.test.source.id : "";').catch(() => '')) || 'opencode';
    await call('return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: arg[0], sessionId: arg[1] });', [source, id]);
    const g = await frameWith(page, '#input', 30000, id);
    const after = g ? await until(() => g.evaluate(() => {
      const q = [...document.querySelectorAll('#log .question.settled')].pop();
      return q ? { result: (q.querySelector('.perm-result') || {}).textContent || '', picked: [...q.querySelectorAll('input:checked')].map((i) => i.closest('label') ? i.closest('label').textContent.trim() : i.value) } : null;
    }), 20000) : null;
    check(!!after && /Blue/.test(after.result) && after.picked.some((p) => /Blue/.test(p)),
      'with its tab closed and the conversation opened again from Agent Tower, the answered question still shows Blue picked', { before, after });
    await shot('pt08-question-reopened', { features: ['answered question kept'], part: EDITOR,
      expect: 'The conversation opened again in a tab: its answered question box reads "Answered" with the Blue choice ticked and Red not, and the reply under it reads "Blue".' });
  });

  /* VS Code's quick pick over the window while it is open: its title, its box's placeholder and its rows. */
  const picker = () => page.evaluate(() => {
    const w = document.querySelector('.quick-input-widget');
    if (!w || !w.getClientRects().length || getComputedStyle(w).display === 'none') return null;
    return { title: (w.querySelector('.quick-input-title') || {}).textContent || '', placeholder: (w.querySelector('input') || {}).placeholder || '',
      rows: [...w.querySelectorAll('.monaco-list-row')].map((r) => r.getAttribute('aria-label') || r.textContent) };
  });
  /* The OpenCode model the window keeps for new OpenCode conversations; with `model`, keeps that one ('' to forget it). */
  const kept = (model) => ext(model === undefined ? 'return api.test.openCodeKept();' : 'return api.test.openCodeKept(arg);', model);
  /* Whether a reply in `f`'s log has `word` once the turn is over. */
  const replied = (f, word) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => r.innerText.includes(w))) || null, word), 30000);

  // PT8. With no model set for new OpenCode conversations and none used last, the first message asks for a model.
  await part('the first model checks', async () => {
    const was = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("openCodeNewConversationModel");');
    const keptWas = await kept();
    try {
      await setting('agentTower.chat.openCodeNewConversationModel', undefined);
      /* A model stored by an earlier pick would be used without asking. */
      await kept('');
      const { f } = await openNew();
      if (!f) return;
      const words = 'Reply with only the word chosen.';
      await f.fill('#input', words);
      await f.press('#input', 'Enter');
      const asked = await until(async () => { const p = await picker(); return p && p.rows.length ? p : null; }, 20000) || await picker();
      check(!!asked && asked.title === 'Choose a model' && asked.placeholder === 'Model for new conversations' && asked.rows.some((r) => /Fake Large/.test(r)),
        'with no model set for new OpenCode conversations and none used last, the first message of a new one asks for a model before it goes', asked);
      await shot('pt09-choose-model', { features: ['first model choice'],
        expect: 'At the top of the window VS Code\'s picker titled "Choose a model", its box reading "Model for new conversations" in grey, listing the models with their ids and context windows (Fake Small fake/fake-small 32K context first and lit, Fake Large, the Fake Geo pair and others). Behind it the new conversation, with no message in its log; its box is empty while the picker is open.' });
      await page.keyboard.press('Escape');
      const back = await until(() => f.evaluate((w) => (document.getElementById('input').value === w ? true : null), words), 10000);
      const notice = await until(async () => { const s = await toasts(); return s.find((x) => /Couldn't send the message: choose a model first\./.test(x)) || null; }, 10000);
      check(!!back && !!notice && (await users(f)) === 0, 'dismissed, the message is not sent: its words are back in the box and a notice says a model is needed first', { back, notice, users: await users(f) });
      await call('return vscode.commands.executeCommand("notifications.clearAll");').catch(() => {});
      await f.press('#input', 'Enter');
      const again = await until(picker, 20000);
      if (again) {
        await page.keyboard.type('Fake Large');
        await sleep(400);
        await page.keyboard.press('Enter');
      }
      const ran = await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((r) => /chosen/.test(r.innerText))) || null), 30000);
      const inSetting = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("openCodeNewConversationModel");');
      const keptNow = await kept();
      check(!!again && !!ran && !inSetting && keptNow === 'fake/fake-large', 'once picked, the message is sent with it, the model is the last one used, and no setting is written', { again: !!again, ran, inSetting, keptNow });
    } finally {
      await setting('agentTower.chat.openCodeNewConversationModel', was || 'fake/fake-small');
      await kept(keptWas).catch(() => {});
    }
  });

  // PT9. At agentTower.chat.engine auto the model picked at the first message is the last one used, the setting of new
  // OpenCode conversations left empty; the next new OpenCode conversation starts with the model picked.
  await part('the first model kept apart', async () => {
    const was = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("openCodeNewConversationModel");');
    const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
    const keptWas = await kept();
    try {
      await setting('agentTower.chat.engine', 'auto');
      await setting('agentTower.chat.openCodeNewConversationModel', undefined);
      await kept('');
      const first = await openNew(NEW_OPENCODE);
      if (!first.f) return;
      await first.f.fill('#input', 'Reply with only the word apart.');
      await first.f.press('#input', 'Enter');
      const asked = await until(async () => { const p = await picker(); return p && p.rows.length ? p : null; }, 20000);
      if (asked) {
        await page.keyboard.type('Fake Large');
        await sleep(400);
        await page.keyboard.press('Enter');
      }
      const ran = await replied(first.f, 'apart');
      const inSetting = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("openCodeNewConversationModel");');
      const keptNow = await kept();
      check(!!asked && asked.title === 'Choose a model' && !!ran && !inSetting && keptNow === 'fake/fake-large',
        'at engine auto the model picked at the first message is kept for OpenCode conversations and the setting of new ones stays empty', { asked, ran, inSetting, keptNow });

      const next = await openNew(NEW_OPENCODE);
      if (!next.f) return;
      const onModel = await until(async () => { const s = await ext('return api.test.snapshot(arg);', next.id); return s && s.model === 'fake/fake-large' ? s.model : null; }, 10000);
      await next.f.fill('#input', 'Reply with only the word again.');
      await next.f.press('#input', 'Enter');
      const went = await replied(next.f, 'again');
      const askedAgain = await picker();
      check(!!onModel && !!went && !askedAgain && (await users(next.f)) === 1,
        'the next new OpenCode conversation uses the model picked before and sends its first message without asking again', { onModel, went: !!went, askedAgain });
    } finally {
      if (await picker()) await page.keyboard.press('Escape');
      await setting('agentTower.chat.engine', engineWas === undefined ? null : engineWas);
      await setting('agentTower.chat.openCodeNewConversationModel', was || 'fake/fake-small');
      await kept(keptWas).catch(() => {});
    }
  });

  return parts;
}

module.exports = { run, solidPng };
