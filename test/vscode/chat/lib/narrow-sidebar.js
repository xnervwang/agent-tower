// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box in a narrow side bar, for test/vscode/chat/run.js, on the fake backend. The secondary
 * side bar is dragged by its edge to 289 pixels, as wide as the Claude Code panel's side bar is in a window of common
 * size, and then to 240. A Claude Code page there, and an OpenCode page, with and without lines selected in the editor,
 * laid out as the panel's new look lays out a footer with no room for one row (chat/media/composer-fit.js): the
 * buttons' line at the bottom with the mode and the send button at its end, the model's name above it, followed by
 * whatever went up, and above that the selection's pill where it had no room there. On a Claude Code or OpenCode page
 * the mode keeps its words whole at every width: where the panel's own steps leave it cut, the page's own buttons
 * (history, information, Focus view, sound) go up one at a time, the leftmost first, each where the model's
 * line has room for it, and the rest into the … button's menu, so that + and / stay first on the buttons' line and the
 * buttons keep their order; the … button's menu, opened, lists the buttons in it by name, and Esc closes it. At 289 pixels wide
 * the row has two lines: with the cache warm, the ring after the model's name, the / button left on the buttons' line
 * beside +, and Manual whole; with lines selected the pill "3 lines" after the ring, its words whole, or, where the
 * model's line has no room for it, whole on a line of its own above that line; with the cache cold the watch after the
 * ring too, and the pill cut short before the model's name is (or whole on a
 * line of its own). The same page as it is while a turn runs, its stop button in the send button's place: the mode
 * whole there too. Then the side bar dragged in one go to 700 pixels and back, the row read on every frame
 * (lib/frame-rows.js): while it widens the row never takes a line more than it had a frame before, and while it narrows
 * never a line less, so that it does not flip between one line and two at the width where they meet (composer-fit.js
 * stays()). 240 pixels wide, with and without the lines selected, the row is not rough (lib/narrow-composer.js
 * roughNow): every part is shown in full, no part overlaps another or leaves the row, and each line has its parts on
 * one centre line and starts where the row starts; how many lines it takes and which part goes on which is left to the
 * row. As in the panel, such a footer leaves out the cache's minutes; the model's tooltip still has them. The Claude
 * Code page is given the model list that a program of its channel would send, its Default resolving to Opus 5.5 with
 * the 1M context window, so that its model button names that model as it does once a conversation has run; without the
 * list it reads "Model" (lib/narrow-composer.js nameClaudeModel). On the lines the pill starts 8px after the part
 * before it, the row's gap and 6px, as the panel's chip is placed at the second fit stage of its footer. Dragged wider,
 * from 560 down to 440 pixels, a row squeezed onto one line with the cache warm cuts the pill short down to its least
 * width, its × out of sight, before the watch gives up its mark and again before it gives up its minutes, as the panel
 * counts its chip at its least width at fit stage 1: no squeeze is taken where the pill could still give way; just over
 * the width where the watch first gives up its mark the pill is cut short beside the whole watch; and the row is not
 * rough at any width on the way, apart from the selection pill cut short on the squeezed line. A file in the editor
 * with nothing selected, from 786 pixels down to 240: the row is not rough at any width, and the file's pill shows the
 * file's whole name, cut short only when it has a line to itself that is still too narrow for the name. An OpenCode
 * page 346 pixels wide with nothing selected, in its mode Ask before edits: the row is not rough and the mode and the
 * model's name are whole; which part goes on which line is left to the row. At 262 pixels wide the ring and as many of
 * the page's own buttons as the mode needs go up, the leftmost first, the rest in the … button's menu, and + and / at
 * the bottom beside the whole mode and the send button. 289 pixels wide, its stop and send buttons both shown, as they
 * are while a turn runs with words typed, the mode whole; and a turn that starts a subagent, whose filter's pill comes
 * onto the model's line, last there, leaves the buttons' line as it was; with that pill saying "Agents · 1", 400, 300, 262 and 240 pixels wide no part of the row is cut short or over
 * another and the mode is whole, the / button on the buttons' line or, where the row has no room left for it, in the …
 * button's menu. A select's words counted as cut by less than CUT_EASE are not: that is a canvas's measure rounding
 * against the select's drawn width, and the page draws them whole.
 * 286 and 289 pixels wide, the model's name as narrow as "Fake Large Low" or as wide as "Fake Small Default", as when
 * the side bar goes to another conversation: the row takes as many lines either way, the buttons' line the same. Its
 * model menu, opened there as wide as the box, keeps its left edge on the model button's as the side bar is dragged to
 * 786 pixels and back to 541, as the panel's menu keeps to its button. Then the history list in the side bar with words
 * that match none of its rows, in the panel's words: "Search sessions…", no heading, "No sessions found".
 * The Claude Code page starts in Manual through the window's setting for the mode of new Claude Code conversations,
 * which is set for the step and put back as it was when the step ends. The step does not pick Manual on the page: a
 * mode picked on a page is kept as the one used last (claude.lastPermissionMode), and the Claude Code conversations of
 * later steps would start in it.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js), and Claude Code's channel
 * is the stand-in claude program while the step runs (lib/claude-program.js): with no Claude Code program found, the
 * New bar moves to an agent whose program is found, and the empty side bar shows that agent's page rather than Claude
 * Code's. The step sends no message from the Claude Code page, so the stand-in never starts.
 */
const fs = require('fs');
const path = require('path');
const { pillLookNow, chipLook, nameClaudeModel, roughNow, CLAUDE_MODEL_NAME } = require('./narrow-composer');
const FR = require('./frame-rows');
const { sideLeftAsFound } = require('./editor-room');
const { withClaudeProgram } = require('./claude-program');

const PART = '#workbench\\.parts\\.auxiliarybar';
const TRUST = 'Trust this folder in Claude Code?';
const SIDE = 289;
const NARROWER = 240;
/* The setting, under agentTower.chat, for the mode new Claude Code conversations start in. */
const START_MODE = 'claude.initialPermissionMode';
/* As wide as the side bar where an OpenCode page's mode, longer than the Claude Code panel's Manual, first sends the
   ring up while the panel's own Manual keeps it on the buttons' line. */
const OPENCODE_WIDE = 346;
/* A side bar width at which the buttons' line cuts OpenCode's mode, and the panel's own Manual as well, by more than
   the mode still shows. */
const OPENCODE_NARROW = 262;
/* How far past its drawn width roughNow may count a select's words, as a canvas measures them, before they count as cut:
   0.02px over shows no ellipsis on the page; the words a step cuts are several pixels over. */
const CUT_EASE = 0.5;

/* Where the parts of the row under the message box are: its shown parts by line, top to bottom, each line's parts
   left to right by id (or class), and whether the model's name, the pill's words and the mode's words are cut short. */
