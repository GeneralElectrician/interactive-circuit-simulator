/** Renders every element in the document, plus the ghost of a part being placed or moved. */
import { useCircuit, type Ghost } from '../store/circuitStore';
import { DEFAULTS, type BatteryEl } from '../model';
import { Resistor } from './parts/Resistor';
import { Led } from './parts/Led';
import { Battery } from './parts/Battery';
import { Wire } from './parts/Wire';

export function Parts() {
  const doc = useCircuit((s) => s.doc);
  const solution = useCircuit((s) => s.solution);
  const selectedId = useCircuit((s) => s.selectedId);
  const ghost = useCircuit((s) => s.ghost);

  return (
    <group>
      {doc.elements.map((el) => {
        const selected = el.id === selectedId;
        const moving = ghost && ghost.id === el.id ? ghost : null;
        const invalid = moving ? !moving.valid : false;
        switch (el.kind) {
          case 'resistor':
            return (
              <Resistor key={el.id} id={el.id} at={moving?.at ?? el.at} rotation={moving?.rotation ?? el.rotation}
                resistance={el.resistance} selected={selected} invalid={invalid} />
            );
          case 'led':
            return (
              <Led key={el.id} id={el.id} at={moving?.at ?? el.at} rotation={moving?.rotation ?? el.rotation}
                current={solution.elements[el.id]?.current ?? 0} burnt={el.burnt} selected={selected} invalid={invalid} />
            );
          case 'battery':
            return <Battery key={el.id} el={moving ? { ...el, x: moving.x, z: moving.z } : el} selected={selected} invalid={invalid} />;
          case 'wire':
            return <Wire key={el.id} el={el} doc={doc} selected={selected} />;
        }
      })}
      {ghost && ghost.id === null && <NewPartGhost ghost={ghost} />}
    </group>
  );
}

/** Preview of a part that is not in the document yet. */
function NewPartGhost({ ghost }: { ghost: Ghost }) {
  if (ghost.kind === 'battery') {
    const el: BatteryEl = { id: '__ghost', kind: 'battery', x: ghost.x, z: ghost.z, ...DEFAULTS.battery };
    return <group raycast={() => null}><Battery el={el} selected={false} invalid={!ghost.valid} /></group>;
  }
  if (!ghost.at) return null;
  return ghost.kind === 'resistor' ? (
    <Resistor id="__ghost" at={ghost.at} rotation={ghost.rotation} resistance={DEFAULTS.resistance} selected={false} invalid={!ghost.valid} />
  ) : (
    <Led id="__ghost" at={ghost.at} rotation={ghost.rotation} current={0} burnt={false} selected={false} invalid={!ghost.valid} />
  );
}
