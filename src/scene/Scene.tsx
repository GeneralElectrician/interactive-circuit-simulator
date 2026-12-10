/** The 3D view. Reads the store; never solves the circuit itself. */
import { useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useCircuit } from '../store/circuitStore';
import { Board } from './Board';
import { Parts } from './Parts';
import { CurrentParticles } from './CurrentParticles';
import { EffectComposer, Bloom, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

export function Scene() {
  const dragging = useCircuit((s) => s.dragging);

  // Finish a drag even if the pointer is released off the board.
  useEffect(() => {
    const up = () => {
      if (useCircuit.getState().dragging) useCircuit.getState().drop();
    };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  return (
    <Canvas shadows="percentage" camera={{ position: [2, 28, 26], fov: 45 }} dpr={[1, 2]}>
      <color attach="background" args={['#0d1117']} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[10, 25, 12]} intensity={2} castShadow shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={30} shadow-camera-bottom={-30} />
      <hemisphereLight args={['#bcd4ff', '#2a2218', 0.4]} />
      <group position={[5, 0, 0]}>
        <Board />
        <Parts />
        <CurrentParticles />
      </group>
      {/* Orbiting is turned off while a part is being dragged so the camera does not fight the drag. */}
      <OrbitControls makeDefault enabled={!dragging} target={[2, 0, 1]} maxPolarAngle={Math.PI / 2.1} minDistance={10} maxDistance={80} />
      {/*
        Bloom only picks up pixels brighter than 1.0. Lit surfaces stay below that;
        LEDs (emissive up to 4, toneMapped={false}) and particles go above it and glow.
      */}
      <EffectComposer>
        <Bloom luminanceThreshold={1.0} intensity={1.2} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
