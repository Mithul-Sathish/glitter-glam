// Bootstrap: PIXI app, scene manager, resize handling, global tickers.

import { G } from './game.js';
import { updateTweens } from './tween.js';
import { updateEffects, clearEffects, fxLayer, ambientSparkle, floatText } from './effects.js';
import { initSound, setSoundEnabled } from './sound.js';
import { save } from './save.js';
import { curtain } from './curtain.js';
import { portalInit, isPortal, portalReady, loadingStart, loadingStop, gameplayStop } from './portal.js';
import { reconcileCloudSave } from './cloudsave.js';
import { MenuScene } from './scenes/menu.js';
import { OnboardingScene } from './scenes/onboarding.js';
import { needsOnboarding } from './onboarding.js';
import { emit } from './events.js';
import { startFeatures, inviteScene } from './features.js';
import './plugins.js';
import { viralBoot } from './viral/challenge.js';

// Software GL struggles with the many overlapping vector shapes. Some
// browsers still offer it even with failIfMajorPerformanceCaveat enabled.
function preferWebGL() {
  let gl;
  try {
    gl = document.createElement('canvas').getContext('webgl', {
      stencil: true, failIfMajorPerformanceCaveat: true,
    });
    if (!gl || !gl.getContextAttributes()?.stencil) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return !info || !/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  } catch {
    return false;
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// Limit high-DPI fill cost independently of the logical UI and hit areas.
const accelerated = preferWebGL();
const pixelBudget = accelerated ? 2304000 : 1300000;
let densityLimit = accelerated ? 2 : 1.5;
function renderDensity() {
  const budget = Math.sqrt(pixelBudget / Math.max(1, innerWidth * innerHeight));
  return Math.min(window.devicePixelRatio || 1, densityLimit, Math.max(1, budget));
}
const app = new PIXI.Application({
  resizeTo: window,
  autoStart: false, // Don't redraw an empty canvas while waiting for fonts and portal data.
  forceCanvas: !accelerated,
  antialias: true,
  backgroundColor: 0xffd9ec,
  resolution: renderDensity(),
  autoDensity: true,
});
document.getElementById('game').appendChild(app.view);
app.view.style.touchAction = 'none';

// UI scale: phones stay 1:1, big screens render everything larger.
function uiScale() {
  return Math.max(1, Math.min(2, Math.min(app.screen.width, app.screen.height) / 640));
}

function applyScale() {
  const S = uiScale();
  G.S = S;
  app.stage.scale.set(S);
  G.W = app.screen.width / S;
  G.H = app.screen.height / S;
  // keep PIXI.Text crisp under the stage scale
  try {
    PIXI.Text.defaultAutoResolution = false;
    PIXI.Text.defaultResolution = app.renderer.resolution * S;
  } catch (e) { /* older pixi builds */ }
}

G.app = app;
applyScale();

const sceneLayer = new PIXI.Container();
app.stage.addChild(sceneLayer);
app.stage.addChild(fxLayer);

setSoundEnabled(save.sound !== false);
initSound();
const portalBoot = portalInit(); // loads the CrazyGames SDK on CrazyGames only

let current = null;
let switching = false;

function mount(SceneClass, params, { resizing = false } = {}) {
  // A late cloud restore can finish the tutorial during the curtain cut.
  if (SceneClass === OnboardingScene && save.onboard?.done) {
    SceneClass = MenuScene;
    params = {};
  }
  if (current) {
    // A rebuild on rotation is still the same activity. Real navigation,
    // including a replay of the same mode, ends the previous session.
    if (!resizing || current.constructor !== SceneClass) gameplayStop();
    if (current.dispose) current.dispose();
    current.root.destroy({ children: true });
    clearEffects();
    current = null;
  }
  applyScale();
  const scene = new SceneClass(params || {});
  scene.root = new PIXI.Container();
  sceneLayer.addChild(scene.root);
  scene.build(G.W, G.H);
  scene.builtW = G.W;
  scene.builtH = G.H;
  current = scene;
  G.scene = scene;
  emit('scene:mounted', { scene });
}

let transition;
G.go = (SceneClass, params) => {
  if (switching) return;
  switching = true;
  if (transition && !transition.destroyed) transition.destroy({ children: true });
  transition = curtain(app.stage, G.W, G.H, () => {
    switching = false;
    mount(SceneClass, params);
  });
};

// Start plug-in features (see src/plugins.js), then the first scene.
// Brand-new players get the first-session flow (src/scenes/onboarding.js).
let booted = false;
function startGame() {
  if (booted) return;
  booted = true;
  const sdk = portalReady();
  if (sdk) { loadingStart(); reconcileCloudSave(); }
  app.start();
  startFeatures();
  // opened from a friend's challenge / look link: her splash first (src/viral/challenge.js)
  let viral = null;
  try { viral = viralBoot() || inviteScene(); } catch (e) { console.warn('[viral] boot', e); }
  if (viral) mount(viral.scene, viral.params);
  else mount(needsOnboarding() ? OnboardingScene : MenuScene, {});
  // Give the player control before releasing any queued gameplayStart.
  const splash = document.getElementById('splash');
  if (splash) splash.classList.add('hidden');
  if (sdk) loadingStop();
}
// PIXI.Text draws with whatever font is loaded at that moment, so wait (briefly)
// for the bundled game font before building the first scene.
const fontsReady = Promise.race([
  (document.fonts && document.fonts.load)
    ? Promise.all([document.fonts.load('500 20px GameFont'), document.fonts.load('900 20px GameFont')]).catch(() => {})
    : Promise.resolve(),
  new Promise((res) => setTimeout(res, 1200)),
]);
if (isPortal()) {
  // Give the SDK (and its cloud save) up to 1.5 s, then start regardless.
  portalBoot.then(() => fontsReady).then(startGame);
  setTimeout(startGame, 1500);
  portalBoot.then((ok) => {
    // a slow SDK: reconcile now; a richer cloud save rebuilds the home screen
    if (!ok || !reconcileCloudSave()) return;
    if (current && (current instanceof MenuScene || current instanceof OnboardingScene)) G.go(MenuScene);
    setTimeout(() => floatText(G.W / 2, G.H * 0.3, 'Welcome back! Progress restored', { size: 26, fill: 0xffe08a, dur: 2400 }), 700);
  });
} else {
  fontsReady.then(startGame);
}

// Keep UI coordinates and hit targets in CSS pixels. Only drop extra retina
// pixels after sustained slow rendering, never for a single loading hitch.
let frameCount = 0, frameTime = 0, slowFrames = 0;
function monitorFrames(ms) {
  if (!current || app.renderer.resolution <= 1) return;
  if (document.hidden || switching || ms > 250) {
    frameCount = frameTime = slowFrames = 0;
    return;
  }
  frameTime += ms;
  frameCount++;
  if (ms > 26) slowFrames++;
  if (frameTime < 2200) return;
  if (slowFrames > frameCount * 0.7) {
    densityLimit = Math.max(1, app.renderer.resolution - 0.5);
    app.renderer.resolution = renderDensity();
    app.renderer.resize(innerWidth, innerHeight);
    applyScale();
  }
  frameCount = frameTime = slowFrames = 0;
}

// ---------- main loop ----------
app.ticker.add(() => {
  // Cap the step so background-tab returns don't teleport everything, but keep
  // it generous enough that slow devices stay real-time instead of slow-motion.
  monitorFrames(app.ticker.elapsedMS);
  const ms = Math.min(100, app.ticker.deltaMS);
  updateTweens(ms);
  updateEffects(ms);
  if (current) {
    if (current.ambient) ambientSparkle(G.W, G.H, ms);
    if (current.update) current.update(ms);
  }
});

// ---------- resize ----------
let resizeTimer = null;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    app.renderer.resolution = renderDensity();
    app.resize();
    applyScale();
    if (!current) return;
    if (Math.abs(G.W - current.builtW) < 4 && Math.abs(G.H - current.builtH) < 4) {
      // back to the size it was built for: undo any earlier letterboxing
      current.root.scale.set(1);
      current.root.position.set(0, 0);
      return;
    }
    // Some rounds can lay out their controls again without restarting
    // gameplay. A short non-interactive animation can still opt to scale.
    if (current.relayout?.(G.W, G.H)) {
      current.builtW = G.W;
      current.builtH = G.H;
    } else if (current.resizeMode === 'scale') {
      // Keep the running scene; letterbox-scale it into the new viewport.
      const s = Math.min(G.W / current.builtW, G.H / current.builtH);
      current.root.scale.set(s);
      current.root.x = (G.W - current.builtW * s) / 2;
      current.root.y = (G.H - current.builtH * s) / 2;
    } else {
      // Rebuild layout from scratch (menus and other stateless-ish scenes).
      const SceneClass = current.constructor;
      const params = current.params || {};
      mount(SceneClass, params, { resizing: true });
    }
  }, 150);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);

// Inside a portal iframe, arrow keys / space / wheel must never scroll the host
// page (CrazyGames QA). The DOM sheets' text boxes and buttons (share sheet,
// name entry) keep their keys and their own scrolling.
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'PageUp', 'PageDown', 'Home', 'End']);
window.addEventListener('keydown', (e) => {
  const t = e.target;
  const dom = t && (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName || '') || t.isContentEditable);
  if (!dom && SCROLL_KEYS.has(e.key)) e.preventDefault();
});
app.view.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
