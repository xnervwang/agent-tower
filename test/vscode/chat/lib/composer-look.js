// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's ground, edge and shadow on each agent's empty page, as the Claude Code panel's new look draws its
 * own, for test/vscode/chat/run.js on the stand-ins (a Claude Code conversation on helper/claude-stand-in.js, a Codex one
 * on test/fake-codex-app-server.js, an OpenCode one on the fake backend). Each page beside an empty editor group, at the
 * width the panel was measured at, in Dark Modern, Light Modern and Default High Contrast; every colour read as the
 * 8-bit sRGB a canvas paints it in and compared with the colour the panel's formula derives from the theme's colours,
 * worked out here (boxWant), a channel off by two at most:
 *
 *   the ground      the page's raised surface: the page's ground .05 lighter and at least .195 in a dark theme, white
 *                   40% into it in a light one, the page's own in high contrast
 *   the edge        1px of the page's mark 30% into the ground, the contrast border in high contrast; while the
 *                   focus is in the box, the mode's colour: Claude's orange on a Claude Code page
 *                   (its clay in a light theme), OpenCode's blue on an OpenCode page (deeper in a light theme),
 *                   the green of the extension icon on a Codex page (its deep green in a light theme), the theme's
 *                   accent in high contrast, which also rings the focused box 2px
 *   the modes       on a Claude Code page: the text colour with edits accepted, the accent in plan mode with 30% of it
 *                   in the edge at rest, the panel's error red with permissions bypassed; on an OpenCode page its build
 *                   mode with edits allowed as edits accepted
 *   no shadow, corners of 12px, on every page.
 *
 * A Claude Code conversation starts in Manual mode here (agentTower.chat.claude.initialPermissionMode set to manual
 * for the step and put back after), so that no auto mode line is docked over its box whatever mode an earlier step
 * picked: while that setting is empty a new conversation starts in the mode picked last (chat/src/host/
 * claude-settings.js), and in auto mode the line squares the box's top corners. That docked line is read on its own
 * (readDocked). It must sit as claude-permission-mode.js docks it, a .cl-mode-line just before the box in the dock.
 * Its edge matches the box's edge at rest and with the focus in the box (in high contrast the line keeps the contrast
 * border); its top corners are 12px and its bottom has no border. The box under it has square top corners and its
 * own 12px bottom corners (claude-mode-line-dock.css).
 *
 * And the context ring with 6% of the window in use: on a Claude Code or OpenCode page as the panel's new look draws its
 * ring, strokes of 1.75px on a circle 6px across, the track the text colour at 16% (the contrast border 0.75px in high
 * contrast), the share 6 hundredths of the circle from the top with flat ends in the panel's working mark: Claude's
 * orange (its clay in a light theme) half into the faint light that lifts a middling dark page, OpenCode's blue (a
 * deeper blue in a light theme) on an OpenCode page, in high contrast the plain orange or blue. A Codex page's ring is not told of any use here.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');

const REPO = path.join(__dirname, '..', '..', '..', '..');
const CODEX_STAND_IN = path.join(REPO, 'test', 'fake-codex-app-server.js');
const VIEW = 'agentTower.chat.chat';
const THEMES = { dark: 'Default Dark Modern', light: 'Default Light Modern', hc: 'Default High Contrast' };
const WORKBENCH = { dark: 'vs-dark', light: 'vs', hc: 'hc-black' };
const BODY = { dark: 'vscode-dark', light: 'vscode-light', hc: 'vscode-high-contrast' };
const THEME_NAMES = { dark: 'Dark Modern', light: 'Light Modern', hc: 'Default High Contrast' };
/* The width the Claude Code panel's page was measured at, and how far off this one's may land. */
const LOOK_WIDTH = 392;
const LOOK_SLACK = 4;
const NAMES = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
/* A Claude Code page's orange, the extension icon's, and its deeper orange in a light theme; in high contrast its ring
   is drawn in that orange too, written out there (claude-composer-footer.css --ring-mark). */
