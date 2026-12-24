// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations through Agent Tower, on the fake backend. Two of this extension's conversations are
 * open, "Parser fix" and "Fix CI", and stand-ins for Claude Code Plus's and Codex Plus's sources are registered as the
 * protocol describes them. The Claude Code one has its SendMessage channel as well as Agent Tower's, and two
 * conversations: "Release work", with a red title colour in Agent Tower's session list, and "Fleet lead", which
 * supervises this extension's conversations. The Codex one has only Agent Tower's channel and a conversation,
 * "Docs pass", with no colour. The title colour does not colour a sender's mark: the marks take a fixed palette's
 * colours in turn, in the order the senders first write to the conversation.
 *
 * Parser fix sends Fix CI a message with the plugin's message_conversation tool: the fake backend plays the call and
 * runs the plugin's own message-tool.py, and Agent Tower confirms the call with this extension before it delivers. Then
 * each stand-in sends Fix CI one by writing a request into Agent Tower's request folder, the way the shared messaging.py
 * does. Fix CI's page draws each as its sender's message, like another member's in a group chat, not as the user's: a
 * round mark with the first letter of the sender's name in the palette's next colour (purple for its supervisor); above
 * the words, the sender's name, which opens its conversation, and the time; and the words in a grey bubble. The
 * pictures are taken in English and Chinese, in the dark and the light theme. The turns these messages start are not
 * the user's, and lastUserAt stays at the user's own last message. With agentTower.chat.opencode.askPermissions off,
 * tools run without asking, so the next message only goes into the message box. One that comes during a turn waits in
 * the queue under its sender's name, and scrolled past, a message's copy pinned over the log has its sender's bar. A
 * message of two lines shows both.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEME = 'agenttowerchat-session:';
const EDITOR = '#workbench\\.parts\\.editor';
const CC = 'fa4efa4e-1111-4000-8000-000000000001';
const LEAD = 'fa4efa4e-2222-4000-8000-000000000002';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const LIGHT = 'Default Light Modern';
const DARK = 'Default Dark Modern';

/* Registers the two stand-ins in the extension host and keeps their registrations in globalThis. */
const STAND_INS = `
  const e = vscode.extensions.getExtension('xnervwang.agent-tower');
  const core = (e.isActive ? e.exports : await e.activate()).agentTower;
  const g = globalThis.__agentTowerChatMessageStandIns = { got: [], regs: [] };
  const changed = new vscode.EventEmitter();
  const make = (id, label, list, more) => {
    const r = core.registerSource(Object.assign({
      protocol: 1, id, label, features: ['messages'].concat(more.features || []),
      planDir: () => arg.dir, planPath: () => null, sessionForTab: () => null,
      onDidFocus: new vscode.EventEmitter().event, onDidChangeConversations: new vscode.EventEmitter().event,
      listConversations: async () => list.map((c) => ({ sessionId: c.sessionId, title: c.title, cwd: arg.folder, state: 'idle', activity: 'stopped', running: true, lastActiveAt: Date.now() })),
      messaging: { generic: true, channels: more.channels || [], addressOf: (ch, sid) => 'name-' + sid.slice(0, 4), instructionFor: (ch, a) => 'Send it with SendMessage to "' + a + '".' },
      madeRequest: async () => true,
      canDeliver: (sid) => list.some((c) => c.sessionId === sid),
      deliverAnswer: async (sid, text) => { g.got.push({ id, sid, text }); return { outcome: 'submitted' }; },
    }, more.extra || {}));
    g.regs.push(r.registration);
    return { accepted: r.accepted, code: r.code || '', reason: r.reason || '' };
  };
  const lead = { sourceId: 'claude-code', sessionId: arg.lead, title: 'Fleet lead', lead: true, open: true };
  const cc = make('claude-code', 'Claude Code (stand-in)', [{ sessionId: arg.cc, title: 'Release work' }, { sessionId: arg.lead, title: 'Fleet lead' }],
    { channels: [{ id: 'claude-code-send-message', send: true, receive: true, reach: 'machine' }], features: ['stewards', 'stewardList'],
      extra: { stewardOf: (src) => (/^opencode(-plus)?$/.test(src) ? lead : null), stewardsOf: (src) => (/^opencode(-plus)?$/.test(src) ? [lead] : []), onDidChangeStewards: changed.event } });
  const codex = make('codex', 'Codex (stand-in)', [{ sessionId: arg.cx, title: 'Docs pass' }], {});
  changed.fire();
  return { cc, codex, features: core.features };`;
