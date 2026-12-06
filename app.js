import * as THREE from 'three';
import { initRenderer, createTextures, createMaterials, setupLighting } from './textures.js';
import { createHelpers } from './helpers.js';
import { buildRoomAndBed } from './room-bed.js';
import { buildDeskAndProps } from './desk-props.js';
import { createFilmController } from './film.js';

// ------------------------------------------------------------
// 1. Modular Scene Initialization
// ------------------------------------------------------------
const canvas = document.getElementById('scene');
const {
  renderer,
  scene,
  camera,
  orbit,
  hqComposer,
  renderFrame,
  setSize,
  VIEW_EYE,
  VIEW_TOP,
  VIEW_DESK
} = initRenderer(canvas);

const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
const tex = createTextures(maxAniso);
const mats = createMaterials(tex);
const { lights, setLightingPreset } = setupLighting(scene, renderer);

const colliders = [];
const interactables = [];
const helpers = createHelpers(scene, colliders);

const { ceilingGroup, fanBlades } = buildRoomAndBed({
  scene,
  tex,
  mats,
  helpers,
  colliders,
  interactables
});

buildDeskAndProps({
  scene,
  tex,
  mats,
  helpers,
  colliders,
  interactables
});

// Snapshot initial lamp intensities so toggling lamps respects LookDev tuning
const baseLampIntensity = {
  leftBed: lights.leftBedLampLight?.intensity ?? 1.85,
  rightBed: lights.rightBedLampLight?.intensity ?? 1.85,
  deskLamp: lights.deskLampLight?.intensity ?? 1.9
};

function findInteractableForObject(obj) {
  let cur = obj;
  while (cur) {
    const match = interactables.find(i => i.mesh === cur);
    if (match) return match;
    cur = cur.parent;
  }
  return null;
}

// ------------------------------------------------------------
// 2. HUD, View Presets, Walk Mode & Cinematic Film Controller
// ------------------------------------------------------------
let walkMode = false;
let fanSpin = false;
const player = {
  pos: new THREE.Vector3(0.0, 1.56, 2.3),
  velY: 0,
  yaw: 0,
  pitch: -0.05,
  onGround: true,
  sitting: false,
  savedPos: new THREE.Vector3()
};
const keys = {};
let isLocked = false;
let isDragging = false;
let dirtyFrames = 2;
let hqRendered = false;

const crosshair = document.getElementById('crosshair');
const interactPrompt = document.getElementById('interact-prompt');
const interactLabel = document.getElementById('interact-label');
const modeIndicator = document.getElementById('mode-indicator');
const controlsHint = document.getElementById('controls-hint');
const btnToggleCam = document.getElementById('btn-toggle-cam');
const btnPlayFilm = document.getElementById('btn-play-film');
const btnStopFilm = document.getElementById('btn-stop-film');
const btnToggleLetterbox = document.getElementById('btn-toggle-letterbox');
const customizer = document.getElementById('customizer');
const touchPad = document.getElementById('touch-walk-pad');

const filmCaption = document.getElementById('film-caption');
const filmMeta = filmCaption?.querySelector('.film-meta');
const filmChapterTitle = document.getElementById('film-chapter-title');
const filmChapterSub = document.getElementById('film-chapter-sub');
const filmTimecode = document.getElementById('film-timecode');
const filmProgressFill = document.getElementById('film-progress-fill');
let swapTimer = null;

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec + 0.001));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function updateFilmHud(chapter, t, duration, chapterChanged, immediate = false) {
  if (filmTimecode) filmTimecode.textContent = `${formatClock(t)} / ${formatClock(duration)}`;
  if (filmProgressFill) {
    const pct = Math.max(0, Math.min(100, (t / duration) * 100));
    filmProgressFill.style.width = `${pct.toFixed(2)}%`;
  }
  if (chapterChanged && filmMeta && !immediate) {
    clearTimeout(swapTimer);
    filmMeta.classList.add('chapter-swap');
    swapTimer = setTimeout(() => {
      if (filmChapterTitle) filmChapterTitle.textContent = chapter.title;
      if (filmChapterSub) filmChapterSub.textContent = chapter.sub;
      filmMeta.classList.remove('chapter-swap');
    }, 180);
  } else {
    clearTimeout(swapTimer);
    filmMeta?.classList.remove('chapter-swap');
    if (filmChapterTitle) filmChapterTitle.textContent = chapter.title;
    if (filmChapterSub) filmChapterSub.textContent = chapter.sub;
  }
}

