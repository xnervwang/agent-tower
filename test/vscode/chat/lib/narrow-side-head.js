// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title bar of the chat view in a narrow secondary side bar, for test/vscode/chat/run.js, on the fake backend and
 * the stand-in Codex app-server. With a conversation in the view its title bar has Session History, New Session and
 * Close the Sidebar's Conversation; in a side bar 300 pixels wide, about as wide as the Claude Code panel's side bar in a
 * window of common size, it has only the first two, as the Claude Code panel's side bar does (package.json, the view's
 * page saying its width to src/host/chat-sidebar.js NARROW), so that the view's name, Agent Tower Chat, is shown whole
 * there rather than all of it under VS Code's … of the side bar's views, and no close button of the view is beside
 * VS Code's own close; and it has no … menu, which VS Code would draw where the button was. Close the Sidebar's
 * Conversation, run as from the Command Palette, still closes the conversation. 500 pixels wide the button is back in the
 * title bar, beside the name. So for an OpenCode conversation and a Codex one alike: the title bar is the view's,
 * whichever agent's page it holds. The same title bar with the button left in it at 300 pixels is read too and noted,
 * for the record of what the button costs there.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js), at the width it had.
 */
const cx = require('./cx-timeline-rows');
const { sideLeftAsFound } = require('./editor-room');

const PART = '#workbench\\.parts\\.auxiliarybar';
const CLOSE = "Close the Sidebar's Conversation";
const NAME = 'Agent Tower Chat';
const NARROW = 300;
const WIDE = 500;
const KEY = 'agentTower.chat.sidebarNarrow';

/* In the workbench: the side bar's title bar, its width, whether the view's name is shown whole there (an element of
   the title bar, outside its buttons, that shows the whole name to the left of them), VS Code's … of the
   side bar's views with nothing else shown in its place, and the labels of the buttons shown. */
