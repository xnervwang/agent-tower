// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which parts of Agent Tower's plan bar open a hover list on a chat page, for lib/narrow-menus.js, which runs it on a
 * Claude Code, an OpenCode and a Codex page once each has its chat as wide as the editor. With lib/menu-over-bar.js's
 * summary on the page (four bubbles, "1 to decide" and a lead's label), the list of every open row opens from the list
 * icon and from the word Plan, and from no other place on the bar: not the space between the parts, not the arrow and
 * not the bar's edge above a bubble. When the pointer moves from that list onto the space between the parts, the list
 * goes; when it moves on onto a bubble, that bubble's list shows. A bar narrowed below 400 pixels keeps only the list
 * icon in its Plan part, and the list opens from it. The bar stays the only part that takes the keyboard focus. The
 * bar is removed at the end.
 */
const OB = require('./menu-over-bar');

const BAR = '[data-agent-tower-plan-bar]';
const LIST = '[data-agent-tower-plan-bar-list]';
/* The plan bar's HOVER_MS (350) and a margin: a list that has not opened by then is not going to. */
const QUIET_MS = 800;
/* The header text of the list of every open row, for lib/menu-over-bar.js's summary. */
const ALL_ROWS = '5 rows not done';

/* One picture for each page, of the list opened from the word Plan. */
const PICTURES = {
  claude: (shot, o) => shot('pbh-claude-plan-list', o),
  opencode: (shot, o) => shot('pbh-opencode-plan-list', o),
  codex: (shot, o) => shot('pbh-codex-plan-list', o),
};

/* The middle of the space between the bar's parts, in the page's coordinates, or null when there is none to speak of.
   The space's own element is empty and has no height, so the pointer is put on the bar at that point, halfway down. */
async function roomPoint(f) {
  const box = await f.locator(BAR).first().boundingBox().catch(() => null);
  const r = await f.evaluate((sel) => {
    const b = document.querySelector(sel), g = b && b.querySelector('.apb-gap');
    if (!g) return null;
    const br = b.getBoundingClientRect(), gr = g.getBoundingClientRect();
    return { at: (gr.left + gr.width / 2 - br.left) / br.width, width: gr.width };
  }, BAR).catch(() => null);
  return box && r && r.width >= 4 ? { x: box.x + r.at * box.width, y: box.y + box.height / 2 } : null;
}

/* t: { page, check, shot, until, sleep, part }; p: { key, name, f } with the page's frame. */
async function run(t, p) {
  const { page, check, shot, until, sleep, part } = t;
  const f = p.f;
  const bar = await OB.show(f, until);
  if (!check(!!bar, `the ${p.name} page draws the plan bar for the hover checks`, bar)) return;
  const head = () => f.evaluate((sel) => { const h = document.querySelector(`${sel} .apb-head`); return h ? h.textContent : null; }, LIST).catch(() => null);
  const gone = () => until(async () => ((await head()) === null ? true : null), 3000, 100);
  const shape = () => f.evaluate((sel) => {
    const b = document.querySelector(sel), front = b && b.querySelector('.apb-plan');
    return b ? { compact: b.getAttribute('data-compact'), first: !!front && b.firstElementChild === front, front: front ? [...front.children].map((c) => c.className) : null,
      key: front ? front.getAttribute('data-key') : null, role: b.getAttribute('role'), tab: b.tabIndex, frontTab: front ? front.getAttribute('tabindex') : null } : null;
  }, BAR).catch(() => null);
  /* Puts the pointer on the space between the parts; false when the bar has no such space. */
  const toRoom = async () => { const r = await roomPoint(f); if (r) await page.mouse.move(r.x, r.y); return !!r; };
  /* Hovers `sel` in the bar ('room' for the room between its parts), or with `above` the bar's edge just above it, and
     says whether a list opened there. */
  const quietAt = async (sel, above) => {
    if (sel === 'room') {
      if (!(await toRoom())) return 'no room';
      await sleep(QUIET_MS);
      return (await head()) || '';
    }
    const at = f.locator(`${BAR} ${sel}`).first();
    if (!(await at.count().catch(() => 0))) return 'missing';
    if (above) {
      const b = await f.locator(BAR).boundingBox().catch(() => null), x = await at.boundingBox().catch(() => null);
      if (!b || !x) return 'no box';
      await page.mouse.move(x.x + x.width / 2, b.y + 2);
    } else {
      const ok = await at.hover({ timeout: 5000 }).then(() => true, () => false);
      if (!ok) return 'not hoverable';
    }
    await sleep(QUIET_MS);
    return (await head()) || '';
  };
  const opens = async (sel, want) => {
    await f.hover(`${BAR} ${sel}`, { timeout: 5000 }).catch(() => {});
    return until(async () => { const h = await head(); return h === want ? h : null; }, 5000, 100);
  };
  try {
    await f.hover('#input').catch(() => {});
    await gone();
    const wide = await shape();
    check(!!wide && wide.compact === '0' && wide.first && JSON.stringify(wide.front) === JSON.stringify(['apb-icon', 'apb-name']) && wide.key === '',
      `on the ${p.name} page the list icon and Plan are one part at the bar's start`, wide);
    check(!!wide && wide.role === 'button' && wide.tab === 0 && wide.frontTab === null, `the ${p.name} page's bar is still the only part that takes the keyboard focus`, wide);
    const off = { gap: await quietAt('room'), arrow: await quietAt('.apb-chev'), edge: await quietAt('.apb-b[data-state="doing"]', true) };
    check(off.gap === '' && off.arrow === '' && off.edge === '',
      `on the ${p.name} page no list opens over the space between the bar's parts, its arrow or its edge above a bubble`, off);
    const onWord = await opens('.apb-plan .apb-name', ALL_ROWS);
    check(onWord === ALL_ROWS, `on the ${p.name} page the word Plan opens the list of every open row`, onWord);
    await PICTURES[p.key](shot, { features: ['plan-bar-hover-parts'], part,
      expect: `A ${p.name} conversation with Agent Tower's plan bar over its message box, the pointer on the word Plan at the bar's left end. A small framed list stands just above the bar at its left edge: "1 List the files", then "5 rows not done", then five rows each with its state's icon: 1 List the files (blue triangle), 2 Wait for the build (grey clock), 3 Which month to default to (amber speech bubble), 4 Colours (amber question mark), 5 Docs (purple ring). The bar's outline is in the focus colour while the pointer is on it.` });
    const left = (await toRoom()) && await gone();
    const bubble = await opens('.apb-b[data-state="doing"]', '1 doing');
    const onIcon = await opens('.apb-plan .apb-icon', ALL_ROWS);
    check(!!left && bubble === '1 doing' && onIcon === ALL_ROWS,
      `on the ${p.name} page that list closes once the pointer moves off Plan onto the space between the parts, a bubble then shows its own list, and the list icon opens the list of every open row again`,
      { left, bubble, onIcon });
    await f.hover('#input').catch(() => {});
    await gone();

    await f.evaluate((sel) => { document.querySelector(sel).style.maxWidth = '340px'; }, BAR);
    const small = await until(async () => { const s = await shape(); return s && s.compact === '1' ? s : null; }, 10000);
    check(!!small && JSON.stringify(small.front) === JSON.stringify(['apb-icon']), `narrowed below 400 pixels, the ${p.name} page's bar keeps only the list icon in its Plan part`, small);
    const edge = await quietAt('.apb-b[data-state="waiting"]', true);
    const onSmall = await opens('.apb-plan', ALL_ROWS);
    check(edge === '' && onSmall === ALL_ROWS, `on the ${p.name} page the list icon alone opens the list of every open row, while the bar's edge above a bubble opens none`, { edge, onSmall });
  } finally {
    await f.hover('#input').catch(() => {});
    await f.evaluate((sel) => { const b = document.querySelector(sel); if (b) b.style.maxWidth = ''; }, BAR).catch(() => {});
    check(!!(await OB.hide(f, until)), `the plan bar is removed from the ${p.name} page after the hover checks`);
  }
}

module.exports = { run, roomPoint, PICTURES };