const ORANGE = palette.rgb(palette.colour('claude-code', 'icon'));
const CLAY = palette.rgb(palette.colour('claude-code', 'deep'));
/* OpenCode's blue, the bottom right block of Agent Tower's mark, and the deeper blue a light theme takes. */
const OC_BLUE = palette.rgb(palette.colour('opencode', 'icon'));
const OC_DEEP = palette.rgb(palette.colour('opencode', 'deep'));
/* A Codex page's green, the lower left block of Agent Tower's mark, and the deep green a light theme takes. */
const CX_GREEN = palette.rgb(palette.colour('codex', 'icon'));
const CX_DEEP = palette.rgb(palette.colour('codex', 'deep'));
/* The colour each page draws its own marks in, in theme `which`, as its focused box's edge. */
function brandOf(agent, which) {
  if (agent === 'claude') return which === 'light' ? CLAY : ORANGE;
  if (agent === 'opencode') return which === 'light' ? OC_DEEP : OC_BLUE;
  if (agent === 'codex') return which === 'light' ? CX_DEEP : CX_GREEN;
  return null;
}
/* The panel's colour of a box whose permissions are bypassed, from the theme's error colour, as its newLook.css works
   it out in a dark, a light, a high contrast and a high contrast light theme; given to a probe in the page. */
const ERROR_RED = {
  dark: 'oklch(from oklch(from oklch(from var(--vscode-errorForeground) l max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1) clamp(.65, l, .68) max(c, .19) h / 1) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))',
  light: 'oklch(from oklab(from oklch(from var(--vscode-errorForeground) max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1))) min(l, .55) a b / 1) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))',
  hc: 'oklch(from oklch(from oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1) clamp(.7, l, .78) max(c, .14) h / 1) l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))',
};

/* What the page shows of its message box, the focus put in it (`arg.focus`) or taken out of it first, and the mode
   select holding `arg.mode` (its value put back after) when the page offers that mode, or when `arg.offer` adds it for
   the reading, as the page offers it once the setting allows it (an option taken out again after): the theme's colours,
   the page's ground under the box, the box's ground, its edge as it shows over the ground, its corners, shadow and ring,
   and the colour `arg.probe` works out in the page. */
function readBox(arg) {
  const paint4 = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const over = (top, ground) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = ground; x.fillRect(0, 0, 1, 1); x.fillStyle = top; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const box = document.getElementById('composer'), input = document.getElementById('input'), select = document.getElementById('mode');
  if (!box || !input) return null;
  let modeWas = null, modeSet = false, added = null;
  if (arg.mode && arg.offer && select && ![...select.options].some((o) => o.value === arg.mode)) {
    added = document.createElement('option'); added.value = arg.mode; added.textContent = arg.mode; select.append(added);
  }
  if (arg.mode && select && [...select.options].some((o) => o.value === arg.mode)) { modeWas = select.value; select.value = arg.mode; modeSet = true; }
  if (arg.focus) input.focus(); else if (document.activeElement && box.contains(document.activeElement)) document.activeElement.blur();
  const root = getComputedStyle(document.documentElement);
  const theme = (n) => paint4(root.getPropertyValue(n).trim()).slice(0, 3);
  const under = (e) => { for (; e; e = e.parentElement) { const c = paint4(getComputedStyle(e).backgroundColor); if (c[3] === 255) return c.slice(0, 3); }
    return theme('--vscode-editor-background'); };
  const cs = getComputedStyle(box);
  let probe = null;
  if (arg.probe) { const s = document.createElement('span'); s.style.color = arg.probe; box.append(s); probe = paint4(getComputedStyle(s).color).slice(0, 3); s.remove(); }
  const out = { agent: document.body.dataset.agent || '', body: document.body.className, vw: document.documentElement.clientWidth,
    focused: box.matches(':focus-within'), mode: select ? select.value : '', modeSet, modes: select ? [...select.options].map((o) => o.value) : [],
    fg: theme('--vscode-foreground'), focusBorder: theme('--vscode-focusBorder'), contrast: theme('--vscode-contrastBorder'),
    page: under(box.parentElement), ground: paint4(cs.backgroundColor), image: cs.backgroundImage,
    edge: over(cs.borderTopColor, cs.backgroundColor), edges: [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].every((c) => c === cs.borderTopColor),
    width: cs.borderTopWidth, style: cs.borderTopStyle, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow,
    outline: cs.outlineStyle === 'none' ? 'none' : { width: cs.outlineWidth, style: cs.outlineStyle, color: paint4(cs.outlineColor).slice(0, 3), offset: cs.outlineOffset },
    probe, dot: 1 / window.devicePixelRatio,
    docked: [...box.parentElement.children].filter((e) => e !== box && e.matches('.cl-mode-line, .trust-line:not([hidden])') && e.getClientRects().length).map((e) => e.className) };
  if (modeSet) select.value = modeWas;
  if (added) added.remove();
  return out;
}

/* A Claude Code page's auto mode line docked over the box, the focus put in the box (`arg.focus`) or taken out of it
   first: the line the page docks there, or else one put just before the box in the dock as claude-permission-mode.js
   puts it, and taken out again after. Its edge at its top and side and the box's at its side and foot, each as it shows
   over its own ground, the line's bottom edge and top corners, and the box's top and bottom corners. */
