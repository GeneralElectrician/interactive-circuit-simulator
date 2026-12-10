/**
 * Modified Nodal Analysis (MNA) solver for DC breadboard circuits.
 *
 * Unknowns:  one voltage per node (except ground, fixed at 0 V)
 *          + one current per voltage source (batteries and conducting LEDs).
 *
 * Every element "stamps" its contribution into the matrix A and the vector z,
 * then we solve A·x = z. Resistors add conductance; voltage sources add a row
 * that pins the voltage difference across them.
 *
 * LEDs are non-linear, so we use a piecewise-linear model and iterate:
 *   off → a 1 GΩ resistor
 *   on  → a voltage source Vf in series with Rs, oriented anode → cathode
 * Guess the states, solve, flip any LED whose state disagrees with the result,
 * and repeat until nothing flips (at most 20 times).
 */
import {
  buildNetlist, elementPins,
  type CircuitDoc, type CircuitElement, type BatteryEl, type LedEl,
} from '../model';
import { solveLinear } from './linear';

export const WIRE_RESISTANCE = 1e-3; // 1 mΩ
export const LED_OFF_RESISTANCE = 1e9; // 1 GΩ
export const SHORT_CIRCUIT_CURRENT = 2; // A
export const MAX_LED_ITERATIONS = 20;
/** Currents smaller than this are treated as "no current" (1 µA). */
export const OPEN_CIRCUIT_CURRENT = 1e-6;

export type WarningCode = 'SHORT_CIRCUIT' | 'LED_BURNT' | 'REVERSED_LED' | 'OPEN_CIRCUIT';

export interface SimWarning {
  code: WarningCode;
  message: string;
  elementId?: string;
}

export interface ElementResult {
  /**
   * Amps, positive in the element's own direction: pin 1 → pin 2 for resistors
   * and wires, anode → cathode for LEDs, and out of the + terminal for batteries.
   */
  current: number;
  /** Volts: V(pin 1) − V(pin 2); for batteries V(+) − V(−). */
  voltageDrop: number;
  /** Watts: absorbed for passive parts, delivered for batteries. */
  power: number;
  /** True when the element touches a net with no path to the battery. */
  floating: boolean;
  /** LEDs only: did the final iteration have it conducting? */
  ledOn?: boolean;
}

export interface Solution {
  /** Voltage of every solved base net, relative to the battery's − net. */
  nodeVoltages: Record<string, number>;
  elements: Record<string, ElementResult>;
  warnings: SimWarning[];
  /** Total current delivered by the batteries (A). */
  batteryCurrent: number;
  /** Nets with no path to ground: they have no defined voltage. */
  floatingNets: string[];
  /** LEDs that went over their rating in this solve and should now be latched as burnt. */
  newlyBurnt: string[];
  iterations: number;
  converged: boolean;
}

const ZERO: ElementResult = { current: 0, voltageDrop: 0, power: 0, floating: false };

function emptySolution(doc: CircuitDoc): Solution {
  const elements: Record<string, ElementResult> = {};
  for (const el of doc.elements) elements[el.id] = { ...ZERO, floating: el.kind !== 'battery' };
  return {
    nodeVoltages: {}, elements, warnings: [], batteryCurrent: 0,
    floatingNets: [], newlyBurnt: [], iterations: 0, converged: true,
  };
}

/** Two-terminal view of an element: which base nets its pins sit on. */
interface Branch {
  el: CircuitElement;
  a: string; // pin 1 net (+ for battery, anode for LED)
  b: string; // pin 2 net (− for battery, cathode for LED)
}

