// Quick sanity probe: a hand-authored 3x3 with four corner "1" islands.
import { solveAll, isSolved, geom, WHITE, BLACK, type Puzzle } from '../src/nurikabe.ts';

const p: Puzzle = {
  R: 3,
  C: 3,
  // 1 . 1
  // . . .
  // 1 . 1
  clues: [1, 0, 1, 0, 0, 0, 1, 0, 1],
};

const sols = solveAll(p, 3);
console.log('solutions found:', sols.length);
for (const s of sols) {
  const g = geom(p.R, p.C);
  console.log('valid:', isSolved(s, g, p));
  let out = '';
  for (let r = 0; r < p.R; r++) {
    for (let c = 0; c < p.C; c++) {
      const v = s[r * p.C + c];
      out += v === WHITE ? (p.clues[r * p.C + c] || '□') : v === BLACK ? '■' : '?';
    }
    out += '\n';
  }
  console.log(out);
}
