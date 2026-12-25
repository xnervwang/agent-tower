// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of what only a Claude Code conversation has, named claude-<what>, for docs/claude.md. Each is a shot of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives. The demo conversation
 * runs on the stand-in claude program, which no picture sends a message to: what a picture shows comes from the
 * conversation's transcript, or from what the stand-in answers to the page's own requests (its models, its MCP
 * servers). A picture that needs a different channel sets agentTower.chat.claude.channels while it is taken and puts
 * the value back after it.
 *
 * The stand-in's profile t1-menu-mcp (test/vscode/chat/helper/stand-in-profiles) lists five efforts for its model and
 * a few made-up MCP servers; claude-model-menu sets it before the demo conversation's program first starts, and
 * claude-mcp-dialog, which comes after it, uses the same program.
 */

const fs = require('fs');
const path = require('path');

const CHANNELS = 'agentTower.chat.claude.channels';
const STAND_IN = path.join(__dirname, '..', 'chat', 'helper', 'claude-stand-in.js');
/* What makes Claude Code look signed out to Agent Tower, as the chat window test's sign-in step gives it. */
const NO_SIGN_IN = { CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0',
  ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '' };
/* A program named claude that runs the stand-in, written by prepare(): a channel whose program is node is taken for a
   program of the channel's own, which decides how it signs in, so no sign-in page would show. */
let launcher = '';
/* The channels setting changed by `change` (the body of a function of the current list, as JavaScript that returns
   the new list), resolving with the list as it was. */
const editChannels = (t, change) => t.call(`const c = vscode.workspace.getConfiguration();
  const cur = c.get(${JSON.stringify(CHANNELS)}) || [];
  const next = ((list) => { ${change} })(JSON.parse(JSON.stringify(cur)));
  await c.update(${JSON.stringify(CHANNELS)}, next, vscode.ConfigurationTarget.Global);
  return cur;`);
const putChannels = (t, list) => t.call(`await vscode.workspace.getConfiguration().update(${JSON.stringify(CHANNELS)}, arg, vscode.ConfigurationTarget.Global); return true;`, list);
const closeTab = (t) => t.exec('workbench.action.closeActiveEditor').catch(() => {});
const shown = (selector) => new Function(`const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.getClientRects().length > 0 && !e.hidden;`);
/* The frame of the chat page in front that has `selector` on screen, within `ms`. */
const pageWith = (t, selector, ms = 30000) => t.frame(shown(selector), ms);
/* Turns agentTower.chat.conversationNavigation off (`off` true) or back to its default, and resolves once chat page `f`
   has it so: the page names it in body[data-off], whose sheet then leaves out the rail (chat-look.css). */
async function navOff(t, f, off) {
  await t.call('await vscode.workspace.getConfiguration().update("agentTower.chat.conversationNavigation", arg ? false : undefined, vscode.ConfigurationTarget.Global); return true;', off);
  const has = () => f.evaluate(() => String(document.body.dataset.off || '').split(' ').includes('conversationNavigation')).catch(() => null);
  if (!await t.until(async () => ((await has()) === off ? true : null), 10000, 100)) t.log(`navOff: the page did not turn its rail ${off ? 'off' : 'on'}`);
}
/* Puts the log of chat page `f` at its end the page's own way, its Jump to bottom button or, where the page has no room
   for that, the rail's To the end (chat.js scrollEnd), and resolves once the page has it there: the log scrolled to its
   foot and the Jump to bottom button hidden again. */
async function logAtEnd(t, f) {
  const state = () => f.evaluate(() => {
    const l = document.getElementById('log');
    const jump = document.getElementById('toBottom');
    return { end: !!l && l.scrollHeight - l.scrollTop - l.clientHeight < 1, jump: !!jump && !jump.hidden };
  }).catch(() => ({ end: false, jump: false }));
  const s = await state();
  if (s.end && !s.jump) return;
  await f.locator(s.jump ? '#toBottom' : '#railBottom').first().click().catch(() => {});
  if (!await t.until(async () => { const n = await state(); return n.end && !n.jump ? true : null; }, 10000, 100)) t.log('logAtEnd: the log did not come to its end');
}