export function solve(doc: CircuitDoc): Solution {
  const netlist = buildNetlist(doc);
  const batteries = doc.elements.filter((e): e is BatteryEl => e.kind === 'battery');
  if (batteries.length === 0) return emptySolution(doc);

  // ---- 1. Two-terminal branches (skip parts with a pin off the board).
  const branches: Branch[] = [];
  for (const el of doc.elements) {
    const pins = elementPins(el);
    if (pins.some((p) => p === null)) continue;
    branches.push({ el, a: netlist.netOf(pins[0]!), b: netlist.netOf(pins[1]!) });
  }

  // ---- 2. Ground and floating-net detection.
  // A net with no path (through any element) to ground has no defined voltage and
  // would make the matrix singular, so we find those first with a graph search.
  const ground = netlist.netOf(`${batteries[0].id}:-`);
  const adj = new Map<string, string[]>();
  const link = (x: string, y: string) => {
    if (!adj.has(x)) adj.set(x, []);
    adj.get(x)!.push(y);
  };
  for (const n of netlist.nets) adj.set(n, adj.get(n) ?? []);
  for (const br of branches) {
    link(br.a, br.b);
    link(br.b, br.a);
  }
  const reachable = new Set<string>([ground]);
  const stack = [ground];
  while (stack.length) {
    for (const m of adj.get(stack.pop()!) ?? []) {
      if (!reachable.has(m)) {
        reachable.add(m);
        stack.push(m);
      }
    }
  }
  const floatingNets = netlist.nets.filter((n) => !reachable.has(n));
  const active = branches.filter((br) => reachable.has(br.a) && reachable.has(br.b));

  // ---- 3. Index the unknowns.
  const nodeIndex = new Map<string, number>();
  for (const n of netlist.nets) if (reachable.has(n) && n !== ground) nodeIndex.set(n, nodeIndex.size);
  const idx = (net: string) => (net === ground ? -1 : nodeIndex.get(net)!);

  const leds = active.filter((br): br is Branch & { el: LedEl } => br.el.kind === 'led');
  const ledOn = new Map<string, boolean>(leds.map((br) => [br.el.id, false]));

  // ---- 4. Assemble and solve for a given set of LED states.
  const assemble = () => {
    // Extra unknowns: one internal node + one branch current per battery and per on-LED.
    let size = nodeIndex.size;
    const internal = new Map<string, number>();
    const branchVar = new Map<string, number>();
    for (const br of active) {
      if (br.el.kind === 'battery' || (br.el.kind === 'led' && ledOn.get(br.el.id))) internal.set(br.el.id, size++);
    }
    for (const id of internal.keys()) branchVar.set(id, size++);

    const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
    const z = new Array<number>(size).fill(0);

    const stampR = (i: number, j: number, r: number) => {
      const g = 1 / r;
      if (i >= 0) A[i][i] += g;
      if (j >= 0) A[j][j] += g;
      if (i >= 0 && j >= 0) {
        A[i][j] -= g;
        A[j][i] -= g;
      }
    };
    // Voltage source: V(p) − V(n) = v; its current k flows p → n through the source.
    const stampV = (p: number, n: number, k: number, v: number) => {
      if (p >= 0) {
        A[p][k] += 1;
        A[k][p] += 1;
      }
      if (n >= 0) {
        A[n][k] -= 1;
        A[k][n] -= 1;
      }
      z[k] += v;
    };

    for (const br of active) {
      const a = idx(br.a);
      const b = idx(br.b);
      const el = br.el;
      switch (el.kind) {
        case 'resistor':
          stampR(a, b, el.resistance);
          break;
        case 'wire':
          stampR(a, b, WIRE_RESISTANCE);
          break;
        case 'battery': {
          // − ──[ +V source ]── internal ──[ R_internal ]── +
          const x = internal.get(el.id)!;
          stampV(x, b, branchVar.get(el.id)!, el.voltage);
          stampR(x, a, el.internalResistance);
          break;
        }
        case 'led':
          if (ledOn.get(el.id)) {
            // anode ──[ Vf source ]── internal ──[ Rs ]── cathode
            const y = internal.get(el.id)!;
            stampV(a, y, branchVar.get(el.id)!, el.vf);
            stampR(y, b, el.rs);
          } else {
            stampR(a, b, LED_OFF_RESISTANCE);
          }
          break;
      }
    }
    return { A, z, branchVar };
  };

  let iterations = 0;
  let converged = false;
  let x: number[] = [];
  let branchVar = new Map<string, number>();

  while (iterations < MAX_LED_ITERATIONS) {
    iterations++;
    const sys = assemble();
    const res = solveLinear(sys.A, sys.z);
    if (!res.ok) {
      // Should not happen after floating-net removal, but never crash: report everything as floating.
      const s = emptySolution(doc);
      s.floatingNets = netlist.nets.slice();
      s.converged = false;
      s.warnings.push({ code: 'OPEN_CIRCUIT', message: 'The circuit could not be solved: some nets are floating.' });
      return s;
    }
    x = res.x;
    branchVar = sys.branchVar;

    // Flip any LED whose state disagrees with the solution.
    let flipped = false;
    for (const br of leds) {
      const el = br.el;
      if (el.burnt) continue; // a burnt LED is open for good
      const on = ledOn.get(el.id)!;
      const vak = voltage(x, idx(br.a)) - voltage(x, idx(br.b));
      if (on && x[branchVar.get(el.id)!] < 0) {
        ledOn.set(el.id, false);
        flipped = true;
      } else if (!on && vak > el.vf) {
        ledOn.set(el.id, true);
        flipped = true;
      }
    }
    if (!flipped) {
      converged = true;
      break;
    }
  }

  // ---- 5. Read results.
  const nodeVoltages: Record<string, number> = { [ground]: 0 };
  for (const [net, i] of nodeIndex) nodeVoltages[net] = x[i];

  const elements: Record<string, ElementResult> = {};
  for (const el of doc.elements) elements[el.id] = { ...ZERO, floating: true };

  let batteryCurrent = 0;
  for (const br of active) {
    const el = br.el;
    const drop = voltage(x, idx(br.a)) - voltage(x, idx(br.b));
    let current = 0;
    switch (el.kind) {
      case 'resistor':
        current = drop / el.resistance;
        break;
      case 'wire':
        current = drop / WIRE_RESISTANCE;
        break;
      case 'battery':
        // The source's own current flows + → − inside it, so delivered current is its negative.
        current = -x[branchVar.get(el.id)!];
        batteryCurrent += current;
        break;
      case 'led':
        current = ledOn.get(el.id) ? x[branchVar.get(el.id)!] : drop / LED_OFF_RESISTANCE;
        break;
    }
    elements[el.id] = {
      current,
      voltageDrop: drop,
      power: drop * current,
      floating: false,
      ...(el.kind === 'led' ? { ledOn: ledOn.get(el.id)! } : {}),
    };
  }

  // ---- 6. Warnings, in plain language.
  const warnings: SimWarning[] = [];
  const newlyBurnt: string[] = [];

  for (const br of active) {
    if (br.el.kind !== 'battery') continue;
    const i = elements[br.el.id].current;
    if (Math.abs(i) > SHORT_CIRCUIT_CURRENT) {
      warnings.push({
        code: 'SHORT_CIRCUIT',
        elementId: br.el.id,
        message: `Short circuit: the battery is pushing ${i.toFixed(1)} A with almost nothing to limit it.`,
      });
    }
  }

  let reversed = false;
  for (const el of doc.elements) {
    if (el.kind !== 'led') continue;
    const r = elements[el.id];
    if (el.burnt) {
      warnings.push({ code: 'LED_BURNT', elementId: el.id, message: 'An LED is burnt out. Delete it and place a new one.' });
    } else if (!r.floating && r.current > el.maxCurrent) {
      newlyBurnt.push(el.id);
      warnings.push({
        code: 'LED_BURNT',
        elementId: el.id,
        message: `An LED drew ${(r.current * 1000).toFixed(0)} mA (max ${(el.maxCurrent * 1000).toFixed(0)} mA) and burnt out. Add a bigger resistor.`,
      });
    } else if (!r.floating && !r.ledOn && r.voltageDrop < -0.1) {
      reversed = true;
      warnings.push({
        code: 'REVERSED_LED',
        elementId: el.id,
        message: 'An LED is in backwards: its long leg (anode) must face the + side.',
      });
    }
  }

  const floatingParts = doc.elements.filter((e) => elements[e.id].floating && e.kind !== 'battery');
  if (floatingParts.length > 0) {
    warnings.push({
      code: 'OPEN_CIRCUIT',
      message: `${floatingParts.length} part${floatingParts.length > 1 ? 's are' : ' is'} not connected to the battery on both ends.`,
    });
  } else if (Math.abs(batteryCurrent) < OPEN_CIRCUIT_CURRENT && !reversed) {
    warnings.push({ code: 'OPEN_CIRCUIT', message: 'Open circuit: there is no closed loop from + back to −, so no current flows.' });
  }

  return { nodeVoltages, elements, warnings, batteryCurrent, floatingNets, newlyBurnt, iterations, converged };
}

function voltage(x: number[], i: number): number {
  return i < 0 ? 0 : x[i];
}
