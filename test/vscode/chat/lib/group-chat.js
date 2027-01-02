// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The log as a group chat, for test/vscode/chat/run.js, which runs it after its other steps: the view model's items for
 * made-up conversations of each agent (chat/src/ui/view-model.js), posted to the page of a new conversation the way the
 * extension posts them. What the user wrote and what a supervisor passed on for them are the user's messages, the
 * second with "Sent by <supervisor>" under it; another conversation's message, a hand-off, a subagent's report and what
 * a `claude --bg` session handed back are other members' messages, a round mark, the sender's name and the time over a
 * grey bubble; a task's end is the program's line, small and centred, which opens to the message as it came; Agent
 * Tower's notice is its card, its mark, its name Agent Tower notice and the time over one line of what happened, which
 * opens to a line for each conversation it tells of, without the notice's opening words or the conversation's key. A
 * click on a subagent's name shows its card. The message pinned over the top of the log is the user's, never one folded
 * to a line. Pictured in English, then in Chinese.
 */
const path = require('path');
const CHAT = path.join(__dirname, '..', '..', '..', '..', 'chat');
const vm = require(path.join(CHAT, 'src', 'ui', 'view-model.js'));
const messageLine = require(path.join(CHAT, '..', 'src', 'message-line.js'));
const supervisorLine = require(path.join(CHAT, '..', 'src', 'supervisor-line.js'));

const EDITOR = '#workbench\\.parts\\.editor';
const LEAD = 'fa4efa4e-2222-4000-8000-000000000002';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const CC = 'fa4efa4e-1111-4000-8000-000000000001';
const relay = (text) => `${supervisorLine.firstLine({ title: 'Fleet lead', key: LEAD })}\n${text}`;
const fromDocs = (text) => messageLine.compose({ title: 'Docs pass', sourceId: 'codex', sessionId: CX, text });
const SUP_NOTICE = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
  + '- "Fix the parser" (ses_1) finished its turn.\n  Its reply began: "The parser handles empty files now."';
const HANDOFF = 'Handoff from "Night desk" (opencode:ses_2), passed on by Agent Tower. It is not a message from the user: that conversation '
  + 'thinks what follows belongs elsewhere and hands it to you. What it wrote:\nThe release branch needs your sign-off before 6 pm.';
const BG = 'Agent Tower notice, not a message from the user: News of `claude --bg` sessions this conversation started.\n'
  + '- "Nightly soak" (a1b2c3d4) finished at 2026-12-14 20:00 UTC. Its result: All 40 runs passed; the slowest took 12 minutes.\n'
  + '- "Deploy check" (e5f6a7b8) is waiting for an answer: a permission for Bash\n'
  + '`claude logs <id>` shows a session\'s output, and `claude attach <id>` answers one that is waiting.';
const LEFT = 'Agent Tower notice, not a message from the user: a command this conversation left running detached is no longer running. '
  + 'Its exit code cannot be known; look at its output if you need the result.';
const TASK_END = '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_gc1</tool-use-id>\n<status>completed</status>\n'
  + '<summary>Agent "Count files" finished</summary>\n<result>17 files in src, 4 of them tests.</result>\n</task-notification>';

/* A turn: the message that began it, the events of the turn and the reply. */
const turn = (id, at, first, reply, more = []) => [...first(at), { type: 'turnStart', turnId: id, at: at + 1 }, ...more.map((e) => ({ at: at + 2, ...e })),
  { type: 'text', delta: reply, at: at + 3 }, { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 4 }];
const typed = (text) => (at) => [{ type: 'userMessage', text, at }];

