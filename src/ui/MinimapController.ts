import { LandHudState, NavalHudState } from '../types/game';
import {
  ALACRAN_ISLAND,
  ARICA_CHART,
  ARICA_CHART_LABELS,
  ARICA_CHART_SCALE_METERS,
  ARICA_CITY,
  ARICA_MORRO,
  ARICA_ROADS,
  ARICA_SCALE_METERS_PER_UNIT,
  AZAPA_PATH,
  LLUTA_PATH,
  NORTH_FORT_SITES,
  RAIL_POINTS,
  RAIL_SPUR,
  coastXAt,
  getCityBlockCenters,
  projectToChart,
  type Vec2,
} from '../land/arica/AricaBlueprint';
import {
  aricaHeightAt,
  azapaDistAt,
  cityPadMaskAt,
  clamp,
  lerp,
  llutaDistAt,
  smoothstep,
} from '../land/arica/AricaHeightfield';

const CHART_W = ARICA_CHART.width;
const CHART_H = ARICA_CHART.height;
const CHART_PR = ARICA_CHART.pixelRatio;
// El panel del HUD muestra la carta 1.125x más grande (misma relación de aspecto 8:7).
const CHART_CSS_W = 288;
const CHART_CSS_H = 252;
const SX = CHART_W / (ARICA_CHART.maxX - ARICA_CHART.minX);
const SY = CHART_H / (ARICA_CHART.maxZ - ARICA_CHART.minZ);

