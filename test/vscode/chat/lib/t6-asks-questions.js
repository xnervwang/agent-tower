// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * AskUserQuestion in a Claude Code conversation, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/t6-asks-questions.js), as Claude Code's panel's new look draws it. Two questions: the card
 * above the message box, no wider than the page and with no scroll bar across it, has their headers as its first row,
 * beside its fold and close buttons, each not yet answered after a small ring, the one shown underlined, and no title;
 * the question is in bold at 14px, its choices have no frames, and while none is picked Next question cannot be
 * pressed; the call's row in the log is named "2 questions". An answer picked on the first goes on to the second by
 * itself, and the main button says "Submit answers" with "1 of 2 answered" at its right end and no dot between them;
 * back on the first, its header has a tick and
 * the main button, Next question, holds "1 of 2 answered" at its right end. The second's last choice is Other, a choice
 * like the others whose box, "Type your answer…", shows once it is picked and counts once it has words. Answered, the
 * row in the log is still named "2 questions" and holds the form with the answers ticked, and the model's reply names
 * them. One question: its header heads the card, with no title. Closed with the card's ×, its row says Declined and the
 * turn stops, the line Interrupted under it, as the program stops a turn whose question is cancelled. After a reload the
 * conversation, read again from its transcript, shows both rows as they were: the answers ticked, the other declined,
 * and no failed call in their place.
 *
 * Its sizes and inks, as the panel's new look draws them: the headers at 12px (12/13 of the chat's 13px text) and 28px
 * high, the one shown in a brighter ink than the one not; each answer 48px high with its description, Other 32px, the
 * name in a medium weight and brighter than the page's text, the description at 12.09px, the round button 16px; Next
 * question, held, 28px high in a medium weight on a faint fill with no edge; 12px at the card's sides on a page 400px
 * wide or more, and 8px on a page narrower than that; 10px above and below while it is not folded, and not when it is;
 * the second header 2px and 3% of the head row's width less 3px (from .3 to .9 of the headers' 12px) after the first.
 */
const { open } = require('./t6-asks-claude');
const Q = require('../helper/stand-in-turns/t6-asks-questions');

const EDITOR = '#workbench\\.parts\\.editor';
/* The chat's group about this wide, a page under 400px wide, as when an editor is open beside the chat. */
const NARROW_GROUP = 395;
const TURN = '[turn:t6-asks-questions]';

