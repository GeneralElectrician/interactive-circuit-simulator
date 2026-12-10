import { useEffect, useState } from 'react';
import { WIRE_RESISTANCE } from '../sim';
import { useCircuit } from '../store/circuitStore';
import { fmt, fmtOhms } from './format';

const NAMES = { battery: 'Battery', resistor: 'Resistor', led: 'LED', wire: 'Wire' };

export function MeasurementsPanel() {
  const doc = useCircuit((s) => s.doc);
  const solution = useCircuit((s) => s.solution);
  const selectedId = useCircuit((s) => s.selectedId);
  const el = doc.elements.find((e) => e.id === selectedId);
  const r = el ? solution.elements[el.id] : undefined;

  let resistance = NaN;
  if (el && r) {
    if (el.kind === 'resistor') resistance = el.resistance;
    else if (el.kind === 'wire') resistance = WIRE_RESISTANCE;
    else if (el.kind === 'battery') resistance = el.internalResistance;
    else if (el.kind === 'led') resistance = Math.abs(r.current) > 1e-9 ? r.voltageDrop / r.current : Infinity;
  }

  return (
    <div className="panel measurements">
      <h2>Measurements</h2>
      <div className="battery-total">
        Battery current <strong>{fmt(solution.batteryCurrent * 1000)} mA</strong>
      </div>
      {!el || !r ? (
        <p className="hint">Select a part to measure it.</p>
      ) : (
        <>
          <h3>
            {NAMES[el.kind]}
            {el.kind === 'led' && (el.burnt ? ' (burnt)' : r.ledOn ? ' (on)' : ' (off)')}
            {r.floating && ' (not connected)'}
          </h3>
          <table>
            <tbody>
              <tr><th>V</th><td>{fmt(r.voltageDrop)} V</td></tr>
              <tr><th>I</th><td>{fmt(r.current * 1000)} mA</td></tr>
              <tr>
                <th>R</th>
                <td>{el.kind === 'resistor' ? <ResistanceInput id={el.id} ohms={el.resistance} /> : fmtOhms(resistance)}</td>
              </tr>
              <tr><th>P</th><td>{fmt(r.power * 1000)} mW</td></tr>
            </tbody>
          </table>
          {el.kind === 'led' && <p className="hint">R for an LED is V ÷ I at this moment: LEDs are not ohmic.</p>}
          {el.kind === 'battery' && <p className="hint">R is the battery's internal resistance; P is power delivered.</p>}
        </>
      )}
    </div>
  );
}

function ResistanceInput({ id, ohms }: { id: string; ohms: number }) {
  const setResistance = useCircuit((s) => s.setResistance);
  const [text, setText] = useState(String(ohms));
  useEffect(() => setText(String(ohms)), [ohms]);
  const commit = () => {
    const v = Number(text);
    if (v > 0 && Number.isFinite(v)) setResistance(id, v);
    else setText(String(ohms));
  };
  return (
    <span className="ohms">
      <input
        type="number" min={1} step={1} value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      /> Ω
    </span>
  );
}
