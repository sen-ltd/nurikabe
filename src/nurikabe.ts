// Nurikabe (ぬりかべ) — engine.
//
// The board is a rectangle of cells. Some cells carry a NUMBER (a clue). The
// solved board paints every cell either WHITE (part of an "island") or BLACK
// (the "sea"), obeying four rules:
//
//   1. Every island is one orthogonally-connected block of white cells and
//      contains exactly one clue.
//   2. An island's size equals its clue's number.
//   3. Two islands never touch orthogonally (a black cell always sits between
//      them; diagonal contact is fine).
//   4. All black cells form one orthogonally-connected sea, and that sea holds
//      no 2x2 block of black cells (no "pool").
//
// The unknown in this puzzle is a single bit per cell — white or black. We model
// it as a three-valued cell (UNKNOWN until decided) and drive a *sound*
// propagation pass to a fixpoint before ever guessing:
//
//   - pool rule:        3 black + 1 unknown in a 2x2 => the unknown is white;
//                       4 black => contradiction.
//   - sealed island:    a white region already the size of its clue seals every
//                       unknown neighbour to black.
//   - over-size / merge: a white region larger than its clue, or holding two
//                       clues, is a contradiction.
//   - reachability:     flood every clue outward through unknown cells within
//                       its remaining budget. Any unknown cell no clue can still
//                       reach must be black; an orphan white cell no clue can
//                       reach is a contradiction.
//
// The flood is deliberately generous (it treats orphan white cells as free to
// pass and never prunes a genuinely reachable cell), so "unreachable => black"
// is always safe. When propagation stalls, a fewest-options backtracking search
// branches on one cell, re-propagates, and counts solutions — enough to *prove*
// a board has exactly one.

export const UNKNOWN = 0;
export const WHITE = 1;
export const BLACK = 2;

export type Cell = typeof UNKNOWN | typeof WHITE | typeof BLACK;

export interface Puzzle {
  R: number;
  C: number;
  /** length R*C, row-major: 0 = blank, n>0 = an island clue of size n. */
  clues: number[];
}

export interface Geom {
  R: number;
  C: number;
  N: number;
  /** orthogonal neighbour indices for each cell. */
  nbrs: number[][];
  /** the four cells of each 2x2 window (top-left anchored), row-major order. */
  squares: [number, number, number, number][];
}

export function geom(R: number, C: number): Geom {
  const N = R * C;
  const nbrs: number[][] = [];
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const ns: number[] = [];
      if (r > 0) ns.push((r - 1) * C + c);
      if (r < R - 1) ns.push((r + 1) * C + c);
      if (c > 0) ns.push(r * C + (c - 1));
      if (c < C - 1) ns.push(r * C + (c + 1));
      nbrs.push(ns);
    }
  }
  const squares: [number, number, number, number][] = [];
  for (let r = 0; r < R - 1; r++) {
    for (let c = 0; c < C - 1; c++) {
      const a = r * C + c;
      squares.push([a, a + 1, a + C, a + C + 1]);
    }
  }
  return { R, C, N, nbrs, squares };
}

/** A fresh board with clue cells pinned WHITE, everything else UNKNOWN. */
export function initialState(p: Puzzle): Int8Array {
  const s = new Int8Array(p.R * p.C);
  for (let i = 0; i < s.length; i++) if (p.clues[i] > 0) s[i] = WHITE;
  return s;
}

/** Indices of every clue cell. */
export function clueCells(p: Puzzle): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.clues.length; i++) if (p.clues[i] > 0) out.push(i);
  return out;
}

/**
 * The connected white region containing `start`, its cells and the single clue
 * value inside it (0 if none, -1 if it holds two or more clues — a merge).
 */
function whiteRegion(
  state: Int8Array,
  g: Geom,
  p: Puzzle,
  start: number,
  seen: Uint8Array,
): { cells: number[]; clue: number } {
  const cells: number[] = [];
  const stack = [start];
  seen[start] = 1;
  let clue = 0;
  while (stack.length) {
    const cur = stack.pop()!;
    cells.push(cur);
    if (p.clues[cur] > 0) clue = clue === 0 ? p.clues[cur] : -1;
    for (const nb of g.nbrs[cur]) {
      if (!seen[nb] && state[nb] === WHITE) {
        seen[nb] = 1;
        stack.push(nb);
      }
    }
  }
  return { cells, clue };
}

/**
 * Run every sound rule to a fixpoint. Mutates `state`. Returns false the moment
 * a contradiction is proven, true otherwise. Never guesses.
 */
