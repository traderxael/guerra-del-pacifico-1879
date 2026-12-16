import { DOSSIERS } from '../data/historicalData';
import { loadAimAssistEnabled } from '../data/gameplayBalance';
import {
  CAMPAIGN_CHAPTERS,
  campaignCompletion,
  loadCampaignProgress,
  markChapterVisited,
} from '../data/campaignData';
import { BattleId, BattleStats, Faction, QualityPreset } from '../types/game';

export interface MenuCallbacks {
  onStartBattle: (battle: BattleId, faction: Faction, skipIntro?: boolean) => void;
  onSetAimAssist: (enabled: boolean) => boolean;
  onPreviewCinematic: (battle: BattleId, faction: Faction) => void;
  /** Lanzar una batalla desde un capítulo de la Campaña (registra el capítulo para el progreso). */
  onCampaignBattle?: (chapterId: string, battle: BattleId, faction: Faction, skipIntro?: boolean) => void;
  /** Volver a la línea de tiempo de la Campaña desde la pantalla de resultado. */
  onOpenCampaign?: () => void;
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
  private callbacks: MenuCallbacks;
  private isMuted = false;
  private quality: QualityPreset = 'high';
  private campaignLaunchChapterId: string | null = null;
  private assistEnabled = loadAimAssistEnabled();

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

  private assistanceControl(): string {
    return `<div class="assist-control"><label for="aim-assist"><input type="checkbox" id="aim-assist" ${this.assistEnabled ? 'checked' : ''} aria-describedby="assist-hint"> Ayuda al apuntar en Arica</label><p id="assist-hint">Corrección suave al apuntar a enemigos visibles. No dispara por ti.</p><p id="assist-storage" role="status"></p></div>`;
  }

  private bindAssistance(): void {
    const input = this.root.querySelector<HTMLInputElement>('#aim-assist');
    input?.addEventListener('change', () => {
      this.assistEnabled = input.checked;
      const saved = this.callbacks.onSetAimAssist(input.checked);
      const note = this.root.querySelector('#assist-storage');
      if (note) note.textContent = saved ? '' : 'Ajuste activo en esta sesión; el navegador no permite guardarlo.';
    });
  }

  public showReady(battle: BattleId, faction: Faction, onDeploy: () => void): void {
    this.selectedBattle = battle;
    this.selectedFaction = faction;
    const land = battle === 'arica';
    const dossier = DOSSIERS[`${battle}_${faction}`];
    this.root.classList.remove('hidden');
    this.root.innerHTML = `<div class="menu-shell deployment-card"><div class="menu-header"><div class="overline">LISTO PARA DESPLEGAR · ${faction === 'chile' ? 'CHILE' : 'PERÚ'}</div><h1>${BATTLE_TITLES[battle]}</h1><p>${dossier.objectives[0]}</p></div>
      <ol class="deployment-controls">${land ? '<li><strong>W A S D + Shift</strong> · Avanza con tu escuadra y usa cobertura.</li><li><strong>Clic derecho / izquierdo · R</strong> · Apunta, dispara y recarga tu fusil monotiro.</li><li><strong>1–4 · H · F</strong> · Da órdenes, véndate o carga a la bayoneta.</li>' : '<li><strong>W / S · A / D</strong> · Telégrafo de máquinas y timón.</li><li><strong>Clic izquierdo · Q</strong> · Baterías principal y secundaria; presenta el costado para disparar.</li><li><strong>R · C</strong> · Control de daños y cambio de cámara.</li>'}</ol>
      <p class="deployment-tip">${land ? 'Tienes más resistencia y recuperas salud tras 3 s sin daño. El primer clic en el escenario activa el ratón sin disparar.' : 'Observa la recarga y evita la proa enemiga. Al desplegar tienes unos segundos de protección, hasta abrir fuego.'}</p>
      ${this.assistanceControl()}<div class="menu-actions"><button type="button" class="btn-ghost" id="btn-ready-back">Volver al menú</button><button type="button" class="btn-brass" id="btn-deploy">Entrar en combate</button></div></div>`;
    this.bindAssistance();
    this.root.querySelector('#btn-ready-back')?.addEventListener('click', () => this.callbacks.onReturnToMenu());
    this.root.querySelector('#btn-deploy')?.addEventListener('click', onDeploy);
    this.root.querySelector<HTMLElement>('#btn-deploy')?.focus();
  }

