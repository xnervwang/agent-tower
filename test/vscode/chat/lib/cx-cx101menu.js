// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-cx101menu: on a new Codex conversation's page in an editor tab, on the stand-in app-server (lib/cx-timeline-rows.js),
 * the approval mode's menu and hovers as Codex's page draws them:
 *
 *   the menu's edge        a ring or a shadow round its surface, which is opaque or blurs what it stands over; its
 *                          question whole, its line height no smaller than its font size
 *   Full access            picked in the menu, Codex's dialog in the page over the page dimmed, modal and of a fixed
 *                          size, with its title, its three kinds each after a coloured icon (the icons of one size, in
 *                          one column and clear of the names), Learn more, Cancel and Confirm; the button
 *                          still the mode in use while it is open; Tab and Shift+Tab go round Learn more, Cancel and
 *                          Confirm, the focus never leaving it; Cancel and a click beside it leave the mode, Confirm
 *                          turns it on, and no VS Code dialog asks
 *   a hover in a light     in Light 2026 the approval mode's hover reads: its words stand out from its ground, and its
 *   theme                  ground from the page under it
 *
 * The unit check chat/test/ui/codex-panel-cx101menu.test.js checks the same behaviour in the CSS rules and the page's
 * code.
 */
const cx = require('./cx-timeline-rows');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: the open approval mode menu's edge, shadow, surface and blur, and its question's size, line height and
   whether its words are cut. */
function readEdge() {
  const box = document.querySelector('.cx-pop.cx-modes');
  if (!box) return null;
  const s = getComputedStyle(box);
  const title = box.querySelector('.cx-pop-title');
  /* The surface colour as rgba(), read back from a canvas so that any way of writing it gives one form; '' where the
     canvas rejects it. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const ink = cv.getContext('2d', { willReadFrequently: true });
  ink.fillStyle = '#010203';
  ink.fillStyle = s.backgroundColor;
  let bg = '';
  if (ink.fillStyle !== '#010203') {
    ink.fillRect(0, 0, 1, 1);
    const d = ink.getImageData(0, 0, 1, 1).data;
    bg = `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${Math.round(d[3] / 255 * 1000) / 1000})`;
  }
  return { border: s.borderTopWidth, shadow: s.boxShadow, bg, blur: s.backdropFilter || s.webkitBackdropFilter || '', titleLine: title ? getComputedStyle(title).lineHeight : '',
    titleSize: title ? getComputedStyle(title).fontSize : '', titleCut: !!title && (title.scrollWidth > title.clientWidth + 1 || title.scrollHeight > title.clientHeight + 1) };
}
/* In the page: the dialog before Full access, if one is open, and the words on the approval mode's button. */
function readDialog() {
  const words = document.querySelector('#tools .cx-mode .cx-mode-words');
  const d = document.querySelector('.cx-fa');
  const out = { button: words ? words.textContent : '', open: !!d, cover: !!document.querySelector('.cx-fa-cover') };
  if (!d) return out;
  const R = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom }; };
  const caps = [...d.querySelectorAll('.cx-fa-cap')].map((c) => ({ title: (c.querySelector('.cx-fa-cap-title') || {}).textContent || '',
    icon: !!c.querySelector('.cx-fa-cap-ico svg'), iconBox: (() => { const i = c.querySelector('.cx-fa-cap-ico'); if (!i) return null; const r = i.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; })(),
    iconAt: R(c.querySelector('.cx-fa-cap-ico')), titleAt: R(c.querySelector('.cx-fa-cap-title')) }));
  const ok = d.querySelector('.cx-fa-confirm');
  const r = d.getBoundingClientRect();
  const cover = document.querySelector('.cx-fa-cover');
  return { ...out, title: (d.querySelector('.cx-fa-title') || {}).textContent || '', caps, risk: (d.querySelector('.cx-fa-risk') || {}).textContent || '',
    learn: !!d.querySelector('.cx-fa-learn'), cancel: (d.querySelector('.cx-fa-cancel') || {}).textContent || '', confirm: ok ? ok.textContent : '',
    confirmMark: !!(ok && ok.querySelector('.cx-fa-ok-mark svg')), confirmBg: ok ? getComputedStyle(ok).backgroundColor : '',
    inPage: r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1, focus: document.activeElement && document.activeElement.className,
    coverTakes: cover ? getComputedStyle(cover).pointerEvents : '', resize: getComputedStyle(d).resize };
}
/* In the page: which of the Full access dialog's controls has the keyboard's focus, and whether the page has the focus
   at all. */