export function propagate(state: Int8Array, g: Geom, p: Puzzle): boolean {
  let changed = true;
  while (changed) {
    changed = false;

    // --- pool rule: no 2x2 all-black -------------------------------------
    for (const [a, b, c, d] of g.squares) {
      let black = 0;
      let unknown = -1;
      let unknownCount = 0;
      for (const cell of [a, b, c, d]) {
        if (state[cell] === BLACK) black++;
        else if (state[cell] === UNKNOWN) {
          unknown = cell;
          unknownCount++;
        }
      }
      if (black === 4) return false;
      if (black === 3 && unknownCount === 1) {
        state[unknown] = WHITE;
        changed = true;
      }
    }

    // --- white-region rules: merges, over-size, sealing ------------------
    const seen = new Uint8Array(g.N);
    for (let i = 0; i < g.N; i++) {
      if (state[i] !== WHITE || seen[i]) continue;
      const { cells, clue } = whiteRegion(state, g, p, i, seen);
      if (clue === -1) return false; // two clues merged
      if (clue > 0) {
        if (cells.length > clue) return false; // island too big
        if (cells.length === clue) {
          // sealed: every unknown neighbour becomes sea
          for (const cell of cells) {
            for (const nb of g.nbrs[cell]) {
              if (state[nb] === UNKNOWN) {
                state[nb] = BLACK;
                changed = true;
              }
            }
          }
        }
      }
    }

    // --- reachability flood ---------------------------------------------
    // A cell can be white only if some clue's island could still grow to
    // include it. Flood each clue outward, spending one budget per UNKNOWN
    // cell entered (orphan white cells are free to cross). This over-counts
    // reach, so any cell left unreached is provably black.
    const reach = new Uint8Array(g.N);
    // Label each cell with its clued-region id (or -1) so a flood never
    // crosses through a *different* clue's white cells.
    const region = new Int32Array(g.N).fill(-1);
    const seen2 = new Uint8Array(g.N);
    const clued: { id: number; cells: number[]; clue: number }[] = [];
    for (let i = 0; i < g.N; i++) {
      if (state[i] !== WHITE || seen2[i]) continue;
      const { cells, clue } = whiteRegion(state, g, p, i, seen2);
      if (clue > 0) {
        const id = clued.length;
        for (const cell of cells) region[cell] = id;
        clued.push({ id, cells, clue });
      }
    }

    for (const { id, cells, clue } of clued) {
      const budget = clue - cells.length;
      if (budget < 0) return false;
      for (const cell of cells) reach[cell] = 1;
      if (budget === 0) continue;
      // BFS layered by unknown-cells-spent.
      const spent = new Float64Array(g.N).fill(Infinity);
      const queue: number[] = [];
      for (const cell of cells) {
        spent[cell] = 0;
        queue.push(cell);
      }
      for (let h = 0; h < queue.length; h++) {
        const cur = queue[h];
        const base = spent[cur];
        for (const nb of g.nbrs[cur]) {
          if (state[nb] === BLACK) continue;
          if (state[nb] === WHITE && region[nb] !== -1 && region[nb] !== id) continue;
          const cost = state[nb] === UNKNOWN ? 1 : 0; // orphan white free
          const nd = base + cost;
          if (nd <= budget && nd < spent[nb]) {
            spent[nb] = nd;
            reach[nb] = 1;
            queue.push(nb);
          }
        }
      }
    }

    for (let i = 0; i < g.N; i++) {
      if (reach[i]) continue;
      if (state[i] === UNKNOWN) {
        state[i] = BLACK;
        changed = true;
      } else if (state[i] === WHITE && region[i] === -1) {
        return false; // orphan white that no clue can reach
      }
    }
  }
  return true;
}

/**
 * Validate a fully-decided board (no UNKNOWN) against all four rules.
 * Used at search leaves and by the test suite.
 */
export function isSolved(state: Int8Array, g: Geom, p: Puzzle): boolean {
  for (let i = 0; i < g.N; i++) if (state[i] === UNKNOWN) return false;

  // islands: each white region has exactly one clue and matching size.
  const seen = new Uint8Array(g.N);
  for (let i = 0; i < g.N; i++) {
    if (state[i] !== WHITE || seen[i]) continue;
    const { cells, clue } = whiteRegion(state, g, p, i, seen);
    if (clue <= 0) return false; // clueless island, or a merge (clue === -1)
    if (cells.length !== clue) return false;
  }

  // no 2x2 pool.
  for (const [a, b, c, d] of g.squares) {
    if (state[a] === BLACK && state[b] === BLACK && state[c] === BLACK && state[d] === BLACK) {
      return false;
    }
  }

  // sea is one connected region.
  let firstBlack = -1;
  let blackCount = 0;
  for (let i = 0; i < g.N; i++) {
    if (state[i] === BLACK) {
      blackCount++;
      if (firstBlack === -1) firstBlack = i;
    }
  }
  if (blackCount > 0) {
    const seenB = new Uint8Array(g.N);
    const stack = [firstBlack];
    seenB[firstBlack] = 1;
    let reached = 0;
    while (stack.length) {
      const cur = stack.pop()!;
      reached++;
      for (const nb of g.nbrs[cur]) {
        if (!seenB[nb] && state[nb] === BLACK) {
          seenB[nb] = 1;
          stack.push(nb);
        }
      }
    }
    if (reached !== blackCount) return false;
  }
  return true;
}

/** Pick the UNKNOWN cell touching the most decided cells (most constrained). */
function pickBranch(state: Int8Array, g: Geom): number {
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < g.N; i++) {
    if (state[i] !== UNKNOWN) continue;
    let score = 0;
    for (const nb of g.nbrs[i]) if (state[nb] !== UNKNOWN) score++;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/**
 * Find up to `limit` solutions, returned as decided-state copies. Propagates
 * before every branch, so with limit=2 it doubles as a uniqueness proof.
 */
export function solveAll(p: Puzzle, limit = 2): Int8Array[] {
  const g = geom(p.R, p.C);
  const out: Int8Array[] = [];

  const recurse = (state: Int8Array): void => {
    if (out.length >= limit) return;
    if (!propagate(state, g, p)) return;
    const cell = pickBranch(state, g);
    if (cell === -1) {
      if (isSolved(state, g, p)) out.push(state);
      return;
    }
    for (const guess of [BLACK, WHITE] as const) {
      if (out.length >= limit) return;
      const next = state.slice();
      next[cell] = guess;
      recurse(next);
    }
  };

  recurse(initialState(p));
  return out;
}

/** The unique solution, or null if a board has zero or many. */
export function solve(p: Puzzle): Int8Array | null {
  const all = solveAll(p, 2);
  return all.length === 1 ? all[0] : null;
}

/** Whether a board is well-formed: exactly one solution. */
export function hasUniqueSolution(p: Puzzle): boolean {
  return solveAll(p, 2).length === 1;
}
