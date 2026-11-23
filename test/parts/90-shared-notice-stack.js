// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the shared page kit's notice stack draws each card (stackLayout in shared/page/kit.js), for every count of cards
 * and every card drawn out. The cards are laid out at the bottom of the stack and scaled from their top edge, so a card
 * at y with scale s covers [y - height, y - height + s * height], y = 0 being the stack's bottom. Claude Code Plus checks
 * the drawing itself in a browser.
 */
const path = require('path');

module.exports = async ({ ok, bad, eq }) => {
  const kit = require(path.join(__dirname, '..', '..', 'shared', 'page', 'kit.js'));
  eq([typeof kit.noticeStack, typeof kit.stackLayout], ['function', 'function'], 'the kit has the notice stack');
  const S = kit.STACK, H = S.height, P = S.peek, D = S.depth;
  const top = (c) => c.y - H, bottom = (c) => c.y - H + c.scale * H;
  const wrong = [];
  for (let n = 1; n <= D + 4; n++) {
    const rest = kit.stackLayout(n, -1);
    for (let i = 0; i < n; i++) {
      const c = rest[i];
      if (c.shown !== (i <= D)) wrong.push(`${n} cards: card ${i} shown ${c.shown}`);
      if (i && i <= D && top(rest[i - 1]) - top(c) !== P) wrong.push(`${n} cards: card ${i} peeks ${top(rest[i - 1]) - top(c)} px`);
      if (i && c.scale >= rest[Math.min(i, D) - 1].scale && i <= D) wrong.push(`${n} cards: card ${i} is not narrower than the one in front`);
    }
    if (rest[0].y !== 0 || rest[0].scale !== 1) wrong.push(`${n} cards: the front card is not whole`);
    for (let p = 1; p < n; p++) {
      const L = kit.stackLayout(n, p);
      const front = rest[Math.min(p, D + 1) - 1];
      const pulled = L[p];
      if (!pulled.shown || pulled.scale !== 1) wrong.push(`${n} cards, ${p} out: not whole`);
      if (bottom(pulled) !== top(front)) wrong.push(`${n} cards, ${p} out: its bottom ${bottom(pulled)} is not the top ${top(front)} of the card in front`);
      for (let i = 0; i < p; i++) if (JSON.stringify(L[i]) !== JSON.stringify(rest[i])) wrong.push(`${n} cards, ${p} out: card ${i} in front moved`);
      for (let i = p + 1; i < n; i++) if (L[i].y !== rest[i].y - (H - P) || L[i].scale !== rest[i].scale) wrong.push(`${n} cards, ${p} out: card ${i} behind did not make room`);
      if (p <= D) {
        /* The strip card p shows at rest stays inside it on the way out and once out, so the pointer stays on it. */
        const strip = [top(rest[p]), top(rest[p - 1])];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10, y = rest[p].y + t * (pulled.y - rest[p].y), sc = rest[p].scale + t * (pulled.scale - rest[p].scale);
          const at = { y, scale: sc };
          if (top(at) > strip[0] + 1e-9 || bottom(at) < strip[1] - 1e-9) wrong.push(`${n} cards, ${p} out: the strip leaves the card at ${t}`);
        }
      }
    }
  }
  /* Which cards a panel draws in each mode (inMode). */
  {
    const c = (id, at) => ({ sourceId: 'claude-code', sessionId: id, at });
    const a = c('a', 1), b = c('b', 2);
    const ids = (l) => l.map((x) => x.sessionId);
    eq([typeof kit.inMode, typeof kit.cardId, S.foldMs], ['function', 'function', 5000], 'the kit says which cards each mode draws, and a folded card stays 5 seconds');
    eq([ids(kit.inMode([a, b], 'normal', {}, {}, 100)), ids(kit.inMode([a, b], 'quiet', { [kit.cardId(a)]: 200 }, { [kit.cardId(a)]: true }, 100))],
      [['a', 'b'], []], 'normal draws every card; quiet draws none, whatever its time or the pointer');
    eq(ids(kit.inMode([a, b], 'folded', { [kit.cardId(a)]: 200, [kit.cardId(b)]: 50 }, {}, 100)), ['a'],
      'folded draws only the cards whose few seconds are not over');
    eq(ids(kit.inMode([a, b], 'folded', { [kit.cardId(a)]: 50 }, { [kit.cardId(a)]: true }, 100)), ['a'],
      'and keeps one drawn while the pointer or the focus holds it, after its time');
    eq([ids(kit.inMode([a, b], 'odd', {}, {}, 100)), kit.cardId(a) === kit.cardId(c('a', 9))], [['a', 'b'], false],
      'an unknown mode draws as normal, and the same conversation needing the user again is another card');
  }
  if (!wrong.length) ok('at rest each card behind peeks out the same height above the one in front, narrower, up to the depth; one drawn out sits whole on the card in front of it, those in front stay, those behind move up by the same height, and the strip it showed stays under it all the way');
  else bad(`the stack's layout: ${wrong.slice(0, 6).join('; ')}`);
};
