// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long plan in its tab (chat/src/host/plan-preview.js), shown whole as the Claude Code panel's plan preview shows it:
 * the chat page's plan card holds a plan to its first 360px (chat.css .plan-md), the tab lifts that for itself
 * (media/plan-preview.css), so the plan's box is as tall as its text, nothing of it cut, and the page scrolls down to
 * the plan's last paragraph, in a dark and a light theme. The conversation is a Claude Code one on the stand-in claude
 * program (lib/t6-asks-claude.js), and the step gives its page the plan request as the plan preview step does
 * (api.test.dispatchTo).
 */
const { open } = require('./t6-asks-claude');

const STEPS = 24;
const LAST = 'Last words of the plan: run the whole suite once more before the change is sent.';
const PLAN = ['# Long plan', '', 'A plan taller than the 360px a plan card in the conversation shows.', '',
  ...Array.from({ length: STEPS }, (_, i) => [`## Step ${i + 1}`, '', `Do part ${i + 1} of the work, then check it before going on to the next one.`, '']).flat(),
  LAST, ''].join('\n');
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' },
  { id: 'deny', label: 'No, keep planning' }];
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const near = (a, b) => Math.abs(a - b) <= 0.5;

/* In the tab's page: the plan's box, its last paragraph and the page's scroll, before and after the page is scrolled
   to its end; the colours as computed, the text's next to the theme's editor foreground resolved on a probe. */
function read(last) {
  const content = document.getElementById('content');
  const holder = document.getElementById('holder');
  const se = document.scrollingElement;
  const para = [...content.querySelectorAll('p')].find((p) => p.textContent.trim() === last) || null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-editor-foreground)';
  document.body.appendChild(probe);
  const fg = getComputedStyle(probe).color;
  probe.remove();
  const firstP = content.querySelector('p');
  const cs = getComputedStyle(content);
  const at = () => {
    const r = para ? para.getBoundingClientRect() : null;
    const hit = r ? document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2) : null;
    return { scrollTop: se.scrollTop, para: para ? box(para) : null, holder: box(holder), content: box(content), seen: !!hit && !!para && para.contains(hit) };
  };
  se.scrollTop = 0;
  const before = at();
  se.scrollTop = se.scrollHeight;
  const after = at();
  return {
    theme: document.body.className, view: innerHeight, scrollHeight: se.scrollHeight,
    maxHeight: cs.maxHeight, overflowY: cs.overflowY, clientHeight: content.clientHeight, scrollHeightOfContent: content.scrollHeight,
    lastColor: para ? getComputedStyle(para).color : null, firstColor: firstP ? getComputedStyle(firstP).color : null, fg,
    headings: content.querySelectorAll('h2').length, before, after,
  };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until } = t;
  const previewTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputWebview && /planPreview/.test(x.input.viewType)).map((x) => x.label);');
  const previewPage = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate(() => document.body.classList.contains('plan-preview') && /Long plan/.test(document.getElementById('content').textContent))) return f; } catch (_) { /* detached */ }
    }
    return null;
  };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(THEMES[0][1]);
  const conv = await open(t, 'claude-plan-preview-long');
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { id } = conv;
  try {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnStart', turnId: 'plan-long', at: Date.now() } });
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permission', requestId: 'plan-long-1',
      request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan: PLAN, choices: CHOICES } } });
    const tabs = await until(async () => { const l = await previewTabs(); return l && l.length ? l : null; }, 15000);
    check(!!tabs && tabs.length === 1 && tabs[0] === 'Long plan', 'the long plan opens its tab', tabs);
    const f = await until(previewPage, 15000);
    check(!!f, "the tab's page draws the long plan");
    if (!f) return;

    for (const [tag, name, cls] of THEMES) {
      await theme(name);
      const v = await until(async () => { const r = await f.evaluate(read, LAST).catch(() => null); return r && r.theme.split(/\s+/).includes(cls) && r.headings === STEPS ? r : null; }, 15000)
        || await f.evaluate(read, LAST).catch((e) => ({ error: String(e) }));
      if (!check(!!v && !v.error && v.theme.split(/\s+/).includes(cls) && v.headings === STEPS, `${tag}: the tab is drawn in the theme with all ${STEPS} steps`, v)) continue;
      check(v.maxHeight === 'none', `${tag}: the plan's box has no height limit in the tab (max-height none, the chat page's card 360px)`, { maxHeight: v.maxHeight });
      check(v.before.content.height > 2 * 360 && v.scrollHeight > v.view, `${tag}: the plan is drawn whole, taller than 360px and than the tab`, { content: v.before.content, scrollHeight: v.scrollHeight, view: v.view });
      check(v.scrollHeightOfContent <= v.clientHeight + 0.5, `${tag}: nothing of the plan is cut off at its box's foot`, { scrollHeight: v.scrollHeightOfContent, clientHeight: v.clientHeight, overflowY: v.overflowY });
      check(!!v.before.para && v.before.para.top > v.view, `${tag}: at the top the last paragraph is below the fold`, v.before);
      const a = v.after;
      check(a.scrollTop > 0 && !!a.para && a.para.top >= -0.5 && a.para.bottom <= v.view + 0.5 && a.seen,
        `${tag}: scrolled to the end, the last paragraph is in view and nothing covers it`, { after: a, view: v.view });
      check(!!a.para && a.para.bottom <= a.content.bottom + 0.5 && a.holder.bottom <= v.view + 0.5,
        `${tag}: the page scrolls down to the plan's holder's foot, the paragraph inside the plan's box`, { after: a, view: v.view });
      check(!!v.lastColor && v.lastColor === v.firstColor, `${tag}: the last paragraph in the ink of the plan's first one, ${v.firstColor}`, { last: v.lastColor, first: v.firstColor, editorForeground: v.fg });
      if (tag === 'dark') {
        await shot('claude-plan-preview-long-01-dark', { features: ['claude-plan-preview-long'], part: '#workbench\\.parts\\.editor',
          expect: 'Two editor groups, Default Dark Modern. Right: the "Long plan" tab scrolled to its end: "Step 23" and "Step 24" with their lines, then the paragraph "Last words of the plan: run the whole suite once more before the change is sent." whole and in the text\'s colour above the tab\'s foot. No line cut off half way, no fade over the text and no Show more button.' });
      } else {
        await shot('claude-plan-preview-long-02-light', { features: ['claude-plan-preview-long'], part: '#workbench\\.parts\\.editor',
          expect: 'Two editor groups, Default Light Modern. Right: the "Long plan" tab scrolled to its end: "Step 23" and "Step 24" with their lines, then the paragraph "Last words of the plan: run the whole suite once more before the change is sent." whole and in the text\'s colour above the tab\'s foot. No line cut off half way, no fade over the text and no Show more button.' });
      }
    }
  } finally {
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'permissionSettled', requestId: 'plan-long-1', decision: 'allowOnce' } }).catch(() => {});
    await until(async () => ((await previewTabs()).length === 0 ? true : null), 10000);
    await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id, ev: { type: 'turnEnd', turnId: 'plan-long', reason: 'endTurn', at: Date.now() } }).catch(() => {});
    await conv.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, read, PLAN, LAST, STEPS };
