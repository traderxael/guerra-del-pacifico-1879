import { LandHudState, NavalHudState, SquadOrder } from '../types/game';
import { MinimapController } from './MinimapController';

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

const ORDERS: SquadOrder[] = ['follow', 'advance', 'hold', 'charge'];

type Refs = Record<string, HTMLElement>;

export class HudController {
  private root = document.getElementById('hud-root')!;
  private dmgVig = document.getElementById('damage-vignette')!;
  private supVig = document.getElementById('suppression-vignette')!;
  private minimap = new MinimapController();
  private lastRenderMs = 0;
  private mode: 'land' | 'naval' | null = null;
  private refs: Refs = {};

  private shouldThrottle(): boolean {
    const now = performance.now();
    if (now - this.lastRenderMs < 65) return true;
    this.lastRenderMs = now;
    return false;
  }

  public hide(): void {
    this.root.classList.add('hidden');
    this.root.classList.remove('hud-land', 'hud-naval');
    this.root.innerHTML = '';
    this.mode = null;
    this.refs = {};
    this.dmgVig.style.opacity = '0';
    this.supVig.style.opacity = '0';
  }

  private setText(ref: string, value: string): void {
    const el = this.refs[ref];
    if (el && el.textContent !== value) el.textContent = value;
  }

  private setWidth(ref: string, pct: number): void {
    const el = this.refs[ref];
    const value = `${pct}%`;
    if (el && el.style.width !== value) el.style.width = value;
  }

  private setColor(ref: string, value: string): void {
    const el = this.refs[ref];
    if (el && el.style.color !== value) el.style.color = value;
  }

  private setBorderColor(ref: string, value: string): void {
    const el = this.refs[ref];
    if (el && el.style.borderColor !== value) el.style.borderColor = value;
  }

  private setShown(ref: string, shown: boolean): void {
    const el = this.refs[ref];
    const value = shown ? '' : 'none';
    if (el && el.style.display !== value) el.style.display = value;
  }

  private setClass(ref: string, value: string): void {
    const el = this.refs[ref];
    if (el && el.className !== value) el.className = value;
  }

  private updateEventFeed(events: string[]): void {
    for (let i = 0; i < 3; i++) {
      const msg = events[i] ?? '';
      this.setShown(`ev${i}`, msg !== '');
      this.setText(`ev${i}`, msg);
    }
  }

  private build(mode: 'land' | 'naval', html: string): void {
    this.root.classList.toggle('hud-land', mode === 'land');
    this.root.classList.toggle('hud-naval', mode === 'naval');
    this.root.innerHTML = html;
    this.refs = {};
    this.root.querySelectorAll<HTMLElement>('[data-ref]').forEach((el) => {
      this.refs[el.dataset.ref as string] = el;
    });
    this.mode = mode;
  }

