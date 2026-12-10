import { DEFAULTS, type CircuitDoc } from '../model';

/**
 * Preloaded demo: 9 V battery → 330 Ω → red LED → back to the battery.
 *
 *   bat+ ──wire── a3 ┐ strip 3: resistor pin 1 at c3
 *                    resistor c3 → c7
 *                    strip 7: LED anode at d7
 *                    LED d7 (anode) → d8 (cathode)
 *   bat− ──wire── a8 ┘ strip 8: LED cathode
 */
export function demoCircuit(): CircuitDoc {
  return {
    elements: [
      { id: 'battery1', kind: 'battery', x: -22, z: 2, ...DEFAULTS.battery },
      { id: 'resistor1', kind: 'resistor', at: { col: 2, z: -3 }, rotation: 0, resistance: DEFAULTS.resistance },
      { id: 'led1', kind: 'led', at: { col: 6, z: -2 }, rotation: 0, ...DEFAULTS.led, burnt: false },
      { id: 'wire1', kind: 'wire', a: 'battery1:+', b: 'a3' },
      { id: 'wire2', kind: 'wire', a: 'a8', b: 'battery1:-' },
    ],
  };
}