const viewButtons = ['btn-view-eye', 'btn-view-top', 'btn-view-desk'];
function setActiveViewBtn(activeId) {
  viewButtons.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle('active', id === activeId);
    el.classList.toggle('secondary', id !== activeId);
  });
}

function applyOrbitView(v, label, btnId) {
  if (film?.isActive()) {
    film.stop({ skipViewReset: true });
  }
  if (walkMode) {
    setWalkMode(false, { skipViewReset: true });
  }
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  camera.position.copy(v.pos);
  orbit.enabled = true;
  orbit.target.copy(v.target);
  orbit.update();
  modeIndicator.textContent = label;
  setActiveViewBtn(btnId);
  dirtyFrames = 10;
  hqRendered = false;
}

const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

function setWalkMode(enable, options = {}) {
  if (enable && film?.isActive()) {
    film.stop({ skipViewReset: true });
  }
  walkMode = enable;
  player.sitting = false;
  if (walkMode) {
    orbit.enabled = false;
    camera.fov = 62;
    camera.updateProjectionMatrix();
    crosshair.classList.remove('hidden');
    if (isTouchDevice || window.innerWidth <= 768) touchPad?.classList.remove('hidden');
    modeIndicator.textContent = '🚶 First-Person Walk Mode';
    btnToggleCam.textContent = '👁️ Exit Walk (V)';
    btnToggleCam.classList.add('active');
    btnToggleCam.classList.remove('secondary');
    setActiveViewBtn('');
    controlsHint.innerHTML = '<span><b>WASD</b> Walk</span><span><b>Space</b> Jump</span><span><b>E / Click</b> Interact</span><span><b>V</b> Exit</span><span><b>F</b> Film</span>';
    if (!isTouchDevice && window.innerWidth > 720) {
      try {
        const p = canvas.requestPointerLock?.();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }
  } else {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    orbit.enabled = true;
    touchPad?.classList.add('hidden');
    btnToggleCam.textContent = '🚶 Walk (V)';
    btnToggleCam.classList.remove('active');
    btnToggleCam.classList.add('secondary');
    crosshair.classList.add('hidden');
    interactPrompt.classList.add('hidden');
    controlsHint.innerHTML = '<span><b>Drag</b> Orbit</span><span><b>Scroll</b> Zoom</span><span><b>Click</b> Fan / Lamps</span><span><b>V</b> Walk</span><span><b>F</b> Film</span>';
    if (!options.skipViewReset) {
      applyOrbitView(VIEW_EYE, '👁️ Eye-Level View (Photo 2)', 'btn-view-eye');
    }
  }
  dirtyFrames = 12;
  hqRendered = false;
}

const film = createFilmController({
  scene,
  camera,
  orbit,
  ceilingGroup,
  fanBlades,
  lights,
  setWalkMode,
  applyOrbitView: (finalView) => {
    filmCaption?.classList.add('hidden');
    btnPlayFilm?.classList.remove('active');
    btnPlayFilm?.classList.add('secondary');
    if (finalView === 'top' || camera.position.y > 4.0) {
      applyOrbitView(VIEW_TOP, '🦅 Top-Down View (Photo 1)', 'btn-view-top');
    } else {
      applyOrbitView(VIEW_EYE, '👁️ Eye-Level View (Photo 2)', 'btn-view-eye');
    }
  },
  renderFrame,
  onSubtitle: (chapter, t, duration, changed, immediate) => {
    updateFilmHud(chapter, t, duration, changed, immediate);
  }
});

function startFilmMode() {
  toggleCustomizer(false);
  filmCaption?.classList.remove('hidden');
  btnPlayFilm?.classList.add('active');
  btnPlayFilm?.classList.remove('secondary');
  setActiveViewBtn('');
  film.start();
}

function stopFilmMode() {
  film.stop();
  filmCaption?.classList.add('hidden');
  btnPlayFilm?.classList.remove('active');
  btnPlayFilm?.classList.add('secondary');
}

// Intercept natural film completion to sync UI buttons cleanly
const origFilmUpdate = film.update.bind(film);
film.update = (dt) => {
  const wasPlaying = film.isPlaying;
  origFilmUpdate(dt);
  if (wasPlaying && !film.isPlaying) {
    filmCaption?.classList.add('hidden');
    btnPlayFilm?.classList.remove('active');
    btnPlayFilm?.classList.add('secondary');
    applyOrbitView(VIEW_TOP, '🦅 Top-Down View (Photo 1)', 'btn-view-top');
    dirtyFrames = 2;
    hqRendered = false;
  }
};

orbit.addEventListener('change', () => {
  if (!film.isActive()) {
    dirtyFrames = Math.max(dirtyFrames, 6);
    hqRendered = false;
  }
});

document.getElementById('btn-view-eye').addEventListener('click', () => applyOrbitView(VIEW_EYE, '👁️ Eye-Level View (Photo 2)', 'btn-view-eye'));
document.getElementById('btn-view-top').addEventListener('click', () => applyOrbitView(VIEW_TOP, '🦅 Top-Down View (Photo 1)', 'btn-view-top'));
document.getElementById('btn-view-desk').addEventListener('click', () => applyOrbitView(VIEW_DESK, '🖥️ Study Desk Close-Up', 'btn-view-desk'));
btnToggleCam.addEventListener('click', () => setWalkMode(!walkMode));
btnPlayFilm?.addEventListener('click', () => (film.isPlaying ? stopFilmMode() : startFilmMode()));
btnStopFilm?.addEventListener('click', () => stopFilmMode());
btnToggleLetterbox?.addEventListener('click', () => {
  const on = filmCaption?.classList.toggle('letterbox-on');
  btnToggleLetterbox.classList.toggle('active', !!on);
});

function toggleCustomizer(forceState) {
  const show = forceState !== undefined ? forceState : customizer.classList.contains('collapsed');
  if (show) {
    customizer.classList.remove('collapsed');
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  } else {
    customizer.classList.add('collapsed');
  }
}
document.getElementById('btn-open-customizer').addEventListener('click', () => toggleCustomizer(true));
document.getElementById('btn-close-customizer').addEventListener('click', () => toggleCustomizer(false));

document.addEventListener('pointerlockchange', () => {
  isLocked = document.pointerLockElement === canvas;
});

// ------------------------------------------------------------
// 3. Interactions & Keyboard / Touch Controls
// ------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(0, 0);
let hoveredItem = null;

function syncFanChips(isOn) {
  const row = document.querySelector('.chip-row[data-group="fan"]');
  if (!row) return;
  row.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', (c.dataset.val === 'on') === isOn);
  });
}

