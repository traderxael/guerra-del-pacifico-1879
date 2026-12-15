import { DOSSIERS } from '../data/historicalData';
import { DIFFICULTIES, DIFFICULTY_ORDER, Difficulty } from '../core/Difficulty';
import { BattleId, BattleStats, Faction, QualityPreset } from '../types/game';

export interface MenuCallbacks {
  onStartBattle: (battle: BattleId, faction: Faction, difficulty: Difficulty) => void;
  onPreviewCinematic: (battle: BattleId, faction: Faction) => void;
  onResume: () => void;
  onReturnToMenu: () => void;
  onReplayCinematic: () => void;
  onToggleMute: () => boolean;
  onToggleQuality: () => QualityPreset;
}

const QUALITY_LABELS: Record<QualityPreset, string> = {
  low: 'Bajo',
  medium: 'Medio',
  high: 'Alto',
};

const BATTLE_TITLES: Record<BattleId, string> = {
  iquique: 'COMBATE NAVAL DE IQUIQUE',
  angamos: 'COMBATE NAVAL DE ANGAMOS',
  arica: 'ASALTO AL MORRO DE ARICA',
};

export class MenuSystem {
  private root = document.getElementById('menu-root')!;
  private selectedBattle: BattleId = 'iquique';
  private selectedFaction: Faction = 'chile';
  private selectedDifficulty: Difficulty = 'medium';
  private callbacks: MenuCallbacks;
  private isMuted = false;
  private quality: QualityPreset = 'high';

  constructor(callbacks: MenuCallbacks) {
    this.callbacks = callbacks;
  }

  private getFactionCardCopy(faction: Faction): { meta: string; desc: string } {
    if (this.selectedBattle === 'iquique') {
      return faction === 'chile'
        ? {
            meta: 'CORBETA ESMERALDA · ARTURO PRAT',
            desc: 'Maniobra un buque de madera con calderas averiadas mediante andanadas rápidas y abordaje.',
          }
        : {
            meta: 'MONITOR HUÁSCAR · MIGUEL GRAU',
            desc: 'Comanda el monitor acorazado con torre giratoria Armstrong de 300 lb y espolón de proa.',
          };
    }
    if (this.selectedBattle === 'angamos') {
      return faction === 'chile'
        ? {
            meta: 'BLINDADO COCHRANE · JUAN JOSÉ LATORRE',
            desc: 'Cierra la tenaza junto al Blanco Encalada y dispara andanadas perforantes de 250 lb.',
          }
        : {
            meta: 'MONITOR HUÁSCAR · CONTRALMIRANTE MIGUEL GRAU',
            desc: 'Enfrenta en solitario a dos blindados chilenos intentando abrirte paso frente a Punta Angamos.',
          };
    }
    return faction === 'chile'
      ? {
          meta: 'REGIMIENTOS 3.° Y 4.° DE LÍNEA · PEDRO LAGOS',
          desc: 'Escala la pendiente oriental entre polvorines minados para tomar Ciudadela, Fuerte del Este y el Morro.',
        }
      : {
          meta: 'GUARNICIÓN DE ARICA · FRANCISCO BOLOGNESI',
          desc: 'Defiende los bastiones fortificados con cañones Parrott y minas hasta quemar el último cartucho.',
        };
  }