function readFaFocus() {
  const d = document.querySelector('.cx-fa');
  const a = document.activeElement;
  const of = [['cx-fa-learn', 'Learn more'], ['cx-fa-cancel', 'Cancel'], ['cx-fa-confirm', 'Confirm']].find(([c]) => !!a && !!a.classList && a.classList.contains(c));
  return { open: !!d, at: of ? of[1] : `outside (${a ? a.id || String(a.className || '') || a.tagName : 'none'})`, page: document.hasFocus() };
}
const FA_ROUND = Object.freeze(['Learn more', 'Cancel', 'Confirm']);
/*
 * Presses `key` (Tab or Shift+Tab) `n` times in the open Full access dialog of chat page `chat`, each time waiting for
 * the focus to move; resolves with where it was after each press, and where it was to be (`want`): the control after
 * the one it was on, or before it for Shift+Tab, round the three.
 */
async function faKeys(t, chat, key, n) {
  const { page, until } = t;
  const out = [];
  for (let i = 0; i < n; i++) {
    const was = await chat.evaluate(readFaFocus);
    const k = FA_ROUND.indexOf(was.at);
    const want = k < 0 ? null : FA_ROUND[(k + (key === 'Shift+Tab' ? FA_ROUND.length - 1 : 1)) % FA_ROUND.length];
    await page.keyboard.press(key);
    const now = await until(async () => { const x = await chat.evaluate(readFaFocus); return x.at !== was.at || !x.page ? x : null; }, 2000, 50) || await chat.evaluate(readFaFocus);
    out.push({ ...now, want });
  }
  return out;
}
const wentRound = (presses) => presses.length > 0 && presses.every((x) => x.open && x.page && x.want !== null && x.at === x.want);
/* In the page: the last drawn dialog matching `sel`, its controls in the order Tab goes through them (taken as the page
   takes them, codex-chrome.js focusables), which of them has the keyboard's focus, and whether the page has it at all. */
function readBoxFocus(sel) {
  const ds = [...document.querySelectorAll(sel)].filter((d) => d.getClientRects().length > 0);
  const d = ds[ds.length - 1] || null;
  const a = document.activeElement;
  const name = (n) => (n.getAttribute('aria-label') || n.textContent || n.placeholder || n.className || n.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
  const ring = d ? [...d.querySelectorAll('button, a[href], [tabindex], input, select, textarea')]
    .filter((n) => !n.disabled && !(n.tabIndex < 0) && n.getClientRects().length > 0) : [];
  const i = ring.indexOf(a);
  return { open: !!d, at: i >= 0 ? `${i} ${name(a)}` : `outside (${a ? a.id || String(a.className || '') || a.tagName : 'none'})`,
    ring: ring.map((n, k) => `${k} ${name(n)}`), page: document.hasFocus() };
}
/*
 * Presses `key` (Tab or Shift+Tab) `n` times in the open dialog `sel` of chat page `chat`; resolves with where the focus
 * was after each press, and where it was to be (`want`): the control after the one it was on, or before it for
 * Shift+Tab, round the dialog's controls (the same one again in a dialog of one control).
 */
async function boxKeys(t, chat, sel, key, n) {
  const { page, until } = t;
  const out = [];
  for (let i = 0; i < n; i++) {
    const was = await chat.evaluate(readBoxFocus, sel);
    const k = was.ring.indexOf(was.at);
    const want = k < 0 ? null : was.ring[(k + (key === 'Shift+Tab' ? was.ring.length - 1 : 1)) % was.ring.length];
    await page.keyboard.press(key);
    const now = await until(async () => { const x = await chat.evaluate(readBoxFocus, sel); return x.at === want || x.at !== was.at || !x.page ? x : null; }, 2000, 50) || await chat.evaluate(readBoxFocus, sel);
    out.push({ ...now, want });
  }
  return out;
}
/* In the page: the hover of one of Codex's controls, its ground and words, and the ground of the page under it (the
   body's fill, or the editor's where the body has none). */
function readTip() {
  const tip = document.querySelector('.cx-tip.cx-tip-codex');
  if (!tip) return null;
  const probe = document.createElement('span');
  document.body.append(probe);
  probe.style.color = 'var(--vscode-editor-background)';
  const editor = getComputedStyle(probe).color;
  probe.remove();
  const body = getComputedStyle(document.body).backgroundColor;
  const s = getComputedStyle(tip);
  return { text: tip.textContent, bg: s.backgroundColor, colour: s.color, page: /^rgba\(\d+, \d+, \d+, 0\)$|^transparent$/.test(body) ? editor : body,
    light: document.body.classList.contains('vscode-light') };
}
/* A computed colour's red, green, blue and alpha, whether it is written rgb() or color(srgb ...); null for none. */
function channels(c) {
  const s = String(c || '');
  let m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  m = /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([-\d.e]+))?\)/.exec(s);
  return m ? [...[m[1], m[2], m[3]].map((x) => Number(x) * 255), m[4] === undefined ? 1 : Number(m[4])] : null;
}
/* Whether colour `a` shows on colour `b`: it is not see-through and differs from `b` by more than one step in some
   channel. */
