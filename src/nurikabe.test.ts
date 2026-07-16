import { describe, it, expect } from 'vitest';
import {
  geom,
  propagate,
  isSolved,
  solveAll,
  solve,
  hasUniqueSolution,
  initialState,
  UNKNOWN,
  WHITE,
  BLACK,
  type Puzzle,
} from './nurikabe';
import { BOARDS } from './puzzles';

describe('geometry', () => {
  it('gives four neighbours in the middle, two in a corner', () => {
    const g = geom(4, 4);
    expect(g.nbrs[5].length).toBe(4); // (1,1)
    expect(g.nbrs[0].length).toBe(2); // corner
    expect(g.squares.length).toBe(9); // 3x3 windows in a 4x4
  });
});

describe('propagation (sound, never guesses)', () => {
  it('seals a "1" and blacks the unreachable far corner', () => {
    // clue "1" top-left of a 2x2: it seals its two neighbours, and the far
    // corner (1,1) is reachable by no clue, so it too must be sea.
    const p: Puzzle = { R: 2, C: 2, clues: [1, 0, 0, 0] };
    const s = initialState(p);
    expect(propagate(s, geom(2, 2), p)).toBe(true);
    expect(s[1]).toBe(BLACK);
    expect(s[2]).toBe(BLACK);
    expect(s[3]).toBe(BLACK);
  });

  it('rejects four black cells filling a 2x2 (a pool)', () => {
    const p: Puzzle = { R: 2, C: 2, clues: [0, 0, 0, 0] };
    const s = Int8Array.from([BLACK, BLACK, BLACK, BLACK]);
    expect(propagate(s, geom(2, 2), p)).toBe(false);
  });

  it('seals a completed island: a "1" clue blacks every neighbour', () => {
    const p: Puzzle = { R: 3, C: 3, clues: [0, 0, 0, 0, 1, 0, 0, 0, 0] };
    const s = initialState(p);
    expect(propagate(s, geom(3, 3), p)).toBe(true);
    // the four orthogonal neighbours of centre become sea
    for (const nb of [1, 3, 5, 7]) expect(s[nb]).toBe(BLACK);
  });

  it('rejects an over-grown island (region bigger than its clue)', () => {
    // two adjacent whites but clue says the island is size 1
    const p: Puzzle = { R: 1, C: 3, clues: [1, 0, 0] };
    const s = initialState(p);
    s[1] = WHITE; // force a size-2 white region on a "1"
    expect(propagate(s, geom(1, 3), p)).toBe(false);
  });

  it('rejects two clues merged into one white region', () => {
    const p: Puzzle = { R: 1, C: 3, clues: [1, 0, 1] };
    const s = initialState(p);
    s[1] = WHITE; // bridges the two "1" clues into one region
    expect(propagate(s, geom(1, 3), p)).toBe(false);
  });

  it('blacks out a cell no clue can reach', () => {
    // A single "1" on a 1x4 strip: cells 1,2,3 are all unreachable => black.
    const p: Puzzle = { R: 1, C: 4, clues: [1, 0, 0, 0] };
    const s = initialState(p);
    expect(propagate(s, geom(1, 4), p)).toBe(true);
    expect(s[1]).toBe(BLACK);
    expect(s[2]).toBe(BLACK);
    expect(s[3]).toBe(BLACK);
  });
});

describe('isSolved (ground-truth validator)', () => {
  const g = geom(3, 3);
  const p: Puzzle = { R: 3, C: 3, clues: [1, 0, 1, 0, 0, 0, 1, 0, 1] };
  // valid: four corner islands, a black plus in the middle.
  const good = Int8Array.from([WHITE, BLACK, WHITE, BLACK, BLACK, BLACK, WHITE, BLACK, WHITE]);

  it('accepts a correct board', () => {
    expect(isSolved(good, g, p)).toBe(true);
  });

  it('rejects an unfinished board', () => {
    const s = good.slice();
    s[4] = UNKNOWN;
    expect(isSolved(s, g, p)).toBe(false);
  });

  it('rejects a disconnected sea', () => {
    // move a corner white into the centre so the sea splits
    const s = Int8Array.from([WHITE, BLACK, WHITE, BLACK, WHITE, BLACK, WHITE, BLACK, WHITE]);
    // now centre is white with no clue => also fails island rule, but the point
    // is it is not a valid board:
    expect(isSolved(s, g, p)).toBe(false);
  });

  it('rejects a 2x2 pool', () => {
    const pool: Puzzle = { R: 3, C: 3, clues: [0, 0, 5, 0, 0, 0, 0, 0, 0] };
    // clue "5" island snaking along, leaving a 2x2 black pool bottom-left
    const s = Int8Array.from([BLACK, BLACK, WHITE, BLACK, BLACK, WHITE, WHITE, WHITE, WHITE]);
    expect(isSolved(s, g, pool)).toBe(false);
  });
});

describe('solver', () => {
  it('solves the four-corner board uniquely', () => {
    const p: Puzzle = { R: 3, C: 3, clues: [1, 0, 1, 0, 0, 0, 1, 0, 1] };
    const sols = solveAll(p, 3);
    expect(sols.length).toBe(1);
    expect(isSolved(sols[0], geom(3, 3), p)).toBe(true);
  });

  it('reports a board with no solution as unsolvable', () => {
    // a "2" clue boxed into a corner it cannot grow out of legally is fine;
    // instead: a "1" beside a "1" forces them to merge or leave an island
    // with no clue — make it impossible by demanding all-white on a 1x2 with
    // a single "1" (the other cell can only be black, but then it is a lone
    // black in a strip — still solvable). Use a clue larger than the board:
    const p: Puzzle = { R: 1, C: 2, clues: [3, 0] };
    expect(solve(p)).toBe(null);
    expect(solveAll(p, 2).length).toBe(0);
  });
});

describe('bundled boards are solver-verified', () => {
  it('ships a spread of sizes', () => {
    expect(BOARDS.length).toBeGreaterThanOrEqual(5);
  });

  for (const board of BOARDS) {
    describe(board.name, () => {
      const g = geom(board.puzzle.R, board.puzzle.C);

      it('stored solution is itself valid', () => {
        expect(isSolved(board.solution, g, board.puzzle)).toBe(true);
      });

      it('the solver recovers exactly one solution, equal to the stored one', () => {
        const sols = solveAll(board.puzzle, 2);
        expect(sols.length).toBe(1);
        expect(Array.from(sols[0])).toEqual(Array.from(board.solution));
      });

      it('is reported unique', () => {
        expect(hasUniqueSolution(board.puzzle)).toBe(true);
      });
    });
  }
});
