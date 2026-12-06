import * as THREE from 'three';

const DURATION = 26.0;

const CHAPTERS = [
  {
    id: '01',
    start: 0.0,
    end: 5.4,
    title: '01 · WARM ARCHITECTURAL ENTRY',
    sub: 'Porcelain Marble Reflections & Recessed Tray Cove'
  },
  {
    id: '02',
    start: 5.4,
    end: 11.4,
    title: '02 · WALNUT STUDY ZONE',
    sub: 'Articulated Lamp, Open Sketchbook & Trailing Ivy'
  },
  {
    id: '03',
    start: 11.4,
    end: 17.0,
    title: '03 · ILLUMINATED BOOKCASE',
    sub: 'Amber Cubby Washes, Sage Wardrobe & Sunlit Windows'
  },
  {
    id: '04',
    start: 17.0,
    end: 21.8,
    title: '04 · OLIVE LINEN & AMBIENT GLOW',
    sub: 'Quilted Cotton Duvet, Bedside Lamps & Forest Art'
  },
  {
    id: '05',
    start: 21.8,
    end: 26.0,
    title: '05 · ARCHITECTURAL PLAN VIEW',
    sub: 'Rising Crane Cutaway Layout'
  }
];

// Choreographed cinema-grade 26.0s camera keyframes (slow ease-in-out architectural dollies & rack pans).
// Corridor remains safely inside X in [-0.54, +0.74], Z in [-1.18, +3.85], clearing fan (-0.05, 2.92, -0.55).
const KEYFRAMES = [
  // Act 1 (0 - 5.4s): Slow low glide into room along marble reflections toward cove ceiling & bed
  { t: 0.0,  pos: [-0.04, 1.06, 3.76],  target: [-0.04, 1.54, -1.65], fov: 72 },
  { t: 2.8,  pos: [ 0.04, 1.32, 2.72],  target: [-0.05, 1.56, -1.78], fov: 66 },
  { t: 5.4,  pos: [ 0.34, 1.38, 1.88],  target: [-0.88, 1.26,  0.05], fov: 55 },

  // Act 2 (5.4 - 11.4s): Graceful rack-pan & macro sweep across glowing Study Desk, sketchbook & trailing ivy
  { t: 8.4,  pos: [ 0.32, 1.32, 1.22],  target: [-1.56, 1.06,  0.88], fov: 43 },
  { t: 11.4, pos: [-0.04, 1.42, 0.32],  target: [-1.62, 1.54,  0.26], fov: 46 },

  // Act 3 (11.4 - 17.0s): Unhurried pan right across illuminated walnut bookcase, sage wardrobe & sunlit windows
  { t: 14.2, pos: [-0.50, 1.48, -0.18], target: [ 1.58, 1.44,  0.58], fov: 53 },
  { t: 17.0, pos: [-0.52, 1.44, -1.08], target: [ 1.66, 1.40, -1.46], fov: 51 },

  // Act 4 (17.0 - 21.8s): Intimate low glide across plump olive duvet, glowing lamps & forest art
  { t: 19.4, pos: [ 0.72, 1.12, -1.16], target: [-0.14, 0.88, -2.62], fov: 49 },
  { t: 21.8, pos: [-0.50, 1.44, -0.60], target: [-0.05, 0.98, -2.35], fov: 56 },

  // Act 5 (21.8 - 26.0s): Majestic rising architectural crane pullback into iconic Top-Down cutaway view
  { t: 23.2, pos: [-0.15, 2.58, 1.40],  target: [-0.04, 0.84, -1.22], fov: 60 },
  { t: 24.4, pos: [-0.06, 3.68, 2.86],  target: [-0.04, 0.72, -0.82], fov: 59 },
  { t: 26.0, pos: [-0.04, 4.48, 3.85],  target: [-0.04, 0.65, -0.58], fov: 58 }
];

function smoothstep(edge0, edge1, x) {
  const u = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return u * u * (3 - 2 * u);
}

/**
 * Compute C1 cubic Hermite slopes over time-parameterized keyframes.
 * @param {number[]} times
 * @param {number[]} values
 * @param {boolean} monotone Use Fritsch-Carlson clamping to prevent overshoot
 */
function buildSlopes(times, values, monotone = false) {
  const n = times.length;
  const slopes = new Array(n).fill(0);
  const secants = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dt = Math.max(1e-5, times[i + 1] - times[i]);
    secants[i] = (values[i + 1] - values[i]) / dt;
  }

  for (let i = 1; i < n - 1; i++) {
    const d0 = secants[i - 1];
    const d1 = secants[i];
    if (monotone) {
      if (d0 * d1 <= 0) {
        slopes[i] = 0;
      } else {
        const dt0 = times[i] - times[i - 1];
        const dt1 = times[i + 1] - times[i];
        const w1 = 2 * dt1 + dt0;
        const w2 = dt1 + 2 * dt0;
        slopes[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
      }
    } else {
      const dtSum = times[i + 1] - times[i - 1];
      slopes[i] = ((values[i + 1] - values[i - 1]) / dtSum) * 0.85;
    }
  }
  return slopes;
}

