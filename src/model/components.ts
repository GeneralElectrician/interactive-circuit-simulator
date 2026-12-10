/**
 * Circuit document types and component footprints (pure TypeScript).
 *
 * The circuit document is the single source of truth for the app: the store
 * holds one, the solver reads one, the scene draws one.
 */
import { BOARD_SIZE, holeIdAt, getHole, type GridPos, type HoleId } from './board';

export type Rotation = 0 | 1 | 2 | 3;

/** Something a pin or wire end can attach to: a hole id ("a5") or a battery terminal ("bat1:+"). */
export type PointRef = string;

export interface ResistorEl {
  id: string;
  kind: 'resistor';
  at: GridPos;
  rotation: Rotation;
  /** Ohms. */
  resistance: number;
}

export interface LedEl {
  id: string;
  kind: 'led';
  at: GridPos;
  rotation: Rotation;
  color: 'red';
  /** Forward voltage (V). */
  vf: number;
  /** Series resistance when conducting (Ω). */
  rs: number;
  /** Rated maximum current (A). Above this the LED burns out. */
  maxCurrent: number;
  /** Latched: once burnt, the LED stays burnt until it is replaced. */
  burnt: boolean;
}

export interface BatteryEl {
  id: string;
  kind: 'battery';
  /** Board-local position (hole units). Batteries live off the board. */
  x: number;
  z: number;
  voltage: number;
  internalResistance: number;
}

export interface WireEl {
  id: string;
  kind: 'wire';
  a: PointRef;
  b: PointRef;
}

export type CircuitElement = ResistorEl | LedEl | BatteryEl | WireEl;
export type ElementKind = CircuitElement['kind'];
export type BoardPart = ResistorEl | LedEl;

export interface CircuitDoc {
  elements: CircuitElement[];
}

// ---------------------------------------------------------------- footprints

export interface PinDef {
  name: string;
  /** Offset from the part's anchor in hole units, before rotation. */
  dCol: number;
  dZ: number;
}

/** Footprints: pin offsets in hole units. */
export const FOOTPRINTS: Record<BoardPart['kind'], PinDef[]> = {
  // 4-hole span: pins sit 4 pitches apart (e.g. a1 → a5).
  resistor: [
    { name: '1', dCol: 0, dZ: 0 },
    { name: '2', dCol: 4, dZ: 0 },
  ],
  led: [
    { name: 'anode', dCol: 0, dZ: 0 },
    { name: 'cathode', dCol: 1, dZ: 0 },
  ],
};

export const DEFAULTS = {
  resistance: 330,
  led: { color: 'red' as const, vf: 2.0, rs: 10, maxCurrent: 0.03 },
  battery: { voltage: 9, internalResistance: 0.5 },
};

/** Rotate an offset by rotation × 90°. */
export function rotateOffset(dCol: number, dZ: number, rotation: Rotation): { dCol: number; dZ: number } {
  let c = dCol;
  let z = dZ;
  for (let i = 0; i < rotation; i++) [c, z] = [-z, c];
  return { dCol: c + 0, dZ: z + 0 }; // "+ 0" turns -0 into 0
}

/** Grid positions of a board part's pins (may fall off the board or into the gap). */
export function pinGridPositions(kind: BoardPart['kind'], at: GridPos, rotation: Rotation): GridPos[] {
  return FOOTPRINTS[kind].map((p) => {
    const o = rotateOffset(p.dCol, p.dZ, rotation);
    return { col: at.col + o.dCol, z: at.z + o.dZ };
  });
}

/** Hole ids of a board part's pins, or null for a pin that misses every hole. */
export function pinHoles(kind: BoardPart['kind'], at: GridPos, rotation: Rotation): (HoleId | null)[] {
  return pinGridPositions(kind, at, rotation).map(holeIdAt);
}

export function terminalId(batteryId: string, sign: '+' | '-'): PointRef {
  return `${batteryId}:${sign}`;
}

export function parseTerminalId(ref: PointRef): { batteryId: string; sign: '+' | '-' } | null {
  const m = /^(.+):([+-])$/.exec(ref);
  return m ? { batteryId: m[1], sign: m[2] as '+' | '-' } : null;
}

/** Battery terminal offsets from the battery's position (hole units). */
export const BATTERY_TERMINAL_OFFSET = { '+': { dx: 0.8, dz: -2.4 }, '-': { dx: -0.8, dz: -2.4 } };

export function terminalPosition(b: BatteryEl, sign: '+' | '-'): { x: number; z: number } {
  const o = BATTERY_TERMINAL_OFFSET[sign];
  return { x: b.x + o.dx, z: b.z + o.dz };
}

/** The points (holes or terminals) each pin of an element attaches to, in pin order. */
export function elementPins(el: CircuitElement): (PointRef | null)[] {
  switch (el.kind) {
    case 'resistor':
    case 'led':
      return pinHoles(el.kind, el.at, el.rotation);
    case 'battery':
      return [terminalId(el.id, '+'), terminalId(el.id, '-')];
    case 'wire':
      return [el.a, el.b];
  }
}

/** Board-local (x, z) of any point ref, or null if it does not exist in the document. */
export function pointPosition(doc: CircuitDoc, ref: PointRef): { x: number; z: number } | null {
  const hole = getHole(ref);
  if (hole) return { x: hole.x, z: hole.z };
  const t = parseTerminalId(ref);
  if (!t) return null;
  const b = doc.elements.find((e): e is BatteryEl => e.kind === 'battery' && e.id === t.batteryId);
  return b ? terminalPosition(b, t.sign) : null;
}

// ---------------------------------------------------------------- placement

/** Holes already taken by part pins and wire ends. */
export function occupiedHoles(doc: CircuitDoc, excludeId?: string): Set<HoleId> {
  const used = new Set<HoleId>();
  for (const el of doc.elements) {
    if (el.id === excludeId || el.kind === 'battery') continue;
    for (const p of elementPins(el)) if (p && getHole(p)) used.add(p);
  }
  return used;
}

/** Placement is valid only if every pin lands on a free hole. */
export function isPlacementValid(
  doc: CircuitDoc,
  kind: BoardPart['kind'],
  at: GridPos,
  rotation: Rotation,
  excludeId?: string,
): boolean {
  const holes = pinHoles(kind, at, rotation);
  if (holes.some((h) => h === null)) return false;
  const used = occupiedHoles(doc, excludeId);
  return holes.every((h) => !used.has(h!));
}

/** Batteries must sit off the board. */
export function isBatteryPositionValid(x: number, z: number): boolean {
  return Math.abs(x) > BOARD_SIZE.width / 2 + 2 || Math.abs(z) > BOARD_SIZE.depth / 2 + 3;
}

/** A wire end may go on a free hole or on any battery terminal. */
export function isWireEndValid(doc: CircuitDoc, ref: PointRef): boolean {
  if (getHole(ref)) return !occupiedHoles(doc).has(ref);
  return pointPosition(doc, ref) !== null;
}
