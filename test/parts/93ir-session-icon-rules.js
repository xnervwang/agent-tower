// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a row's icon and stripe say. A supervisor's icon is the state's square or frame in its agent's colour with a
 * crown filled in bright gold in place of the letter, nothing round it in another colour (chat/src/host/logo.js
 * TAB_STEWARD). A row's icon is filled exactly while its conversation's program runs, whether or not a tab shows it
 * (src/session-rules.js programRuns): its source says so for one open here (`alive`), held by another window or program,
 * a turn runs, or run by its agent with no tab open, also once the list counts it closed because the agent keeps it
 * idle; one whose tab is open with its program stopped is framed. Its stripe is drawn only where a tab of it is open: solid
 * for this window, an outline for another place (src/page/session-row.js barOf). Where the rows go in their sections
 * is left as it was: it still reads the row's place (stripeOf, layerOf), which tells the background and closed rows
 * apart though neither has a stripe drawn.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = async ({ eq, root }) => {
  const logo = require(path.join(root, 'chat', 'src', 'host', 'logo.js'));
  const R = require(path.join(root, 'src', 'session-rules.js'));
  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));

  /* ── A supervisor's icon ── */
  {
    const blocks = logo.towerBlocks(path.join(root, 'chat'));
    const colour = { claude: blocks.top.fill, codex: blocks.left.fill, opencode: blocks.right.fill, antigravity: logo.TAB_BLOCKS.antigravity.colour };
    const letter = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
    const bad = [];
    for (const engine of Object.keys(colour)) {
      const drawn = logo.tabDrawings(path.join(root, 'chat'), engine);
      for (const state of logo.ICON_STATES) {
        const look = logo.TAB_LOOK[state];
        for (const theme of logo.THEMES) {
          const svg = drawn[logo.stewardOf(state)][theme];
          const rects = [...svg.matchAll(/<rect [^>]*\/>/g)].map((m) => m[0]);
          const paths = [...svg.matchAll(/<path [^>]*\/>/g)].map((m) => m[0]);
          const colours = [...new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase()))].sort();
          const want = [colour[engine], logo.TAB_STEWARD.gold, ...(look.dot ? [logo.DOTS[look.dot], '#000000'] : [])].map((c) => c.toUpperCase()).sort();
          const said = `${engine} ${logo.stewardOf(state)} ${theme}`;
          if (rects.length !== 1) bad.push([said, 'one rect, the square or the frame', rects.length]);
          else if (look.solid ? !rects[0].includes(`fill="${colour[engine]}"`) : !(rects[0].includes('fill="none"') && rects[0].includes(`stroke="${colour[engine]}"`))) bad.push([said, look.solid ? 'filled' : 'framed', rects[0]]);
          if (paths.length !== 1 || !paths[0].includes(`d="${logo.TAB_STEWARD.crown}"`) || !paths[0].includes('fill="#FFD84A"')
            || [...paths[0].matchAll(/stroke="([^"]+)"/g)].some((m) => m[1] !== '#FFD84A')) bad.push([said, 'the crown alone, filled and edged in #FFD84A', paths]);
          if (svg.includes(logo.LETTERS[letter[engine]])) bad.push([said, 'no letter', letter[engine]]);
          if (JSON.stringify(colours) !== JSON.stringify(want)) bad.push([said, 'colours', colours, want]);
          if (/<circle/.test(svg) !== !!look.dot) bad.push([said, 'dot', look.dot]);
        }
      }
    }
    eq(bad, [], "a supervisor's icon of every state, for each agent and theme: its square filled or framed in its agent's colour as the state's, a crown in #FFD84A in place of the letter with no other colour round it, no gold frame, and the state's dot");
    eq([logo.TAB_STEWARD.gold, /FFC83D/i.test(JSON.stringify(logo.tabDrawings(path.join(root, 'chat'), 'codex')))], ['#FFD84A', false], 'the old darker gold is gone');
    /* The crown, with its stroke, lies inside a frame's line and clear of the square's corners. */
    const { x, y, scale, join } = logo.TAB_STEWARD;
    const pts = logo.TAB_STEWARD.crown.match(/-?\d+(\.\d+)?/g).map(Number);
    const xs = pts.filter((_, i) => i % 2 === 0).map((v) => x + v * scale), ys = pts.filter((_, i) => i % 2 === 1).map((v) => y + v * scale);
    const reach = (join / 2) * scale;
    eq([Math.min(...xs) - reach >= 2.2 + 1, Math.max(...xs) + reach <= 24 - 2.2 - 1, Math.min(...ys) - reach >= 2.2 + 1, Math.max(...ys) + reach <= 24 - 2.2 - 1,
      Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - 12) < 0.01, Math.max(...xs) - Math.min(...xs) + 2 * reach >= 15],
    [true, true, true, true, true, true], 'the crown is centred across the icon, at least 15 units wide, and a unit clear of a frame\'s line all round');
  }

  /* ── A row's icon: filled while its program runs, whether or not a tab shows it ── */
  {
    const combos = [];
    for (const here of [false, true]) for (const alive of [undefined, true, false]) for (const live of [false, true]) for (const activity of ['stopped', 'working'])
      for (const elsewhere of [[], [{ label: 'x' }]]) for (const closedAt of [0, 5]) combos.push({ here, alive, live, activity, elsewhere, closedAt });
    const want = (r) => r.alive === true || r.live || r.activity === 'working' || r.elsewhere.length > 0 || (r.here && r.alive !== false);
    eq(combos.filter((r) => R.programRuns(r) !== want(r)), [],
      'filled when its source says its program runs, its agent runs it with no tab open, a turn runs, another window or program has it, or a tab here shows it and its source does not say otherwise');
    const tabStopped = { here: true, alive: false, live: false, activity: 'stopped', elsewhere: [], closedAt: 0 };
    eq([R.programRuns(tabStopped), R.isOpen(tabStopped), R.stripeOf(tabStopped)], [false, true, 'here'],
      'open in a tab here with its program stopped: the framed icon, though it is open and keeps the solid stripe of a tab here');
    const backgroundOnly = { here: false, live: true, activity: 'stopped', elsewhere: [], closedAt: 0 };
    eq([R.programRuns(backgroundOnly), R.stripeOf(backgroundOnly)], [true, 'live'], 'no tab, run in the background: the filled icon and no stripe drawn (barOf)');
    eq([R.programRuns({ live: true, closedAt: 5 }), R.isOpen({ live: true, closedAt: 5 })], [true, false],
      'kept idle by its agent with its tab closed: counted closed, yet its program runs and its icon is filled');
    eq([R.programRuns(null), R.programRuns({}), R.programRuns({ here: true }), R.programRuns({ here: true, alive: false, activity: 'waiting' })], [false, false, true, true],
      'nothing runs a row with none of these; a tab here whose source does not say counts as running; a wait keeps it running');
  }

  /* ── The stripe: drawn only where a tab of it is open ── */
  {
    eq(['here', 'elsewhere', 'live', 'closed', '', undefined].map((stripe) => Row.barOf({ stripe })), ['here', 'elsewhere', '', '', '', ''],
      'a solid stripe for open in this window and an outline for open somewhere else; none for a row run in the background with no tab open, closed here lately or not open');
    const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.css'), 'utf8');
    eq([/\.sl-stripe\.s-here\s*\{/.test(css), /\.sl-stripe\.s-elsewhere\s*\{/.test(css), /s-live|s-closed/.test(css)], [true, true, false],
      'the styles draw the two stripes and nothing for the others');
    /* The painter of a row, in a small DOM, as the session list and the chat pages' history list use it. */
    const mk = (tag) => {
      const n = { tagName: tag, children: [], dataset: {}, style: {}, attrs: {}, _text: '', className: '',
        classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
          toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; }, contains(c) { return this.set.has(c); } },
        append(...k) { for (const v of k) if (v != null) this.children.push(v); }, appendChild(v) { this.children.push(v); return v; },
        replaceChildren(...k) { this.children = k.filter((v) => v != null); },
        setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; },
        addEventListener() {}, get firstChild() { return this.children[0] || null; } };
      Object.defineProperty(n, 'textContent', { get() { return n._text + n.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
        set(v) { n._text = String(v); n.children = []; } });
      return n;
    };
    const document = { createElement: mk, createElementNS: (_, tag) => mk(tag), createTextNode: (t) => t, getElementById: () => null };
    const page = vm.createContext({ document });
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
    const P = page.agentTowerSessionRow;
    const told = [];
    const paint = P.createRowPainter({ ...P.kit(document), themeColor: () => '', term: () => '', restricted: () => false, sig: () => '',
      setLogo: () => {}, rowLogo: (img, s, dot, alive) => { told.push(alive); return true; } });
    const drawn = (o) => {
      const r = paint.makeRow();
      paint.fillRow(r, { key: JSON.stringify(o), s: 'tower', id: 'a', title: 'A', time: '1m', dot: '', badges: [], ...o }, 'ungrouped');
      const s = r.children.find((c) => /^sl-stripe/.test(c.className));
      return [s.className, s.title || '', r.dataset.stripe, r.classList.contains('sl-elsewhere')];
    };
    eq([drawn({ stripe: 'here', here: true }), drawn({ stripe: 'elsewhere', elsewhere: true }), drawn({ stripe: 'live', runs: true }), drawn({ stripe: 'closed', runs: true }), drawn({ stripe: '' })],
      [['sl-stripe s-here', 'Open in this window', 'here', false], ['sl-stripe s-elsewhere', 'Open somewhere else', 'elsewhere', true],
        ['sl-stripe s-none', '', 'live', false], ['sl-stripe s-none', '', 'closed', false], ['sl-stripe s-none', '', 'none', false]],
      'a row draws the stripe barOf gives, with its hover, and greys only a row open somewhere else; the row still carries its place');
    told.length = 0;
    drawn({ stripe: 'closed', alive: true });
    drawn({ stripe: 'here', alive: false });
    eq(told, [true, false], 'the painter gives rowLogo the row\'s alive, not where it is open');
  }

  /* ── Where the rows go is as it was ── */
  {
    const rows = [];
    let n = 0;
    for (const here of [false, true]) for (const elsewhere of [[], [{ label: 'x' }]]) for (const live of [false, true]) for (const closedAt of [0, 7]) {
      n++;
      rows.push({ key: `k${n}`, title: `t${n}`, here, elsewhere, live, closedAt, lastActiveAt: (n * 7919) % 101 * 60e3 + 1e12, createdAt: 1, activity: 'stopped' });
    }
    eq(rows.map((r) => [r.key, R.stripeOf(r), R.layerOf(r)]).filter(([, s, l]) => l !== { here: 0, elsewhere: 1, live: 1, closed: 2, '': 2 }[s]), [],
      'a row is placed by where it is: open here first, then open somewhere else or run in the background, then the rest');
    const order = R.sections(rows).map((s) => [s.key, s.rows.map((r) => r.key)]);
    eq(order, [['closed', ['k2', 'k4', 'k6', 'k8']], ['ungrouped', ['k12', 'k14', 'k9', 'k16', 'k11', 'k13', 'k15', 'k10', 'k7', 'k6', 'k8', 'k3', 'k5', 'k2', 'k4', 'k1']], ['archived', []]],
      'the sections and the order of their rows over every mix of open here, open elsewhere, run in the background and counted closed');
  }
};
