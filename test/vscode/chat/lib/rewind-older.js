// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list of Rewind to before… of a long conversation's page, for test/vscode/chat/run.js on the fake backend: Agent
 * Tower's own chat panel (chat/src/ui/chat-panel.js) in a tab of this window, on a Claude Code and then an OpenCode
 * conversation of the test's whose replay of 400 turns the panel cuts to its latest 600 rows, the 200 turns before them
 * held behind Show older messages; the panel rewinds through a stand-in that keeps what it was asked to rewind to.
 *
 * On each page: Esc pressed twice in the empty box opens the list of your messages in the view, which ends with Show
 * older messages, centred under the last row; pressed, it lists the messages of the turns held under the others, the
 * first of them current, the view and the log as they were; pressed until none are left, the list reaches the
 * conversation's first message and the button goes; picking one of the messages read that way rewinds to it, the
 * stand-in asked for the engine's message of that turn. Pictures of the list ending with Show older messages on the
 * Claude Code page in Dark Modern and Light Modern, and on the OpenCode page. What each check saw is in
 * <out>/rewind-older-<agent>.json.
 */
const fs = require('fs');
const path = require('path');

const AGENTS = ['claude', 'opencode'];
const NAMES = { claude: 'Claude Code', opencode: 'OpenCode' };
const THEMES = [['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']];
const EDITOR = '#workbench\\.parts\\.editor';

/* A short turn: its message, a reply and what it cost: three rows. */
function turn(n) {
  const at = Date.now() - 3 * 3600e3 + n * 1000;
  return [
    { type: 'turnStart', turnId: `t${n}`, at },
    { type: 'userMessage', messageId: `u${n}`, text: `message ${n}`, at },
    { type: 'text', delta: `reply ${n}`, at: at + 1 },
    { type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01, at: at + 2 },
    { type: 'turnEnd', turnId: `t${n}`, reason: 'endTurn', at: at + 3 },
  ];
}
const turns = (from, to) => { const out = []; for (let n = from; n <= to; n++) out.push(...turn(n)); return out; };

/* In the extension host: a chat page of a conversation of `engine` in a tab, its view the replay of `events`, which
   rewinds through a stand-in; info() says what the view holds and what the stand-in was asked. */
const OPEN = `
  const path = require('path');
  const ext = vscode.extensions.getExtension('xnervwang.agent-tower');
  const chatDir = path.join(ext.extensionPath, 'chat');
  const { ChatPanel } = require(path.join(chatDir, 'src', 'ui', 'chat-panel.js'));
  const listeners = new Set();
  const rewound = [];
  const conversation = { id: arg.id, engine: arg.engine, cwd: arg.cwd, title: 'Rewind older ' + arg.engine,
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    send: async () => ({ type: 'turnEnd', reason: 'endTurn' }),
    abort: async () => {}, setModel: async () => {}, dispose: () => {} };
  const panel = vscode.window.createWebviewPanel('agentTowerTestRewindOlder', 'Rewind older ' + arg.engine, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  const chat = new ChatPanel({ vscode, panel, extensionUri: vscode.Uri.file(chatDir), conversation, listModels: async () => [], respond: () => {}, history: [],
    rewind: async (target, how) => { rewound.push({ messageId: target.messageId, text: target.text, how: how || null }); return true; } });
  chat.replay(arg.events);
  const info = () => {
    const users = chat.state.items.filter((i) => i.kind === 'user').map((i) => i.text);
    return { items: chat.state.items.length, earlier: !!chat.state.earlier, held: chat.olderHeld ? chat.olderHeld.events.length : 0,
      first: users[0] || '', last: users[users.length - 1] || '', status: chat.state.status, rewound: rewound.slice() };
  };
  globalThis.__agentTowerRewindOlder = { chat, panel, info };
  return info();
`;
const L = 'globalThis.__agentTowerRewindOlder';

/* In the page: the open list of Rewind to before…, its rows' messages and which is current, its Show older messages
   and the line under it, and where the button sits against the list, the box and the last row (the box's content
   scrolled to its end first when `end`). */