function rowNow() {
  const box = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return null;
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), mid: Math.round(b.top + b.height / 2) } : null;
  };
  const tools = document.getElementById('tools');
  const name = (e) => e.id || ['model-pill', 'send-group', 'cl-cache'].find((c) => e.classList.contains(c))?.replace('model-pill', 'model') || e.classList[0] || e.tagName;
  const shown = [...tools.children].filter((e) => !e.classList.contains('spacer') && box(e)).map((e) => ({ e, b: box(e) })).sort((a, b) => a.b.mid - b.b.mid);
  const rows = [];
  for (const x of shown) {
    const last = rows[rows.length - 1];
    if (last && x.b.mid - last.mid <= 8) last.parts.push(x); else rows.push({ mid: x.b.mid, parts: [x] });
  }
  const lines = rows.map((r) => r.parts.sort((a, b) => a.b.left - b.b.left).map((x) => name(x.e)));
  const lineOf = (n) => lines.findIndex((l) => l.includes(n));
  const label = document.getElementById('addSelection');
  const model = document.getElementById('model');
  const select = tools.querySelector('.send-group .mode-pick select');
  let modeCut = 0, modeShown = 0, modeNeed = 0, mode = '';
  if (select && select.selectedIndex >= 0 && box(select)) {
    const ctx = document.createElement('canvas').getContext('2d');
    const s = getComputedStyle(select);
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    mode = select.options[select.selectedIndex].text;
    modeShown = select.clientWidth;
    modeNeed = ctx.measureText(mode).width;
    modeCut = Math.max(0, Math.round(modeNeed - modeShown - 1));
  }
  /* What the ring takes on a line, as composer-fit.js counts it (its width, margins and the row's gap), and the
     spacer's width on the buttons' line: the room the mode has there besides its own. */
  const ring = document.getElementById('ring'), spacer = tools.querySelector(':scope > .spacer');
  const rs = ring && box(ring) ? getComputedStyle(ring) : null;
  const ringTakes = rs ? ring.getBoundingClientRect().width + parseFloat(rs.marginLeft) + parseFloat(rs.marginRight) + (parseFloat(getComputedStyle(tools).columnGap) || 0) : 0;
  const clock = tools.querySelector('.cl-cache');
  return { composer: document.getElementById('composer').clientWidth, lines, count: lines.length, agent: document.body.dataset.agent || '',
    lowered: tools.dataset.lowered || '', model: lineOf('model'), buttons: lineOf('send-group'), first: lines.length ? lines[lines.length - 1][0] : '',
    last: lines.length ? lines[lines.length - 1][lines[lines.length - 1].length - 1] : '', pillLine: lineOf('ctxPill'), ringLine: lineOf('ring'),
    clockLine: lineOf('cl-cache'), slashLine: lineOf('slashBtn'), infoLine: lineOf('infoBtn'), subLine: lineOf('subBtn'), moreLine: lineOf('toolsMore'),
    folded: [...tools.children].filter((e) => e.hasAttribute('data-folded')).map((e) => e.id),
    label: label && !label.hidden ? label.innerText.trim() : '', pillCut: !!label && !label.hidden && label.scrollWidth > label.clientWidth + 1,
    pillWidth: (() => { const c = document.getElementById('ctxPill'); return c && !c.hidden && c.getClientRects().length ? Math.round(c.getBoundingClientRect().width * 10) / 10 : 0; })(),
    modelWords: model ? model.innerText.trim() : '', modelCut: !!model && model.scrollWidth > model.clientWidth + 1, mode, modeCut, modeShown,
    modeNeed: Math.round(modeNeed * 10) / 10, ringTakes: Math.round(ringTakes * 10) / 10, spacer: spacer ? Math.round(spacer.getBoundingClientRect().width * 10) / 10 : 0,
    clockWindow: clock ? clock.dataset.cacheWindow || '' : '', clockWords: clock ? clock.textContent : '', modelTip: (model || {}).title || '' };
}

/* How far the selection's pill starts after the part before it on its line, in pixels, and that part's name. Where it
   is the first part of its line, `first` instead, and `inset`: how far it starts after where the other lines start. */
function pillGapNow() {
  const pill = document.getElementById('ctxPill');
  if (!pill || pill.hidden || !pill.getClientRects().length) return null;
  const pb = pill.getBoundingClientRect(), mid = pb.top + pb.height / 2;
  const parts = [...document.getElementById('tools').children].filter((e) => e !== pill && !e.classList.contains('spacer') && e.getClientRects().length)
    .map((e) => ({ e, b: e.getBoundingClientRect() })).filter((x) => x.b.width > 0);
  const prev = parts.filter((x) => Math.abs(x.b.top + x.b.height / 2 - mid) <= 8 && x.b.right <= pb.left + 0.5)
    .sort((a, b) => b.b.right - a.b.right)[0];
  if (prev) return { gap: Math.round((pb.left - prev.b.right) * 100) / 100, after: prev.e.id || prev.e.classList[0] };
  const start = Math.min(...parts.filter((x) => Math.abs(x.b.top + x.b.height / 2 - mid) > 8).map((x) => x.b.left));
  return { gap: null, first: true, inset: Number.isFinite(start) ? Math.round((pb.left - start) * 100) / 100 : null };
}
/* Reads the pill for the editor's file: its words, whether they are cut short, its width, the room left on its line
   (from the last part on the line, its margin included, to the row's inner edge, plus the spacer's width when the
   spacer is on that line), the row's fit stage (#tools data-fit), and whether the row is laid out on the narrow box's
   lines. */
