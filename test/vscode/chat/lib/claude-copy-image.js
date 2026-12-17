// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's code blocks copied, and the images a Claude Code page does not load drawn, as the Claude Code panel's new
 * look has them, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-copy-image.js)
 * and the fake OpenCode backend's page-code turn:
 *   a code block's copy button puts the block's text on the clipboard without the line break that ends its last line,
 *       on a Claude Code page for a block of two lines and one of one, and on an OpenCode page;
 *   an image named by a relative path to an image file is a link that opens the file, its words "[Image: rel]" in a box
 *       with a solid edge, no hover words; one whose path is not an image file's is "[Image]" in a dashed box that says
 *       on hover what was blocked and is no link; a web image stays the link that says it is not loaded;
 *   the box at .9 of the reply's size, 0 5px 0 4px in, round by 6px, its edge the strong hairline as the page resolves
 *       it, its mark the chat font's size less a pixel and the brackets taking no room, in Dark Modern and Light Modern;
 *   a click on the file's link opens the image in the editor.
 * Colours are compared as the page resolves them; lengths within half a pixel. The theme and the clipboard are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');
const TURN = require('../helper/stand-in-turns/claude-copy-image');

/* A PNG of one transparent pixel. */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const WEB_TIP = 'Web images are not loaded here. Click to open in the browser.';
const NOTHING = 'claude-copy-image: nothing copied yet';

/* In the page: the last reply's code blocks, each with its text and whether it has a copy button. */
function readCode() {
  const reply = [...document.querySelectorAll('#log .msg.reply')].pop();
  const md = reply ? reply.querySelector('.md') : null;
  if (!md) return null;
  return { status: document.body.dataset.status || '', text: md.textContent, blocks: [...md.querySelectorAll(':scope .code')].map((c) => ({ text: (c.querySelector('pre') || {}).textContent || '', copy: !!c.querySelector(':scope > .copy') })) };
}

