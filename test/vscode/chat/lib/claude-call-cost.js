// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cost on the time line of a Claude Code page's Edit and Write rows, for test/vscode/chat/run.js, on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-call-cost.js and the profile of the same name,
 * which runs on Amazon Bedrock and answers get_usage), as Claude Code Plus writes it on the line over each call: the
 * conversation's cost so far while the call's reply is the newest (src/engines/claude/conversation.js readCost(),
 * chat/src/ui/view-model.js newestCalls()):
 *   the Edit that waits      its line has no cost: no answer has asked for the count yet
 *   the Edit answered        "cost $0.043", the count once it is allowed, between the share of the context and the model
 *   the Write answered       "cost $0.047", the count once it is allowed; the Edit's stays
 *   the Read                 no cost: its reply never waited on an answer
 *   the reply                "cost $0.049", the turn's result
 * and, with the page 346 and 393 pixels wide, the Edit's line wrapped between its figures with each figure whole, no
 * line beginning with a "·" and nothing past the row's right edge, the cost in the same ink and size as the figures
 * beside it and the time (--faint, --small), in a dark, a light and a high contrast theme.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { READ, EDIT, WRITE, END } = require('../helper/stand-in-turns/claude-call-cost');

const WIDTHS = Object.freeze([346, 393]);
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;
const ALLOW = '#log .permission:not(.settled) button[data-decision="allowOnce"]';
const PROFILE = 'claude-call-cost';

/* The time line of the last call row named `tool` whose summary is `name`: its text, each part with its boxes, the
   row's box, and the colour the page's figure ink resolves to. */
function readLine(tool, name) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((r) => {
    const h = r.querySelector(':scope > .tool-head');
    return h && (h.querySelector('.tool-name') || {}).textContent === tool && (h.querySelector('.tool-summary') || {}).textContent === name;
  });
  const row = rows[rows.length - 1];
  const meta = row && row.querySelector(':scope > .meta');
  if (!meta) return null;
  const mb = meta.getBoundingClientRect();
  const parts = [...meta.querySelectorAll(':scope > .time, :scope > .elapsed, :scope > .call-figures > span')].map((e) => ({
    cls: e.className, text: e.textContent, color: getComputedStyle(e).color, size: getComputedStyle(e).fontSize,
    boxes: [...e.getClientRects()].filter((b) => b.width > 0).map((b) => ({ left: r2(b.left - mb.left), right: r2(b.right - mb.left), top: r2(b.top - mb.top), bottom: r2(b.bottom - mb.top) })),
  }));
  return { text: meta.textContent.replace(/\s+/g, ' ').trim(), width: r2(mb.width), height: r2(mb.height), waiting: row.classList.contains('waiting'), parts,
    faint: colour('var(--faint)'),
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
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
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
    const sizeTo = async (px) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        const was = await frameWidth();
        await layout(share);
        /* Laid out once the frame has its new width and the page inside it has taken it. */
        w = await until(async () => {
          await c.again(5000);
          const fw = await frameWidth();
          const iw = c.f ? await c.f.evaluate(() => innerWidth) : 0;
          return fw && iw === fw && (fw !== was || Math.abs(fw - px) <= 1) ? iw : null;
        }, 15000, 100) || (c.f ? await c.f.evaluate(() => innerWidth) : 0);
        if (!w || Math.abs(w - px) <= 1) break;
        share = Math.min(0.8, Math.max(0.15, share * px / w));
      }
      return w;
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
    check(!!order && order.join(' ') === 'contextShare cost modelName', 'the Edit\'s cost goes between the share of the context and the model, as Claude Code Plus writes them', order);

    /* The Edit's line: wrapped between its figures, each one whole, no line beginning with a "·", nothing past the
       row; the cost in the figures' ink and size. */
    const checkLine = (where, v) => {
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
      check(!!v && lines.length >= 2, `${where}: the Edit's time line wraps onto ${lines.length} lines, as Claude Code Plus wraps it at this width`,
        v && { text: v.text, lines: lines.map((l) => l.boxes.sort((x, y) => x.left - y.left).map((b) => b.text).join('')), height: v.height });
      check(figs.length === 3 && figs.every((p) => p.boxes.length === 1), `${where}: each figure stays whole on one line`, figs.map((p) => ({ text: p.text, boxes: p.boxes })));
      const starts = lines.slice(1).map((l) => l.boxes.slice().sort((x, y) => x.left - y.left)[0]);
      check(starts.every((s) => s && !/fig-sep|dur-sep/.test(s.cls) && Math.abs(s.left) <= NEAR), `${where}: each wrapped line begins at the line's left with a figure, not with a "·"`, starts);
      const right = v ? Math.max(...v.parts.flatMap((p) => p.boxes.map((b) => b.right))) : Infinity;
      check(right <= v.width + NEAR, `${where}: nothing on the line runs past the row's right edge`, { right, width: v && v.width });
      const time = v ? v.parts.find((p) => p.cls === 'time') : null;
      check(!!cost && !!time && cost.color === v.faint && cost.color === time.color && cost.size === time.size && figs.every((p) => p.color === cost.color && p.size === cost.size),
        `${where}: the cost is in the figures' ink (--faint) and the time's small size, as the parts beside it`, cost && { cost: [cost.color, cost.size], faint: v.faint, time: time && [time.color, time.size], figs: figs.map((p) => [p.text, p.color, p.size]) });
    };
    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate(tag, label), 20000, 200);
      for (const px of label === 'dark' ? WIDTHS : WIDTHS.slice(0, 1)) {
        const w = await sizeTo(px);
        check(Math.abs(w - px) <= 2, `${label}: the chat's page is about ${px} pixels wide`, w);
        checkLine(`${label}, ${px} wide`, await lineOf('Edit', editName));
      }
      await sizeTo(WIDTHS[0]);
      const opts = { features: ['claude-call-cost'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${label} theme, its page about ${WIDTHS[0]} pixels wide on the left. Above "Edit ${editName}" its time line runs over two lines in small grey monospace: the time and "· ctx 0% ·" on the first, and the second beginning with "cost $0.043" and then "· stand-in-1"; above "Write ${writeName}" the same with "cost $0.047". The "Read ${path.basename(READ.file)}" row's line has no cost, and the reply's line under "${END}" ends in "cost $0.049 · stand-in-1". No line starts with a "·" and no figure is cut at the page's right edge.` };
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

module.exports = { run, readLine };
