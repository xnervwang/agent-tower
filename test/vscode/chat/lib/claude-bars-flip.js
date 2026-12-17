// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page whose system scroll bars change between floating over the page and taking room, as macOS's can
 * while the page is open, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/claude-stand-in.js), in Dark Modern. The page's probe (media/claude-standing-bars.js) is made to lose no width
 * to its bar (scrollbar-width: none), then 13px of it (a bar of its own drawn with ::-webkit-scrollbar, which takes room
 * on every system), then none again, then given back what it had. After each change the body has data-standing-bars
 * exactly while the probe loses width to its bar, the log's lane follows it (10px with it, the system's thin bar
 * without it, as a block with a thin bar on the same page measures that), and the page reports no "ResizeObserver loop
 * completed with undelivered notifications": the attribute changes the log's size, and set while the probe's observer
 * delivers, it left the log's own observers for the frame after with that error. Each change is followed by waiting for
 * the attribute and then two frames; lengths within half a pixel, or a screen pixel in a zoomed-out window, where the
 * 10px lane is drawn as whole screen pixels (lib/screen-px.js). The probe, the theme and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');

const ATTR = 'data-standing-bars';
const MARK = 'data-bars-flip';
const STYLE = 'bars-flip-style';
/* The width of the probe's own bar while it is drawn with ::-webkit-scrollbar: neither the 10px lane the log draws its
   bar in nor a system's thin bar, so that the change is one on every system. */
const OWN_BAR = 13;
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the probe changed as `how` says ('none', 'own', 'back', or '' for no change), then, once two frames are
   drawn, whether the page has the probe, how much width the probe loses to its bar, the body's attribute, the log's
   lane, the lane of a block with a thin bar, and the ResizeObserver loop errors the page has recorded. */
function barsNow([how, ownBar, attr, mark, styleId]) {
  const probe = [...document.body.children].find((e) => e.style && e.style.width === '50px' && e.style.height === '0px' && /scrollbar-width/.test(e.style.cssText));
  if (probe && how) {
    if (!probe.hasAttribute('data-bars-flip-was')) probe.setAttribute('data-bars-flip-was', probe.style.cssText);
    if (how === 'none') probe.style.scrollbarWidth = 'none';
    if (how === 'own') {
      if (!document.getElementById(styleId)) {
        const s = document.createElement('style');
        s.id = styleId;
        s.textContent = `[${mark}]::-webkit-scrollbar { width: ${ownBar}px; } [${mark}]::-webkit-scrollbar-thumb { background: transparent; }`;
        document.head.append(s);
      }
      probe.setAttribute(mark, '');
      /* ::-webkit-scrollbar is drawn only while neither standard property is set, inherited ones included. */
      probe.style.scrollbarWidth = 'auto';
      probe.style.scrollbarColor = 'auto';
    }
    if (how === 'back') {
      probe.style.cssText = probe.getAttribute('data-bars-flip-was');
      probe.removeAttribute('data-bars-flip-was');
      probe.removeAttribute(mark);
      const s = document.getElementById(styleId);
      if (s) s.remove();
    }
  }
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const log = document.getElementById('log');
    const block = document.createElement('div');
    block.style.cssText = 'position:absolute;top:0;width:50px;height:0;overflow-y:scroll;scrollbar-width:thin;visibility:hidden';
    block.appendChild(document.createElement('div'));
    document.body.append(block);
    const thin = block.offsetWidth - block.clientWidth;
    block.remove();
    done({
      probe: !!probe, loses: probe ? probe.offsetWidth - probe.clientWidth : null, attr: document.body.hasAttribute(attr),
      lane: log.offsetWidth - log.clientWidth, thin,
      loops: (window.__t3Errors || []).filter((e) => /ResizeObserver loop/.test(e)),
    });
  })));
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  await theme('Default Dark Modern');
  const c = await common.open(t, 'bars-flip');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  let changed = false;
  try {
    await until(async () => (await c.f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const now = (how = '') => c.f.evaluate(barsNow, [how, OWN_BAR, ATTR, MARK, STYLE]);
    const was = await now();
    if (!check(was.probe, 'the page has its probe of the system\'s scroll bars, a hidden block 50px wide', was)) return;
    check(was.attr === was.loses > 0, `at the start the body has ${ATTR} exactly while the probe loses width to its bar`, was);
    /* Changes the probe as `how` says and waits for the body's attribute to be `attr`: the page then. */
    const flip = async (how, attr) => {
      changed = true;
      const first = await now(how);
      return first.attr === attr ? first : (await until(async () => { const x = await now(); return x.attr === attr ? x : null; }, 5000, 50)) || now();
    };
    const each = async (how, attr, what) => {
      const x = await flip(how, attr);
      check(x.attr === attr && (attr ? x.loses > 0 : x.loses === 0), `${what}: the body ${attr ? 'has' : 'has no'} ${ATTR}`, x);
      check(attr ? near(x.lane, SP.edge(10, PX)) : near(x.lane, x.thin), `${what}: the log's lane ${attr ? 'is its own 10px' : 'is the system\'s thin bar\'s'}`, { lane: x.lane, thin: x.thin, attr: x.attr });
      check(!x.loops.length, `${what}: the page reports no ResizeObserver loop error`, x.loops);
      return x;
    };
    await each('none', false, 'the probe\'s bar taking no room');
    await each('own', true, `the probe's bar taking ${OWN_BAR}px`);
    await each('none', false, 'the probe\'s bar taking no room again');
    const back = await each('back', was.attr, 'the probe as it was');
    changed = false;
    check(back.loses === was.loses, 'the probe loses as much width to its bar as at the start', { was: was.loses, now: back.loses });
    await shot('claude-bars-flip-01-dark', { features: ['claude-bars-flip'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern on its empty page: Claude\'s mark and the hint in the middle, the message box at the foot, and the log\'s right edge as on any other Claude Code page. Not: a notice that something went wrong, a second scroll bar along the log\'s right side, or the page shifted sideways.' });
    const end = await c.state();
    common.drewCleanly(check, end, 'the page whose scroll bars changed');
  } finally {
    if (changed) await c.f.evaluate(barsNow, ['back', OWN_BAR, ATTR, MARK, STYLE]).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, barsNow };
