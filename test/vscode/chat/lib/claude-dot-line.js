// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the dot of a Claude Code page's call and answered question sits, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-dot-line.js; chat/media/chat.css), as the
 * Claude Code panel's new look puts a row's dot half a line below the row's top padding, on the middle of the row's
 * first line, in Dark 2026 and Light 2026:
 *   two Read calls one after the other, then an answered question
 *                        each call's row draws no line of times over its name, as the panel's new look draws a call
 *                        (chat.css, the box of `.tool.tl:not(.msg.reply) > .meta` no higher than nothing), so its dot
 *                        is on the middle of its name's line; the answered question keeps its time and figures over
 *                        its name, its dot centred on that time line's first line (the row's first line), above the
 *                        name's line; the line down the three rows 7px clear of each dot's middle on either side
 *   agentTower.chat.timestamps off
 *                        the same, the question's dot on the line of the figures left on its time line
 *   agentTower.chat.turnFigures off too
 *                        the question's time line shows nothing either and each dot is on its row's first line, the
 *                        name's
 *   pages about 346 and 262 pixels wide, the times back on
 *                        the same as the first, where the question's time line wraps onto two lines or more: its dot
 *                        on the middle of the time line's first line (and the time line wrapped on the narrower page)
 * Lengths are allowed half a pixel. The theme and the settings are put back as they were.
 */
const common = require('./t3-replies-common');
const { DOT } = require('../helper/stand-in-turns/claude-dot-line');
const { widthTo } = require('./editor-room');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
const SETTINGS = ['agentTower.chat.timestamps', 'agentTower.chat.turnFigures'];
/* Page widths at which the time line wraps, as in a side bar that narrow. */
const NARROW = [346, 262];

/* The page's theme and settings off, and for each call row and answered question shown: its name, the middle of the
   name's line and of its dot from the row's top, the dot's size, the time line's top and height, the row's line
   height and its top padding, and where the line down the rows stops around the dot. */
function readDots() {
  const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  const rows = [...document.querySelectorAll('#log .tool.tl:not(.subagent), #log .question.settled.tl')]
    .filter((row) => !row.hidden && row.getClientRects().length && row.offsetHeight).map((row) => {
      const box = row.getBoundingClientRect();
      const name = row.querySelector(':scope > .tool-head .tool-name') || row.querySelector(':scope > .perm-title .perm-label');
      const nb = name ? name.getBoundingClientRect() : null;
      const meta = row.querySelector(':scope > .meta');
      const d = getComputedStyle(row, '::before');
      const a = getComputedStyle(row, '::after');
      const dotMid = n(d.top) + n(d.height) / 2;
      const hit = document.elementFromPoint(box.left + n(d.left) + n(d.width) / 2, box.top + dotMid);
      return {
        name: name ? name.textContent.trim() : '', question: row.classList.contains('question'), steps: row.dataset.steps || '',
        nameMid: nb ? nb.top - box.top + nb.height / 2 : null, nameLeft: nb ? nb.left - box.left : null,
        dot: { mid: dotMid, left: n(d.left), width: n(d.width), height: n(d.height), shown: !!hit && hit.closest('.tl') === row },
        stamp: meta ? meta.getBoundingClientRect().height : null, stampText: meta ? meta.innerText.trim() : '',
        metaTop: meta ? meta.getBoundingClientRect().top - box.top : null,
        lh: n(getComputedStyle(row).lineHeight), pad: n(getComputedStyle(row).paddingTop),
        rail: { display: a.display, top: n(a.top), height: n(a.height), rowHeight: box.height,
          stops: (String(a.backgroundImage).match(/-?\d+(?:\.\d+)?px/g) || []).map((x) => parseFloat(x)) },
        low: (() => { const l = meta ? getComputedStyle(meta, '::after') : null; return l ? { display: l.display, position: l.position, top: n(l.top), left: n(l.left), width: n(l.width) } : null; })(),
      };
    });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-light') ? 'light' : 'dark', off: document.body.dataset.off || '', rows };
}


