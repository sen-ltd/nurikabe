// UI shell for the Nurikabe engine in ./nurikabe. The engine is pure; this file
// owns the SVG board, the three-state cell cycle (empty → sea → island-dot),
// live rule feedback (2x2 pools and over-grown islands light up), the one-cell
// Hint, and the animated Solve.

import { geom, solve, isSolved, WHITE, BLACK, type Geom, type Puzzle } from './nurikabe';
import { BOARDS } from './puzzles';

const SVGNS = 'http://www.w3.org/2000/svg';

// player marks (distinct from engine cell states); 0 = empty
const SEA = 1; // painted black (sea)
const ISLE = 2; // pencil-marked white (island)

const boardEl = document.getElementById('board') as unknown as SVGSVGElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const puzzleEl = document.getElementById('puzzle') as HTMLSelectElement;
const hintBtn = document.getElementById('hint') as HTMLButtonElement;
const solveBtn = document.getElementById('solve') as HTMLButtonElement;
const clearBtn = document.getElementById('clear') as HTMLButtonElement;

BOARDS.forEach((b, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = `${b.name} · ${b.puzzle.R}×${b.puzzle.C}`;
  puzzleEl.appendChild(opt);
});

let puzzle: Puzzle = BOARDS[0].puzzle;
let g: Geom = geom(puzzle.R, puzzle.C);
let marks: Int8Array = new Int8Array(0);
let cell = 52;
let animating = false;
let hintedCell = -1;

let rectEls: SVGRectElement[] = [];

function el<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVGNS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function load(i: number) {
  puzzle = BOARDS[i].puzzle;
  g = geom(puzzle.R, puzzle.C);
  marks = new Int8Array(g.N);
  hintedCell = -1;
  cell = Math.max(34, Math.min(60, Math.floor(480 / Math.max(puzzle.R, puzzle.C))));
  buildBoard();
  setStatus('Paint the sea black. Every island holds one number, its exact size.');
  paint();
}

function setStatus(text: string, cls = '') {
  statusEl.textContent = text;
  statusEl.className = cls;
}

function buildBoard() {
  const { R, C } = puzzle;
  const w = C * cell;
  const h = R * cell;
  boardEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
  boardEl.setAttribute('width', String(w));
  boardEl.setAttribute('height', String(h));
  boardEl.replaceChildren();
  boardEl.classList.remove('won');

  rectEls = new Array(g.N);

  for (let i = 0; i < g.N; i++) {
    const r = Math.floor(i / C);
    const c = i % C;
    const x = c * cell;
    const y = r * cell;
    const rect = el('rect', { x, y, width: cell, height: cell, class: 'cell' });
    boardEl.appendChild(rect);
    rectEls[i] = rect;

    if (puzzle.clues[i] > 0) {
      const t = el('text', {
        x: x + cell / 2,
        y: y + cell / 2,
        class: 'clue',
        'font-size': cell * 0.5,
      });
      t.textContent = String(puzzle.clues[i]);
      boardEl.appendChild(t);
    } else {
      rect.addEventListener('click', () => cycle(i));
      rect.style.cursor = 'pointer';
    }
  }
}

/** The engine-facing board: SEA marks are BLACK, everything else is WHITE. */
function derived(): Int8Array {
  const s = new Int8Array(g.N);
  for (let i = 0; i < g.N; i++) s[i] = marks[i] === SEA ? BLACK : WHITE;
  return s;
}

/** Paint every non-clue, non-sea cell as a white island mark. */
function fillIslands() {
  for (let i = 0; i < g.N; i++) {
    if (puzzle.clues[i] === 0 && marks[i] !== SEA) marks[i] = ISLE;
  }
}

/** 2x2 windows made entirely of sea — an illegal pool. */
function poolCells(): Set<number> {
  const bad = new Set<number>();
  for (const [a, b, c, d] of g.squares) {
    if (marks[a] === SEA && marks[b] === SEA && marks[c] === SEA && marks[d] === SEA) {
      bad.add(a);
      bad.add(b);
      bad.add(c);
      bad.add(d);
    }
  }
  return bad;
}

