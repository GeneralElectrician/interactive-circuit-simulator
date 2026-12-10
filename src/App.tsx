import { useEffect } from 'react';
import { Scene } from './scene/Scene';
import { useCircuit } from './store/circuitStore';
import { Toolbox } from './ui/Toolbox';
import { MeasurementsPanel } from './ui/MeasurementsPanel';
import { StatusPanel } from './ui/StatusPanel';

export default function App() {
  // Keyboard: R rotates, Delete removes, Escape cancels.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const s = useCircuit.getState();
      if (e.key === 'r' || e.key === 'R') s.rotate();
      else if (e.key === 'Delete' || e.key === 'Backspace') s.removeSelected();
      else if (e.key === 'Escape') s.cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app">
      <Scene />
      <Toolbox />
      <MeasurementsPanel />
      <StatusPanel />
    </div>
  );
}
