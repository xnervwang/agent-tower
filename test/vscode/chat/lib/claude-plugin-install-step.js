// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /plugin install typed in a Claude Code page's message box, as Claude Code's panel takes it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js), whose `claude plugin` commands list
 * one marketplace, example-market from the GitHub repository example-org/example-market, and one plugin to install from
 * it, demo-widget (CLAUDE_STAND_IN_PLUGINS, CLAUDE_STAND_IN_AVAILABLE and CLAUDE_STAND_IN_MARKETPLACES):
 *   named     /plugin install demo-widget@example-market opens the Plugins dialog on its Plugins tab with demo-widget in
 *             the search and demo-widget's install step open: Install for you, for this project, locally
 *   source    /plugin install demo-widget --marketplace <that repository's address> does the same
 *   trust     --marketplace with a source that is not added asks to trust it first; Cancel takes the step away
 *   not added /plugin install demo-widget@<a marketplace not added> says so in a box
 * None of them goes to the program. The unit checks are test/parts/96oz-claude-plugin-install-step.js and
 * chat/test/ui/claude-plugin-install-step.test.js.
 */
const common = require('./t3-replies-common');

const MARKET = 'example-market';
const PLUGIN = 'demo-widget';
const ID = `${PLUGIN}@${MARKET}`;
const AVAILABLE = Object.freeze([{ pluginId: ID, name: PLUGIN, marketplaceName: MARKET, description: 'A made-up widget for the window test', installCount: 12 }]);
const MARKETS = Object.freeze([{ name: MARKET, source: 'github', repo: 'example-org/example-market' }]);

