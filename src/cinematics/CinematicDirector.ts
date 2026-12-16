import * as THREE from 'three';
import { SubtitleCue } from '../types/game';

export interface CinematicEvent {
  atSec: number;
  triggered?: boolean;
  skipPolicy?: 'omit';
  action: () => void;
}

export interface CinematicShot {
  durationSec: number;
  posCurve: THREE.CatmullRomCurve3;
  lookCurve: THREE.CatmullRomCurve3;
  fovStart?: number;
  fovEnd?: number;
  timeScale?: number;
}

export interface CinematicSequence {
  id: string;
  dateLabel: string;
  locationLabel: string;
  shots: CinematicShot[];
  subtitles: SubtitleCue[];
  events?: CinematicEvent[];
  onComplete: () => void;
}

export class CinematicDirector {
  private overlay = document.getElementById('cinematic-overlay')!;
  private titleCard = document.getElementById('cinematic-title-card')!;
  private dateEl = document.getElementById('cinematic-date')!;
  private locEl = document.getElementById('cinematic-location')!;
  private subBox = document.getElementById('cinematic-subtitle-box')!;
  private speakerEl = document.getElementById('cinematic-speaker')!;
  private subEl = document.getElementById('cinematic-subtitle')!;
  private skipBtn = document.getElementById('btn-skip-cinematic')!;

  private active: CinematicSequence | null = null;
  private elapsed = 0;
  private totalDuration = 0;
  private setTimeScaleFn: (scale: number) => void;
  private keyListener: (e: KeyboardEvent) => void;

  constructor(setTimeScaleFn: (scale: number) => void) {
    this.setTimeScaleFn = setTimeScaleFn;
    this.skipBtn.addEventListener('click', () => this.skip());
    this.keyListener = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.skip();
      }
    };
    window.addEventListener('keydown', this.keyListener);
  }

  public isPlaying(): boolean {
    return this.active !== null;
  }

  public play(seq: CinematicSequence): void {
    document.getElementById('hud-root')?.classList.add('hidden');
    this.active = seq;
    this.elapsed = 0;
    this.totalDuration = seq.shots.reduce((acc, s) => acc + s.durationSec, 0);
    if (seq.events) {
      seq.events.forEach((ev) => {
        ev.triggered = false;
      });
    }

    this.dateEl.textContent = seq.dateLabel;
    this.locEl.textContent = seq.locationLabel;
    this.titleCard.classList.remove('hidden');
    this.subBox.classList.add('hidden');
    this.overlay.classList.remove('hidden');
  }

  public skip(): void {
    if (!this.active) return;
    const seq = this.active;
    // Trigger remaining important state events (like flag hoist) cleanly
    if (seq.events) {
      for (const ev of seq.events) {
        if (!ev.triggered && ev.skipPolicy !== 'omit') {
          ev.triggered = true;
          ev.action();
        }
      }
    }
    this.stopInternal();
    seq.onComplete();
  }

  public cancel(): void {
    if (!this.active) return;
    this.stopInternal();
  }

  private stopInternal(): void {
    this.active = null;
    this.setTimeScaleFn(1.0);
    this.overlay.classList.add('hidden');
    this.titleCard.classList.add('hidden');
    this.subBox.classList.add('hidden');
  }

  public update(rawDt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;
    const seq = this.active;
    // Advance cinematic clock in real-time (unscaled by slow-mo)
    this.elapsed += rawDt;

    // Trigger scheduled events
    if (seq.events) {
      for (const ev of seq.events) {
        if (!ev.triggered && this.elapsed >= ev.atSec) {
          ev.triggered = true;
          ev.action();
        }
      }
    }

    // Title card visible during first 4.2s
    if (this.elapsed < 4.2) {
      this.titleCard.classList.remove('hidden');
    } else {
      this.titleCard.classList.add('hidden');
    }

    // Active subtitle cue
    const cue = seq.subtitles.find((s) => this.elapsed >= s.startSec && this.elapsed <= s.endSec);
    if (cue) {
      this.speakerEl.textContent = cue.speaker;
      this.subEl.textContent = cue.text;
      this.subBox.classList.remove('hidden');
    } else {
      this.subBox.classList.add('hidden');
    }

    // Determine active shot
    let acc = 0;
    let currentShot = seq.shots[seq.shots.length - 1];
    let localT = 1.0;
    for (const shot of seq.shots) {
      if (this.elapsed <= acc + shot.durationSec) {
        currentShot = shot;
        localT = Math.max(0, Math.min(1, (this.elapsed - acc) / shot.durationSec));
        break;
      }
      acc += shot.durationSec;
    }

    // Smoothstep easing on curve parameter
    const eased = localT * localT * (3 - 2 * localT);
    const pos = currentShot.posCurve.getPoint(eased);
    const look = currentShot.lookCurve.getPoint(eased);
    camera.position.copy(pos);
    camera.lookAt(look);

    const fovStart = currentShot.fovStart ?? 48;
    const fovEnd = currentShot.fovEnd ?? 44;
    const fov = THREE.MathUtils.lerp(fovStart, fovEnd, eased);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    this.setTimeScaleFn(currentShot.timeScale ?? 1.0);

    if (this.elapsed >= this.totalDuration) {
      const doneCb = seq.onComplete;
      this.stopInternal();
      doneCb();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.keyListener);
    this.stopInternal();
  }
}