function interactWith(item) {
  if (!item || film.isActive()) return;
  hqRendered = false;
  if (item.type === 'fan') {
    fanSpin = !fanSpin;
    syncFanChips(fanSpin);
    dirtyFrames = 8;
  } else if (item.type === 'bedLamp') {
    item.state = !item.state;
    const isLeft = item.data?.key === 'left';
    const targetLight = isLeft ? lights.leftBedLampLight : lights.rightBedLampLight;
    const onLevel = isLeft ? baseLampIntensity.leftBed : baseLampIntensity.rightBed;
    if (targetLight) targetLight.intensity = item.state ? onLevel : 0;
    dirtyFrames = 8;
  } else if (item.type === 'deskLamp') {
    item.state = !item.state;
    if (lights.deskLampLight) lights.deskLampLight.intensity = item.state ? baseLampIntensity.deskLamp : 0;
    if (item.data?.bulbMat) {
      if (item.data.baseBulbEmissive === undefined) item.data.baseBulbEmissive = item.data.bulbMat.emissiveIntensity;
      item.data.bulbMat.emissiveIntensity = item.state ? item.data.baseBulbEmissive : 0;
    }
    if (item.data?.innerShadeMat) {
      if (item.data.baseInnerEmissive === undefined) item.data.baseInnerEmissive = item.data.innerShadeMat.emissiveIntensity;
      item.data.innerShadeMat.emissiveIntensity = item.state ? item.data.baseInnerEmissive : 0;
    }
    if (item.data?.halo) item.data.halo.visible = item.state;
    dirtyFrames = 8;
  } else if (item.type === 'sit') {
    if (!walkMode) setWalkMode(true);
    player.savedPos.copy(player.pos);
    player.pos.copy(item.data.pos);
    player.yaw = item.data.yaw;
    player.pitch = -0.05;
    player.sitting = true;
    dirtyFrames = 8;
  }
}

