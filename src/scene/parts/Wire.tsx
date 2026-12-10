import { useMemo } from 'react';
import type { CircuitDoc, WireEl } from '../../model';
import { pointToVec, wireCurve } from '../geometry';
import { partHandlers } from './interaction';

const PALETTE = ['#2e8b57', '#1e6fd9', '#e0b000', '#ff7f2a', '#8a4bd6', '#ffffff'];

function wireColor(w: WireEl): string {
  // Wires to a battery terminal follow the usual convention: red for +, black for −.
  if (w.a.endsWith(':+') || w.b.endsWith(':+')) return '#d42020';
  if (w.a.endsWith(':-') || w.b.endsWith(':-')) return '#1a1a1a';
  let h = 0;
  for (const c of w.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

export function Wire(props: { el: WireEl; doc: CircuitDoc; selected: boolean }) {
  const { el, doc } = props;
  const a = pointToVec(doc, el.a);
  const b = pointToVec(doc, el.b);
  const curve = useMemo(() => (a && b ? wireCurve(a, b) : null), [a?.x, a?.y, a?.z, b?.x, b?.y, b?.z]);
  if (!curve) return null;
  return (
    <mesh {...partHandlers(el.id, false)} castShadow>
      <tubeGeometry args={[curve, 48, 0.11, 8, false]} />
      <meshStandardMaterial color={props.selected ? '#ffd84c' : wireColor(el)} roughness={0.45} />
    </mesh>
  );
}