/* In the page: the Plugins dialog as it shows. */
function dialogState() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const d = document.querySelector('.cl-cover .cl-plugins-box');
  const input = document.getElementById('input');
  if (!shown(d)) return { open: false, box: input ? input.value : '' };
  const tab = d.querySelector('.cl-tab.active');
  const search = d.querySelector('.cl-search');
  const row = [...d.querySelectorAll('.cl-plugin')].find((li) => li.dataset.availableId === 'demo-widget@example-market');
  const step = row ? row.querySelector('.cl-scope-step') : null;
  const rect = (n) => n.getBoundingClientRect();
  const content = d.querySelector('.cl-dialog-content');
  const inView = !!step && !!content && rect(step).top >= rect(content).top - 1 && rect(step).top < rect(content).bottom;
  const trust = d.querySelector('.cl-market-trust');
  const sub = d.querySelector('.cl-subbox');
  return { open: true, box: input ? input.value : '', title: flat((d.querySelector('.cl-dialog-title') || {}).textContent), tab: tab ? tab.dataset.tab : '', search: search ? search.value : null,
    scopes: step ? [...step.querySelectorAll('.cl-option-label')].map((x) => flat(x.textContent)) : null, inView,
    cut: !!step && [...step.querySelectorAll('.cl-option-label, .cl-option-desc')].some((x) => x.scrollWidth > x.clientWidth + 1),
    trust: trust ? flat(trust.innerText) : '', sub: sub ? { title: flat((sub.querySelector('.cl-subtitle') || {}).textContent), text: flat(sub.innerText) } : null };
}
/* In the page: presses the button whose words are `words` in the dialog's box over it, or in its trust step. */
function press(words) {
  const scope = document.querySelector('.cl-cover .cl-subbox') || document.querySelector('.cl-cover .cl-market-trust');
  const b = scope && [...scope.querySelectorAll('button')].find((x) => x.textContent.trim() === words);
  if (!b) return false;
  b.click();
  return true;
}
function closeDialog() {
  const b = document.querySelector('.cl-cover > .cl-dialog-box .cl-dialog-head [aria-label="Close"]');
  if (b) b.click();
  return !!b;
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const c = await common.open(t, 'plugin-install-step', { CLAUDE_STAND_IN_PLUGINS: '[]', CLAUDE_STAND_IN_AVAILABLE: JSON.stringify(AVAILABLE), CLAUDE_STAND_IN_MARKETPLACES: JSON.stringify(MARKETS) });
  if (!c) return;
  const state = () => c.f.evaluate(dialogState).catch(() => null);
  const seen = (pred, ms = 30000) => until(async () => { const s = await state(); return s && pred(s) ? s : null; }, ms, 200);
  const typed = async (words) => {
    await c.send(words);
    return seen((s) => s.open, 15000);
  };
  const close = async () => { await c.f.evaluate(closeDialog); await seen((s) => !s.open, 5000); };
  try {
    /* ── named ── */
    let s = await typed(`/plugin install ${ID}`);
    check(!!s, '/plugin install demo-widget@example-market opens the Plugins dialog', await state());
    s = await seen((x) => !!x.scopes);
    check(!!s && s.title === 'Plugins' && s.tab === 'plugins' && s.search === PLUGIN, 'on its Plugins tab, with the plugin\'s name in the search', s);
    check(!!s && JSON.stringify(s.scopes) === JSON.stringify(['Install for you', 'Install for this project', 'Install locally']) && s.inView && !s.cut,
      'with demo-widget\'s install step open and in view: whom to install it for, the words not cut', s);
    check(!!s && s.box === '', 'the message box is left empty', s && s.box);
    await shot('claude-plugin-install-step-01-named', { features: ['claude-plugin-install-step'], part: common.EDITOR,
      expect: 'A Claude Code chat tab with the Plugins dialog over it, its Plugins tab picked, "demo-widget" in its search, and the row of demo-widget from example-market showing the install step: the caution about plugins running code, then "Install for you", "Install for this project" and "Install locally", each with its line under it, and Cancel. Not: the words cut or overlapping.' });
    await close();

    /* ── source ── */
    s = await typed(`/plugin install ${PLUGIN} --marketplace https://github.com/example-org/example-market`);
    s = await seen((x) => !!x.scopes);
    check(!!s && s.search === PLUGIN && s.scopes.length === 3, '--marketplace with the address of the marketplace\'s repository opens the same install step', s);
    await close();

    /* ── trust ── */
    s = await typed(`/plugin install ${PLUGIN} --marketplace example-org/not-added-yet`);
    s = await seen((x) => !!x.trust);
    check(!!s && s.tab === 'plugins' && s.trust.startsWith('Installing plugin demo-widget requires adding a new marketplace source: example-org/not-added-yet')
      && s.trust.includes('Only continue if you trust it.') && s.trust.includes('Trust marketplace and continue') && s.search === null,
      'a source not added asks to trust it before it is added, in place of the search and the lists', s);
    await shot('claude-plugin-install-step-02-trust', { features: ['claude-plugin-install-step'], part: common.EDITOR,
      expect: 'A Claude Code chat tab with the Plugins dialog over it, its Plugins tab picked, and in place of the list: "Installing plugin", "demo-widget" in code type, "requires adding a new marketplace source:", "example-org/not-added-yet" in code type, the line about trusting the source, then a "Trust marketplace and continue" button and a "Cancel" button. Not: the words cut or overlapping.' });
    await c.f.evaluate(press, 'Cancel');
    s = await seen((x) => x.open && !x.trust && x.search !== null, 5000);
    check(!!s, 'Cancel takes the step away and leaves the Plugins tab', await state());
    await close();

    /* ── not added ── */
    s = await typed(`/plugin install ${PLUGIN}@nowhere-market`);
    s = await seen((x) => !!x.sub);
    check(!!s && s.sub.title === "This marketplace isn't added." && s.sub.text.includes('Add it on the Marketplaces tab, then install the plugin.') && s.sub.text.includes('nowhere-market'),
      'a marketplace not added is said so in a box', s && s.sub);
    await c.f.evaluate(press, 'Close');
    await close();

    const said = c.received().map((r) => r.received).filter((x) => typeof x === 'string' && x.startsWith('/plugin'));
    check(said.length === 0, 'none of them went to the program', said);
    common.drewCleanly(check, await c.state(), '/plugin install');
  } finally {
    await c.close();
  }
}

module.exports = { run, dialogState, MARKET, PLUGIN };