function evalHermite(times, values, slopes, t) {
  const n = times.length;
  if (t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];

  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (t >= times[i] && t <= times[i + 1]) {
      idx = i;
      break;
    }
  }

  const dt = Math.max(1e-5, times[idx + 1] - times[idx]);
  const u = (t - times[idx]) / dt;
  const u2 = u * u;
  const u3 = u2 * u;

  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  return (
    h00 * values[idx] +
    h10 * slopes[idx] * dt +
    h01 * values[idx + 1] +
    h11 * slopes[idx + 1] * dt
  );
}

/**
 * Deterministic integral of fan angular speed over [0, t] (spins smoothly between 1.2s and 23.0s).
 */
function evalFanAngle(t) {
  const tStart = 1.2;
  const tEnd = 23.0;
  const speed = 2.25;
  if (t <= tStart) return 0;

  const rampIn = 1.4;
  const rampOut = 1.4;
  const clamped = Math.min(t, tEnd);

  let angle = 0;
  if (clamped > tStart) {
    const dtIn = Math.min(clamped, tStart + rampIn) - tStart;
    const u = dtIn / rampIn;
    angle += speed * rampIn * (u * u * (1 - 0.5 * u));
  }
  if (clamped > tStart + rampIn) {
    const dtMid = Math.min(clamped, tEnd - rampOut) - (tStart + rampIn);
    if (dtMid > 0) angle += speed * dtMid;
  }
  if (clamped > tEnd - rampOut) {
    const dtOut = clamped - (tEnd - rampOut);
    const u = dtOut / rampOut;
    angle += speed * rampOut * (u - u * u * (1 - 0.5 * u));
  }
  return angle;
}

