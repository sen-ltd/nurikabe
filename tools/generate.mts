// Board generator. Builds a random *valid solved* grid (white islands + one
// pool-free connected sea), drops one clue number per island, then keeps the
// clue set only if the engine proves it admits exactly one solution. Emits a
// RAW[] literal ready to paste into src/puzzles.ts (between the @@BOARDS@@
// markers).
//
//   npx tsx tools/generate.mts

import { geom, isSolved, solveAll, WHITE, BLACK, type Puzzle } from '../src/nurikabe.ts';

type RNG = () => number;
function mulberry32(seed: number): RNG {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: RNG): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const MAX_ISLAND = 9; // keep clues single-digit

// Build a random valid solved grid, sea-first: grow one connected black sea by
// a random walk that never completes a 2x2 pool, then read the leftover white
// connected components off as islands. Connectivity and pool-freeness hold by
// construction; we only reject when an island ends up larger than MAX_ISLAND
// and cannot be trimmed. Returns the state plus the island cell-lists.
function buildSolved(
  R: number,
  C: number,
  rng: RNG,
): { state: Int8Array; islands: number[][] } | null {
  const g = geom(R, C);
  const state = new Int8Array(g.N).fill(WHITE);

  // does turning `cell` black complete some 2x2 all-black window?
  const wouldPool = (cell: number): boolean => {
    const r = Math.floor(cell / C);
    const c = cell % C;
    for (const [dr, dc] of [
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
    ]) {
      const r0 = r + dr;
      const c0 = c + dc;
      if (r0 < 0 || c0 < 0 || r0 + 1 >= R || c0 + 1 >= C) continue;
      let black = 0;
      for (const cc of [r0 * C + c0, r0 * C + c0 + 1, (r0 + 1) * C + c0, (r0 + 1) * C + c0 + 1]) {
        if (cc === cell || state[cc] === BLACK) black++;
      }
      if (black === 4) return true;
    }
    return false;
  };

  const start = Math.floor(rng() * g.N);
  state[start] = BLACK;
  const black: number[] = [start];
  // Higher sea coverage => smaller, more numerous islands => more clues, which
  // makes a single-clue-per-island puzzle far likelier to be uniquely solvable
  // (and each solver run cheaper) — decisive on the big boards.
  const targetBlack = Math.round(g.N * (0.6 + rng() * 0.1));
  let guard = g.N * 20;

  while (black.length < targetBlack && guard-- > 0) {
    const b = black[Math.floor(rng() * black.length)];
    const cand = shuffle([...g.nbrs[b]], rng);
    for (const w of cand) {
      if (state[w] !== WHITE) continue;
      if (wouldPool(w)) continue;
      state[w] = BLACK;
      black.push(w);
      break;
    }
  }

  // read white connected components; trim any that exceed MAX_ISLAND by
  // blackening a border cell (keeps the sea connected — the cell touches it).
  const componentOf = (cell: number, seen: Uint8Array): number[] => {
    const cells: number[] = [];
    const stack = [cell];
    seen[cell] = 1;
    while (stack.length) {
      const cur = stack.pop()!;
      cells.push(cur);
      for (const nb of g.nbrs[cur]) {
        if (!seen[nb] && state[nb] === WHITE) {
          seen[nb] = 1;
          stack.push(nb);
        }
      }
    }
    return cells;
  };

  let trimGuard = g.N * 4;
  for (;;) {
    const seen = new Uint8Array(g.N);
    let big: number[] | null = null;
    for (let i = 0; i < g.N; i++) {
      if (state[i] === WHITE && !seen[i]) {
        const comp = componentOf(i, seen);
        if (comp.length > MAX_ISLAND) {
          big = comp;
          break;
        }
      }
    }
    if (!big) break;
    if (trimGuard-- <= 0) return null;
    // blacken a border cell of the oversized island that touches the sea and
    // does not open a pool.
    const border = shuffle(
      big.filter((cell) => g.nbrs[cell].some((nb) => state[nb] === BLACK) && !wouldPool(cell)),
      rng,
    );
    if (!border.length) return null;
    state[border[0]] = BLACK;
    black.push(border[0]);
  }

  // collect final islands
  const islands: number[][] = [];
  const seen = new Uint8Array(g.N);
  for (let i = 0; i < g.N; i++) {
    if (state[i] === WHITE && !seen[i]) islands.push(componentOf(i, seen));
  }
  if (islands.length < 2) return null;
  return { state, islands };
}