  public updateLand(s: LandHudState): void {
    this.root.classList.remove('hidden');

    if (this.mode !== 'land') {
      const compassTicks: string[] = [];
      const labels: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
      for (let pass = 0; pass < 3; pass++) {
        for (let deg = 0; deg < 360; deg += 15) {
          const left = pass * 720 + deg * 2;
          const label = labels[deg] ?? (deg % 45 === 0 ? '' : '·');
          compassTicks.push(
            `<span class="compass-tick${label.length > 1 || label === 'N' || label === 'S' ? ' major' : ''}" style="left:${left}px"><i></i>${label}</span>`
          );
        }
      }
      this.build(
        'land',
        `
        <div class="obj-markers">
          <div class="obj-marker" data-ref="objMarker">
            <span class="obj-arrow" data-ref="objArrow"></span>
            <span class="obj-diamond"></span>
            <span class="obj-name" data-ref="objName"></span>
            <span class="obj-dist" data-ref="objDist"></span>
          </div>
        </div>
        <div class="crosshair-wrap" data-ref="crosshair">
          <span class="ch-tick ch-t"></span><span class="ch-tick ch-b"></span>
          <span class="ch-tick ch-l"></span><span class="ch-tick ch-r"></span>
          <span class="ch-dot"></span>
        </div>
        <div class="hitmarker" data-ref="hitmarker"><span></span><span></span><span></span><span></span></div>
        <div class="hit-feedback" data-ref="hitFeedback"></div>
        <div class="damage-arrow" data-ref="damageArrow" aria-hidden="true"></div>
        <div class="mission-objective hud-panel"><div data-ref="objective" role="status" aria-live="polite"></div><div data-ref="captureStatus"></div><small data-ref="combatHelp"></small></div>
        <div class="survival-status hud-panel" data-ref="survivalStatus"></div>

        <div class="minimap-wrap" data-ref="minimapWrap">
          <canvas class="chart-canvas" data-ref="minimapCanvas"></canvas>
          <div class="minimap-label">CARTA DE ARICA · 7 JUN 1880 [M]</div>
        </div>

        <div class="event-feed">
          <div class="event-item" data-ref="ev0"></div>
          <div class="event-item" data-ref="ev1"></div>
          <div class="event-item" data-ref="ev2"></div>
        </div>

        <div class="hud-panel compass-bar">
          <div class="compass-viewport"><div class="compass-track" data-ref="compassTrack">${compassTicks.join('')}</div><div class="compass-needle"></div></div>
          <div class="compass-heading" data-ref="heading"></div>
          <div class="forts-strip">
            <div class="fort-pill" data-ref="pill0"><span data-ref="fortName0"></span><span style="color:var(--brass);" data-ref="fortDist0"></span></div>
            <div class="fort-pill" data-ref="pill1"><span data-ref="fortName1"></span><span style="color:var(--brass);" data-ref="fortDist1"></span></div>
            <div class="fort-pill" data-ref="pill2"><span data-ref="fortName2"></span><span style="color:var(--brass);" data-ref="fortDist2"></span></div>
          </div>
        </div>

        <div class="ticket-row">
          <div class="ticket-badge" data-ref="allyBadge">ALIADOS: <strong data-ref="allyTickets"></strong> · ESCUADRA: <strong data-ref="squadAlive"></strong></div>
          <div class="ticket-badge">ENEMIGOS: <strong data-ref="enemyTickets"></strong></div>
        </div>

        <div class="interact-banner" data-ref="interact"></div>

        <div class="hud-panel hud-bottom-left" data-ref="panelLeft">
          <div class="meter-row">
            <div class="meter-label"><span>INTEGRIDAD</span><span data-ref="hpValue"></span></div>
            <div class="meter-track"><div class="meter-fill hp" data-ref="hpFill"></div></div>
          </div>
          <div class="meter-row">
            <div class="meter-label"><span data-ref="stamLabel"></span><span data-ref="stamValue"></span></div>
            <div class="meter-track"><div class="meter-fill stam" data-ref="stamFill"></div></div>
          </div>
          <div class="squad-orders">
            ${ORDERS.map((o) => `<span class="order-chip" data-ref="order-${o}">${ORDER_LABELS[o]}</span>`).join('')}
          </div>
        </div>

        <div class="hud-panel hud-bottom-right">
          <div class="weapon-title" data-ref="weaponName"></div>
          <div class="ammo-status" data-ref="ammoStatus"></div>
          <div class="reload-track" data-ref="reloadTrack"><div class="reload-fill" data-ref="reloadFill"></div></div>
          <div style="font-size:12px;color:var(--parchment-muted);">
            [F] Bayoneta · [H] Vendaje (<span data-ref="bandages"></span>) · [Esc] Pausa
          </div>
        </div>
      `
      );
    }

    // Actualizaciones fluidas por frame: brújula deslizante, retícula dinámica, marcador 3D y flecha de daño
    const track = this.refs.compassTrack;
    if (track) {
      const viewW = track.parentElement?.clientWidth || 340;
      const tx = Math.round(viewW / 2 - (s.headingDeg + 360) * 2);
      const v = `translateX(${tx}px)`;
      if (track.style.transform !== v) track.style.transform = v;
    }

    const cross = this.refs.crosshair;
    if (cross) {
      const showCross = (!s.isAiming && s.perspective === '1p') || s.perspective === '3p';
      this.setShown('crosshair', showCross);
      const gap = s.isAiming ? 4 : 7 + s.speedNorm * 14 + (s.ammoState !== 'loaded' ? 2 : 0);
      cross.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    }

    const activeFort = s.forts.find((f) => f.id === s.objectiveId);
    const marker = this.refs.objMarker;
    if (marker && activeFort) {
      marker.style.left = `${activeFort.screenX}%`;
      marker.style.top = `${activeFort.screenY}%`;
      marker.style.opacity = activeFort.distanceMeters < 12 ? '0.25' : '';
      this.setClass('objMarker', `obj-marker ${activeFort.owner}${activeFort.onScreen ? ' on-screen' : ''}`);
      this.setText('objName', activeFort.name);
      this.setText('objDist', `${activeFort.distanceMeters} m`);
      const arrow = this.refs.objArrow;
      if (arrow && !activeFort.onScreen) {
        arrow.style.transform = `translate(-50%, -50%) rotate(${activeFort.offAngleDeg}deg)`;
      }
    }

    this.setShown('damageArrow', s.damageBearing !== null);
    if (s.damageBearing !== null) this.refs.damageArrow.style.transform = `translate(-50%, -50%) rotate(${s.damageBearing}rad)`;

    if (this.shouldThrottle()) return;

    const ammoLabel =
      s.ammoState === 'loaded'
        ? 'CARTUCHO LISTO (1/1)'
        : s.ammoState === 'jammed'
        ? 'ARMA TRABADA — DESPEJA CON [R]'
        : s.ammoState === 'reloading'
        ? `RECARGANDO ${Math.round(s.reloadProgress * 100)}%`
        : 'DESCARGADO — PULSA [R]';

    const healthPct = Math.round((s.health / s.maxHealth) * 100);
    this.dmgVig.style.opacity = healthPct < 45 ? String((45 - healthPct) / 55) : '0';
    this.setText('objective', s.objectiveText);
    this.setText('captureStatus', `${s.captureStatus} · OBJETIVO A ${s.objectiveDistance} m`);
    this.setText('combatHelp', `[1] Seguir · [2] Asaltar · [3] Mantener · [4] Carga | Apuntado ${s.aimAssistEnabled ? 'asistido' : 'manual'}`);
    this.setText('hitFeedback', s.hitFeedback === 'kill' ? 'BAJA CONFIRMADA' : 'IMPACTO');
    this.setShown('hitFeedback', s.hitFeedback !== '');
    this.setClass('hitFeedback', `hit-feedback ${s.hitFeedback}`);
    this.setClass('hitmarker', `hitmarker${s.hitFeedback ? ' show' : ''}${s.hitFeedback === 'kill' ? ' kill' : ''}`);
    const survival = s.respawnRemaining > 0 ? `REAPARECES EN ${Math.ceil(s.respawnRemaining)} s` :
      s.protectionRemaining > 0 ? `DESPLIEGUE PROTEGIDO · ${Math.ceil(s.protectionRemaining)} s` :
      s.health < s.maxHealth && s.health > 0 ? s.recoveryDelay > 0 ? `BUSCA COBERTURA · RECUPERACIÓN EN ${Math.ceil(s.recoveryDelay)} s` : 'RECUPERANDO SALUD' : '';
    this.setText('survivalStatus', survival);
    this.setShown('survivalStatus', survival !== '');
    this.supVig.style.opacity = String(Math.min(0.85, s.suppression * 0.75));

    this.setShown('minimapWrap', s.minimapVisible);
    if (s.minimapVisible && this.refs.minimapCanvas) {
      this.minimap.drawLand(this.refs.minimapCanvas as HTMLCanvasElement, s);
    }
    this.updateEventFeed(s.eventFeed);

    this.setText(
      'heading',
      `RUMBO ${String(s.headingDeg).padStart(3, '0')}° · VISTA: ${s.perspective === '1p' ? '1.ª PERSONA' : '3.ª PERSONA'} [V]`
    );

    for (let i = 0; i < 3; i++) {
      const f = s.forts[i];
      if (!f) continue;
      this.setClass(`pill${i}`, `fort-pill ${f.owner}${f.id === s.objectiveId ? ' current-objective' : ''}`);
      this.setText(`fortName${i}`, f.name);
      this.setText(`fortDist${i}`, `${f.distanceMeters}m`);
    }

    this.setBorderColor('allyBadge', s.faction === 'chile' ? '#5c96db' : '#df5d68');
    this.setText('allyTickets', String(s.allyTickets));
    this.setText('squadAlive', String(s.squadAlive));
    this.setText('enemyTickets', String(s.enemyTickets));

    this.setShown('interact', s.interactPrompt !== '');
    this.setText('interact', s.interactPrompt);

    this.setText('hpValue', `${healthPct}% · ${s.health}/${s.maxHealth}`);
    this.setWidth('hpFill', healthPct);
    const hpFill = this.refs.hpFill;
    if (hpFill) {
      const bucket = healthPct > 50 ? 'ok' : healthPct > 25 ? 'warn' : 'crit';
      if (hpFill.dataset.bucket !== bucket) {
        hpFill.dataset.bucket = bucket;
        hpFill.style.background =
          bucket === 'ok'
            ? 'linear-gradient(90deg,#4d8f57,#7fb069)'
            : bucket === 'warn'
            ? 'linear-gradient(90deg,#b07c2a,#e0a83e)'
            : 'linear-gradient(90deg,#a02c26,#d65a4a)';
      }
    }
    this.refs.panelLeft?.classList.toggle('critical', healthPct <= 25 && s.health > 0);
    this.setText('stamLabel', `ESTAMINA · ${s.isSprinting ? 'ESPRINTANDO' : s.isCrouching ? 'AGACHADO' : 'DE PIE'}`);
    this.setText('stamValue', `${s.stamina}%`);
    this.setWidth('stamFill', s.stamina);

    for (const o of ORDERS) {
      this.setClass(`order-${o}`, s.squadOrder === o ? 'order-chip active' : 'order-chip');
    }

    this.setText('weaponName', s.weaponName);
    this.setText('ammoStatus', ammoLabel);
    this.setColor(
      'ammoStatus',
      s.ammoState === 'loaded' ? 'var(--brass-bright)' : s.ammoState === 'jammed' ? '#e05d4f' : '#e68c5c'
    );
    this.setShown('reloadTrack', s.ammoState === 'reloading');
    this.setWidth('reloadFill', s.reloadProgress * 100);
    this.setText('bandages', String(s.bandages));
  }

