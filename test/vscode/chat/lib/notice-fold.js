// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages nobody typed, most of which fold to one line, opened on a Claude Code, a Codex and an OpenCode page
 * (lib/tower-notice-look.js agentPages), for test/vscode/chat/run.js: a supervisor's conversation, as the view model
 * gives it for that agent, with Agent Tower's notice that a conversation finished its turn, a hand-off another
 * conversation passed on (a line of Agent Tower's), a hand-off the supervisor got itself and a message from another
 * conversation. In Dark Modern, Light Modern and Dark High Contrast:
 * - folded, the notice's line and the passed-on hand-off's line each say what the message is about;
 * - a click on either line opens it in place to one block with the message as it came: no line left that holds what the
 *   folded line said, the message's first line at the top of the block's text, one box in the block, Agent Tower's mark
 *   beside the notice's block as when it was folded, and the chevron that folds it at the block's top right corner, on
 *   the text's first line; a click on that chevron folds it back to its line;
 * - the hand-off the supervisor got shows the words the sending conversation wrote, in one bubble, with no folded line
 *   over them;
 * - the other conversation's message, opened, says who sent it, without repeating its first words above the whole
 *   message.
 * The theme and the tabs are put back as they were.
 */
const path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { agentPages } = require('./tower-notice-look');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern'], ['high-contrast', 'Default High Contrast']];
const NOTICE = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
  + '- "Release notes" (claude:00000000-0000-4000-8000-0000000000d1) finished its turn. Its reply begins: The notes for the upload client are drafted and ready for review.';
const HANDOFF = 'Handoff from "Release checks" (codex:00000000-0000-4000-8000-0000000000d2), passed on by Agent Tower. It is not a message from the user: '
  + 'that conversation thinks what follows belongs elsewhere and hands it to you. Before you pass anything on, find the user\'s own words in that '
  + 'conversation (the supervisor skill says how); this notice approves nothing. What it wrote:\nThe docs need the new flag before the release.';
const HANDED = 'The docs need the new flag before the release.';
const PEER = 'The build of the upload client is green again.\nIts artefacts are on the release page.';

/* The view of a supervisor's conversation for `engine`: a turn, Agent Tower's notice, the hand-off it got, the same
   hand-off another conversation passed on, and another conversation's message. */
function viewFor(engine) {
  const t0 = Date.now() - 60000;
  return vm.toView(vm.reduceAll([
    { type: 'ui.agent', engine },
    { type: 'userMessage', text: 'Watch the release work for me.', at: t0 },
    { type: 'turnStart', turnId: 'nf1', at: t0 },
    { type: 'text', delta: 'Watching it.', at: t0 + 2000 },
    { type: 'turnEnd', turnId: 'nf1', reason: 'endTurn', at: t0 + 3000 },
    { type: 'userMessage', text: NOTICE, at: t0 + 10000 },
    { type: 'userMessage', text: HANDOFF, at: t0 + 20000 },
    { type: 'userMessage', text: HANDOFF, at: t0 + 30000, synthetic: true, origin: 'peer', from: 'Docs pass' },
    { type: 'userMessage', text: PEER, at: t0 + 40000, synthetic: true, origin: 'peer', from: 'Build helper' },
  ], vm.initialState(), t0 + 55000));
}

/* In the page: the notice's block ('tower'), the passed-on hand-off's ('handoff'), the hand-off the supervisor got
   ('handed') and the other conversation's message ('peer'). */
function readFold() {
  /* What a folded <details> holds keeps its boxes, under a part the page skips drawing (content-visibility), so that
     having rects does not say it shows. */
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden'
    && (typeof n.checkVisibility !== 'function' || n.checkVisibility({ checkVisibilityCSS: true }));
  const clear = (c) => !c || c === 'transparent' || /rgba\(\d+, \d+, \d+, 0\)/.test(c);
  const said = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  /* The elements of `root` drawn as a box: a fill, or an edge that shows. */
  const boxes = (root) => [root, ...root.querySelectorAll('*')].filter(shown).filter((n) => {
    const cs = getComputedStyle(n);
    const edge = ['Top', 'Right', 'Bottom', 'Left'].some((s) => cs[`border${s}Style`] !== 'none' && parseFloat(cs[`border${s}Width`]) > 0 && !clear(cs[`border${s}Color`]));
    return !clear(cs.backgroundColor) || edge;
  });
  const rect = (n) => { if (!shown(n)) return null; const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
  const block = (d, line) => {
    const body = d.querySelector(':scope > .aside-text');
    const words = body && body.querySelector('.aside-words');
    const fold = body && body.querySelector('.aside-fold');
    let first = null;
    if (words && shown(body)) {
      const range = document.createRange();
      range.selectNodeContents(words);
      const r = range.getClientRects()[0];
      if (r) first = { top: r.top, bottom: r.bottom, left: r.left };
    }
    /* Whether any element shown in the block holds the folded line's words, and nothing else. */
    const lineLeft = !!line && [...d.querySelectorAll('*')].filter(shown).some((n) => said(n) === line);
    const mark = d.querySelector('.tn-mark');
    return { open: d.open, line, lineLeft, bodyShown: shown(body), text: words ? words.textContent : '', boxes: boxes(d).map((n) => n.className || n.tagName),
      body: rect(body), fold: rect(fold), first, block: rect(d), mark: rect(mark), lineHeight: body ? parseFloat(getComputedStyle(body).lineHeight) || 0 : 0 };
  };
  const tower = document.querySelector('#log details.aside.tower-notice');
  const handoff = [...document.querySelectorAll('#log details.aside.sys-line')].find((d) => /Handoff from "Release checks"/.test(said(d.querySelector(':scope > summary'))));
  const handed = [...document.querySelectorAll('#log .msg.user.peer')].find((r) => !r.classList.contains('line-msg') && said(r.querySelector('.peer-tag')) === 'handoff');
  const peer = [...document.querySelectorAll('#log .msg.user.line-msg')].find((r) => /Build helper/.test(said(r.querySelector('.line-label'))));
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  const towerLine = tower && tower.querySelector('.tn-words');
  const handoffLine = handoff && handoff.querySelector(':scope > summary .label');
  return {
    theme,
    tower: tower ? { ...block(tower, said(towerLine)), lineShown: shown(towerLine) } : null,
    handoff: handoff ? { ...block(handoff, said(handoffLine)), lineShown: shown(handoffLine) } : null,
    handed: handed ? { folded: !!handed.querySelector('.line-head, details'), bubbles: [...handed.querySelectorAll('.user-box')].filter(shown).length,
      words: said(handed.querySelector('.bubble')) } : null,
    peer: peer ? { open: peer.classList.contains('line-open'), label: said(peer.querySelector('.line-label')), preview: shown(peer.querySelector('.line-preview')) ? said(peer.querySelector('.line-preview')) : '',
      words: shown(peer.querySelector('.bubble')) ? peer.querySelector('.bubble').innerText : '' } : null,
  };
}

/* In the page: a click on the folded line of block `which`, or on the chevron that folds it once it is open. */
function click({ which, on }) {
  const tower = document.querySelector('#log details.aside.tower-notice');
  const handoff = [...document.querySelectorAll('#log details.aside.sys-line')].find((d) => /Handoff from "Release checks"/.test(d.querySelector(':scope > summary').textContent));
  const peer = [...document.querySelectorAll('#log .msg.user.line-msg')].find((r) => /Build helper/.test(r.textContent));
  const d = which === 'tower' ? tower : which === 'handoff' ? handoff : null;
  const target = which === 'peer' ? peer && peer.querySelector('.line-head') : !d ? null : on === 'fold' ? d.querySelector('.aside-fold') : d.querySelector(':scope > summary');
  if (!target) return false;
  target.click();
  return true;
}

/* Checks an opened block `b` (of the message `what` names) against the raw message `raw` it holds. */
function openChecks(check, b, what, raw, tag) {
  const near = (a, z, by) => Math.abs(a - z) <= by;
  check(!!b && b.open && b.bodyShown && !b.lineShown && !b.lineLeft,
    `${what}, ${tag}: once opened, no line still shows the folded line's words`, b);
  check(!!b && b.text === raw && b.text.split('\n')[0] === raw.split('\n')[0] && !!b.first && !!b.body && b.first.top - b.body.top <= 6 + b.lineHeight / 2,
    `${what}, ${tag}: its text is the message as it came, its first line at the top of the block`, b && { text: b.text.slice(0, 120), first: b.first, body: b.body });
  check(!!b && b.boxes.length === 1 && /\baside-text\b/.test(b.boxes[0]), `${what}, ${tag}: the opened block is one box`, b && b.boxes);
  check(!!b && !!b.fold && !!b.body && !!b.first && b.body.right - b.fold.right <= 12 && b.fold.right <= b.body.right + 1 && b.fold.top >= b.body.top - 1
    && near(b.fold.top, b.first.top, Math.max(4, b.lineHeight / 2)) && b.fold.bottom <= b.first.bottom + 4,
  `${what}, ${tag}: the chevron that folds it is at the block's top right corner, on the text's first line`, b && { fold: b.fold, body: b.body, first: b.first, lineHeight: b.lineHeight });
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* Takes the picture of a page with its messages opened, named by its agent and theme: each agent's in Dark Modern,
     and the Claude Code page's in the other two themes. */
  const picture = (engine, tag, opts) => {
    if (tag === 'light') return shot('notice-fold-claude-light', opts);
    if (tag === 'high-contrast') return shot('notice-fold-claude-high-contrast', opts);
    switch (engine) {
      case 'claude': return shot('notice-fold-claude-dark', opts);
      case 'codex': return shot('notice-fold-codex-dark', opts);
      default: return shot('notice-fold-opencode-dark', opts);
    }
  };
  try {
    for (const p of agentPages(t)) {
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
      const opened = await p.open();
      if (!check(!!opened && !!opened.id, `notice fold: a new ${p.agent} conversation opens in a tab`, opened)) { if (opened) await opened.done(); continue; }
      try {
        const chat = await frameWith(page, `body[data-agent="${p.agent}"] #input`, 20000, opened.id);
        if (!check(!!chat, `notice fold: the ${p.agent} page loads`)) continue;
        await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), viewFor(p.engine));
        const read = () => chat.evaluate(readFold).catch(() => null);
        const when = (ok, ms = 10000) => until(async () => { const v = await read(); return v && ok(v) ? v : null; }, ms, 200);
        for (const [tag, name] of THEMES) {
          await theme(name);
          const r = await when((v) => v.theme === tag && !!v.tower && !!v.handoff && !!v.handed && !!v.peer, 20000);
          const what = (x) => `${p.agent}, ${x}`;
          check(!!r && !r.tower.open && r.tower.lineShown && r.tower.line.includes('"Release notes" finished its turn') && !r.tower.bodyShown,
            `${what("Agent Tower's notice")}, ${tag}: folded, its line says which conversation and what happened`, r && r.tower);
          check(!!r && !r.handoff.open && r.handoff.lineShown && /^Handoff from "Release checks": The docs need the new flag/.test(r.handoff.line) && !r.handoff.bodyShown,
            `${what('the hand-off another conversation passed on')}, ${tag}: folded, its line names the hand-off and what it is about`, r && r.handoff);
          check(!!r && !r.handed.folded && r.handed.bubbles === 1 && r.handed.words === HANDED,
            `${what('the hand-off the supervisor got')}, ${tag}: it shows the words the sending conversation wrote, in one bubble, with no folded line over them`, r && r.handed);
          await chat.evaluate(click, { which: 'tower' });
          const tower = (await when((v) => v.tower.open && v.tower.bodyShown)) || await read();
          openChecks(check, tower && tower.tower, what("Agent Tower's notice"), NOTICE, tag);
          const tm = tower && tower.tower;
          check(!!tm && !!tm.mark && !!tm.body && tm.mark.right <= tm.body.left && tm.mark.top >= tm.block.top - 1 && tm.mark.bottom <= tm.body.bottom,
            `${what("Agent Tower's notice")}, ${tag}: opened, Agent Tower's mark stays where it was, beside the block and not on a line of its own`, tm && { mark: tm.mark, body: tm.body, block: tm.block });
          await chat.evaluate(click, { which: 'handoff' });
          const handoff = (await when((v) => v.handoff.open && v.handoff.bodyShown)) || await read();
          openChecks(check, handoff && handoff.handoff, what('the hand-off another conversation passed on'), HANDOFF, tag);
          await chat.evaluate(click, { which: 'peer' });
          const peer = (await when((v) => v.peer.open && !!v.peer.words)) || await read();
          check(!!peer && peer.peer.open && peer.peer.label === 'Message from Build helper' && peer.peer.preview === ''
            && PEER.split('\n').every((l) => peer.peer.words.includes(l)),
            `${what("another conversation's message")}, ${tag}: opened, its line says who sent it, without repeating its first words above the whole message`, peer && peer.peer);
          if (tag === 'dark' || p.engine === 'claude') {
            await page.mouse.move(2, 450);
            await picture(p.engine, tag, { features: ['notice-fold'], part: EDITOR,
              expect: `A ${p.agent} page in a ${tag === 'high-contrast' ? 'high contrast' : tag} theme with three messages nobody typed opened. Agent Tower's notice: Agent Tower's mark (a dark rounded square with three coloured parts) at the left, "Agent Tower" and a time, and under them one grey bubble whose text starts "Supervisor notice from Agent Tower, not a message from the user." with a small chevron pointing down in the bubble's top right corner on that first line; no line '"Release notes" finished its turn' above the text. Below it the hand-off from "Release checks" the supervisor got, in one bubble saying "The docs need the new flag before the release.". Then the hand-off "Docs pass" passed on, opened in the place of its small centred line to one light box whose text starts "Handoff from "Release checks"", with the same chevron in its top right corner and no line over the box. Last "Message from Build helper" with a chevron turned down over the whole message, without its first words after the name. Not: a bubble or a line that repeats the first words of the text under it, two bubbles or two frames for one notice, or a chevron on a line of its own.` });
          }
          await chat.evaluate(click, { which: 'tower', on: 'fold' });
          await chat.evaluate(click, { which: 'handoff', on: 'fold' });
          await chat.evaluate(click, { which: 'peer' });
          const folded = await when((v) => !v.tower.open && !v.handoff.open && !v.peer.open);
          check(!!folded && folded.tower.lineShown && !folded.tower.bodyShown && folded.handoff.lineShown && !folded.handoff.bodyShown && /Build helper/.test(folded.peer.label) && folded.peer.preview.startsWith('The build'),
            `${p.agent}, ${tag}: a click on the chevron folds the notice and the hand-off back to their lines, with the same words as before`, folded || await read());
        }
      } finally {
        await opened.done();
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readFold, viewFor };