function paint() {
  const pools = poolCells();
  for (let i = 0; i < g.N; i++) {
    const rect = rectEls[i];
    const isClue = puzzle.clues[i] > 0;
    rect.classList.toggle('sea', marks[i] === SEA);
    rect.classList.toggle('island', isClue || marks[i] === ISLE);
    rect.classList.toggle('pool', pools.has(i));
    rect.classList.toggle('hinted', i === hintedCell);
  }

  const won = isSolved(derived(), g, puzzle);
  if (won) {
    boardEl.classList.add('won');
    setStatus('Solved — every island is exact and the sea is one pool-free sheet ✔', 'win');
  } else {
    boardEl.classList.remove('won');
    if (statusEl.classList.contains('win')) setStatus('');
    else if (pools.size) setStatus('No 2×2 block of sea is allowed — see the highlighted cells.', 'bad');
  }
}

function cycle(i: number) {
  if (animating || puzzle.clues[i] > 0) return;
  marks[i] = ((marks[i] + 1) % 3) as 0 | 1 | 2;
  hintedCell = -1;
  paint();
}

// ---- Hint: reveal one correct cell ----------------------------------------

function hint() {
  if (animating) return;
  hintedCell = -1;
  const sol = solve(puzzle);
  if (!sol) {
    setStatus('This board has no unique solution.', 'bad');
    return;
  }
  // First a cell the player got wrong; otherwise the first unpainted sea cell.
  for (let i = 0; i < g.N; i++) {
    if (puzzle.clues[i] > 0) continue;
    const shouldBeSea = sol[i] === BLACK;
    const isSeaNow = marks[i] === SEA;
    if (shouldBeSea && marks[i] === ISLE) {
      marks[i] = SEA;
      hintedCell = i;
      paint();
      setStatus('Fixed a cell you marked as island — it is sea.');
      return;
    }
    if (!shouldBeSea && isSeaNow) {
      marks[i] = ISLE;
      hintedCell = i;
      paint();
      setStatus('Fixed a cell you painted sea — it belongs to an island.');
      return;
    }
  }
  for (let i = 0; i < g.N; i++) {
    if (puzzle.clues[i] === 0 && sol[i] === BLACK && marks[i] !== SEA) {
      marks[i] = SEA;
      hintedCell = i;
      paint();
      setStatus('Revealed one sea cell.');
      return;
    }
  }
  setStatus('Nothing left to reveal.');
}

// ---- Solve: paint the whole sea, sea cell by sea cell ----------------------

function runSolve() {
  if (animating) return;
  hintedCell = -1;
  const sol = solve(puzzle);
  if (!sol) {
    setStatus('This board has no unique solution.', 'bad');
    return;
  }
  marks = new Int8Array(g.N);
  paint();
  animating = true;
  setStatus('Solving…');

  const seaCells: number[] = [];
  for (let i = 0; i < g.N; i++) if (sol[i] === BLACK) seaCells.push(i);
  let k = 0;
  const step = () => {
    if (k >= seaCells.length) {
      fillIslands(); // light up the islands too, so the answer reads at a glance
      animating = false;
      paint();
      return;
    }
    marks[seaCells[k]] = SEA;
    k++;
    paint();
    setTimeout(step, Math.max(12, Math.floor(900 / seaCells.length)));
  };
  step();
}

puzzleEl.addEventListener('change', () => load(Number(puzzleEl.value)));
hintBtn.addEventListener('click', hint);
solveBtn.addEventListener('click', runSolve);
clearBtn.addEventListener('click', () => {
  if (animating) return;
  marks = new Int8Array(g.N);
  hintedCell = -1;
  setStatus('Paint the sea black. Every island holds one number, its exact size.');
  paint();
});

load(0);
