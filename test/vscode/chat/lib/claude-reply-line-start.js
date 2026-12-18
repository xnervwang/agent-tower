// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time line of a reply other than the last on a Claude Code and an OpenCode page, as the Claude Code panel's new look
 * leaves the room under it, for test/vscode/chat/run.js, drawn from view-model items the step gives the page (a reset):
 * two finished turns, as wide as the editor area and 262px wide, in a dark and a light theme. The earlier turn's reply,
 * whose Copy and Bookmark are hidden at rest, has its time line from the words' left edge, as the other time lines of
 * the column start there, with no empty room before it; under the pointer its Copy and Bookmark show after the line, on
 * its line, apart from it, and the line does not move; the last reply keeps Copy and Bookmark at the words' left with
 * its line after them (media/claude-reply-room.css). The theme and the layout are put back as they were.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const t3 = require('./t3-replies-common');
const { laidOut } = require('./editor-room');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]);
const MODELS = { claude: 'claude/claude-opus-5-5-20261201', opencode: 'amazon-bedrock/anthropic.claude-opus-5-5-20261201-v1:0' };
const FIRST = 'Both read the whole file at once; the reader does it for the config only.';
const SECOND = 'The writer now streams the file in slices, so a large file no longer sits in memory whole.';

/* The events of two finished turns, each a message and a reply with its figures. */
function twoTurns(engine, t0) {
  const turn = (id, at, ask, words) => [
    { type: 'userMessage', text: ask, at },
    { type: 'turnStart', turnId: id, at, modelId: MODELS[engine], effort: 'medium' },
    { type: 'text', delta: words, at: at + 2000 },
    { type: 'usage', input: 61000, output: 900, contextUsed: 61900, contextWindow: 1000000, costUsd: 0.042 },
    { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 4000 },
  ];
  return [{ type: 'ui.agent', engine }, ...turn('ct1', t0, 'Why is the parser slow on long files?', FIRST), ...turn('ct2', t0 + 20000, 'Then make it stream.', SECOND)];
}

