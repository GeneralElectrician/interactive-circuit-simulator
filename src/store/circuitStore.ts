/**
 * The app store (Zustand).
 *
 * Rule: the circuit document (`doc`) is the single source of truth. The
 * solution is *derived*: every change to the document goes through `commit`,
 * which calls solve(doc) once and stores the result. Rendering code only reads
 * `solution`; nothing calls solve() inside a render loop (useFrame).
 */
import { create } from 'zustand';
import {
  DEFAULTS, getHole, isBatteryPositionValid, isPlacementValid, isWireEndValid,
  type CircuitDoc, type CircuitElement, type GridPos, type PointRef, type Rotation,
} from '../model';
import { solve, type Solution } from '../sim';
import { demoCircuit } from './demo';

export type Tool = 'select' | 'battery' | 'resistor' | 'led' | 'wire' | 'delete';
export type PlaceableKind = 'battery' | 'resistor' | 'led';

/** A part being placed (id null) or moved (id set). Not part of the document until dropped. */
export interface Ghost {
  id: string | null;
  kind: PlaceableKind;
  rotation: Rotation;
  /** Board parts: the anchor hole. */
  at: GridPos | null;
  /** Batteries: free board-local position. */
  x: number;
  z: number;
  valid: boolean;
}

export interface CircuitState {
  doc: CircuitDoc;
  solution: Solution;
  tool: Tool;
  selectedId: string | null;
  ghost: Ghost | null;
  /** True while a pointer drag is in progress (OrbitControls is disabled). */
  dragging: boolean;
  wireStart: PointRef | null;

  setTool(tool: Tool): void;
  select(id: string | null): void;
  /** Move the ghost to a snapped anchor (board parts) or point (battery). */
  moveGhost(at: GridPos | null, x: number, z: number): void;
  /** Start dragging an existing element. */
  startDrag(id: string): void;
  /** Drop the ghost: add or move the element if the spot is valid. */
  drop(): void;
  cancel(): void;
  rotate(): void;
  remove(id: string): void;
  removeSelected(): void;
  setResistance(id: string, ohms: number): void;
  clickPoint(ref: PointRef): void;
  loadDemo(): void;
}

let nextId = 1;
const newId = (kind: string) => `${kind}-${Date.now().toString(36)}-${nextId++}`;

/** Solve, latch any LED that just burnt out, and solve again. */
function derive(doc: CircuitDoc): { doc: CircuitDoc; solution: Solution } {
  let solution = solve(doc);
  if (solution.newlyBurnt.length > 0) {
    const burnt = new Set(solution.newlyBurnt);
    doc = {
      elements: doc.elements.map((e) => (e.kind === 'led' && burnt.has(e.id) ? { ...e, burnt: true } : e)),
    };
    // Re-solve with the LED now open. The latched LED_BURNT warning stays on.
    solution = solve(doc);
  }
  return { doc, solution };
}

function ghostValid(doc: CircuitDoc, g: Ghost): boolean {
  if (g.kind === 'battery') return isBatteryPositionValid(g.x, g.z);
  return g.at !== null && isPlacementValid(doc, g.kind, g.at, g.rotation, g.id ?? undefined);
}

function makeElement(g: Ghost): CircuitElement {
  const id = newId(g.kind);
  switch (g.kind) {
    case 'battery':
      return { id, kind: 'battery', x: g.x, z: g.z, ...DEFAULTS.battery };
    case 'resistor':
      return { id, kind: 'resistor', at: g.at!, rotation: g.rotation, resistance: DEFAULTS.resistance };
    case 'led':
      return { id, kind: 'led', at: g.at!, rotation: g.rotation, ...DEFAULTS.led, burnt: false };
  }
}

/** Remove an element and, for batteries, the wires attached to its terminals. */
function without(doc: CircuitDoc, id: string): CircuitDoc {
  return {
    elements: doc.elements.filter(
      (e) => e.id !== id && !(e.kind === 'wire' && (e.a.startsWith(`${id}:`) || e.b.startsWith(`${id}:`))),
    ),
  };
}

