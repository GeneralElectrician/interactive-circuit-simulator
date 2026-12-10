import { useCircuit, type Tool } from '../store/circuitStore';

const TOOLS: { tool: Tool; label: string; hint: string }[] = [
  { tool: 'select', label: 'Select', hint: 'Click a part to inspect it, drag to move it' },
  { tool: 'battery', label: 'Battery', hint: 'Click beside the board to place a 9 V battery' },
  { tool: 'resistor', label: 'Resistor', hint: 'Click a hole to place a 330 Ω resistor (R rotates)' },
  { tool: 'led', label: 'LED', hint: 'Click a hole to place a red LED (R rotates)' },
  { tool: 'wire', label: 'Wire', hint: 'Click a hole or battery terminal, then a second one' },
  { tool: 'delete', label: 'Delete', hint: 'Click a part to remove it' },
];

export function Toolbox() {
  const tool = useCircuit((s) => s.tool);
  const setTool = useCircuit((s) => s.setTool);
  const loadDemo = useCircuit((s) => s.loadDemo);
  const wireStart = useCircuit((s) => s.wireStart);
  const active = TOOLS.find((t) => t.tool === tool)!;

  return (
    <div className="panel toolbox">
      <h2>Toolbox</h2>
      <div className="tools">
        {TOOLS.map((t) => (
          <button key={t.tool} className={t.tool === tool ? 'active' : ''} onClick={() => setTool(t.tool)} title={t.hint}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="hint">{tool === 'wire' && wireStart ? `From ${wireStart}: now click the other end (Esc cancels)` : active.hint}</p>
      <p className="keys"><kbd>R</kbd> rotate · <kbd>Del</kbd> remove · <kbd>Esc</kbd> cancel</p>
      <button className="secondary" onClick={loadDemo}>Reset to demo circuit</button>
    </div>
  );
}
