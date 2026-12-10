import { useCircuit } from '../store/circuitStore';
import { fmt } from './format';

const ICON = { SHORT_CIRCUIT: '⚡', LED_BURNT: '🔥', REVERSED_LED: '↩', OPEN_CIRCUIT: '⭘' };

export function StatusPanel() {
  const doc = useCircuit((s) => s.doc);
  const solution = useCircuit((s) => s.solution);
  const codes = new Set(solution.warnings.map((w) => w.code));
  const hasBattery = doc.elements.some((e) => e.kind === 'battery');
  const mA = solution.batteryCurrent * 1000;

  let state: { text: string; tone: 'ok' | 'warn' | 'bad' | 'idle' };
  if (!hasBattery) state = { text: 'No battery: add one to power the circuit.', tone: 'idle' };
  else if (codes.has('SHORT_CIRCUIT')) state = { text: 'Short circuit! Current is far too high.', tone: 'bad' };
  else if (Math.abs(mA) > 0.1) state = { text: `Closed circuit: ${fmt(mA)} mA flowing.`, tone: codes.size ? 'warn' : 'ok' };
  else state = { text: 'No current is flowing.', tone: codes.size ? 'warn' : 'idle' };

  return (
    <div className="panel status">
      <h2>Status</h2>
      <p className={`state ${state.tone}`}>{state.text}</p>
      {solution.warnings.length > 0 && (
        <ul className="warnings">
          {solution.warnings.map((w, i) => (
            <li key={i} className={w.code}>
              <span className="icon">{ICON[w.code]}</span> {w.message}
            </li>
          ))}
        </ul>
      )}
      <div className="legend">
        <span className="dot" /> Conventional current (+ → −)
      </div>
    </div>
  );
}
