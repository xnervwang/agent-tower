// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step page-dialogs-long of test/vscode/chat/run.js: the boxes a chat page draws over itself whose words can be long
 * keep their buttons in view, the part that grows scrolling inside the box. On a new conversation's page:
 *
 * - Unable to send message, opened as the extension opens it (a sendBlocked message), with an agent's error of 400
 *   lines: its OK is inside the page.
 * - The other boxes, which open only from a turn's rows, a dialog's answer or a failed save, are put on the page with the
 *   classes and the structure their scripts give them, under the page's own style sheets, each with a text far longer
 *   than the page: Hook stats and a Codex reply's Memories cited (chat.js openHookStats, codex-chrome.js openTurnBox),
 *   Edit goal with its text box made taller than the page, Export's failed save (claude-export.js, session-export.js),
 *   a Claude Code dialog's confirmation box (claude-extras.js .cl-subbox), the image view's description (chat.js
 *   #imageView) and Codex's /status card with a long error (codex-composer.js showStatus). For each its buttons are
 *   inside the page and its long part scrolls.
 *
 * A picture of Unable to send message and of the Memories cited box for the look of the run.
 */
const NAME = 'page-dialogs-long';

/* In the page: whether each of `sels` (selectors) is inside the page's view, and whether `scroller` scrolls. */
function inView({ sels, scroller }) {
  const W = window.innerWidth, H = window.innerHeight;
  const one = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return { sel, there: false };
    const r = e.getBoundingClientRect();
    return { sel, there: true, inside: r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= H + 0.5 && r.right <= W + 0.5,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] };
  };
  const s = scroller ? document.querySelector(scroller) : null;
  return { view: [W, H], buttons: sels.map(one), scrolls: s ? s.scrollHeight > s.clientHeight + 1 : null };
}

/* In the page: puts the box `name` there, as its script builds it, with long words. */
function build(name) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const long = (n, w) => Array.from({ length: n }, (_, i) => `Line ${i + 1}: ${'the words of a long text that wraps '.repeat(Math.ceil(w / 36))}`.slice(0, w)).join('\n');
  const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
  const root = el('div', '');
  root.dataset.pdl = name;
  if (name === 'hooks') {
    const cover = el('div', 'goal-edit-cover hook-cover');
    const box = el('div', 'goal-edit hook-box');
    const list = el('ul', 'hook-list pdl-scroll');
    for (let i = 0; i < 80; i++) { const li = el('li'); li.append(el('p', 'hook-out-text', long(6, 200))); list.append(li); }
    const row = el('div', 'edit-actions');
    row.append(button('secondary hook-close pdl-button', 'Close'));
    box.append(el('div', 'goal-edit-title', 'Hook stats'), el('div', 'hook-counts', 'Runs 80'), el('div', 'hook-history', 'Run history'), list, row);
    cover.append(box);
    root.append(cover);
  } else if (name === 'cites') {
    const cover = el('div', 'goal-edit-cover cx-turn-cover');
    const box = el('div', 'goal-edit cx-turn-box');
    const body = el('div', 'cx-turn-body pdl-scroll');
    const list = el('ul', 'cx-cites');
    for (let i = 0; i < 200; i++) list.append(el('li', '', long(1, 400)));
    body.append(list);
    const row = el('div', 'edit-actions');
    row.append(button('secondary cx-turn-close pdl-button', 'Close'));
    box.append(el('div', 'goal-edit-title', 'Memories cited'), body, row);
    cover.append(box);
    root.append(cover);
  } else if (name === 'goal') {
    const cover = el('div', 'goal-edit-cover');
    const box = el('div', 'goal-edit goal-edit-goal');
    const area = el('textarea', 'goal-edit-text pdl-scroll');
    area.rows = 200;
    area.value = long(400, 120);
    const row = el('div', 'edit-actions');
    row.append(button('secondary goal-edit-cancel', 'Cancel'), button('primary goal-edit-save pdl-button', 'Save'));
    box.append(el('div', 'goal-edit-title', 'Edit goal'), area, row);
    cover.append(box);
    root.append(cover);
  } else if (name === 'export') {
    const cover = el('div', 'cl-cover cl-export-cover');
    const box = el('div', 'cl-dialog-box cl-export-box');
    const head = el('div', 'cl-dialog-head');
    head.append(el('h2', 'cl-dialog-title', 'Export session'), button('cl-icon-btn pdl-close', '×'));
    const lines = el('div', 'cl-export-lines pdl-scroll');
    lines.append(el('p', 'cl-dialog-message cl-export-size', 'About 12 KB'), el('p', 'cl-export-status warn', `Couldn't save: ${long(1, 12000)}`));
    const actions = el('div', 'cl-export-actions');
    actions.append(button('cl-action primary pdl-button', 'Copy'), button('cl-action', 'Save'));
    box.append(head, lines, actions);
    cover.append(box);
    root.append(cover);
  } else if (name === 'subbox') {
    const cover = el('div', 'cl-subcover');
    const box = el('div', 'cl-subbox');
    const acts = el('div', 'cl-subactions');
    acts.append(button('cl-action primary pdl-button', 'Uninstall'), button('cl-action', 'Cancel'));
    box.append(el('h3', 'cl-subtitle', 'Uninstall the plugin?'), el('p', 'cl-submessage pdl-scroll', long(1, 9000)), el('p', 'cl-detail', long(1, 3000)), acts);
    cover.append(box);
    root.append(cover);
  } else if (name === 'image') {
    const view = el('div', '');
    view.id = 'imageView';
    const stage = el('div', 'iv-stage');
    stage.append(el('div', '', 'An image'));
    const foot = el('div', 'iv-foot');
    const caption = el('div', 'iv-caption pdl-scroll');
    caption.append(el('span', 'iv-alt', long(1, 20000)));
    const zoom = el('div', 'iv-zoom iv-ctl');
    zoom.append(button('iv-ctl pdl-button', '+'));
    foot.append(caption, zoom);
    view.append(stage, foot);
    root.append(view);
  } else if (name === 'status') {
    const at = el('div', '');
    at.style.cssText = 'position: fixed; left: 0; right: 0; bottom: 0;';
    const box = el('div', 'cx-status');
    const head = el('div', 'cx-status-head');
    head.append(el('span', 'cx-status-title', 'Status'), button('cx-text-btn cx-status-close pdl-button', 'Close'));
    box.append(head, el('div', 'cx-status-error pdl-scroll', `Codex could not be asked: ${long(1, 20000)}`));
    at.append(box);
    root.append(at);
  }
  document.body.append(root);
  return true;
}

