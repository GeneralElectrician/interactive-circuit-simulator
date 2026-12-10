import * as THREE from 'three';
import type { GridPos, Rotation } from '../../model';
import { boardPartPins, LED_HEIGHT } from '../geometry';
import { partHandlers } from './interaction';
import { Smoke } from './Smoke';

/** Map current to emissive intensity: 0 → 20 mA becomes 0 → 4. */
export function ledIntensity(current: number): number {
  return THREE.MathUtils.clamp(current / 0.02, 0, 1) * 4;
}

export function Led(props: {
  id: string; at: GridPos; rotation: Rotation; current: number; burnt: boolean;
  selected: boolean; invalid?: boolean;
}) {
  const [anode, cathode] = boardPartPins('led', props.at, props.rotation);
  const mid = anode.clone().lerp(cathode, 0.5);
  const legTop = LED_HEIGHT - 0.4;
  const intensity = props.burnt ? 0 : ledIntensity(props.current);
  const color = props.invalid ? '#ff6b6b' : props.burnt ? '#3a3a3a' : '#ff2a2a';
  const leg = <meshStandardMaterial color="#c0c0c0" metalness={0.8} roughness={0.3} />;
  // The anode leg is longer: it rises above the dome base, kinks, then comes down.
  const kink = anode.clone().lerp(mid, -0.35).setY(legTop + 0.35);

  return (
    <group {...partHandlers(props.id)}>
      <mesh position={[cathode.x, legTop / 2 - 0.15, cathode.z]}>
        <cylinderGeometry args={[0.045, 0.045, legTop + 0.3, 6]} />
        {leg}
      </mesh>
      <mesh>
        <tubeGeometry args={[new THREE.CatmullRomCurve3([anode.clone().setY(-0.15), anode.clone().setY(legTop), kink, mid.clone().setY(legTop)]), 16, 0.045, 6, false]} />
        {leg}
      </mesh>
      {/* Dome */}
      <group position={[mid.x, legTop, mid.z]}>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.5, 0.55, 0.5, 20]} />
          <meshStandardMaterial
            color={color} emissive={props.burnt ? '#000' : '#ff0800'} emissiveIntensity={intensity}
            toneMapped={false} transparent opacity={props.burnt ? 1 : 0.9} roughness={0.25}
          />
        </mesh>
        <mesh position={[0, 0.5, 0]}>
          <sphereGeometry args={[0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial
            color={color} emissive={props.burnt ? '#000' : '#ff0800'} emissiveIntensity={intensity}
            toneMapped={false} transparent opacity={props.burnt ? 1 : 0.9} roughness={0.25}
          />
        </mesh>
        {props.selected && (
          <mesh position={[0, -0.05, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.65, 0.78, 24]} />
            <meshBasicMaterial color="#ffd84c" />
          </mesh>
        )}
      </group>
      {/* A burnt LED goes dark grey and puffs a little smoke */}
      {props.burnt && <Smoke position={mid.clone().setY(LED_HEIGHT + 0.6)} />}
    </group>
  );
}
