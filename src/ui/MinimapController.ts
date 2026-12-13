import { LandHudState, NavalHudState } from '../types/game';

export class MinimapController {
  private readonly size = 152;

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

  public drawLand(canvas: HTMLCanvasElement, state: LandHudState): void {
    if (canvas.width !== this.size) {
      canvas.width = this.size;
      canvas.height = this.size;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cx = this.size * 0.5;
    const cy = this.size * 0.5;
    const r = cx - 4;
    // Morro map spans X in [-90..170], Z in [-100..120]
    const toMapX = (wx: number) => ((wx + 95) / 270) * this.size;
    const toMapY = (wz: number) => ((wz + 105) / 230) * this.size;

    ctx.clearRect(0, 0, this.size, this.size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Desert parchment terrain + Pacific ocean to West
    ctx.fillStyle = '#33281d';
    ctx.fillRect(0, 0, this.size, this.size);
    const cliffX = toMapX(-55);
    ctx.fillStyle = '#112a40';
    ctx.fillRect(0, 0, cliffX, this.size);

    // Cliff edge contour line
    ctx.strokeStyle = 'rgba(200, 162, 88, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cliffX, 0);
    ctx.lineTo(cliffX, this.size);
    ctx.stroke();

    // Polvorines (visible to Peru defenders or after detonation)
    for (const m of state.polvorines) {
      if (m.detonated || state.faction === 'chile') continue;
      const mx = toMapX(m.x);
      const my = toMapY(m.z);
      ctx.fillStyle = '#e09d3d';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }

    // 3 Forts
    for (const f of state.forts) {
      const fx = toMapX(f.x);
      const fy = toMapY(f.z);
      ctx.fillStyle = f.owner === 'chile' ? '#4f8bd1' : '#cf4b57';
      ctx.strokeStyle = '#ece2cf';
      ctx.lineWidth = 1;
      ctx.fillRect(fx - 5, fy - 5, 10, 10);
      ctx.strokeRect(fx - 5, fy - 5, 10, 10);
    }

    // Soldiers (allies + nearby enemies within 75m)
    for (const s of state.soldiers) {
      const isAlly = s.faction === state.faction;
      const dist = Math.hypot(s.x - state.playerX, s.z - state.playerZ);
      if (!isAlly && dist > 85) continue;
      const sx = toMapX(s.x);
      const sy = toMapY(s.z);
      ctx.fillStyle = s.isPlayerSquad
        ? '#e7c77f'
        : isAlly
        ? '#6ea4e8'
        : '#eb5e6a';
      ctx.beginPath();
      ctx.arc(sx, sy, s.isPlayerSquad ? 2.4 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player arrow + FOV cone
    const px = toMapX(state.playerX);
    const py = toMapY(state.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((state.headingDeg * Math.PI) / 180);
    ctx.fillStyle = 'rgba(231, 199, 127, 0.20)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -26);
    ctx.lineTo(14, -26);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c8a258';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    // Brass bezel
    ctx.strokeStyle = '#c8a258';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