export function createFilmController({
  scene,
  camera,
  orbit,
  ceilingGroup,
  fanBlades,
  lights,
  setWalkMode,
  applyOrbitView,
  renderFrame,
  onSubtitle
}) {
  const times = KEYFRAMES.map(k => k.t);
  const px = KEYFRAMES.map(k => k.pos[0]);
  const py = KEYFRAMES.map(k => k.pos[1]);
  const pz = KEYFRAMES.map(k => k.pos[2]);
  const tx = KEYFRAMES.map(k => k.target[0]);
  const ty = KEYFRAMES.map(k => k.target[1]);
  const tz = KEYFRAMES.map(k => k.target[2]);
  const fovs = KEYFRAMES.map(k => k.fov);

  const sx = buildSlopes(times, px, false);
  const sy = buildSlopes(times, py, true);
  const sz = buildSlopes(times, pz, false);
  const stx = buildSlopes(times, tx, false);
  const sty = buildSlopes(times, ty, false);
  const stz = buildSlopes(times, tz, false);
  const sfov = buildSlopes(times, fovs, true);

  const posVec = new THREE.Vector3();
  const targetVec = new THREE.Vector3();

  let playing = false;
  let scrubbed = false;
  let currentTime = 0;
  let lastChapterId = null;

  let baselineLights = null;
  let baseFanRotY = 0;

  function captureBaseline() {
    if (!baselineLights && lights) {
      baselineLights = {};
      for (const [key, light] of Object.entries(lights)) {
        if (!light) continue;
        baselineLights[key] = {
          intensity: light.intensity,
          color: light.color ? light.color.clone() : null
        };
      }
    }
    if (fanBlades) {
      baseFanRotY = fanBlades.rotation.y;
    }
  }

  function restoreBaseline() {
    if (baselineLights && lights) {
      for (const [key, snap] of Object.entries(baselineLights)) {
        const light = lights[key];
        if (!light) continue;
        light.intensity = snap.intensity;
        if (snap.color && light.color) light.color.copy(snap.color);
      }
    }
    baselineLights = null;
  }

  function applyWarmthShift(t) {
    if (!baselineLights || !lights) return;

    const deskBoost = smoothstep(4.8, 6.4, t) * (1 - smoothstep(10.6, 12.2, t));
    const shelfBoost = smoothstep(10.8, 12.4, t) * (1 - smoothstep(16.2, 17.8, t));
    const bedGlow = smoothstep(16.4, 18.0, t) * (1 - smoothstep(21.2, 22.8, t));

    const scale = (key, mult, tintHex = null, tintAmt = 0) => {
      const l = lights[key];
      const base = baselineLights[key];
      if (!l || !base) return;
      l.intensity = base.intensity * mult;
      if (base.color && l.color) {
        l.color.copy(base.color);
        if (tintHex && tintAmt > 0) {
          l.color.lerp(new THREE.Color(tintHex), tintAmt);
        }
      }
    };

    scale('sunLight', 1 - 0.08 * deskBoost + 0.08 * shelfBoost - 0.14 * bedGlow, 0xffd7a3, 0.18 * bedGlow);
    scale('deskLampLight', 1 + 0.18 * deskBoost);
    scale('shelfLight', 1 + 0.16 * deskBoost);
    scale('bookcaseLight1', 1 + 0.18 * shelfBoost);
    scale('bookcaseLight2', 1 + 0.18 * shelfBoost);
    scale('leftBedLampLight', 1 + 0.22 * bedGlow);
    scale('rightBedLampLight', 1 + 0.22 * bedGlow);
    scale('coveFillLight', 1 + 0.08 * (1 - smoothstep(21.8, 24.5, t)));
  }

  function getChapter(t) {
    for (let i = CHAPTERS.length - 1; i >= 0; i--) {
      if (t >= CHAPTERS[i].start) return CHAPTERS[i];
    }
    return CHAPTERS[0];
  }

  function applyPoseAt(t, notify = true) {
    const clamped = Math.max(0, Math.min(DURATION, t));
    currentTime = clamped;

    posVec.set(
      evalHermite(times, px, sx, clamped),
      evalHermite(times, py, sy, clamped),
      evalHermite(times, pz, sz, clamped)
    );
    targetVec.set(
      evalHermite(times, tx, stx, clamped),
      evalHermite(times, ty, sty, clamped),
      evalHermite(times, tz, stz, clamped)
    );
    const fov = evalHermite(times, fovs, sfov, clamped);

    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.copy(posVec);
    camera.lookAt(targetVec);

    if (orbit) {
      orbit.enabled = false;
      orbit.target.copy(targetVec);
    }

    if (ceilingGroup) {
      ceilingGroup.visible = camera.position.y < 3.02;
    }

    if (fanBlades) {
      fanBlades.rotation.y = baseFanRotY + evalFanAngle(clamped);
    }

    applyWarmthShift(clamped);

    const chapter = getChapter(clamped);
    const changed = chapter.id !== lastChapterId;
    if (notify && onSubtitle) {
      onSubtitle(chapter, clamped, DURATION, changed, !playing);
      lastChapterId = chapter.id;
    }
  }

  /**
   * Deterministically position camera, ceiling cutaway, fan rotation, lighting warmth,
   * and render an HQ SSAO+Bloom frame at exact timestamp t in [0, 26.0].
   */
  function seekTo(t, options = {}) {
    captureBaseline();
    playing = false;
    scrubbed = true;

    const showHud = Boolean(options.hud);
    const cap = document.getElementById('film-caption');
    if (cap) cap.classList.toggle('hidden', !showHud);
    const playBtn = document.getElementById('btn-play-film');
    if (playBtn) {
      playBtn.classList.toggle('active', showHud);
      playBtn.classList.toggle('secondary', !showHud);
    }

    if (showHud) {
      document.body.classList.remove('film-capture');
      document.body.classList.add('film-mode');
    } else {
      document.body.classList.remove('film-mode');
      document.body.classList.add('film-capture');
    }

    applyPoseAt(t, true);
    renderFrame(true);
  }

  function start() {
    if (playing) return;
    captureBaseline();
    if (typeof setWalkMode === 'function') {
      setWalkMode(false, { skipViewReset: true });
    }
    playing = true;
    scrubbed = false;
    currentTime = 0;
    lastChapterId = null;

    document.body.classList.remove('film-capture');
    document.body.classList.add('film-mode');

    applyPoseAt(0, true);
    renderFrame(false);
  }

  function stop(options = {}) {
    const wasActive = playing || scrubbed;
    playing = false;
    scrubbed = false;
    lastChapterId = null;

    document.body.classList.remove('film-mode', 'film-capture');

    if (wasActive) {
      restoreBaseline();
      if (orbit) orbit.enabled = true;
      if (!options.skipViewReset && typeof applyOrbitView === 'function') {
        applyOrbitView(options.toTopDown ? 'top' : 'eye');
      }
    }
  }

  function update(dt) {
    if (!playing) return;
    const nextT = currentTime + dt;
    if (nextT >= DURATION) {
      applyPoseAt(DURATION, true);
      renderFrame(true);
      stop({ toTopDown: true });
      return;
    }
    applyPoseAt(nextT, true);
    renderFrame(false);
  }

  const controller = {
    duration: DURATION,
    start,
    stop,
    seekTo,
    update,
    isActive: () => playing || scrubbed,
    isSeeking: () => !playing && scrubbed,
    getCurrentTime: () => currentTime,
    get isPlaying() {
      return playing;
    }
  };

  window.__BEDROOM_FILM__ = {
    duration: DURATION,
    seekTo,
    start,
    stop,
    get isPlaying() {
      return playing;
    }
  };

  return controller;
}
