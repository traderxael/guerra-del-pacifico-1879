import { LandHudState, NavalHudState, SquadOrder } from '../types/game';

const TELEGRAPH_LABELS: Record<number, string> = {
  [-1]: 'ATRÁS',
  0: 'ALTO',
  1: 'AVANTE 1/3',
  2: 'AVANTE 2/3',
  3: 'TODA MÁQUINA',
};

const ORDER_LABELS: Record<SquadOrder, string> = {
  follow: '[1] Seguir',
  advance: '[2] Asaltar',
  hold: '[3] Mantener',
  charge: '[4] ¡Bayoneta!',
};

export class HudController {
  private root = document.getElementById('hud-root')!;
  private dmgVig = document.getElementById('damage-vignette')!;
  private supVig = document.getElementById('suppression-vignette')!;
  private lastRenderMs = 0;

  private shouldThrottle(): boolean {
    const now = performance.now();
    if (now - this.lastRenderMs < 65) return true;
    this.lastRenderMs = now;
    return false;
  }

  public hide(): void {
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
    this.dmgVig.style.opacity = '0';
    this.supVig.style.opacity = '0';
  }

  public updateLand(s: LandHudState): void {
    if (this.shouldThrottle()) return;
    this.root.classList.remove('hidden');
    const ammoLabel =
      s.ammoState === 'loaded'
        ? 'CARTUCHO LISTO (1/1)'
        : s.ammoState === 'reloading'
        ? `RECARGANDO ${Math.round(s.reloadProgress * 100)}%`
        : 'DESCARGADO — PULSA [R]';

    const orders: SquadOrder[] = ['follow', 'advance', 'hold', 'charge'];
    this.dmgVig.style.opacity = s.health < 45 ? String((45 - s.health) / 55) : '0';
    this.supVig.style.opacity = String(Math.min(0.85, s.suppression * 0.75));

    this.root.innerHTML = `
      ${!s.isAiming && s.perspective === '1p' ? '<div class="crosshair"></div>' : ''}
      ${s.perspective === '3p' ? '<div class="crosshair"></div>' : ''}

      <div class="hud-panel compass-bar">
        <div class="compass-heading">RUMBO ${String(s.headingDeg).padStart(3, '0')}° · VISTA: ${s.perspective === '1p' ? '1.ª PERSONA' : '3.ª PERSONA'} [V]</div>
        <div class="forts-strip">
          ${s.forts
            .map(
              (f) => `
              <div class="fort-pill ${f.owner}">
                <span>${f.name}</span>
                <span style="color:var(--brass);">${f.distanceMeters}m</span>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="ticket-row">
        <div class="ticket-badge" style="border-color:${s.faction === 'chile' ? '#5c96db' : '#df5d68'};">
          ALIADOS: <strong>${s.allyTickets}</strong> · ESCUADRA: <strong>${s.squadAlive}</strong>
        </div>
        <div class="ticket-badge">
          ENEMIGOS: <strong>${s.enemyTickets}</strong>
        </div>
      </div>

      ${s.interactPrompt ? `<div class="interact-banner">${s.interactPrompt}</div>` : ''}

      <div class="hud-panel hud-bottom-left">
        <div class="meter-row">
          <div class="meter-label"><span>INTEGRIDAD</span><span>${s.health}%</span></div>
          <div class="meter-track"><div class="meter-fill hp" style="width:${s.health}%"></div></div>
        </div>
        <div class="meter-row">
          <div class="meter-label"><span>ESTAMINA · ${s.isCrouching ? 'AGACHADO' : 'DE PIE'}</span><span>${s.stamina}%</span></div>
          <div class="meter-track"><div class="meter-fill stam" style="width:${s.stamina}%"></div></div>
        </div>
        <div class="squad-orders">
          ${orders
            .map((o) => `<span class="order-chip ${s.squadOrder === o ? 'active' : ''}">${ORDER_LABELS[o]}</span>`)
            .join('')}
        </div>
      </div>

      <div class="hud-panel hud-bottom-right">
        <div class="weapon-title">${s.weaponName}</div>
        <div class="ammo-status" style="color:${s.ammoState === 'loaded' ? 'var(--brass-bright)' : '#e68c5c'};">${ammoLabel}</div>
        <div style="font-size:12px;color:var(--parchment-muted);">
          [F] Bayoneta · [H] Vendaje (${s.bandages}) · [Esc] Pausa
        </div>
      </div>
    `;
  }

  public updateNaval(s: NavalHudState): void {
    if (this.shouldThrottle()) return;
    this.root.classList.remove('hidden');
    this.dmgVig.style.opacity = s.playerShip.hull < 40 ? String((40 - s.playerShip.hull) / 55) : '0';
    this.supVig.style.opacity = '0';

    const p = s.playerShip;
    const e = s.enemyShip;
    const mainReady = p.reloadMain >= 0.99;
    const altReady = p.reloadAlt >= 0.99;

    this.root.innerHTML = `
      <div class="naval-top-bar">
        <div class="hud-panel naval-ship-card">
          <div class="meter-label"><strong style="color:var(--brass-bright);">${p.name}</strong><span>${Math.round(p.hull)}%</span></div>
          <div class="meter-track"><div class="meter-fill hp" style="width:${p.hull}%"></div></div>
          <div class="meter-label" style="margin-top:4px;"><span>Tripulación ${Math.round(p.crew)}%</span><span>Inund. ${Math.round(p.flooding)}%</span></div>
        </div>

        <div class="hud-panel naval-range-pill">
          <div>DISTANCIA: <strong>${s.distanceMeters} m</strong></div>
          <div>DEMORA: ${String(s.bearingDeg).padStart(3, '0')}°</div>
        </div>

        <div class="hud-panel naval-ship-card">
          <div class="meter-label"><strong>${e.name}</strong><span>${Math.round(e.hull)}%</span></div>
          <div class="meter-track"><div class="meter-fill hp" style="width:${e.hull}%"></div></div>
          <div class="meter-label" style="margin-top:4px;"><span>Fuego ${Math.round(e.fire)}%</span><span>Inund. ${Math.round(e.flooding)}%</span></div>
        </div>
      </div>

      ${s.statusBanner ? `<div class="naval-banner">${s.statusBanner}</div>` : ''}
      ${s.boardingReady ? '<div class="interact-banner">¡BUQUE ENEMIGO AL COSTADO! PULSA [E] AL ABORDAJE</div>' : ''}
      ${s.ramReady ? '<div class="interact-banner">PROA ALINEADA — ¡MANTÉN TODA MÁQUINA PARA ESPOLONEAR!</div>' : ''}

      <div class="hud-panel telegraph-box">
        <div class="weapon-title" style="font-size:13px;">TELÉGRAFO Y TIMÓN</div>
        <div style="font-family:var(--font-mono);font-size:12px;margin:4px 0;">
          Máquinas [W/S]: <strong style="color:var(--brass-bright);">${TELEGRAPH_LABELS[p.telegraph] ?? p.telegraph}</strong>
        </div>
        <div style="font-family:var(--font-mono);font-size:12px;margin-bottom:6px;">
          Velocidad: ${p.speedKnots.toFixed(1)} nudos · Timón: ${Math.round(p.rudderDeg)}° · Rumbo ${String(Math.round(p.headingDeg)).padStart(3, '0')}°
        </div>
        <div class="meter-row">
          <div class="meter-label"><span>INUNDACIÓN</span><span>${Math.round(p.flooding)}%</span></div>
          <div class="meter-track"><div class="meter-fill flood" style="width:${p.flooding}%"></div></div>
        </div>
        <div class="meter-row">
          <div class="meter-label"><span>INCENDIO EN CUBIERTA</span><span>${Math.round(p.fire)}%</span></div>
          <div class="meter-track"><div class="meter-fill fire" style="width:${p.fire}%"></div></div>
        </div>
      </div>

      <div class="hud-panel naval-weapons-box">
        <div class="weapon-title" style="font-size:13px;">ARTILLERÍA Y MANIOBRA</div>
        <div class="meter-row" style="margin-top:6px;">
          <div class="meter-label"><span>${p.faction === 'peru' ? 'TORRE COLES 300 LB [Clic Izq]' : 'ANDANADA LATERAL [Clic Izq]'}</span><span>${mainReady ? 'LISTA' : `${Math.round(p.reloadMain * 100)}%`}</span></div>
          <div class="meter-track"><div class="meter-fill stam" style="width:${p.reloadMain * 100}%"></div></div>
        </div>
        <div class="meter-row">
          <div class="meter-label"><span>PIEZAS SECUNDARIAS [Q]</span><span>${altReady ? 'LISTA' : `${Math.round(p.reloadAlt * 100)}%`}</span></div>
          <div class="meter-track"><div class="meter-fill stam" style="width:${p.reloadAlt * 100}%"></div></div>
        </div>
        <div style="font-size:12px;color:var(--parchment-muted);margin-top:6px;">
          [R] Control daños ${s.canDamageControl ? '(DISPONIBLE)' : p.damageControlCooldown > 0 ? `(${Math.ceil(p.damageControlCooldown)}s)` : ''} · [C] Vista (${s.cameraMode === 'bridge' ? 'Puente' : 'Táctica'})
        </div>
      </div>
    `;
  }
}
