// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under a narrow message box on each agent's page as the page narrows from 400 to 300, 260, 248 and 230 pixels,
 * with the context ring shown and without it (media/composer-fit.js, chat.css, codex-chrome.css): a part goes up to the
 * model's line only where that line has room for it, this extension's own buttons with no room go into the … button's
 * menu instead of taking a line over the model's name or leaving the row, and the row keeps two lines: the model's name
 * with what went up, and the buttons with + and / first and the mode and the send button last. Checked on a model of
 * the row (narrow-row.js) with the widths the pages have in a window on Linux: the row 44px narrower than the page,
 * buttons 26px with 2px between parts, OpenCode's "Fake Small Default" 106px with Ask before edits (79.2px of words,
 * the send group 140px), a Claude Code page's model 97px with Manual (36px, 97px), a Codex page's gpt-5.2-codex Medium
 * 137px with IDE context as its 28px icon, Review hooks, its ring with "85%" 51px and its send group 60px.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');
const { narrowRow } = require('./narrow-row');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

const b = (name, kind = 'left', w = 26) => ({ name, kind, w });
const OWN = ['info', 'focus', 'sound'];
const SPACER = { name: 'spacer', kind: 'spacer', w: 0 };
const own = () => [...OWN.map((n) => b(n, 'own')), b('more', 'more')];
const PAGES = {
  OpenCode: (ring) => [b('attach'), b('slash'), ...(ring ? [b('ring', 'ring')] : []), { name: 'model', kind: 'model', w: 106 }, SPACER, ...own(),
    { name: 'send', kind: 'send', w: 140, words: 79.211 }],
  'Claude Code': (ring) => [b('attach'), b('slash'), ...(ring ? [b('ring', 'ring')] : []), { name: 'model', kind: 'model', w: 97 }, SPACER, ...own(),
    { name: 'send', kind: 'send', w: 97, words: 36 }],
  Codex: (ring) => [b('attach'), b('slash'), b('hooks'), ...(ring ? [{ name: 'ring', kind: 'ring', w: 51 }] : []), { name: 'model', kind: 'model', w: 137 },
    { name: 'ide', kind: 'ide', w: 28 }, SPACER, ...own(), { name: 'send', kind: 'send', w: 60 }],
};
const WIDTHS = [400, 300, 260, 248, 230];

/* The lines from the top down at each width, without the spacer. */
const EXPECTED = {
  OpenCode: {
    false: [[['model'], ['attach', 'slash', 'info', 'focus', 'sound', 'send']], [['model', 'info'], ['attach', 'slash', 'focus', 'sound', 'send']],
      [['model', 'info', 'focus', 'sound'], ['attach', 'slash', 'send']], [['model', 'info', 'focus', 'sound'], ['attach', 'slash', 'send']],
      [['model', 'slash', 'more'], ['attach', 'send']]],
    true: [[['model'], ['attach', 'slash', 'ring', 'info', 'focus', 'sound', 'send']], [['model', 'ring', 'info'], ['attach', 'slash', 'focus', 'sound', 'send']],
      [['model', 'ring', 'info', 'more'], ['attach', 'slash', 'send']], [['model', 'ring', 'info', 'more'], ['attach', 'slash', 'send']],
      [['model', 'ring', 'more'], ['attach', 'slash', 'send']]],
  },
  'Claude Code': {
    false: [[['model'], ['attach', 'slash', 'info', 'focus', 'sound', 'send']], [['model'], ['attach', 'slash', 'info', 'focus', 'sound', 'send']],
      [['model', 'info'], ['attach', 'slash', 'focus', 'sound', 'send']], [['model', 'info', 'focus'], ['attach', 'slash', 'sound', 'send']],
      [['model', 'info', 'focus'], ['attach', 'slash', 'sound', 'send']]],
    true: [[['model'], ['attach', 'slash', 'ring', 'info', 'focus', 'sound', 'send']], [['model', 'ring'], ['attach', 'slash', 'info', 'focus', 'sound', 'send']],
      [['model', 'ring', 'info'], ['attach', 'slash', 'focus', 'sound', 'send']], [['model', 'ring', 'info', 'focus'], ['attach', 'slash', 'sound', 'send']],
      [['model', 'ring', 'info', 'focus'], ['attach', 'slash', 'sound', 'send']]],
  },
  Codex: {
    false: [[['model', 'ide'], ['attach', 'slash', 'hooks', 'info', 'focus', 'sound', 'send']], [['model', 'ide'], ['attach', 'slash', 'hooks', 'info', 'focus', 'sound', 'send']],
      [['model', 'ide'], ['attach', 'slash', 'hooks', 'more', 'send']], [['model', 'ide'], ['attach', 'slash', 'hooks', 'more', 'send']],
      [['model', 'ide'], ['attach', 'slash', 'hooks', 'more', 'send']]],
    true: [[['model', 'ide'], ['attach', 'slash', 'hooks', 'ring', 'info', 'focus', 'sound', 'send']], [['model', 'ide', 'ring'], ['attach', 'slash', 'hooks', 'info', 'focus', 'sound', 'send']],
      [['model', 'ide', 'more'], ['attach', 'slash', 'hooks', 'ring', 'send']], [['model', 'ide', 'more'], ['attach', 'slash', 'hooks', 'ring', 'send']],
      [['ring'], ['model', 'ide'], ['attach', 'slash', 'hooks', 'more', 'send']]],
  },
};

