import { beforeEach, describe, expect, it } from 'vitest';
import { useCircuit } from './circuitStore';

describe('circuit store', () => {
  beforeEach(() => useCircuit.getState().loadDemo());

  it('preloads the demo circuit and derives its solution', () => {
    const { doc, solution } = useCircuit.getState();
    expect(doc.elements.map((e) => e.kind).sort()).toEqual(['battery', 'led', 'resistor', 'wire', 'wire']);
    expect(solution.batteryCurrent * 1000).toBeCloseTo(20.56, 1);
    expect(solution.warnings).toEqual([]);
  });

  it('re-solves whenever the document changes', () => {
    useCircuit.getState().setResistance('resistor1', 1000);
    expect(useCircuit.getState().solution.batteryCurrent * 1000).toBeCloseTo(7 / 1010.5 * 1000, 2);
  });

  it('latches a burnt LED until it is replaced', () => {
    useCircuit.getState().setResistance('resistor1', 47);
    let s = useCircuit.getState();
    const led = s.doc.elements.find((e) => e.id === 'led1');
    expect(led && led.kind === 'led' && led.burnt).toBe(true);
    expect(s.solution.warnings.map((w) => w.code)).toContain('LED_BURNT');
    // Fixing the resistor does not un-burn the LED.
    useCircuit.getState().setResistance('resistor1', 330);
    s = useCircuit.getState();
    expect(s.solution.batteryCurrent).toBeCloseTo(0, 6);
    expect(s.solution.warnings.map((w) => w.code)).toContain('LED_BURNT');
  });

  it('places parts only on free holes and deletes them', () => {
    const st = useCircuit.getState();
    st.setTool('resistor');
    st.moveGhost({ col: 2, z: -3 }, 0, 0); // c3 is taken by the demo resistor
    expect(useCircuit.getState().ghost?.valid).toBe(false);
    st.moveGhost({ col: 10, z: 2 }, 0, 0);
    expect(useCircuit.getState().ghost?.valid).toBe(true);
    st.drop();
    const added = useCircuit.getState().selectedId!;
    expect(useCircuit.getState().doc.elements).toHaveLength(6);
    st.remove(added);
    expect(useCircuit.getState().doc.elements).toHaveLength(5);
  });

  it('draws a wire from A to B', () => {
    const st = useCircuit.getState();
    st.setTool('wire');
    st.clickPoint('j1');
    st.clickPoint('B+1');
    const w = useCircuit.getState().doc.elements.at(-1)!;
    expect(w.kind === 'wire' && [w.a, w.b]).toEqual(['j1', 'B+1']);
  });
});
