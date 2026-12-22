// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bell of a reply not read yet, on a chat tab's icon (chat/src/host/logo.js, the icon with the bell) and on its
 * session list row, for test/vscode/chat/run.js on the fake backend: the two say the same thing at the same time, and
 * no tab's title has a bell after it at any reading. Every tenth of a second for four seconds the step reads both, and
 * prints when each showed the bell.
 *   E1  A reply that lands in the conversation in front, while the user looks at it, is read: no bell on its tab,
 *       and none on its row, not even for a moment.
 *   E2  One that lands in a conversation that came to the front less than a moment before, the user moving on to
 *       another right after, is read too: the row of the conversation left has no bell, as its tab has none.
 *   E3  One that landed in a conversation behind another has the bell on both; brought to the front, the
 *       conversation is read as its tab comes forward, as on the Claude Code panel, and the bell goes from its tab
 *       and, as soon as the session list has read the chat's rows again, from its row.
 * The conversations it makes are closed at the end.
 */
const path = require('path');
const sessionList = require('./session-list');
const { isUnread, tabIconFile } = require('./tab-icons');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const { COLOUR, TEXT } = require(path.join(ROOT, 'src', 'envelope.js'));
const ASK = (word) => `Reply with only the word ${word}.`;
const SIDEBAR = '#workbench\\.parts\\.sidebar';

