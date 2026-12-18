// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's log bar where the system's scroll bars float over the page (macOS's default) and where they take
 * room, as the Claude Code panel's new look has it (media/claude-standing-bars.js, media/claude-standing-bars.css), for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js), in Dark Modern.
 *
 * The body has data-standing-bars exactly when a block like the page's probe, made in the step, loses some of its width
 * to a thin bar. Where the bars take room (as on Linux and Windows) the log keeps a lane it draws its own bar in, thin
 * beside the log's words, and the list of files' bar reaches further in; with the body's attribute taken away, as
 * macOS's floating bars leave it, the log has the system's thin bar in the slider colour over no track in place of the
 * drawn one, the room the rail and an open request allow for (--sb) follows the log's own lane, which is the system's
 * thin bar's as the step's block measures it, the column's left margin stays the same and its right one counts that
 * lane, and the list of files' bar reaches no further in. Where the bars float (as on macOS) the log keeps no lane and
 * --sb is 0px, and the attribute put on gives back the drawn lane. Then the probe's bar is made to float and to take
 * room again, as a
 * system whose setting changes makes it: the body's attribute follows each change in the frame after it, and the page
 * reports no ResizeObserver loop, the log's bar changing outside the observer's callback. The body's attribute is put
 * back as it was.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const C = require('./claude-scrollbar-colors');
const SP = require('./screen-px');

const ATTR = 'data-standing-bars';
const ZOOM = '#floating-bars-zoom';
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: whether a block like the probe loses width to a thin bar, and the body's attribute. */
function probe() {
  const d = document.createElement('div');
  d.style.cssText = 'position:absolute;top:0;width:50px;height:0;overflow-y:scroll;scrollbar-width:thin;visibility:hidden';
  d.appendChild(document.createElement('div'));
  document.body.append(d);
  const standing = d.clientWidth < d.offsetWidth;
  const thin = d.offsetWidth - d.clientWidth;
  d.remove();
  return { standing, thin, attr: document.body.hasAttribute('data-standing-bars'), probes: [...document.body.children].filter((e) => e.style && /scrollbar-width: thin/.test(e.style.cssText)).length };
}
/* In the page: the body's attribute set or taken away, then the log's bar, --sb and the column's margins once two
   frames are drawn; the slider colour at rest as the page resolves it, for the comparison with the log's. */
function bars(set) {
  if (set === true) document.body.setAttribute('data-standing-bars', '');
  if (set === false) document.body.removeAttribute('data-standing-bars');
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const log = document.getElementById('log');
    const c = getComputedStyle(log);
    const at = document.createElement('div');
    at.style.color = 'var(--vscode-scrollbarSlider-background)';
    document.body.append(at);
    const slider = getComputedStyle(at).color;
    at.remove();
    const rows = [...log.children].filter((e) => e.offsetWidth && e.id !== 'status' && e.id !== 'queued');
    const r = log.getBoundingClientRect();
    const first = rows.length ? rows[0].getBoundingClientRect() : null;
    const menu = document.getElementById('menu');
    done({
      attr: document.body.hasAttribute('data-standing-bars'), lane: log.offsetWidth - log.clientWidth, font: parseFloat(c.fontSize),
      sb: getComputedStyle(document.body).getPropertyValue('--sb').trim(), width: c.scrollbarWidth, color: c.scrollbarColor, slider,
      margins: first ? { left: first.left - r.left, right: r.right - first.right } : null,
      reach: menu ? getComputedStyle(menu).getPropertyValue('--bar-reach').trim() : null,
    });
  })));
}
/* In the page: the probe's bar made to float (scrollbar-width none) and, three frames on, to be thin again; whether the
   body had the attribute before, three frames after each change, and the errors the page reported meanwhile. */