  public showMainMenu(): void {
    this.campaignLaunchChapterId = null;
    const ch = this.getFactionCardCopy('chile');
    const pe = this.getFactionCardCopy('peru');
    const campaign = campaignCompletion();

    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">SIMULADOR TÁCTICO E HISTÓRICO 3D · 1879 — 1880</div>
          <h1>GUERRA DEL PACÍFICO</h1>
          <p>Combates navales en Iquique y Angamos, y asalto de infantería en el Morro de Arica — ahora con la guerra completa, capítulo a capítulo</p>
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

        ${this.assistanceControl()}
        <div class="menu-actions">
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn-ghost" id="btn-toggle-audio">Audio: ${this.isMuted ? 'Silenciado' : 'Activo'}</button>
            <button type="button" class="btn-ghost" id="btn-toggle-quality">Gráficos: ${QUALITY_LABELS[this.quality]}</button>
            <button type="button" class="btn-ghost" id="btn-open-gallery">Galería de Cinemáticas</button>
            <button type="button" class="btn-ghost" id="btn-open-campaign">La Historia · Campaña 1879–1884 (${campaign.visited}/${campaign.total})</button>
          </div>
          <div style="display:flex;gap:12px;">
            <button type="button" class="btn-ghost" id="btn-open-dossier">Dossier Histórico</button>
            <button type="button" class="btn-brass" id="btn-launch-direct">Iniciar Batalla</button>
          </div>
        </div>
      </div>
    `;

    this.bindAssistance();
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

    this.root.querySelector('#btn-open-campaign')?.addEventListener('click', () => {
      this.showCampaignList();
    });

    this.root.querySelector('#btn-open-dossier')?.addEventListener('click', () => {
      this.showDossier();
    });

    this.root.querySelector('#btn-launch-direct')?.addEventListener('click', () => {
      this.hide();
      this.callbacks.onStartBattle(this.selectedBattle, this.selectedFaction);
    });
  }

  /** Línea de tiempo de la Campaña «La Historia 1879–1884» (inspirada en el mapa de campaña de Total War). */
  public showCampaignList(): void {
    const progress = loadCampaignProgress();
    const done = campaignCompletion();
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">MODO CAMPAÑA · LA GUERRA COMPLETA EN 10 CAPÍTULOS</div>
          <h1>LA HISTORIA · 1879–1884</h1>
          <p>Del impuesto de los diez centavos al Tratado de Lima: lee cada capítulo y juega los episodios decisivos en 3D. Progreso: ${done.visited}/${done.total} capítulos leídos · ${done.playableDone}/${done.playableTotal} batallas completadas</p>
        </div>

        <div class="card-stack">
          ${CAMPAIGN_CHAPTERS.map((c, i) => {
            const visited = progress.visited.includes(c.id);
            const battleDone = c.playableBattle ? progress.completedBattles[c.playableBattle] : undefined;
            const badge = c.playableBattle
              ? battleDone && battleDone.length > 0
                ? 'JUGABLE · COMPLETADA'
                : 'JUGABLE EN 3D'
              : 'EPISODIO NARRATIVO';
            return `
            <button type="button" class="choice-card ${visited ? 'selected' : ''}" data-chapter="${c.id}">
              <div class="choice-title">${i + 1}. ${c.title} ${visited ? '✓' : ''}</div>
              <div class="choice-meta">${c.dateLabel.toUpperCase()} · ${c.place.toUpperCase()} · ${badge}</div>
              <div class="choice-desc">${c.summary.slice(0, 190)}…</div>
            </button>`;
          }).join('')}
        </div>

        <div class="menu-actions">
          <button type="button" class="btn-ghost" id="btn-campaign-back">← Volver al Menú Principal</button>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-chapter]').forEach((el) => {
      el.addEventListener('click', () => {
        this.showCampaignChapter((el as HTMLElement).dataset.chapter!);
      });
    });
    this.root.querySelector('#btn-campaign-back')?.addEventListener('click', () => this.showMainMenu());
  }

  public showCampaignChapter(chapterId: string): void {
    const chapter = CAMPAIGN_CHAPTERS.find((c) => c.id === chapterId);
    if (!chapter) {
      this.showCampaignList();
      return;
    }
    markChapterVisited(chapter.id);
    const idx = CAMPAIGN_CHAPTERS.indexOf(chapter);
    const next = CAMPAIGN_CHAPTERS[idx + 1] as (typeof CAMPAIGN_CHAPTERS)[number] | undefined;
    this.root.classList.remove('hidden');
    this.root.innerHTML = `
      <div class="menu-shell">
        <div class="menu-header">
          <div class="overline">CAPÍTULO ${idx + 1} DE ${CAMPAIGN_CHAPTERS.length} · ${chapter.dateLabel.toUpperCase()}</div>
          <h1>${chapter.title.toUpperCase()}</h1>
          <p>${chapter.place}</p>
        </div>

        <div class="dossier-grid">
          <div class="dossier-box">
            <h3>LA HISTORIA</h3>
            <p>${chapter.summary}</p>
            ${chapter.quote ? `<p style="font-size:15px;color:var(--brass);font-style:italic;"><strong>${chapter.quote.speaker}:</strong> ${chapter.quote.text}</p>` : ''}
            <h3>DESENLACE HISTÓRICO</h3>
            <p>${chapter.historicalOutcome}</p>
          </div>
          <div class="dossier-box">
            <h3>COMANDANTES</h3>
            <table class="controls-table">
              ${chapter.commanders.map((cm) => `<tr><td>${cm.label}</td><td>${cm.detail}</td></tr>`).join('')}
            </table>
            <h3>DATOS CLAVE VERIFICADOS</h3>
            <ul class="dossier-list">
              ${chapter.keyFacts.map((f) => `<li>${f}</li>`).join('')}
            </ul>
          </div>
        </div>

        <div class="menu-actions">
          <button type="button" class="btn-ghost" id="btn-chapter-back">← Línea de tiempo</button>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            ${next ? `<button type="button" class="btn-ghost" id="btn-chapter-next">Siguiente capítulo →</button>` : ''}
            ${
              chapter.playableBattle
                ? `
            <button type="button" class="btn-ghost" id="btn-chapter-play-peru">Jugar como Perú</button>
            <button type="button" class="btn-brass" id="btn-chapter-play-chile">Jugar como Chile</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-chapter-back')?.addEventListener('click', () => this.showCampaignList());
    if (next) {
      this.root.querySelector('#btn-chapter-next')?.addEventListener('click', () => this.showCampaignChapter(next.id));
    }
    const launch = (faction: Faction) => {
      if (!chapter.playableBattle) return;
      this.selectedBattle = chapter.playableBattle;
      this.selectedFaction = faction;
      this.campaignLaunchChapterId = chapter.id;
      this.hide();
      if (this.callbacks.onCampaignBattle) {
        this.callbacks.onCampaignBattle(chapter.id, chapter.playableBattle, faction);
      } else {
        this.callbacks.onStartBattle(chapter.playableBattle, faction);
      }
    };
    this.root.querySelector('#btn-chapter-play-chile')?.addEventListener('click', () => launch('chile'));
    this.root.querySelector('#btn-chapter-play-peru')?.addEventListener('click', () => launch('peru'));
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
      this.callbacks.onStartBattle(this.selectedBattle, this.selectedFaction);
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
          <button type="button" class="btn-ghost" id="btn-replay-cin">Reiniciar batalla con introducción</button>
          <button type="button" class="btn-ghost" id="btn-pause-audio">Audio: ${this.isMuted ? 'Silenciado' : 'Activo'}</button>
          <button type="button" class="btn-ghost" id="btn-pause-quality">Gráficos: ${QUALITY_LABELS[this.quality]}</button>
          <button type="button" class="btn-ghost" id="btn-exit-menu">Regresar al Menú Principal</button>
        </div>
        ${this.assistanceControl()}
      </div>
    `;

    this.bindAssistance();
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

  public showResult(stats: BattleStats, chapterId: string | null, saved: boolean): void {
    this.campaignLaunchChapterId = chapterId;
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
            ${stats.victory ? 'VICTORIA EN COMBATE' : 'DERROTA EN COMBATE'}
          </h1>
          <p>${stats.objectivesText}</p>
          ${stats.victory ? `<p class="result-progress" role="status">${saved ? 'Victoria registrada para este bando. Puedes continuar la historia o intentar el otro lado.' : 'Victoria conseguida. El navegador no permite guardar tu progreso.'}</p>` : ''}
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
            ${this.campaignLaunchChapterId && this.callbacks.onOpenCampaign ? '<button type="button" class="btn-ghost" id="btn-res-campaign">Continuar La Historia</button>' : ''}
            <button type="button" class="btn-ghost" id="btn-res-swap">Cambiar Bando</button>
            <button type="button" class="btn-brass" id="btn-res-again">Reintentar sin introducción</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-res-menu')?.addEventListener('click', () => {
      this.callbacks.onReturnToMenu();
    });
    this.root.querySelector('#btn-res-campaign')?.addEventListener('click', () => {
      this.callbacks.onOpenCampaign?.();
    });
    this.root.querySelector('#btn-res-swap')?.addEventListener('click', () => {
      this.selectedFaction = stats.faction === 'chile' ? 'peru' : 'chile';
      this.hide();
      if (this.campaignLaunchChapterId && this.callbacks.onCampaignBattle) {
        this.callbacks.onCampaignBattle(this.campaignLaunchChapterId, stats.battle, this.selectedFaction);
      } else {
        this.callbacks.onStartBattle(stats.battle, this.selectedFaction);
      }
    });
    this.root.querySelector('#btn-res-again')?.addEventListener('click', () => {
      this.hide();
      if (this.campaignLaunchChapterId && this.callbacks.onCampaignBattle) {
        this.callbacks.onCampaignBattle(this.campaignLaunchChapterId, stats.battle, stats.faction, true);
      } else {
        this.callbacks.onStartBattle(stats.battle, stats.faction, true);
      }
    });
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }
}
