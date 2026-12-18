// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An image pasted into the message box opens larger from its thumbnail, as an image in the conversation does, on each
 * agent's page, for test/vscode/chat/run.js: a new Claude Code conversation on the stand-in claude program
 * (lib/t3-replies-common.js), an OpenCode one on the fake backend and a Codex one on the stand-in app-server
 * (lib/cx-timeline-rows.js). With the box clicked into and a PNG pasted into it, the thumbnail's card shows that it opens
 * larger (its zoomable class and the zoom-in pointer, its × keeping a button's pointer). A click on the thumbnail opens
 * the page's viewer over the whole page, showing that image: the same data: URL, read and drawn. Esc closes it, the
 * focus back in the box and the image still in it. Then the card's × takes the image away and opens nothing. The page's
 * code is the same on the three (media/chat.js renderAttachments and the message box's listeners).
 */
const t3 = require('./t3-replies-common');
const cx = require('./cx-timeline-rows');
const { png } = require('./replyimg-keys');

const EDITOR = '#workbench\\.parts\\.editor';
const THUMB = '#attachments .att-chip.att-image img';
const REMOVE = '#attachments .att-chip.att-image .att-remove';
/* The question an earlier Codex conversation can leave for later in the run, a dialog over the window that keeps a
   click from reaching the page; it is put away with Cancel, which leaves it to be asked again. */
const HOOKS_ASK = 'Trust the work plan hooks in Codex?';
/* The picture pasted: 160 by 90 pixels, drawn at its own size in the viewer. */
const W = 160;
const H = 90;

/* In the page: the image cards in the box and the first one's thumbnail and pointers, the viewer's state, what it shows
   and whether it is on top of the whole page, and where the focus is. */
function readBox() {
  const chips = [...document.querySelectorAll('#attachments .att-chip.att-image')];
  const chip = chips[0] || null;
  const thumb = chip ? chip.querySelector('img') : null;
  const x = chip ? chip.querySelector('.att-remove') : null;
  const src = thumb ? thumb.getAttribute('src') || '' : '';
  const view = document.getElementById('imageView');
  const open = !!view && !view.hidden;
  const shown = view ? view.querySelector('img.image-view-img') : null;
  const shownSrc = shown ? shown.getAttribute('src') || '' : '';
  const r = open ? view.getBoundingClientRect() : null;
  const middle = open ? document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2)) : null;
  const box = document.getElementById('input');
  const at = document.activeElement;
  return {
    agent: document.body.dataset.agent || '', chips: chips.length, src: src.slice(0, 40), srcLength: src.length,
    zoomable: !!chip && chip.classList.contains('zoomable'),
    cursor: thumb ? getComputedStyle(thumb).cursor : '', xCursor: x ? getComputedStyle(x).cursor : '',
    viewer: open, same: open && !!src && shownSrc === src, shownSrc: shownSrc.slice(0, 40),
    natural: shown ? [shown.naturalWidth, shown.naturalHeight] : [0, 0], complete: !!shown && shown.complete,
    covers: !!r && r.left <= 0.5 && r.top <= 0.5 && r.right >= innerWidth - 0.5 && r.bottom >= innerHeight - 0.5,
    onTop: !!middle && view.contains(middle),
    focus: at === box ? 'box' : at ? `${at.tagName}${at.id ? `#${at.id}` : ''}${at.className ? `.${String(at.className).split(' ').join('.')}` : ''}` : '',
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`).then((x) => x || [], () => []);
  const closeChat = (id) => call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false);
  /* VS Code's notifications and the Codex hooks' dialog out of the way of a click on the page. */
  const putAway = async () => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    const ask = page.locator('.monaco-dialog-box', { hasText: HOOKS_ASK }).first();
    if (await ask.isVisible().catch(() => false)) {
      await ask.locator('.dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click({ timeout: 5000 }).catch(() => {});
      await until(async () => !(await ask.isVisible().catch(() => false)), 5000);
    }
  };
  const picture = png(W, H).toString('base64');

  const pages = [
    { agent: 'Claude Code', look: (o) => shot('composer-image-view-01-claude', o), open: async () => {
      const c = await t3.open(t, 'composer-image-view');
      return c ? { id: c.id, done: () => c.close() } : null;
    } },
    { agent: 'OpenCode', look: (o) => shot('composer-image-view-02-opencode', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const id = await until(async () => { const x = (await chatTabs()).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
      return id ? { id, done: () => closeChat(id) } : null;
    } },
    { agent: 'Codex', look: (o) => shot('composer-image-view-03-codex', o), open: async () => {
      const known = (await chatTabs()).map((x) => x.id);
      const got = await cx.codexPage(t);
      const id = ((await chatTabs()).find((x) => !known.includes(x.id)) || {}).id || '';
      return got ? { id, done: async () => { if (id) await closeChat(id); await cx.dropStandIn(call); } } : null;
    } },
  ];
  for (const p of pages) {
    const say = (what) => `box image, ${p.agent} page: ${what}`;
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const opened = await p.open().catch(() => null);
    if (!check(!!opened && !!opened.id, say('a new conversation opens in a tab'), opened)) { if (opened) await opened.done(); continue; }
    try {
      const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 30000, opened.id);
      if (!check(!!chat, say('its page loads'))) continue;
      const takes = await until(() => chat.evaluate(() => (document.getElementById('attach').dataset.images === 'true' ? true : null)).catch(() => null), 20000);
      if (!check(!!takes, say('the page takes images'))) continue;
      await putAway();
      /* A click into the box, as a user pastes into it, then the paste. */
      const into = await chat.click('#input', { timeout: 8000 }).then(() => true, () => false);
      if (!check(into, say('a click into the message box'))) continue;
      await chat.evaluate((b64) => {
        const dt = new DataTransfer();
        dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
        const box = document.getElementById('input');
        box.focus();
        box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      }, picture);
      const pasted = await until(async () => { const x = await chat.evaluate(readBox); return x.chips === 1 && x.srcLength > 0 && x.focus === 'box' ? x : null; }, 10000) || await chat.evaluate(readBox);
      if (!check(pasted.chips === 1 && /^data:image\/png;base64,/.test(pasted.src) && pasted.focus === 'box', say('a pasted image shows as a thumbnail in the box, which keeps the focus'), pasted)) continue;
      check(pasted.zoomable && pasted.cursor === 'zoom-in' && pasted.xCursor === 'pointer',
        say('the thumbnail\'s card shows that it opens larger, as an image in the conversation does: the zoomable class and the zoom-in pointer, its × keeping a button\'s pointer'), pasted);

      await putAway();
      const clicked = await chat.click(THUMB, { timeout: 8000 }).then(() => true, () => false);
      if (!check(clicked, say('a click on the thumbnail'))) continue;
      const shown = await until(async () => { const x = await chat.evaluate(readBox); return x.viewer && x.same && x.complete && x.natural[0] > 0 ? x : null; }, 5000) || await chat.evaluate(readBox);
      check(shown.viewer && shown.same && shown.natural[0] === W && shown.natural[1] === H && shown.covers && shown.onTop,
        say(`a click on the thumbnail opens the page's viewer over the whole page, showing that image: the thumbnail's data: URL, read at ${W} by ${H}`), shown);
      if (shown.viewer) {
        await page.mouse.move(2, 450);
        await p.look({ features: ['pasted image'], part: EDITOR,
          expect: p.agent === 'Codex'
            ? `A Codex conversation in a tab, covered by the page's image viewer: the whole page dimmed almost to black, the conversation and the message box with its Image card only faintly under it, and a blue rectangle about ${W} by ${H} pixels in its middle with rounded corners; round Download and close buttons at the top right, and at the bottom the name image.png over the zoom, - and + around 100%. Not: the page at its own brightness, an empty viewer, or no viewer at all.`
            : `A ${p.agent} conversation in a tab, covered by the page's image viewer: the whole page dimmed almost to black, the empty page and the message box with its Image card only faintly under it, and a blue rectangle about ${W} by ${H} pixels in its middle with rounded corners; no buttons. Not: the page at its own brightness, an empty viewer, or no viewer at all.` });
      }
      await page.keyboard.press('Escape');
      const back = await until(async () => { const x = await chat.evaluate(readBox); return !x.viewer && x.focus === 'box' ? x : null; }, 5000) || await chat.evaluate(readBox);
      check(!back.viewer && back.focus === 'box' && back.chips === 1 && back.srcLength === pasted.srcLength,
        say('Esc closes the viewer, the focus back in the box and the image still in it'), back);

      await putAway();
      const removed = await chat.click(REMOVE, { timeout: 8000 }).then(() => true, () => false);
      const gone = removed ? await until(async () => { const x = await chat.evaluate(readBox); return x.chips === 0 ? x : null; }, 5000) || await chat.evaluate(readBox) : await chat.evaluate(readBox);
      check(removed && gone.chips === 0 && !gone.viewer, say('the card\'s × takes the image away and opens no viewer'), gone);
    } finally {
      await opened.done();
    }
  }
}

module.exports = { run, readBox };