for (const page of Object.keys(PAGES)) {
  for (const ring of [false, true]) {
    test(`${page}, the ring ${ring ? 'shown' : 'not shown'}: from 400 to 230 pixels the row keeps its order on two lines, every button in a line or in the … button's menu`, () => {
      WIDTHS.forEach((width, i) => {
        const row = narrowRow({ width: width - 44, page, parts: PAGES[page](ring) });
        const steps = F.lower(row.look);
        const lines = row.lines(steps).map((l) => l.filter((n) => n !== 'spacer'));
        const at = `${width}px (${steps.join(' ') || 'no step'})`;
        assert.deepEqual(lines, EXPECTED[page][ring][i], `${at}: ${JSON.stringify(lines)}`);
        const bottom = lines[lines.length - 1];
        assert.equal(bottom[0], 'attach', `${at}: + first on the buttons' line`);
        assert.ok(bottom[1] === 'slash' || (steps.includes('menu') && !bottom.includes('slash')), `${at}: / right after it, or gone up after the model's name`);
        assert.equal(bottom[bottom.length - 1], 'send', `${at}: the send button last on it`);
        const model = lines.find((l) => l.includes('model'));
        assert.equal(model[0], 'model', `${at}: the model's name first on its line`);
        if (page === 'Codex') assert.equal(model[1], 'ide', `${at}: IDE context right after it`);
        const placed = lines.flat();
        for (const name of PAGES[page](ring).map((p) => p.name).filter((n) => n !== 'spacer' && n !== 'more')) {
          if (placed.includes(name)) continue;
          assert.ok(OWN.includes(name) && steps.includes('fold') && placed.includes('more'), `${at}: ${name} is in a line, or in the … button's menu with that button in a line`);
        }
        assert.ok(!placed.includes('more') || steps.includes('fold'), `${at}: the … button only with something in its menu`);
        const ups = OWN.filter((n) => model.includes(n));
        assert.deepEqual(ups, OWN.slice(0, ups.length), `${at}: the buttons gone up are the leftmost, in order`);
        /* Two lines, but where even the … button gone up leaves the buttons' line short: then the ring alone takes a
           line over the model's name (a Codex page 230px wide with its long name and the ring). */
        assert.ok(lines.length === 2 || (lines.length === 3 && lines[0].every((n) => n === 'ring' || n === 'more')), `${at}: ${lines.length} lines`);
        const m = row.look(steps);
        assert.ok(!m.off, `${at}: the send button on the buttons' line`);
        /* An OpenCode page 230px wide with the ring has no two lines with Ask before edits whole: the mode is cut short
           there, and only there. Without the ring, the / button goes up for it, the page's buttons into the menu. */
        if (page === 'OpenCode' && width === 230 && ring) assert.ok(m.modeCut > 0 && m.modeCut < m.modeShown, `${at}: the mode cut by ${m.modeCut}px, less than it shows`);
        else assert.equal(m.modeCut, 0, `${at}: the mode's words whole`);
      });
    });
  }
}

test('where the / button has no room after the model\'s name, the buttons that went up there go into the … button\'s menu, the last first, until it has: an OpenCode page in a side bar 240px wide', () => {
  for (const ring of [false, true]) {
    const row = narrowRow({ width: 193, page: 'OpenCode', parts: PAGES.OpenCode(ring) });
    const steps = F.lower(row.look);
    const lines = row.lines(steps).map((l) => l.filter((n) => n !== 'spacer'));
    assert.deepEqual(lines, ring ? [['model', 'slash', 'ring', 'more'], ['attach', 'send']] : [['model', 'slash', 'info', 'more'], ['attach', 'send']], JSON.stringify({ steps, lines }));
    assert.equal(row.look(steps).modeCut, 0, 'Ask before edits whole');
    assert.ok(steps.includes('more-swap2') && steps[steps.length - 1] === 'menu', `the second button gone up went into the menu, then / went up (${steps})`);
  }
  assert.deepEqual(F.SWAPS, ['more-swap', 'more-swap2', 'more-swap3', 'more-swap4']);
});

