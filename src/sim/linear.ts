/**
 * Dense linear solver: Gaussian elimination with partial pivoting.
 *
 * Circuits on a half-size breadboard give at most a few hundred unknowns, so a
 * dense O(n³) solve is fast and easy to read. Partial pivoting (swap in the row
 * with the largest entry in the current column) keeps round-off small when
 * conductances span 1e-9 S (an off LED) to 1e3 S (a wire).
 */
export type SolveResult = { ok: true; x: number[] } | { ok: false; singularColumn: number };

export function solveLinear(A: number[][], b: number[]): SolveResult {
  const n = b.length;
  // Work on copies so callers can reuse their matrices.
  const M = A.map((row) => row.slice());
  const v = b.slice();

  let maxAbs = 0;
  for (const row of M) for (const a of row) maxAbs = Math.max(maxAbs, Math.abs(a));
  const tol = Math.max(maxAbs, 1) * 1e-14;

  for (let k = 0; k < n; k++) {
    // 1. Pick the pivot: the largest |value| in column k at or below row k.
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) < tol) return { ok: false, singularColumn: k };

    // 2. Swap it into place.
    if (p !== k) {
      [M[p], M[k]] = [M[k], M[p]];
      [v[p], v[k]] = [v[k], v[p]];
    }

    // 3. Eliminate column k from every row below.
    for (let i = k + 1; i < n; i++) {
      const f = M[i][k] / M[k][k];
      if (f === 0) continue;
      for (let j = k; j < n; j++) M[i][j] -= f * M[k][j];
      v[i] -= f * v[k];
    }
  }

  // 4. Back substitution.
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = v[i];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return { ok: true, x };
}
