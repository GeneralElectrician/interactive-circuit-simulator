/**
 * Breadboard topology (pure TypeScript, no Three.js).
 *
 * Coordinates are in "hole units" (1 unit = one hole pitch, 2.54 mm on a real board).
 * Board-local X runs along the columns, board-local Z runs across the rows.
 *
 *            col 1 ............................ col 30
 *   z = -8   T+  o o o o o o o o o o ...           (top + rail)
 *   z = -7   T-  o o o o o o o o o o ...           (top − rail)
 *   z = -5   a   o o o o o o o o o o ...  ┐
 *   z = -4   b   o                        │ one 5-hole strip per column
 *   z = -3   c   o                        │ = one net
 *   z = -2   d   o                        │
 *   z = -1   e   o                        ┘
 *   z =  0   ─────────── center gap ───────────
 *   z = +1   f   o                        ┐
 *     ...                                 │ another strip per column
 *   z = +5   j   o                        ┘
 *   z = +7   B+  o o o o ...               (bottom + rail)
 *   z = +8   B-  o o o o ...               (bottom − rail)
 */

export const COLS = 30;

export type RowName =
  | 'T+' | 'T-'
  | 'a' | 'b' | 'c' | 'd' | 'e'
  | 'f' | 'g' | 'h' | 'i' | 'j'
  | 'B+' | 'B-';

export interface RowDef {
  name: RowName;
  /** Board-local Z in hole units. */
  z: number;
  kind: 'rail' | 'strip';
}

export const ROWS: readonly RowDef[] = [
  { name: 'T+', z: -8, kind: 'rail' },
  { name: 'T-', z: -7, kind: 'rail' },
  { name: 'a', z: -5, kind: 'strip' },
  { name: 'b', z: -4, kind: 'strip' },
  { name: 'c', z: -3, kind: 'strip' },
  { name: 'd', z: -2, kind: 'strip' },
  { name: 'e', z: -1, kind: 'strip' },
  { name: 'f', z: 1, kind: 'strip' },
  { name: 'g', z: 2, kind: 'strip' },
  { name: 'h', z: 3, kind: 'strip' },
  { name: 'i', z: 4, kind: 'strip' },
  { name: 'j', z: 5, kind: 'strip' },
  { name: 'B+', z: 7, kind: 'rail' },
  { name: 'B-', z: 8, kind: 'rail' },
];

/** Size of the board body in hole units (used by the scene). */
export const BOARD_SIZE = { width: COLS + 2, depth: 19 };

const ROW_BY_Z = new Map<number, RowDef>(ROWS.map((r) => [r.z, r]));
const ROW_BY_NAME = new Map<RowName, RowDef>(ROWS.map((r) => [r.name, r]));

/** A grid position: column index 0..29 and the row's Z value. */
export interface GridPos {
  col: number;
  z: number;
}

export type HoleId = string;

export interface Hole {
  id: HoleId;
  row: RowName;
  /** 0-based column index. */
  col: number;
  /** Board-local position in hole units. */
  x: number;
  z: number;
  net: string;
}

export function colToX(col: number): number {
  return col - (COLS - 1) / 2;
}

export function xToCol(x: number): number {
  return Math.round(x + (COLS - 1) / 2);
}

/** Hole ids look like "a1", "j30", "T+5", "B-12" (columns are 1-based in ids, like a real board). */
export function holeIdAt(pos: GridPos): HoleId | null {
  const row = ROW_BY_Z.get(pos.z);
  if (!row || pos.col < 0 || pos.col >= COLS) return null;
  return `${row.name}${pos.col + 1}`;
}

export function parseHoleId(id: HoleId): { row: RowName; col: number } | null {
  const m = /^(T\+|T-|B\+|B-|[a-j])(\d+)$/.exec(id);
  if (!m) return null;
  const col = Number(m[2]) - 1;
  if (col < 0 || col >= COLS) return null;
  return { row: m[1] as RowName, col };
}

function netForHole(row: RowDef, col: number): string {
  if (row.kind === 'rail') return `rail:${row.name}`;
  return row.z < 0 ? `strip:top:${col + 1}` : `strip:bottom:${col + 1}`;
}

function buildHoles(): Hole[] {
  const holes: Hole[] = [];
  for (const row of ROWS) {
    for (let col = 0; col < COLS; col++) {
      holes.push({
        id: `${row.name}${col + 1}`,
        row: row.name,
        col,
        x: colToX(col),
        z: row.z,
        net: netForHole(row, col),
      });
    }
  }
  return holes;
}

/** Every hole on the board, in a stable order (the InstancedMesh index). */
export const HOLES: readonly Hole[] = buildHoles();

/** Static holeId → index into HOLES. */
export const HOLE_INDEX: ReadonlyMap<HoleId, number> = new Map(HOLES.map((h, i) => [h.id, i]));

/** Static holeId → netId map. Built once: the board's copper never changes. */
export const HOLE_NET: ReadonlyMap<HoleId, string> = new Map(HOLES.map((h) => [h.id, h.net]));

export function getHole(id: HoleId): Hole | undefined {
  const i = HOLE_INDEX.get(id);
  return i === undefined ? undefined : HOLES[i];
}

export function rowByName(name: RowName): RowDef | undefined {
  return ROW_BY_NAME.get(name);
}

/**
 * Snap a board-local point (hole units) to the nearest hole.
 * Returns null when the point is not within half a pitch of a hole.
 */
export function snapToHole(x: number, z: number): HoleId | null {
  const col = xToCol(x);
  const zr = Math.round(z);
  if (Math.abs(x - colToX(col)) > 0.5 || Math.abs(z - zr) > 0.5) return null;
  return holeIdAt({ col, z: zr });
}