  public showMainMenu(): void {
    const ch = this.getFactionCardCopy('chile');
    const pe = this.getFactionCardCopy('peru');

    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">SIMULADOR TÁCTICO E HISTÓRICO 3D · 1879 — 1880</div>
          <h1>GUERRA DEL PACÍFICO</h1>
          <p>Combates navales en Iquique y Angamos, y asalto de infantería en el Morro de Arica</p>
        </div>

        <div class="selection-grid">
          <div>
            <div class="section-label">1. SELECCIONAR TEATRO DE OPERACIONES</div>
            <div class="card-stack">
              <button type="button" class="choice-card ${this.selectedBattle === 'iquique' ? 'selected' : ''}" data-battle="iquique">
                <div class="choice-title">Combate Naval de Iquique</div>
                <div class="choice-meta">21 DE MAYO DE 1879 · SIMULACIÓN NAVAL 3D</div>
                <div class="choice-desc">Corbeta de madera Esmeralda frente al monitor blindado Huáscar. Torre Coles, andanadas, daño por zonas y espolón.</div>
              </button>
              <button type="button" class="choice-card ${this.selectedBattle === 'angamos' ? 'selected' : ''}" data-battle="angamos">
                <div class="choice-title">Combate Naval de Angamos</div>
                <div class="choice-meta">8 DE OCTUBRE DE 1879 · CERCO ACORAZADO 2 VS 1</div>
                <div class="choice-desc">La fragata blindada Almirante Cochrane y el Blanco Encalada acorralan al monitor Huáscar frente a Punta Angamos.</div>
              </button>
              <button type="button" class="choice-card ${this.selectedBattle === 'arica' ? 'selected' : ''}" data-battle="arica">
                <div class="choice-title">Asalto y Toma del Morro de Arica</div>
                <div class="choice-meta">7 DE JUNIO DE 1880 · TÁCTICO 1.ª / 3.ª PERSONA</div>
                <div class="choice-desc">Combate al alba bajo la camanchaca. Fusiles monotiro Comblain y Chassepot, bayoneta, polvorines y escuadra IA.</div>
              </button>
            </div>
          </div>

          <div>
            <div class="section-label">2. SELECCIONAR BANDO HISTÓRICO</div>
            <div class="card-stack">
              <button type="button" class="choice-card chile ${this.selectedFaction === 'chile' ? 'selected' : ''}" data-faction="chile">
                <div class="choice-title">República de Chile</div>
                <div class="choice-meta">${ch.meta}</div>
                <div class="choice-desc">${ch.desc}</div>
              </button>
              <button type="button" class="choice-card peru ${this.selectedFaction === 'peru' ? 'selected' : ''}" data-faction="peru">
                <div class="choice-title">República del Perú</div>
                <div class="choice-meta">${pe.meta}</div>
                <div class="choice-desc">${pe.desc}</div>
              </button>
            </div>
          </div>
        </div>

        <div class="difficulty-block">
          <div class="section-label">3. DIFICULTAD</div>
          <div class="difficulty-options">
            ${DIFFICULTY_ORDER.map(
              (d) => `
              <button type="button" class="difficulty-card ${this.selectedDifficulty === d ? 'selected' : ''}" data-difficulty="${d}">
                <span class="difficulty-name">${DIFFICULTIES[d].label}</span>
                <span class="difficulty-desc">${DIFFICULTIES[d].desc}</span>
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="menu-actions">
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn-ghost" id="btn-toggle-audio">Audio: ${this.isMuted ? 'Silenciado' : 'Activo'}</button>
            <button type="button" class="btn-ghost" id="btn-toggle-quality">Gráficos: ${QUALITY_LABELS[this.quality]}</button>
            <button type="button" class="btn-ghost" id="btn-open-gallery">Galería de Cinemáticas</button>
          </div>
          <div style="display:flex;gap:12px;">
            <button type="button" class="btn-ghost" id="btn-open-dossier">Dossier Histórico</button>
            <button type="button" class="btn-brass" id="btn-launch-direct">Iniciar Batalla</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-battle]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedBattle = (el as HTMLElement).dataset.battle as BattleId;
        this.showMainMenu();
      });
    });

    this.root.querySelectorAll('[data-faction]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedFaction = (el as HTMLElement).dataset.faction as Faction;
        this.showMainMenu();
      });
    });

    this.root.querySelectorAll('[data-difficulty]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedDifficulty = (el as HTMLElement).dataset.difficulty as Difficulty;
        this.showMainMenu();
      });
    });

    this.root.querySelector('#btn-toggle-audio')?.addEventListener('click', () => {
      this.isMuted = this.callbacks.onToggleMute();
      this.showMainMenu();
    });

    this.root.querySelector('#btn-toggle-quality')?.addEventListener('click', () => {
      this.quality = this.callbacks.onToggleQuality();
      this.showMainMenu();
    });

    this.root.querySelector('#btn-open-gallery')?.addEventListener('click', () => {
      this.showCinematicsGallery();
    });

    this.root.querySelector('#btn-open-dossier')?.addEventListener('click', () => {
      this.showDossier();
    });

    this.root.querySelector('#btn-launch-direct')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onStartBattle(this.selectedBattle, this.selectedFaction, this.selectedDifficulty);
    });
  }

  public showCinematicsGallery(): void {
    const items: { battle: BattleId; faction: Faction; title: string; subtitle: string }[] = [
      { battle: 'iquique', faction: 'chile', title: 'Iquique 1879 — Esmeralda', subtitle: '«Muchachos, la contienda es desigual…» · Arturo Prat' },
      { battle: 'iquique', faction: 'peru', title: 'Iquique 1879 — Huáscar', subtitle: 'Entrada del monitor en la bahía · Miguel Grau' },
      { battle: 'angamos', faction: 'chile', title: 'Angamos 1879 — Cochrane', subtitle: 'Cerco de los blindados chilenos · Juan José Latorre' },
      { battle: 'angamos', faction: 'peru', title: 'Angamos 1879 — Huáscar', subtitle: 'Combate solitario frente a Punta Angamos · Miguel Grau' },
      { battle: 'arica', faction: 'chile', title: 'Morro de Arica 1880 — Asalto', subtitle: 'Columnas chilenas en la camanchaca del alba · Pedro Lagos' },
      { battle: 'arica', faction: 'peru', title: 'Morro de Arica 1880 — Defensa', subtitle: '«Hasta quemar el último cartucho» · Francisco Bolognesi' },
    ];

    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">ARCHIVO CINEMATOGRÁFICO EN TIEMPO REAL 3D</div>
          <h1>GALERÍA DE CINEMÁTICAS</h1>
          <p>Reproduce cualquier secuencia histórica renderizada en vivo sobre el motor Three.js</p>
        </div>

        <div class="gallery-grid">
          ${items
            .map(
              (it) => `
            <button type="button" class="choice-card ${it.faction}" data-cin-battle="${it.battle}" data-cin-faction="${it.faction}">
              <div class="choice-title">${it.title}</div>
              <div class="choice-meta">${it.faction === 'chile' ? 'REPÚBLICA DE CHILE' : 'REPÚBLICA DEL PERÚ'}</div>
              <div class="choice-desc">${it.subtitle}</div>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="menu-actions">
          <button type="button" class="btn-ghost" id="btn-gallery-back">← Volver al Menú Principal</button>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-cin-battle]').forEach((el) => {
      el.addEventListener('click', () => {
        const b = (el as HTMLElement).dataset.cinBattle as BattleId;
        const f = (el as HTMLElement).dataset.cinFaction as Faction;
        this.hide();
        this.callbacks.onPreviewCinematic(b, f);
      });
    });

