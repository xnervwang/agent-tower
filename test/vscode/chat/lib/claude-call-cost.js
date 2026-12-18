// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cost on the time line of a Claude Code page's Edit and Write rows, for test/vscode/chat/run.js, on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-call-cost.js and the profile of the same name,
 * which runs on Amazon Bedrock and answers get_usage), written on the line over each call: the conversation's cost so
 * far while the call's reply is the newest (src/engines/claude/conversation.js readCost(), chat/src/ui/view-model.js
 * newestCalls()):
 *   the Edit that waits      its line has no cost: no answer has asked for the count yet
 *   the Edit answered        "cost $0.043", the count once it is allowed, between the share of the context and the model
 *   the Write answered       "cost $0.047", the count once it is allowed; the Edit's stays
 *   the Read                 no cost: its reply never waited on an answer
 *   the reply                "cost $0.049", the turn's result
 * and, with the page 346 and 393 pixels wide, the Edit's line wrapped between its figures where it does not fit the row
 * on one line (always at 346; at 393 that depends on the machine's monospace font, narrower on Windows), each figure
 * whole, each line beginning at its left and nothing past the row's right edge, the cost in the same ink and size as the figures
 * beside it and the time, in the stamp's size and opacity (--at-stamp-size, --at-stamp-opacity), in a dark, a light and
 * a high contrast theme.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { READ, EDIT, WRITE, END } = require('../helper/stand-in-turns/claude-call-cost');
const { widthTo } = require('./editor-room');

const WIDTHS = Object.freeze([346, 393]);
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';
const PROFILE = 'claude-call-cost';

/* The time line of the last call row named `tool` whose summary is `name`: its text, each part with its boxes, the
   row's box, and the size and opacity the page's stamp variables resolve to. */
function readLine(tool, name) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => {
    const h = r.querySelector(':scope > .tool-head');
    return h && (h.querySelector('.tool-name') || {}).textContent === tool && (h.querySelector('.tool-summary') || {}).textContent === name;
  });
  const row = rows[rows.length - 1];
  const meta = row && row.querySelector(':scope > .meta');
  if (!meta) return null;
  const mb = meta.getBoundingClientRect();
  /* How wide the line is on one line: its stamp's width in a line as wide as it needs, and the room the line leaves it
     (the stamp's margin after it), put back at once. The line keeps no height of its own (chat.css), so its parts'
     boxes say how it wraps. */
  const stamp = meta.querySelector(':scope > .stamp');
  const was = meta.style.width;
  meta.style.width = '100000px';
  const oneLine = stamp ? stamp.getBoundingClientRect().width + (parseFloat(getComputedStyle(stamp).marginInlineEnd) || 0) : 0;
  meta.style.width = was;
  /* The opacity a part is drawn at: its own for the time and the delay, its line of figures' for a figure. */
  const opacityOf = (e) => getComputedStyle(e.parentElement === meta || e.parentElement.classList.contains('stamp') ? e : e.parentElement).opacity;
  const parts = [...meta.querySelectorAll(':scope > .time, :scope > .elapsed, :scope > .call-figures > span, :scope > .stamp > .time, :scope > .stamp > .elapsed, :scope > .stamp > .call-figures > span')].map((e) => ({
    cls: e.className, text: e.textContent, color: getComputedStyle(e).color, size: getComputedStyle(e).fontSize, opacity: opacityOf(e),
    boxes: [...e.getClientRects()].filter((b) => b.width > 0).map((b) => ({ left: r2(b.left - mb.left), right: r2(b.right - mb.left), top: r2(b.top - mb.top), bottom: r2(b.bottom - mb.top) })),
  }));
  return { text: meta.textContent.replace(/\s+/g, ' ').trim(), width: r2(mb.width), height: r2(mb.height), oneLine: r2(oneLine), waiting: row.classList.contains('waiting'), parts,
    stampSize: (() => { const p = document.createElement('span'); p.style.fontSize = 'var(--at-stamp-size)'; meta.append(p); const v = getComputedStyle(p).fontSize; p.remove(); return v; })(),
    stampOpacity: (() => { const p = document.createElement('span'); p.style.opacity = 'var(--at-stamp-opacity)'; meta.append(p); const v = getComputedStyle(p).opacity; p.remove(); return v; })(),
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* In the page: the time line of the last call row named `tool` whose summary is `name`, narrowed a pixel at a time from
   its row's width down to the widest of what cannot break, and put back: { full, least, dots, starts }, `dots` the
   widths at which the "·" before a figure is on another line than the part before it, `starts` those at which the
   figures' first box, which holds the "·" after the delay, is on another line than the delay. A line that begins with
   a "·" is one of those, whatever the machine's fonts make of the widths the step's checks use. What cannot break is a
   part with the " · " after it, and the time with the delay and the " · " after that, which have no break between
   them; narrower than that a line breaks where it must, anywhere. */
function dotsAcross([tool, name]) {
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => {
    const h = r.querySelector(':scope > .tool-head');
    return h && (h.querySelector('.tool-name') || {}).textContent === tool && (h.querySelector('.tool-summary') || {}).textContent === name;
  });
  const meta = rows.length ? rows[rows.length - 1].querySelector(':scope > .meta') : null;
  const stamp = meta && meta.querySelector(':scope > .stamp');
  const figures = stamp && stamp.querySelector(':scope > .call-figures');
  if (!figures) return null;
  const elapsed = stamp.querySelector(':scope > .elapsed');
  const seps = [...figures.querySelectorAll(':scope > :is(.fig-sep, .dur-sep)')];
  const mid = (b) => (b.top + b.bottom) / 2;
  const last = (e) => { const r = [...e.getClientRects()].filter((b) => b.width > 0); return r[r.length - 1] || null; };
  const first = (e) => [...e.getClientRects()].filter((b) => b.width > 0)[0] || null;
  const was = meta.style.width;
  const full = Math.floor(meta.getBoundingClientRect().width);
  const width = (e) => (e ? e.getBoundingClientRect().width : 0);
  const sep = seps.length ? width(seps[0]) : 0;
  const time = stamp.querySelector(':scope > .time');
  const lead = time && elapsed && getComputedStyle(elapsed).display !== 'none' ? elapsed.getBoundingClientRect().right - time.getBoundingClientRect().left : width(time);
  const least = Math.ceil(Math.max(lead + sep, ...[...figures.querySelectorAll(':scope > :is(.fig, .dur)')].map((e) => width(e) + sep))) + 2;
  const dots = [], starts = [];
  for (let w = full; w >= least; w--) {
    meta.style.width = `${w}px`;
    for (const s of seps) {
      const text = s.firstChild;
      const at = text ? text.nodeValue.indexOf('\u00b7') : -1;
      if (at < 0) continue;
      const r = document.createRange();
      r.setStart(text, at);
      r.setEnd(text, at + 1);
      const before = last(s.previousElementSibling);
      if (before && Math.abs(mid(r.getBoundingClientRect()) - mid(before)) > 4) dots.push(`${w}px after ${s.previousElementSibling.textContent}`);
    }
    const delay = elapsed && getComputedStyle(elapsed).display !== 'none' ? last(elapsed) : null;
    const lead = first(figures);
    if (delay && lead && Math.abs(mid(lead) - mid(delay)) > 4) starts.push(w);
  }
  meta.style.width = was;
  return { full, least, dots, starts };
}