/* The question card waiting above the message box, and the call's row in the log. */
function readCard() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const asking = [...document.querySelectorAll('#log .tool.asking')].filter(shown).pop();
  const row = asking ? text(asking.querySelector('.tool-name')) : '';
  const card = document.querySelector('.question.cc-ask.docked');
  if (!card) return { card: false, row };
  const style = (n, pseudo) => getComputedStyle(n, pseudo || null);
  /* Whether `n` draws a line at its bottom: a border, or the text's underline. */
  const underlined = (n) => {
    const s = style(n);
    return (s.borderBottomStyle !== 'none' && parseFloat(s.borderBottomWidth) >= 1 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.borderBottomColor)) || /underline/.test(s.textDecorationLine);
  };
  /* What a header draws before or beside its name: a ring (a round outline, ○, or the codicon circle-outline or
     circle-large-outline), a tick (✓, or the codicon check or pass), in its words, its ::before or ::after, or an icon. */
  const marks = (t) => {
    const pseudo = ['::before', '::after'].map((p) => style(t, p)).filter((s) => s.content && s.content !== 'none' && s.display !== 'none');
    const words = `${t.textContent} ${pseudo.map((s) => s.content).join(' ')}`;
    const icons = (names) => [...t.querySelectorAll(names.map((n) => `.codicon-${n}`).join(', '))].some(shown);
    const ring = /[○\uEABC\uEBB5]/.test(words) || icons(['circle-outline', 'circle-large-outline'])
      || pseudo.some((s) => s.borderRadius === '50%' && s.borderTopStyle !== 'none' && parseFloat(s.width) > 0);
    const tick = /[✓✔\uEAB2\uEBA4]/.test(words) || icons(['check', 'pass']);
    return { ring, tick };
  };
  /* Whether an element draws a frame: a border of some width in a colour that shows. */
  const framed = (n) => { const s = style(n); return s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(s.borderTopColor); };
  const head = card.querySelector('.q-card-head');
  const first = head ? [...head.children].find(shown) : null;
  const tabs = [...card.querySelectorAll('.q-card-head .q-tab')].filter(shown).map((t) => ({ label: text(t.querySelector('.q-tab-label')),
    active: t.classList.contains('active'), answered: t.classList.contains('answered'), underlined: underlined(t), ...marks(t) }));
  const title = card.querySelector('.q-card-title');
  const field = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden);
  const legend = field ? field.querySelector('legend') : null;
  const other = field ? field.querySelector('.q-other-row') : null;
  const box = other ? other.querySelector('input.q-other') : null;
  const submit = card.querySelector('.q-submit');
  const count = card.querySelector('.q-count');
  const input = document.getElementById('input');
  const page = document.scrollingElement || document.documentElement;
  /* The words the main button shows, those its parts draw before or after themselves included. */
  const drawn = submit ? [submit, ...submit.querySelectorAll('*')].flatMap((n) => ['::before', '::after'].map((p) => style(n, p).content))
    .filter((c) => c && c !== 'none' && c !== 'normal' && c !== '""').map((c) => c.replace(/^"|"$/g, '')).join(' ') : '';
  return {
    card: true, row, inDock: !!card.closest('#dock'), above: !!input && card.getBoundingClientRect().bottom <= input.getBoundingClientRect().top + 1,
    newLook: card.classList.contains('cc-tabs'),
    fits: card.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5 && page.scrollWidth <= page.clientWidth,
    width: { card: Math.round(card.getBoundingClientRect().right), page: document.documentElement.clientWidth, scroll: page.scrollWidth },
    firstIsTabs: !!first && first.classList.contains('q-tabs'), tabs, title: shown(title) ? text(title) : '',
    question: text(legend), questionSize: legend ? style(legend).fontSize : '', questionWeight: legend ? Number(style(legend).fontWeight) : 0,
    questionUnderlined: !!legend && underlined(legend),
    options: field ? [...field.querySelectorAll('label.q-option:not(.q-other-row)')].map((o) => ({ name: text(o.querySelector('span:not(.q-num):not(.q-hint)')),
      hint: shown(o.querySelector('.q-hint')) ? text(o.querySelector('.q-hint')) : '', picked: !!o.querySelector('input:checked'), framed: framed(o) })) : [],
    other: other ? { name: text(other.querySelector('.q-other-name')), radio: !!other.querySelector('input[type="radio"]'),
      picked: !!other.querySelector('input[type="radio"]:checked'), box: shown(box), placeholder: box ? box.placeholder : '', words: box ? box.value : '' } : null,
    submit: submit ? text(submit) : '', submitOff: !!submit && submit.disabled === true, dot: !!submit && /·/.test(`${submit.textContent} ${drawn}`),
    count: count && shown(count) ? text(count) : '', countInSubmit: !!count && !!submit && submit.contains(count),
    countAtRight: !!count && !!submit && submit.getBoundingClientRect().right - count.getBoundingClientRect().right <= 24,
  };
}

/* The sizes and inks of the question card waiting above the message box, read as the page draws them: its headers,
   the answers of the question shown, its main button and its sides. A colour is given by how far it stands from the
   card's background (its contrast ratio), so that "brighter" reads the same in a dark theme and a light one. */
