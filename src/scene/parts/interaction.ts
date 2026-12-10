import type { ThreeEvent } from '@react-three/fiber';
import { useCircuit } from '../../store/circuitStore';

/**
 * Pointer handlers shared by every part.
 * Select tool: press to select and start dragging (the board's catch plane then
 * tracks the pointer and the window's pointerup drops it). Delete tool: press to remove.
 */
export function partHandlers(id: string, draggable = true) {
  return {
    onPointerDown(e: ThreeEvent<PointerEvent>) {
      const s = useCircuit.getState();
      if (e.button !== 0) return;
      if (s.tool === 'delete') {
        e.stopPropagation();
        s.remove(id);
      } else if (s.tool === 'select') {
        e.stopPropagation();
        if (draggable) s.startDrag(id);
        else s.select(id);
      }
    },
    onPointerOver(e: ThreeEvent<PointerEvent>) {
      e.stopPropagation();
      const t = useCircuit.getState().tool;
      if (t === 'select' || t === 'delete') document.body.style.cursor = t === 'delete' ? 'not-allowed' : 'grab';
    },
    onPointerOut() {
      document.body.style.cursor = '';
    },
  };
}