let saved = null;

function prepare(demo) {
  if (process.platform === 'win32') return;
  const dir = path.join(demo.home, '.local', 'claude-shots-bin');
  fs.mkdirSync(dir, { recursive: true });
  launcher = path.join(dir, 'claude');
  fs.writeFileSync(launcher, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(STAND_IN)} "$@"\n`, { mode: 0o755 });
}

const shots = [
  {
    /* A new conversation when Claude Code has no sign-in: the channel without its API key. */
    name: 'claude-signin-page',
    async arrange(t) {
      saved = await editChannels(t, `return [{ name: list[0].name, program: ${JSON.stringify(launcher)}, args: [], env: ${JSON.stringify(NO_SIGN_IN)} }];`);
      await t.sleep(1000);
      await t.exec('agentTower.chat.newClaudeConversation');
      if (!await pageWith(t, '#clSignIn')) t.log('claude-signin-page: no sign-in page in 30 s');
      await t.sleep(1000);
    },
    area: (t) => t.editor(),
    async restore(t) {
      await closeTab(t);
      if (saved) await putChannels(t, saved);
      saved = null;
      await t.sleep(1000);
    },
  },
  {
    /* A new Claude Code conversation's page: its mark, the folder's recent conversations and the message box. */
    name: 'claude-new-page',
    async arrange(t) {
      await t.exec('agentTower.chat.newClaudeConversation');
      if (!await pageWith(t, '#recent')) t.log('claude-new-page: no recent conversations in 30 s');
      await t.sleep(1000);
    },
    area: (t) => t.editor(),
    restore: closeTab,
  },
  {
    /* The demo conversation: tool rows, a reply, its figures, the plan bar and the message box. */
    name: 'claude-chat-page',
    arrange: (t) => t.open('claude'),
    area: (t) => t.editor(),
  },
  {
    /* A reply with a table, scrolled to the middle of the page. */
    name: 'claude-reply-table',
    async arrange(t) {
      const f = await t.open('claude');
      const found = f && await f.evaluate(() => {
        const tables = [...document.querySelectorAll('#log .msg.reply table')];
        const last = tables[tables.length - 1];
        if (last) last.scrollIntoView({ block: 'center' });
        return !!last;
      });
      if (!found) t.log('claude-reply-table: no table in the demo conversation');
      await t.sleep(800);
    },
    async area(t) {
      const f = await t.open('claude');
      if (!f) return null;
      const box = await f.evaluate(() => {
        const tables = [...document.querySelectorAll('#log .msg.reply table')];
        const last = tables[tables.length - 1];
        const wrap = last && (last.closest('.table-wrap, .md-table, figure') || last);
        const r = wrap && wrap.getBoundingClientRect();
        if (!r) return null;
        /* The rail stands on the log's right edge, 8px beside the column a full-width table fills; where it shows
           beside the table, the picture's left of the rail is all the room it has at that side. */
        const rail = document.getElementById('rail');
        const rr = rail && rail.getBoundingClientRect();
        const cs = rail && getComputedStyle(rail);
        const shows = !!rr && rr.width > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0
          && rr.bottom > r.top - 14 && rr.top < r.bottom + 14;
        return { x: r.left, y: r.top, width: r.width, height: r.height, railLeft: shows ? rr.left : null };
      });
      const el = await f.frameElement();
      const fb = el && await el.boundingBox();
      /* The same room at both sides, so the table stays in the middle of the picture: 14px, or less when the rail is
         nearer than that, so that none of its buttons is cut in half at the picture's right edge. */
      const side = box && box.railLeft != null ? Math.max(1, Math.min(14, Math.floor(box.railLeft - (box.x + box.width)) - 2)) : 14;
      if (side < 14) t.log(`claude-reply-table: ${side}px of room at the sides, to keep the rail out of the picture`);
      const b0 = box && fb ? t.around({ x: fb.x + box.x, y: fb.y + box.y, width: box.width, height: box.height }, 14) : null;
      const b = b0 && { ...b0, x: Math.max(0, fb.x + box.x - side), width: box.width + 2 * side };
      if (!b) return null;
      /* Edges that would cut the line over the table or under it in half go in, clear of it. */
      const top = Math.min(fb.y + box.y, await t.edgeClear(f, b.y, 'down'));
      const bottom = Math.max(fb.y + box.y + box.height, await t.edgeClear(f, b.y + b.height, 'up'));
      return { ...b, y: top, height: bottom - top };
    },
    async restore(t) {
      const f = await t.open('claude');
      if (f) await f.evaluate(() => { const log = document.getElementById('log'); if (log) log.scrollTop = log.scrollHeight; });
    },
  },
  {
    /* The changes the demo conversation made, in the multi-file diff +N -M opens. */
    name: 'claude-session-changes',
    async arrange(t) {
      const f = await t.open('claude');
      const btn = f && f.locator('.cl-review').first();
      if (btn && await btn.count()) { await btn.click(); await t.sleep(3000); await t.quiet(); await t.sleep(500); } else t.log('claude-session-changes: no +N -M on the page');
      /* The conversation's page, narrower beside the diff, with nothing half under its pinned copy. */
      await t.unpin(await t.chat(t.demo.claude[0]), true, { past: 40, into: 30 });
    },
    area: (t) => t.editor(),
    async restore(t) { await t.unpin(await t.chat(t.demo.claude[0]), false); await closeTab(t); },
  },
  {
    /* Focus view on the demo conversation: each turn's calls folded into one line. The status bar, which the picture
       leaves out, is hidden, so that the page is taller by as much and the folded conversation shows from the day line
       over its first message. */
    name: 'claude-focus-view',
    async arrange(t) {
      await t.statusBar(false);
      const f = await t.open('claude');
      const btn = f && f.locator('#focusBtn').first();
      if (btn && await btn.count()) { await btn.click(); await t.sleep(1200); } else t.log('claude-focus-view: no Focus button');
      /* The folded log is shorter: nothing half under the pinned copy of the message, the log ending up to 80 px past
         its end for it. */
      if (f) await t.unpin(f, true, { past: 80, into: 30 });
    },
    area: (t) => t.editor(),
    async restore(t) {
      const f = await t.open('claude');
      if (f) await t.unpin(f, false);
      const btn = f && f.locator('#focusBtn[aria-pressed="true"]').first();
      if (btn && await btn.count()) { await btn.click(); await t.sleep(600); }
      await t.statusBar(true);
    },
  },
  {
    /* The Mode menu, from the mode pill under the message box. The rail at the page's right edge stands over a menu
       opened over the box where the two meet (claude-menu-look.css), halfway down the page whether or not the log is
       at its end, and the menu's top, five modes high, reaches it in a window this size. The picture is of the menu,
       so the rail is turned off for it (agentTower.chat.conversationNavigation, navOff()) and on again after. The log
       is at its end, so that the page shows no Jump to bottom button over the box. */
    name: 'claude-mode-menu',
    async arrange(t) {
      let f = await t.open('claude');
      if (f) await navOff(t, f, true);
      f = await t.open('claude');
      if (f) await logAtEnd(t, f);
      const pick = f && f.locator('.mode-pick:has(#mode)').first();
      if (pick && await pick.count()) { await pick.click(); await t.sleep(800); } else t.log('claude-mode-menu: no mode pill');
    },
    async area(t) {
      const f = await t.open('claude');
      const menu = f && await t.box(f, '.mode-menu');
      const pill = f && await t.box(f, '.mode-pick:has(#mode)');
      if (!menu) return null;
      /* The rail's buttons drawn over the menu, which the picture must not show. */
      const over = await f.evaluate(() => {
        const m = document.querySelector('.mode-menu').getBoundingClientRect();
        const rail = document.getElementById('rail');
        if (!rail || rail.hidden || getComputedStyle(rail).visibility === 'hidden' || getComputedStyle(rail).opacity === '0') return [];
        return [...rail.querySelectorAll('.rail-btn')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top;
        }).map((b) => b.id);
      }).catch(() => []);
      if (over.length) t.log(`claude-mode-menu: the rail's ${over.join(', ')} over the menu`);
      const box = t.around(t.union(menu, pill), 12);
      /* The top edge clear of a line of the page over the menu that it would cut in half. */
      const top = Math.min(menu.y - 2, await t.edgeClear(f, box.y, 'down'));
      return { ...box, y: top, height: box.y + box.height - top };
    },
    async restore(t) {
      const f = await t.open('claude');
      if (f) await navOff(t, f, false);
    },
  },
  {
    /* The model list with the effort under it. The program starts once something is typed in the message box. */
    name: 'claude-model-menu',
    async arrange(t) {
      saved = await editChannels(t, 'return list.map((ch, i) => (i ? ch : { ...ch, env: { ...(ch.env || {}), CLAUDE_STAND_IN_PROFILE: "t1-menu-mcp" } }));');
      await t.sleep(1000);
      const f = await t.open('claude');
      if (!f) return;
      await f.locator('#input').click();
      await t.page.keyboard.type('x');
      await t.sleep(300);
      await t.page.keyboard.press('Backspace');
      const ready = await t.until(() => f.evaluate(() => { const m = document.getElementById('model'); return !!m && !/Loading models/.test(m.textContent); }), 30000, 500);
      if (!ready) t.log('claude-model-menu: the model list did not load in 30 s');
      await f.locator('#model').click();
      await t.sleep(1000);
    },
    async area(t) {
      const f = await t.open('claude');
      const menu = f && await t.box(f, '#modelMenu');
      const pill = f && await t.box(f, '#model');
      return menu ? t.around(t.union(menu, pill), 12) : null;
    },
  },
  {
    /* Claude Code's MCP servers dialog, which /mcp opens, with the stand-in's made-up servers. */
    name: 'claude-mcp-dialog',
    async arrange(t) {
      const f = await t.open('claude');
      if (!f) return;
      await f.locator('#input').click();
      await t.page.keyboard.type('/mcp');
      await t.sleep(500);
      await t.page.keyboard.press('Enter');
      const open = await t.until(() => f.evaluate(() => /MCP servers/.test(document.body.innerText)), 20000, 500);
      if (!open) t.log('claude-mcp-dialog: the MCP servers dialog did not open in 20 s');
      await t.sleep(800);
    },
    /* The editor down to a little under the dialog: the message box under it names the stand-in's model. */
    async area(t) {
      const ed = await t.editor();
      const f = await t.open('claude');
      const marked = f && await f.evaluate(() => {
        const all = [...document.querySelectorAll('body *')].filter((e) => /MCP servers/.test(e.textContent) && /Learn more about MCP/.test(e.textContent));
        const box = all.filter((e) => !all.some((o) => o !== e && e.contains(o))).pop();
        if (box) box.setAttribute('data-shot', 'mcp');
        return !!box;
      });
      const b = marked && await t.box(f, '[data-shot="mcp"]');
      return b ? { ...ed, height: Math.min(ed.height, b.y + b.height + 48 - ed.y) } : ed;
    },
    async restore(t) {
      await t.page.keyboard.press('Escape');
      const f = await t.open('claude');
      if (f) await f.evaluate(() => { const i = document.getElementById('input'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } });
      if (saved) await putChannels(t, saved);
      saved = null;
      await t.sleep(800);
    },
  },
  {
    /* Two channels: the message box shows the conversation's channel, which can be changed between turns. */
    name: 'claude-channel-picker',
    async arrange(t) {
      saved = await editChannels(t, 'return [list[0], { ...list[0], name: "Bedrock" }];');
      await t.sleep(1500);
      /* The page reads the channels as it opens. */
      await t.open('claude');
      await closeTab(t);
      await t.sleep(800);
      await t.open('claude');
      await t.sleep(1500);
    },
    async area(t) {
      const f = await t.open('claude');
      return f ? t.around(await t.box(f, '#composer'), 10) : null;
    },
    async restore(t) {
      if (saved) await putChannels(t, saved);
      saved = null;
      await t.sleep(800);
    },
  },
];

module.exports = { shots, prepare };