/* In the page: the last reply's images as drawn, and the inks and sizes they are checked against. */
function readImages() {
  const md = [...document.querySelectorAll('#log .msg.reply .md')].pop();
  if (!md) return null;
  const probe = document.createElement('span');
  probe.style.cssText = 'position: absolute; visibility: hidden; border: 1px solid var(--at-hairline-strong)';
  md.append(probe);
  probe.style.color = 'var(--cc-quiet)';
  const hair = getComputedStyle(probe).borderTopColor;
  const quiet = getComputedStyle(probe).color;
  probe.remove();
  const box = (b) => {
    if (!b) return null;
    const cs = getComputedStyle(b);
    const mark = b.querySelector(':scope > svg');
    const brackets = [...b.querySelectorAll(':scope > span')].map((s) => s.getBoundingClientRect().width);
    const ms = mark ? mark.getBoundingClientRect() : null;
    return { ink: cs.color, linkInk: b.closest('a') ? getComputedStyle(b.closest('a')).color : null, text: b.textContent, kind: b.getAttribute('data-blocked-image'), role: b.getAttribute('role'), label: b.getAttribute('aria-label'), title: b.title,
      style: cs.borderTopStyle, color: cs.borderTopColor, width: parseFloat(cs.borderTopWidth), radius: cs.borderTopLeftRadius,
      pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat), size: parseFloat(cs.fontSize), display: cs.display,
      mark: ms ? { w: ms.width, h: ms.height, parts: mark.children.length } : null, brackets };
  };
  const file = md.querySelector('a.image-file');
  const blocked = md.querySelector(':scope span.image-blocked:not(a *)');
  const web = md.querySelector('a.image-link');
  return {
    replySize: parseFloat(getComputedStyle(md).fontSize), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, hair, quiet,
    file: file ? { href: file.getAttribute('href'), title: file.title, text: file.textContent, box: box(file.querySelector('.image-blocked')) } : null,
    blocked: box(blocked),
    web: web ? { href: web.getAttribute('href'), title: web.title, text: web.textContent } : null,
    relAsWeb: [...md.querySelectorAll('a.image-link')].filter((a) => !/^https?:/i.test(a.getAttribute('href') || '')).length,
  };
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 0.5;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  const clip = () => call('return await vscode.env.clipboard.readText();');
  /* What the clipboard holds once the copy button of block `i` on page `f` is pressed, the clipboard set to NOTHING
     first; null when nothing came. */
  const copied = async (f, i) => {
    await call('await vscode.env.clipboard.writeText(arg); return true;', NOTHING);
    await f.locator('#log .msg.reply .md .code > .copy').nth(i).click();
    return until(async () => { const v = await clip(); return v !== NOTHING ? v : null; }, 10000, 100);
  };
  const file = path.join(t.folder, TURN.REL);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, PIXEL);
  let themed = false;
  try {
    const c = await C.open(t, { channel: 'Stand-in copy and image' });
    if (c) {
      const { f } = c;
      try {
        await C.send(f, '[turn:claude-copy-image]');
        const done = await until(async () => { const x = await f.evaluate(readCode); return x && x.status === 'idle' && x.text.includes(TURN.LAST_LINE) && x.blocks.length === 2 ? x : null; }, 30000, 200);
        if (check(!!done, 'the stand-in\'s reply with two code blocks and three images is drawn', done || await f.evaluate(readCode))) {
          check(done.blocks.every((b) => b.copy) && done.blocks[0].text.endsWith('\n'), 'each code block has its copy button, and its text ends in the line break of its last line', done.blocks);
          const two = await copied(f, 0);
          check(two === TURN.MULTI, 'Claude Code: the block of two lines is copied without a line break at its end', { got: two, want: TURN.MULTI });
          const one = await copied(f, 1);
          check(one === TURN.ONE, 'Claude Code: the block of one line is copied without a line break at its end', { got: one, want: TURN.ONE });
          for (const [name, key] of [['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]) {
            themed = true;
            await theme(name);
            const want = key === 'light' ? 'vscode-light' : 'vscode-dark';
            await until(async () => (await f.evaluate((k) => document.body.classList.contains(k), want)) || null, 15000, 200);
            await pointerAway(page, f, until);
            const r = await f.evaluate(readImages);
            if (!check(!!r && !!r.file && !!r.blocked && !!r.web, `${name}: the three images are drawn`, r)) continue;
            const mark = Math.min(24, Math.max(10, Math.floor((r.chat - 1) / 2) * 2));
            const fb = r.file.box;
            check(r.file.href === TURN.REL && r.file.title === '' && r.file.text === '[Image: rel]' && !!fb && fb.kind === 'file' && fb.role === 'img' && fb.label === 'Image: rel'
              && fb.title === '' && fb.style === 'solid' && r.relAsWeb === 0,
            `${name}: the relative image is a link to its file, "[Image: rel]" in a solid box, with no hover words and no web link`, r.file);
            const bb = r.blocked;
            check(bb.text === '[Image]' && bb.kind === '' && bb.label === 'Image blocked' && bb.title === `Image blocked: ${TURN.NOT_IMAGE}` && bb.style === 'dashed',
              `${name}: the image whose path is not an image file's is "[Image]" in a dashed box that says on hover what was blocked`, bb);
            check(bb.ink === r.quiet && fb.ink === fb.linkInk, `${name}: the blocked box's words in the quiet ink, the file's in its link's colour`, { blocked: bb.ink, quiet: r.quiet, file: fb.ink, link: fb.linkInk });
            check(r.web.href === TURN.WEB && r.web.title === WEB_TIP && r.web.text === 'web', `${name}: the web image stays the link that says it is not loaded`, r.web);
            for (const [who, b] of [['file', fb], ['blocked', bb]]) {
              check(b.display === 'inline-block' && near(b.size, 0.9 * r.replySize) && b.pad.every((v, i) => near(v, [0, 5, 0, 4][i])) && b.radius === '6px' && near(b.width, 1)
                && b.color === r.hair, `${name}: the ${who} box at .9 of the reply's size, 0 5px 0 4px in, round by 6px, its 1px edge the strong hairline`,
              { box: b, hair: r.hair, replySize: r.replySize });
              check(!!b.mark && near(b.mark.w, mark) && near(b.mark.h, mark) && b.brackets.every((w) => w === 0), `${name}: the ${who} box's mark ${mark}px and its brackets taking no room`,
                { mark: b.mark, brackets: b.brackets, want: mark });
            }
            await f.evaluate(() => { const x = [...document.querySelectorAll('#log .msg.reply')].pop(); if (x) x.scrollIntoView({ block: 'start' }); });
            const look = { features: ['claude-copy-image'], part: C.EDITOR };
            if (key === 'dark') {
              await shot('claude-copy-image-dark', { ...look,
                expect: 'A Claude Code chat tab in Default Dark Modern with one reply: "Two blocks:", a Python block "x = 1 / print(x)" with the name Python over it and a copy mark at its right, a one-line block "print("hi")" with a copy mark; then "Images:" followed by a small box with a thin solid edge holding a picture mark and "rel" in the link colour, a small box with a dashed edge holding a crossed-out picture and "Image", and the link "web"; then the line "COPY-IMAGE-LAST ends the reply.". No square brackets drawn round "rel" or "Image", no picture, no red error card.' });
            } else {
              await shot('claude-copy-image-light', { ...look,
                expect: 'The same reply in Default Light Modern: the two code blocks, then "Images:" with the solid box holding a picture mark and "rel", the dashed box holding a crossed-out picture and "Image", both edges a light grey line, and the link "web". No square brackets drawn, no red error card.' });
            }
          }
          const before = await call('return vscode.window.tabGroups.activeTabGroup.activeTab ? vscode.window.tabGroups.activeTabGroup.activeTab.label : "";');
          await f.locator('#log .msg.reply .md a.image-file').last().click();
          const opened = await until(async () => { const l = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.isActive).map((x) => x.label);'); return (l || []).includes('blocked-rel.png') ? l : null; }, 15000, 200);
          check(!!opened, 'a click on the relative image\'s link opens the image in the editor', { before, opened });
          await call('const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.label === "blocked-rel.png"); await vscode.window.tabGroups.close(all); return true;').catch(() => {});
        }
      } finally {
        await c.close();
      }
    }

    // The OpenCode page's code block, on the fake backend's page-code turn.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const o = await frameWith(page, '#input', 30000);
    const agent = o ? await o.evaluate(() => document.body.dataset.agent || '') : '';
    if (check(!!o && agent === 'OpenCode', 'New Conversation opens an OpenCode chat page for its code block', { agent })) {
      await o.fill('#input', 'Demo: page-code');
      await o.press('#input', 'Enter');
      const done = await until(async () => { const x = await o.evaluate(readCode); return x && x.status === 'idle' && x.blocks.length >= 1 ? x : null; }, 30000, 200);
      if (check(!!done && done.blocks[0].text.endsWith('\n'), 'the OpenCode reply\'s first code block ends in the line break of its last line', done)) {
        const got = await copied(o, 0);
        const want = done.blocks[0].text.replace(/\n$/, '');
        check(got === want, 'OpenCode: its copy button copies it without a line break at its end', { got, want });
      }
    }
  } finally {
    if (themed) await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  }
}

module.exports = { run, readImages, readCode };