export const useCircuit = create<CircuitState>()((set, get) => {
  const commit = (doc: CircuitDoc, extra: Partial<CircuitState> = {}) => set({ ...derive(doc), ...extra });
  const initial = derive(demoCircuit());

  return {
    ...initial,
    tool: 'select',
    selectedId: null,
    ghost: null,
    dragging: false,
    wireStart: null,

    setTool(tool) {
      const placing = tool === 'battery' || tool === 'resistor' || tool === 'led';
      set({
        tool,
        wireStart: null,
        dragging: false,
        ghost: placing ? { id: null, kind: tool, rotation: 0, at: null, x: 0, z: 0, valid: false } : null,
      });
    },

    select(id) {
      set({ selectedId: id });
    },

    moveGhost(at, x, z) {
      const g = get().ghost;
      if (!g) return;
      const next = { ...g, at, x: Math.round(x * 2) / 2, z: Math.round(z * 2) / 2 };
      next.valid = ghostValid(get().doc, next);
      set({ ghost: next });
    },

    startDrag(id) {
      const el = get().doc.elements.find((e) => e.id === id);
      if (!el || el.kind === 'wire') return;
      const ghost: Ghost =
        el.kind === 'battery'
          ? { id, kind: 'battery', rotation: 0, at: null, x: el.x, z: el.z, valid: true }
          : { id, kind: el.kind, rotation: el.rotation, at: el.at, x: 0, z: 0, valid: true };
      set({ ghost, dragging: true, selectedId: id });
    },

    drop() {
      const { ghost: g, doc, tool } = get();
      if (!g) return;
      const keepGhost = g.id === null ? { ...g } : null; // keep placing more of the same part
      if (!g.valid) {
        set({ ghost: keepGhost, dragging: false });
        return;
      }
      if (g.id === null) {
        const el = makeElement(g);
        commit({ elements: [...doc.elements, el] }, { ghost: keepGhost, dragging: false, selectedId: el.id, tool });
      } else {
        const elements = doc.elements.map((e): CircuitElement => {
          if (e.id !== g.id) return e;
          if (e.kind === 'battery') return { ...e, x: g.x, z: g.z };
          if (e.kind === 'resistor' || e.kind === 'led') return { ...e, at: g.at!, rotation: g.rotation };
          return e;
        });
        commit({ elements }, { ghost: null, dragging: false });
      }
    },

    cancel() {
      const { tool } = get();
      get().setTool(tool === 'wire' || tool === 'delete' ? 'select' : tool);
      set({ selectedId: null });
    },

    rotate() {
      const { ghost: g, doc, selectedId } = get();
      if (g && g.kind !== 'battery') {
        const next = { ...g, rotation: ((g.rotation + 1) % 4) as Rotation };
        next.valid = ghostValid(doc, next);
        set({ ghost: next });
        return;
      }
      const el = doc.elements.find((e) => e.id === selectedId);
      if (!el || (el.kind !== 'resistor' && el.kind !== 'led')) return;
      const rotation = ((el.rotation + 1) % 4) as Rotation;
      if (!isPlacementValid(doc, el.kind, el.at, rotation, el.id)) return;
      commit({ elements: doc.elements.map((e) => (e.id === el.id ? { ...el, rotation } : e)) });
    },

    remove(id) {
      commit(without(get().doc, id), { selectedId: get().selectedId === id ? null : get().selectedId });
    },

    removeSelected() {
      const id = get().selectedId;
      if (id) get().remove(id);
    },

    setResistance(id, ohms) {
      if (!(ohms > 0) || !Number.isFinite(ohms)) return;
      commit({
        elements: get().doc.elements.map((e) => (e.id === id && e.kind === 'resistor' ? { ...e, resistance: ohms } : e)),
      });
    },

    clickPoint(ref) {
      const { tool, wireStart, doc } = get();
      if (tool !== 'wire') return;
      if (!wireStart) {
        if (isWireEndValid(doc, ref)) set({ wireStart: ref });
        return;
      }
      if (ref === wireStart) {
        set({ wireStart: null });
        return;
      }
      if (!isWireEndValid(doc, ref)) return;
      const el: CircuitElement = { id: newId('wire'), kind: 'wire', a: wireStart, b: ref };
      commit({ elements: [...doc.elements, el] }, { wireStart: null, selectedId: el.id });
    },

    loadDemo() {
      commit(demoCircuit(), { selectedId: null, ghost: null, wireStart: null, tool: 'select' });
    },
  };
});

/** Is this point a hole on the board (vs. a battery terminal)? */
export const isHole = (ref: PointRef) => getHole(ref) !== undefined;
