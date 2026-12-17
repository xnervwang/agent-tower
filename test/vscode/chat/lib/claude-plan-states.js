// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page in plan mode with a plan waiting for review, as the Claude Code panel draws it, for
 * test/vscode/chat/run.js on the fake backend: with the mode set to Plan while a turn runs, the stop button is filled
 * in the theme's button colour with the button's ink (media/claude-plan-states.css), and the mode pill shows plan
 * mode's drawn page with a bar down its left side, not a codicon; the plan's title on its line wraps to as many lines
 * as it needs instead of being cut. The step gives the page a plan request as the plan preview step does
 * (api.test.dispatchTo), and puts the mode back.
 */
const PLAN = '# Add a version flag to the command line tool and print the version and the build date of the package\n\nOne step.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' },
  { id: 'deny', label: 'No, keep planning' }];

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  const activeChat = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  const id = await until(async () => { const a = await activeChat(); return a && /^ses_/.test(a) ? a : null; }, 30000);
  check(!!id, 'a new conversation for plan mode', id);
  if (!id) return;
  const chatPage = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => !!document.getElementById('mode') && document.body.dataset.agent === 'Claude Code' && !!document.querySelector('#log .permission .ask-plan-line'))) return f; } catch (_) { /* detached */ }
    }
    return null;
  };
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-states', at: Date.now() } });
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permission', requestId: 'plan-states-1',
    request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } } });
  const c = await until(chatPage, 15000);
  check(!!c, 'the conversation shows the plan request');
  if (!c) return;
  const before = await c.evaluate(() => document.getElementById('mode').value);
  const hasPlan = await c.evaluate(() => {
    const s = document.getElementById('mode');
    if (![...s.options].some((o) => o.value === 'plan')) return false;
    s.value = 'plan';
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });
  check(hasPlan, 'the mode list has Plan');
  if (!hasPlan) return;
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
    const pill = document.querySelector('.mode-pick > :first-child');
    const link = document.querySelector('#log .permission:not(.settled) .ask-plan-line > [role="link"]');
    const ls = link && getComputedStyle(link);
    return { theme, stop: { bg: st.backgroundColor, ink: st.color }, pill: pill ? { tag: pill.tagName.toLowerCase(), mode: pill.dataset.mode || '',
      codicon: pill.classList.contains('codicon'), paths: pill.querySelectorAll('path').length } : null,
      link: ls ? { white: ls.whiteSpace, lines: Math.round(link.getBoundingClientRect().height / parseFloat(ls.lineHeight || '19.5')), cut: link.scrollWidth > link.clientWidth + 0.5 } : null };
  }), 10000);
  check(!!seen && seen.stop.bg === seen.theme.bg && seen.stop.ink === seen.theme.ink,
    'in plan mode the stop button is filled in the theme\'s button colour with its ink, not the orange', seen);
  check(!!seen && !!seen.pill && seen.pill.tag === 'svg' && seen.pill.mode === 'plan' && !seen.pill.codicon && seen.pill.paths === 5,
    'the mode pill shows plan mode\'s drawn icon, not a codicon', seen && seen.pill);
  check(!!seen && !!seen.link && seen.link.white === 'normal' && !seen.link.cut,
    'the plan\'s title wraps whole instead of being cut', seen && seen.link);
  await shot('claude-plan-states-01-plan-mode', { features: ['plan mode states'], part: '#workbench\\.parts\\.editor',
    expect: 'A Claude Code conversation with a plan request card "Accept this plan?" at the bottom; its line "Claude\'s plan Add a version flag to the command line tool and print the version and the build date of the package" with the whole title in the link colour, wrapped onto further lines, no ellipsis. Under the message box the mode pill shows a page icon with a bar down its left side and "Plan"; the stop button at the right is filled in the theme\'s blue button colour with a light square, not orange.' });
  await c.evaluate((v) => { const s = document.getElementById('mode'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, before);
  await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-states', reason: 'endTurn', at: Date.now() } });
}

module.exports = { run };