  public updateNaval(s: NavalHudState): void {
    if (this.shouldThrottle()) return;
    this.root.classList.remove('hidden');

    if (this.mode !== 'naval') {
      this.build(
        'naval',
        `
        <div class="minimap-wrap" data-ref="minimapWrap">
          <canvas data-ref="minimapCanvas"></canvas>
          <div class="minimap-label">CARTA NÁUTICA [M]</div>
        </div>

        <div class="event-feed">
          <div class="event-item" data-ref="ev0"></div>
          <div class="event-item" data-ref="ev1"></div>
          <div class="event-item" data-ref="ev2"></div>
        </div>

        <div class="naval-top-bar">
          <div class="hud-panel naval-ship-card">
            <div class="meter-label"><strong style="color:var(--brass-bright);" data-ref="pName"></strong><span data-ref="pHull"></span></div>
            <div class="meter-track"><div class="meter-fill hp" data-ref="pHullFill"></div></div>
            <div class="meter-label" style="margin-top:4px;"><span data-ref="pCrew"></span><span data-ref="pFlood"></span></div>
          </div>

          <div class="hud-panel naval-range-pill">
            <div>DISTANCIA: <strong data-ref="distance"></strong></div>
            <div data-ref="bearing"></div>
          </div>

          <div class="hud-panel naval-ship-card">
            <div class="meter-label"><strong data-ref="eName"></strong><span data-ref="eHull"></span></div>
            <div class="meter-track"><div class="meter-fill hp" data-ref="eHullFill"></div></div>
            <div class="meter-label" style="margin-top:4px;"><span data-ref="eFire"></span><span data-ref="eFlood"></span></div>
          </div>
        </div>

        <div class="naval-banner" data-ref="banner"></div>
        <div class="interact-banner" data-ref="boarding"></div>
        <div class="interact-banner" data-ref="ram"></div>

        <div class="hud-panel telegraph-box">
          <div class="weapon-title" style="font-size:13px;">TELÉGRAFO Y TIMÓN</div>
          <div style="font-family:var(--font-mono);font-size:12px;margin:4px 0;">
            Máquinas [W/S]: <strong style="color:var(--brass-bright);" data-ref="telegraph"></strong>
          </div>
          <div style="font-family:var(--font-mono);font-size:12px;margin-bottom:6px;" data-ref="speed"></div>
          <div class="meter-row">
            <div class="meter-label"><span>INUNDACIÓN</span><span data-ref="pFloodValue"></span></div>
            <div class="meter-track"><div class="meter-fill flood" data-ref="pFloodFill"></div></div>
          </div>
          <div class="meter-row">
            <div class="meter-label"><span>INCENDIO EN CUBIERTA</span><span data-ref="pFireValue"></span></div>
            <div class="meter-track"><div class="meter-fill fire" data-ref="pFireFill"></div></div>
          </div>
        </div>

        <div class="hud-panel naval-weapons-box">
          <div class="weapon-title" style="font-size:13px;">ARTILLERÍA Y MANIOBRA</div>
          <div class="meter-row" style="margin-top:6px;">
            <div class="meter-label"><span data-ref="mainLabel"></span><span data-ref="mainValue"></span></div>
            <div class="meter-track"><div class="meter-fill stam" data-ref="mainFill"></div></div>
          </div>
          <div class="meter-row">
            <div class="meter-label"><span>PIEZAS SECUNDARIAS [Q]</span><span data-ref="altValue"></span></div>
            <div class="meter-track"><div class="meter-fill stam" data-ref="altFill"></div></div>
          </div>
          <div style="font-size:12px;color:var(--parchment-muted);margin-top:6px;" data-ref="footer"></div>
        </div>
      `
      );
    }

    const p = s.playerShip;
    const e = s.enemyShip;
    const mainReady = p.reloadMain >= 0.99;
    const altReady = p.reloadAlt >= 0.99;

    this.dmgVig.style.opacity = p.hull < 40 ? String((40 - p.hull) / 55) : '0';
    this.supVig.style.opacity = '0';

    this.setShown('minimapWrap', s.minimapVisible);
    if (s.minimapVisible && this.refs.minimapCanvas) {
      this.minimap.drawNaval(this.refs.minimapCanvas as HTMLCanvasElement, s);
    }
    this.updateEventFeed(s.eventFeed);

    this.setText('pName', p.name);
    this.setText('pHull', `${Math.round(p.hull)}%`);
    this.setWidth('pHullFill', p.hull);
    this.setText('pCrew', `Tripulación ${Math.round(p.crew)}%`);
    this.setText('pFlood', `Inund. ${Math.round(p.flooding)}%`);

    this.setText('distance', `${s.distanceMeters} m`);
    this.setText('bearing', `DEMORA: ${String(s.bearingDeg).padStart(3, '0')}°`);

    this.setText('eName', e.name);
    this.setText('eHull', `${Math.round(e.hull)}%`);
    this.setWidth('eHullFill', e.hull);
    this.setText('eFire', `Fuego ${Math.round(e.fire)}%`);
    this.setText('eFlood', `Inund. ${Math.round(e.flooding)}%`);

    this.setShown('banner', s.statusBanner !== '');
    this.setText('banner', s.statusBanner);
    this.setShown('boarding', s.boardingReady);
    this.setText('boarding', '¡BUQUE ENEMIGO AL COSTADO! PULSA [E] AL ABORDAJE');
    this.setShown('ram', s.ramReady);
    this.setText('ram', 'PROA ALINEADA — ¡MANTÉN TODA MÁQUINA PARA ESPOLONEAR!');

    this.setText('telegraph', TELEGRAPH_LABELS[p.telegraph] ?? String(p.telegraph));
    this.setText(
      'speed',
      `Velocidad: ${p.speedKnots.toFixed(1)} nudos · Timón: ${Math.round(p.rudderDeg)}° · Rumbo ${String(Math.round(p.headingDeg)).padStart(3, '0')}°`
    );
    this.setText('pFloodValue', `${Math.round(p.flooding)}%`);
    this.setWidth('pFloodFill', p.flooding);
    this.setText('pFireValue', `${Math.round(p.fire)}%`);
    this.setWidth('pFireFill', p.fire);

    this.setText(
      'mainLabel',
      p.faction === 'peru'
        ? 'TORRE COLES 300 LB [Clic Izq]'
        : s.battle === 'angamos'
        ? 'CASAMATA 250 LB [Clic Izq]'
        : 'ANDANADA LATERAL [Clic Izq]'
    );
    this.setText('mainValue', mainReady ? 'LISTA' : `${Math.round(p.reloadMain * 100)}%`);
    this.setWidth('mainFill', p.reloadMain * 100);
    this.setText('altValue', altReady ? 'LISTA' : `${Math.round(p.reloadAlt * 100)}%`);
    this.setWidth('altFill', p.reloadAlt * 100);

    const damageControl = s.canDamageControl
      ? '(DISPONIBLE)'
      : p.damageControlCooldown > 0
      ? `(${Math.ceil(p.damageControlCooldown)}s)`
      : '';
    this.setText(
      'footer',
      `[R] Control daños ${damageControl} · [C] Vista (${s.cameraMode === 'bridge' ? 'Puente' : 'Táctica'})`
    );
  }
}