function standsOut(a, b) {
  const x = channels(a), y = channels(b);
  return !!x && !!y && x[3] > 0 && x.some((v, i) => i < 3 && Math.abs(v - y[i]) > 1);
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const opened = await cx.codexPage(t);
  if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
  let { chat } = opened;
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return { set: i ? i.globalValue : undefined };').catch(() => null);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const dialogs = () => page.evaluate(() => [...document.querySelectorAll('.monaco-dialog-box')].filter((e) => e.offsetParent).length).catch(() => -1);
  const openMenu = async () => {
    await cx.pointerAway(chat);
    await chat.click('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
    return until(() => chat.evaluate(() => (document.querySelectorAll('.cx-pop.cx-modes .cx-pop-item').length >= 3 ? true : null)), 8000);
  };
  const pickFull = async () => {
    if (!(await openMenu())) return false;
    await chat.click('.cx-pop.cx-modes .cx-pop-item.warn', { timeout: 5000 }).catch(() => {});
    return until(async () => { const x = await chat.evaluate(readDialog); return x && x.open ? x : null; }, 8000);
  };
  try {
    await until(() => chat.evaluate(() => { const m = document.querySelector('#tools .cx-mode'); return m && !m.hidden ? true : null; }), 20000);
    /* The menu's edge. */
    check(!!(await openMenu()), 'the approval mode menu opens on a click');
    const edge = await chat.evaluate(readEdge);
    const alpha = edge ? (channels(edge.bg) || [0, 0, 0, 0])[3] : 0;
    check(!!edge && (parseFloat(edge.border) > 0 || (!!edge.shadow && edge.shadow !== 'none')) && (alpha >= 0.999 || /blur\(\s*[1-9]/.test(edge.blur)),
      'the menu has a ring or a shadow round it, and its surface is opaque or blurs what it stands over', edge);
    check(!!edge && !edge.titleCut && !(parseFloat(edge.titleLine) < parseFloat(edge.titleSize)),
      'its question is whole, its line height no smaller than its font size', edge && { size: edge.titleSize, line: edge.titleLine, cut: edge.titleCut });
    await shot('cx101menu-1-menu', { features: ['codex-approval-menu-edge'], part: EDITOR,
      expect: 'A new Codex conversation in a tab, its approval mode menu open over the message box\'s row: round corners, a hairline of a slightly lighter shade all round it and a soft shadow under it, no hard border. At its top a grey "How should Codex actions be approved?" and "Learn more", then "Ask for approval" with a check, "Approve for me" and a yellow "Full access", each over a smaller grey line.' });
    await page.keyboard.press('Escape');
    await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);

    /* Full access: the dialog in the page, then Cancel. */
    const before = await dialogs();
    const d = await pickFull();
    check(!!d && d.open && d.cover && d.inPage && d.title === 'Turn on Full Access?', 'picking Full access in the menu opens Codex\'s dialog inside the page, over the dimmed page', d);
    check(!!d && d.button === 'Ask for approval', 'while it is open the button still names the mode in use', d && d.button);
    const capOne = d && d.caps[0];
    check(!!d && d.caps.length === 3 && d.caps.map((c) => c.title).join(', ') === 'Files and folders, Terminal commands, Internet and connected apps'
      && d.caps.every((c) => c.icon && c.iconBox && c.iconBox[0] > 0 && Math.abs(c.iconBox[0] - capOne.iconBox[0]) <= 1 && Math.abs(c.iconBox[1] - capOne.iconBox[1]) <= 1
        && c.iconAt && c.titleAt && Math.abs(c.iconAt.left - capOne.iconAt.left) <= 1 && c.iconAt.right <= c.titleAt.left + 0.5),
      'it lists Codex\'s three kinds, each after its coloured icon; the icons are of one size, in one column, and none is over its kind\'s name', d && d.caps);
    check(!!d && /^This comes with risks like loss or exposure of sensitive data and prompt injection\. You can turn this off\. Learn more$/.test(d.risk) && d.learn
      && d.cancel === 'Cancel' && d.confirm === 'Confirm' && d.confirmMark, 'then the risk with Learn more, Cancel, and Confirm with its warning mark', d && { risk: d.risk, cancel: d.cancel, confirm: d.confirm, mark: d.confirmMark, bg: d.confirmBg });
    check((await dialogs()) === before, 'no VS Code dialog opens instead', { before, now: await dialogs() });
    check(!!d && d.coverTakes === 'auto' && d.resize === 'none', 'it is modal: the dimmed layer takes the clicks beside it, and it cannot be resized', d && { cover: d.coverTakes, resize: d.resize });
    if (d) {
      const on = await faKeys(t, chat, 'Tab', 4);
      const back = await faKeys(t, chat, 'Shift+Tab', 4);
      const held = await chat.evaluate(readDialog);
      check(wentRound(on) && wentRound(back) && held.open && held.button === 'Ask for approval',
        'in it Tab and Shift+Tab go round Learn more, Cancel and Confirm, the focus never leaving it, and the mode stays as it was', { on, back, button: held.button });
    }
    await shot('cx101menu-2-full-access', { features: ['codex-full-access-dialog'], part: EDITOR,
      expect: 'A Codex conversation in a tab, dimmed, with a dialog in the middle of the page: a warning triangle and "Turn on Full Access?", a grey paragraph, a rounded panel with three rows, a blue folder, a grey terminal and a green globe, each before a bold name over a grey line ("Files and folders", "Terminal commands", "Internet and connected apps"), then "This comes with risks like loss or exposure of sensitive data and prompt injection. You can turn this off. Learn more" and at the bottom "Cancel" and a dark red "Confirm" with a warning triangle. Under the dim the toolbar still reads "Ask for approval".' });
    await chat.click('.cx-fa-cancel', { timeout: 5000 }).catch(() => {});
    const cancelled = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open ? x : null; }, 5000);
    await sleep(600);
    const after = await chat.evaluate(readDialog);
    check(!!cancelled && after.button === 'Ask for approval', 'Cancel closes it and leaves the mode as it was', after);

    /* A click beside it. */
    const beside = await pickFull();
    if (check(!!beside, 'picking Full access again opens the dialog, to try a click beside it')) {
      await chat.click('.cx-fa-cover', { position: { x: 6, y: 6 }, timeout: 5000 }).catch(() => {});
      const shut = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open ? x : null; }, 5000);
      await sleep(600);
      const still = await chat.evaluate(readDialog);
      check(!!shut && still.button === 'Ask for approval', 'a click beside it closes it and leaves the mode as it was', still);
    }

    /* Then Confirm. */
    const again = await pickFull();
    check(!!again, 'picking Full access a third time opens the dialog');
    if (again) {
      await chat.click('.cx-fa-confirm', { timeout: 5000 }).catch(() => {});
      const on = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open && x.button === 'Full access' ? x : null; }, 10000);
      check(!!on, 'Confirm closes it and the approval mode is Full access', on || await chat.evaluate(readDialog));
      /* Back to Ask for approval, which needs no confirmation. */
      if (on && (await openMenu())) {
        await chat.click('.cx-pop.cx-modes .cx-pop-item:not(.warn)', { timeout: 5000 }).catch(() => {});
        await until(async () => { const x = await chat.evaluate(readDialog); return x && x.button === 'Ask for approval' ? true : null; }, 10000);
      }
    }

    /* A hover in Light 2026. */
    await setTheme('Light 2026');
    chat = (await frameWith(page, 'body[data-agent="Codex"] #input', 20000)) || chat;
    await until(() => chat.evaluate(() => (document.body.classList.contains('vscode-light') ? true : null)), 10000);
    await sleep(400);
    await cx.pointerAway(chat);
    await chat.hover('#tools .cx-mode', { timeout: 5000 }).catch(() => {});
    const tip = await until(() => chat.evaluate(readTip), 5000);
    check(!!tip && tip.light && standsOut(tip.colour, tip.bg) && standsOut(tip.bg, tip.page),
      'in Light 2026 the approval mode\'s hover is legible: its words stand out from its ground, and its ground from the page under it', tip);
    await shot('cx101menu-3-light-hover', { features: ['codex-approval-menu-edge'], part: EDITOR,
      expect: 'A Codex conversation in a tab in a light theme; over the approval mode\'s button in the row under the message box a small rounded hover box, dark with light words, "Change permissions".' });
  } finally {
    await setTheme(themeWas ? themeWas.set : undefined).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readEdge, readDialog, readTip, readFaFocus, faKeys, wentRound, readBoxFocus, boxKeys };