/* The views of a made-up conversation of each agent. */
function views(now) {
  const t0 = now - 600000;
  const at = (s) => t0 + s * 1000;
  const of = (engine, events) => vm.toView(vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), now));
  const opencode = of('opencode', [
    ...turn('o1', at(0), typed('Fix the flaky test in the parser.'), 'On it.'),
    ...turn('o2', at(10), typed(relay("Hold the merge until the nightly run is green.\nThen post the count of passing tests. (the supervisor's arrangement)")), 'Holding the merge.'),
    ...turn('o3', at(20), typed(fromDocs('The docs build passes with the new flag.')), 'Noted; the docs are fine.'),
    ...turn('o4', at(30), typed(HANDOFF), 'I will look at the sign-off.'),
    ...turn('o5', at(40), typed(SUP_NOTICE), 'Fix the parser is done; nothing needs you.'),
  ]);
  const claude = of('claude', [
    ...turn('c1', at(0), typed('Count the files with a subagent while you read the logs.'), 'Started a subagent.', [
      { type: 'toolCall', id: 'toolu_gc1', name: 'Agent', input: { description: 'Count files', prompt: 'Count the files in src and say how many are tests.', run_in_background: true } },
      { type: 'toolResult', id: 'toolu_gc1', content: 'Started in the background.', isError: false }]),
    { type: 'turnStart', turnId: 'c2', at: at(20), unsolicited: true, origin: 'subagent-message' },
    { type: 'userMessage', text: 'Another Claude session sent a message:\n<agent-message from="a1b2c3">\nHalfway: 9 files so far.\n</agent-message>\n\nThis came from a subagent.', at: at(20),
      synthetic: true, origin: 'subagent-message', from: 'Count files', agentId: 'toolu_gc1' },
    { type: 'text', delta: 'Waiting for the rest.', at: at(21) }, { type: 'turnEnd', turnId: 'c2', reason: 'endTurn', at: at(22) },
    { type: 'turnStart', turnId: 'c3', at: at(30), unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: TASK_END, at: at(30), synthetic: true, origin: 'task-notification' },
    { type: 'text', delta: '17 files in all.', at: at(31) }, { type: 'turnEnd', turnId: 'c3', reason: 'endTurn', at: at(32) },
    { type: 'turnStart', turnId: 'c4', at: at(40), unsolicited: true, origin: 'peer' },
    { type: 'userMessage', text: 'Ship it once the soak is green.', at: at(40), synthetic: true, origin: 'peer', from: 'Release desk', fromSession: CC },
    { type: 'text', delta: 'Will do.', at: at(41) }, { type: 'turnEnd', turnId: 'c4', reason: 'endTurn', at: at(42) },
    { type: 'userMessage', text: BG, synthetic: true, at: at(50) }, { type: 'turnStart', turnId: 'c5', at: at(50), unsolicited: true },
    { type: 'text', delta: 'The soak passed; the deploy check waits for a permission.', at: at(51) }, { type: 'turnEnd', turnId: 'c5', reason: 'endTurn', at: at(52) },
  ]);
  const codex = of('codex', [
    ...turn('x1', at(0), typed(relay('Run the tests again.')), 'Ran them; all pass.'),
    ...turn('x2', at(10), typed(fromDocs('Check the docs once this turn is over.')), 'Checked the docs.'),
    { type: 'userMessage', text: LEFT, synthetic: true, at: at(20) }, { type: 'turnStart', turnId: 'x3', at: at(20), unsolicited: true },
    { type: 'text', delta: 'Read its output; it ended well.', at: at(21) }, { type: 'turnEnd', turnId: 'x3', reason: 'endTurn', at: at(22) },
  ]);
  return { opencode, claude, codex };
}

