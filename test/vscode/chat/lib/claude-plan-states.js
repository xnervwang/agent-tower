// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page in plan mode with a plan waiting for review, as the Claude Code panel draws it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t6-asks-claude.js): with the mode set to Plan while a turn
 * runs, the stop button is filled in the theme's button colour with the button's ink instead of Claude's orange
 * (media/claude-plan-states.css), and the mode pill shows plan mode's drawn icon, the panel's page rolled up at its
 * foot (chat.js DRAWN_ICONS), not a codicon; the plan's title on its line wraps to as many lines as it needs instead of being cut at the line's end (the
 * title itself is held to 80 characters, as the panel holds it, P.planRowTitle). The step gives the page
 * a plan request as the plan preview step does (api.test.dispatchTo), puts the mode back and closes the conversation.
 */
const { open } = require('./t6-asks-claude');
const PLAN = '# Add a version flag to the command line tool and print the version and the build date of the package\n\nOne step.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' },
  { id: 'deny', label: 'No, keep planning' }];

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { ext, check, shot, until } = t;
  const conv = await open(t, 'claude-plan-states');
  if (!conv) return;
  const { id } = conv;
  const c = conv.page;
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-states', at: Date.now() } });
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permission', requestId: 'plan-states-1',
    request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } } });
  check(!!await until(() => c.evaluate(() => !!document.querySelector('#log .permission:not(.settled) .ask-plan-line')), 15000), 'the conversation shows the plan request');
  const before = await c.evaluate(() => document.getElementById('mode').value);
  const hasPlan = await c.evaluate(() => {
    const s = document.getElementById('mode');
    if (![...s.options].some((o) => o.value === 'plan')) return false;
    s.value = 'plan';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });
  check(hasPlan, 'the mode list has Plan');
  if (!hasPlan) { await conv.close(); return; }
  const seen = await until(() => c.evaluate(() => {
    if (document.body.dataset.clMode !== 'plan') return null;
    const stop = document.getElementById('stop');
    if (!stop || stop.hidden || !stop.offsetWidth) return null;
    /* The theme's button colours, resolved as the page resolves them. */
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--vscode-button-background);color:var(--vscode-button-foreground)';
    document.body.append(probe);
    const want = getComputedStyle(probe);
    const theme = { bg: want.backgroundColor, ink: want.color };
    probe.remove();
    const st = getComputedStyle(stop);
    const pill = document.getElementById('mode').closest('.mode-pick').firstElementChild;
    const link = document.querySelector('#log .permission:not(.settled) .ask-plan-line > [role="link"]');
    const ls = link && getComputedStyle(link);
    return { theme, stop: { bg: st.backgroundColor, ink: st.color }, pill: pill ? { tag: pill.tagName.toLowerCase(), mode: pill.dataset.mode || '',
      codicon: pill.classList.contains('codicon'), paths: pill.querySelectorAll('path').length, fill: pill.getAttribute('fill'), stroke: pill.getAttribute('stroke') } : null,
      link: ls ? { white: ls.whiteSpace, lines: Math.round(link.getBoundingClientRect().height / parseFloat(ls.lineHeight || '19.5')), cut: link.scrollWidth > link.clientWidth + 0.5 } : null };
  }), 10000);
  check(!!seen && seen.stop.bg === seen.theme.bg && seen.stop.ink === seen.theme.ink,
    'in plan mode the stop button is filled in the theme\'s button colour with its ink, not the orange', seen);
  check(!!seen && !!seen.pill && seen.pill.tag === 'svg' && seen.pill.mode === 'plan' && !seen.pill.codicon && seen.pill.paths > 0
    && seen.pill.fill === 'none' && seen.pill.stroke === 'currentColor',
    'the mode pill shows plan mode\'s drawn icon, not a codicon', seen && seen.pill);
  check(!!seen && !!seen.link && seen.link.white === 'normal' && !seen.link.cut,
    'the plan\'s title wraps whole instead of being cut', seen && seen.link);
  await shot('claude-plan-states-01-plan-mode', { features: ['plan mode states'], part: '#workbench\\.parts\\.editor',
    expect: 'A Claude Code conversation with a plan request card "Accept this plan?" at the bottom; its line "Claude\'s plan Add a version flag to the command line tool and print the version and the…" in the link colour, wrapped onto a second line; the title is cut with "…" only after its 80th character, as the panel cuts it, not at the end of the first line. Under the message box the mode pill shows a page icon rolled up at its foot, drawn in thin lines, and "Plan"; the stop button at the right is filled in the theme\'s blue button colour with a light square, not orange.' });
  await c.evaluate((v) => { const s = document.getElementById('mode'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, before);
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-states', reason: 'endTurn', at: Date.now() } });
  await conv.close();
}

module.exports = { run };
