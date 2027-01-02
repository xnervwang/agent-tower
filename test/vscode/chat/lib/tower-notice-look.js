// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's notices to a supervisor on each agent's page, for test/vscode/chat/run.js: a Claude Code page (the
 * stand-in claude of lib/t3-replies-common.js), a Codex page (the stand-in app-server of lib/cx-timeline-rows.js) and an
 * OpenCode page each show a conversation that a supervisor leads, as the view model gives it for that agent: a notice
 * that comes while it is idle and one that comes while a turn runs, of the three kinds a supervisor is told of (a
 * conversation's turn ended, one waits for the user, one no longer asks a question), beside a message the supervisor
 * passed on and one another conversation sent. In Dark Modern and Light Modern each notice is drawn as another
 * conversation's message is: Agent Tower's mark (the extension's icon) at its left, its name, Agent Tower notice, and
 * the time over one line in a grey bubble saying which conversation and what happened, in the type of the other
 * conversation's message, with no dashed frame; a click opens the notice in that bubble's place, a line for the
 * conversation without its key or the notice's opening words. The theme and the tabs are put back as they were.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const cx = require('./cx-timeline-rows');
const t3 = require('./t3-replies-common');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];
const HEAD = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n';
const NOTICES = Object.freeze([
  { name: 'Release notes', what: 'finished its turn', text: `${HEAD}- "Release notes" (claude:00000000-0000-4000-8000-0000000000a1) finished its turn. Its reply begins: The notes for the upload client are drafted and wait for a review.` },
  { name: 'Docs pass', what: 'is waiting for the user', text: `${HEAD}- "Docs pass" (claude:00000000-0000-4000-8000-0000000000a2) is waiting for the user.` },
  { name: 'Plan review', what: 'no longer asks the user the question you were told of', text: `${HEAD}- "Plan review" (claude:00000000-0000-4000-8000-0000000000a3) no longer asks the user the question you were told of: "Ship the retry change today?". The user may have answered in the conversation.` },
]);
const RELAYED = 'Sent by the supervisor "Lead planner" (claude:00000000-0000-4000-8000-0000000000b1) for the user:\nPlease look at the nightly build first.';
const PEER = 'Another Claude session sent a message:\n<cross-session-message from="uds:/run/stand-in/peer.sock" from-name="Build helper" from-mode="prompting">\nThe build of the upload client is green again.\n</cross-session-message>';

/* The view of a supervisor's conversation for `engine`: a notice while idle, a turn with a notice that came while it ran,
   the third notice, the supervisor's message and another conversation's. */
function viewFor(engine) {
  const t0 = Date.now() - 60000;
  const events = [
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Watch the release work for me.', at: t0 },
    { type: 'turnStart', turnId: 'tn1', at: t0 },
    { type: 'text', delta: 'Watching it.', at: t0 + 2000 },
    { type: 'turnEnd', turnId: 'tn1', reason: 'endTurn', at: t0 + 3000 },
    { type: 'userMessage', text: NOTICES[0].text, at: t0 + 10000 },
    { type: 'userMessage', text: 'Go on with the docs.', at: t0 + 20000 },
    { type: 'turnStart', turnId: 'tn2', at: t0 + 20000 },
    { type: 'toolCall', id: 'call_tn1', name: engine === 'codex' ? 'shell' : engine === 'opencode' ? 'bash' : 'Bash', input: { command: 'ls docs' }, at: t0 + 21000 },
    { type: 'toolResult', id: 'call_tn1', content: 'guide.md', isError: false, at: t0 + 22000 },
    { type: 'userMessage', text: NOTICES[1].text, at: t0 + 23000 },
    { type: 'text', delta: 'The docs are in guide.md.', at: t0 + 25000 },
    { type: 'turnEnd', turnId: 'tn2', reason: 'endTurn', at: t0 + 26000 },
    { type: 'userMessage', text: NOTICES[2].text, at: t0 + 30000 },
    { type: 'userMessage', text: RELAYED, at: t0 + 40000 },
    { type: 'userMessage', text: PEER, at: t0 + 50000 },
  ];
  return vm.toView(vm.reduceAll(events, vm.initialState(), t0 + 55000));
}

/* In the page: each of Agent Tower's notices and the type of the other conversation's message. */
function readNotices() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const log = document.getElementById('log');
  const lr = log.getBoundingClientRect();
  const notices = [...document.querySelectorAll('#log details.aside.tower-notice')].filter(shown).map((d) => {
    const mark = d.querySelector('.tn-mark svg');
    const line = d.querySelector('.tn-line');
    const words = d.querySelector('.tn-words');
    const name = d.querySelector('.tn-name');
    const body = d.querySelector('.aside-text');
    const cs = getComputedStyle(d);
    return { name: name ? name.textContent : '', words: words ? words.textContent : '', mark: !!mark && shown(mark) && mark.getBoundingClientRect().width >= 18,
      lineHeight: line ? line.getBoundingClientRect().height : 0, wordsFont: words ? getComputedStyle(words).fontSize : '', nameFont: name ? getComputedStyle(name).fontSize : '',
      dashed: [cs.borderTopStyle, line ? getComputedStyle(line).borderTopStyle : ''].includes('dashed'), inColumn: d.getBoundingClientRect().right <= lr.right + 1,
      open: d.open, body: body && shown(body) ? body.textContent : '' };
  });
  const peer = [...document.querySelectorAll('#log .msg.user.peer')].filter(shown).find((r) => !r.classList.contains('line-msg'));
  const pb = peer && peer.querySelector('.bubble');
  const pf = peer && peer.querySelector('.peer-from');
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return { notices, peerFont: pb ? getComputedStyle(pb).fontSize : '', peerHeadFont: pf ? getComputedStyle(pf).fontSize : '',
    lineHeight: pb ? parseFloat(getComputedStyle(pb).lineHeight) || 0 : 0, theme, focus: document.body.classList.contains('focus-view') };
}

