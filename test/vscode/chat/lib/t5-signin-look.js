// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours and keys of a Claude Code conversation's sign-in page, for test/vscode/chat/run.js on the fake backend
 * (step claude-signin-look), as the Claude Code panel's new look has them. The conversation runs on a channel with no
 * sign-in whose program is t5-signin's launcher named claude, so the page shows and a way in opens VS Code's terminal.
 *
 *   - Claude.ai subscription's card is filled in the page's deeper orange mixed with 8% black, about RGB 179, 77, 31, with white
 *     words; the clay matches the page's send button.
 *   - The line under Anthropic Console is the panel's quiet ink, which this step works out from the theme's foreground
 *     and the page's background with the panel's formula, independently of the page's CSS, and compares.
 *   - Tab from the heading puts the focus on the first way in, ringed in the page's accent, 1px wide, 2px outside it.
 *   - Ctrl+F (Cmd+F on macOS), with the keyboard in the page or on the tab's title, opens no Find in session bar: the
 *     panel shows no conversation under its sign-in page, so it has no bar then. In the page the key goes to VS Code,
 *     whose own find box opens over the tab; the step closes it with VS Code's command.
 *   - Picking Claude.ai subscription shows "Signing in…" with the heading focused; once the terminal is open and has
 *     the keyboard, the step is drawn again under the same heading. Back in the page with nothing focused, as after a
 *     click on an empty part of it, Esc is Back (the ways in, with the heading focused); with nothing focused again,
 *     Esc is Cancel, which shows the conversation with the message box focused.
 *   - The ring before "Signing in…" is the panel's working mark: the page's Claude edge (chat.css --cc-edge) mixed half
 *     and half with the white overlay the panel puts on a mid-dark page, worked out here without the page's CSS.
 *   - A Find in session bar that is open when a turn refused for lack of a sign-in brings the sign-in page back closes
 *     along with the conversation under it, and stays closed after the page's Cancel shows the conversation again.
 *
 * The step runs on Linux and macOS, as claude-signin does: its channel's program is a shell script.
 */
const path = require('path');
const { helpers, frameWith } = require('./window');
const { launcher, readSignIn } = require('./t5-signin');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;

const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Look';
const TERMINAL = `Claude Code: Sign In (${CHANNEL})`;
const TERMINAL_LINE = 'Complete the sign-in in the terminal.';
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
/* VS Code's find box over a webview, shown (as test/vscode/chat/lib/claude-find.js reads it). */
const VSCODE_FIND = '.simple-find-part-wrapper .simple-find-part.visible';
const NO_SIGN_IN = Object.freeze({ CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0',
  ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '' });
/* The clay of Claude Code's buttons, mixed with 8% black for the main card. */
const CLAY = palette.rgb(palette.colour('claude-code', 'deep'));
const MAIN = CLAY.map((c) => c * 0.92);

/* In the page: the colours of the sign-in page as drawn, and the quiet ink the panel's formula gives for the theme's
   foreground and the page's background, worked out here in Oklab. Colours are [r, g, b] in 0-255. */
