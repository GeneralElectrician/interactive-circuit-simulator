import { useMemo } from 'react';
import type { GridPos, Rotation } from '../../model';
import { boardPartPins, RESISTOR_HEIGHT } from '../geometry';
import { partHandlers } from './interaction';

/** Color bands for common values (digit, digit, multiplier). */
const BAND = ['#111', '#7a4a1c', '#d22', '#f80', '#ee0', '#2a2', '#22d', '#a3d', '#888', '#fff'];
function bandColors(ohms: number): string[] {
  const exp = Math.max(0, Math.floor(Math.log10(Math.max(ohms, 10))) - 1);
  const sig = Math.round(ohms / 10 ** exp);
  const d1 = Math.floor(sig / 10) % 10;
  const d2 = sig % 10;
  return [BAND[d1], BAND[d2], BAND[Math.min(exp, 9)], '#c9a43a'];
}

export function Resistor(props: {
  id: string; at: GridPos; rotation: Rotation; resistance: number;
  selected: boolean; invalid?: boolean;
}) {
  const [a, b] = boardPartPins('resistor', props.at, props.rotation);
  const mid = a.clone().lerp(b, 0.5);
  const angle = Math.atan2(b.z - a.z, b.x - a.x);
  const len = a.distanceTo(b);
  const bands = useMemo(() => bandColors(props.resistance), [props.resistance]);
  const body = props.invalid ? '#ff6b6b' : props.selected ? '#ffe2a8' : '#d8c08c';
  const legMat = <meshStandardMaterial color="#b8b8b8" metalness={0.8} roughness={0.3} />;

  return (
    <group {...partHandlers(props.id)}>
      {/* Legs: down into the holes, then along to the body */}
      {[a, b].map((p, i) => (
        <mesh key={i} position={[p.x, RESISTOR_HEIGHT / 2 - 0.15, p.z]}>
          <cylinderGeometry args={[0.05, 0.05, RESISTOR_HEIGHT + 0.3, 6]} />
          {legMat}
        </mesh>
      ))}
      <group position={[mid.x, RESISTOR_HEIGHT, mid.z]} rotation={[0, -angle, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.05, 0.05, len, 6]} />
          {legMat}
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <capsuleGeometry args={[0.32, len * 0.45, 4, 12]} />
          <meshStandardMaterial color={body} roughness={0.6} />
        </mesh>
        {bands.map((c, i) => (
          <mesh key={i} position={[-len * 0.2 + i * len * 0.12 + (i === 3 ? len * 0.06 : 0), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.335, 0.335, 0.12, 12]} />
            <meshStandardMaterial color={c} roughness={0.6} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
