# Interactive Circuit Simulator (v1)

A 3D breadboard you can build real DC circuits on. Place a 9 V battery, resistors, red LEDs and wires; the app solves the circuit with Modified Nodal Analysis, lights the LEDs by how much current they get, and animates current flow.

![The demo circuit: 9 V battery, 330 Ω resistor and a lit red LED](docs/screenshot.png)

Built with Vite, React, TypeScript, React Three Fiber, drei, @react-three/postprocessing and Zustand. Tested with Vitest.

## Run it

```bash
npm install
npm run dev     # open the URL Vite prints
npm test        # model, solver and store tests
npm run build   # type-check and production build
```

The app opens with a demo circuit: **9 V battery → 330 Ω → red LED → back to the battery**.

### Controls

| Action | How |
| --- | --- |
| Place a part | Pick Battery / Resistor / LED in the toolbox, then click. Green holes are free, red means a pin is blocked. |
| Move a part | Select tool: drag it. The camera stops orbiting while you drag. |
| Rotate | `R` (while placing, or on the selected part) |
| Remove | `Delete`, or the Delete tool and click |
| Wire | Wire tool: click a hole or battery terminal, then another |
| Cancel | `Esc` |
| Camera | Drag to orbit, scroll to zoom, right-drag to pan |

## Architecture

The code is split so that the physics never depends on the graphics.

```
src/
├─ model/   pure TS: board topology, footprints, placement rules, netlist builder
├─ sim/     pure TS: MNA solver, LED model, linear solver (+ tests)
├─ store/   Zustand: the circuit document and its derived solution
├─ scene/   React Three Fiber: draws the store, never solves anything
└─ ui/      HTML overlay: Toolbox, Measurements, Status
```

Data flows one way:

```
user action → store.commit(newDoc) → solve(newDoc) → { doc, solution } → scene + panels re-render
```

The **circuit document** (`{ elements: [...] }`) is the single source of truth. The solution is derived from it: every change goes through `commit()`, which calls `solve(doc)` once. Nothing solves inside `useFrame`; the render loop only animates (particles, smoke) using the numbers already in the store.

## Net topology

A breadboard is mostly copper strips under plastic. The model mirrors that.

```
        col 1 ................................ col 30
 T+   o o o o o o o o o o o o o ...   ← one net (top + rail)
 T-   o o o o o o o o o o o o o ...   ← one net (top − rail)

 a    o o o o o o ...                 ┐
 b    o o o o o o ...                 │  each COLUMN of a–e is one net
 c    o o o o o o ...                 │  (a 5-hole strip), so a3 b3 c3 d3 e3
 d    o o o o o o ...                 │  are all the same node
 e    o o o o o o ...                 ┘
      ───────── center gap ─────────     strips do NOT cross the gap
 f    o o o o o o ...                 ┐
 …                                     │  f–j: another 5-hole strip per column
 j    o o o o o o ...                 ┘

 B+   o o o o o o o o o o o o o ...   ← one net
 B-   o o o o o o o o o o o o o ...   ← one net
```

- **Static hole → net map.** `src/model/board.ts` builds `HOLE_NET` once at startup: `a3 → strip:top:3`, `g3 → strip:bottom:3`, `T+17 → rail:T+`. The copper never changes, so this map never changes.
- **Battery terminals** are points off the board, each its own net (`term:battery1:+`).
- **Wires merge nets with union-find.** `src/model/netlist.ts` puts every net in a disjoint-set structure and unions the two ends of each wire. Two pins are connected when `find(a) === find(b)`. Union-find answers that in near-constant time, however many wires there are.
- **Pins in the same strip are connected without any wire.** A resistor leg in `a7` and an LED leg in `e7` share `strip:top:7`. That is why the demo works with only two wires.

Placement is valid only if every pin lands on a free hole (`isPlacementValid`). Snapping does not raycast against 420 holes: the scene raycasts one flat plane at the board's top, converts the hit to board-local coordinates, and rounds to the nearest `(row, col)`.