function readDocked(arg) {
  const over = (top, ground) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = ground; x.fillRect(0, 0, 1, 1); x.fillStyle = top; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const box = document.getElementById('composer'), input = document.getElementById('input');
  const dock = box && box.parentElement;
  if (!box || !input || !dock || dock.id !== 'dock') return null;
  const had = dock.querySelector(':scope > .cl-mode-line');
  const line = had || document.createElement('div');
  if (!had) { line.className = 'cl-mode-line'; line.textContent = 'Auto mode is on'; box.before(line); }
  if (arg.focus) input.focus(); else if (document.activeElement && box.contains(document.activeElement)) document.activeElement.blur();
  const l = getComputedStyle(line), b = getComputedStyle(box);
  const out = { own: !had, focused: box.matches(':focus-within'), body: document.body.className,
    lineTop: over(l.borderTopColor, l.backgroundColor), lineSide: over(l.borderLeftColor, l.backgroundColor), lineBottom: l.borderBottomStyle,
    lineRadius: [l.borderTopLeftRadius, l.borderTopRightRadius], boxSide: over(b.borderLeftColor, b.backgroundColor),
    boxFoot: over(b.borderBottomColor, b.backgroundColor), boxTop: [b.borderTopLeftRadius, b.borderTopRightRadius], boxBottom: [b.borderBottomLeftRadius, b.borderBottomRightRadius] };
  if (!had) line.remove();
  return out;
}

/* The context ring after the page is told that `arg` (a head) holds: its circles' strokes, as 8-bit sRGB with alpha, their
   widths and radius, the share's dash, and the page's own ground, which the white overlay for a mid-dark page is worked
   out from. */
function readRing(arg) {
  const paint4 = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
    x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const ring = document.getElementById('ring');
  if (!ring) return null;
  if (arg && arg.head) window.postMessage({ type: 'update', items: [], head: arg.head }, '*');
  const track = ring.querySelector('.track'), fill = ring.querySelector('.fill');
  const t = getComputedStyle(track), s = getComputedStyle(fill), root = getComputedStyle(document.documentElement);
  return { track: paint4(t.stroke), trackWidth: t.strokeWidth, r: t.r, fill: paint4(s.stroke), fillWidth: s.strokeWidth, cap: s.strokeLinecap,
    dash: fill.getAttribute('stroke-dasharray'), pathLength: fill.getAttribute('pathLength'), shown: s.visibility !== 'hidden', full: ring.classList.contains('full'),
    page: paint4(getComputedStyle(document.body).getPropertyValue('--at-bg').trim() || root.getPropertyValue('--vscode-editor-background').trim()).slice(0, 3),
    label: ring.getAttribute('aria-label') || '' };
}

