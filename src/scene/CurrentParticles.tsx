/**
 * Current-flow particles: ONE THREE.Points buffer for the whole circuit.
 *
 * Each particle stores (element index, t) where t ∈ [0, 1) is how far along
 * that element's polyline it is. Every frame we advance t in the direction of
 * conventional current and write the interpolated position into the buffer.
 * useFrame only animates; the current values come from the store's solution.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useCircuit } from '../store/circuitStore';
import { elementPath } from './geometry';

const MAX_PARTICLES = 1500;
const SPACING = 0.7; // world units between particles on a path
const MIN_CURRENT = 1e-4; // 0.1 mA: below this a branch shows no particles
const SPEED_K = 2.2;

/** Speed in world units per second: clamp(log10(I·1000 + 1) · k). */
export function particleSpeed(current: number): number {
  return THREE.MathUtils.clamp(Math.log10(Math.abs(current) * 1000 + 1) * SPEED_K, 0.4, 9);
}

interface Track {
  points: THREE.Vector3[];
  cumulative: number[]; // running length at each point
  length: number;
  speed: number; // signed: + means pin 1 → pin 2
}

function makeTrack(points: THREE.Vector3[], current: number): Track {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + points[i].distanceTo(points[i - 1]));
  return { points, cumulative, length: cumulative[cumulative.length - 1], speed: Math.sign(current) * particleSpeed(current) };
}

function sample(track: Track, t: number, out: THREE.Vector3): THREE.Vector3 {
  const d = t * track.length;
  const c = track.cumulative;
  let i = 1;
  while (i < c.length - 1 && c[i] < d) i++;
  const seg = c[i] - c[i - 1] || 1;
  return out.copy(track.points[i - 1]).lerp(track.points[i], (d - c[i - 1]) / seg);
}

function dotTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function CurrentParticles() {
  const doc = useCircuit((s) => s.doc);
  const solution = useCircuit((s) => s.solution);
  const ghost = useCircuit((s) => s.ghost);
  const pointsRef = useRef<THREE.Points>(null!);

  // Tracks and particle slots are rebuilt only when the document or solution changes.
  const { tracks, particleTrack, particleT } = useMemo(() => {
    const tracks: Track[] = [];
    const particleTrack: number[] = [];
    const particleT: number[] = [];
    for (const el of doc.elements) {
      if (ghost && ghost.id === el.id) continue; // no flow through a part being dragged
      const r = solution.elements[el.id];
      if (!r || r.floating || Math.abs(r.current) <= MIN_CURRENT) continue;
      const pts = elementPath(doc, el);
      if (pts.length < 2) continue;
      const track = makeTrack(pts, r.current);
      const ti = tracks.push(track) - 1;
      const n = Math.max(2, Math.round(track.length / SPACING));
      for (let k = 0; k < n && particleTrack.length < MAX_PARTICLES; k++) {
        particleTrack.push(ti);
        particleT.push(k / n);
      }
    }
    return { tracks, particleTrack, particleT: Float32Array.from(particleT) };
  }, [doc, solution, ghost?.id]);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3));
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const texture = useMemo(dotTexture, []);
  useEffect(() => () => {
    geometry.dispose();
    texture.dispose();
  }, [geometry, texture]);

  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    const step = Math.min(dt, 0.05);
    for (let i = 0; i < particleTrack.length; i++) {
      const tr = tracks[particleTrack[i]];
      let t = particleT[i] + (tr.speed * step) / tr.length;
      t -= Math.floor(t); // wrap into [0, 1)
      particleT[i] = t;
      sample(tr, t, tmp);
      pos.setXYZ(i, tmp.x, tmp.y + 0.12, tmp.z);
    }
    pos.needsUpdate = true;
    geometry.setDrawRange(0, particleTrack.length);
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false} raycast={() => null}>
      <pointsMaterial
        size={0.38} map={texture} transparent depthWrite={false}
        color={new THREE.Color(1.4, 1.15, 0.35)} toneMapped={false} sizeAttenuation
      />
    </points>
  );
}