function measure() {
  const box = document.getElementById('clSignIn');
  const probe = document.createElement('span');
  document.body.append(probe);
  const parse = (c) => {
    let m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) return m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map(Number);
    m = /^color\(srgb ([^)]+)\)$/.exec(c);
    if (m) return m[1].split(/[\s/]+/).filter(Boolean).slice(0, 3).map((x) => Number(x) * 255);
    /* Any other colour (oklab, oklch) as a canvas draws it. */
    if (!c) return null;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#000';
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    return [...cx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  };
  const colourOf = (css) => { probe.style.color = ''; probe.style.color = css; return getComputedStyle(probe).color; };
  const rootStyle = getComputedStyle(box);
  const fgText = rootStyle.getPropertyValue('--vscode-foreground').trim();
  const bgText = rootStyle.getPropertyValue('--signin-bg').trim();
  const fg = parse(colourOf(fgText));
  const bg = parse(colourOf(bgText));
  const accent = colourOf('var(--at-accent)');
  const edge = parse(colourOf('var(--cc-edge, var(--palette-claude-code-icon))'));
  /* The editor's background, and the raised surface the panel works out from it. */
  const editor = parse(colourOf('var(--vscode-editor-background)'));
  const raised = parse(colourOf('oklab(from var(--vscode-editor-background) max(l + .05, .195) a b / 1)'));
  probe.remove();
  /* sRGB 0-1 to Oklab and back. */
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (c) => (Math.abs(c) <= 0.0031308 ? 12.92 * c : Math.sign(c) * (1.055 * Math.abs(c) ** (1 / 2.4) - 0.055));
  const toOk = (rgb) => {
    const [r, g, b] = rgb.map((x) => lin(x / 255));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  };
  const fromOk = ([L, A, B]) => {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(gam);
  };
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  /* The alpha of the faint light over the page: none on a page darker than .245 or lighter than .6. */
  const liftOf = (g) => clamp((g[0] - 0.245) * 8, 0, 0.3) * clamp((0.6 - g[0]) * 20, 0, 1);
  /* The working mark: the edge and that light mixed half and half, its alpha then made whole. */
  let working = null;
  if (edge && bg) { const lift = liftOf(toOk(bg)); working = edge.map((x) => (x * 0.5 + 255 * 0.5 * lift) / (0.5 + 0.5 * lift)); }
  let quiet = null;
  if (fg && bg && document.body.classList.contains('vscode-dark')) {
    const f = toOk(fg);
    const g = toOk(bg);
    const primary = [Math.max(f[0], clamp((f[0] - 0.45) * 1000, 0, 0.79)), f[1], f[2]];
    const faded = primary.map((v, i) => 0.8 * v + 0.2 * g[i]);
    const held = fromOk([Math.min(faded[0], 0.72), faded[1], faded[2]]);
    const lift = liftOf(g);
    const alpha = 0.67 + 0.33 * lift;
    quiet = held.map((c) => ((c * 0.67 + 0.33 * lift) / alpha) * 255);
  }
  const card = box.querySelector('.signin-method.main');
  const other = [...box.querySelectorAll('.signin-method')].find((m) => !m.classList.contains('main') && /Anthropic Console/.test(m.textContent));
  const c = (el, prop, pseudo) => (el ? getComputedStyle(el, pseudo || null)[prop] : '');
  const busy = box.querySelector('.signin-signing .signin-busy');
  const way = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('signin-way') ? document.activeElement : null;
  return {
    theme: [...document.body.classList].filter((x) => /^vscode-/.test(x)).join(' '),
    clay: getComputedStyle(document.body).getPropertyValue('--cc-clay').trim(),
    fg: fgText, bg: bgText, accent,
    main: parse(c(card, 'backgroundColor')), mainText: c(card, 'backgroundColor'),
    mainLabel: parse(c(card && card.querySelector('.signin-way'), 'color')), mainNote: parse(c(card && card.querySelector('.signin-note'), 'color')),
    note: parse(c(other && other.querySelector('.signin-note'), 'color')), noteText: c(other && other.querySelector('.signin-note'), 'color'),
    quiet, editor, raised, ground: parse(c(box, 'backgroundColor')), otherFill: parse(c(other, 'backgroundColor')),
    working, spinner: parse(c(busy, 'borderLeftColor', '::before')), spinnerText: c(busy, 'borderLeftColor', '::before'), spinnerTop: c(busy, 'borderTopColor', '::before'),
    focused: way ? way.textContent.trim() : '',
    ring: way ? { color: c(way, 'outlineColor', '::after'), width: c(way, 'outlineWidth', '::after'), offset: c(way, 'outlineOffset', '::after'), visible: way.matches(':focus-visible') } : null,
  };
}

/* In the page: where its keyboard is, keeping the heading of the first read so that a later read can tell whether it
   is still the same element. */
function focusNow() {
  const box = document.getElementById('clSignIn');
  const logo = box ? box.querySelector('.signin-logo') : null;
  if (logo && !window.signInLookHeading) window.signInLookHeading = logo;
  const a = document.activeElement;
  return { on: a ? a.tagName : '', onLogo: !!logo && a === logo, sameLogo: !!logo && logo === window.signInLookHeading,
    onInput: !!a && a.id === 'input', hasFocus: document.hasFocus(), view: box && !box.hidden ? ((box.querySelector('.signin-page') || {}).className || '') : '' };
}
/* In the page: the focus off whatever has it, onto nothing (the body). */
const toNothing = () => { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); return document.activeElement === document.body; };