canvas.addEventListener('mousedown', (e) => {
  if (film.isActive()) return;
  if (walkMode) {
    if (!isLocked && customizer.classList.contains('collapsed')) {
      if (e.button === 0) isDragging = true;
    } else if (isLocked && e.button === 0) {
      if (player.sitting) {
        player.sitting = false;
        player.pos.copy(player.savedPos);
      } else {
        interactWith(hoveredItem);
      }
    }
  } else if (e.button === 0) {
    const rect = canvas.getBoundingClientRect();
    pointerNDC.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(interactables.map(i => i.mesh), true);
    if (hits.length > 0) interactWith(findInteractableForObject(hits[0].object));
  }
});
window.addEventListener('mouseup', () => { isDragging = false; });

window.addEventListener('mousemove', (e) => {
  if (!walkMode || film.isActive() || (!isLocked && !isDragging)) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  keys[e.code] = true;

  if (e.code === 'KeyF') {
    if (film.isPlaying) stopFilmMode();
    else startFilmMode();
    return;
  }
  if (e.code === 'Escape' && film.isActive()) {
    stopFilmMode();
    return;
  }
  if (film.isActive()) return;

  if (e.code === 'KeyV') setWalkMode(!walkMode);
  if (e.code === 'KeyC') toggleCustomizer();
  if (e.code === 'KeyE' && walkMode) {
    if (player.sitting) {
      player.sitting = false;
      player.pos.copy(player.savedPos);
    } else {
      interactWith(hoveredItem);
    }
  }
  if (e.code === 'Space' && walkMode && player.onGround && !player.sitting) {
    player.velY = 4.8;
    player.onGround = false;
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// Mobile Touch D-Pad + Touch Look in Walk Mode
touchPad?.querySelectorAll('.pad-btn').forEach(btn => {
  const code = btn.dataset.key;
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (code === 'Space' && walkMode && player.onGround && !player.sitting) {
      player.velY = 4.8;
      player.onGround = false;
    } else {
      keys[code] = true;
    }
  }, { passive: false });
  btn.addEventListener('touchend', (e) => { e.preventDefault(); keys[code] = false; }, { passive: false });
  btn.addEventListener('touchcancel', () => { keys[code] = false; });
});

let lastTouch = null;
canvas.addEventListener('touchstart', (e) => {
  if (walkMode && !film.isActive() && e.touches.length === 1) {
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  if (walkMode && !film.isActive() && e.touches.length === 1 && lastTouch) {
    const dx = e.touches[0].clientX - lastTouch.x;
    const dy = e.touches[0].clientY - lastTouch.y;
    player.yaw -= dx * 0.004;
    player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - dy * 0.004));
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });
canvas.addEventListener('touchend', () => { lastTouch = null; });

function bindChipGroup(groupName, handler) {
  const row = document.querySelector(`.chip-row[data-group="${groupName}"]`);
  if (!row) return;
  row.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    row.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    handler(btn.dataset.val);
  });
}

bindChipGroup('fan', (val) => {
  fanSpin = (val === 'on');
  dirtyFrames = 6;
  hqRendered = false;
});

