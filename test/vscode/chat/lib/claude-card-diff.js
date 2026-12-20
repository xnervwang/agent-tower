// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of the change in Claude Code's request card for a file, as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-card-diff.js).
 *
 * An Edit raises the version in pyproject.toml from "0.4.0" to "0.5.0": on its card the key "version" and the string
 * "0.4.0" are each in a colour of their own, the colours the theme gives them (the string's that of the theme's
 * strings, set on the page by the extension), and of the strings only the digit that changed, 4 on the removed line and
 * 5 on the added one, is marked, on a stronger fill than its line's and in the strong ink. With a light theme picked
 * the card takes that theme's colours, and with the first theme back again its own.
 *
 * A Write then changes two lines of total.js: its card colours the code, its keywords in the colours of their kinds
 * (for and return in one, function, let and const in another, the numbers in a third), the unchanged lines too, and
 * marks " * item.count" on the line that gained it, and 10 and 12 on the line whose number changed, nothing on an
 * unchanged line. One of its two changes rejected in its diff, the card notes it no larger than the chat's text, as
 * much room over it as under it, with Show Claude's version in the same size, not bold, its words whole with room at
 * both sides, ringed inside its edge, as the panel writes its notes on its card; Show Claude's version shows Claude's change not applied: nothing in it coloured
 * or filled. Yes writes the rest.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-card-diff] Raise the version and count the items in the total.';

/* How the open request `request` draws its change: each row's kind, text and colour, its coloured pieces ({ kind,
   text, color }) and its marked characters ({ tag, text, bg, color, start, end }); whether it is drawn as not
   applied; the theme the page is in, the string colour the extension set on it, and the strong ink. */
function readDiff(request) {
  const yes = document.querySelector(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const card = yes && yes.closest('.permission');
  const diff = card && card.querySelector('.perm-diff');
  if (!diff || diff.hidden) return null;
  const rows = [...diff.querySelectorAll('.diff-row')].map((r) => {
    const text = r.querySelector('.diff-text');
    const k = r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx';
    return {
      k, t: text ? text.textContent : r.textContent.trim(), color: text ? getComputedStyle(text).color : '', bg: getComputedStyle(r).backgroundColor,
      code: text ? [...text.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent, color: getComputedStyle(s).color })) : [],
      words: text ? [...text.querySelectorAll('.cc-word')].map((w) => ({ tag: w.tagName.toLowerCase(), text: w.textContent, bg: getComputedStyle(w).backgroundColor,
        color: getComputedStyle(w).color, start: w.hasAttribute('data-start'), end: w.hasAttribute('data-end') })) : [],
    };
  });
  const probe = document.createElement('span');
  probe.style.color = 'var(--at-ink-strong)';
  diff.append(probe);
  const ink = getComputedStyle(probe).color;
  probe.remove();
  const string = document.createElement('span');
  string.style.color = document.body.style.getPropertyValue('--cc-code-string') || 'transparent';
  diff.append(string);
  const want = getComputedStyle(string).color;
  string.remove();
  return { rows, plain: diff.classList.contains('not-applied'), theme: document.body.dataset.vscodeThemeId || '', light: document.body.classList.contains('vscode-light'),
    string: document.body.style.getPropertyValue('--cc-code-string').trim(), stringColor: want, ink };
}