/* Whether the Edit's line `v` (readLine's), laid out in `lines` lines, wraps as it should: where it is wider than its row
   on one line and only there; and where `mustWrap`, it is. NEAR of rounding is let pass. */
function wrapsRight(v, lines, mustWrap) {
  if (!v) return false;
  const fits = v.oneLine <= v.width + NEAR;
  if (mustWrap && fits) return false;
  return fits ? lines === 1 : lines >= 2;
}

/* The reply's line: the figures under the turn's last row of text. */
function readReply() {
  const metas = [...document.querySelectorAll('#log .meta.with-figures')];
  const m = metas[metas.length - 1];
  return m ? m.textContent.replace(/\s+/g, ' ').trim() : null;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const notes = path.join(folder, READ.file);
  fs.mkdirSync(path.dirname(notes), { recursive: true });
  fs.writeFileSync(notes, READ.content);
  const made = path.join(folder, WRITE.file);
  if (fs.existsSync(made)) fs.unlinkSync(made);
  const editName = path.basename(EDIT.file);
  const writeName = path.basename(WRITE.file);

  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'call-cost', { CLAUDE_STAND_IN_PROFILE: PROFILE });
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the layout under the page is done (lib/editor-room.js). */
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };
    const tag = (s) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === s;
    const lineOf = (tool, name) => c.f.evaluate(([a, b]) => window.__readCallLine(a, b), [tool, name]);
    await c.f.evaluate(`window.__readCallLine = ${readLine.toString()}`);
    /* The line of a call row once `want` matches its text: the read, or null after a while. */
    const lineWith = (tool, name, want) => until(async () => { const v = await lineOf(tool, name); return v && want.test(v.text) ? v : null; }, 20000, 100);

    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    const got = await sizeTo(WIDTHS[0]);
    check(Math.abs(got - WIDTHS[0]) <= 2, `the chat's page is about ${WIDTHS[0]} pixels wide`, got);
    await c.send('[turn:claude-call-cost]');
    const asking = await until(() => c.f.evaluate((s) => !!document.querySelector(s), ALLOW), 60000, 300);
    check(!!asking, 'the Edit waits for its answer', asking);
    const waiting = await lineWith('Edit', editName, /ctx|stand-in/);
    check(!!waiting && !/cost/.test(waiting.text), 'while the Edit waits its line has no cost: nothing has asked the program for its count yet', waiting && waiting.text);

    await c.f.locator(ALLOW).first().click();
    const edited = await lineWith('Edit', editName, /cost \$0\.043/);
    check(!!edited, 'once the Edit is allowed, its line has "cost $0.043", the count the program gives then', edited ? edited.text : (await lineOf('Edit', editName) || {}).text);

    const asking2 = await until(() => c.f.evaluate((s) => !!document.querySelector(s), ALLOW), 30000, 300);
    check(!!asking2, 'the Write waits for its answer', asking2);
    await c.f.locator(ALLOW).first().click();
    const wrote = await lineWith('Write', writeName, /cost \$0\.047/);
    check(!!wrote, 'once the Write is allowed, its line has "cost $0.047"', wrote ? wrote.text : (await lineOf('Write', writeName) || {}).text);
    const ended = await c.ended(END);
    check(!!ended, 'the turn ends once both calls are allowed', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the call rows with their cost');
    const after = { read: await lineOf('Read', path.basename(READ.file)), edit: await lineOf('Edit', editName), write: await lineOf('Write', writeName), reply: await c.f.evaluate(readReply) };
    check(!!after.read && !/cost/.test(after.read.text), 'the Read\'s line has no cost: its reply never waited on an answer', after.read && after.read.text);
    check(!!after.edit && /cost \$0\.043/.test(after.edit.text) && !!after.write && /cost \$0\.047/.test(after.write.text),
      'once the turn has ended the Edit and the Write keep the cost each was answered at', { edit: after.edit && after.edit.text, write: after.write && after.write.text });
    check(/cost \$0\.049/.test(after.reply || ''), 'the reply\'s line has the turn\'s whole cost, "cost $0.049"', after.reply);
    /* The share of the context shows once the turn's result has given the window. */
    const order = after.edit && after.edit.parts.filter((p) => /\bfig\b/.test(p.cls) && !/fig-sep/.test(p.cls)).map((p) => p.cls.replace(/^fig /, ''));
    check(!!order && order.join(' ') === 'contextShare cost modelName', 'the Edit\'s cost goes between the share of the context and the model', order);

    /* The Edit's line: wrapped between its figures, each one whole, each line from the line's left, nothing past the
       row; the cost drawn as the parts beside it. */
    const checkLine = (where, v, mustWrap) => {
      /* The boxes in lines: a box whose middle is within 4px of a line's is on that line (an inline-block figure and the
         text beside it start at slightly different heights). */
      const boxes = v ? v.parts.flatMap((p) => p.boxes.map((b) => ({ text: p.text, cls: p.cls, left: b.left, right: b.right, mid: (b.top + b.bottom) / 2 }))) : [];
      const lines = [];
      for (const b of boxes.slice().sort((x, y) => x.mid - y.mid)) {
        const line = lines.find((l) => Math.abs(l.mid - b.mid) <= 4);
        if (line) line.boxes.push(b); else lines.push({ mid: b.mid, boxes: [b] });
      }
      const figs = v ? v.parts.filter((p) => /\bfig\b/.test(p.cls) && !/fig-sep/.test(p.cls)) : [];
      const cost = figs.find((p) => /\bcost\b/.test(p.cls));
      /* It wraps where it does not fit the row on one line, and only there: at the narrower width it never fits; at the
         wider one, whether it does depends on the machine's monospace font. */
      const fits = !!v && v.oneLine <= v.width + NEAR;
      check(wrapsRight(v, lines.length, mustWrap),
        `${where}: the Edit's time line ${!v ? 'shows' : fits ? 'fits the row and stays on one line' : 'is wider than the row and wraps'}${mustWrap ? ', as it must at this width' : ''} (${lines.length} lines at this width)`,
        v && { text: v.text, lines: lines.map((l) => l.boxes.sort((x, y) => x.left - y.left).map((b) => b.text).join('')), oneLine: v.oneLine, width: v.width, height: v.height });
      check(figs.length === 3 && figs.every((p) => p.boxes.length === 1), `${where}: each figure stays whole on one line`, figs.map((p) => ({ text: p.text, boxes: p.boxes })));
      const starts = lines.slice(1).map((l) => l.boxes.slice().sort((x, y) => x.left - y.left)[0]);
      check(starts.every((s) => s && Math.abs(s.left) <= NEAR), `${where}: each wrapped line begins at the line's left`, starts);
      /* Each "·" stays at the end of the line before, so no wrapped line begins with one. */
      check(starts.every((s) => s && !/sep/.test(s.cls) && !/^\s*\u00b7/.test(s.text)), `${where}: no wrapped line begins with the "·" between two figures`,
        lines.map((l) => l.boxes.slice().sort((x, y) => x.left - y.left).map((b) => b.text).join('')));
      const right = v ? Math.max(...v.parts.flatMap((p) => p.boxes.map((b) => b.right))) : Infinity;
      check(right <= v.width + NEAR, `${where}: nothing on the line runs past the row's right edge`, { right, width: v && v.width });
      const time = v ? v.parts.find((p) => p.cls.split(' ').includes('time')) : null;
      check(!!cost && !!time && cost.color === time.color && cost.size === time.size && cost.opacity === time.opacity && cost.size === v.stampSize && cost.opacity === v.stampOpacity
        && figs.every((p) => p.color === cost.color && p.size === cost.size && p.opacity === cost.opacity),
        `${where}: the cost is drawn as the time and the parts beside it, in the stamp's size and opacity (--at-stamp-size, --at-stamp-opacity)`,
        cost && { cost: [cost.color, cost.size, cost.opacity], time: time && [time.color, time.size, time.opacity], stamp: [v.stampSize, v.stampOpacity], figs: figs.map((p) => [p.text, p.color, p.size, p.opacity]) });
    };
    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate(tag, label), 20000, 200);
      for (const px of label === 'dark' ? WIDTHS : WIDTHS.slice(0, 1)) {
        const w = await sizeTo(px);
        check(Math.abs(w - px) <= 2, `${label}: the chat's page is about ${px} pixels wide`, w);
        checkLine(`${label}, ${px} wide`, await lineOf('Edit', editName), px === WIDTHS[0]);
        if (label === 'dark' && px === WIDTHS[0]) {
          const across = await c.f.evaluate(dotsAcross, ['Edit', editName]);
          check(!!across && across.full > across.least && !across.dots.length && !across.starts.length,
            `${label}: the Edit's time line narrowed a pixel at a time, from ${across ? across.full : '?'}px to ${across ? across.least : '?'}px, keeps each "·" on the line of the part before it, so that no line of it begins with one`, across);
        }
      }
      await sizeTo(WIDTHS[0]);
      const opts = { features: ['claude-call-cost'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${label} theme, its page about ${WIDTHS[0]} pixels wide on the left. Above "Edit ${editName}" its time line runs over two lines in small monospace: the time, "0s", "ctx 0%", "cost $0.043" and "stand-in-1" in that order, separated by dots; above "Write ${writeName}" the same with "cost $0.047". The "Read ${path.basename(READ.file)}" row's line has no cost, and the reply's line over "${END}" ends in "cost $0.049 · stand-in-1". No figure is cut at the page's right edge or split over two lines, and no wrapped line begins with a dot.` };
      if (label === 'dark') await shot('claude-call-cost-01-dark', opts);
      else if (label === 'light') await shot('claude-call-cost-02-light', opts);
      else await shot('claude-call-cost-03-high-contrast', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLine, dotsAcross, wrapsRight };