/* The chat tabs of the window: conversation, label and whether in front. */
const chatTabs = (call) => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat")
  .map((t) => ({ id: t.input.uri.path.split("/")[1], label: t.label, active: t.isActive && g.isActive })));`);
const enveloped = (label) => String(label || '').includes(COLOUR) || String(label || '').includes(TEXT);

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const list = sessionList.create({ page, call, until, sleep });
  const OC = (await ext('return api.test.source ? api.test.source.id : "";')) || 'opencode';
  const made = [];
  /* A new conversation in front, named `title`, which has had one turn. */
  const start = async (title, word) => {
    const known = ((await chatTabs(call)) || []).map((y) => y.id);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const y = ((await chatTabs(call)) || []).find((z) => z.active && !known.includes(z.id)); return y ? y.id : null; }, 30000);
    if (!id) return '';
    made.push(id);
    await ext('await api.test.send(arg.id, arg.text); return true;', { id, text: ASK(word) });
    const done = await until(() => ext('const s = api.test.snapshot(arg); return !!(s && s.activity === "stopped" && s.lastReplyAt);', id), 60000);
    if (!done) return '';
    await ext('return api.test.rename(arg.id, arg.title);', { id, title });
    return id;
  };
  const front = (id) => call(`return vscode.commands.executeCommand("agentTower.openConversation", { sourceId: ${JSON.stringify(OC)}, sessionId: arg, title: "" });`, id).catch(() => {});
  const inFront = async (id) => ((await chatTabs(call)) || []).some((y) => y.id === id && y.active);
  /* The readings in which a tab's title had a bell after it, which none may have. */
  const titled = [];
  /* Whether conversation `id`'s tab icon and its session list row show the bell. */
  const marks = async (id) => {
    const tab = ((await chatTabs(call)) || []).find((y) => y.id === id);
    const row = await list.sl.evaluate((x) => {
      const r = ['opencode', 'opencode-plus'].map((src) => document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify([src, x])}']`)).find(Boolean);
      return r ? !!r.querySelector('.sl-unread') : null;
    }, id).catch(() => null);
    if (tab && enveloped(tab.label)) titled.push(tab.label);
    return { tab: tab ? isUnread(await tabIconFile(page, tab.label)) : null, row };
  };
  /* Reads them every tenth of a second for `ms`: [ms since `from`, tab, row] each. */
  const follow = async (id, from, ms = 4000) => {
    const out = [];
    while (Date.now() - from < ms) {
      const m = await marks(id);
      out.push([Date.now() - from, m.tab, m.row]);
      await sleep(100);
    }
    return out;
  };
  const when = (line, i) => line.filter((x) => x[i] === true).map((x) => x[0]);
  const say = (name, line) => console.log(`  note  ${name}: tab bell at ${JSON.stringify(when(line, 1))} ms, row bell at ${JSON.stringify(when(line, 2))} ms, of ${line.length} readings`);
  try {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const behind = await start('Seen behind', 'mike');
    const ahead = behind ? await start('Seen ahead', 'november') : '';
    check(!!behind && !!ahead, 'two conversations open, each in a tab of its own, the second in front', { behind, ahead });
    if (!behind || !ahead) return;
    check(!!await list.show(), "Agent Tower's session list opens in the side bar");
    await sleep(2000);

    // E1. A reply in the conversation in front.
    await ext('await api.test.send(arg.id, arg.text); return true;', { id: ahead, text: ASK('oscar') });
    const sent1 = Date.now();
    const landed1 = await until(() => ext('const s = api.test.snapshot(arg.id); return !!(s && s.activity === "stopped" && s.lastReplyAt > arg.at);', { id: ahead, at: sent1 - 1000 }), 30000);
    const line1 = await follow(ahead, Date.now());
    say('E1, a reply in the conversation in front', line1);
    check(!!landed1 && line1.every((x) => x[1] === false && x[2] === false),
      'a reply that lands in the conversation in front shows no bell on its tab, and none on its session list row at any reading for four seconds', line1);
    await page.mouse.move(2, 450);
    await shot('se1-front-reply-read', { part: SIDEBAR, features: ['unread envelope'],
      expect: 'The session list in the side bar, with the row "Seen ahead" (the conversation in front, its stripe solid) and the row "Seen behind" below or above it: neither row has a bell icon. Rows an earlier step left may be there too. No error.' });

    // E2. Brought to the front, a reply at once, and then another conversation brought to the front.
    await front(behind);
    await until(() => inFront(behind), 10000, 100);
    await sleep(2000);
    await front(ahead);
    await until(() => inFront(ahead), 10000, 50);
    await ext('await api.test.send(arg.id, arg.text); return true;', { id: ahead, text: ASK('papa') });
    const sent2 = Date.now();
    await until(() => ext('const s = api.test.snapshot(arg.id); return !!(s && s.activity === "stopped" && s.lastReplyAt > arg.at);', { id: ahead, at: sent2 - 1000 }), 30000, 50);
    console.log(`  note  E2: the reply landed ${Date.now() - sent2} ms after it was sent; another conversation comes to the front now`);
    await front(behind);
    await until(() => inFront(behind), 10000, 100);
    const line2 = await follow(ahead, Date.now());
    say('E2, a reply and then another conversation in front', line2);
    const last2 = line2[line2.length - 1] || [];
    check(last2[1] === false && last2[2] === false, 'one that lands in a conversation just brought to the front, another coming to the front right after, has no bell on its tab, and none on its row once the list has read it', line2);

    // E3. A reply in the conversation behind, then that one brought to the front.
    await ext('await api.test.send(arg.id, arg.text); return true;', { id: ahead, text: ASK('quebec') });
    const both = await until(async () => { const m = await marks(ahead); return m.tab && m.row ? m : null; }, 30000);
    check(!!both, 'a reply that lands in the conversation behind has the bell on its tab and on its row', both || await marks(ahead));
    await front(ahead);
    await until(() => inFront(ahead), 10000, 50);
    const shown = Date.now();
    const line3 = await follow(ahead, shown);
    say('E3, the conversation behind brought to the front', line3);
    const tabGone = line3.find((x) => x[1] === false), rowGone = line3.find((x) => x[2] === false);
    const at2s = line3.find((x) => x[0] >= 2000) || [];
    check(!!tabGone && !!rowGone && rowGone[0] - tabGone[0] < 1000 && at2s[1] === false && at2s[2] === false,
      'brought to the front, its tab loses the bell at once and its row within a second of it, well before the 1.5 seconds in front after which the list counts any conversation seen', { tabGone, rowGone, at2s, line: line3 });
    check(!titled.length, 'no reading found a bell after a tab\'s title: the bell is on the tab\'s icon', titled.slice(0, 5));
    await page.mouse.move(2, 450);
    await shot('se2-front-read-together', { features: ['unread envelope'],
      expect: 'The chat tab "Seen ahead" in front, nothing after its title and no bell on its icon; the tab "Seen behind" beside it, with no bell either. In the side bar\'s session list neither row "Seen ahead" nor "Seen behind" has a bell icon. Rows and tabs an earlier step left may be there too. No error.' });
  } finally {
    await list.away().catch(() => {});
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await sleep(500);
  }
}

module.exports = { run };
