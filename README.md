# Origami Simulator

Fold a crease pattern or a sequence of folding steps into a precise 3D
finished model, in the browser.

Two independent engines, one Three.js viewer:

- **Crease Pattern (rigid fold)** — load a [FOLD-format](https://github.com/edemaine/fold/blob/main/doc/spec.md)
  crease pattern and watch it fold from flat to fully-creased. Faces are
  triangulated into rigid panels; each hinge rotates about its crease axis,
  propagated over a spanning tree of the face-adjacency graph. This is
  **exact** for tree-structured patterns (most traditional bases and
  box-pleated designs — see the "Cross Box" example, whose loop-closure
  error is 0 at every fold percent). For crease patterns whose face graph
  has cycles (grid tessellations like Miura-ori, or a fan of triangles
  around one vertex), independently-driven hinges are only an
  approximation at intermediate fold percents — the inspector panel shows
  the exact **loop-closure error** (in pattern units) so that imprecision
  is visible and measurable rather than silently hidden.

- **Fold Steps (sequential)** — describe folding the way instructions do:
  pick a crease line across the paper as it currently looks, and fold one
  side over. The engine tracks a stack of paper layers, clips and reflects
  them, and re-stacks the flipped layers on top (reversed, since flipping
  a stack of paper reverses its order). Every layer carries an exact
  affine transform back to the original flat sheet, so at any step you can
  read off precise original-paper coordinates and even export the
  resulting crease pattern.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # production build to dist/
npm test         # 22 unit tests covering the geometry + both solvers
```

## Loading your own patterns

- **Crease pattern mode**: load any standard `.fold` JSON file (vertices_coords,
  edges_vertices, edges_assignment, edges_foldAngle, faces_vertices).
- **Fold-steps mode**: load a JSON file shaped like `{ title, paper, steps }`
  — see `src/examples/patterns.ts` for the exact `StepSequence` shape.

Use **Export FOLD (.json)** to save the current pose (rigid mode) or the
derived crease pattern (step mode) back out as a FOLD file, and
**Export mesh (.obj)** for a 3D mesh you can open elsewhere.

## Code layout

```
src/core/
  fold.ts        FOLD-format types, parsing, face auto-detection
  geometry.ts     vector/affine math, polygon clipping, ear-clip triangulation
  rigidFold.ts    tree-propagation kinematic solver + loop-closure diagnostic
  stepFold.ts     layer stack: reflect-and-split sequential folding engine
  exportMesh.ts   OBJ writer + file download helper
src/examples/
  patterns.ts     example crease patterns & step sequences, with correctness
                   notes (Kawasaki/Maekawa theorem checks) in the comments
src/viewer/
  main.ts         UI wiring, app state, mode switching
  sceneRigid.ts   builds the solid mesh + colored crease lines for rigid mode
  sceneSteps.ts   builds the stacked-layer mesh for step mode
```

## Precision notes

- Mountain/valley fold-angle convention used throughout: 0&deg; = flat
  (uncreased), +180&deg; = valley fully folded, -180&deg; = mountain fully
  folded.
- The rigid solver preserves every crease's original edge length exactly
  (panels are rigid, not stretched) — verified in `rigidFold.test.ts`.
- The two bundled cyclic examples were hand-verified against Kawasaki's
  theorem (alternating crease-angle sums around a vertex both equal 180&deg;)
  and Maekawa's theorem (mountain-minus-valley count = &plusmn;2 at every
  interior vertex) before being added — see the comments at the top of
  `src/examples/patterns.ts`.
