// The bundled boards. Each is authored as its own SOLVED grid (which cells are
// black sea) alongside the clue numbers that grid earns, so a clue can never
// drift out of sync with an answer. Every board here was emitted by
// tools/generate.mts, which grows random white islands over a pool-free
// connected sea, drops one number per island, and keeps the clue set only if
// the engine proves it has exactly one solution. src/nurikabe.test.ts re-solves
// each board and asserts it recovers exactly this grid.

import { type Puzzle } from './nurikabe';

export interface Board {
  name: string;
  puzzle: Puzzle;
  /** the solved grid as an Int8Array of WHITE/BLACK cell states. */
  solution: Int8Array;
}

interface Raw {
  name: string;
  R: number;
  C: number;
  /** one string per row: a digit is a clue, '.' is blank. */
  clues: string[];
  /** one string per row of the solved grid: '#' is black sea, '.' is white. */
  solution: string[];
}

const BLACK = 2;
const WHITE = 1;

/** Parse a clue grid + solved grid into a puzzle and its solution state. */
export function parseBoard(raw: Raw): Board {
  const { name, R, C } = raw;
  if (raw.clues.length !== R) throw new Error(`board "${name}" has ${raw.clues.length} clue rows, expected ${R}`);
  if (raw.solution.length !== R) throw new Error(`board "${name}" has ${raw.solution.length} solution rows, expected ${R}`);
  const clues: number[] = [];
  const solution = new Int8Array(R * C);
  for (let r = 0; r < R; r++) {
    const cr = raw.clues[r];
    const sr = raw.solution[r];
    if (cr.length !== C) throw new Error(`board "${name}" clue row ${r} has ${cr.length} cells, expected ${C}`);
    if (sr.length !== C) throw new Error(`board "${name}" solution row ${r} has ${sr.length} cells, expected ${C}`);
    for (let c = 0; c < C; c++) {
      const ch = cr[c];
      clues.push(ch === '.' ? 0 : Number(ch));
      solution[r * C + c] = sr[c] === '#' ? BLACK : WHITE;
    }
  }
  return { name, puzzle: { R, C, clues }, solution };
}

const RAW: Raw[] = [
  {
    name: 'Tide Pool',
    R: 5,
    C: 5,
    clues: ['.....', '2..1.', '.....', '3....', '...2.'],
    solution: ['#####', '..#.#', '#####', '..#.#', '.##.#'],
  },
  {
    name: 'Sandbar',
    R: 6,
    C: 6,
    clues: ['......', '..2..4', '......', '.2...2', '......', '.2...2'],
    solution: ['####..', '#..#..', '######', '#..#..', '######', '#..#..'],
  },
  {
    name: 'Archipelago',
    R: 7,
    C: 7,
    clues: ['..1..1.', '4...1..', '..2...1', '....1..', '......2', '1.1.1..', '.......'],
    solution: ['.#.##.#', '.###.##', '.#.###.', '.#.#.##', '######.', '.#.#.#.', '#######'],
  },
  {
    name: 'Lagoon',
    R: 8,
    C: 8,
    clues: ['....1...', '1.1...1.', '.1......', '....3.1.', '........', '.2.1.2..', '..4.....', '......2.'],
    solution: ['####.###', '.#.###.#', '#.##.###', '###..#.#', '#.######', '#.#.#..#', '##.#####', '#...#..#'],
  },
  {
    name: 'Reef',
    R: 9,
    C: 9,
    clues: ['.2......6', '....1....', '..2......', '....1.1..', '..2......', '.........', '.1......4', '....5....', '1.1.....2'],
    solution: ['#..#####.', '####.#...', '#..#####.', '####.#.#.', '#..######', '####.#..#', '#.#..##..', '####..###', '.#.####..'],
  },
  {
    name: 'Open Sea',
    R: 10,
    C: 10,
    clues: ['.1........', '...2..4..3', '.1......1.', '..........', '.3..1.1.1.', '.....1....', '.......2.1', '...2.1....', '.2.......1', '...1.1.1..'],
    solution: ['#.######..', '###.#..##.', '#.#.#..#.#', '##########', '#..#.#.#.#', '#.###.####', '###.###.#.', '#.#.#.#.##', '#.#######.', '###.#.#.##'],
  },
];

export const BOARDS: Board[] = RAW.map(parseBoard);
