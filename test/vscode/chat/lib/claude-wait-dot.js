// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a Claude Code page's row that waits for your answer, for test/vscode/chat/run.js on the stand-in claude
 * program (lib/t3-replies-common.js, helper/stand-in-turns/claude-wait-dot.js; chat/media/chat.css), as the Claude Code
 * panel's new look draws the dot of a row that needs input, in Dark 2026, Light 2026 and the two high contrast themes:
 *   a Bash call whose permission request waits, then an AskUserQuestion call whose question waits
 *                        the panel's pending blue #3b82f6 at an OKLCH lightness of .7 and a chroma of .16 in a dark and
 *                        the dark high contrast theme, at an OKLab lightness of .55 in a light and the light high
 *                        contrast one, a 7px circle, with a ring of the same blue 1px wide 1.5px off it, the page between
 *   the Bash call once allowed and run
 *                        the panel's green dot (--cc-success-mark), with no ring
 * Each colour is compared with what the page's variable and the panel's own formula give on the page; the ring's widths
 * are allowed half a pixel. The theme is put back as it was.
 */
const common = require('./t3-replies-common');
const { WAIT } = require('../helper/stand-in-turns/claude-wait-dot');

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;

/* The page's theme, the colours the dot of a waiting row is drawn with as the page's variables and the panel's formulas
   give them, whether a card waits, and for each call row shown its tool, its classes and how its dot is drawn. */