test("a Codex page's information, Focus view and sound buttons go into the … button's menu where the narrow row has no room for them, rather than giving way at a fixed width", () => {
  const CHROME = read('media', 'codex-chrome.css');
  assert.doesNotMatch(CHROME, /@container tools \(width < 202px\)/, 'no width at which they leave the row');
  assert.doesNotMatch(CHROME, /:is\(#infoBtn, #focusBtn, #sound\) \{\n\s*display: none;/);
  assert.match(CHROME, /body\.cx-chrome #tools\[data-lowered\] #ideCtx \{\n\s*order: 2;\n\s*\}/, 'IDE context stays right after the model\'s name');
  const SCRIPT = read('media', 'composer-fit.js');
  assert.match(SCRIPT, /const own = \(\) => OWN\.map\(\(id\) => document\.getElementById\(id\)\)\.filter\(\(e\) => e && e\.parentElement === tools\);/, 'on every page');
});

test('the … button shows while its menu lists any button, the buttons in it are left out of the row, and it goes up after what went up before it', () => {
  const CSS = chatText.style();
  assert.match(CSS, /\n#tools > #toolsMore \{\n\s*display: none;\n\}/);
  assert.match(CSS, /\n#tools\[data-more\] > #toolsMore \{\n\s*display: inline-flex;\n\}/);
  assert.match(CSS, /\n#tools > \[data-folded\] \{\n\s*display: none;\n\}/);
  assert.match(CSS, /body\[data-agent\] #tools\[data-lowered\] > #toolsMore\[data-up\] \{\n\s*order: 3;\n\s*\}/);
  /* The history and changes buttons, which give way where the row is narrow, say so to the script. */
  assert.match(CSS, /@container tools \(max-width: 290px\) \{\n\s*body\[data-agent\] #tools \.cl-review \{\n\s*display: none;\n\s*--given-way: 1;/);
  assert.match(CSS, /@container tools \(max-width: 250px\) \{\n\s*body\[data-agent\] #tools #historyBtn \{\n\s*display: none;\n\s*--given-way: 1;/);
  assert.match(CSS, /#subMenu, #toolsMenu \{/, 'its menu drawn as the subagent filter\'s');
  /* Where the history button is hidden at every width, it has not given way, and the menu does not list it: on a page
     with the header, over chat.css's narrow-row rule by its ids, and on a Codex page, by coming after it. */
  assert.match(CSS, /\n#pageHead ~ #bottom #tools #historyBtn \{\n\s*display: none;\n\s*--given-way: 0;\n\}/);
  const CHROME = read('media', 'codex-chrome.css');
  assert.match(CHROME, /\nbody\.cx-chrome #tools #historyBtn \{\n\s*display: none;\n\s*--given-way: 0;\n\}/);
  const files = read('src', 'ui', 'page-files.js');
  assert.ok(files.indexOf("['media', 'codex-chrome.css']") > files.indexOf("['media', 'chat.css']"), 'codex-chrome.css after chat.css');
  const SCRIPT = read('media', 'composer-fit.js');
  assert.match(SCRIPT, /more\.id = 'toolsMore';[\s\S]*more\.setAttribute\('aria-haspopup', 'menu'\);/);
  assert.match(SCRIPT, /menu\.setAttribute\('role', 'menu'\);/);
  assert.match(SCRIPT, /e\.hasAttribute\('data-folded'\) \|\| \(\(e\.id === 'historyBtn' \|\| e\.classList\.contains\('cl-review'\)\) && givenWay\(e\)\)/, 'it lists the folded buttons and those given way');
  /* Each name, with the check after it, fits the menu's least width of 160px at the chat's 13px: none as long as the
     button's own hover. */
  const names = /const NAMES = Object\.freeze\(\{([^}]*)\}\);/.exec(SCRIPT);
  assert.ok(names, 'the menu names the buttons');
  for (const [, name] of names[1].matchAll(/'([^']+)'(?=[,\s]|$)/g)) if (!/Btn$|^sound$/.test(name)) assert.ok(name.length <= 26, `"${name}" is short`);
  assert.match(SCRIPT, /const choose = \(r\) => \{ const b = r && r\._button; closeMenu\(true\); if \(b\) b\.click\(\); \};/, 'a row clicks its button');
  assert.match(SCRIPT, /document\.addEventListener\('keydown', \(e\) => \{ if \(!menu\.hidden && e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); closeMenu\(true\); \} \}, true\);/,
    'Esc closes it before the page\'s Esc stops the turn');
  /* The information box opens over the … button while the ℹ button is in its menu. */
  assert.match(chatText.script(), /const anchor = infoBtn\.getClientRects\(\)\.length \? infoBtn : \$\('toolsMore'\) \|\| infoBtn;/);
});
