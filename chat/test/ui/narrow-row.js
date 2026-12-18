// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A model of the row under a narrow message box, for the tests of media/composer-fit.js: the row's parts laid out on
 * lines as chat.css and codex-chrome.css lay them out once composer-fit.js has taken `steps`, and read as
 * composer-fit.js reads the page, so that F.lower(row.look) picks the steps the page would pick.
 *
 *   narrowRow({ width, page, parts, gap, pillFont })
 *     width     the row's room inside its padding, in pixels
 *     page      'Claude Code', 'OpenCode' or 'Codex'; a Codex page does not keep the mode's words whole (its send
 *               group has no words: its mode shows its icon alone in the narrow box)
 *     parts     the row's parts in its order, each { name, w, kind } with `w` its width:
 *                 'left'   a button before the model's name (+, /, Codex's Review hooks); the / button is named 'slash'
 *                 'ring'   the context ring; 'clock' the prompt cache's watch, `warm` while it shows its minutes
 *                 'model'  the model's name; 'ide' Codex's IDE context, on the model's line
 *                 'pill'   the selection's pill, `w` its whole width and `word` its last word's
 *                 'own'    this extension's own buttons (history, information, Focus view, sound)
 *                 'more'   the … button
 *                 'send'   the send group, `w` its whole width with the mode's words, `words` the words' own width
 *                 'spacer' the row's spacer, 0 wide, which still takes a gap on each side on the buttons' line
 *     gap       the gap between parts (2px)
 *   returns { look(steps), lines(steps), widths(steps), places(steps) }: look as composer-fit.js's (with `pillCut`,
 *   whether the pill's words are cut), lines from the top down by name, each part's width as laid out, each part's line
 *   from the top and left edge.
 *
 * The rules modelled: in the narrow box with no step taken the model's name and what goes with it (the pill, IDE
 * context) are the line over the buttons'; once a step is taken the lines are drawn from the bottom, the buttons' line
 * lowest, the model's name over it with IDE context, then what went up (the ring and the watch, the / button, this
 * extension's buttons, the … button), then the pill; a part with no room on its line starts a line over it. The send
 * group starts at 54px and grows to its whole width; the pill keeps its words whole on a line of its own where its
 * line has no room for them. Parts folded into the … menu are left out; the … button shows once the fold step is taken.
 */
const MODEL_ORDER = { model: 2, ide: 2 };