bindChipGroup('lighting', (val) => {
  setLightingPreset(val);
  if (lights.leftBedLampLight && lights.leftBedLampLight.intensity > 0) {
    baseLampIntensity.leftBed = lights.leftBedLampLight.intensity;
  }
  if (lights.rightBedLampLight && lights.rightBedLampLight.intensity > 0) {
    baseLampIntensity.rightBed = lights.rightBedLampLight.intensity;
  }
  if (lights.deskLampLight && lights.deskLampLight.intensity > 0) {
    baseLampIntensity.deskLamp = lights.deskLampLight.intensity;
  }
  interactables.forEach(item => {
    if (item.type === 'bedLamp' && !item.state) {
      const l = item.data?.key === 'left' ? lights.leftBedLampLight : lights.rightBedLampLight;
      if (l) l.intensity = 0;
    } else if (item.type === 'deskLamp' && !item.state && lights.deskLampLight) {
      lights.deskLampLight.intensity = 0;
    }
  });
  renderer.shadowMap.needsUpdate = true;
  dirtyFrames = 8;
  hqRendered = false;
});

// ------------------------------------------------------------
// 4. Collision & Smart Progressive Render Loop (60fps / Zero Idle Burn)
// ------------------------------------------------------------
function collides(x, z, r = 0.28) {
  for (const c of colliders) {
    if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
  }
  return false;
}

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (film.isPlaying) {
    film.update(dt);
    return;
  }

  if (film.isSeeking()) {
    return;
  }

  if (ceilingGroup) {
    ceilingGroup.visible = camera.position.y < 3.02;
  }

  if (fanSpin && fanBlades && (!ceilingGroup || ceilingGroup.visible)) {
    fanBlades.rotation.y += dt * 3.2;
    dirtyFrames = Math.max(dirtyFrames, 1);
  }

  if (walkMode) {
    if (!player.sitting) {
      const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
      const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
      const move = new THREE.Vector3();
      if (keys['KeyW'] || keys['ArrowUp']) move.add(forward);
      if (keys['KeyS'] || keys['ArrowDown']) move.sub(forward);
      if (keys['KeyD'] || keys['ArrowRight']) move.add(right);
      if (keys['KeyA'] || keys['ArrowLeft']) move.sub(right);
      if (move.lengthSq() > 0) {
        move.normalize();
        const speed = (keys['ShiftLeft'] || keys['ShiftRight']) ? 4.8 : 2.8;
        const nx = player.pos.x + move.x * speed * dt;
        const nz = player.pos.z + move.z * speed * dt;
        if (!collides(nx, player.pos.z)) player.pos.x = nx;
        if (!collides(player.pos.x, nz)) player.pos.z = nz;
      }
      player.velY -= 14 * dt;
      player.pos.y += player.velY * dt;
      if (player.pos.y <= 1.56) {
        player.pos.y = 1.56;
        player.velY = 0;
        player.onGround = true;
      }
    }
    camera.position.copy(player.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;

    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = raycaster.intersectObjects(interactables.map(i => i.mesh), true);
    hoveredItem = (hits.length > 0 && hits[0].distance < 3.0)
      ? findInteractableForObject(hits[0].object)
      : null;

    if (player.sitting) {
      crosshair.classList.add('active');
      interactPrompt.classList.remove('hidden');
      interactLabel.textContent = 'Stand Up';
    } else if (hoveredItem) {
      crosshair.classList.add('active');
      interactPrompt.classList.remove('hidden');
      interactLabel.textContent = hoveredItem.label;
    } else {
      crosshair.classList.remove('active');
      interactPrompt.classList.add('hidden');
    }
    renderFrame(false);
  } else {
    const moved = orbit.update();
    if (moved || dirtyFrames > 0) {
      if (dirtyFrames > 0) dirtyFrames--;
      hqRendered = false;
      renderFrame(false);
    } else if (!hqRendered) {
      hqRendered = true;
      renderFrame(true);
    }
  }
}

window.addEventListener('resize', () => {
  if (typeof setSize === 'function') {
    setSize(window.innerWidth, window.innerHeight);
  } else {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    hqComposer?.setSize(window.innerWidth, window.innerHeight);
  }
  if (film.isSeeking()) {
    film.seekTo(film.getCurrentTime());
  } else {
    dirtyFrames = 6;
    hqRendered = false;
  }
});

requestAnimationFrame(animate);