/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const get = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const themeWas = await get('workbench.colorTheme');
  const settingsWere = {};
  for (const k of SETTINGS) settingsWere[k] = await get(k);
  const c = await common.open(t, 'dot-line');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  /* What readDots reads once the page is in theme `tag` with the settings `off` names off and `ready` holds. */
  const settled = async (tag, off, ready) => {
    await c.again();
    const ok = (v) => v.theme === tag && v.off.split(' ').filter(Boolean).sort().join(' ') === off && v.rows.length === DOT.reads.length + 1 && ready(v);
    return await until(async () => { const v = await c.f.evaluate(readDots); return ok(v) ? v : null; }, 20000, 200) || await c.f.evaluate(readDots);
  };
  /* The checks of each row's dot in one state: `what` names the state, `withLine` whether the answered question's time
     line shows. A call's row never draws one, whatever the settings: its box stays, holding the call's times, for the
     line down the rows to be drawn from (chat.css), but is no higher than nothing. */
  const dotsOn = (what, got, withLine) => {
    const names = got.rows.map((r) => r.name);
    check(names.join(',') === ['Read', 'Read', 'Question'].join(','), `${what}: the log shows the two Read calls and the answered question`, got.rows);
    for (const [i, r] of got.rows.entries()) {
      const label = `${what}: the ${r.question ? 'answered question' : `Read call ${i + 1}`}`;
      check(near(r.dot.mid, r.pad + r.lh / 2), `${label}'s dot is half a line below the row's top padding, on the middle of its first line`, { dot: r.dot, pad: r.pad, lh: r.lh, stamp: r.stamp });
      if (!r.question) check(r.stamp !== null && r.stamp <= NEAR && near(r.dot.mid, r.nameMid),
        `${label} draws no line of times over its name and its dot is on the middle of its name's line`, { dot: r.dot, stamp: r.stamp, text: r.stampText, nameMid: r.nameMid, lh: r.lh });
      else if (withLine === true) check(r.stamp > 0 && near(r.metaTop, r.pad) && near(r.dot.mid, r.metaTop + r.lh / 2) && r.dot.mid < r.nameMid - r.lh / 2,
        `${label}'s dot is on the middle of the first line of its time line, which is shown above its name's line`, { dot: r.dot, metaTop: r.metaTop, stamp: r.stamp, text: r.stampText, nameMid: r.nameMid, lh: r.lh });
      else if (withLine === false) check(r.stamp === 0 && near(r.dot.mid, r.nameMid), `${label}'s time line shows nothing and its dot is on the middle of its name's line`, { dot: r.dot, stamp: r.stamp, nameMid: r.nameMid, lh: r.lh });
      check(near(r.dot.width, 7) && near(r.dot.height, 7) && r.dot.left < r.nameLeft && r.dot.shown, `${label}'s dot is a 7px dot left of its name, with nothing over it`, { dot: r.dot, nameLeft: r.nameLeft });
    }
    const [first, mid, last] = got.rows;
    check(!!first && first.steps === 'first' && first.rail.display === 'block' && near(first.rail.top, first.dot.mid + 7),
      `${what}: the line down the rows starts 7px under the first call's dot`, first && { steps: first.steps, rail: first.rail, dot: first.dot });
    /* On the second call in two parts: the row's down to 7px over the dot's middle, the time line's box's from 7px
       under it. */
    check(!!mid && mid.steps === 'mid' && mid.rail.display === 'block' && near(mid.rail.top, 0) && near(mid.rail.height, mid.dot.mid - 7)
      && !!mid.low && mid.low.position === 'absolute' && near(mid.low.top, mid.dot.mid + 7) && near(mid.low.left, 6) && near(mid.low.width, 1),
      `${what}: on the second call it stops 7px over its dot and goes on 7px under it`, mid && { steps: mid.steps, rail: mid.rail, low: mid.low, dot: mid.dot });
    check(!!last && last.steps === 'last' && last.rail.display === 'block' && near(last.rail.top, 0) && near(last.rail.height, last.dot.mid - 7),
      `${what}: it ends 7px over the answered question's dot`, last && { steps: last.steps, rail: last.rail, dot: last.dot });
  };
  try {
    await c.send('[turn:claude-dot-line] Read them, then ask.');
    const asked = await until(() => c.f.evaluate(() => !!document.querySelector('.question.cc-ask:not(.settled)')), 30000, 200);
    check(!!asked, 'the question is asked after the two Read calls', await c.state().catch(() => null));
    await c.f.locator('.question.cc-ask:not(.settled) label.q-option', { hasText: DOT.question.options[0].label }).first().click({ timeout: 10000 }).catch(() => {});
    const submit = c.f.locator('.question.cc-ask:not(.settled) button.q-submit').first();
    if (await submit.count().catch(() => 0)) await submit.click({ timeout: 5000 }).catch(() => {});
    const ended = await c.ended(DOT.done);
    check(!!ended, `the turn ends with "${DOT.done}" once the question is answered`, ended || await c.state().catch(() => null));

    // DL1. The calls' names first, no line of times over them; the answered question's time and figures over its
    // name, its dot on that line's first line, above the name.
    /* Ready once the question's time line is drawn and each call's box holds its times. */
    const written = (v) => v.rows.every((r) => (r.question ? r.stamp > 0 : /\S/.test(r.stampText)));
    for (const [name, tag] of THEMES) {
      await setting('workbench.colorTheme', name);
      for (const k of SETTINGS) await setting(k, undefined);
      const got = await settled(tag, '', written);
      check(got.theme === tag, `${name}: the page is in the theme`, got.theme);
      dotsOn(name, got, true);
      await c.f.evaluate(() => { document.getElementById('log').scrollTop = 0; });
      const opts = { features: ['claude-dot-line'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. Two rows "Read ${DOT.reads[0].file.split('/').pop()}" and "Read ${DOT.reads[1].file.split('/').pop()}" with nothing over their names, then the answered question's row "Question" with its answer ${DOT.question.options[0].label} and over its name a small grey line with the time and the figures. Each Read row's green dot is level with the middle of its name; the question's green dot is level with the grey time line over its name, on the middle of that line, not level with the name under it; the thin line down the left joins the three dots with a gap around each. Not: a grey line of times over a Read row, the question's dot level with its name, a dot between two lines, or the line running through a dot.` };
      if (tag === 'dark') await shot('claude-dot-line-01-dark', opts);
      else await shot('claude-dot-line-02-light', opts);
    }

    // DL2. The times off: the figures stay on the line over the question's name, with its dot on it.
    await setting('workbench.colorTheme', THEMES[0][0]);
    await setting('agentTower.chat.timestamps', false);
    const noTime = await settled('dark', 'timestamps', () => true);
    dotsOn(`${THEMES[0][0]}, the times off`, noTime, undefined);
    /* A setting's change writes each row's figures again; the answered question's are its call's, not the question's. */
    const answered = noTime.rows.find((r) => r.question);
    check(!!answered && /\S/.test(answered.stampText), `${THEMES[0][0]}, the times off: the answered question's row keeps its call's figures`, answered && { text: answered.stampText, stamp: answered.stamp });

    // DL3. The times and the figures off: the time line shows nothing, each dot on its row's first line.
    await setting('agentTower.chat.turnFigures', false);
    const noLine = await settled('dark', 'timestamps turnFigures', (v) => v.rows.every((r) => r.stamp === 0));
    dotsOn(`${THEMES[0][0]}, the times and the figures off`, noLine, false);
    await shot('claude-dot-line-03-no-time-line-dark', { features: ['claude-dot-line'], part: common.EDITOR,
      expect: `A Claude Code conversation in ${THEMES[0][0]} with the times and the figures turned off: the two Read rows and the answered question's row "Question", no grey time line over any of them. Each row's green dot is level with its name; the thin line down the left joins the three dots with a gap around each. Not: a dot over its name, a grey line of times or figures, or the line running through a dot.` });
    common.drewCleanly(check, await c.state().catch(() => null), 'the rows and their dots');

    // DL4. With the times back on, on narrow pages: the question's time line wraps and its dot stays centred on its
    // first line; each call's dot stays on its name's line.
    for (const k of SETTINGS) await setting(k, undefined);
    for (const px of NARROW) {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      check(Math.abs(sized.width - px) <= 2, `the chat's page is about ${px} pixels wide`, sized);
      const narrow = await settled('dark', '', written);
      dotsOn(`${THEMES[0][0]}, ${px}px`, narrow, true);
      const wrapped = narrow.rows.filter((r) => r.stamp > r.lh * 1.5).length;
      console.log(`  note  claude-dot-line ${px}px: ${JSON.stringify(narrow.rows.map((r) => ({ name: r.name, dot: r.dot.mid, metaTop: r.metaTop, stamp: r.stamp, lh: r.lh, nameMid: r.nameMid })))}`);
      if (px === NARROW[NARROW.length - 1]) {
        check(wrapped > 0, `${THEMES[0][0]}, ${px}px: a time line wraps onto two lines or more`, narrow.rows.map((r) => ({ stamp: r.stamp, lh: r.lh, text: r.stampText })));
        await shot('claude-dot-line-04-narrow-dark', { features: ['claude-dot-line'], part: common.EDITOR,
          expect: `A Claude Code conversation in ${THEMES[0][0]}, its page about ${px} pixels wide: the two Read rows, nothing over their names and each green dot level with its name, and the answered question's row with a grey time line over its name that wraps onto two lines. The question's green dot is level with the first of those grey lines, not with the second and not with the name. Not: a grey line over a Read row, the question's dot level with the second grey line or between the lines.` });
      }
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await setting('workbench.colorTheme', themeWas === undefined ? null : themeWas).catch(() => {});
    for (const k of SETTINGS) await setting(k, settingsWere[k]).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readDots };