function flipProbe() {
  const probe = [...document.body.children].find((e) => e.style && /scrollbar-width: thin/.test(e.style.cssText));
  if (!probe) return Promise.resolve(null);
  const errors = [];
  const seen = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', seen);
  const frames = (n) => new Promise((done) => { const next = () => { if (--n > 0) requestAnimationFrame(next); else done(); }; requestAnimationFrame(next); });
  const has = () => document.body.hasAttribute('data-standing-bars');
  const was = has();
  probe.style.scrollbarWidth = 'none';
  return frames(3).then(() => {
    const floated = has();
    probe.style.scrollbarWidth = 'thin';
    return frames(3).then(() => { window.removeEventListener('error', seen); return { was, floated, back: has(), errors }; });
  });
}
/* In the page: the list of files shown for the reach of its bar (a menu of kind "at"), or put back. */
function filesMenu(on) {
  const m = document.getElementById('menu');
  if (!m) return false;
  if (on) { m.dataset.wasKind = m.dataset.kind || ''; m.dataset.kind = 'at'; } else if ('wasKind' in m.dataset) { if (m.dataset.wasKind) m.dataset.kind = m.dataset.wasKind; else delete m.dataset.kind; delete m.dataset.wasKind; }
  return true;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [key, value]);
  const log = path.join(root, 'claude-floating-bars.jsonl');
  let id = '';
  let f = null;
  let attrWas = null;
  try {
    PX = await SP.screenPx(page);
    await k.standIn('Stand-in floating bars', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await setting('workbench.colorTheme', 'Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    const p = await f.evaluate(probe);
    attrWas = p.attr;
    check(p.attr === p.standing && p.probes === 1, `the page sets ${ATTR} on its body exactly where a thin bar takes room (here it ${p.standing ? 'does' : 'does not'}), as the panel's probe does, with one probe of its own`, p);

    const long = await f.evaluate(C.longLog, true);
    await f.evaluate(filesMenu, true);
    check(!!long, 'the log is made to run past its height');
    /* The log's own lane and --sb once they agree, after the attribute is set or taken away. */
    const settledBars = (set) => until(async () => { const b = await f.evaluate(bars, set); return b && b.sb === `${b.lane}px` ? b : null; }, 15000, 200);

    const standing = await settledBars(true);
    /* The log's own lane for the bar it draws, thin beside its words: a third of their size to one and a half; --sb the
       same. */
    const ownLane = (b) => !!b && b.lane >= b.font / 3 && b.lane <= b.font * 1.5 && b.sb === `${b.lane}px`;
    /* The list of files' bar reaching further in than none, and by less than the log's words' size. */
    const reaches = (b) => !!b && parseFloat(b.reach) > 0 && parseFloat(b.reach) <= b.font;
    check(ownLane(standing) && standing.width === 'auto' && reaches(standing),
      `where the bars take room the log keeps a lane of its own for the bar it draws (--sb the same) and the list of files' bar reaches further in`, standing);
    const floating = await settledBars(false);
    const thinColor = floating && floating.color.startsWith(floating.slider) && /(rgba\(0, 0, 0, 0\)|transparent)$/.test(floating.color);
    check(!!floating && floating.width === 'thin' && thinColor,
      'without the attribute, as macOS leaves it where the bars float, the log has the system\'s thin bar in the slider colour at rest over no track', floating);
    check(!!floating && floating.lane === p.thin && floating.sb === `${p.thin}px`,
      `without it the log's lane is the system's thin bar's (${p.thin}px here, 0px where the bars float) and the room the rail and an open request allow for (--sb) is that lane`, { floating, thin: p.thin });
    check(!!floating && floating.reach === '0px', 'without it the list of files\' bar reaches no further in, as the panel\'s', floating && floating.reach);
    /* The column's right margin, its padding and the lane, is its left one or the rail's 35px beside the lane where that
       is more (claude-row-look.css). */
    const rightOf = (b) => Math.max(b.margins.left, 35 + b.lane);
    check(!!floating && !!standing && !!floating.margins && !!standing.margins && near(floating.margins.left, standing.margins.left)
      && near(standing.margins.right, rightOf(standing)) && near(floating.margins.right, rightOf(floating)),
      'the column\'s left margin is the same with the thin bar as with the drawn one, and its right margin counts the bar\'s own lane in it', { standing: standing && standing.margins, floating: floating && floating.margins });
    const outer = await f.locator('#log').first().boundingBox();
    if (outer) {
      await page.evaluate(([sel, box]) => {
        const z = document.createElement('div'); z.id = sel.slice(1);
        z.style.cssText = `position: fixed; pointer-events: none; z-index: 100000; background: transparent; left: ${box.x + box.width - 120}px; top: ${box.y}px; width: 120px; height: 160px;`;
        document.body.append(z); return true;
      }, [ZOOM, { x: outer.x, y: outer.y, width: outer.width }]);
      await shot('claude-floating-bars-01-thin', { features: ['claude-floating-bars'], part: ZOOM,
        expect: 'A close-up of the top right corner of a long Claude Code conversation in Dark Modern, with the page told that the system\'s scroll bars float. At the right edge the system\'s own thin scroll bar (on macOS, nothing until the page is scrolled), in grey over the page with no darker track. Not the page\'s own wider rounded thumb set in from the edge.' });
      await page.evaluate((sel) => { const z = document.querySelector(sel); if (z) z.remove(); return true; }, ZOOM);
    }
    const back = await settledBars(true);
    check(ownLane(back), 'with the attribute back the log has its own lane again', back);
    /* The attribute as the probe reads it, as the page had it, before the probe's bar changes. */
    await f.evaluate(bars, attrWas);
    const flip = await f.evaluate(flipProbe);
    check(!!flip && !flip.floated && flip.back === flip.was,
      'the probe\'s bar made to float and to take room again, the body\'s attribute follows each change in the frame after it', flip);
    check(!!flip && !flip.errors.length, 'and the page reports no ResizeObserver loop meanwhile', flip);
  } finally {
    await page.evaluate((sel) => { const z = document.querySelector(sel); if (z) z.remove(); return true; }, ZOOM).catch(() => {});
    if (f) {
      await f.evaluate(filesMenu, false).catch(() => {});
      await f.evaluate(C.longLog, false).catch(() => {});
      if (attrWas !== null) await f.evaluate(bars, attrWas).catch(() => {});
    }
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await setting('workbench.colorTheme', themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run };