const CLEAR = 'rgba(0, 0, 0, 0)';
/* The pieces of row `r` of kind `kind`, and the text its marks mark, joined. */
const kinds = (r, kind) => r.code.filter((c) => c.kind === kind);
const marked = (r) => r.words.map((w) => w.text).join('');

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { viaUi } = require('./window').helpers(call);
  const { EDIT, WRITE, DONE } = C.turnOf('claude-card-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before, [WRITE.file]: WRITE.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in cards' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const diffOf = (request) => f.evaluate(readDiff, request);
  const yes = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // CD1. The Edit's card: its code in colour, the digit that changed marked.
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'an Edit of pyproject.toml asks with a card headed "Make this edit to pyproject.toml?"', await f.evaluate(C.readCards))) return;
    const d1 = await until(async () => { const d = await diffOf(e.request); return d && d.string ? d : null; }, 15000, 300) || await diffOf(e.request);
    const del = d1 && d1.rows.find((r) => r.k === 'del');
    const add = d1 && d1.rows.find((r) => r.k === 'add');
    check(!!del && !!add && del.t === EDIT.old && add.t === EDIT.new, 'its change is the line removed and the line added', d1 && d1.rows.map((r) => `${r.k}:${r.t}`));
    check(!!d1 && /^#[0-9a-f]{3,8}$/i.test(d1.string) && !!d1.theme,
      "the extension has read the theme's colour of strings and the page has set it", d1 && { theme: d1.theme, string: d1.string });
    const key = del ? kinds(del, 'tag')[0] : null;
    const str = del ? kinds(del, 'string')[0] : null;
    check(!!key && key.text === 'version' && !!str && str.text === '"0.4.0"' && key.color !== str.color && key.color !== del.color && str.color !== del.color,
      'the key "version" and the string "0.4.0" are each in a colour of their own, neither the colour of the plain text', del && { code: del.code, plain: del.color });
    check(!!str && str.color === d1.stringColor, "the string is in the theme's colour of strings", { string: str && str.color, theme: d1 && d1.stringColor });
    const w4 = del ? del.words : [];
    const w5 = add ? add.words : [];
    check(w4.length === 1 && w4[0].tag === 'del' && w4[0].text === '4' && w4[0].start && w4[0].end && w5.length === 1 && w5[0].tag === 'ins' && w5[0].text === '5',
      'only the digit that changed is marked: 4 in the removed line, 5 in the added one', { removed: w4, added: w5 });
    check(w4.length === 1 && w5.length === 1 && ![w4[0].bg, w5[0].bg].includes(CLEAR) && w4[0].bg !== del.bg && w5[0].bg !== add.bg && w5[0].bg !== w4[0].bg,
      "each mark has a fill of its own, stronger than its line's: one for the removed line, another for the added", { marks: [w4[0], w5[0]], lines: [del && del.bg, add && add.bg] });
    check(w5.length === 1 && w5[0].color === d1.ink && w5[0].color !== (str && str.color), 'and is in the strong ink, not in the colour of the string', { mark: w5[0], ink: d1.ink });
    await shot('card-diff-01-edit', { features: ['claude-card-diff'],
      expect: 'Over the message box the card "Make this edit to pyproject.toml?"; its box has two rows: "− version = "0.4.0"" on a red line and "version = "0.5.0"" on a green line. On both rows the word version is blue and the string "0.4.0" / "0.5.0" orange-brown, = in the plain text colour; on the red row only the 4 sits on a stronger red patch with rounded ends, on the green row only the 5 on a stronger green patch, both digits brighter than the rest of the string. Not: the whole row in one colour, the whole string marked, or anything marked on "version" or "=".' });

    // CD2. A light theme picked: the card takes its colours; the first theme back, its own again.
    const light = await call(`const t = vscode.extensions.all.flatMap((x) => (x.packageJSON.contributes && x.packageJSON.contributes.themes) || [])
      .find((x) => x.uiTheme === "vs" && /light_modern|light_plus/.test(x.path || ""));
      return t ? (t.id || t.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const d2 = await until(async () => { const d = await diffOf(e.request); return d && d.light && d.string && d.string !== d1.string ? d : null; }, 20000, 300) || await diffOf(e.request);
      const s2 = d2 && d2.rows.find((r) => r.k === 'del');
      const str2 = s2 ? kinds(s2, 'string')[0] : null;
      check(!!d2 && d2.light && d2.theme === light && d2.string !== d1.string && !!str2 && str2.color === d2.stringColor && str2.color !== str.color,
        `with the light theme ${light} the page asks again and its strings take that theme's colour`, d2 && { theme: d2.theme, string: d2.string, shown: str2 && str2.color, before: d1.string });
      await shot('card-diff-02-light-theme', { features: ['claude-card-diff'],
        expect: 'The window in a light theme. The same card "Make this edit to pyproject.toml?": version in maroon, the strings "0.4.0" and "0.5.0" in a brighter dark red, the 4 and the 5 each on a stronger red or green patch than its line. Not: the blue and orange-brown of the dark theme on the light page.' });
      await setTheme(themeWas);
      changedTheme = false;
      const d3 = await until(async () => { const d = await diffOf(e.request); return d && d.string === d1.string && d.light === d1.light ? d : null; }, 20000, 300);
      check(!!d3, 'with the first theme back the card has its colours again', d3 || await diffOf(e.request));
    }
    await yes(e.request);
    const edited = await until(() => (C.fileText(folder, EDIT.file) === EDIT.before.replace(EDIT.old, EDIT.new) ? true : null), 15000, 300);
    check(!!edited, 'Yes makes the edit', C.fileText(folder, EDIT.file));

    // CD3. The Write's card: its code's keywords in the colours of their kinds, and what each changed line changed marked.
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const d4 = await until(async () => { const d = await diffOf(w.request); return d && d.rows.some((r) => r.code.length) ? d : null; }, 15000, 300) || await diffOf(w.request);
    const rowOf = (k, has) => (d4 ? d4.rows.find((r) => r.k === k && r.t.includes(has)) : null);
    const gain = rowOf('add', 'item.count');
    const lost = rowOf('del', 'item.price;');
    const ten = rowOf('del', 'LIMIT = 10');
    const twelve = rowOf('add', 'LIMIT = 12');
    check(!!gain && marked(gain) === ' * item.count' && !!lost && marked(lost) === '',
      'the line that gained words marks the words it gained, " * item.count", and its old line nothing', { gained: gain && gain.words, old: lost && lost.words });
    check(!!ten && marked(ten) === '10' && !!twelve && marked(twelve) === '12', 'the line whose number changed marks 10 and 12', { ten: ten && ten.words, twelve: twelve && twelve.words });
    const all = d4 ? d4.rows.flatMap((r) => r.code) : [];
    const colorOf = (kind, text) => (all.find((c) => c.kind === kind && c.text === text) || {}).color;
    const [forC, returnC, letC, constC] = [colorOf('control', 'for'), colorOf('control', 'return'), colorOf('declaration', 'let'), colorOf('declaration', 'const')];
    check(!!forC && forC === returnC && !!letC && letC === constC && forC !== letC && !!colorOf('number', '0'),
      'for and return are in one colour, let and const in another, and the numbers are coloured', all.filter((c) => ['control', 'declaration', 'number', 'wordOperator'].includes(c.kind)));
    const ctx = d4 ? d4.rows.filter((r) => r.k === 'ctx') : [];
    check(ctx.length > 0 && ctx.some((r) => r.code.length) && ctx.every((r) => !r.words.length), 'an unchanged line is coloured and has nothing marked', ctx.map((r) => ({ t: r.t, code: r.code.length, words: r.words.length })));
    await shot('card-diff-03-write', { features: ['claude-card-diff'],
      expect: 'The card "Allow write to total.js?" with its change: unchanged lines such as "let sum = 0;" in colour (let in blue, 0 in light green), "for (const item of items) sum += item.price;" on red and "… sum += item.price * item.count;" on green with for in purple and const in blue, only " * item.count" on a stronger green patch; further down "const LIMIT = 10;" on red with 10 on a stronger red patch and "const LIMIT = 12;" on green with 12 on a stronger green patch. Not: a whole line marked, or a mark on an unchanged line.' });

    // CD4. A change not applied: nothing in it coloured or filled.
    const reject = page.locator(`${C.EDITOR} [aria-label="Reject this change"]`).first();
    const barShown = await reject.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check(barShown, "the write's diff opens beside the conversation with a bar on its first change", barShown);
    if (barShown) await viaUi('agentTower.chat.rejectChange', () => reject.click());
    const noted = barShown ? await until(async () => { const c = (await f.evaluate(C.readCards)).cards.find((x) => x.request === w.request); return c && c.version === 'Show Claude’s version' ? c : null; }, 15000, 300) : null;
    check(!!noted, 'one change rejected, the card offers Show Claude’s version', noted);
    if (noted) {
      /* The note drawn as the panel draws notes on its card, its button drawn like theirs. */
      const look = await f.evaluate(() => {
        const note = document.querySelector('#log .permission:not(.settled) .cc-file-note:not(.cc-cut-note)');
        const button = note && note.querySelector('.cc-file-version');
        if (!button) return null;
        const n = getComputedStyle(note), b = getComputedStyle(button);
        const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
        const card = note.closest('.permission').getBoundingClientRect(), bb = button.getBoundingClientRect();
        const give = 1 / window.devicePixelRatio > 1 ? 1 / window.devicePixelRatio : 0.5;
        return { chat, size: parseFloat(n.fontSize), top: n.marginTop, bottom: n.marginBottom, buttonSize: parseFloat(b.fontSize), weight: b.fontWeight,
          padding: `${b.paddingLeft} ${b.paddingRight}`, border: b.borderTopStyle, ring: b.boxShadow, radius: b.borderTopLeftRadius,
          cut: button.scrollWidth > button.clientWidth + 1, inCard: bb.left >= card.left - give && bb.right <= card.right + give, roomIn: parseFloat(b.paddingLeft) > 0 && parseFloat(b.paddingRight) > 0 };
      });
      check(!!look && look.size >= look.chat * 0.75 && look.size <= look.chat + 0.05 && look.top === look.bottom && look.buttonSize === look.size
        && Number(look.weight) >= 400 && Number(look.weight) <= 600 && look.roomIn && !look.cut && look.inCard && look.border === 'none' && /inset/.test(look.ring),
      'the note is no larger than the chat\'s text, as much room over it as under it, its button in the same size and not bold, its words whole with room at both sides, inside the card, ringed inside its edge', look);
    }
    if (noted) await C.tap(f, '#log .permission:not(.settled) .cc-file-version');
    const d5 = noted ? await until(async () => { const d = await diffOf(w.request); return d && d.plain ? d : null; }, 10000, 300) : null;
    const shown = d5 ? d5.rows.filter((r) => r.k === 'add' || r.k === 'del' || r.k === 'ctx') : [];
    check(!!d5 && shown.length > 0 && shown.every((r) => r.code.every((c) => c.color === r.color) && r.words.every((x) => x.bg === CLEAR && x.color === r.color)),
      'Show Claude’s version draws Claude’s change not applied: no piece in a colour other than its line’s text, no mark filled', d5 && shown.map((r) => ({ t: r.t, color: r.color, code: r.code, words: r.words })));
    await shot('card-diff-04-not-applied', { features: ['claude-card-diff', 'claude-file-note-look'],
      expect: 'The card "Allow write to total.js?" with "You rejected 1 of 2 changes in the diff tab. Choosing Yes applies the rest." in small text a little smaller than the title, and the button "Hide Claude’s version" in the same small size with a thin ring inside its edge rather than a framed outline; its box shows Claude’s whole change with every line in the plain text colour: no blue, purple or orange words, no red or green line backgrounds and no stronger patches on " * item.count", 10 or 12.' });
    await yes(w.request);
    const written = await until(() => { const x = C.fileText(folder, WRITE.file); return x && x !== WRITE.before ? x : null; }, 15000, 300);
    check(!!written && written !== WRITE.after, 'Yes writes the file with the change left only', written);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readDiff };
