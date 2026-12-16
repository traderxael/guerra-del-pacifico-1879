import { describe, expect, it } from 'vitest';
import { ARICA_TERRAIN } from '../src/land/arica/AricaBlueprint';
import { aricaHeightAt, createAricaHeightGrid, sampleHeightGrid } from '../src/land/arica/AricaHeightfield';

describe('grilla bilineal de altura de Arica', () => {
  const grid = createAricaHeightGrid();

  it('coincide con aricaHeightAt en nodos exactos de la grilla', () => {
    const samples: [number, number][] = [
      [0, 0],
      [20, 10],
      [100, 60],
      [150, 110],
      [-50, -30],
    ];
    for (const [ix, iz] of samples) {
      const x = ARICA_TERRAIN.minX + ix * grid.stepX;
      const z = ARICA_TERRAIN.minZ + iz * grid.stepZ;
      expect(sampleHeightGrid(grid, x, z)).toBeCloseTo(aricaHeightAt(x, z), 3);
    }
  });

  it('interpola puntos intermedios con precisión y hace clamp seguro fuera de rango', () => {
    const midX = 120.7;
    const midZ = 82.3;
    expect(Math.abs(sampleHeightGrid(grid, midX, midZ) - aricaHeightAt(midX, midZ))).toBeLessThan(0.35);

    const outLo = sampleHeightGrid(grid, -9999, -9999);
    const outHi = sampleHeightGrid(grid, 9999, 9999);
    expect(Number.isFinite(outLo)).toBe(true);
    expect(Number.isFinite(outHi)).toBe(true);
  });
});