function readWait() {
  const probe = (css) => { const p = document.createElement('span'); p.style.cssText = css; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; };
  const ink = { mark: probe('background: var(--cc-waiting-mark)'), page: probe('background: var(--at-bg)'), ok: probe('background: var(--cc-success-mark)'),
    panelDark: probe('background: oklch(from #3b82f6 .7 .16 h)'), panelLight: probe('background: oklab(from #3b82f6 .55 a b)') };
  /* A box-shadow's layers: each one's colour and its four lengths. */
  const layers = (s) => {
    if (!s || s === 'none') return [];
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i <= s.length; i++) {
      const ch = s[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if ((ch === ',' && depth === 0) || i === s.length) {
        const part = s.slice(from, i).trim();
        from = i + 1;
        const m = /^(.*\S)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px$/.exec(part);
        out.push(m ? { color: m[1], x: Number(m[2]), y: Number(m[3]), blur: Number(m[4]), spread: Number(m[5]) } : { raw: part });
      }
    }
    return out;
  };
  const rows = [...document.querySelectorAll('#log .tool.tl')].filter((row) => !row.hidden && row.getClientRects().length).map((row) => {
    const d = getComputedStyle(row, '::before');
    const box = row.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + parseFloat(d.left) + parseFloat(d.width) / 2, box.top + parseFloat(d.top) + parseFloat(d.height) / 2);
    return { tool: row.dataset.tool || '', classes: [...row.classList],
      dot: { width: parseFloat(d.width), height: parseFloat(d.height), radius: d.borderRadius, bg: d.backgroundColor, shadow: layers(d.boxShadow),
        border: parseFloat(d.borderTopWidth) || 0, shown: !!hit && hit.closest('.tool.tl') === row } };
  });
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark',
    ink, rows, permission: !!document.querySelector('#log .permission:not(.settled)'), question: !!document.querySelector('.question.cc-ask:not(.settled)') };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'wait-dot');
  if (!c) return;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
  /* The page in theme `tag`, its log at its top, once `ready` holds for what it reads. */
  const inTheme = async (name, tag, ready) => {
    await theme(name);
    await c.again();
    await c.f.evaluate(() => { document.getElementById('log').scrollTop = 0; });
    await until(() => c.f.evaluate(() => document.getElementById('log').scrollTop === 0 && (document.getElementById('pinned') || {}).hidden !== false), 5000, 100);
    return await until(async () => { const v = await c.f.evaluate(readWait); return v.theme === tag && ready(v) ? v : null; }, 20000, 300) || await c.f.evaluate(readWait);
  };
  /* The checks of a waiting row's dot in one theme: `r` the row, `got` what readWait read. */
  const waitingDot = (name, tag, got, r, what) => {
    const d = r && r.dot;
    const panel = tag === 'light' || tag === 'high-contrast-light' ? got.ink.panelLight : got.ink.panelDark;
    check(!!d && d.bg === got.ink.mark && d.bg === panel, `${name}: ${what}'s dot is the panel's pending blue, ${tag.endsWith('light') ? 'darker' : 'lighter'} for the theme`,
      d && { bg: d.bg, mark: got.ink.mark, panel });
    check(!!d && near(d.width, 7) && near(d.height, 7) && d.radius === '50%' && d.border === 0, `${name}: ${what}'s dot is a 7px circle with no border`, d);
    const [gap, ring] = (d && d.shadow) || [];
    check(!!d && d.shadow.length === 2 && gap.color === got.ink.page && near(gap.spread, 1.5) && ring.color === got.ink.mark && near(ring.spread, 2.5)
      && [gap, ring].every((l) => l.x === 0 && l.y === 0 && l.blur === 0),
      `${name}: ${what}'s dot has a ring of the same blue 1px wide, 1.5px off it, the page between`, d && { shadow: d.shadow, page: got.ink.page, mark: got.ink.mark });
    check(!!d && d.shown, `${name}: ${what}'s dot is drawn with nothing over it`, d);
  };
  try {
    await c.send('[turn:claude-wait-dot] Run it, then ask.');

    // WD1. The Bash call's permission request waits: its row's dot in each theme.
    for (const [name, tag] of THEMES) {
      const got = await inTheme(name, tag, (v) => v.permission && v.rows.some((r) => r.tool === 'Bash' && r.classes.includes('waiting')));
      check(got.theme === tag, `${name}: the page is in the theme`, got.theme);
      const bash = got.rows.find((r) => r.tool === 'Bash') || null;
      check(!!bash && got.permission && bash.classes.includes('waiting'), `${name}: the Bash call waits on its permission request, the card open`, { bash, permission: got.permission });
      waitingDot(name, tag, got, bash, 'the waiting Bash call');
      const opts = { features: ['claude-wait-dot'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log the row "Bash ${WAIT.description}" with a small filled ${tag.endsWith('light') ? 'mid blue' : 'bright light blue'} dot at its left on the line down the rows, a thin ring of the same blue around it with a hair of the page between the two; at the foot of the log the card asking to run "${WAIT.command}". Not: a grey, orange, dark teal or pulsing dot, a dot without its ring, or a ring touching the dot.` };
      if (tag === 'dark') await shot('claude-wait-dot-01-dark', opts);
      else if (tag === 'light') await shot('claude-wait-dot-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-wait-dot-03-high-contrast', opts);
      else await shot('claude-wait-dot-04-high-contrast-light', opts);
    }

    // WD2. Allowed: the Bash call runs and ends with the green dot; the question waits with the blue one.
    await theme(themeWas === undefined ? null : themeWas);
    await c.again();
    await c.f.click('#log .permission:not(.settled) button[data-decision="allowOnce"]', { timeout: 10000 }).catch(() => {});
    for (const [name, tag] of THEMES) {
      const got = await inTheme(name, tag, (v) => v.question && v.rows.some((r) => r.classes.includes('asking')));
      const asking = got.rows.find((r) => r.classes.includes('asking')) || null;
      check(!!asking && got.question, `${name}: the question waits, its card open and its call's row in the log`, { rows: got.rows.map((r) => [r.tool, r.classes.join(' ')]), question: got.question });
      waitingDot(name, tag, got, asking, 'the waiting question');
      const bash = got.rows.find((r) => r.tool === 'Bash') || null;
      check(!!bash && bash.classes.includes('state-done') && bash.dot.bg === got.ink.ok && !bash.dot.shadow.length,
        `${name}: the allowed Bash call ended with the panel's green dot and no ring`, bash && { dot: bash.dot, ok: got.ink.ok });
      const opts = { features: ['claude-wait-dot'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}. In the log the row "Bash ${WAIT.description}" with a filled green dot, then the question's row with a small filled ${tag.endsWith('light') ? 'mid blue' : 'bright light blue'} dot inside a thin ring of the same blue; at the foot of the log the question card "${WAIT.question.question}" with its answers ${WAIT.question.options.map((o) => o.label).join(' and ')}. Not: the question's dot grey, orange or without its ring, or the Bash row's dot blue.` };
      if (tag === 'dark') await shot('claude-wait-dot-05-question-dark', opts);
      else if (tag === 'light') await shot('claude-wait-dot-06-question-light', opts);
    }

    // WD3. Answered: the turn ends with its reply and the page logs no error.
    await theme(themeWas === undefined ? null : themeWas);
    await c.again();
    await c.f.locator('.question.cc-ask:not(.settled) label.q-option', { hasText: WAIT.question.options[0].label }).first().click({ timeout: 10000 }).catch(() => {});
    const submit = c.f.locator('.question.cc-ask:not(.settled) button.q-submit').first();
    if (await submit.count().catch(() => 0)) await submit.click({ timeout: 5000 }).catch(() => {});
    const ended = await c.ended(WAIT.done);
    check(!!ended, `the turn ends with "${WAIT.done}" once both are answered`, ended || await c.state().catch(() => null));
    common.drewCleanly(check, ended, 'the waiting rows and their dots');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readWait };