/* In the page: each reply with Copy and Bookmark, its words, the shown part of its time line and its buttons. */
function readTails() {
  const log = document.getElementById('log');
  const cs = getComputedStyle(log);
  const lr = log.getBoundingClientRect();
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, mid: (b.top + b.bottom) / 2 }; };
  const textBox = (root) => {
    if (!root) return null;
    const r = document.createRange();
    let out = null;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      r.selectNodeContents(n);
      for (const x of r.getClientRects()) {
        if (!x.width) continue;
        out = out ? { left: Math.min(out.left, x.left), right: Math.max(out.right, x.right), top: Math.min(out.top, x.top), bottom: Math.max(out.bottom, x.bottom) }
          : { left: x.left, right: x.right, top: x.top, bottom: x.bottom };
      }
    }
    if (out) out.mid = (out.top + out.bottom) / 2;
    return out;
  };
  const replies = [...log.querySelectorAll(':scope > .msg.reply.tl')].filter((n) => n.querySelector(':scope > .reply-acts'));
  return {
    theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark', width: log.clientWidth,
    column: { left: lr.left + parseFloat(cs.paddingLeft), right: lr.right - parseFloat(cs.paddingRight) },
    replies: replies.map((n) => {
      const meta = n.querySelector(':scope > .meta');
      const mb = box(meta);
      const line = textBox(meta);
      /* What shows of the line: its text, up to the edge that cuts it. */
      const shown = line && mb ? { left: line.left, right: Math.min(line.right, mb.right - parseFloat(getComputedStyle(meta).paddingRight)), top: line.top, bottom: line.bottom, mid: line.mid } : null;
      return { room: n.dataset.actsRoom || '', last: n.classList.contains('last-reply'), words: textBox(n.querySelector(':scope > .md')), line: shown, meta: mb,
        text: meta ? meta.textContent.replace(/\s+/g, ' ').trim() : '',
        buttons: [...n.querySelectorAll(':scope > .reply-acts > .reply-act')].map((b) => ({ ...box(b), opacity: getComputedStyle(b).opacity })) };
    }),
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder } = t;
  const file = path.join(folder, 'reply-line-notes.txt');
  fs.writeFileSync(file, 'A file beside the chat, so that the chat is narrow.\n');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const share = (px) => page.evaluate(({ w, sel }) => { const e = document.querySelector(sel); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.85, Math.max(0.1, w / all)) : 0.3; }, { w: px, sel: EDITOR });
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);
  const besideFile = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true, preview: false }); return true;`, file);
  const closeFile = () => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => false);
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  const near = (a, b, d = 1) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  const apart = (a, b) => !!a && !!b && (a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
  const reset = (f, events, now) => { const v = vm.toView(vm.reduceAll(events, vm.initialState(), now)); return f.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v); };
  const narrow = async (find, w) => {
    await single();
    if (w) { await besideFile(); await laidOut(t, await find(), async () => layout(await share(w))); }
    return find();
  };

  const pages = [
    { engine: 'claude', agent: 'Claude Code', open: async () => { const c = await t3.open(t, 'reply-line'); return c ? { id: c.id, done: () => c.close() } : null; } },
    { engine: 'opencode', agent: 'OpenCode', open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
  ];
  try {
    for (const p of pages) {
      await theme(THEMES[0][0]);
      await single();
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `a new ${p.agent} conversation opens in a tab for its replies' time lines`, opened)) { if (opened) await opened.done(); continue; }
      const find = () => frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
      try {
        const t0 = Date.now() - 120000;
        for (const [name, kind] of THEMES) {
          await theme(name);
          for (const w of [0, 262]) {
            const f = await narrow(find, w);
            if (!check(!!f, `the ${p.agent} page is found ${w ? `${w}px` : 'as wide as the editor area'} wide`)) { if (w) await closeFile(); continue; }
            await reset(f, twoTurns(p.engine, t0), t0 + 30000);
            const where = `${p.agent}, ${w ? `${w}px` : 'editor-wide'}, ${kind}`;
            await pointerAway(page, f, until);
            const r = await until(async () => { const x = await f.evaluate(readTails).catch(() => null); return x && x.theme === kind && x.replies.length === 2 && x.replies.every((y) => y.line && y.words && y.buttons.length === 2) ? x : null; }, 15000, 300)
              || await f.evaluate(readTails).catch(() => null);
            if (!check(!!r && r.replies.length === 2, `${where}: both turns' replies are drawn with a time line and Copy and Bookmark`, r)) { if (w) await closeFile(); continue; }
            const [early, last] = r.replies;
            check(!early.last && early.buttons.every((b) => b.opacity === '0'), `${where}: the earlier reply's Copy and Bookmark are hidden at rest`, early);
            check(near(early.line.left, early.words.left, 1) && near(early.line.left, r.column.left, 1),
              `${where}: the earlier reply's time line starts at the words' left edge, with no empty room before it (${(early.line.left - early.words.left).toFixed(1)}px in)`, { early, column: r.column });
            check(last.last && last.buttons.every((b) => b.opacity === '1') && near(last.buttons[0].left, last.words.left - (w ? 3 : 5), 1)
              && last.line.left >= last.buttons[1].right + 4 && last.buttons.every((b) => apart(b, last.line)),
              `${where}: the last reply keeps Copy and Bookmark at the words' left and its time line after them`, last);
            /* The pointer on the earlier reply: its buttons come after its line, which does not move. */
            await f.hover('#log > .msg.reply.tl:not(.last-reply) > .md');
            const h = await until(async () => { const x = await f.evaluate(readTails).catch(() => null); return x && x.replies.length === 2 && x.replies[0].buttons.every((b) => b.opacity === '1') ? x : null; }, 5000, 200)
              || await f.evaluate(readTails).catch(() => null);
            const e2 = h && h.replies[0];
            check(!!e2 && e2.buttons.every((b) => b.opacity === '1') && e2.buttons.every((b) => apart(b, e2.line)) && e2.buttons[0].left >= e2.line.right
              && e2.buttons.every((b) => Math.abs(b.mid - e2.line.mid) <= 1.5) && e2.buttons.every((b) => b.right <= r.column.right + 1),
              `${where}: under the pointer the earlier reply's Copy and Bookmark show after its time line, on its line, apart from it and inside the column`, e2);
            check(!!e2 && near(e2.line.left, early.line.left, 0.5) && near(e2.line.top, early.line.top, 0.5),
              `${where}: and the time line does not move when they show`, { rest: early.line, hover: e2 && e2.line });
            if (kind === 'dark' && p.engine === 'claude') {
              const look = { features: ['claude-reply-line-start'], part: EDITOR,
                expect: `A Claude Code conversation${w ? ' about 262 pixels wide, a text file on the right,' : ''} in a dark theme with two turns. Under the first reply one small grey time line that starts right at the left edge of the reply's words, like the other lines of the column, with Copy and Bookmark icons after it (the pointer is on that reply); under the last reply the Copy and Bookmark icons at the words' left edge and its time line after them. Not: a time line that starts some 50 pixels in with empty room before it.` };
              if (w) await shot('crl2-claude-reply-tails-narrow', look);
              else await shot('crl1-claude-reply-tails', look);
            }
            if (kind === 'light' && p.engine === 'opencode' && !w) {
              await shot('crl3-opencode-reply-tails', { features: ['claude-reply-line-start'], part: EDITOR,
                expect: 'An OpenCode conversation in a light theme with two turns: the first reply\'s time line starts at the left edge of its words, with Copy and Bookmark after it (the pointer is on that reply); the last reply has Copy and Bookmark at the words\' left and its time line after them.' });
            }
            await pointerAway(page, f, until);
            if (w) await closeFile();
          }
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await single();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, twoTurns };
