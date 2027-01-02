// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's message, delivered through the source's deliverAnswer(). It goes into the conversation without the
 * message box, whose draft stays as it was; during a turn it waits in the queue under the line naming the supervisor
 * and comes once the turn is over. It is the user's message: the page draws it in the user's own box, with a purple bar
 * down its left edge in place of the blue one (which stays with agentTower.chat.userMessageEdge off), small grey words
 * under it, "Sent by <supervisor>", whose name opens the supervisor's conversation, and, on a purple patch, the
 * sentences the supervisor added itself. Those words follow VS Code's display language unless the setting names one.
 * The light theme is checked too, then a high contrast theme, where the text keeps the theme's own colour and the
 * supervisor's sentences their purple fill, and a narrow log, where the words wrap. The supervisor here is another of
 * this extension's conversations, so that its link can be followed in this window. A message of the user's own sent
 * during a turn is held at the end of the conversation the same way, with Remove from queue, Edit and Send now on hover
 * as on Claude Code's panel; each button is pressed in turn, and Esc removes a queued message and puts its words back
 * in the box.
 */
const SCHEME = 'agenttowerchat-session:';
const EDITOR = '#workbench\\.parts\\.editor';
const LIGHT = 'Default Light Modern';
const DARK = 'Default Dark Modern';
const CONTRAST = 'Default High Contrast';
const KEY = 'supervisorBadgeLanguage';
const DRAFT = 'half-written note, not to be sent yet';
const DRAFT2 = 'a second draft that stays put';
const EN_BODY = ['The build on main is green again.', "Run the unit tests next and post the count. (the supervisor's arrangement)", 'Reply with only the word two.'];
const QUEUED_BODY = ['Check the logs once this turn is over.', 'Reply with only the word four.'];
const ZH_BODY = ['主干上的构建又通过了。', '先把单元测试跑一遍，再把通过的条数告诉我。（主管的安排）', '有审批我来点。'];
/* The purple bar of a supervisor's message: PURPLE_LIGHT in a light theme, PURPLE in every other theme. */
const PURPLE = 'rgb(192, 132, 252)';
const PURPLE_LIGHT = 'rgb(124, 58, 237)';
/* Scrolls the log, and only the log, so that the latest supervisor's message sits in the middle of the part above the
   bottom bar, as the page's own scrollLogTo does: scrollIntoView would also scroll VS Code's frame around the page. */
const centreLast = (frame) => frame.evaluate(() => {
  const ms = document.querySelectorAll('#log .msg.user.supervisor');
  const log = document.getElementById('log'), bottom = document.getElementById('bottom');
  const l = log.getBoundingClientRect(), r = ms[ms.length - 1].getBoundingClientRect();
  log.scrollTop += (r.top + r.height / 2) - (l.top + (l.height - bottom.offsetHeight) / 2);
});