function readList(end) {
  const box = document.querySelector('.cl-cover > .cl-dialog-box.cl-rewind-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const content = box.querySelector('.cl-dialog-content');
  if (end && content) content.scrollTop = content.scrollHeight;
  const rows = [...box.querySelectorAll('.cl-rewind-row')];
  const b = box.querySelector('.cl-rewind-older-btn');
  const n = box.querySelector('.cl-rewind-note');
  const ul = box.querySelector('.cl-rewind-list');
  const rb = box.getBoundingClientRect();
  const lr = ul ? ul.getBoundingClientRect() : rb;
  const br = b && b.getClientRects().length ? b.getBoundingClientRect() : null;
  const last = rows.length ? rows[rows.length - 1].getBoundingClientRect() : null;
  return {
    open: true,
    rows: rows.map((r) => ({ id: r.dataset.itemId || '', text: ((r.querySelector('.cl-rewind-text') || {}).textContent || '').trim(), current: r.classList.contains('cl-current') })),
    older: b ? b.textContent : '', busy: !!b && b.getAttribute('aria-disabled') === 'true', note: n && !n.hidden ? n.textContent : '',
    button: br && { mid: Math.round(br.left + br.width / 2 - (lr.left + lr.width / 2)), top: Math.round(br.top), height: Math.round(br.height), width: Math.round(br.width),
      inBox: br.left >= rb.left && br.right <= rb.right, cut: b.scrollWidth > b.clientWidth + 1 },
    lastBottom: last ? Math.round(last.bottom) : null,
  };
}
/* In the page: the user messages the log shows, first and last, and how many rows it has. */
function logUsers() {
  const log = document.getElementById('log');
  const words = [...log.querySelectorAll(':scope > [data-id], :scope > .log-block > [data-id]')].map((n) => n.textContent || '');
  const own = words.map((w) => (/(?:^|\W)(message \d+)(?:$|\W)/.exec(w) || [])[1]).filter(Boolean);
  return { rows: words.length, first: own[0] || '', last: own[own.length - 1] || '' };
}

/* t: { page, call, check, shot, until, sleep, frameWith, out, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out, folder } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  try {
    for (const engine of AGENTS) {
      const name = NAMES[engine];
      const id = `rewind-older-${engine}`;
      const seen = { engine };
      const note = (k, v) => { seen[k] = v; console.log(`  note  rewind-older ${engine} ${k}: ${JSON.stringify(v)}`); };
      await theme('Default Dark Modern');
      const opened = await call(OPEN, { id, engine, cwd: folder, events: turns(1, 400) }, 120000);
      note('opened', opened);
      const chat = await frameWith(page, '#input', 60000, id);
      if (!check(!!chat && opened.earlier && opened.held > 0 && opened.first === 'message 201',
        `rewind-older: a long ${name} conversation opens with its latest turns in the view, the ones before them held behind Show older messages`, opened)) continue;
      await until(() => chat.evaluate(() => document.getElementById('log').innerText.includes('reply 400') && document.body.dataset.status === 'idle').catch(() => false), 60000, 200);
      await until(async () => (await chat.evaluate((x) => document.body.classList.contains(x), 'vscode-dark')) || null, 15000, 200);
      const info = () => call(`return ${L}.info();`);
      const list = (end = false) => chat.evaluate(readList, end).catch(() => ({ open: false }));
      const logBefore = await chat.evaluate(logUsers);

      /* Esc twice in the empty box opens the list. */
      await chat.click('#input');
      await chat.press('#input', 'Escape');
      await chat.press('#input', 'Escape');
      let l = await until(async () => { const y = await list(); return y.open && y.rows.length ? y : null; }, 15000, 200);
      note('opened-list', l && { rows: l.rows.length, first: l.rows[0], last: l.rows[l.rows.length - 1], older: l.older });
      if (!check(!!l && l.rows[0].text === 'message 400' && l.rows[l.rows.length - 1].text === 'message 201' && l.older === 'Show older messages',
        `rewind-older: on a ${name} page, Rewind to before… lists your messages of the view, newest first, and ends with Show older messages`, l && { first: l.rows[0], last: l.rows[l.rows.length - 1], older: l.older })) {
        await call(`${L}.panel.dispose(); return true;`);
        continue;
      }
      l = await list(true);
      await sleep(300);
      l = await list(true);
      note('at-end', { button: l.button, lastBottom: l.lastBottom });
      check(!!l.button && Math.abs(l.button.mid) <= 2 && l.button.inBox && !l.button.cut && l.button.top >= l.lastBottom,
        `rewind-older: on a ${name} page, Show older messages sits under the last row, centred under the list, inside the box, its words whole`, { button: l.button, lastBottom: l.lastBottom });
      if (engine === 'claude') {
        for (const [shade, themeId, kind] of THEMES) {
          await theme(themeId);
          await until(async () => (await chat.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
          await sleep(400);
          await list(true);
          const expect = `A Claude Code chat tab in ${shade === 'dark' ? 'Dark Modern' : 'Light Modern'}, the page dimmed under the dialog "Rewind to before…", its list scrolled to its end: rows of "message N" with how long ago each was sent at the right, the last "message 201", and under the list, centred, the plain button "Show older messages" in the look of the one at the top of a long conversation's log (the input's background, a faint edge, round corners). Nothing overlaps, no word is cut short.`;
          if (shade === 'dark') await shot('rewind-older-claude-dark', { features: ['rewind-older'], part: EDITOR, expect });
          else await shot('rewind-older-claude-light', { features: ['rewind-older'], part: EDITOR, expect });
        }
        await theme('Default Dark Modern');
        await until(async () => (await chat.evaluate((x) => document.body.classList.contains(x), 'vscode-dark')) || null, 15000, 200);
      } else {
        await list(true);
        await shot('rewind-older-opencode', { features: ['rewind-older'], part: EDITOR,
          expect: 'An OpenCode chat tab in Dark Modern, the page dimmed under the dialog "Rewind to before…", its list scrolled to its end: rows of "message N" with how long ago each was sent at the right, the last "message 201", and under the list, centred, the plain button "Show older messages". Nothing overlaps, no word is cut short.' });
      }

      /* Pressed, it lists the messages before the view's under the others; the view stays as it was. */
      const had = l.rows.length;
      const hostBefore = await info();
      await chat.click('.cl-rewind-older-btn');
      l = await until(async () => { const y = await list(); return y.open && y.rows.length > had && !y.busy ? y : null; }, 20000, 200);
      const added = l ? l.rows.slice(had) : [];
      const hostAfter = await info();
      const logAfter = await chat.evaluate(logUsers);
      note('read', { had, added: added.length, first: added[0], last: added[added.length - 1], hostBefore, hostAfter, logBefore, logAfter });
      check(!!l && added.length > 0 && added[0].text === 'message 200' && added[0].current && added.every((r, i) => r.text === `message ${200 - i}`) && l.older === 'Show older messages',
        `rewind-older: on a ${name} page, Show older messages lists the messages of the turns held under the others, newest first, the first of them current`, { had, added: added.slice(0, 3), older: l && l.older });
      check(hostAfter.items === hostBefore.items && hostAfter.first === 'message 201' && hostAfter.held === hostBefore.held && logAfter.first === logBefore.first && logAfter.rows === logBefore.rows,
        `rewind-older: and the ${name} page's view and log stay as they were`, { hostBefore, hostAfter, logBefore, logAfter });

      /* Pressed until none are left, the list reaches the conversation's first message and the button goes. */
      let reads = 1;
      for (; reads < 10 && l && l.older; reads++) {
        const n = l.rows.length;
        await chat.click('.cl-rewind-older-btn');
        l = await until(async () => { const y = await list(); return y.open && !y.busy && (y.rows.length > n || !y.older) ? y : null; }, 20000, 200);
      }
      const texts = l ? l.rows.map((r) => r.text) : [];
      note('all', { reads, rows: texts.length, last: texts[texts.length - 1], older: l && l.older, note: l && l.note });
      check(!!l && !l.older && texts[texts.length - 1] === 'message 1' && texts.length === 400 && new Set(texts).size === 400 && !l.note,
        `rewind-older: on a ${name} page, pressed until none are left, the list reaches the conversation's first message and Show older messages goes`, { reads, rows: texts.length, last: texts[texts.length - 1], older: l && l.older, note: l && l.note });

      /* Picking one of the messages read that way rewinds to it. */
      const target = 'message 150';
      await chat.evaluate((w) => {
        const r = [...document.querySelectorAll('.cl-rewind-row')].find((x) => (x.querySelector('.cl-rewind-text') || {}).textContent === w);
        if (r) r.scrollIntoView({ block: 'center' });
        return !!r;
      }, target);
      await sleep(300);
      const picked = await chat.locator('.cl-rewind-row').filter({ has: chat.locator('.cl-rewind-text', { hasText: /^message 150$/ }) }).click({ timeout: 10000 }).then(() => true, () => false);
      note('picked', picked);
      const done = await until(async () => { const y = await info(); return y.rewound.length ? y : null; }, 15000, 200);
      const closed = !(await list()).open;
      note('rewound', { done, closed });
      check(!!done && done.rewound.length === 1 && done.rewound[0].messageId === 'u150' && done.rewound[0].text === target && closed,
        `rewind-older: on a ${name} page, picking a message read before the view closes the list and rewinds to before it, the engine's message of that turn`, { done, closed });

      fs.writeFileSync(path.join(out, `rewind-older-${engine}.json`), JSON.stringify(seen, null, 1));
      await call(`${L}.panel.dispose(); return true;`);
      await sleep(500);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, turn };
