# nurikabe

**Nurikabe** (ぬりかべ "plaster wall") with a **constraint-propagation solver**
inside. Every cell is either **white** (part of a numbered *island*) or **black**
(the *sea*). The solver keeps a **three-valued** cell — `UNKNOWN` / `WHITE` /
`BLACK` — and runs **sound deductions to a fixpoint** before it ever guesses:

- **pool rule** — three blacks in a 2×2 force the fourth white; four is illegal.
- **sealed island** — a white region already the size of its clue blacks every
  neighbour.
- **merge / over-size** — two clues in one white region, or a region past its
  number, is a contradiction.
- **reachability flood** — expand every clue outward through unknown cells within
  its remaining budget; **any cell no clue can still reach must be black**.

When logic stalls a **fewest-options** backtracking search takes over and
**proves** every bundled board has a *single* solution. Each board is authored as
its own solved sea, so the clues are read off the answer and can never drift.
TypeScript, no runtime dependencies.

![Nurikabe](assets/screenshot.png)

**Live demo:** https://sen.ltd/portfolio/nurikabe/

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # vitest
npm run build    # production build to dist/
```

Click a cell to cycle sea (black) → island-mark → clear. *Hint* reveals one
guaranteed cell; *Solve* paints the whole sea.

## The rules, and the logic that follows

A Nurikabe grid is **R×C** with some cells carrying a number. A finished board
paints every cell white or black so that:

1. each **island** is one orthogonally-connected white block holding **exactly
   one number**, and its size **equals** that number;
2. islands **never touch** orthogonally (a black cell always separates them);
3. all black cells form **one connected sea** with **no 2×2 pool**.

The single unknown per cell is *white or black*. We model it three-valued and
shrink it with strict deductions, never guesses:

- **Pool rule.** No 2×2 may be all black, so three blacks in a window force the
  fourth cell white; four blacks is an immediate dead end.
- **Sealed island.** A white region whose size already equals its clue is
  finished — every unknown cell touching it becomes sea.
- **Reachability.** A cell can be white only if *some* clue's island could still
  grow to include it. We flood each clue outward, spending one budget per unknown
  cell entered, and **black out every cell no flood reaches**:

```ts
// flood a clue up to its remaining budget; unreached unknowns become sea
for (let i = 0; i < g.N; i++) {
  if (reach[i]) continue;
  if (state[i] === UNKNOWN) { state[i] = BLACK; changed = true; }
  else if (state[i] === WHITE && region[i] === -1) return false; // stranded island
}
```

The flood is deliberately **generous** — it over-counts what each island can
reach (orphan white cells cross for free), so a cell it leaves unreached is
*provably* black. That keeps the deduction sound.

`propagate()` applies all of this to a **fixpoint**, returning `false` the moment
any rule contradicts.

## When logic stalls: search that proves uniqueness

Some boards need a guess. The backtracking solver branches on the **most
constrained** unknown cell (the one touching the most decided cells), tries it
`BLACK` then `WHITE`, and lets propagation prune. A complete assignment is
accepted only when `isSolved()` holds: every island exact and clued, the sea one
connected region, and no 2×2 pool.

```ts
export function hasUniqueSolution(p: Puzzle): boolean {
  return solveAll(p, 2).length === 1;
}
```

`solveAll` enumerates up to a limit; `hasUniqueSolution` stops at two, and the
test suite asserts every bundled puzzle stops at exactly one.

## Puzzles are solver-verified, not hand-keyed

Each board is authored as **its solved grid**. The generator
(`tools/generate.mts`) grows one connected sea by a random walk that **never
completes a 2×2 pool**, reads the leftover white components off as islands, drops
one number per island, and keeps the clue set only if the solver **proves** a
single solution. The tests re-solve every board and assert it recovers
**exactly** the drawn sea:

```ts
expect(hasUniqueSolution(b.puzzle)).toBe(true);              // exactly one answer
expect(Array.from(solve(b.puzzle)!)).toEqual(               // and it's the drawn one
  Array.from(b.solution),
);
```

Same discipline as the Masyu, Hashiwokakero, Star Battle, Kakuro and Akari
entries: ship your levels through your solver.

```
src/nurikabe.ts      — pure engine: three-valued cells, pool + sealed-island +
                       reachability propagation, connected-sea validation,
                       fewest-options backtracking, uniqueness count
src/nurikabe.test.ts — geometry, propagation, validator, uniqueness, solver-exactness
src/puzzles.ts       — solved seas, all generator-made and solver-verified
src/main.ts          — SVG UI: clickable cells, sea / island-mark / clear cycle,
                       2×2-pool highlighting, Hint, animated Solve
tools/generate.mts   — sea-first board generator
```

## License

MIT

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/nurikabe/
- 📝 記事: https://qiita.com/sen-ltd/items/f7d0c544c57b4d93fbd8
- 📝 dev.to: https://dev.to/sendotltd/solving-nurikabe-with-constraint-propagation-three-valued-cells-a-reachability-flood-and-a-3a6l
<!-- /sen-publish:links -->