function narrowRow({ width, page = 'OpenCode', parts, gap = 2, pillFont = 13 }) {
  const whole = page !== 'Codex';
  const ICONS = ['icon1', 'icon2', 'icon3', 'icon4'];
  function layout(steps) {
    const has = (s) => steps.includes(s);
    const lowered = steps.length > 0;
    const swaps = steps.filter((s) => /^more-swap\d?$/.test(s)).length;
    let up = steps.filter((s) => ICONS.includes(s)).length - swaps;
    const shownParts = [];
    for (const [i, p] of parts.entries()) {
      const q = { ...p, i };
      if (p.kind === 'own') {
        q.up = up > 0;
        if (q.up) up--;
        if (has('fold') && !q.up) continue;
      }
      if (p.kind === 'more' && !has('fold')) continue;
      if (p.kind === 'more') q.up = has('more-up') || swaps > 0;
      if (p.kind === 'clock' && p.warm && has('countdown')) continue;
      if (p.kind === 'pill') q.need = p.w - (has('word') ? p.word || 0 : 0);
      shownParts.push(q);
    }
    const order = (q) => {
      if (!lowered) return ['model', 'pill', 'ide'].includes(q.kind) ? -2 : 0;
      if (q.kind in MODEL_ORDER) return MODEL_ORDER[q.kind];
      if (q.kind === 'pill') return 4;
      if ((q.kind === 'ring' || q.kind === 'clock') && has('readings')) return 3;
      if (q.name === 'slash' && has('menu')) return 3;
      if (q.kind === 'own' && (q.up || has('menu'))) return 3;
      if (q.kind === 'more' && q.up) return 3;
      return 0;
    };
    const sorted = shownParts.map((q) => ({ ...q, order: order(q) })).sort((a, b) => a.order - b.order || a.i - b.i);
    const upper = (q) => (lowered ? q.order >= 2 : q.order <= -2);
    const hyp = (q) => (q.kind === 'send' ? 54 : q.kind === 'pill' ? q.need : q.w);
    const fill = (group) => {
      const lines = [];
      let line = null, used = 0;
      for (const q of group) {
        const w = hyp(q);
        if (!line || used + gap + w > width + 0.01) { lines.push(line = []); used = w; } else used += gap + w;
        line.push({ ...q, at: 0, width: w });
      }
      for (const l of lines) {
        let free = width - l.reduce((n, q) => n + q.width, 0) - gap * (l.length - 1);
        for (const q of l) if (q.kind === 'send') { const add = Math.max(0, Math.min(free, q.w - q.width)); q.width += add; free -= add; }
        for (const q of l) if (q.width > width) q.width = width;
        let x = 0;
        for (const q of l) { q.at = x; x += q.width + gap; }
      }
      return lines;
    };
    const top = fill(sorted.filter(upper));
    const bottom = fill(sorted.filter((q) => !upper(q)));
    /* From the top down: before any step the model's line over the buttons'; after, the buttons' line lowest and each
       line of the model's group over the one before it. */
    const lines = lowered ? [...top.slice().reverse(), ...bottom.slice().reverse()] : [...top, ...bottom];
    return { lines, upperLines: lowered ? top.slice().reverse() : top };
  }
  const all = (lay) => lay.lines.flat();
  const lineOf = (lay, name) => lay.lines.findIndex((l) => l.some((q) => q.name === name));
  function look(steps) {
    const lay = layout(steps);
    const get = (name) => all(lay).find((q) => q.name === name) || null;
    const kindOf = (k) => all(lay).filter((q) => q.kind === k);
    const send = kindOf('send')[0];
    const first = all(lay).find((q) => q.order === 0 && q.kind !== 'send');
    const off = !!send && !!first && lineOf(lay, send.name) !== lineOf(lay, first.name);
    let modeCut = 0, modeShown = 0;
    if (send && send.words) {
      modeShown = send.width - (send.w - send.words);
      modeCut = Math.max(0, send.words - modeShown);
      if (modeCut <= 1 / 128) modeCut = 0;
    }
    const takes = (q) => (q ? q.w + gap : 0);
    const readings = kindOf('ring').concat(kindOf('clock')).reduce((n, q) => n + takes(q), 0);
    const model = kindOf('model')[0];
    const modelLine = model ? lay.lines[lineOf(lay, model.name)] : [];
    const end = modelLine.reduce((n, q) => Math.max(n, q.at + q.width), 0);
    const pill = kindOf('pill')[0];
    const onLine = !!pill && modelLine.includes(pill);
    const give = onLine ? Math.max(0, pill.width - 7 * pillFont) : 0;
    const giveNoWord = onLine ? Math.max(give, !steps.includes('word') ? (pill.word || 0) - Math.max(0, pill.need - pill.width) - 1 : 0) : 0;
    const free = width - end;
    /* The topmost of the lines over the buttons', the pill not counted. */
    const tops = lay.upperLines.map((l) => l.filter((q) => q.kind !== 'pill')).filter((l) => l.length);
    const spare = tops.length ? width - Math.max(...tops[0].map((q) => q.at + q.width)) : free;
    const down = steps.includes('menu') ? [] : kindOf('own').filter((q) => !q.up && q.order === 0);
    const more = kindOf('more')[0];
    const slash = get('slash');
    const pillCut = !!pill && pill.width < pill.need - 1;
    const wordUp = !!pill && whole && !onLine && !steps.includes('word') && pill.w - (pill.word || 0) + gap <= free;
    return { off, modeCut, modeShown, font: 13, warm: kindOf('clock').some((q) => q.warm) && !steps.includes('countdown'), readings,
      room: width - end + give, roomNoWord: width - end + giveNoWord, free, wordCut: !!pill && !steps.includes('word') && (pillCut || wordUp),
      icons: down.length, whole, spare, ownNext: down.length ? takes(down[0]) : 0, more: more && !more.up ? takes(more) : 0,
      slash: slash && !steps.includes('menu') ? takes(slash) : 0, pillCut };
  }
  const lines = (steps) => layout(steps).lines.map((l) => l.map((q) => q.name));
  const widths = (steps) => Object.fromEntries(all(layout(steps)).map((q) => [q.name, q.width]));
  /* Where each part is: the index of its line from the top and its left edge from the row's inner edge. */
  const places = (steps) => { const lay = layout(steps); return Object.fromEntries(lay.lines.flatMap((l, i) => l.map((q) => [q.name, { line: i, x: q.at }]))); };
  return { look, lines, widths, places };
}

module.exports = { narrowRow };
