import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/** A small looping smoke puff above a burnt LED. Purely visual. */
export function Smoke({ position }: { position: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    group.current.children.forEach((child, i) => {
      const m = child as THREE.Mesh;
      const phase = (t * 0.45 + i / 5) % 1;
      m.position.set(Math.sin(t + i * 2) * 0.15 * phase, phase * 2.2, Math.cos(t * 0.8 + i) * 0.15 * phase);
      m.scale.setScalar(0.25 + phase * 0.6);
      (m.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - phase);
    });
  });
  return (
    <group ref={group} position={position} raycast={() => null}>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} raycast={() => null}>
          <sphereGeometry args={[0.5, 10, 8]} />
          <meshBasicMaterial color="#8a8a8a" transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
