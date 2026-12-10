import { describe, expect, it } from 'vitest';
import {
  COLS, HOLES, HOLE_NET, snapToHole, colToX, parseHoleId,
  pinHoles, isPlacementValid, buildNetlist, UnionFind,
  type CircuitDoc,
} from './index';

describe('board topology', () => {
  it('has 30 columns × (10 strip rows + 4 rail rows)', () => {
    expect(HOLES.length).toBe(COLS * 14);
  });

  it('joins a–e of one column into one net, f–j into another', () => {
    const top = ['a', 'b', 'c', 'd', 'e'].map((r) => HOLE_NET.get(`${r}7`));
    const bottom = ['f', 'g', 'h', 'i', 'j'].map((r) => HOLE_NET.get(`${r}7`));
    expect(new Set(top).size).toBe(1);
    expect(new Set(bottom).size).toBe(1);
    expect(top[0]).not.toBe(bottom[0]); // the center gap separates them
    expect(HOLE_NET.get('a7')).not.toBe(HOLE_NET.get('a8')); // columns are separate
  });

  it('makes each rail one net along the whole board', () => {
    expect(HOLE_NET.get('T+1')).toBe(HOLE_NET.get('T+30'));
    expect(HOLE_NET.get('T+1')).not.toBe(HOLE_NET.get('T-1'));
    expect(HOLE_NET.get('B-3')).toBe(HOLE_NET.get('B-29'));
  });

  it('snaps a board-local point to the nearest hole', () => {
    expect(snapToHole(colToX(4) + 0.3, -5 - 0.2)).toBe('a5');
    expect(snapToHole(colToX(0), 0)).toBeNull(); // center gap
    expect(parseHoleId('B+12')).toEqual({ row: 'B+', col: 11 });
  });
});

describe('footprints and placement', () => {
  it('gives a resistor a 4-hole span and rotates it 90°', () => {
    expect(pinHoles('resistor', { col: 0, z: -5 }, 0)).toEqual(['a1', 'a5']);
    expect(pinHoles('resistor', { col: 0, z: -5 }, 1)).toEqual(['a1', 'e1']);
  });

  it('rejects pins in the gap and pins on taken holes', () => {
    const doc: CircuitDoc = {
      elements: [{ id: 'r1', kind: 'resistor', at: { col: 0, z: -5 }, rotation: 0, resistance: 330 }],
    };
    expect(isPlacementValid(doc, 'led', { col: 0, z: -1 }, 1)).toBe(false); // e1 → gap
    expect(isPlacementValid(doc, 'led', { col: 4, z: -5 }, 0)).toBe(false); // a5 is taken
    expect(isPlacementValid(doc, 'led', { col: 5, z: -5 }, 0)).toBe(true);
    expect(isPlacementValid(doc, 'resistor', { col: 0, z: -5 }, 0, 'r1')).toBe(true); // moving itself
  });
});

describe('netlist', () => {
  it('treats pins in the same 5-hole strip as connected', () => {
    const doc: CircuitDoc = {
      elements: [
        { id: 'r1', kind: 'resistor', at: { col: 0, z: -5 }, rotation: 0, resistance: 330 }, // a1–a5
        { id: 'd1', kind: 'led', at: { col: 4, z: -3 }, rotation: 0, color: 'red', vf: 2, rs: 10, maxCurrent: 0.03, burnt: false }, // c5–c6
      ],
    };
    const nl = buildNetlist(doc);
    expect(nl.connected('a5', 'c5')).toBe(true);
    expect(nl.connected('a1', 'c6')).toBe(false);
  });

  it('merges nets through wires with union-find', () => {
    const doc: CircuitDoc = {
      elements: [
        { id: 'w1', kind: 'wire', a: 'a1', b: 'T+3' },
        { id: 'w2', kind: 'wire', a: 'T+20', b: 'j9' },
      ],
    };
    const nl = buildNetlist(doc);
    expect(nl.connected('e1', 'f9')).toBe(true); // strip → rail → rail → strip
    expect(nl.connected('e1', 'a2')).toBe(false);
  });

  it('union-find basics', () => {
    const uf = new UnionFind<number>();
    uf.union(1, 2);
    uf.union(3, 4);
    expect(uf.connected(1, 2)).toBe(true);
    expect(uf.connected(1, 3)).toBe(false);
    uf.union(2, 3);
    expect(uf.connected(1, 4)).toBe(true);
  });
});