/* What the page drew, each row of the log in order; the message pinned over the top of the log, and the id of the
   user's first message. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const style = (n, pseudo) => (n ? getComputedStyle(n, pseudo || null) : null);
  const log = document.getElementById('log');
  const body = parseFloat(style(document.body).fontSize);
  const own = [...log.querySelectorAll('.msg.user:not(.peer):not(.supervisor) .user-box')][0];
  const rows = [...log.querySelectorAll(':scope > .msg, :scope > .notice, :scope > details.aside, :scope > .tool')].filter((r) => !r.hidden && r.getClientRects().length).map((r) => {
    if (r.matches('.msg.user.peer')) {
      const box = r.querySelector('.user-box'), meta = r.querySelector(':scope > .meta'), mark = r.querySelector('.peer-mark'), tag = r.querySelector('.peer-tag');
      return { kind: 'member', name: text(r.querySelector('a.peer-name')), tag: tag && !tag.hidden ? text(tag) : '', mark: text(mark), words: text(r.querySelector('.bubble')),
        link: r.querySelector('a.peer-name').hasAttribute('href'), time: !!r.querySelector('.time') && r.querySelector('.time').getClientRects().length > 0,
        above: !!meta && meta.getBoundingClientRect().bottom <= box.getBoundingClientRect().top + 1, round: style(mark).borderRadius === '50%',
        narrow: box.getBoundingClientRect().width < log.clientWidth - 60, fill: style(box).backgroundColor };
    }
    if (r.matches('.msg.user')) {
      const box = r.querySelector('.user-box'), by = r.querySelector('.relay-by');
      return { kind: r.classList.contains('supervisor') ? 'relayed' : 'user', words: text(r.querySelector('.bubble')), by: text(by),
        likeOwn: !!own && style(box).backgroundColor === style(own).backgroundColor,
        /* The purple of a supervisor's message: one value for a light theme, another for every other theme. */
        purpleBar: style(box).borderLeftColor === (document.body.classList.contains('vscode-light') ? 'rgb(124, 58, 237)' : 'rgb(192, 132, 252)'),
        purple: r.querySelectorAll('.sup-own').length };
    }
    /* Agent Tower's notice to a supervisor, drawn as another conversation's message (chat.js paintTowerNotice). */
    if (r.matches('details.tower-notice')) {
      const raw = r.querySelector('.aside-text');
      return { kind: 'program', tower: true, words: text(r.querySelector('.tn-words')), name: text(r.querySelector('.tn-name')),
        mark: !!r.querySelector('.tn-mark svg') && r.querySelector('.tn-mark svg').getClientRects().length > 0, open: r.open,
        raw: raw && raw.getClientRects().length ? raw.textContent : '' };
    }
    if (r.matches('.sys-line')) {
      const shown = r.matches('details') ? r.querySelector(':scope > summary') : r.querySelector('.sys-words');
      /* Its words without the time and the delay in front, which the Claude Code panel's new look may hide. */
      const line = shown.cloneNode(true);
      for (const t of line.querySelectorAll('.time, .elapsed')) t.remove();
      const raw = r.querySelector('.sys-raw, .aside-text');
      return { kind: 'program', words: text(line), centred: style(r).textAlign === 'center', dot: style(r, '::before').display !== 'none',
        small: parseFloat(style(r).fontSize) < body, open: (r.matches('details') ? r : r.querySelector('details')).open,
        raw: raw && raw.getClientRects().length ? raw.textContent : '' };
    }
    if (r.matches('.msg.reply')) return { kind: 'agent', words: text(r.querySelector('.md')) };
    return { kind: r.classList.contains('tool') ? 'tool' : r.className.split(' ')[0], words: text(r) };
  });
  const pin = document.getElementById('pinned');
  const mine = log.querySelector(':scope > .msg.user:not(.peer):not(.supervisor)');
  return { rows, flash: [...log.querySelectorAll('.tool.flash')].length, width: log.clientWidth,
    pin: pin && !pin.hidden ? { id: pin.dataset.item || '', words: text(pin.querySelector('.pinned-text')) } : null, own: mine ? mine.dataset.id || '' : '' };
}
const kinds = (r) => r.rows.map((x) => x.kind).join(' ');

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  await sleep(1500);
  const chat = await frameWith(page, '#input', 20000);
  if (!check(!!chat, 'a new conversation opens for the made-up group chats')) return;
  const v = views(Date.now());
  const post = (x) => chat.evaluate((y) => window.postMessage({ type: 'reset', items: y.items, head: y.head, now: Date.now() }, '*'), x);
  const drawn = (n) => until(async () => { const r = await chat.evaluate(readPage); return r.rows.length >= n ? r : null; }, 10000);
  const top = () => chat.evaluate(() => { document.getElementById('log').scrollTop = 0; });

  // G1. An OpenCode conversation.
  await post(v.opencode);
  let r = await drawn(10);
  if (!check(!!r, 'the page draws the OpenCode conversation', await chat.evaluate(readPage))) return;
  check(kinds(r) === 'user agent relayed agent member agent member agent program agent',
    'the user\'s message, the relayed one, two members\' messages and a line of the program\'s, each answered', r.rows.map((x) => `${x.kind}: ${x.words}`));
  const [, , rel, , docs, , night, , notice] = r.rows;
  check(rel.likeOwn && rel.purpleBar && rel.by === 'Sent by Fleet lead' && rel.purple === 1 && !/Sent by the supervisor/.test(rel.words),
    "the relayed message is drawn in the user's own box, with a purple bar, the supervisor's sentence on a purple patch, and Sent by Fleet lead under it", rel);
  check(docs.name === 'Docs pass' && docs.mark === 'D' && docs.tag === '' && docs.link && docs.time && docs.above && docs.round && docs.narrow
    && docs.words === 'The docs build passes with the new flag.', "Docs pass's message: a round D, its name and time over a grey bubble as wide as its words", docs);
  check(night.name === 'Night desk' && night.mark === 'N' && night.tag === 'handoff' && night.words === 'The release branch needs your sign-off before 6 pm.',
    'the hand-off is what Night desk wrote, said by Night desk, with handoff beside its name', night);
  check(notice.tower && notice.mark && notice.name === 'Agent Tower notice' && !notice.open && /"Fix the parser" finished its turn/.test(notice.words),
    "the supervisor's notice is Agent Tower's card: its mark, its name Agent Tower notice and one line of what happened, folded", notice);
  await top();
  await picture('gc1-group-opencode', { features: ['group chat', 'message from another conversation', 'supervisor message'],
    expect: 'A chat tab drawn like a group chat. From the top: the user\'s "Fix the flaky test in the parser." in the user\'s blue box, its reply "On it." as plain text; a second box with the same blue fill but a purple bar down its left edge, holding "Hold the merge until the nightly run is green." and, on a purple patch, "Then post the count of passing tests. (the supervisor\'s arrangement)", with small grey "Sent by Fleet lead" right under it, the name in the link colour, and the reply "Holding the merge."; then a message from Docs pass: a small round grey mark with "D" at the left, beside it "Docs pass" in bold link colour and a small grey time, and under them "The docs build passes with the new flag." in a faint grey bubble with rounded corners that ends after its words, then its reply; the same follows for Night desk, an "N" mark, "Night desk" with "handoff" in grey after it and "The release branch needs your sign-off before 6 pm." and its reply; then Agent Tower\'s notice drawn as another conversation\'s message: Agent Tower\'s mark (a dark rounded square with three coloured parts) at its left, "Agent Tower notice" in the link colour and a time over a grey bubble of one line, ""Fix the parser" finished its turn", with a chevron, and the last reply. No line starting "Sent by the supervisor", "Message from \\"" or "Handoff from".' });
  await chat.evaluate(() => { const l = [...document.querySelectorAll('#log .sys-line, #log details.tower-notice')].pop(); if (l) l.querySelector('summary').click(); });
  const opened = await until(async () => { const x = await chat.evaluate(readPage); const n = x.rows.find((y) => y.kind === 'program'); return n && n.open && n.raw ? n : null; }, 5000);
  check(!!opened && /Fix the parser/.test(opened.raw) && /finished its turn/.test(opened.raw) && opened.raw.includes('Its reply began: "The parser handles empty files now."')
    && !/not a message from the user|Conversations you manage changed|ses_1/.test(opened.raw),
  "a click on the line opens the notice in its place, a line for the conversation and the line about it, without the notice's opening words or the conversation's key", opened);
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  await picture('gc1b-program-line-open', { features: ['group chat'],
    expect: 'The bottom of the same log: Agent Tower\'s notice is open. Its mark is at its left, with "Agent Tower notice" and a time above one grey bubble. That bubble, which held the line "\"Fix the parser\" finished its turn", now holds a line for the conversation: a small round letter mark "F", the link "Fix the parser" and "finished its turn", with a small down chevron at the top right of that first line, and under it, indented in smaller grey words, "Its reply began: \"The parser handles empty files now.\"". Not: "Supervisor notice from Agent Tower, not a message from the user", an id like ses_1, the line "\"Fix the parser\" finished its turn" still over the text, a second bubble under the first, a dashed frame, or the notice drawn as a message of the user\'s.' });

  // G2. A Claude Code conversation: a subagent's messages, a task's end, SendMessage's message and a claude --bg session's.
  await post(v.claude);
  r = await drawn(11);
  if (!check(!!r, 'the page draws the Claude Code conversation', await chat.evaluate(readPage))) return;
  check(kinds(r) === 'user tool agent member agent program agent member agent member program agent',
    "the subagent's message, its end, Release desk's message and the session's result are each a member's or the program's; the report that comes with the subagent's end notice is not a message, since Claude Code's panel draws such a notice as a line on its own", r.rows.map((x) => `${x.kind}: ${x.name || ''} ${x.words}`));
  const members = r.rows.filter((x) => x.kind === 'member');
  check(members[0].name === 'Count files' && members[0].tag === 'subagent' && members[0].mark === 'C' && members[0].link && !members.some((x) => x.words === '17 files in src, 4 of them tests.'),
    'the subagent speaks under its name, with subagent beside it, and its report is not a message of its own', members);
  check(members[1].name === '@Release desk' && members[1].tag === '' && members[1].words === 'Ship it once the soak is green.',
    "SendMessage's message is said by @Release desk, a conversation not in the list", members[1]);
  check(members[2].name === 'Nightly soak' && members[2].tag === 'background job' && members[2].words === 'All 40 runs passed; the slowest took 12 minutes.',
    "the claude --bg session's result is said by the session, with background job beside its name", members[2]);
  const lines = r.rows.filter((x) => x.kind === 'program');
  check(lines.length === 2 && /Count files/.test(lines[0].words) && /Finished/.test(lines[0].words) && lines[0].centred && !lines[0].dot
    && lines[1].tower && lines[1].mark && lines[1].name === 'Agent Tower notice' && !lines[1].open && /"Deploy check" is waiting for an answer/.test(lines[1].words),
  "the subagent's end is the program's line, small and centred, and the session notice is Agent Tower's card", lines);
  await top();
  /* The pin takes the user's messages only: the lines of the subagent's and Release desk's messages are not pinned over
     the log, as the Claude Code panel pins only a prompt the user typed (chat.js pinTakes). */
  await sleep(300);
  const atTop = await chat.evaluate(readPage);
  check(!atTop.pin, "with the log at its top no message is pinned: the user's message is in sight, and neither line's message is pinned over it", atTop.pin);
  await picture('gc2-group-claude', { features: ['group chat', 'subagent message', 'background job message'],
    expect: 'The top of the made-up Claude Code conversation as a group chat: the user\'s blue box, the Agent call\'s row "Agent Count files" and "Started a subagent."; then the subagent\'s message folded to one line of small grey words in the log, as the Claude Code panel draws a message a subagent sent: a robot icon, a small time, "Message from Count files: Halfway: 9 files so far." and a chevron pointing right, with no round mark and no bubble; "Waiting for the rest."; then, centred in small grey, the line of the subagent\'s end ("Agent “Count files” Finished", with its time in front); "17 files in all."; SendMessage\'s message folded the same way, with a speech bubble icon: "Message from Release desk: Ship it once the soak is green." (the name may read @Release desk), again with no round mark or bubble; and the rows after it, as far as the log shows above the message box. The log is at its top, with the last reply \"The soak passed; the deploy check waits for a permission.\" still under the message box, so the round Jump to bottom button with a down arrow shows over the middle of the message box, 8px above it, over whatever row ends there, as the Claude Code panel shows it while its log is away from its end. Nothing is pinned over the top of the log: the user\'s blue box shows whole at the top, with no copy of "Ship it once the soak is green." or of any other message over it. No "<agent-message" or "Another Claude session" text anywhere, and no message "17 files in src, 4 of them tests.".' });
  await chat.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
  const end = await until(async () => { const x = await chat.evaluate(readPage); return x.pin ? x : null; }, 3000) || await chat.evaluate(readPage);
  check(!!end.pin && !!end.own && end.pin.id === end.own && /^Count the files with a subagent/.test(end.pin.words),
    "at the log's end the user's message is pinned over the turn it began, not Release desk's or the subagent's message after it", { pin: end.pin, own: end.own });
  await picture('gc2b-group-claude-end', { features: ['group chat', 'background job message', 'pinned prompt'],
    expect: 'Pinned over the top of the log, a copy of the user\'s message "Count the files with a subagent while you read the logs." with its time, not "Ship it once the soak is green." or "Halfway: 9 files so far.". Under it, the end of the same conversation: "Will do."; a round "N" mark with "Nightly soak" and "background job" in grey after it over a grey bubble "All 40 runs passed; the slowest took 12 minutes."; then Agent Tower\'s notice of the sessions: Agent Tower\'s mark (a dark rounded square with three coloured parts) at its left, "Agent Tower notice" in the link colour and a time over a grey bubble of one line, "\\"Nightly soak\\" finished at <month>/<day> <hh>:<mm> · \\"Deploy check\\" is waiting for an answer", the time 2026-12-14 20:00 UTC in the window\'s own clock and without "UTC", with a chevron; the last reply "The soak passed; the deploy check waits for a permission.".' });
  await chat.evaluate(() => { const a = [...document.querySelectorAll('#log a.peer-name')].find((x) => x.dataset.kind === 'subagent'); if (a) a.click(); });
  const lit = await until(async () => { const x = await chat.evaluate(readPage); return x.flash ? x : null; }, 3000);
  check(!!lit, "a click on the subagent's name shows its card, lit for a moment", lit || await chat.evaluate(readPage));

  // G3. A Codex conversation.
  await post(v.codex);
  r = await drawn(6);
  if (!check(!!r, 'the page draws the Codex conversation', await chat.evaluate(readPage))) return;
  check(kinds(r) === 'relayed agent member agent program agent' && r.rows[0].by === 'Sent by Fleet lead' && r.rows[2].name === 'Docs pass'
    && r.rows[4].tower && r.rows[4].name === 'Agent Tower notice' && /left running detached is no longer running/.test(r.rows[4].words),
  "in a Codex conversation the relayed message is the user's, Docs pass's message a member's and the notice Agent Tower's card", r.rows);
  await top();
  await picture('gc3-group-codex', { features: ['group chat'],
    expect: 'A short made-up Codex conversation: a blue box like the user\'s own with "Run the tests again." and "Sent by Fleet lead" small and grey under it; its reply; a round "D" mark with "Docs pass" and its time over a grey bubble "Check the docs once this turn is over."; its reply; Agent Tower\'s notice: Agent Tower\'s mark (a dark rounded square with three coloured parts) at its left, "Agent Tower notice" in the link colour and a time over a grey bubble of one line, "a command this conversation left running detached is no longer running.", with a chevron; the last reply.' });

  // G4. In Chinese.
  await setting('agentTower.chat.supervisorBadgeLanguage', 'chinese');
  await post(v.opencode);
  const zh = await until(async () => { const x = await chat.evaluate(readPage); return x.rows.length >= 10 && x.rows[2].by === '由 Fleet lead 发来' ? x : null; }, 10000);
  check(!!zh && zh.rows[6].tag === '转交', 'with the badge language set to chinese, the words read 由 Fleet lead 发来 and 转交', zh && zh.rows.map((x) => x.by || x.tag || ''));
  await top();
  await picture('gc4-group-chinese', { features: ['group chat', 'badge language'],
    expect: 'The same OpenCode conversation as before, now with "由 Fleet lead 发来" under the relayed message and "转交" after "Night desk"; the names, the marks and the words of the messages are as before.' });
  await setting('agentTower.chat.supervisorBadgeLanguage', undefined);
}

module.exports = { run, views, readPage };
