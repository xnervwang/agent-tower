// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-cx101menu: on a new Codex conversation's page in an editor tab, on the stand-in app-server (lib/cx-timeline-rows.js),
 * the approval mode's menu and hovers as Codex's page draws them:
 *
 *   the menu's edge        a ring or a shadow round its surface, which is opaque or blurs what it stands over; its
 *                          question whole, on lines no shorter than its letters are high
 *   Full access            picked in the menu, Codex's dialog in the page over the page dimmed, modal and of a fixed
 *                          size, with its title, its three kinds each with a coloured icon, all of one size in one
 *                          column and before the kind's name, not over it, Learn more, Cancel and Confirm; the button
 *                          still the mode in use while it is open; Cancel and a click beside it leave the mode, Confirm
 *                          turns it on, and no VS Code dialog asks
 *   a hover in a light     in Light 2026 the approval mode's hover reads: its words stand out from its ground, and its
 *   theme                  ground from the page under it
 *
 * The unit check chat/test/ui/codex-panel-cx101menu.test.js reads the same rules and the page's code for them.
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
  /* The surface as rgba(), as a canvas paints it, whichever way the page writes it; '' where the canvas does not take it. */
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
/* In the page: the dialog before Full access, if one is open, and the approval mode's button's words. */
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
/* Whether colour `a` shows on colour `b`: not see-through, and some channel apart by more than one step. */
function standsOut(a, b) {
  const x = channels(a), y = channels(b);
  return !!x && !!y && x[3] > 0 && x.some((v, i) => i < 3 && Math.abs(v - y[i]) > 1);
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const opened = await cx.codexPage(t);
  if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab, for its approval mode menu and hovers')) return;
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
      'the menu has a ring or a shadow round it, so that its edge shows on the page, and its surface is opaque or blurs what it stands over, so that nothing under it shows through sharply', edge);
    check(!!edge && !edge.titleCut && !(parseFloat(edge.titleLine) < parseFloat(edge.titleSize)),
      'its question is whole, on lines no shorter than its letters are high', edge && { size: edge.titleSize, line: edge.titleLine, cut: edge.titleCut });
    await shot('cx101menu-1-menu', { features: ['codex-approval-menu-edge'], part: EDITOR,
      expect: 'A new Codex conversation in a tab, its approval mode menu open over the message box\'s row: round corners, a hairline of a slightly lighter shade all round it and a soft shadow under it, no hard border. At its top a grey "How should Codex actions be approved?" and "Learn more", then "Ask for approval" with a check, "Approve for me" and a yellow "Full access", each over a smaller grey line.' });
    await page.keyboard.press('Escape');
    await until(() => chat.evaluate(() => (document.querySelector('.cx-pop.cx-modes') ? null : true)), 3000);

    /* Full access: the dialog in the page, then Cancel. */
    const before = await dialogs();
    const d = await pickFull();
    check(!!d && d.open && d.cover && d.inPage && d.title === 'Turn on Full Access?', 'Full access picked in the menu opens Codex\'s dialog in the page, over the page dimmed', d);
    check(!!d && d.button === 'Ask for approval', 'while it is open the button still names the mode in use', d && d.button);
    const capOne = d && d.caps[0];
    check(!!d && d.caps.length === 3 && d.caps.map((c) => c.title).join(', ') === 'Files and folders, Terminal commands, Internet and connected apps'
      && d.caps.every((c) => c.icon && c.iconBox && c.iconBox[0] > 0 && Math.abs(c.iconBox[0] - capOne.iconBox[0]) <= 1 && Math.abs(c.iconBox[1] - capOne.iconBox[1]) <= 1
        && c.iconAt && c.titleAt && Math.abs(c.iconAt.left - capOne.iconAt.left) <= 1 && c.iconAt.right <= c.titleAt.left + 0.5),
      'it lists Codex\'s three kinds, each after its coloured icon, the icons all of one size in one column and none over its kind\'s name', d && d.caps);
    check(!!d && /^This comes with risks like loss or exposure of sensitive data and prompt injection\. You can turn this off\. Learn more$/.test(d.risk) && d.learn
      && d.cancel === 'Cancel' && d.confirm === 'Confirm' && d.confirmMark, 'then the risk with Learn more, Cancel, and Confirm after its warning', d && { risk: d.risk, cancel: d.cancel, confirm: d.confirm, mark: d.confirmMark, bg: d.confirmBg });
    check((await dialogs()) === before, 'no VS Code dialog asks instead', { before, now: await dialogs() });
    check(!!d && d.coverTakes === 'auto' && d.resize === 'none', 'it is modal, its dimmed layer taking the clicks beside it, and has no corner to drag its size by', d && { cover: d.coverTakes, resize: d.resize });
    await shot('cx101menu-2-full-access', { features: ['codex-full-access-dialog'], part: EDITOR,
      expect: 'A Codex conversation in a tab, dimmed, with a dialog in the middle of the page: a warning triangle and "Turn on Full Access?", a grey paragraph, a rounded panel with three rows, a blue folder, a grey terminal and a green globe, each before a bold name over a grey line ("Files and folders", "Terminal commands", "Internet and connected apps"), then "This comes with risks like loss or exposure of sensitive data and prompt injection. You can turn this off. Learn more" and at the bottom "Cancel" and a dark red "Confirm" with a warning triangle. Under the dim the toolbar still reads "Ask for approval".' });
    await chat.click('.cx-fa-cancel', { timeout: 5000 }).catch(() => {});
    const cancelled = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open ? x : null; }, 5000);
    await sleep(600);
    const after = await chat.evaluate(readDialog);
    check(!!cancelled && after.button === 'Ask for approval', 'Cancel closes it and leaves the mode as it was', after);

    /* A click beside it. */
    const beside = await pickFull();
    if (check(!!beside, 'Full access picked again opens the dialog again, for a click beside it')) {
      await chat.click('.cx-fa-cover', { position: { x: 6, y: 6 }, timeout: 5000 }).catch(() => {});
      const shut = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open ? x : null; }, 5000);
      await sleep(600);
      const still = await chat.evaluate(readDialog);
      check(!!shut && still.button === 'Ask for approval', 'a click beside it closes it and leaves the mode as it was', still);
    }

    /* Then Confirm. */
    const again = await pickFull();
    check(!!again, 'Full access picked again opens the dialog again');
    if (again) {
      await chat.click('.cx-fa-confirm', { timeout: 5000 }).catch(() => {});
      const on = await until(async () => { const x = await chat.evaluate(readDialog); return x && !x.open && x.button === 'Full access' ? x : null; }, 10000);
      check(!!on, 'Confirm closes it and the approval mode is Full access', on || await chat.evaluate(readDialog));
      /* Back to Ask for approval, which asks nothing. */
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
      'in Light 2026 the approval mode\'s hover reads: its words stand out from its ground, and its ground from the page under it', tip);
    await shot('cx101menu-3-light-hover', { features: ['codex-approval-menu-edge'], part: EDITOR,
      expect: 'A Codex conversation in a tab in a light theme; over the approval mode\'s button in the row under the message box a small rounded hover box, dark with light words, "Change permissions".' });
  } finally {
    await setTheme(themeWas ? themeWas.set : undefined).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeAllEditors");').catch(() => {});
    await cx.dropStandIn(call);
  }
}

module.exports = { run, readEdge, readDialog, readTip };