/* t: the step context of run.js ({ page, call, check, shot, until, sleep, frameWith }) */
async function run({ page, call, check, shot, until, sleep, frameWith }) {
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const chat = await frameWith(page, '#input', 30000);
  if (!check(!!chat, `${NAME}: a new conversation's page opens`)) return;
  try {
    /* Unable to send message, as the extension opens it. */
    const error = Array.from({ length: 400 }, (_, i) => `line ${i + 1} of what the agent said when it refused the message, long enough to wrap in the box`).join('\n');
    await chat.evaluate((message) => { window.dispatchEvent(new MessageEvent('message', { data: { type: 'sendBlocked', title: 'Unable to send message', message } })); return true; }, error);
    const up = await until(() => chat.evaluate(() => !!document.querySelector('.sb-cover:not([hidden]) .sb-ok')).catch(() => false) || null, 10000);
    const blocked = up ? await chat.evaluate(inView, { sels: ['.sb-cover .sb-ok', '.sb-cover .sb-close'], scroller: '.sb-cover .sb-text' }) : null;
    check(!!blocked && blocked.buttons.every((b) => b.there && b.inside) && blocked.scrolls === true,
      `${NAME}: Unable to send message with an error of 400 lines keeps OK and × inside the page, and its words scroll`, blocked);
    await shot('page-dialogs-long-00-send-blocked', { features: ['page-dialog-room'],
      expect: 'A chat page with the box "Unable to send message" over it: its title, then many lines of the agent\'s words in a part that scrolls, and the full-width OK button at the bottom of the box with the page\'s edge below it; × at its top right. Nothing of the box past the page\'s edge.' });
    await chat.evaluate(() => { const b = document.querySelector('.sb-cover .sb-ok'); if (b) b.click(); return true; });

    for (const [name, sels, label] of [
      ['hooks', ['[data-pdl="hooks"] .pdl-button'], 'Hook stats with 80 runs that said much keeps Close inside the page'],
      ['cites', ['[data-pdl="cites"] .pdl-button'], 'Memories cited with 200 long citations keeps Close inside the page'],
      ['goal', ['[data-pdl="goal"] .pdl-button', '[data-pdl="goal"] .goal-edit-cancel'], 'Edit goal with its text box taller than the page keeps Cancel and Save inside it'],
      ['export', ['[data-pdl="export"] .pdl-button', '[data-pdl="export"] .pdl-close'], 'Export with a long failed save keeps Copy, Save and × inside the page'],
      ['subbox', ['[data-pdl="subbox"] .pdl-button', '[data-pdl="subbox"] .cl-subactions .cl-action:last-child'], 'a Claude Code dialog\'s confirmation with a long message keeps its answers inside the page'],
      ['image', ['[data-pdl="image"] .pdl-button'], 'the image view with a long description keeps its zoom buttons inside the page'],
      ['status', ['[data-pdl="status"] .pdl-button'], 'Codex\'s /status card with a long error keeps Close inside the page'],
    ]) {
      await chat.evaluate(build, name);
      await sleep(150);
      const got = await chat.evaluate(inView, { sels, scroller: `[data-pdl="${name}"] .pdl-scroll` });
      check(got.buttons.every((b) => b.there && b.inside) && got.scrolls === true, `${NAME}: ${label}, its long part scrolling`, got);
      if (name === 'cites') {
        await shot('page-dialogs-long-01-cites', { features: ['page-dialog-room'],
          expect: 'A chat page with the box "Memories cited" over it: its title, many long citations in a part that scrolls, and Close at the bottom right of the box, inside the page. Nothing of the box past the page\'s edge.' });
      }
      await chat.evaluate((n) => { for (const r of document.querySelectorAll(`[data-pdl="${n}"]`)) r.remove(); return true; }, name);
    }
  } finally {
    await chat.evaluate(() => { for (const r of document.querySelectorAll('[data-pdl]')) r.remove(); return true; }).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run };