/* t: { page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, chatUris, front, real } = t;
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const helpers = require('./window').helpers(call);
  const setting = (value) => helpers.setting('agentTower.chat.supervisorBadgeLanguage', value);
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  /* The pointer goes to the activity bar's edge before each picture, so that no button looks hovered. */
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  const turnMs = real ? 240000 : 30000;
  const deliver = (id, text, key) => ext('return api.test.source.deliverAnswer(arg.id, arg.text, { deliveryId: arg.key });', { id, text, key }, 20000);
  /* The supervisor is an OpenCode conversation, so its key on the first line is opencode:<session id>. */
  const signed = (id, title, lines) => `Sent by the supervisor "${title}" (${id}) for the user:\n${lines.join('\n')}`;

  /* Opens a new conversation in one editor group across the window: its page and its session id. A new chat tab opens in
     a group of its own beside the editor (agentTower.chat.lockEditorGroups), so the groups are joined again after it. */
  const fresh = async () => {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await sleep(500);
    const f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    return { f, id };
  };
  const idle = (f) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null), turnMs);
  const say = async (f, text) => {
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    await until(() => f.evaluate((w) => [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === w) || null, text), 15000);
    return idle(f);
  };
  const setBox = (f, text) => f.evaluate((v) => {
    const i = document.getElementById('input');
    i.value = v;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
  /* What the page shows of the supervisor's messages, the queue and the message box. */
  const look = (f) => f.evaluate(() => {
    const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
    const log = document.getElementById('log');
    const kids = [...log.children];
    const sups = [...log.querySelectorAll('.msg.user.supervisor:not(.queued-msg)')].map((m) => {
      const box = m.querySelector('.user-box'), by = m.querySelector('.relay-by'), name = m.querySelector('a.relay-name');
      const time = m.querySelector('.time'), own = m.querySelector('.sup-own');
      return {
        at: kids.indexOf(m), session: name ? name.dataset.session : '', lang: by ? by.lang : '', full: by ? by.textContent : '', name: name ? name.textContent : '',
        byShown: shown(by), byUnder: !!by && by.getBoundingClientRect().top >= box.getBoundingClientRect().bottom - 1,
        byFg: by ? getComputedStyle(by).color : '', byLines: by ? Math.round(by.getBoundingClientRect().height / parseFloat(getComputedStyle(by).lineHeight)) : 0,
        own: [...m.querySelectorAll('.sup-own')].map((e) => e.textContent), ownTips: [...m.querySelectorAll('.sup-own')].map((e) => e.title), body: m.querySelector('.bubble').textContent,
        timeShown: !!time && time.getClientRects().length > 0,
        bar: getComputedStyle(box).borderLeftColor, barWidth: getComputedStyle(box).borderLeftWidth, tint: getComputedStyle(box).backgroundColor,
        ownTint: own ? getComputedStyle(own).backgroundColor : '', ownPad: own ? `${getComputedStyle(own).paddingLeft} ${getComputedStyle(own).paddingRight}` : '',
        ownFg: own ? getComputedStyle(own).color : '', words: getComputedStyle(m.querySelector('.bubble')).color,
      };
    });
    const own = [...log.querySelectorAll('.msg.user:not(.supervisor):not(.queued-msg)')].map((m) => ({ at: kids.indexOf(m), text: m.querySelector('.bubble').textContent,
      timeLeft: Math.round(m.querySelector('.time').getBoundingClientRect().left), timeShown: m.querySelector('.time').getClientRects().length > 0,
      bar: getComputedStyle(m.querySelector('.user-box')).borderLeftColor, barWidth: getComputedStyle(m.querySelector('.user-box')).borderLeftWidth,
      words: getComputedStyle(m.querySelector('.bubble')).color, tint: getComputedStyle(m.querySelector('.user-box')).backgroundColor }));
    const grey = (() => { const d = document.createElement('div'); d.style.cssText = 'color: var(--vscode-descriptionForeground); position: absolute;'; log.append(d); const c = getComputedStyle(d).color; d.remove(); return c; })();
    /* What a 3px bar computes to on this page: zoomed out, as on a macOS runner, a border is drawn in whole device
       pixels, 3px at level -2 coming to 2.88px. */
    const bar3 = (() => { const d = document.createElement('div'); d.style.cssText = 'border-left: 3px solid; position: absolute;'; log.append(d); const w = getComputedStyle(d).borderLeftWidth; d.remove(); return w; })();
    /* The colours the page resolves: the icon's colour that tints your message (`blue`, an OpenCode page's) and the
       page's mark of its bar (`focus`), the page background and the input background. */
    const probe = document.createElement('div');
    probe.style.cssText = 'color: var(--at-page-logo); background: var(--page-bg); position: absolute; width: 0; height: 0;';
    const probe2 = document.createElement('div');
    probe2.style.cssText = 'color: var(--at-page-mark); background: var(--vscode-input-background); position: absolute; width: 0; height: 0;';
    /* The fill the Claude Code panel's new look gives a message: its text colour a tenth of the way into the page, 7%
       in a light theme. */
    const probe3 = document.createElement('div');
    const ink = document.body.classList.contains('vscode-light') ? 'oklab(from var(--vscode-foreground) min(l, max(0.5, (l - 0.73) * 1000)) a b) 7%'
      : 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - 0.45) * 1000, 0.79)) a b) 10%';
    probe3.style.cssText = `background: color-mix(in srgb, ${ink}, var(--page-bg)); position: absolute; width: 0; height: 0;`;
    log.append(probe, probe2, probe3);
    const blue = getComputedStyle(probe).color, pageBg = getComputedStyle(probe).backgroundColor;
    const focus = getComputedStyle(probe2).color, inputBg = getComputedStyle(probe2).backgroundColor;
    const panelFill = getComputedStyle(probe3).backgroundColor;
    probe.remove();
    probe2.remove();
    probe3.remove();
    const replies = [...log.querySelectorAll('.msg.reply')].map((m) => ({ at: kids.indexOf(m), text: m.textContent }));
    /* What comes after the queue in the log, by id or class, and what comes right before it. */
    const queuedAfter = () => { const out = []; for (let e = document.getElementById('queued').nextElementSibling; e; e = e.nextElementSibling) out.push(e.id || e.className); return out; };
    const queuedBefore = () => { const e = document.getElementById('queued').previousElementSibling; return e ? e.id || e.className : ''; };
    return {
      sups, own, replies, blue, pageBg, focus, inputBg, panelFill, grey, bar3, users: log.querySelectorAll('.msg.user:not(.queued-msg)').length, input: document.getElementById('input').value, status: document.body.dataset.status,
      /* The queue: the log's last row, right under the working line; each message in it is drawn as your message's
         box, with a dashed edge and Queued. */
      queued: [...document.querySelectorAll('#queued .queued-msg')].map((c) => ({ sup: c.classList.contains('supervisor'), from: ((c.querySelector('.queued-from') || {}).textContent || '').trim(),
        edge: getComputedStyle(c.querySelector('.user-box')).borderTopStyle, bar: getComputedStyle(c.querySelector('.user-box')).borderLeftColor,
        barWidth: getComputedStyle(c.querySelector('.user-box')).borderLeftWidth, state: ((c.querySelector('.queued-state') || {}).textContent || '').trim(),
        text: (c.querySelector('.bubble') || {}).textContent || '', after: queuedAfter(), before: queuedBefore(), last: queuedAfter().length === 0 && queuedBefore() === 'status' })),
      line: log.textContent.includes('Sent by the supervisor'), width: log.clientWidth, light: document.body.classList.contains('vscode-light'),
      contrast: document.body.classList.contains('vscode-high-contrast'), fg: getComputedStyle(document.body).color,
    };
  });
  const toLast = (f) => f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });

  // S1. The supervisor: another conversation of this extension, with one message so that it is listed, named Fleet lead.
  //     The words under a relayed message name the supervisor by its title in the list now, as a sender is named.
  const lead = await fresh();
  check(!!lead.f && !!lead.id, 'a conversation opens to stand in for the supervisor', lead.id);
  if (!lead.f || !lead.id) return;
  await say(lead.f, 'Reply with only the word lead.');
  const named = async (title) => {
    await ext('return api.test.rename(arg.id, arg.title);', { id: lead.id, title });
    return until(async () => (((await ext('return api.test.source.listConversations();')) || []).find((c) => c.sessionId === lead.id) || {}).title === title || null, 10000);
  };
  check(!!(await named('Fleet lead')), 'the supervisor is listed as Fleet lead');

  // S2. The conversation the supervisor looks after, with a message of the user's own in English.
  let { f: chat, id } = await fresh();
  check(!!chat && !!id && id !== lead.id, 'a second conversation opens for the supervisor\'s messages', { id, lead: lead.id });
  if (!chat || !id) return;
  await say(chat, 'Reply with only the word one.');

  // S3. A supervisor's message while a draft is in the message box.
  await setBox(chat, DRAFT);
  const r1 = await deliver(id, signed(`opencode:${lead.id}`, 'Fleet lead', EN_BODY), 'window-supervisor-1');
  const after1 = await until(async () => { const l = await look(chat); return l.sups.length === 1 && l.status === 'idle' && l.replies.some((r) => /two/.test(r.text)) ? l : null; }, turnMs);
  check(!!r1 && r1.outcome === 'submitted' && !!after1 && after1.input === DRAFT,
    "a supervisor's message is sent and answered, and the draft in the message box is kept", { r1, after1 });
  const s1 = after1 && after1.sups[0];
  const mine = after1 && after1.own[0];
  check(!!s1 && !after1.line && s1.session === lead.id && s1.body === EN_BODY.join('\n')
    && s1.own.length === 1 && s1.own[0] === EN_BODY[1] && s1.ownTint !== s1.tint && s1.ownTips[0] === 'Added by the supervisor itself, not your words',
  "the page leaves out the supervisor's first line, keeps its words, and gives the sentence the supervisor added a patch of its own, whose hover says the supervisor added it", s1);
  /* It is the user's message: drawn in the user's own box, with its time in front and a purple bar where the user's
     own have the blue one. */
  check(!!s1 && !!mine && s1.timeShown && mine.timeShown && s1.tint === mine.tint && s1.words === mine.words
    && s1.bar === PURPLE && s1.barWidth === after1.bar3 && mine.barWidth === after1.bar3,
  "it is drawn in the user's own box: the same fill and words' colour, its time, and a purple bar as wide as the user's blue one", { s1, mine });
  /* With agentTower.chat.userMessageEdge off the user's own messages lose their bar; the supervisor's keeps it. A Claude
     Code or OpenCode page leaves a clear 1px edge where the bar was, as the panel draws a message's edge. */
  await helpers.setting('agentTower.chat.userMessageEdge', false);
  const barless = (o) => !!o && (o.barWidth === '0px' || /^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(o.bar));
  const edgeOff = await until(async () => { const l = await look(chat); return barless(l.own[0]) ? l : null; }, 5000);
  check(!!edgeOff && edgeOff.sups[0].bar === PURPLE && edgeOff.sups[0].barWidth === edgeOff.bar3,
    "with agentTower.chat.userMessageEdge off the user's own message has no bar and the supervisor's keeps its 3px purple one",
    edgeOff ? { own: [edgeOff.own[0].bar, edgeOff.own[0].barWidth], sup: [edgeOff.sups[0].bar, edgeOff.sups[0].barWidth] } : await look(chat));
  await helpers.setting('agentTower.chat.userMessageEdge', undefined);
  await until(async () => { const l = await look(chat); return l.own[0] && l.own[0].barWidth === l.bar3 ? l : null; }, 5000);
  check(!!s1 && s1.byShown && s1.byUnder && s1.byFg === after1.grey,
    "small grey words under it name the supervisor", s1);
  /* The colours of the user's own messages on this OpenCode page: the bar in the page's mark, OpenCode's blue, the
     fill mixing 18% of the icon's blue into the panel's message fill in a dark theme. */
  /* rgb(r, g, b) from 0 to 255, or color(srgb r g b) from 0 to 1 as a color-mix() resolves to. */
  const rgb = (c) => { const n = (String(c).match(/[\d.]+/g) || []).slice(0, 3).map(Number); return /^color\(srgb/.test(String(c)) ? n.map((x) => x * 255) : n; };
  const mixed = (a, b, share) => rgb(a).map((x, i) => x * share + rgb(b)[i] * (1 - share));
  const near = (c, want) => rgb(c).length === 3 && want.length === 3 && rgb(c).every((x, i) => Math.abs(x - want[i]) <= 2);
  check(!!mine && mine.bar === after1.focus && near(mine.tint, mixed(after1.blue, after1.panelFill, 0.18)),
    "the user's own message has the page's blue for its bar and a fill that mixes 18% of the icon's blue into the panel's message fill",
    { mine, focus: after1.focus, blue: after1.blue, fill: after1.panelFill, want: mixed(after1.blue, after1.panelFill, 0.18), sup: s1 && s1.tint });
  /* A supervisor's message folds as the user's do: at two lines, the three lines of this one fold behind Show more. */
  const foldTo = (n) => helpers.setting('agentTower.chat.foldedMessageLines', n);
  const supFold = () => chat.evaluate(() => { const m = [...document.querySelectorAll('#log .msg.user.supervisor')].pop(); const c = m && m.querySelector('.fold-clip');
    return m ? { folded: c.classList.contains('folded'), more: !m.querySelector('.fold-more').hidden, height: c.getBoundingClientRect().height, full: c.scrollHeight } : null; });
  check(!!(await supFold()) && !(await supFold()).folded, "at the default eight lines the supervisor's three-line message is shown whole", await supFold());
  await foldTo(2);
  const sf = await until(async () => { const x = await supFold(); return x && x.folded ? x : null; }, 5000);
  check(!!sf && sf.more && sf.full > sf.height, "with agentTower.chat.foldedMessageLines 2 the supervisor's three-line message folds behind Show more", sf || await supFold());
  await foldTo(undefined);
  await until(async () => { const x = await supFold(); return x && !x.folded ? x : null; }, 5000);
  check(!!s1 && s1.lang === 'en' && s1.full === 'Sent by Fleet lead' && s1.name === 'Fleet lead',
    "with VS Code in English, the words read Sent by and the supervisor's title", s1);
  await toLast(chat);
  await picture('sm1-supervisor-english-dark', { features: ['supervisor message', 'supervisor badge'],
    expect: `The chat tab with three messages: the user's "Reply with only the word one." in a box with a blue bar and a plainly blue background, its reply "one", then a second box like the user's, with the same blue background and its time in front of its words, but a purple bar down its left edge where the user's has a blue one. It holds the three lines of the supervisor's message; the middle one, ending "(the supervisor's arrangement)", sits on a purple patch in pale purple. Right under that box, in small grey words, "Sent by Fleet lead", "Fleet lead" in the link colour. There is no badge and no line starting "Sent by the supervisor". The reply "two" follows. The message box holds "${DRAFT}".` });

  // S4. A supervisor's message during a turn.
  await chat.fill('#input', 'Wait 6 seconds, then reply with only the word three.');
  await chat.press('#input', 'Enter');
  const busy = await until(async () => { const l = await look(chat); return l.status === 'working' ? l : null; }, 15000);
  await setBox(chat, DRAFT2);
  const r2 = await deliver(id, signed(`opencode:${lead.id}`, 'Fleet lead', QUEUED_BODY), 'window-supervisor-2');
  const waiting = await until(async () => { const l = await look(chat); return l.queued.some((q) => q.sup) ? l : null; }, 5000);
  check(!!busy && !!r2 && r2.outcome === 'submitted' && !!waiting && waiting.status === 'working' && waiting.sups.length === 1
    && waiting.queued.length === 1 && waiting.queued[0].from === 'Sent by Fleet lead' && waiting.queued[0].text === QUEUED_BODY.join('\n')
    && waiting.queued[0].last && waiting.queued[0].edge === 'dashed' && waiting.queued[0].state === 'Queued'
    && waiting.queued[0].bar === PURPLE && waiting.queued[0].barWidth === waiting.bar3,
  "during a turn a supervisor's message waits at the end of the conversation, a dashed box with its purple bar and Queued naming the supervisor, and is not yet one of its messages", { r2, waiting });
  await picture('sm2-supervisor-queued-dark', { features: ['supervisor message', 'queue'],
    expect: `A turn is running (a stop button at the right end of the message box). After the conversation's last row, the line that shows the turn working, and under it one queued message drawn as the user's own box with a purple bar and a dashed edge, "Queued" in small grey words at its top right, holding the words "Check the logs once this turn is over. Reply with only the word four.", with no purple fill; right under the box, in small grey words, "Sent by Fleet lead", and nothing under that. Nothing of it shows over the message box, which holds "${DRAFT2}".` });
  const after2 = await until(async () => { const l = await look(chat); return l.sups.length === 2 && l.status === 'idle' && l.replies.some((r) => /four/.test(r.text)) ? l : null; }, turnMs);
  const three = after2 && after2.replies.find((r) => /three/.test(r.text));
  check(!!after2 && !!three && after2.sups[1].at > three.at && after2.queued.length === 0 && after2.input === DRAFT2,
    "the queued message comes once the running turn has ended, after its reply, and the second draft is still in the box", after2);

  // S4b. A message of the user's own during a turn, held at the end of the conversation as Claude Code's panel holds one:
  //      on hover Queued gives way to Remove from queue, Edit and Send now. Edit puts its words back in the box, Remove
  //      takes it away, Send now stops the turn so that it goes at once, and taken up it is one message in the log; Esc
  //      drops the one held behind the turn it stops and puts its words back in the box.
  await setBox(chat, '');
  const heldRows = (f) => f.evaluate(() => [...document.querySelectorAll('#queued .queued-msg')].map((c) => {
    const st = c.querySelector('.queued-state'), acts = c.querySelector('.queued-actions');
    return { text: (c.querySelector('.bubble') || {}).textContent || '', can: 'canChange' in c.dataset, edge: getComputedStyle(c.querySelector('.user-box')).borderTopStyle,
      state: st ? st.textContent.trim() : '', stateShown: st ? getComputedStyle(st).opacity : '', actsShown: acts ? getComputedStyle(acts).opacity : '',
      acts: [...c.querySelectorAll('.queued-act')].map((b) => [b.dataset.action, b.getAttribute('aria-label'), b.title]) };
  }));
  const ownRows = (f, text) => f.evaluate((w) => [...document.querySelectorAll('#log .msg.user:not(.queued-msg) .bubble')].filter((b) => b.textContent === w).length, text);
  const longTurn = async (word) => {
    await chat.fill('#input', `Wait 20 seconds, then reply with only the word ${word}.`);
    await chat.press('#input', 'Enter');
    return until(async () => ((await look(chat)).status === 'working' ? true : null), 15000);
  };
  const holdOne = async (text) => {
    await chat.fill('#input', text);
    await chat.press('#input', 'Enter');
    return until(async () => { const r = await heldRows(chat); return r.length === 1 && r[0].text === text && r[0].can ? r[0] : null; }, 10000);
  };
  const press = (action) => chat.click(`#queued .queued-msg .queued-act[data-action="${action}"]`);
  const heldGone = () => until(async () => ((await heldRows(chat)).length === 0 ? true : null), 10000);
  const SIX = 'Reply with only the word six.';
  const busy5 = await longTurn('five');
  const six = await holdOne(SIX);
  const queuedHint = await chat.evaluate(() => document.getElementById('input').placeholder);
  check(!!busy5 && !!six && six.edge === 'dashed' && six.state === 'Queued' && (await ownRows(chat, SIX)) === 0 && queuedHint === 'Queue another message…',
    "during a turn your own message waits at the end of the conversation, a dashed box with Queued, not yet one of its messages, and the empty box reads Queue another message…", { six, queuedHint });
  await chat.hover('#queued .queued-msg');
  const hovered = await until(async () => { const r = await heldRows(chat); return r[0] && r[0].actsShown === '1' ? r[0] : null; }, 5000);
  check(!!hovered && hovered.stateShown === '0' && JSON.stringify(hovered.acts) === JSON.stringify([['remove', 'Remove from queue', 'Remove from queue'], ['edit', 'Edit', 'Edit'],
    ['send', 'Send now', 'Send now. OpenCode may stop what it’s doing.']]),
  "on hover Queued gives way to Remove from queue, Edit and Send now, as on Claude Code's panel", hovered || await heldRows(chat));
  await shot('sm2b-own-queued-hover', { part: EDITOR, features: ['queue', 'queued message buttons'],
    expect: 'A turn is running (a stop button at the right end of the message box). After the conversation\'s last row, the user\'s own message "Reply with only the word six." in the user\'s box with a blue bar and a dashed edge; at its top right, in place of "Queued", three small grey icon buttons in a row: a bin, a pencil and an up arrow. The message box is empty and reads "Queue another message…".' });
  await press('edit');
  const edited = await heldGone();
  const editedBox = await chat.evaluate(() => document.getElementById('input').value);
  check(!!edited && editedBox === SIX && (await ownRows(chat, SIX)) === 0, 'Edit takes the message back and puts its words in the message box', { editedBox });
  await setBox(chat, '');
  const SEVEN = 'Reply with only the word seven.';
  const seven = await holdOne(SEVEN);
  await chat.hover('#queued .queued-msg');
  await press('remove');
  const removed = await heldGone();
  check(!!seven && !!removed && (await chat.evaluate(() => document.getElementById('input').value)) === '' && (await ownRows(chat, SEVEN)) === 0,
    'Remove from queue takes the message away, leaving the box as it was', { seven });
  const EIGHT = 'Reply with only the word eight.';
  const eight = await holdOne(EIGHT);
  await chat.hover('#queued .queued-msg');
  await press('send');
  /* Where your message and the replies are in the log, and whether the turn is over. */
  const sentLook = () => chat.evaluate((w) => {
    const kids = [...document.getElementById('log').children];
    const mine = kids.filter((k) => k.matches('.msg.user:not(.queued-msg)') && ((k.querySelector('.bubble') || {}).textContent || '') === w);
    /* A reply's words, without the time before them. */
    const said = (word) => kids.findIndex((k) => k.matches('.msg.reply') && ((k.querySelector('.md') || {}).textContent || '').trim() === word);
    return { status: document.body.dataset.status, count: mine.length, at: mine.length ? kids.indexOf(mine[0]) : -1, reply: said('eight'), five: said('five') >= 0,
      held: document.querySelectorAll('#queued .queued-msg').length };
  }, EIGHT);
  let seen = null;
  const sentRows = await until(async () => { seen = await sentLook(); return seen.status === 'idle' && seen.reply >= 0 ? seen : null; }, turnMs);
  check(!!eight && !!sentRows && sentRows.count === 1 && sentRows.at >= 0 && sentRows.reply > sentRows.at && !sentRows.five && sentRows.held === 0,
    'Send now stops the running turn and the message goes at once: one message in the log, answered, and the stopped turn gives no reply', { eight: !!eight, rows: sentRows || seen });
  await toLast(chat);
  await picture('sm2c-own-sent-now', { features: ['queue', 'queued message buttons'],
    expect: 'The end of the conversation: the stopped turn (no reply "five"), then the user\'s own message "Reply with only the word eight." in the user\'s ordinary box with a blue bar and a solid edge, no dashed edge and no "Queued", followed by the reply "eight". The message box is empty.' });
  const TEN = 'Reply with only the word ten.';
  await longTurn('nine');
  const ten = await holdOne(TEN);
  await chat.press('#input', 'Escape');
  const stopped = await until(async () => { const l = await look(chat); return l.status === 'idle' && (await heldRows(chat)).length === 0 && l.input.trim() ? l : null; }, 15000);
  const unsentNote = await chat.evaluate(() => { const n = document.getElementById('note'); return n && !n.hidden ? n.textContent : ''; });
  check(!!ten && !!stopped && stopped.input.trim() === TEN && (await ownRows(chat, TEN)) === 0 && unsentNote === 'Your queued message wasn’t sent. It’s back in the message box.',
    'Esc stops the turn, drops the message held behind it and puts its words back in the empty box, saying it was not sent', stopped && { input: stopped.input, unsentNote });
  await picture('sm2d-own-unsent-back', { features: ['queue', 'queued message buttons'],
    expect: 'The turn was stopped (no reply "nine"); the message box holds "Reply with only the word ten." and, over it, a line reads "Your queued message wasn’t sent. It’s back in the message box." Nothing waits at the end of the conversation.' });
  await setBox(chat, DRAFT2);

  // S5. The badge follows VS Code's display language (English here), not the language of the user's messages; the setting picks one.
  for (const words of ['Say: 好的，先这样。', 'Say: 继续看日志。', 'Say: 先别动配置。']) await say(chat, words);
  await sleep(1000);
  const still = await look(chat);
  check(still.sups.length === 2 && still.sups.every((s) => s.lang === 'en' && s.full === 'Sent by Fleet lead'),
    "with the user's own messages in Chinese, the words stay in VS Code's display language", still.sups);
  await setting('chinese');
  const zh = await until(async () => { const l = await look(chat); return l.sups.every((s) => s.full === '由 Fleet lead 发来' && s.lang === 'zh-CN') ? l : null; }, 10000);
  check(!!zh, "with the setting at chinese, every one reads 由 … 发来; the supervisor's title stays as it is", zh && zh.sups);
  /* Renamed, the supervisor goes by its new title under its earlier messages too. */
  check(!!(await named('构建主管')), 'the supervisor is renamed 构建主管');
  const r3 = await deliver(id, signed(`opencode:${lead.id}`, '构建主管', ZH_BODY), 'window-supervisor-3');
  const after3 = await until(async () => { const l = await look(chat); return l.sups.length === 3 && l.status === 'idle' ? l : null; }, turnMs);
  const s3 = after3 && after3.sups[2];
  check(!!r3 && r3.outcome === 'submitted' && !!s3 && s3.full === '由 构建主管 发来' && s3.own.length === 1 && s3.own[0] === ZH_BODY[1]
    && after3.sups.every((s) => s.full === '由 构建主管 发来') && s3.ownTips[0] === '主管自己加的，不是你的原话' && after3.sups[0].ownTips[0] === '主管自己加的，不是你的原话',
  "a supervisor's message in Chinese reads 由 构建主管 发来, as the earlier ones now do, and its sentence marked （主管的安排） has its patch, whose hover, and the earlier ones', is in Chinese", after3 && after3.sups);
  await setting('auto');
  const auto = await until(async () => { const l = await look(chat); return l.sups.every((s) => s.lang === 'en' && /^Sent by /.test(s.full)) ? l : null; }, 10000);
  await setting('english');
  const en = await until(async () => { const l = await look(chat); return l.sups.every((s) => s.lang === 'en' && /^Sent by /.test(s.full)) ? l : null; }, 10000);
  await setting('chinese');
  const zh2 = await until(async () => { const l = await look(chat); return l.sups.every((s) => s.lang === 'zh-CN') ? l : null; }, 10000);
  check(!!auto && !!en && !!zh2, `the ${KEY} setting at auto follows VS Code's display language, and english or chinese puts every one in that language`, { auto: !!auto, en: !!en, zh: !!zh2 });
  await centreLast(chat);
  await picture('sm3-supervisor-chinese-dark', { features: ['supervisor message', 'supervisor badge', 'badge language'],
    expect: `In the lower part of the log, scrolled to its end, the latest supervisor's message, drawn in the user's own box: the same background as the user's Chinese messages above it ("Say: 先别动配置。" and the like) and its time in front of its words, with a purple bar down its left edge where theirs have a blue one. Its three lines; the middle one, "${ZH_BODY[1]}", sits on a purple patch in pale purple. Right under the box, small and grey, "由 构建主管 发来", "构建主管" in the link colour; any earlier supervisor's message in sight reads "由 构建主管 发来" under it too, the supervisor's name now.` });

  // S6. The supervisor's name opens its conversation.
  await chat.evaluate(() => { const b = document.querySelectorAll('#log a.relay-name'); b[b.length - 1].click(); });
  const opened = await until(async () => ((await inFront()) === lead.id ? true : null), 15000);
  check(!!opened, "a click on the supervisor's name brings the supervisor's tab to the front", { front: await inFront(), lead: lead.id });
  await front(`${SCHEME}/${id}`);
  chat = await until(async () => ((await inFront()) === id ? frameWith(page, '#input', 5000) : null), 20000);
  if (!chat) { check(false, 'the conversation comes back to the front'); return; }

  // S7. The light theme.
  await theme(LIGHT);
  const light = await until(async () => { const l = await look(chat); return l.light && l.sups.length === 3 ? l : null; }, 15000);
  check(!!light && light.own.length > 0 && light.own.every((o) => o.bar === light.focus && near(o.tint, mixed(light.blue, light.panelFill, 0.12))),
    "in the light theme the user's own messages have the page's deeper blue for their bar and a fill that mixes 12% of the icon's blue into the panel's message fill",
    light && { own: light.own.map((o) => [o.bar, o.tint]), focus: light.focus, want: mixed(light.blue, light.panelFill, 0.12) });
  check(!!light && light.sups.every((s) => s.bar === PURPLE_LIGHT && s.barWidth === light.bar3 && s.tint === light.own[0].tint) && light.sups[2].ownTint !== light.sups[2].tint,
    'in the light theme it keeps the user\'s own fill with the light purple bar, and the supervisor\'s sentence a purple patch', light && light.sups.map((s) => [s.bar, s.tint, s.ownTint]));
  await centreLast(chat);
  await picture('sm4-supervisor-chinese-light', { features: ['supervisor message', 'light theme'],
    expect: 'The light theme: the supervisor\'s message has the same pale blue background as the user\'s own messages, plainly bluer than the page, with a purple bar down its left edge where theirs have a blue one. The sentence ending "（主管的安排）" sits on a pale purple patch in dark purple. Under the box, small and grey, "由 构建主管 发来" with the name in the link colour. Every word reads clearly.' });
  await theme(CONTRAST);
  const hc = await until(async () => { const l = await look(chat); return l.contrast && !l.light && l.sups.length === 3 ? l : null; }, 15000);
  check(!!hc && hc.own.every((o) => o.tint === hc.pageBg && o.bar === hc.focus),
    "in a high contrast theme the user's own messages have the page's blue for their bar and no fill", hc && { own: hc.own.map((o) => [o.bar, o.tint]), page: hc.pageBg, focus: hc.focus });
  check(!!hc && hc.sups.every((s) => s.bar === PURPLE && s.barWidth === hc.bar3 && s.tint === hc.pageBg),
    "in a high contrast theme it is drawn in the user's own frame with no fill, its bar the purple of a dark theme",
    hc && { focus: hc.focus, sups: hc.sups.map((s) => [s.bar, s.barWidth, s.tint]) });
  /* There the supervisor's sentences have a purple fill and pale purple words, as in a dark theme. */
  check(!!hc && hc.sups.some((s) => s.own.length) && hc.sups.every((s) => !s.own.length || (s.ownTint === 'rgba(192, 132, 252, 0.24)' && s.ownFg === 'rgb(233, 213, 255)' && s.ownPad === '4px 4px')),
    "in a high contrast theme the supervisor's sentence has a purple fill and pale purple words, padded as in the other themes", hc && hc.sups.map((s) => [s.own.length, s.ownTint, s.ownFg, s.ownPad]));
  await picture('sm4b-supervisor-high-contrast', { features: ['supervisor message', 'high contrast theme'],
    expect: 'The high contrast theme on black: the supervisor\'s messages are framed as the user\'s own with no fill, but with a purple bar down the left edge where the user\'s own have the theme\'s focus colour, their lines in the theme\'s own bright text colour, and the sentence ending "（主管的安排）" sits on a purple patch in pale purple, with no dashed line under it. The words under each box are readable, the name in the theme\'s link colour. Everything reads clearly.' });
  await theme(DARK);
  await sleep(1000);

  // S8. A narrow log.
  await call(`const folder = vscode.workspace.workspaceFolders[0].uri;
    for (const name of ["README.md", "notes.txt"]) await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, name)), { viewColumn: vscode.ViewColumn.Beside, preview: false });
    return true;`);
  chat = await frameWith(page, '#input', 20000);
  const narrow = chat ? await until(async () => { const l = await look(chat); return l.width <= 480 && l.sups.length === 3 && l.sups.every((s) => s.byShown) ? l : null; }, 10000) : null;
  check(!!narrow && narrow.sups.every((s) => s.full === '由 构建主管 发来' && s.byLines === 1),
    "in a narrow log the words under each one still name the supervisor on one line", narrow || (chat && await look(chat)));
  if (chat) {
    await centreLast(chat);
    await picture('sm5-supervisor-narrow-dark', { features: ['supervisor message', 'narrow log'],
      expect: 'The editor area in three columns, the chat narrow in the left one. Each supervisor\'s message is a box like the user\'s own with a purple bar down its left edge, its lines wrapping normally in the narrow column, with the purple patch on the supervisor\'s sentence; under each, small and grey, "由 构建主管 发来", the latest in the middle of the log. Nothing is squeezed into a sliver.' });
    await chat.evaluate(() => { const b = document.querySelectorAll('#log a.relay-name'); b[b.length - 1].click(); });
    const opened2 = await until(async () => ((await inFront()) === lead.id ? true : null), 15000);
    check(!!opened2, "in a narrow log a click on the supervisor's name opens its conversation", { front: await inFront() });
  }
  await setting('auto');
  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText);
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
  void chatUris;
}

module.exports = { run };