    this.root.querySelector('#btn-gallery-back')?.addEventListener('click', () => this.showMainMenu());
  }

  public showDossier(): void {
    const d = DOSSIERS[`${this.selectedBattle}_${this.selectedFaction}`];
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">DOSSIER DE CAMPAÑA · ${d.datePlace}</div>
          <h1>${d.title}</h1>
          <p>${d.commander} — ${d.unitOrShip}</p>
        </div>

        <div class="dossier-grid">
          <div class="dossier-box">
            <h3>SITUACIÓN HISTÓRICA</h3>
            <p>${d.summary}</p>
            <p style="font-size:14px;color:var(--brass);"><strong>Fuerza Opuesta:</strong> ${d.enemyCommander} (${d.enemyUnit})</p>
            <p style="font-size:14px;color:var(--parchment-muted);"><strong>Armamento:</strong> ${d.weaponSpecs}</p>
            <h3>OBJETIVOS DE COMBATE</h3>
            <ul class="dossier-list">
              ${d.objectives.map((o) => `<li>${o}</li>`).join('')}
            </ul>
          </div>

          <div class="dossier-box">
            <h3>CONTROLES Y MANDO</h3>
            <table class="controls-table">
              ${d.controls.map((c) => `<tr><td>${c.key}</td><td>${c.action}</td></tr>`).join('')}
            </table>
          </div>
        </div>

        <div class="menu-actions">
          <button type="button" class="btn-ghost" id="btn-back-menu">← Volver</button>
          <button type="button" class="btn-brass" id="btn-deploy-battle">Desplegar en Batalla</button>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back-menu')?.addEventListener('click', () => this.showMainMenu());
    this.root.querySelector('#btn-deploy-battle')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onStartBattle(this.selectedBattle, this.selectedFaction, this.selectedDifficulty);
    });
  }

  public showPause(): void {
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell" style="max-width:520px;">
        <div class="menu-header">
          <div class="overline">PAUSA TÁCTICA</div>
          <h1>ORDENES DE MANDO</h1>
        </div>
        <div class="card-stack" style="margin-bottom:18px;">
          <button type="button" class="btn-brass" id="btn-resume">Reanudar Combate</button>
          <button type="button" class="btn-ghost" id="btn-replay-cin">Repetir Cinemática Inicial</button>
          <button type="button" class="btn-ghost" id="btn-pause-audio">Audio: ${this.isMuted ? 'Silenciado' : 'Activo'}</button>
          <button type="button" class="btn-ghost" id="btn-pause-quality">Gráficos: ${QUALITY_LABELS[this.quality]}</button>
          <button type="button" class="btn-ghost" id="btn-exit-menu">Regresar al Menú Principal</button>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-resume')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onResume();
    });
    this.root.querySelector('#btn-replay-cin')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onReplayCinematic();
    });
    this.root.querySelector('#btn-pause-audio')?.addEventListener('click', () => {
      this.isMuted = this.callbacks.onToggleMute();
      this.showPause();
    });
    this.root.querySelector('#btn-pause-quality')?.addEventListener('click', () => {
      this.quality = this.callbacks.onToggleQuality();
      this.showPause();
    });
    this.root.querySelector('#btn-exit-menu')?.addEventListener('click', () => {
      this.callbacks.onReturnToMenu();
    });
  }

  public showResult(stats: BattleStats): void {
    const acc = stats.shotsFired > 0 ? Math.round((stats.hitsLanded / stats.shotsFired) * 100) : 0;
    const mins = Math.floor(stats.durationSec / 60);
    const secs = Math.floor(stats.durationSec % 60)
      .toString()
      .padStart(2, '0');

    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell" style="max-width:740px;">
        <div class="menu-header">
          <div class="overline">${BATTLE_TITLES[stats.battle]} · INFORME POST-COMBATE</div>
          <h1 style="color:${stats.victory ? 'var(--brass-bright)' : '#de7068'};">
            ${stats.victory ? 'VICTORIA HISTÓRICA' : 'DERROTA EN COMBATE'}
          </h1>
          <p>${stats.objectivesText}</p>
        </div>

        <div class="dossier-box" style="margin-bottom:16px;">
          <h3>CRÓNICA DEL DESENLACE</h3>
          <p>${stats.historicalOutcome}</p>
        </div>

        <div class="dossier-box" style="margin-bottom:18px;">
          <h3>ESTADÍSTICAS DE BATALLA</h3>
          <table class="controls-table">
            <tr><td>Bando Comandado</td><td>${stats.faction === 'chile' ? 'República de Chile' : 'República del Perú'}</td></tr>
            <tr><td>Duración del Combate</td><td>${mins}:${secs}</td></tr>
            <tr><td>Disparos / Impactos</td><td>${stats.shotsFired} disparos · ${stats.hitsLanded} impactos (${acc}% precisión)</td></tr>
            <tr><td>${stats.battle === 'arica' ? 'Enemigos Abatidos' : 'Buques Neutralizados'}</td><td>${stats.enemiesDefeated}</td></tr>
          </table>
        </div>

        <div class="menu-actions">
          <button type="button" class="btn-ghost" id="btn-res-menu">Menú Principal</button>
          <div style="display:flex;gap:12px;">
            <button type="button" class="btn-ghost" id="btn-res-swap">Cambiar Bando</button>
            <button type="button" class="btn-brass" id="btn-res-again">Combatir de Nuevo</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-res-menu')?.addEventListener('click', () => {
      this.callbacks.onReturnToMenu();
    });
    this.root.querySelector('#btn-res-swap')?.addEventListener('click', () => {
      this.selectedFaction = stats.faction === 'chile' ? 'peru' : 'chile';
      this.hide();
      this.callbacks.onStartBattle(stats.battle, this.selectedFaction, this.selectedDifficulty);
    });
    this.root.querySelector('#btn-res-again')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onStartBattle(stats.battle, stats.faction, this.selectedDifficulty);
    });
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }
}