/* 8-bit sRGB to Oklab and back (Bjorn Ottosson's matrices). */
const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toByte = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
function oklab(rgb) {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function srgb([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(toByte);
}
const clamp = (lo, v, hi) => Math.min(hi, Math.max(lo, v));
/* `top` at opacity `a` over `ground`, as sRGB mixes them. */
const mix = (top, a, ground) => top.map((c, i) => Math.round(a * c + (1 - a) * ground[i]));

/*
 * The box the Claude Code panel's new look draws on page `v` (readBox's), in theme `which`, on `agent`'s page, in mode
 * `mode` (default, accept, plan): its ground, its edge at rest, its edge with the focus in it.
 */
/* The panel's text colour (the theme's, at a lightness of at least .79 in a dark theme and at most .5 in a light one) and
   its accent, from page `v`'s theme colours. */
function boxParts(v, which) {
  const F = oklab(v.fg);
  const primary = which === 'hc' ? v.fg : srgb([which === 'light' ? Math.min(F[0], Math.max(0.5, (F[0] - 0.73) * 1000)) : Math.max(F[0], clamp(0, (F[0] - 0.45) * 1000, 0.79)), F[1], F[2]]);
  const A = oklab(v.focusBorder);
  const accent = which === 'hc' ? v.focusBorder : srgb([which === 'light' ? clamp(0.4, A[0], 0.56) : clamp(0.64, A[0], 0.8), A[1], A[2]]);
  return { primary, accent };
}
function boxWant(v, which, agent, mode = 'default') {
  const G = v.page;
  let raised;
  if (which === 'hc') raised = G;
  else if (which === 'light') raised = mix([255, 255, 255], 0.4, G);
  else { const P = oklab(G); raised = srgb([Math.max(P[0] + 0.05, 0.195), P[1], P[2]]); }
  const { primary, accent } = boxParts(v, which);
  const hairline = which === 'hc' ? v.contrast : mix(primary, 0.19, raised);
  const brand = which !== 'hc' && brandOf(agent, which) || accent;
  const focus = mode === 'accept' ? (which === 'hc' ? accent : primary) : mode === 'plan' ? accent : brand;
  /* At rest the page's mark 30% into the raised surface, the accent's in plan mode; the contrast border in high
     contrast. */
  const rest = which === 'hc' ? hairline : mix(mode === 'plan' ? accent : brandOf(agent, which), 0.3, raised);
  return { raised, rest, focus };
}
/*
 * The ring the panel's new look draws on page `v` (readBox's) in theme `which` on `agent`'s page, its share from `r`
 * (readRing's page ground): the track's colour and alpha, the share's colour, the widths.
 */
function ringWant(v, r, which, agent) {
  const { accent, primary } = boxParts(v, which);
  /* The white overlay the panel puts on a mid-dark page: white at an alpha that depends on the page's lightness. */
  const L = oklab(r.page)[0];
  const lift = clamp(0, (L - 0.245) * 8, 0.3) * clamp(0, (0.6 - L) * 20, 1);
  const brand = brandOf(agent, which) || accent;
  /* Half the brand into the light, as sRGB mixes a colour with a see-through one, made opaque. */
  const mark = which === 'hc' ? brand : brand.map((c) => Math.round((0.5 * c + 0.5 * lift * 255) / (0.5 + 0.5 * lift)));
  return which === 'hc' ? { track: v.contrast, alpha: 255, trackWidth: '0.75px', fill: mark } : { track: primary, alpha: Math.round(0.16 * 255), trackWidth: '1.75px', fill: mark };
}
/* How ring `r` differs from `want`, as lines. */
function ringOff(r, want, agent) {
  if (!r) return ['no ring'];
  const off = [];
  const near = (a, b, d = 2) => !!a && !!b && a.every((c, i) => Math.abs(c - b[i]) <= d);
  if (!r.shown || r.dash !== '6 100' || r.pathLength !== '100') off.push(`the share's dash ${r.dash} of ${r.pathLength}${r.shown ? '' : ' hidden'}, the panel's 6 of 100`);
  if (r.cap !== 'butt') off.push(`the share's ends ${r.cap}, the panel's flat`);
  if (r.fillWidth !== '1.75px' || r.r !== '6px') off.push(`strokes of ${r.fillWidth} on a circle of ${r.r}, the panel's 1.75px on 6px`);
  if (r.fill[3] !== 255 || !near(r.fill.slice(0, 3), want.fill)) off.push(`the share rgba(${r.fill}), the panel's rgb(${want.fill})`);
  if (r.trackWidth !== want.trackWidth) off.push(`the track ${r.trackWidth} wide, the panel's ${want.trackWidth}`);
  if (Math.abs(r.track[3] - want.alpha) > 2 || !near(r.track.slice(0, 3), want.track, want.alpha < 255 ? 8 : 2)) off.push(`the track rgba(${r.track}), the panel's rgb(${want.track}) at ${want.alpha}`);
  if (r.full) off.push('marked full');
  return off;
}

/* How box `v` differs from `want`, as lines; none when it does not. `focused` says which edge is the one to compare.
   The edge's and the ring's widths and the ring's offset are compared as the screen draws them (screen-px.js): in a
   window zoomed out, as on a macOS runner, a 1px edge is one screen pixel, 1.44px at level -2. */
function boxOff(v, want, which, focused) {
  if (!v) return ['no message box'];
  const off = [];
  const near = (a, b) => !!a && !!b && a.every((c, i) => Math.abs(c - b[i]) <= 2);
  const dot = typeof v.dot === 'number' && v.dot > 0 ? v.dot : 1;
  if (v.focused !== focused) off.push(focused ? 'the focus is not in the box' : 'the focus is still in the box');
  if (v.ground[3] !== 255 || !near(v.ground.slice(0, 3), want.raised)) off.push(`the ground rgba(${v.ground}), the panel's rgb(${want.raised})`);
  if (v.image !== 'none') off.push(`a background image ${v.image}`);
  const edge = focused ? want.focus : want.rest;
  if (!near(v.edge, edge)) off.push(`the edge rgb(${v.edge}) over the ground, the panel's rgb(${edge})`);
  if (!v.edges) off.push('the four sides of the edge differ');
  if (!SP.isEdge(v.width, 1, dot) || v.style !== 'solid') off.push(`the edge ${v.width} ${v.style}, the panel's 1px solid`);
  if (v.radius !== '12px') off.push(`corners of ${v.radius}, the panel's 12px`);
  if (v.shadow !== 'none') off.push(`the shadow ${v.shadow}, the panel's none`);
  const ring = which === 'hc' && focused;
  if (ring && (v.outline === 'none' || !SP.isEdge(v.outline.width, 2, dot) || v.outline.style !== 'solid' || !SP.isEdge(-parseFloat(v.outline.offset), 1, dot) || !near(v.outline.color, edge))) {
    off.push(`the ring ${JSON.stringify(v.outline)}, the panel's 2px solid rgb(${edge}) 1px inside`);
  }
  if (!ring && v.outline !== 'none') off.push(`a ring ${JSON.stringify(v.outline)}, the panel's none`);
  return off;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const claudeWas = await k.channels();
  /* The mode a new Claude Code conversation starts in, pinned to Manual for the step. */
  const START_MODE = 'claude.initialPermissionMode';
  const startWas = await call(`return vscode.workspace.getConfiguration("agentTower.chat").inspect("${START_MODE}").globalValue;`);
  const startIn = (v) => call(`await vscode.workspace.getConfiguration("agentTower.chat").update("${START_MODE}", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;`, v);
  /* An OpenCode page's modes, pinned for the step to those it offers with agentTower.chat.opencode.askPermissions on
     (off by default): Ask before edits, and Edit automatically, whose look the step checks. */
  const ASKS = 'opencode.askPermissions';
  const asksWas = await call(`return vscode.workspace.getConfiguration("agentTower.chat").inspect("${ASKS}").globalValue;`);
  const asksIn = (v) => call(`await vscode.workspace.getConfiguration("agentTower.chat").update("${ASKS}", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;`, v);
  const codexWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = async (which) => {
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', THEMES[which]);
    await until(() => page.evaluate((c) => { const wb = document.querySelector('.monaco-workbench'); return !!wb && wb.classList.contains(c); }, WORKBENCH[which]), 10000);
    await sleep(600);
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const clear = () => call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const oneGroup = () => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{}] }); return true;').catch(() => {});
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const share = (px) => page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
    return all > 0 ? Math.min(0.8, Math.max(0.1, w / all)) : 0.25; }, px);
  /* The leftmost editor group, the chat's, marked for its pictures. */
  const markGroup = () => page.evaluate(() => {
    const groups = [...document.querySelectorAll('#workbench\\.parts\\.editor .editor-group-container')];
    for (const g of groups) g.removeAttribute('data-test-look');
    const left = groups.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)[0];
    if (left) left.setAttribute('data-test-look', '');
    return !!left;
  });
  const standDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composer-look-'));
  const codexHome = path.join(standDir, 'codex-home');
  fs.mkdirSync(codexHome);
  const made = [];
  /* New Claude Code, Codex and OpenCode Conversation. */
  const openNew = {
    claude: () => call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'),
    codex: () => call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'),
    opencode: () => call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");'),
  };
  /* The pictures, by page and theme. */
  const SHOTS = {
    'claude dark': (o) => shot('composer-look-01-claude-dark', o),
    'claude dark rest': (o) => shot('composer-look-02-claude-dark-rest', o),
    'claude dark plan': (o) => shot('composer-look-03-claude-dark-plan', o),
    'claude light': (o) => shot('composer-look-04-claude-light', o),
    'claude hc': (o) => shot('composer-look-05-claude-hc', o),
    'codex dark': (o) => shot('composer-look-06-codex-dark', o),
    'codex light': (o) => shot('composer-look-07-codex-light', o),
    'codex hc': (o) => shot('composer-look-08-codex-hc', o),
    'opencode dark': (o) => shot('composer-look-09-opencode-dark', o),
    'opencode light': (o) => shot('composer-look-10-opencode-light', o),
    'opencode hc': (o) => shot('composer-look-11-opencode-hc', o),
  };
  const picture = async (key, expect) => {
    await page.mouse.move(5, 5);
    await clear();
    await markGroup();
    await SHOTS[key]({ on: page, part: '[data-test-look]', features: ['composer look'], expect });
  };
  try {
    await k.standIn('Stand-in composer look', '', path.join(root, 'composer-look-claude.jsonl'));
    await k.setting('agentTower.chat.codex.channels',
      [{ name: 'Stand-in', program: process.execPath, args: [CODEX_STAND_IN], env: { FAKE_CODEX_LOG: path.join(standDir, 'codex.jsonl'), CODEX_HOME: codexHome } }]);
    await startIn('manual');
    await asksIn(true);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'composer look: the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await clear();

    for (const agent of ['claude', 'codex', 'opencode']) {
      await oneGroup();
      const known = ((await tabs()) || []).map((x) => x.id);
      await openNew[agent]();
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!check(!!id, `composer look: New ${NAMES[agent]} Conversation opens an empty page`, await tabs())) continue;
      made.push(id);
      /* The chat's group LOOK_WIDTH wide beside an empty one: the share of the editor area for it, set again from the
         width it took. */
      let f = null, vw = 0;
      for (let tries = 0, left = await share(LOOK_WIDTH); tries < 3; tries++) {
        await layout(left);
        f = await until(() => k.pageOf(id), 30000);
        vw = f ? await until(() => f.evaluate(() => document.documentElement.clientWidth).catch(() => 0), 5000) || 0 : 0;
        if (!vw || Math.abs(vw - LOOK_WIDTH) <= LOOK_SLACK) break;
        left = Math.min(0.8, Math.max(0.1, left * LOOK_WIDTH / vw));
      }
      if (!check(!!f && Math.abs(vw - LOOK_WIDTH) <= LOOK_SLACK, `composer look: the new ${NAMES[agent]} conversation's page is about ${LOOK_WIDTH} pixels wide`, { vw })) { await closeTab(id); continue; }
      const said = await f.evaluate(() => document.body.dataset.agent || '').catch(() => '');
      check(said === NAMES[agent], `composer look: its page is a ${NAMES[agent]} conversation's`, said);
      if (agent === 'claude') {
        const start = await until(async () => { const x = await f.evaluate(readBox, { focus: false }).catch(() => null); return x && x.mode === 'default' && !x.docked.length ? x : null; }, 15000, 300)
          || await f.evaluate(readBox, { focus: false }).catch(() => null);
        check(!!start && start.mode === 'default' && !start.docked.length,
          'composer look: the new Claude Code conversation starts in Manual mode, as the setting names it for the step, with no line docked over its box', start && { mode: start.mode, docked: start.docked });
      }

      for (const which of ['dark', 'light', 'hc']) {
        await theme(which);
        await until(() => f.evaluate((c) => document.body.classList.contains(c), BODY[which]).catch(() => false), 15000);
        const where = `${THEME_NAMES[which]}, a ${NAMES[agent]} page`;
        /* The box at rest and with the focus in it, each read until it settles as the panel draws it. */
        const read = async (focus, mode = '', modeName = 'default') => {
          let seen = null;
          const got = await until(async () => {
            seen = await f.evaluate(readBox, { focus, mode }).catch(() => null);
            return seen && seen.body.split(' ').includes(BODY[which]) && !boxOff(seen, boxWant(seen, which, agent, modeName), which, focus).length ? seen : null;
          }, 8000, 300);
          return got || seen;
        };
        const rest = await read(false);
        const restWant = rest && boxWant(rest, which, agent);
        check(!!rest && !boxOff(rest, restWant, which, false).length,
          `composer look, ${where}, ${rest ? rest.vw : '?'} pixels wide: the box at rest has the raised surface, the edge tinted with the page's mark, 12px corners and no shadow`,
          { off: rest ? boxOff(rest, restWant, which, false) : null, seen: rest, want: restWant });
        const focused = await read(true);
        const focusWant = focused && boxWant(focused, which, agent);
        check(!!focused && !boxOff(focused, focusWant, which, true).length,
          `composer look, ${where}: with the focus in the box its edge is ${agent === 'claude' && which !== 'hc' ? 'Claude\'s ' + (which === 'light' ? 'clay' : 'orange') : agent === 'opencode' && which !== 'hc' ? 'OpenCode\'s ' + (which === 'light' ? 'deeper blue' : 'blue') : agent === 'codex' && which !== 'hc' ? 'Codex\'s ' + (which === 'light' ? 'deep green' : 'green') : 'the theme\'s accent'}${which === 'hc' ? ', ringed 2px' : ''}, with no shadow`,
          { off: focused ? boxOff(focused, focusWant, which, true) : null, seen: focused, want: focusWant });
        if (rest && focused) {
          console.log(`  note  composer look, ${agent} ${which}, ${rest.vw}px: page rgb(${rest.page}) ground rgb(${rest.ground.slice(0, 3)}) edge rgb(${rest.edge}) focused rgb(${focused.edge}) `
            + `ring ${JSON.stringify(focused.outline)} shadow ${focused.shadow}; theme fg rgb(${rest.fg}) focusBorder rgb(${rest.focusBorder}) contrastBorder rgb(${rest.contrast})`);
        }
        const modeChecks = agent === 'claude' ? [['acceptEdits', 'accept', 'edits accepted'], ['plan', 'plan', 'plan mode']]
          : agent === 'opencode' && which === 'dark' ? [['build:auto', 'accept', 'its build mode with edits allowed']] : [];
        for (const [value, modeName, words] of modeChecks) {
          const r = await read(false, value, modeName);
          const fo = await read(true, value, modeName);
          const want = (r || fo) && boxWant(r || fo, which, agent, modeName);
          const offs = [...(r ? boxOff(r, want, which, false) : ['not read']), ...(fo ? boxOff(fo, want, which, true) : ['not read'])];
          check(!!r && r.modeSet && !!fo && !offs.length, `composer look, ${where}, ${words}: the edge at rest ${modeName === 'plan' && which !== 'hc' ? 'takes 30% of the accent' : 'stays the hairline'}, and with the focus in the box it is ${modeName === 'plan' || which === 'hc' ? 'the theme\'s accent' : 'the text colour'}`,
            { off: offs, modes: r && r.modes, rest: r && { edge: r.edge, mode: r.mode }, focused: fo && { edge: fo.edge, outline: fo.outline }, want });
        }
        if (agent === 'claude') {
          const fo = await until(async () => {
            const x = await f.evaluate(readBox, { focus: true, mode: 'bypassPermissions', offer: true, probe: ERROR_RED[which] }).catch(() => null);
            return x && x.modeSet && x.probe && x.edge.every((c, i) => Math.abs(c - x.probe[i]) <= 2) ? x : null;
          }, 8000, 300) || await f.evaluate(readBox, { focus: true, mode: 'bypassPermissions', offer: true, probe: ERROR_RED[which] }).catch(() => null);
          check(!!fo && fo.modeSet && !!fo.probe && fo.edge.every((c, i) => Math.abs(c - fo.probe[i]) <= 2) && fo.probe[0] > fo.probe[1] + 40,
            `composer look, ${where}, permissions bypassed: with the focus in the box its edge is the panel's error red worked out from the theme's error colour`,
            { edge: fo && fo.edge, want: fo && fo.probe, modes: fo && fo.modes });
        }

        /* A Claude Code page's auto mode line docked over the box, at rest and with the focus in the box. */
        if (agent === 'claude') {
          const near2 = (a, b) => Array.isArray(a) && Array.isArray(b) && a.every((c, i) => Math.abs(c - b[i]) <= 2);
          const docked = async (focus) => {
            let seen = null;
            const ok = (x) => x && x.body.split(' ').includes(BODY[which]) && x.focused === focus && near2(x.lineTop, x.lineSide)
              && (focus && which === 'hc' ? true : near2(x.lineTop, x.boxSide));
            return await until(async () => { seen = await f.evaluate(readDocked, { focus }).catch(() => null); return ok(seen) ? seen : null; }, 8000, 300) || seen;
          };
          const dr = await docked(false);
          const df = await docked(true);
          const shape = (x) => !!x && x.lineBottom === 'none' && x.lineRadius.every((v) => v === '12px') && x.boxTop.every((v) => v === '0px') && x.boxBottom.every((v) => v === '12px');
          check(!!dr && near2(dr.lineTop, dr.lineSide) && near2(dr.lineTop, dr.boxSide) && near2(dr.boxSide, dr.boxFoot) && shape(dr),
            `composer look, ${where}: an auto mode line docked over the box has the box's edge at rest along its top and sides, its top corners 12px and no bottom edge, the box under it square at its top and 12px at its foot`, dr);
          check(!!df && (which === 'hc' ? near2(df.lineTop, dr && dr.lineTop) : near2(df.lineTop, df.boxSide) && !near2(df.lineTop, dr && dr.lineTop)) && shape(df),
            `composer look, ${where}: with the focus in the box the docked line's edge is ${which === 'hc' ? 'still the contrast border, as the box alone is ringed' : "the box's edge then"}`, { rest: dr, focused: df });
        }

        /* The ring with 6% of a 200,000-token window in use, told to the page as a head with that use. */
        const head = { status: 'idle', title: 'New conversation', contextUsed: 12000, contextWindow: 200000, contextPct: 6, contextText: '12.0k of 200.0k tokens', queued: [], background: [] };
        let ringSeen = null;
        const ringGot = rest && agent !== 'codex' && await until(async () => {
          ringSeen = await f.evaluate(readRing, ringSeen ? null : { head }).catch(() => null);
          return ringSeen && !ringOff(ringSeen, ringWant(rest, ringSeen, which, agent), agent).length ? ringSeen : null;
        }, 8000, 300);
        const ringW = rest && ringSeen && ringWant(rest, ringSeen, which, agent);
        if (agent !== 'codex') check(!!ringGot, `composer look, ${where}: with 6% of the window in use the context ring is the panel's: 1.75px strokes on a 6px circle, the track ${which === 'hc' ? 'the contrast border 0.75px wide' : 'the text colour at 16%'}, and 6 hundredths of it from the top with flat ends in ${agent === 'claude' ? (which === 'light' ? "Claude's clay" : "Claude's orange") : which === 'light' ? "OpenCode's deeper blue" : "OpenCode's blue"}`,
        { off: ringSeen ? ringOff(ringSeen, ringW, agent) : ['not read'], seen: ringSeen, want: ringW });

        /* The pictures: each page in each theme with the focus in the box; on a Claude Code page in Dark Modern the box
           at rest and in plan mode too. */
        const edgeWords = agent === 'claude' && which !== 'hc' ? `a thin ${which === 'light' ? 'darker, clay-coloured orange' : 'orange'} edge`
          : agent === 'opencode' && which !== 'hc' ? `a thin ${which === 'light' ? `medium blue (${palette.colour('opencode', 'deep')})` : `light sky blue (${palette.colour('opencode', 'icon')})`} edge`
          : agent === 'codex' && which !== 'hc' ? `a thin ${which === 'light' ? `deep green (${palette.colour('codex', 'deep')})` : `bright mint green (${palette.colour('codex', 'icon')})`} edge` : `a thin edge in the theme's ${which === 'hc' ? 'orange focus colour, two pixels wide' : which === 'light' ? 'blue focus colour' : 'accent, a brighter blue than its focus colour (the send button\'s blue)'}`;
        const ground = which === 'hc' ? 'black like the page, with' : which === 'light' ? 'white like the page, with' : 'a dark grey a little lighter than the page, with';
        await f.evaluate(readBox, { focus: true }).catch(() => null);
        await picture(`${agent} ${which}`, `A new ${NAMES[agent]} conversation's chat tab in ${THEME_NAMES[which]}, a little under 400 pixels wide, empty, beside an empty editor group. At the bottom the message box with the caret in it: ${ground} ${edgeWords} all round, its corners clearly rounded, and no shadow or glow around it. The row of buttons under the text is inside the box. ${agent === 'codex' ? '' : `The small context ring among the buttons is a thin circle with a short ${agent === 'claude' ? (which === 'light' ? 'clay-coloured' : 'orange') : 'blue'} stroke at its top, the rest of it faint. `}No dialog covers or dims the page.`);
        if (agent === 'claude' && which === 'dark') {
          await f.evaluate(readBox, { focus: false }).catch(() => null);
          await picture('claude dark rest', 'The same Claude Code chat tab in Dark Modern with the focus out of the message box: the box a dark grey a little lighter than the page, its edge a faint thin line all round with a little of Claude\'s orange in it, a dim warm brown far fainter than the bright orange edge it has with the focus in it (the send button keeps its faint orange), no shadow around it.');
          await f.evaluate((v) => { const s = document.getElementById('mode'); if (s && [...s.options].some((o) => o.value === v)) { s.dataset.testWas = s.value; s.value = v; } }, 'plan').catch(() => {});
          await picture('claude dark plan', 'The same Claude Code chat tab in Dark Modern, the mode in use plan mode, with the focus out of the message box: the box a dark grey a little lighter than the page, its thin edge a dull blue grey, bluer than a plain grey line but far fainter than a bright blue, and no shadow around it.');
          await f.evaluate(() => { const s = document.getElementById('mode'); if (s && s.dataset.testWas !== undefined) { s.value = s.dataset.testWas; delete s.dataset.testWas; } }).catch(() => {});
        }
      }
      await closeTab(id);
    }
  } finally {
    for (const id of made) await closeTab(id);
    await oneGroup();
    await call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await k.putBack(claudeWas).catch(() => {});
    await startIn(startWas === undefined ? null : startWas).catch(() => {});
    await asksIn(asksWas === undefined ? null : asksWas).catch(() => {});
    await k.setting('agentTower.chat.codex.channels', codexWas).catch(() => {});
  }
}

module.exports = { run, readBox, readDocked, boxWant, boxOff, readRing, ringWant, ringOff };
