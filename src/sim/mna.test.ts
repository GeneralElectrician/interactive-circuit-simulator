import { describe, expect, it } from 'vitest';
import { solve, solveLinear } from './index';
import type { CircuitDoc, CircuitElement, LedEl } from '../model';

const battery = (id = 'bat'): CircuitElement => ({ id, kind: 'battery', x: -21, z: 0, voltage: 9, internalResistance: 0.5 });
const resistor = (id: string, col: number, z: number, resistance = 330): CircuitElement =>
  ({ id, kind: 'resistor', at: { col, z }, rotation: 0, resistance });
const led = (id: string, col: number, z: number, rotation: 0 | 2 = 0): LedEl =>
  ({ id, kind: 'led', at: { col, z }, rotation, color: 'red', vf: 2, rs: 10, maxCurrent: 0.03, burnt: false });
const wire = (id: string, a: string, b: string): CircuitElement => ({ id, kind: 'wire', a, b });

/**
 * bat+ → wire → a3 | resistor c3–c7 | LED d7 (anode) – d8 (cathode) | a8 → wire → bat−
 * Every connection between parts happens through a shared 5-hole strip.
 */
function seriesCircuit(reversed = false): CircuitDoc {
  return {
    elements: [
      battery(),
      wire('w1', 'bat:+', 'a3'),
      resistor('r1', 2, -3),
      // Rotation 2 (180°) puts the anode at d8 and the cathode at d7: backwards.
      reversed ? led('d1', 7, -2, 2) : led('d1', 6, -2),
      wire('w2', 'a8', 'bat:-'),
    ],
  };
}

describe('solveLinear', () => {
  it('solves a small system with pivoting', () => {
    const r = solveLinear([[0, 2], [3, 1]], [4, 5]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.x[0]).toBeCloseTo(1);
      expect(r.x[1]).toBeCloseTo(2);
    }
  });

  it('reports a singular matrix instead of crashing', () => {
    expect(solveLinear([[1, 1], [1, 1]], [1, 2]).ok).toBe(false);
  });
});

describe('MNA solver', () => {
  it('series R + LED at 9 V / 330 Ω gives ≈ 21 mA', () => {
    const s = solve(seriesCircuit());
    const i = s.elements.d1.current;
    // Textbook: (9 − 2) / 330 = 21.2 mA. Our model also includes the LED's 10 Ω
    // and the battery's 0.5 Ω: 7 / 340.5 = 20.56 mA. Both are checked.
    expect(i).toBeCloseTo(7 / 340.5, 6);
    expect(Math.abs(i - 0.0212)).toBeLessThan(0.0212 * 0.035);
    expect(s.elements.r1.current).toBeCloseTo(i, 6); // series: same current everywhere
    expect(s.batteryCurrent).toBeCloseTo(i, 6);
    expect(s.elements.d1.ledOn).toBe(true);
    expect(s.warnings).toEqual([]);
    expect(s.converged).toBe(true);
  });

  it('a reversed LED blocks current', () => {
    const s = solve(seriesCircuit(true));
    expect(s.elements.d1.current).toBeCloseTo(0, 6);
    expect(s.batteryCurrent).toBeCloseTo(0, 6);
    expect(s.elements.d1.ledOn).toBe(false);
    expect(s.warnings.map((w) => w.code)).toContain('REVERSED_LED');
  });

  it('two LEDs with their own resistors in parallel share the battery', () => {
    // Both branches run between the T+ and T- rails.
    const doc: CircuitDoc = {
      elements: [
        battery(),
        wire('w1', 'bat:+', 'T+1'),
        wire('w2', 'bat:-', 'T-1'),
        // Branch 1: T+3 → a3, R a3–a7, LED b7→b8, b8's strip → T-8
        wire('w3', 'T+3', 'c3'),
        resistor('r1', 2, -5),
        led('d1', 6, -4),
        wire('w4', 'c8', 'T-8'),
        // Branch 2: same thing ten columns over
        wire('w5', 'T+13', 'c13'),
        resistor('r2', 12, -5),
        led('d2', 16, -4),
        wire('w6', 'c18', 'T-18'),
      ],
    };
    const s = solve(doc);
    const i1 = s.elements.d1.current;
    const i2 = s.elements.d2.current;
    expect(i1).toBeGreaterThan(0.019);
    expect(i1).toBeCloseTo(i2, 9);
    expect(s.batteryCurrent).toBeCloseTo(i1 + i2, 9);
    // Exact: 9 V − 0.5·(2I) − 2 V = I·340  →  I = 7 / 341
    expect(i1).toBeCloseTo(7 / 341, 6);
  });

  it('a wire across the battery is a SHORT_CIRCUIT', () => {
    const s = solve({ elements: [battery(), wire('w1', 'bat:+', 'bat:-')] });
    expect(s.batteryCurrent).toBeGreaterThan(2);
    expect(s.batteryCurrent).toBeCloseTo(9 / 0.501, 3);
    expect(s.warnings.map((w) => w.code)).toContain('SHORT_CIRCUIT');
  });

  it('resistor and LED pins in the same 5-hole strip count as connected', () => {
    // r1 ends at a7; LED anode at e7. Different rows, same column, same strip.
    const doc: CircuitDoc = {
      elements: [
        battery(),
        wire('w1', 'bat:+', 'b3'),
        resistor('r1', 2, -5), // a3–a7
        led('d1', 6, -1), // e7 (anode) – e8 (cathode)
        wire('w2', 'c8', 'bat:-'),
      ],
    };
    const s = solve(doc);
    expect(s.elements.d1.current).toBeCloseTo(7 / 340.5, 6);
    expect(s.nodeVoltages['strip:top:7']).toBeGreaterThan(2);
  });

  it('latches LED_BURNT above 30 mA', () => {
    const doc = seriesCircuit();
    (doc.elements[2] as { resistance: number }).resistance = 100;
    const s = solve(doc);
    expect(s.elements.d1.current).toBeGreaterThan(0.03);
    expect(s.newlyBurnt).toEqual(['d1']);
    expect(s.warnings.map((w) => w.code)).toContain('LED_BURNT');

    // Once burnt, the LED is open and stays burnt.
    (doc.elements[3] as LedEl).burnt = true;
    const after = solve(doc);
    expect(after.elements.d1.current).toBeCloseTo(0, 6);
    expect(after.newlyBurnt).toEqual([]);
    expect(after.warnings.map((w) => w.code)).toContain('LED_BURNT');
  });

  it('reports OPEN_CIRCUIT and floating nets without crashing', () => {
    const doc: CircuitDoc = {
      elements: [battery(), resistor('r1', 2, -5), wire('w1', 'bat:+', 'a3')],
    };
    const s = solve(doc);
    expect(s.batteryCurrent).toBeCloseTo(0, 9);
    expect(s.warnings.map((w) => w.code)).toContain('OPEN_CIRCUIT');

    const lonely = solve({ elements: [battery(), resistor('r9', 20, 3)] });
    expect(lonely.floatingNets.length).toBe(2);
    expect(lonely.elements.r9.floating).toBe(true);
    expect(lonely.warnings.map((w) => w.code)).toContain('OPEN_CIRCUIT');
  });

  it('with no battery there is nothing to solve', () => {
    const s = solve({ elements: [resistor('r1', 0, -5)] });
    expect(s.batteryCurrent).toBe(0);
    expect(s.warnings).toEqual([]);
  });
});