function headNow(name) {
  const p = document.getElementById('workbench.parts.auxiliarybar');
  const title = p && (p.querySelector(':scope > .composite.title') || p.querySelector('.title'));
  if (!title) return null;
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const acts = title.querySelector('.title-actions');
  const firstAct = acts ? Math.min(...[...acts.querySelectorAll('.action-item')].filter(shown).map((a) => a.getBoundingClientRect().left)) : Infinity;
  const named = [...title.querySelectorAll('*')].filter((e) => shown(e) && !e.closest('.title-actions') && !e.closest('.global-actions')
    && e.textContent.trim() === name && ![...e.children].some((c) => c.textContent.trim() === name));
  const whole = named.filter((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= firstAct + 0.5 && e.getBoundingClientRect().width > 0);
  const labelOf = (e) => e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent.trim();
  const actions = acts ? [...acts.querySelectorAll('.action-label')].filter(shown).map(labelOf) : [];
  const more = acts ? [...acts.querySelectorAll('.action-label')].filter((e) => shown(e) && (e.classList.contains('codicon-toolbar-more') || /More Actions/.test(labelOf(e)))) : [];
  const others = [...title.querySelectorAll('.action-label')].filter((e) => shown(e) && !e.closest('.title-actions')).map(labelOf);
  return { width: Math.round(p.getBoundingClientRect().width), name: named.length > 0, whole: whole.length > 0, actions, more: more.length, others,
    words: title.innerText.replace(/\s+/g, ' ').trim() };
}

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar, whose title bar the step reads', where)) return;
  const engineWas = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("engine"); return i ? i.globalValue : undefined;');
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const widthWas = await page.evaluate(() => { const e = document.getElementById('workbench.parts.auxiliarybar'); return e ? Math.round(e.getBoundingClientRect().width) : 0; });
  /* The side bar dragged by its left edge until it is `want` pixels wide; its width then. */
  const widthTo = async (want) => {
    for (let i = 0; i < 4; i++) {
      const edge = await page.evaluate(() => {
        const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
        const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
          .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
        return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
      });
      if (!edge) return 0;
      if (Math.abs(edge.width - want) < 1) break;
      await page.mouse.move(edge.x, edge.y);
      await page.mouse.down();
      await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
      await page.mouse.up();
      await sleep(600);
    }
    return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
  };
  const head = (test, ms = 10000) => until(async () => { const h = await page.evaluate(headNow, NAME).catch(() => null); return h && test(h) ? h : null; }, ms, 200);
  const read = () => page.evaluate(headNow, NAME).catch(() => null);
  const inline = (h) => h.actions.includes(CLOSE);

  const pages = [
    { agent: 'OpenCode', take: (o) => shot('nsh-01-opencode-side-head-300', o), wideShot: (o) => shot('nsh-03-opencode-side-head-500', o), open: async () => {
      await setEngine('opencode');
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
    } },
    { agent: 'Codex', take: (o) => shot('nsh-02-codex-side-head-300', o), wideShot: (o) => shot('nsh-04-codex-side-head-500', o), open: async () => {
      await cx.useStandIn(call);
      await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
    } },
  ];
  try {
    for (const p of pages) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
      await widthTo(WIDE);
      const before = ((await state()) || {}).current || '';
      await p.open();
      const id = await until(async () => { const s = (await state()) || {}; return s.current && s.current !== before ? s.current : null; }, 45000);
      if (!check(!!id, `a new ${p.agent} conversation is shown in the side bar`, await state())) continue;
      await until(async () => {
        for (const fr of page.frames()) {
          try { if ((await fr.$(`body[data-agent="${p.agent}"] #input`)) && (await fr.evaluate(() => document.body.dataset.conversation || '')) === id) return true; } catch (_) { /* gone */ }
        }
        return null;
      }, 45000);

      // NSH1. 500 pixels wide: the view's name and its three buttons, Close among them.
      const wide = await widthTo(WIDE);
      const w = (await head((h) => inline(h) && h.whole)) || await read();
      check(!!w && inline(w) && w.whole && w.actions.includes('Session History') && w.actions.includes('New Session'),
        `${wide} pixels wide, with a ${p.agent} conversation in the view, its title bar shows the name ${NAME} whole and Session History, New Session and ${CLOSE}`, w);
      await page.mouse.move(2, 450);
      await p.wideShot({ features: ['sidebar chat'], part: PART,
        expect: `The secondary side bar, ${WIDE} pixels wide, with a new ${p.agent} conversation. Its title bar reads "${NAME}" on the left, whole, then the history button (a clock with an arrow), the + button and the view's close button (×), a thin divider, and VS Code's maximize and close buttons at the right end.` });

      // NSH2. 300 pixels wide: Session History and New Session alone, and the name shown whole.
      const narrow = await widthTo(NARROW);
      check(Math.abs(narrow - NARROW) <= 1, `the secondary side bar is dragged to ${NARROW} pixels`, narrow);
      const n = (await head((h) => !inline(h) && h.whole)) || await read();
      check(!!n && n.whole && n.actions.filter(Boolean).join() === 'Session History,New Session' && !n.more,
        `${NARROW} pixels wide its title bar shows the name ${NAME} whole, with only Session History and New Session, as in the Claude Code panel's side bar: no ${CLOSE} beside VS Code's own close and no … menu in its place`, n);
      await page.mouse.move(2, 450);
      await p.take({ features: ['sidebar chat'], part: PART,
        expect: `The secondary side bar, ${NARROW} pixels wide, with a new ${p.agent} conversation. Its title bar reads "${NAME}" on the left, whole, then the history button (a clock with an arrow) and the + button, a thin divider, and VS Code's maximize and close buttons at the right end. There is one close button (×) in the title bar, VS Code's own at the far right, and no … button.` });
      /* For the record: the same title bar with the button left in it, the context key set by hand. */
      await call(`await vscode.commands.executeCommand("setContext", "${KEY}", false); return true;`).catch(() => {});
      const kept = (await head((h) => inline(h), 5000)) || await read();
      console.log(`  note  narrow side head (${p.agent}): with ${CLOSE} kept in the title bar at ${NARROW} pixels: ${JSON.stringify(kept)}`);
      console.log(`  note  narrow side head (${p.agent}): without it: ${JSON.stringify(n)}`);
      /* And, by width, whether the name is whole with the button kept, which decides the width below which the button
         is left out (NARROW_BELOW): the key stays as set here while the page's width stays on one side of that width. */
      if (p.agent === 'OpenCode') {
        const sweep = [];
        for (const x of [320, 340, 360, 380]) {
          const got = await widthTo(x);
          const h = (await head((v) => inline(v), 3000)) || await read();
          sweep.push(`${got}:${h && inline(h) ? (h.whole ? 'name whole' : 'name gone') : 'no button'}`);
        }
        console.log(`  note  narrow side head: the name with ${CLOSE} kept in the title bar, by width: ${sweep.join(' ')}`);
        await widthTo(NARROW);
      }
      await call(`await vscode.commands.executeCommand("setContext", "${KEY}", true); return true;`).catch(() => {});
      await head((h) => !inline(h), 5000);

      // NSH3. Close the Sidebar's Conversation, as from the Command Palette, closes the conversation there.
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      check(!!await until(async () => (((await state()) || {}).current === '') || null, 10000), `${CLOSE}, run as from the Command Palette, closes the ${p.agent} conversation in the narrow view`, await state());
      const empty = (await head((h) => !inline(h) && h.whole, 5000)) || await read();
      check(!!empty && empty.whole && !empty.more && !inline(empty), `with no conversation in the view its title bar has the name ${NAME} whole, and no ${CLOSE} or … menu`, empty);
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await cx.dropStandIn(call);
    await call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', engineWas).catch(() => {});
    if (widthWas > 0) await widthTo(widthWas);
  }
}

module.exports = { run: sideLeftAsFound(run), headNow };
