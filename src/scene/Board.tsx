/**
 * The breadboard: body, rail stripes, holes (one InstancedMesh), and the
 * invisible "catch" plane that every pointer ray hits.
 *
 * Snapping does NOT raycast against 420 individual holes. We raycast one flat
 * plane at the board's top surface, convert the hit into board-local
 * coordinates, and round to the nearest (row, col). That is O(1) instead of
 * O(holes), and it works even when the pointer is between holes.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import {
  BOARD_SIZE, HOLES, HOLE_INDEX, colToX, isBatteryPositionValid, occupiedHoles, pinHoles,
  snapToHole, xToCol, COLS,
} from '../model';
import { useCircuit } from '../store/circuitStore';
import { BOARD_THICKNESS } from './geometry';

const HOLE_COLOR = new THREE.Color('#2a2a2a');
const TARGET_COLOR = new THREE.Color('#3c7a4a'); // a free hole you could drop on
const GOOD_COLOR = new THREE.Color('#4cff7a'); // where the pins will land
const BAD_COLOR = new THREE.Color('#ff4040');
const WIRE_START_COLOR = new THREE.Color('#ffd84c');

export function Board() {
  const boardRef = useRef<THREE.Group>(null!);
  const holesRef = useRef<THREE.InstancedMesh>(null!);
  const doc = useCircuit((s) => s.doc);
  const ghost = useCircuit((s) => s.ghost);
  const tool = useCircuit((s) => s.tool);
  const wireStart = useCircuit((s) => s.wireStart);

  // Place every hole once.
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    HOLES.forEach((h, i) => {
      m.makeTranslation(h.x, 0.001, h.z);
      holesRef.current.setMatrixAt(i, m);
      holesRef.current.setColorAt(i, HOLE_COLOR);
    });
    holesRef.current.instanceMatrix.needsUpdate = true;
    holesRef.current.instanceColor!.needsUpdate = true;
  }, []);

  // Recolor holes when the drag/wire state changes (not every frame).
  useEffect(() => {
    const mesh = holesRef.current;
    const highlighting = ghost !== null || tool === 'wire';
    const used = highlighting ? occupiedHoles(doc, ghost?.id ?? undefined) : new Set<string>();
    HOLES.forEach((h, i) => mesh.setColorAt(i, highlighting && !used.has(h.id) ? TARGET_COLOR : HOLE_COLOR));
    if (ghost && ghost.at && ghost.kind !== 'battery') {
      for (const id of pinHoles(ghost.kind, ghost.at, ghost.rotation)) {
        const i = id ? HOLE_INDEX.get(id) : undefined;
        if (i !== undefined) mesh.setColorAt(i, ghost.valid ? GOOD_COLOR : BAD_COLOR);
      }
    }
    const ws = wireStart ? HOLE_INDEX.get(wireStart) : undefined;
    if (ws !== undefined) mesh.setColorAt(ws, WIRE_START_COLOR);
    mesh.instanceColor!.needsUpdate = true;
  }, [doc, ghost, tool, wireStart]);

  /** World hit point → board-local coordinates (hole units). */
  const toLocal = (e: ThreeEvent<PointerEvent>) => boardRef.current.worldToLocal(e.point.clone());

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const s = useCircuit.getState();
    if (!s.ghost) return;
    const p = toLocal(e);
    if (s.ghost.kind === 'battery') {
      s.moveGhost(null, p.x, p.z);
    } else {
      s.moveGhost({ col: xToCol(p.x), z: Math.round(p.z) }, p.x, p.z);
    }
  };

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    const s = useCircuit.getState();
    const p = toLocal(e);
    if (s.tool === 'wire') {
      const hole = snapToHole(p.x, p.z);
      if (hole) s.clickPoint(hole);
      return;
    }
    if (s.ghost && s.ghost.id === null) {
      onMove(e);
      useCircuit.getState().drop();
      return;
    }
    if (s.tool === 'select') s.select(null);
  };

  const holeGeom = useMemo(() => new THREE.BoxGeometry(0.42, 0.01, 0.42), []);
  const railLen = COLS + 0.6;

  return (
    <group ref={boardRef}>
      {/* Board body */}
      <mesh position={[0, -BOARD_THICKNESS / 2, 0]} receiveShadow>
        <boxGeometry args={[BOARD_SIZE.width, BOARD_THICKNESS, BOARD_SIZE.depth]} />
        <meshStandardMaterial color="#f2efe6" roughness={0.85} />
      </mesh>
      {/* Center gap */}
      <mesh position={[0, 0.002, 0]}>
        <boxGeometry args={[BOARD_SIZE.width - 1, 0.004, 0.7]} />
        <meshStandardMaterial color="#d9d4c7" />
      </mesh>
      {/* Rail stripes: red for +, blue for − */}
      {[
        { z: -8.55, c: '#d33' }, { z: -6.45, c: '#36c' },
        { z: 6.45, c: '#d33' }, { z: 8.55, c: '#36c' },
      ].map((r) => (
        <mesh key={r.z} position={[colToX(COLS / 2 - 0.5), 0.003, r.z]}>
          <boxGeometry args={[railLen, 0.004, 0.08]} />
          <meshBasicMaterial color={r.c} />
        </mesh>
      ))}
      {/* All 420 holes in one draw call */}
      <instancedMesh ref={holesRef} args={[holeGeom, undefined, HOLES.length]}>
        <meshStandardMaterial vertexColors={false} roughness={1} />
      </instancedMesh>
      {/* The catch plane: invisible, at the board's top surface, large enough for off-board batteries */}
      <mesh rotation-x={-Math.PI / 2} onPointerMove={onMove} onPointerDown={onDown}>
        <planeGeometry args={[120, 80]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {/* Hint where batteries are allowed */}
      <OffBoardHint />
    </group>
  );
}

function OffBoardHint() {
  const ghost = useCircuit((s) => s.ghost);
  if (!ghost || ghost.kind !== 'battery') return null;
  const ok = isBatteryPositionValid(ghost.x, ghost.z);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[ghost.x, -0.98, ghost.z]}>
      <planeGeometry args={[5, 8]} />
      <meshBasicMaterial color={ok ? '#4cff7a' : '#ff4040'} transparent opacity={0.25} />
    </mesh>
  );
}
