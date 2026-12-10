import type { ThreeEvent } from '@react-three/fiber';
import { terminalId, type BatteryEl } from '../../model';
import { useCircuit } from '../../store/circuitStore';
import { BATTERY_SIZE, terminalVec } from '../geometry';
import { partHandlers } from './interaction';

export function Battery(props: { el: BatteryEl; selected: boolean; invalid?: boolean }) {
  const { el } = props;
  const wireStart = useCircuit((s) => s.wireStart);
  const plus = terminalVec(el, '+');
  const minus = terminalVec(el, '-');

  const onTerminalDown = (sign: '+' | '-') => (e: ThreeEvent<PointerEvent>) => {
    const s = useCircuit.getState();
    if (s.tool !== 'wire' || e.button !== 0) return;
    e.stopPropagation();
    s.clickPoint(terminalId(el.id, sign));
  };

  return (
    <group>
      <group {...partHandlers(el.id)}>
        <mesh position={[el.x, BATTERY_SIZE.y / 2, el.z + 0.4]} castShadow>
          <boxGeometry args={[BATTERY_SIZE.x, BATTERY_SIZE.y, BATTERY_SIZE.z - 0.8]} />
          <meshStandardMaterial color={props.invalid ? '#ff6b6b' : props.selected ? '#3b3b55' : '#22222e'} roughness={0.5} />
        </mesh>
        {/* Label band */}
        <mesh position={[el.x, BATTERY_SIZE.y / 2, el.z + 1.2]}>
          <boxGeometry args={[BATTERY_SIZE.x + 0.02, BATTERY_SIZE.y + 0.02, 2.2]} />
          <meshStandardMaterial color="#e2a21b" roughness={0.5} />
        </mesh>
        {/* Metal cap end */}
        <mesh position={[el.x, BATTERY_SIZE.y / 2, el.z - BATTERY_SIZE.z / 2 + 0.4]}>
          <boxGeometry args={[BATTERY_SIZE.x, BATTERY_SIZE.y, 0.8]} />
          <meshStandardMaterial color="#9aa0a6" metalness={0.8} roughness={0.35} />
        </mesh>
      </group>
      {/* Terminals: + is a round snap, − is hexagonal */}
      {([['+', plus, 8], ['-', minus, 6]] as const).map(([sign, p, seg]) => (
        <mesh
          key={sign}
          position={[p.x, p.y - 0.2, p.z]}
          onPointerDown={onTerminalDown(sign)}
          onPointerOver={() => useCircuit.getState().tool === 'wire' && (document.body.style.cursor = 'crosshair')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <cylinderGeometry args={[0.45, 0.45, 0.45, seg]} />
          <meshStandardMaterial
            color={wireStart === terminalId(el.id, sign) ? '#ffd84c' : sign === '+' ? '#d9d9d9' : '#a8a8a8'}
            metalness={0.9} roughness={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}