function filePillNow() {
  const tools = document.getElementById('tools'), pill = document.getElementById('ctxPill'), btn = document.getElementById('addSelection');
  if (!pill || pill.hidden || !btn || !pill.getClientRects().length) return null;
  const n = (v) => parseFloat(v) || 0;
  const mid = (e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; };
  const at = mid(pill);
  const s = getComputedStyle(tools);
  const edge = tools.getBoundingClientRect().right - n(s.paddingRight) - n(s.borderRightWidth);
  const line = [...tools.children].filter((e) => !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none' && Math.abs(mid(e) - at) <= 8);
  const parts = line.filter((e) => !e.classList.contains('spacer') && e.getBoundingClientRect().width > 0);
  const end = Math.max(...parts.map((e) => e.getBoundingClientRect().right + n(getComputedStyle(e).marginRight)));
  const spacer = line.find((e) => e.classList.contains('spacer'));
  const r2 = (v) => Math.round(v * 100) / 100;
  return { label: btn.textContent, cut: [btn, ...btn.querySelectorAll('span')].some((e) => e.scrollWidth > e.clientWidth + 1), pill: r2(pill.getBoundingClientRect().width),
    free: r2(edge - end), spacer: spacer ? r2(spacer.getBoundingClientRect().width) : 0, fit: tools.dataset.fit || '',
    lines: document.getElementById('composer').dataset.fit || (getComputedStyle(tools, '::before').content !== 'none' ? 'narrow' : '') };
}
/* A wide row's fit (#tools data-fit, data-squeeze), the box's width, whether the cache's watch is warm, and whether the
   pill's × is on the pill's line, the pill whole. */
function squeezeNow() {
  const tools = document.getElementById('tools'), pill = document.getElementById('ctxPill'), x = document.getElementById('ctxDrop');
  const on = !!pill && !!x && !x.hidden && (() => { const pb = pill.getBoundingClientRect(), xb = x.getBoundingClientRect(); return xb.top >= pb.top - 1 && xb.bottom <= pb.bottom + 1 && xb.right <= pb.right + 1; })();
  return { composer: document.getElementById('composer').clientWidth, fit: tools.dataset.fit || '', squeeze: tools.dataset.squeeze || '', lines: document.getElementById('composer').dataset.fit || '',
    warm: !!tools.querySelector('.cl-cache[data-cache-window="warm"]'), pill: !!pill && !pill.hidden, whole: on };
}
/* The selection pill's × (#ctxDrop) against the pill: the row's fit stage; whether the × is inside the pill's box;
   whether it is wholly under the pill's box, where the pill clips it out of sight; whether a press at its middle would
   reach it (the element there is the × or in it); and whether this window's pointer can hover, which the pill clips its
   × for. Null with no pill or no ×. */
function dropNow() {
  const tools = document.getElementById('tools'), pill = document.getElementById('ctxPill'), x = document.getElementById('ctxDrop');
  if (!pill || !x || pill.hidden || x.hidden) return null;
  const pb = pill.getBoundingClientRect(), xb = x.getBoundingClientRect();
  const hit = document.elementFromPoint((xb.left + xb.right) / 2, (xb.top + xb.bottom) / 2);
  return { fit: tools.dataset.fit || '', inside: xb.top >= pb.top - 0.5 && xb.bottom <= pb.bottom + 0.5 && xb.left >= pb.left - 0.5 && xb.right <= pb.right + 0.5,
    under: xb.top >= pb.bottom - 0.5, pressed: !!hit && (hit === x || x.contains(hit)), hoverable: matchMedia('(hover: hover)').matches };
}
/* A squeezed row (#tools data-fit="1") as it is and with the last squeeze it took given back: the pill's width, its
   least width, and how far the last part, with its margin, ends past the row's inner edge. The squeeze is given back
   and put again in one go, with no frame between: composer-fit.js does not watch data-squeeze, so it is not fitted
   again. Null where the row is not squeezed. */
function squeezeNeedNow() {
  const tools = document.getElementById('tools'), pill = document.getElementById('ctxPill');
  if (!pill || pill.hidden || tools.dataset.fit !== '1') return null;
  const px = (v) => parseFloat(v) || 0;
  const read = () => {
    const s = getComputedStyle(tools);
    const edge = tools.getBoundingClientRect().right - px(s.borderRightWidth) - px(s.paddingRight);
    let end = -Infinity;
    for (const e of tools.children) {
      if (e.hidden || !e.getClientRects().length || e.classList.contains('spacer')) continue;
      const c = getComputedStyle(e);
      if (c.display === 'none' || c.position === 'absolute' || c.position === 'fixed') continue;
      end = Math.max(end, e.getBoundingClientRect().right + px(c.marginRight));
    }
    return { pill: Math.round(pill.getBoundingClientRect().width * 100) / 100, past: Math.round((end - edge) * 100) / 100 };
  };
  const was = tools.dataset.squeeze || '';
  const taken = was.split(' ').filter(Boolean);
  const now = read();
  let fewer = null;
  if (taken.length) {
    const less = taken.slice(0, -1).join(' ');
    if (less) tools.dataset.squeeze = less; else delete tools.dataset.squeeze;
    fewer = read();
    tools.dataset.squeeze = was;
  }
  return { squeeze: was, least: px(getComputedStyle(pill).minWidth), now, fewer };
}

/* The bounding boxes of the model menu, of the model button (its pill) and of the box the menu is placed in (#dock),
   and whether the menu is open. */
function menuNow() {
  const box = (e) => {
    if (!e || e.hidden || !e.getClientRects().length) return null;
    const b = e.getBoundingClientRect();
    return { left: Math.round(b.left * 10) / 10, width: Math.round(b.width * 10) / 10 };
  };
  const menu = document.getElementById('modelMenu');
  return { open: !!menu && !menu.hidden, menu: box(menu), pill: box(document.querySelector('#tools .model-pill')), dock: box(document.getElementById('dock')),
    composer: document.getElementById('composer').clientWidth };
}

/* t: { page, call, ext, check, shot, until, sleep, folder } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, folder } = t;
  const state = () => ext('return api.test.sidebar();');
  const where = await state();
  if (!check(!!where && where.viewId === 'agentTower.chat.sidebarSecondary', 'the chat view is in the secondary side bar', where)) return;
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: PART, ...opts }); };
  /* The frame of the view's own page that has `selector`, of `agent`'s page when given: the one whose webview lies over
     the side bar. */
  const inView = (selector, ms, agent = '') => until(async () => {
    const area = await page.locator(PART).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector)) || (agent && (await fr.evaluate(() => document.body.dataset.agent || '')) !== agent)) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The side bar's width, dragged by its left edge until it is `want` pixels wide. */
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
  /* Two lines: the model's name on the upper one, whole unless `cutModel`, with the ring after it where it is shown and
     the pill after that where `withPill`, the pill "3 lines" (or "3 lines selected"); on the lower one the buttons from
     + to the mode and the send button at their end. */
  const twoLines = (r, withPill, cutModel = false) => !!r && r.count === 2 && r.model === 0 && r.buttons === 1 && r.last === 'send-group' && (cutModel || !r.modelCut)
    && (r.ringLine < 0 || r.ringLine === 0) && (!withPill || (r.pillLine === 0 && /^3 lines( selected)?$/.test(r.label)));
  const after = (r, line, a, b) => r.lines[line].indexOf(a) >= 0 && r.lines[line].indexOf(a) < r.lines[line].indexOf(b);
  /* + first on the buttons' line, with / right after it while / is there; and the page's own buttons that went up are
     the leftmost ones: no button left on the buttons' line comes before one that went up. */
  const OWN_BUTTONS = ['historyBtn', 'infoBtn', 'focusBtn', 'sound'];
  const plusSlash = (r) => !!r && r.buttons >= 0 && r.lines[r.buttons][0] === 'attach' && (r.slashLine !== r.buttons || r.lines[r.buttons][1] === 'slashBtn');
  /* The row has no agent map button of its own, as the panel's has none: the pill under the box is the way to the map. */
  const ownOrdered = (r) => {
    if (!r || r.buttons < 0 || r.lines.some((l) => l.includes('mapBtn'))) return false;
    const down = OWN_BUTTONS.filter((n) => r.lines.some((l) => l.includes(n))).map((n) => r.lines[r.buttons].includes(n));
    return down.every((d, i) => !d || down.slice(i).every(Boolean));
  };
  const ordered = (r) => plusSlash(r) && ownOrdered(r);
  /* The pill cut short where the model's line, with the page's own buttons gone up, has no room for all of it, down to
     its least width, as the panel cuts its chip, rather than the mode. */
  const pillLeast = (r) => !r.pillCut || r.pillWidth >= 51.5;
  /* The selection's pill "3 lines" (or "3 lines selected") with its words whole: after the ring on the model's line,
     two lines in all; or, where that line has no room for them, alone on a line above it, three lines in all,
     as a Claude Code or OpenCode page lays out a pill it would otherwise cut short (chat.css). */
  const pillWhole = (r) => !!r && !r.pillCut && /^3 lines( selected)?$/.test(r.label) && (twoLines(r, true)
    ? after(r, 0, 'ring', 'ctxPill')
    : r.count === 3 && r.pillLine === 0 && r.lines[0].length === 1 && r.model === 1 && r.buttons === 2 && r.last === 'send-group' && !r.modelCut);
  const cache = (anchorAt) => f.evaluate((at) => window.postMessage({ type: 'claudeCache', record: { anchorAt: at, ttl: '5m' } }, '*'), anchorAt);

  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  await call(`await vscode.commands.executeCommand("${where.viewId}.focus"); return true;`).catch(() => {});
  const before = await widthTo(SIDE);
  check(Math.abs(before - SIDE) <= 1, `the secondary side bar is dragged to ${SIDE} pixels`, before);
  const file = path.join(folder, 'narrow-side.txt');
  fs.writeFileSync(file, ['first rule', 'second rule', 'third rule', 'fourth rule', 'fifth rule', 'sixth rule'].join('\n') + '\n');
  const select = () => call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(2, 0, 4, 10); return true;`, file);
  const unselect = () => call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;');

  // NS1. A Claude Code page in the side bar, its prompt cache warm, no lines selected, in Manual.
  await call(`await vscode.workspace.getConfiguration("agentTower.chat").update("${START_MODE}", "manual", vscode.ConfigurationTarget.Global); return true;`);
  await setEngine('claude');
  const standby = await until(async () => ((await state()) || {}).standby || null, 20000);
  let f = standby ? await inView('#input', 30000, 'Claude Code') : null;
  if (!check(!!f, 'with Claude Code for new conversations, the side bar shows a Claude Code page', { state: await state(),
    agents: await Promise.all(page.frames().map((x) => x.evaluate(() => (document.getElementById('input') ? document.body.dataset.agent || '?' : '')).catch(() => ''))).then((a) => a.filter(Boolean)) })) { await setEngine('opencode'); return; }
  const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
  if (await until(async () => ((await trustBox.count()) > 0) || null, 8000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click().catch(() => {});
  /* Claude Code has no sign-in in this window: Cancel puts its sign-in page away to show the conversation's page. */
  const signIn = f.locator('.signin-root:visible');
  if (await until(async () => ((await signIn.count()) > 0) || null, 5000)) await signIn.getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => {});
  check(!!await until(async () => ((await signIn.count()) === 0) || null, 5000), "the page's message box shows, its sign-in page put away", await signIn.count());
  /* The page should start in Manual through the window's setting for a new conversation's mode, with no mode picked on
     the page; the row is laid out here for Manual's words. If the page starts in another mode, the check below fails
     and Manual is picked, so that the row is still laid out for those words. */
  const modeNow = () => f.evaluate(() => { const s = document.getElementById('mode'); return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].text : ''; });
  const modeShown = await until(async () => ((await f.locator('#mode:visible').count()) > 0) || null, 10000);
  const startedIn = modeShown ? await until(async () => ((await modeNow()) === 'Manual' ? 'Manual' : null), 10000) || await modeNow() : '';
  check(startedIn === 'Manual', 'with the setting for new Claude Code conversations set to Manual, the page starts in Manual without a mode picked on it (a picked mode would be kept as the one used last)', startedIn);
  if (modeShown && startedIn !== 'Manual') {
    await f.selectOption('#mode', { label: 'Manual' }).catch(() => {});
  }
  check(!!await until(async () => ((await modeNow()) === 'Manual') || null, 10000), 'the page is in Manual', await modeNow());
  const named = () => nameClaudeModel(f, until);
  check((await named()) === CLAUDE_MODEL_NAME, `with the model list its channel's program would send, the model button names the Default's model, ${CLAUDE_MODEL_NAME}`,
    await f.evaluate(() => document.getElementById('model').textContent));
  await cache(Date.now());
  await until(() => f.evaluate(() => { const c = document.querySelector('#tools .cl-cache'); return !!c && c.dataset.cacheWindow === 'warm'; }), 10000);
  const row = (test) => until(async () => { const r = await f.evaluate(rowNow); return test(r) ? r : null; }, 10000);
  /* The / button stays on the buttons' line beside +, the mode whole. */
  const slashStays = (r) => r.slashLine === r.buttons && ordered(r) && r.modeCut === 0;
  const r1 = (await row((r) => twoLines(r, false) && r.clockLine < 0 && slashStays(r))) || await f.evaluate(rowNow);
  check(twoLines(r1, false) && r1.clockLine < 0 && r1.mode === 'Manual' && slashStays(r1) && r1.ringLine === 0 && /Prompt cache expires in about \d+ min\./.test(r1.modelTip),
    `${SIDE} pixels wide, a Claude Code page in Manual with no lines selected has two lines: the model's name whole with the context ring after it and the page's own buttons that went up, the leftmost first; then +, the / button, the other buttons and the whole mode, with the send button at their end; no cache minutes (they are in the model's tooltip)`, r1);
  await picture('ns1-claude-side-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${SIDE} pixels wide, with a Claude Code page and no message yet. The message box at the bottom has two lines under its text field: the model's name with its effort, whole, the round context ring after it and then the information button (and maybe Focus view after it); under them +, the / button, the rest of the Focus view and sound buttons, and at the right end the mode Manual, its words whole, and the send button. No watch or minutes of the prompt cache, and no third line.` });

  // NS1b. As while a turn runs: the stop button in the send button's place. The mode keeps its words whole.
  const runningLook = (stop, send) => f.evaluate(([a, b]) => { document.getElementById('stop').hidden = !a; document.getElementById('send').hidden = !b; }, [stop, send]);
  await runningLook(true, false);
  const r1b = (await row((r) => r.modeCut === 0 && ordered(r) && r.last === 'send-group')) || await f.evaluate(rowNow);
  check(r1b.modeCut === 0 && ordered(r1b) && r1b.last === 'send-group' && !r1b.modelCut,
    `${SIDE} pixels wide, a Claude Code page as it is while a turn runs, its stop button in the send button's place: the mode, Manual, whole, + and / first on the buttons' line and the page's own buttons that went up the leftmost`, r1b);
  await runningLook(false, true);
  await row((r) => slashStays(r));

  // NS1c. Dragged in one go to 700 pixels and back, read on every frame: the row never gains a line while it widens
  //       and never loses one while it narrows.
  const dragTo = async (want) => {
    const edge = await page.evaluate(() => {
      const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
      const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
        .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
      return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
    });
    if (!edge) return;
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 40 });
    await page.mouse.up();
    await sleep(800);
  };
  await f.evaluate(FR.startRows);
  await f.evaluate(FR.rowsMark, 'wider');
  await dragTo(700);
  await f.evaluate(FR.rowsMark, 'narrower');
  await dragTo(SIDE);
  const frames = (await f.evaluate(FR.rowsStop).catch(() => null)) || [];
  /* The frames whose row has a line more than the frame before while the side bar widens, or a line less while it
     narrows. */
  const flips = frames.filter((x, i) => i > 0 && x.mark === frames[i - 1].mark
    && (x.mark === 'wider' ? x.lines > frames[i - 1].lines : x.lines < frames[i - 1].lines)).map((x) => ({ mark: x.mark, width: x.width, lines: x.lines, at: x.at }));
  const seen = (mark) => [...new Set(frames.filter((x) => x.mark === mark).map((x) => x.lines))];
  console.log(`  note  narrow side bar: dragged to 700 and back, ${frames.length} frames, lines while widening ${JSON.stringify(seen('wider'))}, narrowing ${JSON.stringify(seen('narrower'))}`);
  check(frames.length > 20 && seen('wider').includes(1) && !flips.length,
    `a Claude Code page's side bar dragged in one go from ${SIDE} to 700 pixels and back: the row never gains a line on any frame while it widens, nor loses one while it narrows; it goes to one line once and back once`, { frames: frames.length, flips: flips.slice(0, 10) });
  await widthTo(SIDE);
  await row((r) => slashStays(r));

  // NS2. Three lines selected in the editor.
  await select();
  const r2 = (await row((r) => pillWhole(r) && r.clockLine < 0 && r.modeCut === 0 && ordered(r))) || await f.evaluate(rowNow);
  check(pillWhole(r2) && r2.clockLine < 0 && r2.modeCut === 0 && ordered(r2),
    `with 3 lines selected it still has two lines: the model's name whole, the ring and the selection's pill "3 lines" (or "3 lines selected" where it has room), its words whole, and below them the buttons with the whole mode and the send button at their end; or, where the model's line has no room for the pill's words, a third line above it with the pill whole`, r2);
  const look2 = await f.evaluate(pillLookNow).catch(() => null);
  check(chipLook(look2), "on a Claude Code page the selection's pill is drawn as the panel's selection chip: a fill 20px high with corners of 6px, its lines mark 12px 7px in and 4px before the words, and a 24px × holding a 12px cross", look2);
  const gap2 = await f.evaluate(pillGapNow).catch(() => null);
  check(!!gap2 && (r2.count === 3 && r2.pillLine === 0 || Math.abs(gap2.gap - 8) <= 0.5), "on the model's line the pill starts 8px after the part before it, the row's 2px gap and 6px more, as the panel's chip at its footer's second fit stage", gap2);
  await picture('ns2-claude-side-selection-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${SIDE} pixels wide, with a Claude Code page and narrow-side.txt in the editor, lines 3 to 5 selected. Under the message box's field: on one line the model's name, the round context ring, the information button and a pill "3 lines" with its lines icon and a ×, its words whole (no ellipsis), the pill a grey box with slightly rounded corners rather than a round-ended capsule; on the line under it +, /, the Focus view and sound buttons, and the mode Manual, whole, and the send button at the right end. Where the model's line has no room for the pill's words, the pill is instead alone on a line over it, whole.` });

  // NS3. The same in the light theme.
  await theme('Default Light Modern');
  await until(() => f.evaluate(() => document.body.classList.contains('vscode-light')), 15000);
  const r3 = (await row((r) => pillWhole(r) && r.count === r2.count)) || await f.evaluate(rowNow);
  check(pillWhole(r3) && r3.count === r2.count, 'and so in the light theme', r3);
  await picture('ns3-claude-side-selection-light', { features: ['narrow side bar message box'],
    expect: `As the dark picture with lines selected, in the light theme, on as many lines: the model's name, the ring and the pill "3 lines" on one line (or the pill whole on a line of its own over them), the buttons with the mode and the send button under them.` });
  await unselect();
  const r4 = (await row((r) => twoLines(r, false) && r.pillLine < 0)) || await f.evaluate(rowNow);
  check(twoLines(r4, false) && r4.pillLine < 0, 'with nothing selected in the light theme, two lines', r4);
  await picture('ns4-claude-side-light', { features: ['narrow side bar message box'],
    expect: `As the dark picture with nothing selected, in the light theme: the model's name and the ring on one line, + and the / button first among the buttons with the mode and the send button under them, two lines in all, no cache minutes.` });
  await theme('Default Dark Modern');
  await until(() => f.evaluate(() => document.body.classList.contains('vscode-dark')), 15000);

  // NS8. The cache gone cold, the lines selected: its watch goes after the ring, and the pill gives way before the
  // model's name does.
  await cache(Date.now() - 20 * 60000);
  await until(() => f.evaluate(() => { const c = document.querySelector('#tools .cl-cache'); return !!c && c.dataset.cacheWindow === 'cold'; }), 10000);
  await select();
  /* The pill on the model's line after the watch, cut short where it has no room, or, where even its 52px have none
     (wider letters than Linux's), whole on a line over it; the model's name whole either way. */
  const coldTwo = (r) => !!r && r.clockWindow === 'cold' && (r.count === 2 || r.count === 3) && r.buttons === r.count - 1 && r.model === r.count - 2
    && r.first === 'attach' && r.last === 'send-group' && r.lines[r.model][0] === 'model' && !r.modelCut && /^3 lines( selected)?$/.test(r.label)
    && after(r, r.model, 'ring', 'cl-cache') && (r.count === 2 ? after(r, 0, 'cl-cache', 'ctxPill') : r.pillLine === 0 && !r.pillCut) && r.modeCut === 0 && ordered(r);
  const r8 = (await row(coldTwo)) || await f.evaluate(rowNow);
  check(coldTwo(r8),
    `${SIDE} pixels wide with the cache cold and 3 lines selected: the model's name whole, the ring and the cache's watch after it, and the pill after them, cut short where the line has no room for it rather than the name (or whole on a line over it where not even its least width fits), then the buttons with the mode and the send button at their end`, r8);
  await picture('ns8-claude-side-cold-selection-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${SIDE} pixels wide, with a Claude Code page whose prompt cache has gone cold and lines 3 to 5 of narrow-side.txt selected. Under the message box's field: on one line the model's name and effort whole, the round context ring, a small watch in the error colour and the information button, and the pill with its × after them (its words "3 lines" maybe cut short with an ellipsis), or the pill whole on a line of its own over them; under it +, /, the Focus view and sound buttons, the mode Manual, whole, and the send button at the right end.` });
  await unselect();
  await cache(Date.now());
  await until(() => f.evaluate(() => { const c = document.querySelector('#tools .cl-cache'); return !!c && c.dataset.cacheWindow === 'warm'; }), 10000);

  // NS10. Wider, the cache warm and the lines selected: squeezed onto one line, the pill is cut short down to its least
  // width, its × out of sight, before the watch gives up its mark and again before it gives up its minutes, as the
  // panel counts its chip at its least width at fit stage 1.
  await select();
  await named();
  const sweep = [];
  /* The row this wide, with what giving back its last squeeze would leave (squeezeNeedNow). */
  const sample = async (w) => {
    const got = await widthTo(w);
    await sleep(300);
    const v = await until(async () => { const x = await f.evaluate(squeezeNow).catch(() => null); return x && x.pill ? x : null; }, 5000);
    return v ? { side: got, ...v, need: await f.evaluate(squeezeNeedNow).catch(() => null), rough: await f.evaluate(roughNow).catch(() => null) } : null;
  };
  for (let w = 560; w >= 440; w -= 6) {
    const v = await sample(w);
    if (v) sweep.push(v);
  }
  /* Squeezed, the pill at its least width at most 0.5px short and the row inside its edge; and each squeeze taken only
     where, given back, the pill would be at its least width and the row past its edge: none while the pill could still
     give way. */
  const needless = sweep.filter((v) => v.fit === '1' && v.warm && (!v.need || v.need.now.pill < v.need.least - 0.5 || v.need.now.past > 0.5
    || (v.need.fewer && !(v.need.fewer.pill <= v.need.least + 0.5 && v.need.fewer.past > 0))));
  check(sweep.length >= 15 && !needless.length,
    "squeezed onto one line with the cache warm, from 560 down to 440 pixels, the pill is cut short down to its least width before the watch gives up its mark, and again before it gives up its minutes, as the Claude Code panel counts its chip at its least width at fit stage 1: no squeeze is taken while the pill can still give way", { needless, sweep });
  /* Just over the widest width where the watch is without its mark, 2px at a time: there the pill is cut short, its ×
     out of sight, beside the whole watch, as the panel's chip is at 396 to 390 pixels before its watch gives up its mark.
     The step widens from the sweep's widest such width until the watch has its mark again, and two steps past that:
     with wider letters than Linux's (macOS) the watch already gives up its mark at the sweep's widest width, and has it
     back only further out. At most MARK_REACH pixels over. */
  const marks = (v) => v.fit === '1' && v.warm && /\bclock\b/.test(v.squeeze);
  const marked = sweep.find(marks);
  const MARK_REACH = 120;
  const over = [];
  let past = 0;
  for (let d = 2; marked && d <= MARK_REACH && past < 2; d += 2) {
    const v = await sample(marked.side + d);
    if (!v) continue;
    over.push(v);
    if (!marks(v)) past += 1;
  }
  const cutBeside = [...over, ...sweep].find((v) => v.fit === '1' && v.warm && !v.squeeze && v.pill && !v.whole);
  check(!!cutBeside, "just over the width where the warm cache's watch first gives up its mark, the pill is cut short, its × out of sight, beside the whole watch", { marked, over });
  if (cutBeside) {
    await widthTo(cutBeside.side);
    const again = await until(async () => { const x = await f.evaluate(squeezeNow).catch(() => null); return x && x.fit === '1' && !x.squeeze && !x.whole ? x : null; }, 5000);
    if (again) {
      await picture('ns12-claude-squeezed-pill-cut-dark', { features: ['squeezed row pill before watch'],
        expect: `The secondary side bar, ${cutBeside.side} pixels wide, with a Claude Code page in Default Dark Modern whose prompt cache is warm and lines 3 to 5 of narrow-side.txt selected. Under the message box's field one line: +, /, the round context ring, the model's name and effort, a grey pill "3 lines" with no lines mark and no × (its words whole, no ellipsis), then the cache's watch with its clock mark and its minutes, the information, Focus view and sound buttons, the mode and the send button at the right end inside the box. Not a × on the pill, not the watch without its mark, not a second line.` });
      // NS12b. Squeezed so, the pill's × is out of sight until the pointer or the focus is on the pill, and then shows
      // inside it and takes a press there, as the Claude Code panel's chip at fit stage 1 brings its × back: the
      // selection can be left out at this width too.
      const drop = () => f.evaluate(dropNow).catch(() => null);
      const shows = (v) => !!v && v.fit === '1' && v.inside && v.pressed;
      const hides = (v) => !!v && v.fit === '1' && v.under && !v.pressed;
      const before = await drop();
      if (before && before.hoverable) {
        check(hides(before), 'squeezed so, the pill\'s × is out of sight: wholly under the pill, which clips it, and nothing a press there reaches', before);
        /* The pointer on the pill's own padding at its left, which the × does not cover once it shows over the words'
           end (a press in the pill's middle may reach the × then). */
        const pill = await f.locator('#ctxPill').boundingBox().catch(() => null);
        if (pill) await page.mouse.move(pill.x + 3, pill.y + pill.height / 2);
        const over = await until(async () => { const v = await drop(); return shows(v) ? v : null; }, 3000, 50) || await drop();
        check(shows(over), 'with the pointer on the pill its × shows inside the pill and a press at its middle reaches it, as the Claude Code panel\'s chip brings its × back at fit stage 1', over);
        /* Off the pill within the page, as a pointer that leaves the page's frame leaves no word of it in the frame. */
        if (pill) await page.mouse.move(pill.x + 3, pill.y - 60);
        const off = await until(async () => { const v = await drop(); return hides(v) ? v : null; }, 3000, 50) || await drop();
        check(hides(off), 'with the pointer off the pill its × is out of sight again', off);
        await f.focus('#ctxPill #addSelection');
        const focused = await until(async () => { const v = await drop(); return shows(v) ? v : null; }, 3000, 50) || await drop();
        check(shows(focused), 'with the focus on the pill\'s button its × shows inside the pill too', focused);
        await f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
        const blurred = await until(async () => { const v = await drop(); return hides(v) ? v : null; }, 3000, 50) || await drop();
        check(hides(blurred), 'and with the focus gone it is out of sight again', blurred);
      } else console.log('  note  narrow side bar: this window\'s pointer cannot hover, so the squeezed pill keeps its × in sight; the × on hover is not read');
    }
  }
  /* At no width of the sweep is the row rough: no part overlaps another or leaves the row, each line's parts share one
     centre line and the line starts where the row starts, and only the selection's pill is cut short, on the squeezed
     line, as the panel cuts its chip at fit stage 1. */
  const roughAt = [...sweep, ...over].filter((v) => !v.rough || v.rough.problems.length || v.rough.cut.some((c) => c.part !== 'ctxPill' || v.fit !== '1'));
  check(sweep.length >= 15 && !roughAt.length,
    'from 560 down to 440 pixels with the cache warm and lines selected the row is never rough: no part overlaps another or leaves the row, each line\'s parts share one centre line and the line starts where the row starts, and only the selection pill is cut short, on the squeezed line', roughAt.map((v) => ({ side: v.side, fit: v.fit, squeeze: v.squeeze, lines: v.lines, rough: v.rough })));
  console.log(`  note  narrow side bar: squeezed by width: ${[...sweep, ...over].sort((a, b) => b.side - a.side).map((v) => `${v.side}:${v.fit || v.lines || '0'}${v.squeeze ? `[${v.squeeze}]` : ''}${v.whole ? '' : '-cut'}${v.need ? `(${v.need.now.pill}${v.need.fewer ? `/${v.need.fewer.pill},${v.need.fewer.past}` : ''})` : ''}`).join(' ')}`);
  await unselect();
  await widthTo(SIDE);

  // NS5. Narrower still, with the cache warm, every part is shown in full, nothing overlaps, and the lines are aligned.
  const narrower = await widthTo(NARROWER);
  check(Math.abs(narrower - NARROWER) <= 1, `the secondary side bar is dragged to ${NARROWER} pixels`, narrower);
  await named();
  /* Reads the row together with roughNow's list of what would make it rough. */
  const readRough = async () => ({ ...(await f.evaluate(rowNow)), rough: await f.evaluate(roughNow) });
  const rowRough = (test) => until(async () => { const r = await readRough(); return test(r) ? r : null; }, 10000);
  /* The row is not rough when the model's name, +, /, the ring, and the mode with the send button are all shown in
     full, each of the information, Focus view and sound buttons with them or in the … button's menu with that button
     shown (composer-fit.js), no part overlapping another or leaving the row, and each line's parts on one centre line
     starting where the row starts; two lines, and a third only for the pill "3 lines", whole, with `withPill`. */
  const PARTS = ['model', 'attach', 'slashBtn', 'ring', 'send-group'];
  const MENU_PARTS = ['infoBtn', 'focusBtn', 'sound'];
  const inRowOrMenu = (r) => MENU_PARTS.every((n) => r.lines.some((l) => l.includes(n)) || (r.folded.includes(n) && r.moreLine >= 0));
  const smooth = (r, withPill) => !!r && !!r.rough && !r.rough.problems.length && !r.rough.cut.length && PARTS.every((n) => r.lines.some((l) => l.includes(n)))
    && inRowOrMenu(r) && !r.modelCut && r.modeCut === 0 && (withPill ? r.pillLine >= 0 && /^3 lines( selected)?$/.test(r.label) && !r.pillCut && r.count <= 3 : r.pillLine < 0 && r.count === 2);
  /* Opens the … button's menu where it shows and reads it 300ms later: the names it lists, then closes it with Esc. */
  const menuRead = () => f.evaluate(async () => {
    const more = document.getElementById('toolsMore'), menu = document.getElementById('toolsMenu');
    if (!more || !more.getClientRects().length) return { shown: false };
    more.click();
    /* Still open a moment later: the row fitted again as the focus moved into the menu does not close it. */
    await new Promise((d) => setTimeout(d, 300));
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    const rows = menu && !menu.hidden ? [...menu.querySelectorAll('.menu-item .menu-name')].map((e) => e.textContent) : null;
    const m = menu ? menu.getBoundingClientRect() : null, b = more.getBoundingClientRect();
    const above = !!m && m.bottom <= b.top + 1;
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((d) => requestAnimationFrame(d));
    return { shown: true, rows, above, closed: !!menu && menu.hidden, folded: [...document.querySelectorAll('#tools > [data-folded]')].map((e) => e.id) };
  });
  /* The names composer-fit.js gives the page's own buttons in the … button's menu. */
  const MENU_NAMES = { historyBtn: 'Open another conversation', infoBtn: 'About this conversation', focusBtn: 'Focus view', sound: 'Chime when done' };
  const menuRight = (x) => !!x && (!x.shown || (!!x.rows && x.above && x.closed && x.folded.every((id) => x.rows.includes(MENU_NAMES[id]))));
  await select();
  const r5 = (await rowRough((r) => smooth(r, true))) || await readRough();
  check(smooth(r5, true), `${NARROWER} pixels wide with the lines selected the row is not rough: the model's name, +, /, the ring, the mode with the send button and the pill "3 lines" all shown in full, the information, Focus view and sound buttons with them or in the … button's menu, none overlapping another or leaving the row, and each line's parts on one centre line starting where the row starts`, r5);
  const m5 = await menuRead().catch((e) => ({ error: e.message }));
  check(menuRight(m5), `${NARROWER} pixels wide the … button, where it shows, opens a menu over it listing every button the row has no room for, by name, and Esc closes it`, { m5, folded: r5 && r5.folded });
  await picture('ns5-claude-narrower-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${NARROWER} pixels wide, with the Claude Code page and lines 3 to 5 of narrow-side.txt selected. Under the message box's field: at the bottom + and the / button at the left and the mode with the send button at the right end, with the Focus view and sound buttons or a … button between; over them the model's name and effort, the round context ring and as many of the information, Focus view and sound buttons as that line has room for; on top the pill "3 lines" with its lines icon and ×, alone. No line holds those buttons over the model's name, no ellipsis anywhere, no cache minutes.` });
  await unselect();
  const r9 = (await rowRough((r) => smooth(r, false))) || await readRough();
  check(smooth(r9, false), `${NARROWER} pixels wide with nothing selected the row is not rough either: two lines, every part shown in full or in the … button's menu, none overlapping another or leaving the row, the lines aligned`, r9);
  await picture('ns9-claude-narrower-nosel-dark', { features: ['narrow side bar message box'],
    expect: `The secondary side bar, ${NARROWER} pixels wide, with the Claude Code page and nothing selected. Under the message box's field two lines: at the bottom + and the / button at the left and the mode with the send button at the right end, with the Focus view and sound buttons or a … button between; over them the model's name and effort, the round context ring and as many of the information, Focus view and sound buttons as that line has room for. No third line, no ellipsis anywhere.` });

  // NS14. A file in the editor and nothing selected, from 786 pixels down to 240: the row is not rough, and the file's
  // pill shows the file's whole name, cut short only when it has a line to itself that is still too narrow for it.
  const FILE = 'configuration_loader_settings.py';
  const longFile = path.join(folder, FILE);
  fs.writeFileSync(longFile, 'SETTINGS = {}\n');
  await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: false, preview: false });
    ed.selection = new vscode.Selection(0, 0, 0, 0); return true;`, longFile);
  const byWidth = [];
  for (const w of [786, 541, 440, 346, 289, NARROWER]) {
    const got = await widthTo(w);
    await sleep(300);
    const v = await until(async () => { const x = await f.evaluate(filePillNow).catch(() => null); return x && x.label === FILE ? x : null; }, 5000);
    if (v) byWidth.push({ side: got, ...v, rough: await f.evaluate(roughNow).catch(() => null) });
  }
  /* The widths that fail: the row rough, a part other than the file's pill cut short, or the pill cut short while it
     shares its line. */
  const roughFile = byWidth.filter((v) => !v.rough || v.rough.problems.length || v.rough.cut.some((c) => c.part !== 'ctxPill' || !c.alone));
  console.log(`  note  narrow side bar: the file's pill by width: ${byWidth.map((v) => `${v.side}:${v.lines || v.fit || '0'}:${v.pill}${v.cut ? '-cut' : ''}(${v.free},${v.spacer})`).join(' ')}`);
  check(byWidth.length >= 5 && byWidth.some((v) => !v.cut) && !roughFile.length,
    `with ${FILE} in the editor and nothing selected, from 786 pixels down to ${NARROWER} the row is not rough and the file's pill shows the file's whole name, cut short only when it has a line to itself that is still too narrow for it`, { roughFile, byWidth });
  await unselect();
  await widthTo(SIDE);

  // NS6. An OpenCode page, with the lines selected, in the mode Ask before edits, which it offers while
  // agentTower.chat.opencode.askPermissions is on (keepingStartMode() puts the setting back).
  await call('await vscode.workspace.getConfiguration("agentTower.chat").update("opencode.askPermissions", true, vscode.ConfigurationTarget.Global); return true;');
  await setEngine('opencode');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");').catch(() => {});
  f = await inView('#input', 30000, 'OpenCode');
  if (check(!!f, 'an OpenCode conversation in the side bar')) {
    await select();
    /* OpenCode's mode, Ask before edits, is longer than Claude Code's: more of the page's own buttons go up for it, and
       what has no room on the model's line goes on a third line. */
    const opencode = (r) => !!r && r.count >= 2 && r.count <= 3 && r.buttons === r.count - 1 && r.model === r.count - 2 && r.first === 'attach' && r.last === 'send-group'
      && r.lines[r.model][0] === 'model' && r.pillLine >= 0 && r.pillLine <= r.model && /^3 lines( selected)?$/.test(r.label) && pillLeast(r) && r.modeCut === 0 && ordered(r);
    const r6 = (await row(opencode)) || await f.evaluate(rowNow);
    check(opencode(r6), `an OpenCode page ${SIDE} pixels wide with 3 lines selected: the buttons' line at the bottom from + and / to the send group, the model's name over it, the pill "3 lines" no narrower than its least width, the mode whole; the page's own buttons that went up the leftmost, a third line only for what had no room`, r6);
    const gap6 = await f.evaluate(pillGapNow).catch(() => null);
    /* Where the buttons that went up leave no room for the pill beside them, it is alone on the top line, 6px in from
       where the lines start: its 6px past the row's gap, nothing else before it. */
    check(!!gap6 && (gap6.first ? gap6.inset !== null && Math.abs(gap6.inset - 6) <= 0.5 : Math.abs(gap6.gap - 8) <= 0.5),
      'on an OpenCode page too the pill starts 8px after the part before it on its line, or 6px in from where the lines start where it is alone on its line', gap6);
    await picture('ns6-opencode-side-selection-dark', { features: ['narrow side bar message box'],
      expect: `The secondary side bar, ${SIDE} pixels wide, with an OpenCode page and lines 3 to 5 of narrow-side.txt selected. At the bottom of the message box + and / at the left, maybe the sound button, and the mode Ask before edits, whole, with the send button at the right end; over them the model's name with the ring and the information and Focus view buttons after it; the pill "3 lines selected" (or "3 lines") with a × on that line or on a line of its own over it. No part overlaps another.` });

    // NS11. The OpenCode page 346 pixels wide with nothing selected.
    await unselect();
    const wide = await widthTo(OPENCODE_WIDE);
    check(Math.abs(wide - OPENCODE_WIDE) <= 1, `the secondary side bar is dragged to ${OPENCODE_WIDE} pixels`, wide);
    /* Not rough: every part whole, none over another or out of the row, each line's parts on one centre line and
       starting where the row starts; the mode and the model's name whole. Which part goes on which line is the row's:
       the panel's own steps leave it more than one way to fit there. */
    const ocSmooth = (r) => !!r && !!r.rough && !r.rough.problems.length && !r.rough.cut.some((c) => c.by > CUT_EASE) && r.modeCut === 0 && !r.modelCut;
    const r11 = (await until(async () => { const r = await readRough(); return ocSmooth(r) ? r : null; }, 10000)) || await readRough();
    console.log(`  note  narrow side bar: an OpenCode page ${r11.composer}px wide in "${r11.mode}": data-lowered "${r11.lowered}", lines ${JSON.stringify(r11.lines)}, the mode's words ${r11.modeNeed}px in ${r11.modeShown}px, the ring takes ${r11.ringTakes}px, the spacer ${r11.spacer}px`);
    check(ocSmooth(r11),
      `an OpenCode page ${OPENCODE_WIDE} pixels wide with nothing selected is not rough: no part cut short or over another or out of the row, each line's parts on one centre line and starting where the row starts, the model's name and the mode "${r11.mode}" whole`, r11);
    await picture('ns11-opencode-side-346-dark', { features: ['narrow side bar message box'],
      expect: `The secondary side bar, ${OPENCODE_WIDE} pixels wide, with an OpenCode page and nothing selected. Under the message box's field: the model's name and its variant, whole; the round context ring; +, the / button and the information, Focus view and sound buttons, some of them on the line with the name; and at the right end of the bottom line the mode Ask before edits, its words whole, and the send button. No part cut short, none over another, each line's parts level with each other.` });

    // NS12. 262 pixels wide: the ring goes up, then the page's own buttons where the model's line has room for them, the
    // rest into the … button's menu.
    const narrow262 = await widthTo(OPENCODE_NARROW);
    check(Math.abs(narrow262 - OPENCODE_NARROW) <= 1, `the secondary side bar is dragged to ${OPENCODE_NARROW} pixels`, narrow262);
    /* + and / at the bottom with the mode whole and the send button; the ring and the page's own buttons the mode needs,
       the leftmost first, on the model's line, the rest in the … button's menu; two lines. */
    const oc262 = (r) => !!r && r.count === 2 && r.buttons === 1 && r.lines[r.model][0] === 'model' && !r.modelCut && r.modeCut === 0 && r.pillLine < 0
      && r.first === 'attach' && r.last === 'send-group' && ordered(r) && r.ringLine === r.model && inRowOrMenu(r);
    const r12 = (await row(oc262)) || await f.evaluate(rowNow);
    console.log(`  note  narrow side bar: an OpenCode page ${r12.composer}px wide in "${r12.mode}": data-lowered "${r12.lowered}", lines ${JSON.stringify(r12.lines)}`);
    check(oc262(r12),
      `an OpenCode page ${OPENCODE_NARROW} pixels wide with nothing selected: the ring and then the page's own buttons, the leftmost first, have gone up after the model's name, the rest into the … button's menu, until the mode "${r12.mode}" is whole; + and / stay first on the bottom line; two lines`, r12);
    const m12 = await menuRead().catch((e) => ({ error: e.message }));
    check(menuRight(m12), `an OpenCode page ${OPENCODE_NARROW} pixels wide: the … button, where it shows, lists every button the row has no room for, and Esc closes its menu`, { m12, folded: r12 && r12.folded });
    await picture('ns12-opencode-side-262-dark', { features: ['narrow side bar message box'],
      expect: `The secondary side bar, ${OPENCODE_NARROW} pixels wide, with an OpenCode page and nothing selected. Two lines under the message box: at the bottom + and the / button at the left and, at the right end, the mode Ask before edits with its words whole and the send button. Over them the model's name and its variant, whole, then the round context ring and as many of the information, Focus view and sound buttons as fit, in that order, and a … button after them where the rest did not fit. No third line.` });

    // NS13. Open the model menu there, as wide as the box, then drag the side bar wider and back.
    await f.click('#model');
    const menuAt = (m) => !!m && m.open && !!m.menu && !!m.pill && !!m.dock
      && Math.abs(m.menu.left - (m.dock.left + Math.max(0, Math.min(m.pill.left - m.dock.left, m.dock.width - m.menu.width)))) <= 1;
    const placed = (ok) => until(async () => { const m = await f.evaluate(menuNow).catch(() => null); return m && menuAt(m) && ok(m) ? m : null; }, 10000);
    const m262 = (await placed((m) => Math.abs(m.menu.width - m.dock.width) <= 1)) || await f.evaluate(menuNow);
    check(menuAt(m262) && Math.abs(m262.menu.left - m262.dock.left) <= 1 && Math.abs(m262.menu.width - m262.dock.width) <= 1,
      `at ${OPENCODE_NARROW} pixels the model menu opens as wide as the box, starting at its left edge`, m262);
    await widthTo(786);
    const m786 = (await placed((m) => m.menu.width < m.dock.width - 20 && m.pill.left > m.dock.left + 40)) || await f.evaluate(menuNow);
    check(menuAt(m786) && Math.abs(m786.menu.left - m786.pill.left) <= 1 && m786.pill.left > m786.dock.left + 40,
      'dragged to 786 pixels with the menu open, the menu, now narrower than the box, keeps its left edge on the model button\'s, which is now on the buttons\' line, as the panel\'s menu stays with its button', m786);
    await picture('ns13-opencode-model-menu-786-dark', { features: ['model menu place'],
      expect: 'The secondary side bar, 786 pixels wide, with an OpenCode page and its model menu open over the message box: "Model" at the top, a filter box, then the providers\' models. The menu\'s left edge is straight above the left edge of the model button under the box, not at the left end of the box.' });
    await widthTo(541);
    const m541 = (await placed(() => true)) || await f.evaluate(menuNow);
    check(menuAt(m541), 'and back at 541 pixels its left edge on the button\'s again, as far as the box has room for the menu', m541);
    await f.press('.model-filter', 'Escape').catch(() => {});
    await until(async () => (!(await f.evaluate(menuNow)).open) || null, 5000);
    await widthTo(SIDE);
    /* A turn, so that the history list has a row for the words below to match none of. */
    await unselect();
    await f.fill('#input', 'Reply with only the word narrow.');
    await f.press('#input', 'Enter');
    check(!!await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('narrow')) || null), 30000), 'a turn runs on that page');

    // NS15. Its stop and send buttons both shown, as they are while a turn runs with words typed: the mode whole.
    const busyLook = (on) => f.evaluate((x) => { document.getElementById('stop').hidden = !x; document.getElementById('send').hidden = false; }, on);
    await busyLook(true);
    const r15 = (await row((r) => r.modeCut === 0 && ordered(r) && r.last === 'send-group')) || await f.evaluate(rowNow);
    check(r15.modeCut === 0 && ordered(r15) && r15.last === 'send-group' && !r15.modelCut,
      `an OpenCode page ${SIDE} pixels wide with its stop and send buttons both shown, as they are while a turn runs with words typed: the mode "${r15.mode}" whole, + and / first on the buttons' line`, r15);
    await busyLook(false);

    // NS17. The model's name changed as it does when the side bar goes to another conversation and its model comes:
    // as many lines with a narrower name and with a wider one.
    const nameAs = (words) => f.evaluate((w) => {
      const m = document.getElementById('model');
      if (!window.__nameWas) window.__nameWas = m.innerHTML;
      if (w === null) { m.innerHTML = window.__nameWas; delete window.__nameWas; } else m.textContent = w;
      return true;
    }, words);
    const byName = [];
    for (const w of [286, SIDE]) {
      const got = await widthTo(w);
      for (const words of ['Fake Large Low', 'Fake Small Default']) {
        await nameAs(words);
        await sleep(300);
        const r = (await row((x) => x.modelWords === words)) || await f.evaluate(rowNow);
        byName.push({ side: got, words, count: r.count, buttons: r.buttons >= 0 ? r.lines[r.buttons].join(' ') : '', modeCut: r.modeCut });
      }
    }
    await nameAs(null);
    await widthTo(SIDE);
    const sameRows = [0, 2].every((i) => byName[i] && byName[i + 1] && byName[i].count === byName[i + 1].count && byName[i].buttons === byName[i + 1].buttons);
    check(byName.length === 4 && sameRows && byName.every((x) => x.modeCut === 0),
      'an OpenCode page 286 and 289 pixels wide takes as many lines, the buttons\' line the same and the mode whole, whether the model\'s name is as narrow as "Fake Large Low" or as wide as "Fake Small Default": a wider name, as when the side bar goes to another conversation, adds no line', byName);

    // NS16. A turn that starts a subagent: its filter's pill comes onto the model's line, last there, and the buttons'
    // line is as it was.
    const r16a = (await row((r) => r.subLine < 0 && r.modeCut === 0 && ordered(r))) || await f.evaluate(rowNow);
    await f.fill('#input', 'Demo: subagent');
    await f.press('#input', 'Enter');
    check(!!await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && document.body.innerText.includes('the notes do not name a retry delay')) || null), 30000), 'a turn with a subagent runs on that page');
    const r16 = (await row((r) => r.subLine >= 0 && r.subLine < r.buttons)) || await f.evaluate(rowNow);
    const sameButtons = !!r16a && r16a.buttons >= 0 && r16.buttons >= 0 && r16.lines[r16.buttons].join(' ') === r16a.lines[r16a.buttons].join(' ');
    check(sameButtons && r16.subLine >= 0 && r16.subLine < r16.buttons && r16.modeCut === 0 && ordered(r16),
      `with a subagent in the conversation, the subagent filter's pill is over the buttons' line, on the model's line or one over it, and the buttons' line is unchanged: no button moves to another line and the mode stays whole`, { before: r16a, after: r16 });
    await picture('ns16-opencode-side-subagent-dark', { features: ['narrow side bar message box'],
      expect: `The secondary side bar, ${SIDE} pixels wide, with an OpenCode page whose last turn ran a subagent ("The helper looked: the notes do not name a retry delay."). Under the message box's field: at the bottom + and / at the left, the mode Ask before edits, whole, and the send button; over them the model's name, the ring and the buttons gone up, and the pill "Agents · 1" last, on that line or on a line of its own over it. No part overlaps another.` });

    // NS16b. The pill saying "Agents · 1" at 400, 300, 262 and 240 pixels: no part is cut short or overlaps another,
    // the mode is whole, and + and / come first on the buttons' line.
    const withAgents = [];
    for (const w of [400, 300, 262, NARROWER]) {
      const got = await widthTo(w);
      await sleep(300);
      const r = (await row((x) => x.subLine >= 0 && x.modeCut === 0)) || await f.evaluate(rowNow);
      const rough = await f.evaluate(roughNow).catch(() => null);
      const label = await f.evaluate(() => { const b = document.getElementById('subBtn'); return b && !b.hidden ? b.textContent.replace(/\s+/g, ' ').trim() : ''; });
      withAgents.push({ side: got, label, lines: r.lines, modeCut: r.modeCut, ordered: ordered(r), lowered: r.lowered,
        slash: r.slashLine >= 0 ? 'row' : r.folded.includes('slashBtn') && r.moreLine >= 0 ? 'menu' : 'none', problems: rough ? rough.problems : null, cut: rough ? rough.cut : null });
    }
    await widthTo(SIDE);
    check(withAgents.every((x) => /^Agents · 1$/.test(x.label) && x.modeCut === 0 && x.ordered && x.slash !== 'none' && x.problems && !x.problems.length && x.cut && !x.cut.some((c) => c.by > CUT_EASE)),
      'with the subagent filter\'s pill saying "Agents · 1", 400, 300, 262 and 240 pixels wide no part of the row is cut short or overlaps another, the mode is whole, + comes first on the buttons\' line, and / after it there or, where the row has no room left for it, in the … button\'s menu', withAgents);
  }

  // NS7. The history list over the side bar's page, with words that match none of its rows.
  await unselect();
  await call('return vscode.commands.executeCommand("agentTower.chat.showHistory");').catch(() => {});
  const hf = await inView('.hl-root:not([hidden])', 10000);
  if (check(!!hf, 'Session History opens the history list over the side bar')) {
    const rows = () => hf.evaluate(() => document.querySelectorAll('.hl-list .sl-row').length);
    await until(async () => ((await rows()) > 0) || null, 10000);
    const before7 = await hf.evaluate(() => ({ placeholder: document.querySelector('.hl-input').placeholder, head: document.querySelector('.hl-head').innerText.trim(),
      rows: document.querySelectorAll('.hl-list .sl-row').length }));
    await picture('ns7-history-open', { features: ['history list words'],
      expect: 'The secondary side bar with the history list open over its top: an empty search field with the placeholder "Search sessions…", under it at the right only a dim count such as "0 in progress" and no heading, and under that the rows of the conversations, among them "Reply with only the word narrow."' });
    await hf.fill('.hl-input', 'zzqx');
    const none = await until(() => hf.evaluate(() => { const e = document.querySelector('.hl-empty'); return e && !e.hidden && e.textContent !== 'Loading sessions…' ? e.textContent : null; }), 5000);
    check(before7.placeholder === 'Search sessions…' && /^\d+ in progress/.test(before7.head) && !/conversations/i.test(before7.head) && before7.rows > 0 && none === 'No sessions found',
      'its field says Search sessions…, no heading is over the rows, and words that match none say No sessions found, as the Claude Code panel\'s session history', { before7, none });
    await picture('ns7-history-none-found', { features: ['history list words'],
      expect: 'The secondary side bar with the history list open over its top: a search field holding "zzqx", under it at the right only a dim count such as "0 in progress" and no heading, and under that, centred and dim, "No sessions found". No rows.' });
    await call('return vscode.commands.executeCommand("agentTower.chat.hideHistory");').catch(() => {});
  }
  await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
}

/* Runs the step and then puts the window's setting for the mode of new Claude Code conversations back as it was,
   even if the step throws. */
async function keepingStartMode(t) {
  const was = await t.call(`return vscode.workspace.getConfiguration("agentTower.chat").inspect("${START_MODE}").globalValue;`).catch(() => undefined);
  const asksWas = await t.call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("opencode.askPermissions").globalValue;').catch(() => undefined);
  try {
    return await run(t);
  } finally {
    await t.call(`await vscode.workspace.getConfiguration("agentTower.chat").update("${START_MODE}", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;`,
      was === undefined ? null : was).catch(() => {});
    await t.call('await vscode.workspace.getConfiguration("agentTower.chat").update("opencode.askPermissions", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
      asksWas === undefined ? null : asksWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound((t) => withClaudeProgram(t, () => keepingStartMode(t))) };