/* In the page: opens or folds notice `i`. */
function toggleNotice(i) {
  const d = [...document.querySelectorAll('#log details.aside.tower-notice')][i];
  const s = d && d.querySelector('summary');
  if (!s) return false;
  s.click();
  return true;
}

/* One entry per agent, { engine, agent, open }: `open()` opens a tab with a new conversation (Claude Code on the
   stand-in claude program, Codex on the stand-in app-server, and OpenCode) and resolves to { id, done } for its tab,
   where `done()` closes it, or to null. */
function agentPages(t) {
  const { call, until } = t;
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  return [
    { engine: 'claude', agent: 'Claude Code', open: async () => { const c = await t3.open(t, 'tower-notice'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'codex', agent: 'Codex', open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      const got = await cx.codexPage(t);
      const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
      return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
    } },
    { engine: 'opencode', agent: 'OpenCode', open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
  ];
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* The picture of each agent's page, by its name. */
  const picture = (engine, opts) => {
    switch (engine) {
      case 'claude': return shot('tower-notice-look-claude-dark', opts);
      case 'codex': return shot('tower-notice-look-codex-dark', opts);
      default: return shot('tower-notice-look-opencode-dark', opts);
    }
  };
  const pages = agentPages(t);
  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `tower notice: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `tower notice: the ${p.agent} page loads`)) continue;
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
        for (const [tag, name] of THEMES) {
          await theme(name);
          const r = await until(async () => { const v = await chat.evaluate(readNotices).catch(() => null); return v && v.theme === tag && v.notices.length === 3 ? v : null; }, 20000, 200);
          const n = r ? r.notices : [];
          check(n.length === 3 && n.every((x) => x.mark && x.name === 'Agent Tower notice' && !x.dashed && x.inColumn && !x.open),
            `${p.agent}, ${tag}: each notice, whether it came while idle or during a turn, is folded, with Agent Tower's mark at its left, the name Agent Tower notice and no dashed frame`, r);
          check(n.length === 3 && NOTICES.every((want, i) => n[i].words.includes(`"${want.name}"`) && n[i].words.includes(want.what) && !/claude:0000/.test(n[i].words)),
            `${p.agent}, ${tag}: each notice's line names the conversation and which of the three events happened`, n.map((x) => x.words));
          check(n.length === 3 && !!r.lineHeight && n.every((x) => x.lineHeight <= r.lineHeight * 1.2 + 12),
            `${p.agent}, ${tag}: each notice is a single line, the same height as a line of the other conversation's message bubble`, r && { lines: n.map((x) => x.lineHeight), lineHeight: r.lineHeight });
          check(n.length === 3 && !!r.peerFont && n.every((x) => x.wordsFont === r.peerFont && x.nameFont === r.peerHeadFont),
            `${p.agent}, ${tag}: the notice's text and its name use the type of another conversation's message and sender line`, r && { notice: n.map((x) => [x.wordsFont, x.nameFont]), peer: [r.peerFont, r.peerHeadFont] });
          if (tag === 'dark') {
            await picture(p.engine, { features: ['tower-notice-look'], part: EDITOR,
              expect: `A ${p.agent} page in a dark theme: three of Agent Tower's notices, each with Agent Tower's mark (a dark rounded square with three coloured parts) at its left, "Agent Tower" and a time over a grey bubble of one line, '"Release notes" finished its turn', '"Docs pass" is waiting for the user' (between a command and a reply) and '"Plan review" no longer asks the user the question you were told of', each with a chevron and named "Agent Tower notice"; below them the supervisor's message and Build helper's message with its round letter mark, in the same type. Not: a dashed frame, the notice's whole text spread out, or an id like claude:0000.` });
          }
        }
        await chat.evaluate(toggleNotice, 1);
        const open = await until(async () => { const v = await chat.evaluate(readNotices).catch(() => null); return v && v.notices[1] && v.notices[1].open && v.notices[1].body.includes('is waiting for the user') ? v : null; }, 10000, 200);
        check(!!open && open.notices[1].body.includes('Docs pass') && !/not a message from the user|claude:0000/.test(open.notices[1].body),
          `${p.agent}: a click opens the notice in its line's place, a line for the conversation without its key or the notice's opening words`, open && open.notices[1]);
        await chat.evaluate(toggleNotice, 1);
      } finally {
        await opened.done();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readNotices, viewFor, agentPages };