interface Pt {
  x: number;
  y: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function project(p: Vec2): Pt {
  return projectToChart(p.x, p.z);
}

function chaikin2D(pts: Pt[], iterations = 2): Pt[] {
  let out = pts;
  for (let it = 0; it < iterations; it++) {
    if (out.length < 2) break;
    const next: Pt[] = [out[0]];
    for (let i = 0; i < out.length - 1; i++) {
      const a = out[i];
      const b = out[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}

function traceLine(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
}

function drawHatchedLine(ctx: CanvasRenderingContext2D, pts: Pt[], color: string, tickEvery: number, tickLen: number): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.0;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  traceLine(ctx, pts);
  ctx.stroke();
  ctx.lineWidth = 0.7;
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) continue;
    const nx = -dy / len;
    const ny = dx / len;
    let t = carry;
    while (t < len) {
      const px = a.x + (dx * t) / len;
      const py = a.y + (dy * t) / len;
      ctx.beginPath();
      ctx.moveTo(px - nx * tickLen, py - ny * tickLen);
      ctx.lineTo(px + nx * tickLen, py + ny * tickLen);
      ctx.stroke();
      t += tickEvery;
    }
    carry = t - len;
  }
  ctx.restore();
}

function drawFortInk(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, color = '#33271c', fillAlpha = 0): void {
  ctx.save();
  if (fillAlpha > 0) {
    ctx.fillStyle = `rgba(52,39,28,${fillAlpha})`;
    ctx.fillRect(x - half, y - half, half * 2, half * 2);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.85;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(x - half, y - half, half * 2, half * 2);
  ctx.lineWidth = 0.55;
  ctx.strokeRect(x - half * 0.45, y - half * 0.45, half * 0.9, half * 0.9);
  ctx.restore();
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  const ink = '#33271c';
  ctx.strokeStyle = 'rgba(51,39,28,0.55)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  // 8 puntas: cardinales largas (dos mitades, sombra/luz) y diagonales cortas
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4 - Math.PI / 2;
    const cardinal = k % 2 === 0;
    const len = cardinal ? r : r * 0.55;
    const side = r * (cardinal ? 0.19 : 0.15);
    const tip = { x: Math.cos(ang) * len, y: Math.sin(ang) * len };
    const left = { x: Math.cos(ang - Math.PI / 2) * side, y: Math.sin(ang - Math.PI / 2) * side };
    const right = { x: Math.cos(ang + Math.PI / 2) * side, y: Math.sin(ang + Math.PI / 2) * side };
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.closePath();
    ctx.fillStyle = cardinal ? ink : 'rgba(51,39,28,0.72)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fillStyle = cardinal ? '#ead9b7' : 'rgba(234,217,183,0.9)';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  }
  ctx.fillStyle = '#a4742f';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = 'bold 7px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText('N', 0, -r - 4.4);
  ctx.font = '4.4px Georgia, serif';
  ctx.fillStyle = 'rgba(51,39,28,0.75)';
  ctx.fillText('E', r + 3.6, 0.4);
  ctx.fillText('S', 0, r + 3.8);
  ctx.fillText('O', -r - 3.6, 0.4);
  ctx.restore();
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, kind: string, align: CanvasTextAlign): void {
  let font = '5.4px Georgia, serif';
  let fill = '#382a1d';
  let halo = 1.7;
  if (kind === 'place') {
    font = 'bold 7.2px Georgia, serif';
    fill = '#2a1d13';
    halo = 2.3;
  } else if (kind === 'fort') {
    font = 'bold 5.8px Georgia, serif';
    fill = '#2a1d13';
    halo = 2.0;
  } else if (kind === 'sea') {
    font = 'italic 6.4px Georgia, serif';
    fill = 'rgba(37,58,70,0.92)';
    halo = 0;
  } else if (kind === 'river') {
    font = 'italic 5.6px Georgia, serif';
    fill = '#2c5360';
    halo = 1.6;
  }
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (halo > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = halo;
    ctx.strokeStyle = 'rgba(238,225,198,0.82)';
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawLegend(ctx: CanvasRenderingContext2D): void {
  const x0 = 8;
  const y0 = 188;
  const w = 76;
  const h = 28;
  ctx.save();
  ctx.fillStyle = 'rgba(235,221,193,0.9)';
  ctx.strokeStyle = '#33271c';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(51,39,28,0.45)';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(x0 + 1.4, y0 + 1.4, w - 2.8, h - 2.8);

  const ink = '#33271c';
  // Fila 1: fuerte / ferrocarril
  drawFortInk(ctx, x0 + 8, y0 + 7.2, 2.2, ink, 0.35);
  // Fila 2: mina / tropas
  ctx.fillStyle = '#c48a2c';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(x0 + 8, y0 + 11.6);
  ctx.lineTo(x0 + 10.3, y0 + 13.8);
  ctx.lineTo(x0 + 8, y0 + 16);
  ctx.lineTo(x0 + 5.7, y0 + 13.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // ferrocarril muestra
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x0 + 43, y0 + 7.2);
  ctx.lineTo(x0 + 51, y0 + 7.2);
  ctx.stroke();
  ctx.lineWidth = 0.55;
  for (const tx of [x0 + 44.8, x0 + 47, x0 + 49.2]) {
    ctx.beginPath();
    ctx.moveTo(tx, y0 + 5.9);
    ctx.lineTo(tx, y0 + 8.5);
    ctx.stroke();
  }
  // tropas muestra
  ctx.fillStyle = '#3b6ba5';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(x0 + 47, y0 + 13.8, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.font = '4.8px Georgia, serif';
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Fuerte', x0 + 12.5, y0 + 7.4);
  ctx.fillText('Mina', x0 + 12.5, y0 + 14.0);
  ctx.fillText('Ferrocarril', x0 + 53.5, y0 + 7.4);
  ctx.fillText('Tropas', x0 + 51, y0 + 14.0);
  ctx.font = 'italic 4.7px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(51,39,28,0.8)';
  ctx.fillText('Carta de Arica · 7 de junio de 1880', x0 + w / 2, y0 + 22.6);
  ctx.restore();
}

function drawScaleBar(ctx: CanvasRenderingContext2D): void {
  const meters = ARICA_CHART_SCALE_METERS;
  const px = (meters / ARICA_SCALE_METERS_PER_UNIT) * SX;
  const x0 = 91;
  const y0 = 212;
  ctx.save();
  ctx.strokeStyle = '#33271c';
  ctx.lineWidth = 0.5;
  ctx.fillStyle = '#33271c';
  ctx.fillRect(x0, y0, px / 2, 2.2);
  ctx.fillStyle = '#ecdcbc';
  ctx.fillRect(x0 + px / 2, y0, px / 2, 2.2);
  ctx.strokeRect(x0, y0, px, 2.2);
  ctx.beginPath();
  ctx.moveTo(x0 + px / 2, y0 - 1.2);
  ctx.lineTo(x0 + px / 2, y0 + 2.2);
  ctx.stroke();
  ctx.font = '4.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('0', x0 - 0.5, y0 - 1.0);
  ctx.textAlign = 'right';
  ctx.fillText(`${meters} m`, x0 + px + 0.8, y0 - 1.0);
  ctx.restore();
}

export class MinimapController {
  private readonly size = 152;
  private landBase: HTMLCanvasElement | null = null;

  public drawNaval(canvas: HTMLCanvasElement, state: NavalHudState): void {
    if (canvas.width !== this.size) {
      canvas.width = this.size;
      canvas.height = this.size;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cx = this.size * 0.5;
    const cy = this.size * 0.5;
    const r = cx - 4;
    const player = state.allShips.find((s) => s.isPlayer) ?? state.allShips[0];
    if (!player) return;

    ctx.clearRect(0, 0, this.size, this.size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Sea chart background
    ctx.fillStyle = '#0e2233';
    ctx.fillRect(0, 0, this.size, this.size);

    // Range rings (200m, 400m)
    const scale = r / 520; // 520m radius
    ctx.strokeStyle = 'rgba(200, 162, 88, 0.22)';
    ctx.lineWidth = 1;
    for (const meters of [200, 400]) {
      ctx.beginPath();
      ctx.arc(cx, cy, meters * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crosshairs
    ctx.beginPath();
    ctx.moveTo(cx, 4);
    ctx.lineTo(cx, this.size - 4);
    ctx.moveTo(4, cy);
    ctx.lineTo(this.size - 4, cy);
    ctx.stroke();

    // Ships centered on player
    for (const sh of state.allShips) {
      const sx = cx + (sh.x - player.x) * scale;
      const sy = cy + (sh.z - player.z) * scale;
      if (Math.hypot(sx - cx, sy - cy) > r - 4) continue;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate((sh.headingDeg * Math.PI) / 180);

      ctx.fillStyle = sh.sunk
        ? '#5b646d'
        : sh.faction === 'chile'
        ? '#5c96db'
        : '#de5b67';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(4, 6);
      ctx.lineTo(-4, 6);
      ctx.closePath();
      ctx.fill();

      if (sh.isPlayer) {
        ctx.strokeStyle = '#e7c77f';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // Outer brass bezel
    ctx.strokeStyle = '#c8a258';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // Carta de Arica (7-jun-1880): capa base cartográfica cacheada + marcadores
  // -------------------------------------------------------------------------

  public drawLand(canvas: HTMLCanvasElement, state: LandHudState): void {
    const bw = CHART_W * CHART_PR;
    const bh = CHART_H * CHART_PR;
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    if (canvas.style.width !== `${CHART_CSS_W}px`) canvas.style.width = `${CHART_CSS_W}px`;
    if (canvas.style.height !== `${CHART_CSS_H}px`) canvas.style.height = `${CHART_CSS_H}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!this.landBase) this.landBase = this.buildLandChartBase();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(CHART_PR, 0, 0, CHART_PR, 0, 0);
    ctx.drawImage(this.landBase, 0, 0, CHART_W, CHART_H);

    // --- Minas (visibles al defensor peruano mientras no detonen) ----------
    for (const m of state.polvorines) {
      if (m.detonated || state.faction === 'chile') continue;
      const p = projectToChart(m.x, m.z);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#d3982f';
      ctx.strokeStyle = '#2c2117';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(0, -2.6);
      ctx.lineTo(2.5, 0);
      ctx.lineTo(0, 2.6);
      ctx.lineTo(-2.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // --- Fuertes jugables con estado de bando --------------------------------
    for (const f of state.forts) {
      const p = projectToChart(f.x, f.z);
      if (f.id === state.objectiveId) {
        ctx.strokeStyle = '#e9bc5b';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x,p.y,7,0,Math.PI*2); ctx.stroke();
      }
      const ownerFill = f.owner === 'chile' ? '#3568a6' : '#b23b3b';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(236,222,194,0.92)';
      ctx.strokeStyle = '#2b2016';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.rect(-3.3, -3.3, 6.6, 6.6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ownerFill;
      ctx.fillRect(-1.9, -1.9, 3.8, 3.8);
      if (f.captureProgress > 0.01 && f.captureProgress < 0.99) {
        ctx.strokeStyle = '#c18d33';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, 6.0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f.captureProgress);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --- Soldados (aliados y enemigos cercanos) -----------------------------
    for (const s of state.soldiers) {
      const isAlly = s.faction === state.faction;
      const dist = Math.hypot(s.x - state.playerX, s.z - state.playerZ);
      if (!isAlly && dist > 85) continue;
      const p = projectToChart(s.x, s.z);
      ctx.fillStyle = s.isPlayerSquad ? '#e2b44f' : isAlly ? '#3f6fae' : '#b93b3b';
      ctx.strokeStyle = 'rgba(34,24,16,0.75)';
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.isPlayerSquad ? 1.75 : 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // --- Jugador: cono de visión + flecha -----------------------------------
    const pp = projectToChart(state.playerX, state.playerZ);
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate((state.headingDeg * Math.PI) / 180);
    ctx.fillStyle = 'rgba(56,42,26,0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-8.5, -17);
    ctx.lineTo(8.5, -17);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8f2e4';
    ctx.strokeStyle = '#2a1d12';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -5.6);
    ctx.lineTo(3.6, 4.2);
    ctx.lineTo(0, 2.4);
    ctx.lineTo(-3.6, 4.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private buildLandChartBase(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = CHART_W * CHART_PR;
    canvas.height = CHART_H * CHART_PR;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // 1) Relieve y tintas hidrográficas muestreados del MISMO heightfield que la escena 3D
    const heights = new Float32Array(CHART_W * CHART_H);
    for (let py = 0; py < CHART_H; py++) {
      const wz = ARICA_CHART.minZ + (py + 0.5) / SY;
      for (let px = 0; px < CHART_W; px++) {
        const wx = ARICA_CHART.minX + (px + 0.5) / SX;
        heights[py * CHART_W + px] = aricaHeightAt(wx, wz);
      }
    }
    const mini = document.createElement('canvas');
    mini.width = CHART_W;
    mini.height = CHART_H;
    const mctx = mini.getContext('2d')!;
    const img = mctx.createImageData(CHART_W, CHART_H);
    const data = img.data;
    for (let py = 0; py < CHART_H; py++) {
      const wz = ARICA_CHART.minZ + (py + 0.5) / SY;
      for (let px = 0; px < CHART_W; px++) {
        const wx = ARICA_CHART.minX + (px + 0.5) / SX;
        const idx = py * CHART_W + px;
        const h = heights[idx];
        const hR = px < CHART_W - 1 ? heights[idx + 1] : h;
        const hL = px > 0 ? heights[idx - 1] : h;
        const hD = py < CHART_H - 1 ? heights[idx + CHART_W] : h;
        const hU = py > 0 ? heights[idx - CHART_W] : h;

        let r: number;
        let g: number;
        let b: number;
        if (h < 0.32) {
          const depth = clamp(-h / 8, 0, 1);
          r = lerp(163, 112, depth * 0.65);
          g = lerp(184, 142, depth * 0.65);
          b = lerp(185, 150, depth * 0.65);
          // aguas grabadas al estilo de la época
          if (py % 6 === 0) {
            r -= 9;
            g -= 9;
            b -= 8;
          }
        } else {
          const t = clamp(h / 44, 0, 1);
          r = lerp(223, 162, t);
          g = lerp(206, 130, t);
          b = lerp(171, 94, t);
          const shade = clamp(1 + ((hL - hR) + (hU - hD)) * 0.06, 0.6, 1.3);
          r *= shade;
          g *= shade;
          b *= shade;
          const step = 6;
          if (px > 0 && py > 0 && h > 1.2) {
            if (Math.floor(h / step) !== Math.floor(hR / step) || Math.floor(h / step) !== Math.floor(hD / step)) {
              r *= 0.72;
              g *= 0.72;
              b *= 0.72;
            }
          }
          const nearSea = hR < 0.32 || hL < 0.32 || hD < 0.32 || hU < 0.32;
          if (nearSea) {
            r = 62;
            g = 51;
            b = 40;
          } else {
            if (wx > 48) {
              const az = azapaDistAt(wx, wz);
              if (az < 15) {
                const k = (1 - smoothstep(az, 4.4, 15)) * 0.72;
                r = lerp(r, 124, k);
                g = lerp(g, 145, k);
                b = lerp(b, 102, k);
              }
            }
            if (wz < -102) {
              const ll = llutaDistAt(wx, wz);
              if (ll < 11) {
                const k = (1 - smoothstep(ll, 3.0, 11)) * 0.7;
                r = lerp(r, 128, k);
                g = lerp(g, 148, k);
                b = lerp(b, 106, k);
              }
            }
            if (wx > -2 && wx < 74 && wz > -60 && wz < -2) {
              const pad = cityPadMaskAt(wx, wz);
              if (pad > 0) {
                const k = pad * 0.35;
                r = lerp(r, 198, k);
                g = lerp(g, 170, k);
                b = lerp(b, 136, k);
              }
            }
          }
        }
        const o = idx * 4;
        data[o] = clamp(r, 0, 255);
        data[o + 1] = clamp(g, 0, 255);
        data[o + 2] = clamp(b, 0, 255);
        data[o + 3] = 255;
      }
    }
    mctx.putImageData(img, 0, 0);

    ctx.save();
    ctx.scale(CHART_PR, CHART_PR);
    // Fondo pergamino por si el muestreo deja bordes
    ctx.fillStyle = '#e4d2ad';
    ctx.fillRect(0, 0, CHART_W, CHART_H);
    ctx.drawImage(mini, 0, 0, CHART_W, CHART_H);
    ctx.restore();

    // 2) Envejecido del papel y grano
    const rnd = mulberry32(18800707);
    ctx.save();
    for (let k = 0; k < 22; k++) {
      const cx = rnd() * CHART_W * CHART_PR;
      const cy = rnd() * CHART_H * CHART_PR;
      const rad = 40 + rnd() * 98;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const dark = rnd() < 0.55;
      grad.addColorStop(0, dark ? 'rgba(86,60,32,0.055)' : 'rgba(252,243,222,0.07)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    for (let k = 0; k < 1500; k++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(60,42,24,0.06)' : 'rgba(255,246,226,0.07)';
      ctx.fillRect(rnd() * CHART_W * CHART_PR, rnd() * CHART_H * CHART_PR, 1 + rnd() * 1.5, 1 + rnd() * 1.2);
    }
    ctx.restore();

    // 3) Tinta vectorial nítida a 2x
    ctx.save();
    ctx.setTransform(CHART_PR, 0, 0, CHART_PR, 0, 0);
    const ink = '#33271c';

    // Línea de costa
    const coastPts: Pt[] = [];
    for (let z = ARICA_CHART.minZ; z <= ARICA_CHART.maxZ; z += 3) {
      coastPts.push(projectToChart(coastXAt(z), z));
    }
    ctx.strokeStyle = '#2e251c';
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    traceLine(ctx, coastPts);
    ctx.stroke();

    // Isla del Alacrán
    {
      const p = projectToChart(ALACRAN_ISLAND.x, ALACRAN_ISLAND.z);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ALACRAN_ISLAND.rot);
      ctx.fillStyle = '#c9b183';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, ALACRAN_ISLAND.rx * SX, ALACRAN_ISLAND.rz * SY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Cauces de Azapa y Lluta
    for (const pts of [AZAPA_PATH, LLUTA_PATH]) {
      const sp = chaikin2D(pts.map(project), 2);
      ctx.strokeStyle = '#3e6774';
      ctx.lineWidth = 1.35;
      ctx.lineJoin = 'round';
      traceLine(ctx, sp);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155,186,190,0.55)';
      ctx.lineWidth = 0.5;
      traceLine(ctx, sp);
      ctx.stroke();
    }

    // Trama urbana de Arica
    ctx.save();
    for (const block of getCityBlockCenters()) {
      const p = projectToChart(block.x, block.z);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-block.rot);
      ctx.fillStyle = 'rgba(66,49,33,0.48)';
      ctx.fillRect((-block.w / 2) * SX, (-block.d / 2) * SY, block.w * SX, block.d * SY);
      ctx.restore();
    }
    ctx.restore();
    // Plaza y edificios principales
    {
      const plaza = projectToChart(ARICA_CITY.plaza.x, ARICA_CITY.plaza.z);
      ctx.fillStyle = 'rgba(233,219,188,0.88)';
      ctx.strokeStyle = 'rgba(51,39,28,0.6)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(plaza.x, plaza.y, ARICA_CITY.plaza.r * SX, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const cat = projectToChart(ARICA_CITY.cathedral.x, ARICA_CITY.cathedral.z);
      ctx.fillStyle = '#33271c';
      ctx.fillRect(cat.x - 1.1, cat.y - 1.3, 2.2, 2.8);
      ctx.beginPath();
      ctx.moveTo(cat.x, cat.y - 3.0);
      ctx.lineTo(cat.x, cat.y - 1.2);
      ctx.moveTo(cat.x - 0.7, cat.y - 2.3);
      ctx.lineTo(cat.x + 0.7, cat.y - 2.3);
      ctx.strokeStyle = '#33271c';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      const cb = projectToChart(ARICA_CITY.casaBolognesi.x, ARICA_CITY.casaBolognesi.z);
      ctx.fillStyle = 'rgba(51,39,28,0.8)';
      ctx.fillRect(cb.x - 0.9, cb.y - 0.9, 1.8, 1.8);
    }
    // Muelle
    {
      const a = projectToChart(ARICA_CITY.pierStart.x, ARICA_CITY.pierStart.z);
      const b = projectToChart(ARICA_CITY.pierEnd.x, ARICA_CITY.pierEnd.z);
      ctx.strokeStyle = '#3a2c1f';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(235,221,193,0.75)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // Caminos (punteados)
    ctx.save();
    ctx.setLineDash([2.0, 1.7]);
    ctx.strokeStyle = 'rgba(74,55,36,0.55)';
    ctx.lineWidth = 0.85;
    for (const road of ARICA_ROADS) {
      traceLine(ctx, chaikin2D(road.points.map(project), 2));
      ctx.stroke();
    }
    ctx.restore();

    // Ferrocarril Tacna–Arica
    drawHatchedLine(ctx, chaikin2D(RAIL_POINTS.map(project), 1), ink, 4.6, 1.5);
    drawHatchedLine(ctx, RAIL_SPUR.map(project), ink, 4.6, 1.5);

    // Fuertes escénicos y reductos
    for (const nf of NORTH_FORT_SITES) {
      const p = projectToChart(nf.x, nf.z);
      drawFortInk(ctx, p.x, p.y, 2.5, '#3a2d20', 0.25);
    }
    {
      const g = projectToChart(ARICA_MORRO.gordo.x, ARICA_MORRO.gordo.z);
      drawFortInk(ctx, g.x, g.y, 2.3, '#3a2d20', 0.25);
      const b = projectToChart(ARICA_MORRO.baja.x, ARICA_MORRO.baja.z);
      drawFortInk(ctx, b.x, b.y, 1.6, 'rgba(58,45,32,0.8)', 0.2);
    }
    // Rótulos de fuertes jugables (el icono de estado se dibuja encima)
    for (const f of [
      { x: 99, z: 61 },
      { x: 88, z: 96 },
      { x: 1, z: 8 },
    ]) {
      const p = projectToChart(f.x, f.z);
      drawFortInk(ctx, p.x, p.y, 3.0, '#33271c', 0.18);
    }

    // Rótulos
    for (const label of ARICA_CHART_LABELS) {
      const p = projectToChart(label.x, label.z);
      drawLabel(
        ctx,
        label.text,
        p.x + (label.dx ?? 0),
        p.y + (label.dy ?? 0),
        label.kind,
        label.align ?? 'center'
      );
    }

    // Rosa de los vientos en el Pacífico
    drawCompassRose(ctx, 33, 40, 13.5);
    drawLegend(ctx);
    drawScaleBar(ctx);

    // Marco doble de tinta
    ctx.strokeStyle = '#33271c';
    ctx.lineWidth = 1.7;
    ctx.strokeRect(2.6, 2.6, CHART_W - 5.2, CHART_H - 5.2);
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = 'rgba(51,39,28,0.75)';
    ctx.strokeRect(5.6, 5.6, CHART_W - 11.2, CHART_H - 11.2);
    // Esquinas ornamentales
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#33271c';
    for (const [cx, cy, dx, dy] of [
      [7.4, 7.4, 1, 1],
      [CHART_W - 7.4, 7.4, -1, 1],
      [7.4, CHART_H - 7.4, 1, -1],
      [CHART_W - 7.4, CHART_H - 7.4, -1, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * 7, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * 7);
      ctx.stroke();
    }
    ctx.restore();

    return canvas;
  }
}