const DISPOSE = 'const g = globalThis.__agentTowerChatMessageStandIns; if (g) for (const r of g.regs) { try { if (r) r.dispose(); } catch (_) {} } return true;';

/* t: { page, call, ext, check, shot, until, sleep, frameWith, front, folder } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, front } = t;
  const { setting } = require('./window').helpers(call);
  const theme = (name) => setting('workbench.colorTheme', name);
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  const listed = async (id) => ((await ext('return api.test.source.listConversations();')) || []).find((c) => c.sessionId === id) || null;

  const core = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower; return { features: ap.features, version: ap.version };');
  const source = await ext('const s = api.test.source; return { features: s.features, messaging: s.messaging, made: typeof s.madeRequest };');
  /* The source id the extension registered (chat/src/host/source-id.js). */
  const OC = (await ext('return api.test.source.id;')) || 'opencode';
  check(!!core && core.features.includes('messages'), "Agent Tower lists 'messages' among its features", core);
  check(!!source && source.features.includes('messages') && source.messaging.generic === true && source.messaging.channels.length === 0 && source.made === 'function',
    "this extension's source uses only Agent Tower's channel and confirms requests with madeRequest", source);
  if (!core || !core.features.includes('messages')) return;
  const home = await call('return process.env.AGENT_WORK_PLAN_HOME || require("path").join(require("os").homedir(), ".agent-work-plan");');
  const mail = path.join(home, 'messages');

  // M1. The stand-ins, and Release work's title colour in Agent Tower's session list.
  const reg = await call(STAND_INS, { dir: path.join(home, 'stand-in-plans'), folder: t.folder, cc: CC, lead: LEAD, cx: CX });
  check(!!reg && reg.cc.accepted && reg.codex.accepted, 'the stand-ins for Claude Code Plus and Codex Plus are registered', reg);
  const store = path.join(home, 'session-list');
  fs.mkdirSync(store, { recursive: true });
  const colours = path.join(store, 'f0e1d2c3b4a59687.json');
  fs.writeFileSync(colours, JSON.stringify({ format: 1, label: '', groups: {}, imported: {}, sweepAt: 0, s: { [JSON.stringify(['claude-code', CC])]: { c: ['red', Date.now()] } } }));

  // M2. The two conversations, named.
  const fresh = async (title) => {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    const f = await frameWith(page, '#input', 30000);
    const id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    if (!f || !id) return { f, id };
    await say(f, 'Reply with only the word ready.');
    await ext('return api.test.rename(arg.id, arg.title);', { id, title });
    await until(async () => ((await listed(id)) || {}).title === title || null, 10000);
    return { f, id };
  };
  const idle = (f) => until(() => f.evaluate(() => document.body.dataset.status === 'idle' || null), 30000);
  const say = async (f, text) => {
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    await until(() => f.evaluate((w) => [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent === w) || null, text), 15000);
    return idle(f);
  };
  const sender = await fresh('Parser fix');
  const receiver = await fresh('Fix CI');
  check(!!sender.id && !!receiver.id && sender.id !== receiver.id, 'two conversations open, named Parser fix and Fix CI', { sender: sender.id, receiver: receiver.id });
  if (!sender.id || !receiver.id) { await call(DISPOSE); return; }
  const X = sender.id, Y = receiver.id;
  const own = await listed(Y);
  const userAt = own && own.lastUserAt;

  /* The palette's first three colours, which the marks of Fix CI's first three senders take in turn, in both themes. */
  const FIRST_THREE = ['rgb(31, 95, 191)', 'rgb(29, 122, 62)', 'rgb(181, 71, 8)'];
  /* What Fix CI's page shows of each message from another conversation. */
  const frameOf = async (id) => { await front(`${SCHEME}/${id}`); await until(async () => ((await inFront()) === id ? true : null), 10000); return frameWith(page, '#input', 10000); };
  const look = (f) => f.evaluate(() => {
    const probe = (css) => { const d = document.createElement('div'); d.style.cssText = `color: ${css}; position: absolute; width: 0; height: 0;`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
    const rows = [...document.querySelectorAll('#log .msg.user.peer:not(.queued-msg)')].map((m) => {
      const box = m.querySelector('.user-box'), name = m.querySelector('a.peer-name'), from = m.querySelector('.peer-from');
      const mark = m.querySelector('.peer-mark'), meta = m.querySelector('.meta'), time = m.querySelector('.time'), tag = m.querySelector('.peer-tag');
      return { name: name ? name.textContent : '', tag: tag && !tag.hidden ? tag.textContent : '', label: from ? from.title : '', lang: from ? from.lang : '',
        source: name ? name.dataset.source : '', session: name ? name.dataset.session : '', link: !!name && name.hasAttribute('href'),
        body: m.querySelector('.bubble').textContent, mark: mark ? mark.textContent : '', bar: mark ? getComputedStyle(mark).backgroundColor : '',
        round: !!mark && getComputedStyle(mark).borderRadius === '50%', fill: getComputedStyle(box).backgroundColor, sup: m.classList.contains('peer-sup'),
        above: !!meta && meta.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 1, nameFirst: !!meta && meta.firstElementChild === from,
        timeShown: !!time && time.getClientRects().length > 0, markLeft: !!mark && mark.getBoundingClientRect().right <= box.getBoundingClientRect().left,
        fits: box.getBoundingClientRect().width < m.getBoundingClientRect().width - 30 };
    });
    return { rows, grey: probe('var(--vscode-descriptionForeground)'), red: probe('var(--vscode-charts-red)'), status: document.body.dataset.status,
      input: document.getElementById('input').value, line: document.getElementById('log').textContent.includes('not from the user:'),
      light: document.body.classList.contains('vscode-light') };
  });
  /* Writes a request from a stand-in's conversation the way messaging.py does; resolves to Agent Tower's answer. */
  const request = async (fromSource, fromSession, text) => {
    const at = Date.now();
    const key = at.toString(16) + crypto.randomBytes(6).toString('hex');
    fs.mkdirSync(mail, { recursive: true });
    fs.writeFileSync(path.join(mail, `${key}.json.tmp`), JSON.stringify({ format: 1, key, kind: 'send', from: { sourceId: fromSource, sessionId: fromSession }, to: `opencode:${Y}`, text, at, via: 'command' }));
    fs.renameSync(path.join(mail, `${key}.json.tmp`), path.join(mail, `${key}.json`));
    const answer = path.join(mail, `${key}.result.json`);
    const got = await until(() => { try { return JSON.parse(fs.readFileSync(answer, 'utf8')); } catch (_) { return null; } }, 60000, 200);
    try { fs.unlinkSync(answer); } catch (_) { /* gone */ }
    return got;
  };
  const rowsSettle = (f, n, more = () => true) => until(async () => { const l = await look(f); return l.rows.length >= n && l.status === 'idle' && more(l) ? l : null; }, 30000);

  // M3. OpenCode to OpenCode, with the plugin's tool.
  let xf = await frameOf(X);
  const ask = `Use the message_conversation tool to send opencode:${Y} this message: Please rebase onto main before the review.`;
  await xf.fill('#input', ask);
  await xf.press('#input', 'Enter');
  await idle(xf);
  const said = await until(() => xf.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); return r && /Sent\.|not sent/.test(r.textContent) ? r.textContent : null; }), 70000);
  const result = await until(() => {
    let db = null;
    try { db = JSON.parse(fs.readFileSync(path.join(t.home, 'fake-backend.json'), 'utf8')); } catch (_) { return null; }
    const ev = ((db.sessions[X] || {}).events || []).filter((e) => e.type === 'toolResult' && /^(Sent|Not sent|Unclear)/.test(e.content || '')).pop();
    return ev ? ev.content : null;
  }, 70000);
  check(!!result && result.startsWith(`Sent: "Fix CI" (${OC}:${Y}) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes`),
    'Parser fix\'s message_conversation call is confirmed with this extension and delivered on Agent Tower\'s channel, and the tool says it was sent', { result, said });
  let yf = await frameOf(Y);
  let l = yf ? await rowsSettle(yf, 1) : null;
  const r1 = l && l.rows[0];
  check(!!r1 && r1.name === 'Parser fix' && r1.label === 'Message from Parser fix' && r1.source === OC && r1.session === X && r1.link
    && r1.body === 'Please rebase onto main before the review.' && !l.line && r1.above && r1.nameFirst && r1.timeShown && r1.tag === '',
  "Fix CI shows Parser fix's message as another member's, without the first line: its name, a link, and the time over the words", l);
  check(!!r1 && r1.mark === 'P' && r1.round && r1.markLeft && r1.bar === FIRST_THREE[0] && r1.fill === 'rgba(128, 128, 128, 0.12)' && r1.fits && !r1.sup,
    "its round mark at the left is in the palette's first colour (Parser fix wrote first), and the words are in a grey bubble as wide as they need", r1);
  const afterOne = await listed(Y);
  check(!!afterOne && afterOne.lastTurnByUser === false && afterOne.lastUserAt === userAt,
    "the turn the message started is not the user's, and lastUserAt is still the user's own message", { afterOne, userAt });

  // M4. Claude Code, Codex and the supervisor to OpenCode.
  const fromCc = await request('claude-code', CC, 'The release notes are ready for review.');
  const fromCx = await request('codex', CX, 'The docs build passes with the new flag.');
  const fromLead = await request('claude-code', LEAD, 'Hold the merge until the nightly run is green.');
  check([fromCc, fromCx, fromLead].every((r) => r && r.outcome === 'submitted' && r.count === 1 && r.max === 30),
    'each stand-in\'s message is delivered on Agent Tower\'s channel, the first of its pair', { fromCc, fromCx, fromLead });
  l = await until(async () => { const x = await look(yf); return x.rows.length >= 4 && x.status === 'idle' && x.rows[1].bar === FIRST_THREE[1] && x.rows[3].sup ? x : null; }, 30000) || await look(yf);
  const [, rc, rx, rl] = l.rows;
  check(!!rc && rc.name === 'Release work' && rc.mark === 'R' && rc.source === 'claude-code' && rc.session === CC && rc.bar === FIRST_THREE[1],
    "Release work's message has its name and a round mark in the palette's second colour, as the second sender, and not in the red of its title in Agent Tower's session list", rc && { name: rc.name, bar: rc.bar, red: l.red });
  check(!!rx && rx.name === 'Docs pass' && rx.mark === 'D' && rx.source === 'codex' && rx.session === CX && rx.bar === FIRST_THREE[2],
    "Docs pass's message, from Codex, has its name and a mark in the palette's third colour", rx && { name: rx.name, bar: rx.bar });
  check(!!rl && rl.sup && rl.name === 'Fleet lead' && rl.tag === 'supervisor · not from you' && rl.bar === 'rgb(192, 132, 252)',
    "the supervisor's own message has a purple mark and says beside its name that it is not from the user", rl && { name: rl.name, tag: rl.tag, bar: rl.bar });
  const afterAll = await listed(Y);
  check(!!afterAll && afterAll.lastTurnByUser === false && afterAll.lastUserAt === userAt, 'none of them counts as the user\'s', { afterAll, userAt });
  await yf.evaluate(() => { const l2 = document.getElementById('log'); l2.scrollTop = l2.scrollHeight; });
  await picture('mc1-messages-english-dark', { features: ['messages between conversations', 'message from another conversation'],
    expect: 'The Fix CI chat tab, like a group chat, scrolled to its end. Above, possibly scrolled out of view, the user\'s own "Reply with only the word ready." in a box with a blue bar and its reply "ready". Then come four messages from other conversations, each as another member\'s: a small round mark at its left with a capital letter; above the words, the sender\'s name in bold link colour and the time in small grey; and the words in a faint grey bubble with rounded corners, only as wide as its words, the reply "Noted; on it." after each. First a blue "P", "Parser fix" and "Please rebase onto main before the review."; then a green "R", "Release work" and "The release notes are ready for review."; then an orange "D", "Docs pass" and "The docs build passes with the new flag."; last a purple "F", "Fleet lead" with "supervisor · not from you" in grey beside it, and "Hold the merge until the nightly run is green.". No line starting "Message from \\"" with a key in brackets shows anywhere.' });

  // M5. The labels in Chinese, then the light theme.
  await setting('agentTower.chat.supervisorBadgeLanguage', 'chinese');
  const zh = await until(async () => { const x = await look(yf); return x.rows.length >= 4 && x.rows.every((r) => r.lang === 'zh-CN') ? x : null; }, 10000);
  check(!!zh && zh.rows[0].label === '来自 Parser fix 的消息' && zh.rows[0].name === 'Parser fix' && zh.rows[3].tag === '主管 · 不是你的话',
    'with the badge language set to chinese, the words beside a name and its hover are Chinese and the titles stay as they are', zh && zh.rows.map((r) => [r.name, r.tag, r.label]));
  await picture('mc2-messages-chinese-dark', { features: ['message from another conversation', 'badge language'],
    expect: 'The same four messages in Fix CI, each still a round mark, the sender\'s name and the time over a grey bubble; the supervisor\'s now says "主管 · 不是你的话" beside "Fleet lead". The names and the words of the messages are unchanged.' });
  await setting('agentTower.chat.supervisorBadgeLanguage', undefined);
  await theme(LIGHT);
  const light = await until(async () => { const x = await look(yf); return x.light && x.rows.length >= 4 && x.rows[3].bar === 'rgb(124, 58, 237)' ? x : null; }, 15000);
  check(!!light && light.rows.every((r) => r.fill === 'rgba(0, 0, 0, 0.05)') && FIRST_THREE.every((c, i) => light.rows[i].bar === c),
    "in the light theme the bubble is a fainter grey, the marks keep their colours and the supervisor's is a deeper purple", light && light.rows.map((r) => [r.bar, r.fill]));
  await picture('mc3-messages-light', { features: ['message from another conversation', 'light theme'],
    expect: 'The light theme: the four messages in very faint grey bubbles, their round marks in the same colours except the last, a deeper purple, with the letter readable on each, each name in the link colour and the time in the description colour, every word readable.' });
  await theme(DARK);
  await sleep(1000);

  // M6. The title opens the sender's conversation.
  await yf.evaluate(() => { const a = document.querySelector('#log .msg.user.peer a.peer-name'); if (a) a.click(); });
  const opened = await until(async () => ((await inFront()) === X ? true : null), 15000);
  check(!!opened, "a click on Parser fix in the label brings Parser fix's tab to the front", { front: await inFront(), X });

  // M7. Tools that run unasked: the message waits in the box.
  await setting('agentTower.chat.opencode.askPermissions', false);
  yf = await frameOf(Y);
  const held = await request('claude-code', CC, 'Merge the branch now.');
  const box = await until(async () => { const x = await look(yf); return x.input ? x : null; }, 10000);
  check(!!held && held.outcome === 'drafted' && held.count === 2, 'with OpenCode\'s own rules, the message only goes into the message box and the answer says it was drafted', held);
  check(!!box && box.input === `Message from "Release work" (claude-code:${CC}), not from the user:\nMerge the branch now.` && box.rows.length === 4 && box.status === 'idle',
    'the box holds the message with its first line, and nothing was sent', box && { input: box.input, rows: box.rows.length, status: box.status });
  const waits = await until(async () => { const x = await listed(Y); return x && x.activity === 'waiting' && x.waitingFor && x.waitingFor.kind === 'heldMessage' ? x : null; }, 10000);
  check(!!waits && waits.state === 'prompt', 'Agent Tower lists Fix CI as waiting for the user while the message is held in its box', waits || await listed(Y));
  // Open Agent Tower's session list whatever steps ran before, so the picture shows Fix CI waiting there too.
  await call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;').catch(() => {});
  const heldDot = await until(async () => {
    for (const f of page.frames()) {
      try {
        const d = await f.evaluate((key) => { const r = document.querySelector(`.sl-root .sl-section:not([data-key="closed"]) .sl-row[data-key='${key}']`); return r ? r.dataset.dot || '' : null; }, JSON.stringify([OC, Y]));
        if (d === 'red') return d;
      } catch (_) { /* not that frame */ }
    }
    return null;
  }, 15000);
  check(heldDot === 'red', "Agent Tower's session list shows a red dot on the Fix CI row", heldDot);
  await picture('mc4-message-held-in-box', { features: ['message from another conversation', 'tools run unasked', 'conversation waiting for you'],
    expect: 'Fix CI as before, scrolled up a little, and the message box at the bottom holding the message from Release work: its first line "Message from \\"Release work\\" (claude-code:fa4efa4e-1111-4000-8000-000000000001), not from the user:", which may wrap onto a second line, then "Merge the branch now." on a line of its own. The send button is lit; no turn is running and no new message has been added to the log. In the whole window, the Fix CI tab\'s icon has a small red dot. Agent Tower\'s session list in the side bar shows the Fix CI row with a red dot and counts at least one under Needs you. The status bar says a conversation needs you.' });
  await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;').catch(() => {});
  const refused = await request('claude-code', CC, 'And tag it.');
  check(!!refused && refused.outcome === 'notReceived' && /message box already has text/.test(refused.reason || '') && refused.count === 2,
    'a second message while the box holds the first is refused with a reason and not counted', refused);
  await yf.press('#input', 'Enter');
  const sent = await rowsSettle(yf, 5);
  const r5 = sent && sent.rows[4];
  check(!!r5 && r5.name === 'Release work' && r5.body === 'Merge the branch now.' && sent.input === '',
    'sent from the box with Enter, the message is shown with Release work as its sender', r5);
  const afterHeld = await until(async () => { const x = await listed(Y); return x && !(x.waitingFor && x.waitingFor.kind === 'heldMessage') ? x : null; }, 10000);
  check(!!afterHeld && afterHeld.lastUserAt === userAt, 'sending the held message ends the wait and leaves lastUserAt as it was', { afterHeld: afterHeld || await listed(Y), userAt });
  await setting('agentTower.chat.opencode.askPermissions', undefined);

  // M8. During a turn, a message from another conversation waits in the queue under its sender's name.
  await yf.fill('#input', 'Wait 10 seconds, then reply with only the word later.');
  await yf.press('#input', 'Enter');
  const working = await until(() => yf.evaluate(() => document.body.dataset.status === 'working' || null), 20000);
  const queuedAnswer = request('codex', CX, 'Check the docs once this turn is over.');
  /* The queue: the log's last row, right under the working line; the message drawn like Docs pass's other messages,
     with a dashed edge and Queued. */
  const chips = () => yf.evaluate(() => [...document.querySelectorAll('#queued .queued-msg')].map((c) => {
    const from = c.querySelector('.queued-from'), box = c.querySelector('.user-box'), mark = c.querySelector('.peer-mark');
    const q = document.getElementById('queued'), after = [];
    for (let e = q.nextElementSibling; e; e = e.nextElementSibling) after.push(e.id || e.className);
    const before = q.previousElementSibling ? q.previousElementSibling.id || q.previousElementSibling.className : '';
    return { peer: c.classList.contains('peer'), from: from ? from.textContent : '', tip: from ? from.title : '', mark: mark ? mark.textContent : '',
      text: (c.querySelector('.bubble') || {}).textContent || '', edge: getComputedStyle(box).borderTopStyle, fill: getComputedStyle(box).backgroundColor,
      state: ((c.querySelector('.queued-state') || {}).textContent || '').trim(), after, before, last: after.length === 0 && before === 'status' };
  }));
  const chip = await until(async () => (await chips()).find((c) => c.peer) || null, 15000);
  check(!!working && !!chip && chip.from === 'Docs pass' && chip.tip === 'Message from Docs pass' && chip.text === 'Check the docs once this turn is over.'
    && chip.mark === 'D' && chip.fill === 'rgba(128, 128, 128, 0.12)' && chip.edge === 'dashed' && chip.state === 'Queued' && chip.last,
  "during a turn Docs pass's message waits at the end of the conversation, drawn as its messages are, with its name, a dashed edge and Queued", { working: !!working, chip });
  await picture('mc5-message-queued', { features: ['message from another conversation', 'queue'],
    expect: 'A turn is running in Fix CI: a stop button shows at the right end of the message box. After the conversation\'s last row, the line that shows the turn working, and under it one queued message drawn like Docs pass\'s other messages: a round mark with "D", "Docs pass" in grey above a faint grey box with a dashed edge holding "Check the docs once this turn is over.", and "Queued" in small grey words at the box\'s top right; nothing under it. Nothing of it shows over the message box, which is empty.' });
  const fromQueue = await queuedAnswer;
  const later = await rowsSettle(yf, 6);
  const r6 = later && later.rows[5];
  check(!!fromQueue && fromQueue.outcome === 'submitted' && fromQueue.count === 2 && !!r6 && r6.name === 'Docs pass' && r6.body === 'Check the docs once this turn is over.',
    "once the turn is over, the queued message is drawn as from Docs pass, counted as its second to Fix CI in ten minutes; the user's own message between them does not restart the count", { fromQueue, r6 });

  // M9. The counts Agent Tower keeps in pairs.json.
  let pairs = {};
  try { pairs = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(mail, 'pairs.json'), 'utf8')).pairs.map((p) => [[p.a, p.b].sort().join(' & '), p.sent.length])); } catch (_) { /* none */ }
  const pair = (a, b) => [a, b].sort().join(' & ');
  check(pairs[pair(`${OC}:${X}`, `${OC}:${Y}`)] === 1 && pairs[pair(`claude-code:${CC}`, `${OC}:${Y}`)] === 2
    && pairs[pair(`codex:${CX}`, `${OC}:${Y}`)] === 2 && pairs[pair(`claude-code:${LEAD}`, `${OC}:${Y}`)] === 1,
  "each pair keeps its own messages of the last ten minutes: one each, and two for Release work and for Docs pass", pairs);

  // M10. With the log scrolled past a message from another conversation, the copy pinned over the log has its
  // sender's bar and fill.
  //      The other messages here have a one-line reply, at the end of the log, so Release work sends one more, answered
  //      with the long demo turn, which leaves room below to scroll it out of sight. It starts Release work's count
  //      again, which is why M9 reads the counts first.
  const longAsk = await request('claude-code', CC, 'The release notes have a plan.\nDemo: page-long');
  const longTurn = await until(async () => { const x = await look(yf); return x.rows.length >= 7 && x.status === 'idle'
    && (await yf.evaluate(() => document.getElementById('log').textContent.includes('Step 40 of the plan'))) ? x : null; }, 30000);
  check(!!longAsk && longAsk.outcome === 'submitted' && !!longTurn, "Release work's next message is submitted, and the long demo turn answers it", { longAsk, rows: longTurn && longTurn.rows.length });
  /* As one member's message in a group chat, both of its lines show. */
  const both = await yf.evaluate(() => { const m = [...document.querySelectorAll('#log .msg.user.peer:not(.queued-msg)')][6]; return m ? m.querySelector('.bubble').innerText : null; });
  check(both === 'The release notes have a plan.\nDemo: page-long', "Release work's two-line message shows both of its lines", both);
  const past = await yf.evaluate(() => {
    const log = document.getElementById('log');
    const box = [...log.querySelectorAll('.msg.user.peer:not(.queued-msg) .user-box')][6];
    if (!box) return null;
    const below = box.getBoundingClientRect().bottom - log.getBoundingClientRect().top + log.scrollTop;
    if (below + 2 + log.clientHeight > log.scrollHeight) return { fits: false };
    log.scrollTop = below + 2;
    const mark = box.closest('.msg').querySelector('.peer-mark');
    return { fits: true, text: box.querySelector('.bubble').textContent, bar: mark ? getComputedStyle(mark).backgroundColor : '', fill: getComputedStyle(box).backgroundColor };
  });
  /* A copy of an earlier message may be pinned already, in a narrower log, so the pin is read once it shows this one. */
  const pinNow = () => yf.evaluate(() => {
    const p = document.getElementById('pinned');
    return p && !p.hidden && p.getClientRects().length && p.classList.contains('peer')
      ? { text: p.querySelector('.pinned-text').textContent, bar: getComputedStyle(p).borderLeftColor, fill: getComputedStyle(p).backgroundColor,
        image: getComputedStyle(p).backgroundImage, color: p.dataset.peerColor || '' } : null;
  });
  const pinned = past && past.fits ? (await until(async () => { const p = await pinNow(); return p && p.text === past.text ? p : null; }, 5000)) || await pinNow() : null;
  check(!!pinned && pinned.text === past.text && pinned.bar === past.bar && pinned.bar === FIRST_THREE[1] && pinned.image.includes(past.fill) && /^rgb\(/.test(pinned.fill),
    "scrolled past Release work's message, the copy pinned over the log has a bar in its mark's colour and its grey fill over the page's background", { past, pinned });
  await picture('mc6-message-pinned', { features: ['message from another conversation', 'pinned prompt'],
    expect: 'Fix CI scrolled so that Release work\'s last message has just gone above the top of the log. Pinned over the top of the log is a copy of it: its time and "The release notes have a plan." with "Demo: page-long" after it, on one or two lines. The copy has a faint grey background and a green bar on its left, in the colour of Release work\'s mark; nothing of the rows under it shows through it. Below it the reply\'s paragraphs go on ("Step 2 of the plan: …" and on); the first of them may be under the copy.' });

  // M11. A message answered in one line is pinned too once it has scrolled up past where the pin stands, as in the
  //      Claude Code panel's new look: the next message, its row coming up 60 px from the top, pushes the pin up rather
  //      than taking it away, its bottom 24px over that row, whose sender's name is over its box.
  const short = await yf.evaluate(() => new Promise((done) => {
    const log = document.getElementById('log');
    const lt = log.getBoundingClientRect().top;
    const ms = [...log.querySelectorAll('.msg.user:not(.queued-msg)')];
    for (let i = ms.length - 2; i >= 0; i--) {
      if (!ms[i].classList.contains('peer')) continue;
      const box = ms[i].querySelector('.user-box').getBoundingClientRect();
      const next = ms[i + 1].querySelector('.user-box').getBoundingClientRect().top;
      const want = log.scrollTop + ms[i + 1].getBoundingClientRect().top - lt - 60;
      if (next - box.bottom >= 120 || want < 0 || want > log.scrollHeight - log.clientHeight) continue;
      const text = ms[i].querySelector('.bubble').textContent;
      /* The page places the pin in the frame its scroll event asks for, before a frame asked for from this listener. */
      const read = () => ({ text, next: ms[i + 1].querySelector('.user-box').getBoundingClientRect().top - lt, row: ms[i + 1].getBoundingClientRect().top - lt,
        bottom: ms[i].querySelector('.user-box').getBoundingClientRect().bottom - lt });
      const before = log.scrollTop;
      const on = () => requestAnimationFrame(() => done(read()));
      log.addEventListener('scroll', on, { once: true });
      log.scrollTop = want;
      if (log.scrollTop === before) { log.removeEventListener('scroll', on); done(read()); }
      return;
    }
    done(null);
  }));
  const shortPin = await yf.evaluate(() => {
    const p = document.getElementById('pinned');
    const lt = document.getElementById('log').getBoundingClientRect().top;
    const r = p.getBoundingClientRect();
    return !p.hidden && p.getClientRects().length ? { text: p.querySelector('.pinned-text').textContent, top: r.top - lt, bottom: r.bottom - lt, height: r.height } : null;
  });
  check(!!short && !!shortPin && shortPin.text === short.text && Math.abs(shortPin.bottom - Math.min(10 + shortPin.height, Math.min(short.row, short.next) - 24)) <= 0.5,
    "a message with a one-line reply stays pinned once scrolled past, pushed up by the next message coming up, its bottom 24px over that message's row", { short, shortPin });
  await picture('mc7-message-pinned-short-reply', { features: ['pinned prompt after a short reply'],
    expect: 'Fix CI scrolled so that a message from another conversation, answered with a one-line reply, has gone above the top of the log while the next message comes up close under it. Pinned at the top is the copy of that earlier message, with its sender\'s bar, pushed partly up and cut off cleanly at the top edge of the log; a gap a little more than a line high below it, the next message\'s sender name and box show whole. Nothing of the rows shows between the top edge and the copy.' });

  await call(DISPOSE);
  fs.rmSync(colours, { force: true });
}

module.exports = { run, STAND_INS, DISPOSE };