function makePuzzle(R: number, C: number, clues: number[]): Puzzle {
  return { R, C, clues };
}

// Try to turn one solved grid into a uniquely-solvable clue set.
function deriveUnique(
  R: number,
  C: number,
  solved: { state: Int8Array; islands: number[][] },
  rng: RNG,
): { clues: number[]; solution: Int8Array } | null {
  const g = geom(R, C);
  for (let tries = 0; tries < 24; tries++) {
    const clues = new Array(g.N).fill(0);
    for (const cells of solved.islands) {
      const at = cells[Math.floor(rng() * cells.length)];
      clues[at] = cells.length;
    }
    const p = makePuzzle(R, C, clues);
    const sols = solveAll(p, 2);
    if (sols.length === 1 && eqState(sols[0], solved.state)) {
      // sanity: the intended grid really is THE solution
      if (isSolved(solved.state, g, p)) return { clues, solution: solved.state };
    }
  }
  return null;
}

function eqState(a: Int8Array, b: Int8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function toRaw(name: string, R: number, C: number, clues: number[], solution: Int8Array) {
  const clueRows: string[] = [];
  const solRows: string[] = [];
  for (let r = 0; r < R; r++) {
    let cr = '';
    let sr = '';
    for (let c = 0; c < C; c++) {
      const i = r * C + c;
      cr += clues[i] > 0 ? String(clues[i]) : '.';
      sr += solution[i] === BLACK ? '#' : '.';
    }
    clueRows.push(cr);
    solRows.push(sr);
  }
  return { name, R, C, clues: clueRows, solution: solRows };
}

function generateOne(R: number, C: number, name: string, seed: number) {
  for (let attempt = 0; attempt < 4000; attempt++) {
    const rng = mulberry32(seed + attempt * 2654435761);
    const solved = buildSolved(R, C, rng);
    if (!solved) continue;
    const derived = deriveUnique(R, C, solved, rng);
    if (!derived) continue;
    return toRaw(name, R, C, derived.clues, derived.solution);
  }
  return null;
}

const allSpecs: [number, number, string, number][] = [
  [5, 5, 'Tide Pool', 101],
  [6, 6, 'Sandbar', 202],
  [7, 7, 'Archipelago', 303],
  [8, 8, 'Lagoon', 404],
  [9, 9, 'Reef', 505],
  [10, 10, 'Open Sea', 606],
];
// NK_ONLY=7,10 restricts to those board widths (fast iteration).
const only = (process.env.NK_ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const specs = only.length ? allSpecs.filter(([R]) => only.includes(String(R))) : allSpecs;

const raws = [];
for (const [R, C, name, seed] of specs) {
  const raw = generateOne(R, C, name, seed);
  if (raw) {
    raws.push(raw);
    console.error(`ok  ${name} ${R}x${C} — clues:${raw.clues.join('').replace(/[^0-9]/g, '').length}`);
  } else {
    console.error(`FAIL ${name} ${R}x${C}`);
  }
}

// print the RAW body to stdout for pasting
const body = raws
  .map((r) => {
    const clues = r.clues.map((s) => `'${s}'`).join(', ');
    const sol = r.solution.map((s) => `'${s}'`).join(', ');
    return `  {\n    name: '${r.name}',\n    R: ${r.R},\n    C: ${r.C},\n    clues: [${clues}],\n    solution: [${sol}],\n  },`;
  })
  .join('\n');
console.log(body);