const near = (a, b, d) => !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= d);
const round = (a) => (a ? a.map((x) => Math.round(x * 10) / 10) : a);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  if (process.platform === 'win32') {
    console.log('  note  claude-signin-look runs on Linux and macOS: its channel needs a program named claude, which on Windows would be a .cmd launcher');
    return;
  }
  const { setting, exec, viaUi } = helpers(call);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const terminals = () => call('return vscode.window.terminals.filter((x) => x.name === arg).length;', TERMINAL).catch(() => 0);
  const closeTerminals = () => call('const ts = vscode.window.terminals.filter((x) => x.name === arg); for (const x of ts) x.dispose(); return ts.length;', TERMINAL).catch(() => 0);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const program = launcher(path.join(root, 'claude-signin-look-bin'), path.join(root, 'claude-signin-look-auth.log'));
  let id = '';
  try {
    await setting('agentTower.chat.claude.channels', [{ name: CHANNEL, program, args: [], env: { ...NO_SIGN_IN, CLAUDE_STAND_IN_LOG: path.join(root, 'claude-signin-look.jsonl') } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    if (!check(!!trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trusted)) return;
    const known = ((await tabs()) || []).map((x) => x.id);
    await exec('agentTower.chat.newClaudeConversation');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!check(!!id, 'New Claude Code Conversation opens a tab of its own', await tabs())) return;
    const f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, "its chat page is a Claude Code conversation's", id)) return;
    const shown = await until(async () => { const r = await f.evaluate(readSignIn); return r.shown && r.ways.length ? r : null; }, 30000);
    if (!check(!!shown, 'with no sign-in found the page is the sign-in page', await f.evaluate(readSignIn))) return;

    // L1. The colours, with the pointer off the page.
    await f.hover('#clSignIn .signin-logo').catch(() => {});
    await page.mouse.move(24, 600).catch(() => {});
    await until(async () => !(await page.locator('.workbench-hover-container').first().isVisible().catch(() => false)) || null, 5000);
    const m = await f.evaluate(measure);
    console.log(`  note  sign-in page colours in ${m.theme}: foreground ${m.fg}, page ${m.bg}; main card ${m.mainText}, line under Anthropic Console ${m.noteText}, the panel's formula ${JSON.stringify(round(m.quiet))}`);
    check(m.clay === palette.colour('claude-code', 'deep') && near(m.main, MAIN, 1), 'Claude.ai subscription\'s card is the page\'s deeper orange with 8% black, about RGB 179, 77, 31, not the theme\'s button colour', m);
    check(near(m.mainLabel, [255, 255, 255], 0.5) && near(m.mainNote, [255, 255, 255], 0.5), 'its name and its line are white', m);
    check(!!m.quiet && near(m.note, m.quiet, 1.5), 'the line under Anthropic Console is the panel\'s quiet ink for this theme\'s foreground and page', m);
    check(near(m.ground, m.editor, 0.5) && near(m.otherFill, m.raised, 1),
      'in an editor tab the page is on the editor\'s background, as the conversation\'s page there, and the framed box is raised from it', { ground: m.ground, editor: m.editor, fill: m.otherFill, raised: m.raised });
    await shot('claude-signin-look-01-page', { features: ['claude-signin-look'], part: EDITOR,
      expect: 'A Claude Code chat tab whose whole page is the sign-in page: the Claude Code panel\'s pixel-art welcome art, under it the heading, Claude Code\'s official wordmark, "How do you want to sign in?", then the "Claude.ai subscription" card with "Individual, Team, or Enterprise" under it, both white on a filled terracotta-orange card (Claude\'s clay, a little darker than the orange of Claude Code\'s own buttons), not blue; under it one framed box of "Anthropic Console" and "Bedrock, Foundry, or Vertex", their names in near-white bold and the lines under them in a mid grey, lighter than the darker grey of VS Code\'s descriptions; then a small outlined "Cancel". No ring around any card, no message box and no red text.' });

    // L2. Tab from the heading: the focus on the first way in, ringed in the page's accent.
    const atShow = await f.evaluate(focusNow);
    check(atShow.onLogo, 'the heading has the focus when the page shows', atShow);
    await f.locator('#clSignIn .signin-logo').first().click();
    await page.keyboard.press('Tab');
    const tabbed = await until(async () => { const r = await f.evaluate(measure); return r.focused ? r : null; }, 5000);
    const ring = tabbed && tabbed.ring;
    check(!!ring && tabbed.focused === 'Claude.ai subscription' && ring.visible && ring.color === tabbed.accent && SP.isEdge(ring.width, 1, PX) && SP.isEdge(ring.offset, 2, PX),
      'Tab puts the focus on Claude.ai subscription, ringed 1px in the page\'s accent 2px outside the card', tabbed || await f.evaluate(measure));

    // L2b. Ctrl+F on the sign-in page: no Find in session bar; in the page the key is VS Code's.
    const barShown = () => f.evaluate(() => { const b = document.getElementById('claudeFind'); return !!b && !b.hidden; });
    const vscodeFind = () => page.locator(VSCODE_FIND).count();
    await f.locator('#clSignIn .signin-logo').first().click();
    await page.keyboard.press(FIND_KEY);
    const boxed = await until(async () => ((await vscodeFind()) > 0) || null, 5000);
    check(!(await barShown()), 'Ctrl+F with the keyboard in the sign-in page opens no Find in session bar', await barShown());
    check(!!boxed, "the key goes to VS Code, whose own find box opens over the tab", await vscodeFind());
    check((await f.evaluate(readSignIn)).shown, 'and the sign-in page stays', await f.evaluate(readSignIn));
    await page.mouse.move(24, 600).catch(() => {});
    await shot('claude-signin-look-03-find', { features: ['claude-signin-look'], part: EDITOR,
      expect: 'The same sign-in page with VS Code\'s own find box open at the top right of the tab: a small field with the placeholder "Find", greyed up and down arrows and a close button. No "Find in session" bar of the page\'s, which would be a row with a magnifier and the placeholder "Find in session" under the tab\'s title; the sign-in page is all there under VS Code\'s box.' });
    await call('await vscode.commands.executeCommand("editor.action.webvieweditor.hideFind"); return true;').catch(() => {});
    check(!!await until(async () => ((await vscodeFind()) === 0) || null, 5000), "VS Code's command closes its find box again", await vscodeFind());
    await page.locator(`${EDITOR} .tabs-container .tab.active`).first().focus();
    await sleep(500);
    await page.keyboard.press(FIND_KEY);
    await sleep(800);
    const titled = { bar: await barShown(), vscodeBox: await vscodeFind() };
    console.log(`  note  Ctrl+F with the tab's title focused: the page's bar ${titled.bar ? 'opened' : 'did not open'}, VS Code's find box ${titled.vscodeBox ? 'opened' : 'did not open'}`);
    check(!titled.bar, "Ctrl+F with the tab's title focused opens no Find in session bar either: Find in Conversation does not take the key", titled);
    await call('await vscode.commands.executeCommand("editor.action.webvieweditor.hideFind"); return true;').catch(() => {});
    await until(async () => ((await vscodeFind()) === 0) || null, 5000);
    await f.locator('#clSignIn .signin-logo').first().click();

    // L3. Signing in: the heading is the page's focus at once; the terminal then takes the keyboard, and the heading is
    // still the same element. The step notes where the page's focus is then and each time the heading lost it.
    await f.evaluate(() => {
      const logo = document.querySelector('#clSignIn .signin-logo');
      window.signInLookBlurs = [];
      logo.addEventListener('blur', () => window.signInLookBlurs.push({ hasFocus: document.hasFocus(), at: Math.round(performance.now()) }));
      /* Reads where the focus is after the click is handled; the document's click listeners get the click after the
         card's button does. */
      document.addEventListener('click', () => {
        const a = document.activeElement;
        window.signInLookPicked = { on: a ? a.tagName : '', onLogo: a === document.querySelector('#clSignIn .signin-logo') };
      }, { once: true });
    });
    await viaUi('agentTower.chat.signIn', () => f.locator('#clSignIn .signin-way', { hasText: 'Claude.ai subscription' }).first().click());
    const picked = await f.evaluate(() => window.signInLookPicked || { on: '', onLogo: false });
    const pending = await until(async () => { const r = await f.evaluate(readSignIn); return r.shown && r.busy === 'Signing in…' && r.note === TERMINAL_LINE ? r : null; }, 20000);
    check(!!pending && JSON.stringify(pending.buttons) === JSON.stringify(['Back']), `Claude.ai subscription shows "Signing in…" and "${TERMINAL_LINE}" with Back`, pending || await f.evaluate(readSignIn));
    const spin = await f.evaluate(measure);
    console.log(`  note  the ring before "Signing in…": ${spin.spinnerText}, its gap ${spin.spinnerTop}; the panel's working mark for this page ${JSON.stringify(round(spin.working))}`);
    check(!!spin.working && near(spin.spinner, spin.working, 1.5) && spin.spinnerTop === 'rgba(0, 0, 0, 0)',
      'the ring before "Signing in…" is the panel\'s working mark: the page\'s Claude edge mixed half and half with the faint light, with its turning gap', spin);
    check(!!await until(async () => (await terminals()) === 1 || null, 10000), `VS Code's terminal "${TERMINAL}" opens`, await terminals());
    await sleep(500);
    const signing = await f.evaluate(focusNow);
    const blurs = await f.evaluate(() => window.signInLookBlurs);
    console.log(`  note  just after the pick the page's focus was on ${picked.on}${picked.onLogo ? ' (the heading)' : ''}; with the terminal open it is on ${signing.on}${signing.onLogo ? ' (the heading)' : ''}, the page ${signing.hasFocus ? 'with' : 'without'} the keyboard; the heading lost the focus ${blurs.length} time(s): ${JSON.stringify(blurs)}`);
    check(picked.onLogo, 'picking a way in puts the page\'s focus on the heading of "Signing in…"', picked);
    check(signing.sameLogo && /\bpending\b/.test(signing.view), 'once the terminal is open, "Signing in…" is drawn again under the same heading', signing);

    // L4. A click on an empty part of the page leaves nothing focused; Esc then is Back.
    await f.locator('#clSignIn').first().click({ position: { x: 3, y: 3 } });
    const clicked = await until(async () => { const r = await f.evaluate(focusNow); return r.hasFocus ? r : null; }, 5000) || await f.evaluate(focusNow);
    console.log(`  note  a click on an empty part of the page left the focus on ${clicked.on}${clicked.onLogo ? ' (the heading)' : ''}`);
    await f.evaluate(toNothing);
    const nothing = await f.evaluate(focusNow);
    check(nothing.on === 'BODY' && nothing.hasFocus, 'the click brings the keyboard back to the page, and the focus is then on nothing', { clicked, nothing });
    await page.keyboard.press('Escape');
    const back = await until(async () => { const r = await f.evaluate(focusNow); return /\bstart\b/.test(r.view) ? r : null; }, 5000);
    check(!!back && back.onLogo, 'Esc with nothing focused while signing in is Back: the ways in, the heading focused', back || await f.evaluate(focusNow));
    await page.mouse.move(24, 600).catch(() => {});
    await shot('claude-signin-look-02-back', { features: ['claude-signin-look'], part: EDITOR,
      expect: 'The same sign-in page back on its ways in after Esc: "How do you want to sign in?", the terracotta-orange "Claude.ai subscription" card, the framed box of "Anthropic Console" and "Bedrock, Foundry, or Vertex", and "Cancel". No "Signing in…", no spinner and no "Back" button.' });

    // L5. Esc with nothing focused on the ways in is Cancel.
    await f.locator('#clSignIn').first().click({ position: { x: 3, y: 3 } });
    await f.evaluate(toNothing);
    const again = await f.evaluate(focusNow);
    check(again.on === 'BODY' && again.hasFocus, 'on the ways in, the focus is on nothing again', again);
    await page.keyboard.press('Escape');
    const gone = await until(async () => { const r = await f.evaluate(focusNow); return !r.view ? r : null; }, 5000);
    check(!!gone && gone.onInput, 'Esc with nothing focused on the ways in is Cancel: the conversation, its message box focused', gone || await f.evaluate(focusNow));

    // L6. A Find in session bar open when a turn refused for want of a sign-in brings the sign-in page back closes with
    // the conversation under it, and stays closed after the page's Cancel.
    await page.keyboard.press(FIND_KEY);
    check(!!await until(async () => (await barShown()) || null, 5000), 'with the conversation showing, Ctrl+F opens the page\'s Find in session bar', await barShown());
    const words = '[turn:t5-signin-refused] Look';
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const refusedNow = await until(async () => { const r = await f.evaluate(readSignIn); return r.shown && r.error.length ? r : null; }, 30000);
    check(!!refusedNow, 'a turn the program refuses for want of a sign-in brings the sign-in page back', refusedNow || await f.evaluate(readSignIn));
    check(!!await until(async () => !(await barShown()) || null, 5000), 'and the Find in session bar that was open closes with the conversation under it', await barShown());
    await f.locator('#clSignIn .signin-button', { hasText: 'Cancel' }).first().click();
    const shownAgain = await until(async () => { const r = await f.evaluate(readSignIn); return !r.shown ? r : null; }, 10000);
    check(!!shownAgain && !(await barShown()), 'Cancel shows the conversation with the bar still closed', { shown: !!shownAgain, bar: await barShown() });
  } finally {
    await closeTerminals();
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, measure, focusNow, toNothing };
