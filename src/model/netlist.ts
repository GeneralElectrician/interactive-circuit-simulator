/**
 * Netlist builder: turns a circuit document into nets.
 *
 * Two levels of "net":
 *  - base net: what the copper alone gives you. Every hole maps to its strip or
 *    rail through the static HOLE_NET map; each battery terminal is its own net.
 *  - connected group: base nets merged through wires with union-find. Two pins
 *    are "connected" when their groups match.
 *
 * The solver uses base nets as MNA nodes and stamps each wire as a 1 mΩ
 * resistor, so we can still measure the current in every wire. The groups are
 * used for connectivity questions (is this pin connected to that one?).
 */
import { HOLE_NET } from './board';
import { elementPins, type CircuitDoc, type PointRef } from './components';
import { UnionFind } from './unionFind';

export interface Netlist {
  /** Base net of every point used by the document. */
  netOf(ref: PointRef): string;
  /** All base nets touched by some pin, in a stable order. */
  nets: string[];
  /** Connected group (union-find root) of a point. */
  groupOf(ref: PointRef): string;
  /** Are two points electrically joined by copper and wires? */
  connected(a: PointRef, b: PointRef): boolean;
}

export function baseNetOf(ref: PointRef): string {
  return HOLE_NET.get(ref) ?? `term:${ref}`;
}

export function buildNetlist(doc: CircuitDoc): Netlist {
  const uf = new UnionFind<string>();
  const nets: string[] = [];
  const seen = new Set<string>();

  for (const el of doc.elements) {
    const pins = elementPins(el);
    for (const p of pins) {
      if (!p) continue;
      const n = baseNetOf(p);
      uf.add(n);
      if (!seen.has(n)) {
        seen.add(n);
        nets.push(n);
      }
    }
    if (el.kind === 'wire') uf.union(baseNetOf(el.a), baseNetOf(el.b));
  }

  return {
    netOf: baseNetOf,
    nets,
    groupOf: (ref) => uf.find(baseNetOf(ref)),
    connected: (a, b) => uf.connected(baseNetOf(a), baseNetOf(b)),
  };
}
