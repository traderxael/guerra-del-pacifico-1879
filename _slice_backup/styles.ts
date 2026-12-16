/**
 * Estilos del HUD y las pantallas superpuestas (menú, briefing, resultados).
 * Se inyectan una sola vez como <style>.
 */
export const css = `
#hud { position: absolute; inset: 0; pointer-events: none; font-family: Georgia, 'Times New Roman', serif; }
#hud-header { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); text-align: center; color: #fff; text-shadow: 0 1px 4px #000; }
#hud-header .hud-date { font-size: 13px; letter-spacing: 3px; opacity: 0.85; text-transform: uppercase; }
#hud-header .hud-title { font-size: 24px; font-weight: bold; margin: 2px 0; }
#hud-header .hud-faction { font-size: 13px; opacity: 0.8; }
#hud-objective { position: absolute; top: 96px; left: 24px; color: #ffe9b0; text-shadow: 0 1px 4px #000; font-size: 16px; max-width: 360px; line-height:1.4; }
#hud-crosshair { position: absolute; top: 50%; left: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border: 1px solid rgba(255,255,255,0.9); border-radius: 50%; box-shadow: 0 0 3px #000; }
#hud-bottom { position: absolute; bottom: 20px; left: 24px; right: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
#hud-health { width: 220px; }
#hud-health-bar { height: 14px; background: rgba(0,0,0,0.55); border: 1px solid rgba(255,255,255,0.4); }
#hud-health-fill { height: 100%; width: 100%; background: linear-gradient(90deg,#7a1f1f,#c0392b); transition: width 0.15s; }
#hud-health-text { color: #fff; font-size: 12px; text-shadow: 0 1px 2px #000; margin-top: 2px; }
#hud-ammo { color: #fff; font-size: 30px; text-shadow: 0 1px 4px #000; text-align: right; line-height:1; }
#hud-ammo .reserve { font-size: 15px; opacity: 0.8; }
#hud-reload { position: absolute; bottom: 74px; left: 50%; transform: translateX(-50%); color: #ffe9b0; font-size: 14px; text-shadow: 0 1px 3px #000; letter-spacing:1px; }

.overlay-screen { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: #f0e6d2; background: radial-gradient(ellipse at center, rgba(24,18,10,0.82), rgba(0,0,0,0.94)); pointer-events: auto; padding: 40px; font-family: Georgia, 'Times New Roman', serif; }
.overlay-screen.hidden { display: none; }
.overlay-title { font-size: 46px; letter-spacing: 3px; margin-bottom: 6px; color: #e8d9b0; text-shadow: 0 2px 10px #000; }
.overlay-subtitle { font-size: 17px; opacity: 0.8; margin-bottom: 28px; letter-spacing:1px; }
.overlay-briefing { max-width: 660px; font-size: 16px; line-height: 1.65; margin-bottom: 28px; text-align: left; background: rgba(0,0,0,0.45); padding: 22px 26px; border-left: 3px solid #b08d57; }
.overlay-briefing .brief-meta { font-size: 13px; letter-spacing: 2px; text-transform: uppercase; color: #c9b078; margin-bottom: 12px; }
.overlay-btn { font-family: inherit; font-size: 17px; padding: 12px 34px; margin: 6px; background: #7a1f1f; color: #fff; border: 1px solid #c0392b; cursor: pointer; letter-spacing: 1px; }
.overlay-btn:hover { background: #a02525; }
.overlay-btn.secondary { background: #2c2c2c; border-color: #666; }
.overlay-btn.secondary:hover { background: #3c3c3c; }
.overlay-result-title { font-size: 40px; margin-bottom: 10px; letter-spacing:2px; }
.overlay-result-win { color: #9fd49f; }
.overlay-result-lose { color: #e08080; }
.overlay-epilogue { max-width: 660px; font-size: 15px; line-height: 1.65; margin: 16px 0 28px; opacity: 0.92; text-align:left; }
.overlay-hint { position:absolute; bottom: 18px; font-size: 12px; opacity: 0.6; letter-spacing:1px; }
`

let injected = false

export function ensureStyles(): void {
  if (injected) return
  injected = true
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
}