function readSizes() {
  const card = document.querySelector('.question.cc-ask.docked');
  if (!card) return null;
  const cs = (n) => getComputedStyle(n);
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  /* A CSS colour as the four bytes it paints. */
  const rgba = (c) => { g.clearRect(0, 0, 1, 1); g.fillStyle = 'rgba(0, 0, 0, 0)'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
  const lum = (x) => { const f = (v) => { const u = v / 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(x[0]) + 0.7152 * f(x[1]) + 0.0722 * f(x[2]); };
  const bg = rgba(cs(card).backgroundColor);
  const contrast = (c) => { const a = lum(rgba(c)), b = lum(bg); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100; };
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const h = (n) => Math.round(n.getBoundingClientRect().height * 10) / 10;
  const tabs = [...card.querySelectorAll('.q-card-head .q-tab')].filter(shown).map((t) => ({ label: t.textContent.trim(), active: t.classList.contains('active'),
    answered: t.classList.contains('answered'), size: cs(t).fontSize, height: h(t), weight: Number(cs(t).fontWeight), contrast: contrast(cs(t).color) }));
  const field = [...card.querySelectorAll('.q-field')].find((b) => !b.hidden && shown(b));
  const options = field ? [...field.querySelectorAll('label.q-option')].filter(shown).map((o) => {
    const input = o.querySelector('input:not(.q-other)');
    const name = input && input.nextElementSibling;
    const hint = o.querySelector('.q-hint');
    const ib = input ? input.getBoundingClientRect() : null, nb = name ? name.getBoundingClientRect() : null;
    return { name: name ? name.textContent.trim() : '', height: h(o), nameWeight: name ? Number(cs(name).fontWeight) : 0, nameSize: name ? cs(name).fontSize : '',
      nameContrast: name ? contrast(cs(name).color) : 0, hint: shown(hint) ? { size: cs(hint).fontSize, contrast: contrast(cs(hint).color) } : null,
      mark: ib ? { width: Math.round(ib.width * 10) / 10, height: Math.round(ib.height * 10) / 10, onName: !!nb && Math.abs((ib.top + ib.bottom) / 2 - (nb.top + nb.bottom) / 2) <= 1.5 } : null };
  }) : [];
  const submit = card.querySelector('.q-submit');
  const sb = submit ? cs(submit) : null;
  const head = card.querySelector('.q-card-head');
  const shownTabs = [...card.querySelectorAll('.q-card-head .q-tab')].filter(shown);
  const [t1, t2] = shownTabs;
  return {
    block: { top: cs(card).paddingTop, bottom: cs(card).paddingBottom }, folded: card.classList.contains('q-folded'),
    spacing: t2 ? { row: head.clientWidth, margin: parseFloat(cs(t2).marginLeft), gap: cs(t1.parentElement).columnGap, container: cs(head).containerType,
      between: Math.round((t2.getBoundingClientRect().left - t1.getBoundingClientRect().right) * 10) / 10 } : null,
    text: contrast(cs(document.body).color), page: document.documentElement.clientWidth, side: { left: cs(card).paddingLeft, right: cs(card).paddingRight },
    /* One pixel of the screen in the page's pixels: a window zoomed out lays a box's edges on the screen's pixels. */
    px: 1 / window.devicePixelRatio,
    tabs, options,
    submit: submit ? { words: submit.textContent.replace(/\s+/g, ' ').trim(), off: submit.disabled, height: h(submit), weight: Number(sb.fontWeight), fill: rgba(sb.backgroundColor)[3],
      outline: sb.outlineStyle, edge: Math.max(...['Top', 'Right', 'Bottom', 'Left'].map((k) => (sb[`border${k}Style`] === 'none' ? 0 : rgba(sb[`border${k}Color`])[3]))) } : null,
  };
}

/* The question rows of the log, answered or not, with what each has ticked. */
function readAsked() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const rows = [...document.querySelectorAll('#log .question')].filter((q) => !q.hidden && shown(q)).map((q) => ({
    decision: (q.className.match(/\bdecision-(\w+)/) || [])[1] || '', result: text(q.querySelector('.perm-result')), state: text(q.querySelector('.q-state')),
    label: text(q.querySelector('.perm-title .perm-label')),
    questions: [...q.querySelectorAll('.q-field legend')].map(text),
    picked: [...q.querySelectorAll('.q-option input:checked')].map((i) => (i.dataset.other ? 'Other' : i.value)),
    own: [...q.querySelectorAll('input.q-other')].map((i) => i.value).filter(Boolean),
    shownPicks: [...q.querySelectorAll('label.q-option')].filter(shown).map((o) => text(o.querySelector('span:not(.q-num):not(.q-hint)')) || text(o.querySelector('.q-other-name'))),
  }));
  const failed = [...document.querySelectorAll('#log .tool')].filter((r) => shown(r) && !r.hidden).map((r) => ({ name: text(r.querySelector('.tool-name')),
    state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '' }));
  return { rows, calls: failed, status: document.body.dataset.status || '', log: text(document.getElementById('log')), docked: !!document.querySelector('.question.cc-ask.docked'),
    interrupted: [...document.querySelectorAll('#log .interrupted-row')].filter(shown).map(text) };
}

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { page, call, check, shot, until, sleep, reload } = t;
  const picture = async (name, opts) => { await page.mouse.move(2, 450); await shot(name, { part: EDITOR, ...opts }); };
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const c = await open(t, 'claude-questions');
  if (!c) return;
  let f = c.page;
  const card = (want) => until(async () => { const r = await f.evaluate(readCard); return want(r) ? r : null; }, 10000, 200);
  const cardNow = () => f.evaluate(readCard);
  const ended = (reply) => until(async () => { const r = await f.evaluate(readAsked); return r.status === 'idle' && r.log.includes(reply) && !r.docked ? r : null; }, 30000, 300);
  try {
    // Q1. Two questions: the card's first row is their headers, and the call's row is named "2 questions".
    await c.send(`${TURN} two`);
    const first = await card((r) => r.card && r.tabs.length === 2);
    if (!check(!!first, 'the two questions come as a card above the message box', await cardNow())) return;
    check(first.inDock && first.above && first.firstIsTabs && first.tabs.map((x) => x.label).join(',') === 'Drink,Color' && !first.title,
      "the card's first row is the questions' headers, Drink and Color, with no title over them or beside them", first);
    check(first.tabs.every((x) => x.ring && !x.tick) && first.tabs[0].active && first.tabs[0].underlined && !first.tabs[1].underlined,
      'each header not yet answered has a small ring before it and no tick, and Drink, the one shown, is underlined', first.tabs);
    check(first.question === 'Which drink?' && first.questionSize === '14px' && first.questionWeight >= 600 && !first.questionUnderlined,
      'the question is in bold at 14px, with no line under it', { question: first.question, size: first.questionSize, weight: first.questionWeight, underlined: first.questionUnderlined });
    check(first.options.map((o) => `${o.name}/${o.hint}`).join(',') === 'Tea/Tea,Coffee/Hot and strong' && first.options.every((o) => !o.framed),
      "its choices have no frames, each description under its choice, Tea's too though it says what its name does", first.options);
    check(first.submit.startsWith('Next question') && first.submitOff, 'while no choice is picked, Next question cannot be pressed', { submit: first.submit, disabled: first.submitOff });
    check(first.fits, 'the card is no wider than the page, and the page has no scroll bar across it', first.width);
    check(first.row === '2 questions', 'the call\'s row in the log is named "2 questions"', first);

    // Q1b. Its sizes and inks, as the panel's new look draws them.
    const near = (a, b, d) => Math.abs(a - b) <= d;
    const look = await f.evaluate(readSizes);
    if (check(!!look && look.tabs.length === 2 && look.options.length === 3 && !!look.submit, 'the card has its two headers, three answers and its main button to measure', look)) {
      const [shownTab, otherTab] = look.tabs;
      check(look.tabs.every((x) => x.size === '12px' && near(x.height, 28, 1) && x.weight === 500),
        "each header is at 12px for the chat's 13px text, in a medium weight, and 28px high with its line", look.tabs);
      check(shownTab.active && !otherTab.active && shownTab.contrast > otherTab.contrast, 'the header shown is in a brighter ink than the one not shown', look.tabs);
      const [tea, coffee, other] = look.options;
      check(near(tea.height, 48, 1) && near(coffee.height, 48, 1) && near(other.height, 32, 1),
        'an answer with its description is 48px high, and Other, with none, 32px', look.options.map((o) => ({ name: o.name, height: o.height })));
      check(look.options.every((o) => o.nameWeight === 500 && o.nameSize === '13px' && o.nameContrast > look.text),
        "each answer's name is at 13px in a medium weight, in an ink brighter than the page's text", { text: look.text, names: look.options.map((o) => ({ name: o.name, weight: o.nameWeight, size: o.nameSize, contrast: o.nameContrast })) });
      check([tea, coffee].every((o) => !!o.hint && near(parseFloat(o.hint.size), 12.09, 0.05)), 'a description is at .93 of the text, 12.09px', [tea.hint, coffee.hint]);
      check(look.options.every((o) => !!o.mark && o.mark.width === 16 && o.mark.height === 16 && o.mark.onName),
        "each round button is 16px across, on its name's line", look.options.map((o) => o.mark));
      const b = look.submit;
      check(b.off && /^Next question/.test(b.words) && near(b.height, 28, Math.max(0.5, look.px)) && b.weight === 500 && b.fill > 0 && b.fill < 64 && b.outline === 'none' && b.edge === 0,
        'Next question, held while nothing is picked, is 28px high in a medium weight on a faint fill, with no edge and no dashed line', b);
      const wantSide = look.page >= 400 ? '12px' : '8px';
      check(look.side.left === wantSide && look.side.right === wantSide, `on a page ${look.page}px wide the card keeps ${wantSide} at its sides`, look.side);
      check(!look.folded && look.block.top === '10px' && look.block.bottom === '10px', 'not folded, the card keeps 10px above and below', look.block);
      const sp = look.spacing;
      const want = sp ? Math.min(Math.max(0.3 * 12, (3 * sp.row) / 100 - 3), 0.9 * 12) : 0;
      check(!!sp && sp.container === 'inline-size' && sp.gap === '2px' && near(sp.margin, want, 0.3) && near(sp.between, want + 2, 0.6),
        `the second header is 2px and ${Math.round(want * 10) / 10}px after the first: 3% of the ${sp ? sp.row : '?'}px head row less 3px, between .3 and .9 of the 12px text`, sp);
    }
    await f.locator('.question.docked .q-card-fold').first().click();
    const folded = await until(async () => { const r = await f.evaluate(readSizes); return r && r.folded ? r : null; }, 5000, 100);
    check(!!folded && folded.block.top !== '10px' && folded.block.bottom !== '10px', 'folded to its head row, it does not keep the 10px above and below', folded && folded.block);
    await f.locator('.question.docked .q-card-fold').first().click();
    const unfolded = await until(async () => { const r = await f.evaluate(readCard); return r.card && r.question === 'Which drink?' && r.options.length === 2 ? r : null; }, 5000, 100);
    check(!!unfolded, 'unfolded again, the card shows its question and choices', unfolded || await cardNow());
    await picture('claude-ask-07-sizes', { features: ['claude-question-card-sizes'],
      expect: 'The question card right above the message box, nothing picked yet, with as much room above its first row as below its last. Its first row: "○ Drink" underlined and in a brighter white than "○ Color", both in small text with about 13 pixels between them on this wide card, the row taller than the text with room above and below the words. Under the question "Which drink?" the answers "1 ○ Tea" with "Tea" under it in grey, "2 ○ Coffee" with "Hot and strong", and "3 ○ Other": each name a little heavier and brighter than plain text, the grey description well under its name, the number and the small round button level with the name, not centred between the name and its description. The main button "Next question" across the card on a faint grey fill with rounded corners, its words grey. Not: a dashed or solid outline round the main button.' });

    // Q2. Tea answers the first and goes on to the second by itself; back on the first, Next question holds the count.
    await f.locator('.question.docked .q-field:not([hidden]) label.q-option', { hasText: 'Tea' }).first().click();
    const moved = await card((r) => r.question === 'Which color?');
    check(!!moved && moved.tabs[0].answered && moved.tabs[1].active, 'picking Tea answers Drink and goes on to Which color? by itself', moved || await cardNow());
    check(!!moved && moved.tabs[0].tick && !moved.tabs[0].ring && moved.tabs[1].ring && moved.tabs[1].underlined && !moved.tabs[0].underlined,
      'Drink now has a tick in place of its ring, and Color, the one shown, is underlined', moved && moved.tabs);
    check(!!moved && moved.submit.startsWith('Submit answers') && moved.count === '1 of 2 answered' && moved.countInSubmit && moved.countAtRight && !moved.dot,
      'the main button says "Submit answers" with "1 of 2 answered" at its right end, and no dot between them', moved && { submit: moved.submit, count: moved.count, inside: moved.countInSubmit, right: moved.countAtRight, dot: moved.dot });
    await f.locator('.question.docked .q-tab', { hasText: 'Drink' }).first().click();
    const back = await card((r) => r.question === 'Which drink?');
    check(!!back && back.submit.startsWith('Next question') && !back.submitOff && back.count === '1 of 2 answered' && back.countInSubmit,
      'back on Drink, the main button says Next question with "1 of 2 answered" inside it', back || await cardNow());
    await picture('claude-ask-01-card', { features: ['claude question card'],
      expect: 'A Claude Code chat tab. In the log the message "[turn:t6-asks-questions] two", the reply "A question first." and under it a row "2 questions". Right above the message box, a card no wider than the tab: its first row is the two headers, "✓ Drink" underlined as the one shown and "○ Color" with a small ring before it, with a fold arrow and an × at the right end of that row; no title anywhere on the card. Under them the question "Which drink?" in bold, not underlined, then the choices with no frames: "1 Tea" with "Tea" under it in grey, picked and on a shaded row, "2 Coffee" with "Hot and strong" under it, and "3 Other" with no text box. The main button reads "Next question" with "1 of 2 answered" in smaller words at its right end, inside the button. No scroll bar across the bottom of the tab.' });

    // Q3. Next question goes to Color, whose Other is a choice; its box shows once it is picked and counts once it has words.
    await f.locator('.question.docked .q-submit').first().click();
    const color = await card((r) => r.question === 'Which color?');
    check(!!color && !!color.other && color.other.name === 'Other' && color.other.radio && !color.other.box,
      'Next question goes to Which color?, whose last choice is Other, a choice like the others, with no box for words while it is not picked', color || await cardNow());
    await f.locator('.question.docked .q-field:not([hidden]) .q-other-name').first().click();
    const picked = await card((r) => !!r.other && r.other.picked && r.other.box);
    check(!!picked && picked.other.placeholder === 'Type your answer…' && !picked.tabs[1].answered,
      'picking Other opens its box, "Type your answer…", and with no words in it Color is not yet answered', picked || await cardNow());
    await f.fill('.question.docked .q-field:not([hidden]) input.q-other', 'Purple');
    const typed = await card((r) => r.tabs.length === 2 && r.tabs[1].answered);
    check(!!typed && typed.submit.startsWith('Submit answers'), 'with words in the box Color is answered and the main button says Submit answers', typed || await cardNow());
    await picture('claude-ask-02-other', { features: ['claude question card'],
      expect: 'The same card, now on the "Color" tab, which is underlined; both headers have a tick and no ring. The question "Which color?" in bold, the choices "1 Red" with "Like a stop sign" and "2 Blue" with "Like the sky" in grey under them, and "3 Other" picked, on a shaded row, with a text box under its name holding "Purple". The main button reads "Submit answers". The card sits right above the message box and is no wider than the tab.' });

    // Q4. Submitted: the model gets the answers, and the row in the log, still "2 questions", holds the form with them ticked.
    await f.locator('.question.docked .q-submit').first().click();
    const reply = Q.said({ 'Which drink?': 'Tea', 'Which color?': 'Purple' });
    const one = await ended(reply);
    check(!!one, `the answers go to the program and the model's reply names them: "${reply}"`, one || await f.evaluate(readAsked));
    const answered = one ? one.rows.find((r) => r.decision === 'answered') : null;
    check(!!answered && answered.picked.join(',') === 'Tea,Other' && answered.own.join(',') === 'Purple',
      "the question's row in the log holds the form with Tea and Other ticked and Purple in Other's box", one && one.rows);
    check(!!one && ((!!answered && answered.label === '2 questions') || one.calls.some((x) => x.name === '2 questions')) && !one.calls.some((x) => x.name === 'Question'),
      'answered, the row in the log is still named "2 questions"', one && { rows: one.rows, calls: one.calls });
    check(!!one && !one.calls.some((x) => x.name === 'AskUserQuestion' || x.state === 'error'), 'and no call of AskUserQuestion of its own, nor a failed one, shows', one && one.calls);
    await picture('claude-ask-03-answered', { features: ['claude question answered'],
      expect: `The log of the Claude Code tab: the message, "A question first.", then the answered questions' row named "2 questions" with "Answered" and an arrow at its right, under it a box with "Which drink?" and only the picked "Tea" ticked, and "Which color?" with only "Other" ticked and "Purple" beside or under it; the choices not picked are not shown. Then the reply "${reply}". No card above the message box.` });

    // Q5. One question: its header heads the card; closed with the card's ×, its row says Declined and the turn stops.
    await c.send(`${TURN} one`);
    const single = await card((r) => r.card && r.question === 'Ship it now?');
    if (!check(!!single, 'the one question comes as a card above the message box', await cardNow())) return;
    check(single.firstIsTabs && single.tabs.map((x) => x.label).join(',') === 'Ship' && !single.title && single.row === 'Question',
      "one question's card is headed by its header alone, with no title, and the call's row is named Question", single);
    check(single.fits, 'that card too is no wider than the page', single.width);
    await picture('claude-ask-04-one', { features: ['claude question card'],
      expect: 'The card above the message box now has one question: its first row is the header "Ship" in bold grey with the fold arrow and the × at the right of that row and no title, then "Ship it now?" in bold and the choices "1 Yes" with "Ship today" and "2 No" with "Wait for the review" in grey under them, and "3 Other". The main button reads "Submit answer". The row over it in the log is named "Question".' });

    // Q5b. On a page under 400px wide the card keeps 8px at its sides.
    const share = await page.evaluate((w) => { const e = document.querySelector('#workbench\\.parts\\.editor'); const all = e ? e.getBoundingClientRect().width : 0;
      return all > 0 ? Math.min(0.8, Math.max(0.15, w / all)) : 0.3; }, NARROW_GROUP);
    await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
    f = await until(c.pageOf, 20000) || f;
    const narrow = await until(async () => { const r = await f.evaluate(readSizes); return r && r.page < 400 ? r : null; }, 15000, 300);
    check(!!narrow && narrow.side.left === '8px' && narrow.side.right === '8px', 'on a page under 400px wide the card keeps 8px at its sides, as the panel\'s new look does',
      narrow ? { page: narrow.page, side: narrow.side } : await f.evaluate(readSizes));
    const thin = await f.evaluate(readCard);
    check(!!thin && thin.card && thin.fits, 'and the card is still no wider than the page', thin && thin.width);
    if (narrow) {
      await picture('claude-ask-08-narrow', { features: ['claude-question-card-sizes'],
        expect: 'The Claude Code chat squeezed into the left part of the editor area, under 400 pixels wide, an empty editor group to its right. The card with "Ship it now?" right above the message box, as wide as the message box: its words start 8 pixels inside its left edge and the main button "Submit answer" ends 8 pixels inside its right edge. No scroll bar across the bottom of the chat.' });
    }
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => false);
    f = await until(c.pageOf, 20000) || f;
    await f.locator('.question.docked .q-card-close').first().click();
    /* The × cancels the question, which stops the turn, as on the Claude Code panel: the program writes the
       interrupted line and gives no reply. */
    const two = await until(async () => { const r = await f.evaluate(readAsked); return r.status === 'idle' && r.interrupted.length && !r.docked ? r : null; }, 30000, 300);
    const dismissed = two ? two.rows.find((r) => r.questions.includes('Ship it now?')) : null;
    check(!!dismissed && dismissed.decision === 'dismissed' && dismissed.state === 'Declined' && !dismissed.picked.length,
      "the card's × dismisses the question: its row in the log says Declined at its right, with nothing ticked", two || await f.evaluate(readAsked));
    check(!!two && two.interrupted.join() === 'Interrupted' && !two.log.includes(Q.UNANSWERED), 'and the turn stops: a line Interrupted under it, no reply', two && { interrupted: two.interrupted, log: two.log.slice(-200) });
    await picture('claude-ask-05-dismissed', { features: ['claude question answered'],
      expect: 'At the end of the log: the message "[turn:t6-asks-questions] one", "A question first.", then the question row "Question" with "Declined" in a small grey pill and an arrow at its right, its box holding "Ship it now?" with nothing ticked, and under it a line "Interrupted", no reply after it. No card above the message box. Not: a red "Dismissed", a reply after the row.' });

    // Q6. After a reload, read again from the transcript: the same two rows.
    const before = two ? two.rows.map((r) => ({ label: r.label, decision: r.decision, picked: r.picked, own: r.own })) : [];
    await reload();
    f = await until(c.pageOf, 60000);
    if (!check(!!f, 'after a reload the Claude Code tab has its page again')) return;
    const again = await until(async () => { const r = await f.evaluate(readAsked); return r.rows.length >= 2 && r.interrupted.length ? r : null; }, 30000, 500);
    const after = again ? again.rows.map((r) => ({ label: r.label, decision: r.decision, picked: r.picked, own: r.own })) : [];
    check(!!again && JSON.stringify(after) === JSON.stringify(before),
      'after a reload, the conversation read again shows the answered row with its name, Tea, Other and Purple ticked, and the other declined, as before', { before, after: again || await f.evaluate(readAsked) });
    check(!!again && !again.calls.some((x) => x.name === 'AskUserQuestion' || x.state === 'error'), 'and no failed AskUserQuestion call in their place', again && again.calls);
    await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
    await picture('claude-ask-06-reloaded', { features: ['claude question answered'],
      expect: `The Claude Code tab after the window reloaded, read again from its transcript: the first message and its answered questions' row, named "2 questions", with "Which drink?" and "Tea" ticked and "Which color?" with "Other" ticked and "Purple", the reply "${reply}"; then the second message and its question row with "Declined" in a small grey pill and nothing ticked, with a line "Interrupted" under it that may be below the bottom of the log. No failed AskUserQuestion row anywhere, no red "Dismissed".` });
  } finally {
    await c.close();
  }
}

module.exports = { run, readCard, readAsked };
