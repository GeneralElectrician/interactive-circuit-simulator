/**
 * Shared 3D geometry helpers: where things sit in the scene.
 * One world unit = one hole pitch. The board's top surface is y = 0.
 */
import * as THREE from 'three';
import {
  colToX, pinGridPositions, pointPosition, terminalPosition,
  type BatteryEl, type CircuitDoc, type CircuitElement, type GridPos, type PointRef, type Rotation,
} from '../model';

export const BOARD_THICKNESS = 1;
export const BATTERY_SIZE = { x: 4, y: 2.6, z: 7 };
export const TERMINAL_Y = BATTERY_SIZE.y + 0.35;
export const RESISTOR_HEIGHT = 0.7;
export const LED_HEIGHT = 1.8;

export function gridToVec(p: GridPos, y = 0): THREE.Vector3 {
  return new THREE.Vector3(colToX(p.col), y, p.z);
}

/** 3D position of a wire end: on the board surface, or on top of a battery terminal. */
export function pointToVec(doc: CircuitDoc, ref: PointRef): THREE.Vector3 | null {
  const p = pointPosition(doc, ref);
  if (!p) return null;
  const onTerminal = ref.includes(':');
  return new THREE.Vector3(p.x, onTerminal ? TERMINAL_Y : 0.02, p.z);
}

export function terminalVec(b: BatteryEl, sign: '+' | '-'): THREE.Vector3 {
  const t = terminalPosition(b, sign);
  return new THREE.Vector3(t.x, TERMINAL_Y, t.z);
}

/** A raised curve between two wire ends (it arcs higher for longer wires). */
export function wireCurve(a: THREE.Vector3, b: THREE.Vector3): THREE.CatmullRomCurve3 {
  const dist = a.distanceTo(b);
  const lift = Math.max(a.y, b.y) + Math.min(1 + dist * 0.15, 4);
  const m1 = a.clone().lerp(b, 0.25).setY(lift * 0.9);
  const m2 = a.clone().lerp(b, 0.75).setY(lift * 0.9);
  return new THREE.CatmullRomCurve3([a, m1, m2, b]);
}

export function boardPartPins(kind: 'resistor' | 'led', at: GridPos, rotation: Rotation): THREE.Vector3[] {
  return pinGridPositions(kind, at, rotation).map((p) => gridToVec(p));
}

/**
 * Polyline each element's current follows, from pin 1 to pin 2
 * (for batteries: from − through the cell to +, the way conventional current
 * flows inside a source). Positive current moves particles forward along it.
 */
export function elementPath(doc: CircuitDoc, el: CircuitElement): THREE.Vector3[] {
  switch (el.kind) {
    case 'resistor': {
      const [a, b] = boardPartPins('resistor', el.at, el.rotation);
      const up = (v: THREE.Vector3) => v.clone().setY(RESISTOR_HEIGHT);
      return [a, up(a), up(b), b];
    }
    case 'led': {
      const [a, k] = boardPartPins('led', el.at, el.rotation);
      const top = a.clone().lerp(k, 0.5).setY(LED_HEIGHT);
      return [a, a.clone().setY(LED_HEIGHT - 0.4), top, k.clone().setY(LED_HEIGHT - 0.4), k];
    }
    case 'battery': {
      const minus = terminalVec(el, '-');
      const plus = terminalVec(el, '+');
      const inside = (v: THREE.Vector3) => v.clone().setY(BATTERY_SIZE.y * 0.5).add(new THREE.Vector3(0, 0, 1.2));
      return [minus, inside(minus), inside(plus), plus];
    }
    case 'wire': {
      const a = pointToVec(doc, el.a);
      const b = pointToVec(doc, el.b);
      if (!a || !b) return [];
      return wireCurve(a, b).getPoints(24);
    }
  }
}