## How the solver works (MNA)

`src/sim/mna.ts` uses **Modified Nodal Analysis**, the same method SPICE uses.

1. **Nodes.** Each base net becomes an unknown voltage. The battery's − net is **ground** (0 V).
2. **Floating nets.** A graph search from ground finds nets with no path to it. They have no defined voltage and would make the matrix singular, so they are reported (`floatingNets`, `OPEN_CIRCUIT`) and left out.
3. **Stamps.** Each element adds its piece to the matrix `A` and the vector `z`:
   - **Resistor R** between nodes i and j: conductance `g = 1/R` is added to `A[i][i]` and `A[j][j]` and subtracted from `A[i][j]` and `A[j][i]`.
   - **Wire**: a resistor of 1 mΩ. Union-find answers "is it connected?"; the solver still treats wires as tiny resistors so every wire has a measurable current.
   - **Battery**: an ideal 9 V voltage source in series with 0.5 Ω internal resistance. A voltage source adds one extra unknown, its current, and one extra row, `V(+) − V(−) = 9`. That extra row is the "modified" part of MNA.
   - **LED** (piecewise-linear):
     - *off*: a 1 GΩ resistor (essentially open)
     - *on*: a 2.0 V source (Vf) in series with 10 Ω (Rs), oriented anode → cathode
4. **Solve** `A·x = z` with Gaussian elimination and partial pivoting (`src/sim/linear.ts`). Pivoting matters here because conductances range from 1e-9 S (off LED) to 1e3 S (wire). If the matrix is singular anyway, the solver reports it and does not crash.
5. **LED iteration.** We do not know in advance which LEDs conduct, so we guess all off, solve, then flip any LED whose state disagrees with the answer: an *on* LED with negative current turns off; an *off* LED with `Vak > Vf` turns on. Repeat until nothing flips, up to 20 times.
6. **Results**: `nodeVoltages`, and for each element `{ current, voltageDrop, power }`, plus warnings:

| Warning | When |
| --- | --- |
| `SHORT_CIRCUIT` | battery current above 2 A |
| `LED_BURNT` | LED current above 30 mA. The LED is latched as burnt in the document and stays dark until you replace it. |
| `REVERSED_LED` | an LED is reverse-biased (cathode more positive than anode) |
| `OPEN_CIRCUIT` | no closed loop, or parts not connected on both ends |

### Worked example: the demo circuit

```
I = (9 V − Vf) / (R + Rs + R_internal) = (9 − 2) / (330 + 10 + 0.5) = 20.56 mA
```

The textbook shortcut `(9 − 2) / 330 = 21.2 mA` ignores the LED's 10 Ω and the battery's 0.5 Ω. The tests check the exact model value and that it is within 3.5% of 21.2 mA.

## Visuals

- **LED brightness**: emissive intensity scales from 0 to 4 as current goes from 0 to 20 mA, with `toneMapped={false}` so it can exceed 1.0.
- **Bloom**: `luminanceThreshold 1.0, intensity 1.2, mipmapBlur`. Lit surfaces stay below 1.0, so only LEDs and current particles glow.
- **Current particles**: one `THREE.Points` buffer for the whole circuit. Each particle stores `(element, t)` and moves along that element's polyline in the direction of **conventional current (+ → −)**, at `clamp(log10(I·1000 + 1) · k)`. Branches under 0.1 mA show none.
- A burnt LED turns dark grey and puffs a little smoke.

## Tests

`npm test` runs:

- **Model**: strips, rails, the center gap, snapping, footprints, rotation, placement, union-find wire merging
- **Solver**: series R + LED (≈ 21 mA), reversed LED (0 A), two LEDs with their own resistors in parallel, a wire across the battery (SHORT_CIRCUIT), resistor and LED pins sharing a 5-hole strip, LED burn-out latch, floating nets
- **Store**: the demo, re-solve on change, burnt latch, placement, wiring

## Not in v1

Switches, motors, capacitors and other parts are out of scope for this version.
