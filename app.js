import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ------------------------------------------------------------
// 1. Renderer, Progressive HQ Composer (SSAO + Bloom) & Camera Presets
// ------------------------------------------------------------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x161915);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.24;

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.06, 80);
const VIEW_EYE = { pos: new THREE.Vector3(-0.04, 1.44, 3.65), target: new THREE.Vector3(-0.04, 1.40, -1.65), fov: 74 };
const VIEW_TOP = { pos: new THREE.Vector3(-0.04, 4.48, 3.85), target: new THREE.Vector3(-0.04, 0.65, -0.58), fov: 58 };
const VIEW_DESK = { pos: new THREE.Vector3(0.32, 1.38, 1.12), target: new THREE.Vector3(-1.62, 1.05, 0.90), fov: 44 };

camera.position.copy(VIEW_EYE.pos);

const orbit = new OrbitControls(camera, canvas);
orbit.target.copy(VIEW_EYE.target);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.minDistance = 0.9;
orbit.maxDistance = 12;
orbit.maxPolarAngle = Math.PI * 0.49;
orbit.update();

// Progressive HQ Composer: renders SSAO + subtle Bloom ONLY once camera settles (0% drag lag!)
const hqComposer = new EffectComposer(renderer);
hqComposer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
hqComposer.addPass(new RenderPass(scene, camera));
const ssaoPass = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
ssaoPass.kernelRadius = 0.30;
ssaoPass.minDistance = 0.001;
ssaoPass.maxDistance = 0.085;
hqComposer.addPass(ssaoPass);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.16,
  0.55,
  0.96
);
hqComposer.addPass(bloomPass);
hqComposer.addPass(new OutputPass());

const MAX_ANISO = Math.min(16, renderer.capabilities.getMaxAnisotropy());

// ------------------------------------------------------------
// 2. Photorealistic Baked Lightmaps, Plaster, Fabric & Wood Textures
// ------------------------------------------------------------
function makeTex(w, h, drawFn, isColor = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = MAX_ANISO;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 2048x2048 Translucent Cream Marble + Dark Green Border Inlay (Layered over real Reflector!)
const floorMarbleTex = makeTex(2048, 2048, (ctx, w, h) => {
  ctx.fillStyle = '#ddd6c9';
  ctx.fillRect(0, 0, w, h);

  // Organic multi-layer mineral veins
  for (let i = 0; i < 95; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(155, 142, 122, 0.28)' : 'rgba(255, 252, 245, 0.36)';
    ctx.lineWidth = 1.2 + Math.random() * 3.8;
    ctx.beginPath();
    let x = Math.random() * w, y = Math.random() * h;
    ctx.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      x += (Math.random() - 0.35) * 240;
      y += (Math.random() - 0.35) * 240;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Subtle tile grout grid
  ctx.strokeStyle = 'rgba(130, 120, 106, 0.42)';
  ctx.lineWidth = 3;
  const cols = 6, rows = 10;
  for (let c = 1; c < cols; c++) {
    const x = (c / cols) * w;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y = (r / rows) * h;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  // Dark green marble border inlay (Floor X:-1.9..+1.9, Z:-3.4..+3.9)
  const xL = ((-1.46 + 1.9) / 3.8) * w;
  const xR = ((1.22 + 1.9) / 3.8) * w;
  const yB = ((-2.84 + 3.4) / 7.3) * h;
  const yF = ((3.15 + 3.4) / 7.3) * h;
  const bw = (0.15 / 3.8) * w;
  const bh = (0.15 / 7.3) * h;

  ctx.fillStyle = '#18241d';
  ctx.fillRect(xL, yB, xR - xL, bh);
  ctx.fillRect(xL, yF - bh, xR - xL, bh);
  ctx.fillRect(xL, yB, bw, yF - yB);
  ctx.fillRect(xR - bw, yB, bw, yF - yB);

  ctx.save();
  ctx.beginPath();
  ctx.rect(xL, yB, xR - xL, bh);
  ctx.rect(xL, yF - bh, xR - xL, bh);
  ctx.rect(xL, yB, bw, yF - yB);
  ctx.rect(xR - bw, yB, bw, yF - yB);
  ctx.clip();
  ctx.strokeStyle = 'rgba(215, 226, 215, 0.34)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 80; i++) {
    ctx.beginPath();
    const vx = Math.random() * w, vy = Math.random() * h;
    ctx.moveTo(vx, vy);
    ctx.lineTo(vx + (Math.random() - 0.5) * 140, vy + (Math.random() - 0.5) * 140);
    ctx.stroke();
  }
  ctx.restore();
});

// Baked Architectural Lightmap + Plaster Texture for Left Wall (IES cones + shelf LEDs + corner AO!)
const leftWallBakedTex = makeTex(1024, 512, (ctx, w, h) => {
  ctx.fillStyle = '#d7cfc2';
  ctx.fillRect(0, 0, w, h);

  // Corner & floor/ceiling AO shadow gradient
  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0.0, '#b5ad9f');
  vert.addColorStop(0.15, '#ddd5c8');
  vert.addColorStop(0.85, '#d6cebf');
  vert.addColorStop(1.0, '#a89f92');
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);

  // Subtle plaster micro-grain
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 8;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // IES Warm Downlight Cones on upper wall (Z = -1.8, +0.1, +2.0 mapped onto 7.3m span)
  const mapZ = (z) => ((z + 3.4) / 7.3) * w;
  [-1.8, 0.1, 2.0].forEach(zPos => {
    const cx = mapZ(zPos);
    const g = ctx.createRadialGradient(cx, 25, 10, cx, 110, 175);
    g.addColorStop(0, 'rgba(255, 232, 195, 0.72)');
    g.addColorStop(0.5, 'rgba(255, 215, 160, 0.25)');
    g.addColorStop(1, 'rgba(255, 210, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 180, 0, 360, 290);
  });

  // Warm shelf LED wash + desk lamp glow pool around Z = +0.86 (mapZ(0.86))
  const sx = mapZ(0.86);
  [170, 245, 340].forEach((sy, idx) => {
    const g = ctx.createRadialGradient(sx, sy, 15, sx, sy + 20, 145);
    g.addColorStop(0, idx === 2 ? 'rgba(255, 222, 165, 0.65)' : 'rgba(255, 212, 140, 0.52)');
    g.addColorStop(1, 'rgba(255, 200, 120, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - 160, sy - 110, 320, 240);
  });
});

// Baked Sage-Green Accent Wall Texture (Warm bedside lamp pools + corner AO + top downlight)
const backWallBakedTex = makeTex(1024, 1024, (ctx, w, h) => {
  ctx.fillStyle = '#5a6847';
  ctx.fillRect(0, 0, w, h);

  // Soft vignette / corner AO
  const rad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.18, w * 0.5, h * 0.5, w * 0.78);
  rad.addColorStop(0, 'rgba(115, 130, 92, 0.35)');
  rad.addColorStop(0.65, 'rgba(90, 104, 71, 0)');
  rad.addColorStop(1, 'rgba(32, 38, 24, 0.52)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Plaster grain
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 9;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // Warm golden pools behind Left & Right Bedside Lamps
  [0.19, 0.79].forEach(xp => {
    const gx = xp * w, gy = 0.72 * h;
    const lg = ctx.createRadialGradient(gx, gy, 18, gx, gy, 240);
    lg.addColorStop(0, 'rgba(255, 222, 150, 0.65)');
    lg.addColorStop(0.45, 'rgba(255, 195, 110, 0.26)');
    lg.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = lg;
    ctx.fillRect(gx - 250, gy - 250, 500, 500);
  });

  // Top center downlight cone above misty forest painting
  const cg = ctx.createRadialGradient(w * 0.5, 20, 10, w * 0.5, 150, 260);
  cg.addColorStop(0, 'rgba(255, 232, 185, 0.45)');
  cg.addColorStop(1, 'rgba(255, 215, 150, 0)');
  ctx.fillStyle = cg;
  ctx.fillRect(w * 0.2, 0, w * 0.6, 420);
});

// Recessed Ceiling Tray Baked Warm Cove Gradient
const trayCeilingTex = makeTex(512, 1024, (ctx, w, h) => {
  ctx.fillStyle = '#d4cbbd';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.12, w * 0.5, h * 0.5, w * 0.75);
  g.addColorStop(0, '#c8beb0');
  g.addColorStop(0.65, '#dfd2be');
  g.addColorStop(1, '#ffe4b8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
});

// Rich Dark Chocolate Walnut Texture + Matching Bump Map
const walnutColorTex = makeTex(1024, 1024, (ctx, w, h) => {
  ctx.fillStyle = '#53351f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 180; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(28, 16, 8, 0.30)' : 'rgba(112, 74, 44, 0.22)';
    ctx.lineWidth = 1.5 + Math.random() * 2.8;
    const y = Math.random() * h;
    ctx.beginPath(); ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.35, y + (Math.random() - 0.5) * 14, w * 0.7, y + (Math.random() - 0.5) * 14, w, y);
    ctx.stroke();
  }
});
walnutColorTex.wrapS = walnutColorTex.wrapT = THREE.RepeatWrapping;

const walnutBumpTex = makeTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 120; i++) {
    ctx.strokeStyle = i % 2 === 0 ? '#555555' : '#999999';
    ctx.lineWidth = 1.5;
    const y = Math.random() * h;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + (Math.random() - 0.5) * 6); ctx.stroke();
  }
}, false);
walnutBumpTex.wrapS = walnutBumpTex.wrapT = THREE.RepeatWrapping;

// Baked Illuminated Bookcase Back Panel (Rich warm amber LED top-down wash per shelf tier!)
const bookcaseBackTex = makeTex(512, 1024, (ctx, w, h) => {
  ctx.fillStyle = '#472d1a';
  ctx.fillRect(0, 0, w, h);
  // 4 Shelf Tiers (bottom to top) with warm amber under-shelf glow washes
  [0.06, 0.30, 0.54, 0.78].forEach(ty => {
    const sy = ty * h;
    const lg = ctx.createLinearGradient(0, sy, 0, sy + h * 0.22);
    lg.addColorStop(0.0, 'rgba(255, 206, 128, 0.78)');
    lg.addColorStop(0.35, 'rgba(225, 148, 65, 0.38)');
    lg.addColorStop(1.0, 'rgba(42, 24, 12, 0.32)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, sy, w, h * 0.22);
  });
});

// Linen Fabric Bump + Duvet Quilted Texture
const linenBumpTex = makeTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? '#6e6e6e' : '#929292';
    ctx.fillRect(0, y, w, 1.5);
  }
  for (let x = 0; x < w; x += 3) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 1.2, h);
  }
}, false);
linenBumpTex.wrapS = linenBumpTex.wrapT = THREE.RepeatWrapping;
linenBumpTex.repeat.set(6, 6);

// Ribbed Jute Rug Color & Bump
const juteColorTex = makeTex(512, 512, (ctx, w, h) => {
  ctx.fillStyle = '#9c7850';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 7) {
    ctx.fillStyle = x % 14 === 0 ? 'rgba(54,35,18,0.28)' : 'rgba(225,192,148,0.22)';
    ctx.fillRect(x, 0, 3.5, h);
  }
  for (let y = 0; y < h; y += 10) {
    ctx.fillStyle = 'rgba(48,32,16,0.16)';
    ctx.fillRect(0, y, w, 2);
  }
});
const juteBumpTex = makeTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? '#404040' : '#c0c0c0';
    ctx.fillRect(x, 0, 2, h);
  }
}, false);

// Waxy Leaf Vein Texture
const leafVeinTex = makeTex(128, 256, (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#2d561b');
  g.addColorStop(0.5, '#4c822e');
  g.addColorStop(1, '#2d561b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#6ba342';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(w / 2, h); ctx.lineTo(w / 2, 8); ctx.stroke();
  ctx.lineWidth = 1.5;
  for (let y = 30; y < h - 20; y += 26) {
    ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.lineTo(12, y - 24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.lineTo(w - 12, y - 24); ctx.stroke();
  }
});

// Painterly Misty Pine Forest Painting
const forestArtTex = makeTex(512, 600, (ctx, w, h) => {
  const sky = ctx.createRadialGradient(w * 0.5, h * 0.34, 20, w * 0.5, h * 0.45, w * 0.85);
  sky.addColorStop(0.0, '#f3f5ed');
  sky.addColorStop(0.55, '#ccd5c1');
  sky.addColorStop(1.0, '#8d9b80');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  function drawFeatheredPine(cx, baseY, height, width, color) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, baseY - height); ctx.lineTo(cx, baseY); ctx.stroke();
    const layers = 16;
    for (let i = 1; i <= layers; i++) {
      const t = i / layers;
      const ly = baseY - height * (1 - t * 0.88);
      const span = width * t * (0.75 + ((i * 7) % 3) * 0.14);
      ctx.beginPath();
      ctx.moveTo(cx, ly - 10);
      ctx.lineTo(cx - span, ly + 8);
      ctx.lineTo(cx, ly + 3);
      ctx.lineTo(cx + span, ly + 8);
      ctx.closePath();
      ctx.fill();
    }
  }

  for (let i = 0; i < 12; i++) {
    drawFeatheredPine(28 + i * 42, h * 0.72, 165 + (i % 3) * 45, 24, 'rgba(65, 78, 56, 0.38)');
  }
  const mist = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.82);
  mist.addColorStop(0, 'rgba(235, 240, 228, 0)');
  mist.addColorStop(0.5, 'rgba(235, 240, 228, 0.68)');
  mist.addColorStop(1, 'rgba(55, 68, 45, 0.3)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, h * 0.42, w, h * 0.4);

  [24, 68, 114, 162, 348, 398, 446, 488].forEach((tx, idx) => {
    drawFeatheredPine(tx, h * 0.92, 235 + (idx % 3) * 55, 34, idx % 2 === 0 ? '#182114' : '#26321e');
  });

  ctx.fillStyle = '#1b2416';
  ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.quadraticCurveTo(w * 0.35, h * 0.85, w * 0.55, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, h * 0.76); ctx.quadraticCurveTo(w * 0.65, h * 0.85, w * 0.48, h); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();

  const pathG = ctx.createLinearGradient(0, h * 0.72, 0, h);
  pathG.addColorStop(0, 'rgba(240, 244, 225, 0.85)');
  pathG.addColorStop(1, '#82946b');
  ctx.strokeStyle = pathG;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(w * 0.54, h * 0.72);
  ctx.bezierCurveTo(w * 0.44, h * 0.82, w * 0.66, h * 0.90, w * 0.48, h);
  ctx.stroke();
});

// Detailed Leather/Cloth Book Spine + Gold Bands
const bookSpineTex = makeTex(128, 256, (ctx, w, h) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 0, 14, h);
  ctx.fillRect(w - 14, 0, 14, h);
  // Gold embossed spine bands
  ctx.fillStyle = '#c8a65a';
  ctx.fillRect(10, 32, w - 20, 8);
  ctx.fillRect(10, 48, w - 20, 4);
  ctx.fillRect(10, h - 42, w - 20, 8);
  ctx.fillRect(18, 92, w - 36, 46);
});

const pinboardTex = makeTex(512, 320, (ctx, w, h) => {
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d4cdc0';
  ctx.lineWidth = 2;
  for (let c = 1; c < 7; c++) { ctx.beginPath(); ctx.moveTo((c / 7) * w, 24); ctx.lineTo((c / 7) * w, h - 20); ctx.stroke(); }
  for (let r = 1; r < 6; r++) { ctx.beginPath(); ctx.moveTo(20, (r / 6) * h); ctx.lineTo(w - 20, (r / 6) * h); ctx.stroke(); }
  ctx.fillStyle = '#d6dec6'; ctx.fillRect(42, 68, 54, 42);
  ctx.fillStyle = '#ede0bc'; ctx.fillRect(195, 118, 56, 40);
  ctx.fillStyle = '#dbe4d0'; ctx.fillRect(340, 68, 58, 42);
});

const openBookTex = makeTex(512, 384, (ctx, w, h) => {
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#cfc6b0';
  ctx.fillRect(w / 2 - 4, 0, 8, h);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2;
  for (let y = 38; y < h - 30; y += 20) {
    ctx.beginPath(); ctx.moveTo(28, y); ctx.lineTo(w / 2 - 22, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2 + 22, y); ctx.lineTo(w - 28, y); ctx.stroke();
  }
});

const shadowTex = makeTex(128, 128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
  g.addColorStop(0, 'rgba(12, 14, 10, 0.52)');
  g.addColorStop(0.65, 'rgba(12, 14, 10, 0.18)');
  g.addColorStop(1, 'rgba(12, 14, 10, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
});

const glowSpriteTex = makeTex(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 222, 145, 0.85)');
  g.addColorStop(0.45, 'rgba(255, 180, 80, 0.24)');
  g.addColorStop(1, 'rgba(255, 175, 65, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
});

function addGlowHalo(x, y, z, scale = 0.55, color = 0xffc66e, opacity = 0.55) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSpriteTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  sp.position.set(x, y, z);
  sp.scale.set(scale, scale, 1);
  scene.add(sp);
  return sp;
}

function addShadow(x, z, w, d, op = 0.76) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: op, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.004, z);
  scene.add(m);
}

// ------------------------------------------------------------
// 3. Physical Materials (Sheen Cloth, Bump Walnut, Waxy Leaves)
// ------------------------------------------------------------
// Semi-transparent marble floor over real-time Reflector mirror!
const floorReflector = new Reflector(new THREE.PlaneGeometry(3.8, 7.3), {
  clipBias: 0.003,
  textureWidth: 512,
  textureHeight: 512,
  color: 0xb8b2a6
});
floorReflector.rotation.x = -Math.PI / 2;
floorReflector.position.set(0, 0.0, 0.25);
scene.add(floorReflector);

const floorOverlayMat = new THREE.MeshStandardMaterial({
  map: floorMarbleTex,
  transparent: true,
  opacity: 0.78, // Lets 22% crisp planar mirror reflections shine through the marble!
  depthWrite: true, // Writes depth cleanly for SSAOPass contact occlusion
  roughness: 0.14,
  metalness: 0.04
});

const lampShadeTex = makeTex(256, 256, (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#c8b496');
  g.addColorStop(0.25, '#ffe7be');
  g.addColorStop(0.55, '#fff9eb');
  g.addColorStop(0.85, '#ffe0ad');
  g.addColorStop(1.0, '#c2ad8e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = 'rgba(120, 95, 65, 0.08)';
    ctx.fillRect(0, y, w, 1);
  }
});

const leftWallMat = new THREE.MeshStandardMaterial({ map: leftWallBakedTex, roughness: 0.92 });
const rightWallMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c4, roughness: 0.92 });
const backWallMat = new THREE.MeshStandardMaterial({ map: backWallBakedTex, roughness: 0.92 });
const doorSageMat = new THREE.MeshStandardMaterial({ color: 0x627050, roughness: 0.65 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xded7cb, roughness: 0.92 });
const trayCeilingMat = new THREE.MeshStandardMaterial({ map: trayCeilingTex, roughness: 0.85 });
const medallionMat = new THREE.MeshStandardMaterial({ color: 0x6e784b, roughness: 0.78 });
const darkMarbleSkirtMat = new THREE.MeshStandardMaterial({ color: 0x16211a, roughness: 0.22 });
const walnutMat = new THREE.MeshStandardMaterial({
  map: walnutColorTex, bumpMap: walnutBumpTex, bumpScale: 0.012, roughness: 0.42
});
const bookcaseBackMat = new THREE.MeshStandardMaterial({
  map: bookcaseBackTex, bumpMap: walnutBumpTex, bumpScale: 0.01, roughness: 0.55
});
const blackMetalMat = new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.32, metalness: 0.75 });
const brushedSteelMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.24, metalness: 0.88 });
const whiteSheetMat = new THREE.MeshPhysicalMaterial({
  color: 0xefeae1, bumpMap: linenBumpTex, bumpScale: 0.008, roughness: 0.92, sheen: 0.5, sheenRoughness: 0.8
});
const oliveDuvetMat = new THREE.MeshPhysicalMaterial({
  color: 0x617044, bumpMap: linenBumpTex, bumpScale: 0.012, roughness: 0.9, sheen: 0.7, sheenColor: new THREE.Color(0x9aae7a), sheenRoughness: 0.75
});
const sagePillowMat = new THREE.MeshPhysicalMaterial({
  color: 0x55643c, bumpMap: linenBumpTex, bumpScale: 0.01, roughness: 0.9, sheen: 0.65
});
const curtainMat = new THREE.MeshPhysicalMaterial({
  color: 0xe6dfd3, roughness: 0.92, transparent: true, opacity: 0.88, sheen: 0.6, side: THREE.DoubleSide
});
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdbeeff, transparent: true, opacity: 0.22, roughness: 0.05 });
const coveLedMat = new THREE.MeshStandardMaterial({ color: 0xffe6b3, emissive: 0xffba5c, emissiveIntensity: 3.4 });
const lampShadeMat = new THREE.MeshStandardMaterial({
  map: lampShadeTex, emissiveMap: lampShadeTex, emissive: 0xffc66e, emissiveIntensity: 1.65, roughness: 0.8, side: THREE.DoubleSide
});

// ------------------------------------------------------------
// 4. Moody Warm-vs-Shadow Architectural Lighting
// ------------------------------------------------------------
const hemiLight = new THREE.HemisphereLight(0xf6ead6, 0x3b3830, 0.30);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffe4bc, 1.65);
sunLight.position.set(5.5, 4.2, 0.5);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 16;
sunLight.shadow.camera.left = -4.5;
sunLight.shadow.camera.right = 4.5;
sunLight.shadow.camera.top = 4.5;
sunLight.shadow.camera.bottom = -4.5;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const centerFillLight = new THREE.PointLight(0xffd7a0, 1.05, 8.5, 1.45);
centerFillLight.position.set(-0.04, 2.78, -0.3);
scene.add(centerFillLight);

const leftBedLampLight = new THREE.PointLight(0xffbe66, 1.85, 3.6, 1.6);
leftBedLampLight.position.set(-1.14, 0.90, -3.02);
scene.add(leftBedLampLight);

const rightBedLampLight = new THREE.PointLight(0xffbe66, 1.85, 3.6, 1.6);
rightBedLampLight.position.set(1.04, 0.90, -3.02);
scene.add(rightBedLampLight);

const deskLampLight = new THREE.PointLight(0xffc878, 1.9, 3.2, 1.6);
deskLampLight.position.set(-1.50, 1.15, 1.28);
scene.add(deskLampLight);

const shelfLight = new THREE.PointLight(0xffbe64, 1.45, 3.4, 1.6);
shelfLight.position.set(-1.42, 1.88, 0.86);
scene.add(shelfLight);

const bookcaseLight1 = new THREE.PointLight(0xffb452, 1.7, 3.4, 1.5);
bookcaseLight1.position.set(1.36, 1.75, -0.80);
scene.add(bookcaseLight1);

const bookcaseLight2 = new THREE.PointLight(0xffb452, 1.7, 3.4, 1.5);
bookcaseLight2.position.set(1.36, 1.75, 1.00);
scene.add(bookcaseLight2);

// ------------------------------------------------------------
// 5. Sculpted Geometry Helpers (Curved Leaves, Cloth Folds, Pleated Curtains)
// ------------------------------------------------------------
const colliders = [];
const interactables = [];

function box(w, h, d, x, y, z, mat, cast = true, recv = true, solid = false, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = recv;
  parent.add(m);
  if (solid) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}

function rbox(w, h, d, r, x, y, z, mat, cast = true, recv = true, solid = false) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = recv;
  scene.add(m);
  if (solid) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return m;
}

function cyl(rt, rb, h, x, y, z, mat, cast = true, recv = true, seg = 24, openEnded = false, parent = scene) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg, 1, openEnded), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = recv;
  parent.add(m);
  return m;
}

function buildSoftPillow(w, h, d, x, y, z, mat) {
  const geo = new THREE.BoxGeometry(w, h, d, 10, 10, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const nx = vx / (w / 2), ny = vy / (h / 2);
    const edge = Math.max(0.22, (1 - 0.38 * nx * nx) * (1 - 0.38 * ny * ny));
    const puff = 1 + 0.36 * (1 - nx * nx) * (1 - ny * ny);
    const crease = 0.008 * Math.sin(nx * 5) * (1 - ny * ny);
    pos.setXYZ(i, vx * (1 - 0.05 * ny * ny), vy * (1 - 0.05 * nx * nx), vz * edge * puff + crease);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// 3D Curved Waxy Botanical Leaf Geometry (Arch droop + V-fold midrib!)
function makeCurvedLeafGeo() {
  const geo = new THREE.PlaneGeometry(0.075, 0.22, 4, 8);
  geo.translate(0, 0.11, 0); // Pivot at stem base
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / 0.22; // 0 at base -> 1 at tip
    const taper = Math.sin(Math.pow(t, 0.65) * Math.PI);
    const nx = x * taper * 1.25;
    const droop = -0.055 * t * t;
    const midribV = Math.abs(nx) * 0.25; // Natural V fold along center vein
    pos.setXYZ(i, nx, y - 0.025 * t * t, droop + midribV);
  }
  geo.computeVertexNormals();
  return geo;
}
const curvedLeafGeo = makeCurvedLeafGeo();
const waxyLeafMat1 = new THREE.MeshStandardMaterial({ map: leafVeinTex, roughness: 0.32, metalness: 0.04, side: THREE.DoubleSide });
const waxyLeafMat2 = new THREE.MeshStandardMaterial({ map: leafVeinTex, color: 0xbde0a0, roughness: 0.35, metalness: 0.04, side: THREE.DoubleSide });

function buildPlant(x, y, z, potMat, potR, potH, count = 18, scale = 1.0) {
  cyl(potR, potR * 0.78, potH, x, y + potH / 2, z, potMat, true, true);
  cyl(potR * 0.9, potR * 0.9, 0.01, x, y + potH - 0.008, z, new THREE.MeshStandardMaterial({ color: 0x241910 }), false, true);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 5) * 0.45;
    const tier = i % 4;
    const leaf = new THREE.Mesh(curvedLeafGeo, i % 2 === 0 ? waxyLeafMat1 : waxyLeafMat2);
    leaf.scale.setScalar(scale * (0.78 + (i % 3) * 0.2));
    leaf.position.set(x + Math.cos(a) * potR * (0.18 + tier * 0.14), y + potH + (0.01 + tier * 0.04) * scale, z + Math.sin(a) * potR * (0.18 + tier * 0.14));
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = -a + Math.PI / 2;
    leaf.rotation.x = 0.22 + tier * 0.26;
    leaf.castShadow = true;
    scene.add(leaf);
  }
}

// Continuous Wavy Pleated Sheer Curtain Geometry (Replaces cylinders!)
function buildPleatedCurtain(x, zStart, widthZ, heightY) {
  const geo = new THREE.PlaneGeometry(widthZ, heightY, 28, 2);
  geo.rotateY(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const wave = Math.sin((z / widthZ) * Math.PI * 12) * 0.028;
    pos.setX(i, pos.getX(i) + wave);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, curtainMat);
  m.position.set(x, heightY / 2 + 0.02, zStart + widthZ / 2);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
}

// ------------------------------------------------------------
// 6. Room Architecture (Marble Floor over Reflector, Baked Walls, Exposed Grid Windows)
// ------------------------------------------------------------
// Veined Marble Floor Overlay above Reflector
const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 7.3), floorOverlayMat);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.set(0, 0.002, 0.25);
floorMesh.receiveShadow = true;
scene.add(floorMesh);

// Back Sage-Green Accent Wall (Z = -3.4) with Baked Lamp Pools & AO
box(3.96, 3.28, 0.16, 0, 1.64, -3.48, backWallMat, true, true, true);
box(3.8, 0.09, 0.02, 0, 0.045, -3.395, darkMarbleSkirtMat, false, true, false);

// Left Cream Wall (X = -1.9) with Baked IES Downlight Cones & Shelf Glows + Green Structural Column
box(0.16, 3.28, 7.46, -1.98, 1.64, 0.25, leftWallMat, true, true, true);
box(0.02, 0.09, 7.3, -1.895, 0.045, 0.25, darkMarbleSkirtMat, false, true, false);
box(0.14, 3.06, 0.24, -1.83, 1.53, -0.35, doorSageMat, true, true, true);

// Right Cream Wall (X = +1.9) with 2 Recessed Black-Grid Window Alcoves
// Window 1 (Rear): Z = -2.85..-1.65 (center -2.25), Window 2 (Front): Z = +1.65..+2.85 (center +2.25)
box(0.16, 3.28, 0.60, 1.98, 1.64, -3.15, rightWallMat, true, true, true);
box(0.16, 3.28, 3.30, 1.98, 1.64, 0.00, rightWallMat, true, true, true);
box(0.16, 3.28, 1.10, 1.98, 1.64, 3.40, rightWallMat, true, true, true);

function buildOutdoorTree(tx, tz) {
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.9 });
  cyl(0.06, 0.09, 1.5, tx, 0.75, tz, barkMat, true, false);
  const branches = [
    [-0.18, 1.55, -0.22, 0.5, 0.4],
    [0.14, 1.72, 0.25, -0.45, -0.3],
    [-0.22, 1.88, 0.16, 0.35, -0.45],
    [0.10, 2.05, -0.15, -0.3, 0.35]
  ];
  branches.forEach(([bx, by, bz, rz, rx]) => {
    const br = cyl(0.02, 0.035, 0.75, tx + bx, by, tz + bz, barkMat, true, false);
    br.rotation.set(rx, 0, rz);
  });

  const leafCount = 180;
  const inst = new THREE.InstancedMesh(curvedLeafGeo, waxyLeafMat1, leafCount);
  const dummy = new THREE.Object3D();
  const c1 = new THREE.Color(0x528832);
  const c2 = new THREE.Color(0x6da63e);
  const c3 = new THREE.Color(0x3a6422);
  for (let i = 0; i < leafCount; i++) {
    const b = branches[i % branches.length];
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = 0.12 + ((i * 17) % 100) / 100 * 0.42;
    dummy.position.set(
      tx + b[0] * 1.4 + Math.cos(ang) * rad,
      b[1] + 0.15 + (((i * 31) % 100) / 100 - 0.5) * 0.65,
      tz + b[2] * 1.4 + Math.sin(ang) * rad
    );
    dummy.rotation.set(0.35 + (i % 4) * 0.22, ang, (i % 3 - 1) * 0.35);
    const sc = 0.85 + ((i * 13) % 100) / 100 * 0.65;
    dummy.scale.set(sc, sc * 1.15, sc);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, i % 3 === 0 ? c2 : (i % 2 === 0 ? c1 : c3));
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.castShadow = true;
  scene.add(inst);
}

function buildWindow(zCenter) {
  const wW = 1.20;
  box(0.28, 0.72, wW, 2.04, 0.36, zCenter, rightWallMat, true, true, true);
  box(0.28, 0.88, wW, 2.04, 2.84, zCenter, rightWallMat, true, true, false);
  box(0.06, 1.68, 0.05, 2.12, 1.56, zCenter - wW / 2 + 0.025, blackMetalMat);
  box(0.06, 1.68, 0.05, 2.12, 1.56, zCenter + wW / 2 - 0.025, blackMetalMat);
  box(0.06, 0.05, wW, 2.12, 0.74, zCenter, blackMetalMat);
  box(0.06, 0.05, wW, 2.12, 2.38, zCenter, blackMetalMat);
  [-0.2, 0.2].forEach(dz => box(0.03, 1.64, 0.025, 2.12, 1.56, zCenter + dz, blackMetalMat));
  [1.14, 1.56, 1.98].forEach(dy => box(0.03, 0.025, wW - 0.04, 2.12, dy, zCenter, blackMetalMat));
  box(0.015, 1.62, wW - 0.04, 2.12, 1.56, zCenter, glassMat, false, false, false);
  buildOutdoorTree(2.75, zCenter - 0.1);
  const rod = cyl(0.012, 0.012, wW + 0.36, 1.84, 2.48, zCenter, blackMetalMat);
  rod.rotation.x = Math.PI / 2;
  buildPleatedCurtain(1.84, zCenter - 0.74, 0.28, 2.42);
  buildPleatedCurtain(1.84, zCenter + 0.46, 0.28, 2.42);
}
buildWindow(-2.25);
buildWindow(2.25);

colliders.push({ minX: -2.0, maxX: 2.0, minZ: 3.85, maxZ: 4.05 });

// ------------------------------------------------------------
// 7. Recessed Tray Ceiling (Baked Warm Cove Gradient), Downlights, Medallion & Fan
// ------------------------------------------------------------
const ceilingGroup = new THREE.Group();
box(1.0, 0.22, 7.3, -1.4, 3.16, 0.25, ceilingMat, false, true, false, ceilingGroup);
box(1.08, 0.22, 7.3, 1.36, 3.16, 0.25, ceilingMat, false, true, false, ceilingGroup);
box(1.8, 0.22, 0.55, -0.04, 3.16, -3.12, ceilingMat, false, true, false, ceilingGroup);
box(1.8, 0.22, 1.15, -0.04, 3.16, 3.33, ceilingMat, false, true, false, ceilingGroup);
// Upper recessed tray with baked warm cove glow gradient!
const trayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 5.7), trayCeilingMat);
trayMesh.rotation.x = Math.PI / 2;
trayMesh.position.set(-0.04, 3.26, -0.04);
ceilingGroup.add(trayMesh);

box(1.76, 0.02, 0.03, -0.04, 3.18, -2.84, coveLedMat, false, false, false, ceilingGroup);
box(1.76, 0.02, 0.03, -0.04, 3.18, 2.75, coveLedMat, false, false, false, ceilingGroup);
box(0.03, 0.02, 5.6, -0.90, 3.18, -0.04, coveLedMat, false, false, false, ceilingGroup);
box(0.03, 0.02, 5.6, 0.82, 3.18, -0.04, coveLedMat, false, false, false, ceilingGroup);

[[-1.35, -1.8], [-1.35, 0.1], [-1.35, 2.0], [1.22, -1.8], [1.22, 0.1], [1.22, 2.0], [-0.04, -3.05]].forEach(([dx, dz]) => {
  cyl(0.036, 0.036, 0.015, dx, 3.048, dz, coveLedMat, false, false, 16, false, ceilingGroup);
});

cyl(0.42, 0.42, 0.05, -0.05, 3.24, -0.55, medallionMat, true, true, 32, false, ceilingGroup);
const fanGroup = new THREE.Group();
fanGroup.position.set(-0.05, 3.21, -0.55);
cyl(0.02, 0.02, 0.28, 0, -0.14, 0, blackMetalMat, true, false, 16, false, fanGroup);
cyl(0.09, 0.09, 0.07, 0, -0.29, 0, blackMetalMat, true, false, 20, false, fanGroup);
const fanBlades = new THREE.Group();
fanBlades.position.set(0, -0.29, 0);
for (let b = 0; b < 3; b++) {
  const ang = (b / 3) * Math.PI * 2;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.012, 0.11), blackMetalMat);
  blade.position.set(Math.cos(ang) * 0.30, 0, Math.sin(ang) * 0.30);
  blade.rotation.y = -ang;
  blade.rotation.x = 0.12;
  blade.castShadow = true;
  fanBlades.add(blade);
}
fanGroup.add(fanBlades);
ceilingGroup.add(fanGroup);
scene.add(ceilingGroup);

interactables.push({ mesh: fanBlades, label: 'Toggle Ceiling Fan', type: 'fan', state: false, data: {} });

// ------------------------------------------------------------
// 8. Back Wall: Forest Art, Corner Shelves, Sculpted Cloth Bed, Nightstands & Jute Rug
// ------------------------------------------------------------
box(0.84, 0.96, 0.025, -0.05, 2.06, -3.385, blackMetalMat, true, false, false);
box(0.79, 0.91, 0.015, -0.05, 2.06, -3.37, new THREE.MeshStandardMaterial({ map: forestArtTex, roughness: 0.72 }), false, false, false);

[1.46, 1.78].forEach(sy => {
  box(0.26, 0.025, 0.16, -1.75, sy, -3.31, walnutMat, true, true, false);
  buildPlant(-1.74, sy + 0.012, -3.31, new THREE.MeshStandardMaterial({ color: 0x3b3d38 }), 0.038, 0.055, 10, 0.42);
});

// Ribbed Jute Rug with Bump Map
addShadow(-0.05, -0.78, 1.65, 1.12, 0.42);
box(1.58, 0.016, 1.04, -0.05, 0.008, -0.78, new THREE.MeshStandardMaterial({
  map: juteColorTex, bumpMap: juteBumpTex, bumpScale: 0.022, roughness: 0.96
}), false, true, false);

// Walnut Bed Frame + White Linen Sheet + Sculpted Rippled Olive Duvet + 7 Pillows
addShadow(-0.05, -2.38, 1.78, 2.15, 0.76);
[[-0.82, -3.32], [0.72, -3.32], [-0.82, -1.42], [0.72, -1.42]].forEach(([lx, lz]) => {
  box(0.055, 0.28, 0.055, lx, 0.14, lz, walnutMat, true, true, false);
});
box(1.62, 0.78, 0.06, -0.05, 0.66, -3.34, walnutMat, true, true, true);
box(1.62, 0.16, 1.96, -0.05, 0.32, -2.38, walnutMat, true, true, true);
rbox(1.54, 0.22, 1.90, 0.04, -0.05, 0.46, -2.38, whiteSheetMat, true, true, false);

// Sculpted Cloth Duvet with Organic Fold Ripples + Draped Hanging Corners (Zero clipping!)
const duvetGeo = new THREE.BoxGeometry(1.64, 0.22, 1.20, 20, 4, 16);
const dPos = duvetGeo.attributes.position;
for (let i = 0; i < dPos.count; i++) {
  const vx = dPos.getX(i), vy = dPos.getY(i), vz = dPos.getZ(i);
  const edgeX = Math.abs(vx) / 0.82;
  const edgeZ = (vz + 0.60) / 1.20;
  const foldRipple = (Math.sin(vx * 8.5 + vz * 3.0) * 0.008 + Math.cos(vz * 11) * 0.006) + 0.008;
  const drapeY = (edgeX > 0.93 || edgeZ > 0.94) ? -0.10 * Math.max(edgeX - 0.93, edgeZ - 0.94) * 9 : 0;
  dPos.setXYZ(i, vx, vy + (vy > 0 ? foldRipple : 0) + drapeY, vz);
}
duvetGeo.computeVertexNormals();
const duvetMesh = new THREE.Mesh(duvetGeo, oliveDuvetMat);
duvetMesh.position.set(-0.05, 0.505, -1.99);
duvetMesh.castShadow = true;
duvetMesh.receiveShadow = true;
scene.add(duvetMesh);
rbox(1.65, 0.075, 0.22, 0.03, -0.05, 0.58, -2.48, oliveDuvetMat, true, true, false);

const bp1 = buildSoftPillow(0.68, 0.34, 0.14, -0.41, 0.68, -3.14, whiteSheetMat); bp1.rotation.x = -0.25;
const bp2 = buildSoftPillow(0.68, 0.34, 0.14, 0.31, 0.68, -3.14, whiteSheetMat); bp2.rotation.x = -0.25;
const fp1 = buildSoftPillow(0.60, 0.28, 0.13, -0.40, 0.64, -2.96, whiteSheetMat); fp1.rotation.x = -0.35;
const fp2 = buildSoftPillow(0.60, 0.28, 0.13, 0.30, 0.64, -2.96, whiteSheetMat); fp2.rotation.x = -0.35;
const sp1 = buildSoftPillow(0.32, 0.26, 0.11, -0.26, 0.62, -2.79, sagePillowMat); sp1.rotation.set(-0.32, 0.14, 0);
const sp2 = buildSoftPillow(0.32, 0.26, 0.11, 0.16, 0.62, -2.79, sagePillowMat); sp2.rotation.set(-0.32, -0.14, 0);
const sp3 = buildSoftPillow(0.28, 0.22, 0.10, -0.05, 0.60, -2.66, sagePillowMat); sp3.rotation.x = -0.42;

function buildNightstand(nx, lampKey) {
  addShadow(nx, -3.10, 0.54, 0.50, 0.72);
  [[nx - 0.19, -3.29], [nx + 0.19, -3.29], [nx - 0.19, -2.91], [nx + 0.19, -2.91]].forEach(([lx, lz]) => {
    box(0.035, 0.10, 0.035, lx, 0.05, lz, walnutMat);
  });
  box(0.46, 0.42, 0.44, nx, 0.31, -3.10, walnutMat, true, true, true);
  box(0.38, 0.16, 0.04, nx, 0.20, -2.885, new THREE.MeshStandardMaterial({ color: 0x24180f }));
  box(0.26, 0.05, 0.22, nx, 0.16, -3.02, new THREE.MeshStandardMaterial({ color: 0x8b7e6a }));
  box(0.06, 0.015, 0.02, nx, 0.41, -2.875, blackMetalMat);
  cyl(0.038, 0.048, 0.12, nx, 0.58, -3.06, new THREE.MeshStandardMaterial({ color: 0x261e16 }));
  const shade = cyl(0.065, 0.105, 0.15, nx, 0.70, -3.06, lampShadeMat, false, false, 24, true);
  addGlowHalo(nx, 0.72, -3.06, 0.62, 0xffc66e, 0.56);
  interactables.push({ mesh: shade, label: 'Toggle Bedside Lamp', type: 'bedLamp', state: true, data: { key: lampKey } });
}
buildNightstand(-1.16, 'left');
buildNightstand(1.06, 'right');
buildPlant(-1.31, 0.52, -3.22, new THREE.MeshStandardMaterial({ color: 0x454a42 }), 0.038, 0.055, 10, 0.42);
buildPlant(1.21, 0.52, -3.22, new THREE.MeshStandardMaterial({ color: 0x454a42 }), 0.038, 0.055, 10, 0.42);

// ------------------------------------------------------------
// 9. Right Wall: 3-Bay Illuminated Wardrobe (Baked Warm Cubby Wash + Detailed Books)
// ------------------------------------------------------------
const unitX = 1.69;
box(0.42, 3.04, 0.04, unitX, 1.52, -1.25, walnutMat, true, true, true);
box(0.42, 3.04, 0.04, unitX, 1.52, -0.35, walnutMat, true, true, false);
box(0.42, 3.04, 0.04, unitX, 1.52, 0.55, walnutMat, true, true, false);
box(0.42, 3.04, 0.04, unitX, 1.52, 1.45, walnutMat, true, true, true);
box(0.42, 0.04, 2.74, unitX, 3.02, 0.10, walnutMat, true, true, false);
// Illuminated Back Panel (Baked warm amber shelf washes!)
box(0.02, 3.00, 2.72, 1.885, 1.52, 0.10, bookcaseBackMat, false, true, false);

// Center Sage-Green Wardrobe Doors + Vertical Steel Handles
box(0.04, 2.15, 0.43, 1.47, 1.12, -0.12, doorSageMat, true, true, true);
box(0.04, 2.15, 0.43, 1.47, 1.12, 0.32, doorSageMat, true, true, true);
box(0.04, 0.72, 0.43, 1.47, 2.62, -0.12, doorSageMat, true, true, false);
box(0.04, 0.72, 0.43, 1.47, 2.62, 0.32, doorSageMat, true, true, false);
box(0.025, 0.14, 0.015, 1.445, 1.12, 0.07, brushedSteelMat);
box(0.025, 0.14, 0.015, 1.445, 1.12, 0.14, brushedSteelMat);
box(0.025, 0.10, 0.015, 1.445, 2.40, 0.07, brushedSteelMat);
box(0.025, 0.10, 0.015, 1.445, 2.40, 0.14, brushedSteelMat);

// Front Bookcase Lower Closed Sage Cabinet (Y = 0.06..0.76)
box(0.04, 0.70, 0.43, 1.48, 0.41, 0.78, doorSageMat, true, true, true);
box(0.04, 0.70, 0.43, 1.48, 0.41, 1.22, doorSageMat, true, true, true);

// 3-Part Beveled Hardcover Books (Rounded cover + recessed cream paper pages!)
const bookColors = [0x2a2723, 0x8f826d, 0x4b5936, 0x6b4b32, 0x1e2226, 0x7c6548];
const bookPageMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.9 });
function buildDetailedBook(w, h, d, x, y, z, colHex) {
  const mat = new THREE.MeshStandardMaterial({ map: bookSpineTex, color: colHex, roughness: 0.65 });
  rbox(w, h, d, 0.004, x, y, z, mat, true, true, false);
  box(w - 0.008, h - 0.012, d - 0.006, x, y, z, bookPageMat, false, true, false);
}

function buildOpenShelf(zCenter, yBottom, widthZ, hasArt = false) {
  rbox(0.40, 0.035, widthZ, 0.006, unitX, yBottom, zCenter, walnutMat, true, true, false);
  rbox(0.022, 0.035, widthZ - 0.02, 0.004, 1.49, yBottom + 0.65, zCenter, walnutMat, false, false, false);
  addGlowHalo(1.66, yBottom + 0.48, zCenter, 0.72, 0xffb85c, 0.34);
  for (let b = 0; b < 5; b++) {
    const bh = 0.19 + ((b * 7) % 5) * 0.022;
    buildDetailedBook(0.16, bh, 0.034, 1.72, yBottom + 0.018 + bh / 2, zCenter - widthZ * 0.34 + b * 0.038, bookColors[(b + Math.round(yBottom * 3)) % bookColors.length]);
  }
  if (hasArt) {
    box(0.02, 0.24, 0.19, 1.70, yBottom + 0.14, zCenter + 0.10, walnutMat);
    box(0.015, 0.19, 0.14, 1.685, yBottom + 0.14, zCenter + 0.10, new THREE.MeshStandardMaterial({ map: forestArtTex }));
  }
  buildPlant(1.64, yBottom + 0.018, zCenter + widthZ * 0.28, new THREE.MeshStandardMaterial({ color: 0x454a42 }), 0.045, 0.075, 12, 0.52);
}

[0.08, 0.78, 1.50, 2.22].forEach((yb, idx) => buildOpenShelf(-0.80, yb, 0.86, idx === 1));
[0.78, 1.50, 2.22].forEach((yb, idx) => buildOpenShelf(1.00, yb, 0.86, idx === 0));

// Tall Stoneware Potted Dracaena Plant in Front-Right Corner (Placed slightly back at Z=1.56 so Front Window is exposed!)
addShadow(1.52, 1.58, 0.45, 0.45, 0.65);
cyl(0.15, 0.13, 0.03, 1.52, 0.015, 1.58, new THREE.MeshStandardMaterial({ color: 0x3b3832 }));
cyl(0.14, 0.11, 0.26, 1.52, 0.16, 1.58, new THREE.MeshStandardMaterial({ color: 0x575248, roughness: 0.75 }), true, true);
for (let s = 0; s < 3; s++) {
  const sx = 1.52 + (s - 1) * 0.035;
  const sz = 1.58 + ((s % 2) - 0.5) * 0.035;
  const sh = 0.56 + s * 0.12;
  cyl(0.012, 0.016, sh, sx, 0.40 + sh / 2, sz, new THREE.MeshStandardMaterial({ color: 0x4b3e2c }));
  for (let l = 0; l < 13; l++) {
    const la = (l / 13) * Math.PI * 2;
    const lf = new THREE.Mesh(curvedLeafGeo, l % 2 === 0 ? waxyLeafMat1 : waxyLeafMat2);
    lf.scale.set(1.1, 1.95, 1.1);
    lf.position.set(sx, 0.40 + sh, sz);
    lf.rotation.order = 'YXZ';
    lf.rotation.y = la;
    lf.rotation.x = 0.40 + (l % 3) * 0.25;
    lf.castShadow = true;
    scene.add(lf);
  }
}

// ------------------------------------------------------------
// 10. Left Wall: Walnut Entrance Door, Study Desk, Curved Chair, Shelves & Dense Vine
// ------------------------------------------------------------
box(0.07, 2.30, 1.02, -1.88, 1.15, 2.30, walnutMat, true, true, false);
box(0.04, 2.22, 0.90, -1.86, 1.11, 2.30, new THREE.MeshStandardMaterial({ color: 0x4f321c }), true, true, false);
box(0.02, 0.78, 0.68, -1.835, 1.62, 2.30, new THREE.MeshStandardMaterial({ color: 0x3e2615 }));
box(0.02, 0.78, 0.68, -1.835, 0.62, 2.30, new THREE.MeshStandardMaterial({ color: 0x3e2615 }));
box(0.02, 0.04, 0.12, -1.82, 1.05, 1.96, brushedSteelMat);
box(0.015, 0.11, 0.10, -1.89, 1.24, 1.72, whiteSheetMat);

box(0.02, 0.72, 1.30, -1.89, 1.18, 0.86, walnutMat);
box(0.02, 0.68, 1.26, -1.88, 1.18, 0.86, new THREE.MeshStandardMaterial({ map: pinboardTex, roughness: 0.78 }));

[1.68, 2.15].forEach((sy, sIdx) => {
  rbox(0.28, 0.036, 1.62, 0.008, -1.76, sy, 0.86, walnutMat, true, true, false);
  addGlowHalo(-1.72, sy - 0.12, 0.86, 0.95, 0xffbe64, 0.36);
  for (let b = 0; b < 7; b++) {
    const bh = 0.20 + ((b * 5) % 4) * 0.02;
    buildDetailedBook(0.18, bh, 0.038, -1.76, sy + 0.018 + bh / 2, 0.54 + b * 0.044, bookColors[(b + sIdx * 2) % bookColors.length]);
  }
  for (let b = 0; b < 5; b++) {
    const bh = 0.19 + ((b * 3) % 3) * 0.02;
    buildDetailedBook(0.18, bh, 0.036, -1.76, sy + 0.018 + bh / 2, 1.16 + b * 0.042, bookColors[(b + 1) % bookColors.length]);
  }
  buildPlant(-1.75, sy + 0.018, 1.50, new THREE.MeshStandardMaterial({ color: 0x454a42 }), 0.048, 0.075, 14, 0.62);
  buildPlant(-1.75, sy + 0.018, 0.16, new THREE.MeshStandardMaterial({ color: 0x3b3d38 }), 0.05, 0.08, 16, 0.7);
});

// Dense Lush Cascading Ivy Vine (38 curved leaves along drooping tendrils!)
for (let v = 0; v < 38; v++) {
  const vy = 2.18 - v * 0.034;
  const vz = 0.14 - Math.sin(v * 0.45) * 0.07 + ((v % 3) - 1) * 0.03;
  const vx = -1.58 + Math.cos(v * 0.6) * 0.045;
  const lf = new THREE.Mesh(curvedLeafGeo, v % 2 === 0 ? waxyLeafMat1 : waxyLeafMat2);
  lf.scale.setScalar(0.45 + (v % 3) * 0.12);
  lf.position.set(vx, vy, vz);
  lf.rotation.set(0.45, v * 1.4, 0.35);
  scene.add(lf);
}

// Walnut Study Desk (Beveled Rounded Edges!)
addShadow(-1.48, 0.88, 0.9, 1.72, 0.72);
rbox(0.76, 0.04, 1.60, 0.009, -1.48, 0.74, 0.88, walnutMat, true, true, true);
rbox(0.70, 0.14, 1.52, 0.006, -1.50, 0.65, 0.88, walnutMat, true, true, false);
[0.48, 1.28].forEach(dz => box(0.02, 0.015, 0.07, -1.14, 0.65, dz, blackMetalMat));
[[-1.82, 0.14], [-1.14, 0.14], [-1.82, 1.62], [-1.14, 1.62]].forEach(([lx, lz]) => {
  box(0.05, 0.72, 0.05, lx, 0.36, lz, walnutMat, true, true, false);
});

cyl(0.075, 0.085, 0.02, -1.64, 0.77, 1.42, blackMetalMat);
const dArm1 = cyl(0.008, 0.008, 0.32, -1.67, 0.91, 1.42, blackMetalMat); dArm1.rotation.z = 0.24;
const dArm2 = cyl(0.008, 0.008, 0.28, -1.59, 1.13, 1.38, blackMetalMat); dArm2.rotation.z = -0.65; dArm2.rotation.x = -0.2;
const dShade = cyl(0.032, 0.075, 0.12, -1.50, 1.15, 1.32, blackMetalMat);
dShade.rotation.z = 0.75; dShade.rotation.x = 0.3;
addGlowHalo(-1.46, 1.08, 1.28, 0.42, 0xffcc7a, 0.55);
interactables.push({ mesh: dShade, label: 'Toggle Desk Lamp', type: 'deskLamp', state: true, data: {} });

const dTablet = box(0.015, 0.15, 0.20, -1.72, 0.85, 1.20, new THREE.MeshStandardMaterial({ color: 0x181c22, emissive: 0x334155, emissiveIntensity: 0.45 }));
dTablet.rotation.z = -0.25;
box(0.38, 0.006, 0.56, -1.42, 0.764, 0.88, new THREE.MeshStandardMaterial({ color: 0x262421 }));
box(0.28, 0.016, 0.38, -1.42, 0.774, 0.88, new THREE.MeshStandardMaterial({ map: openBookTex, roughness: 0.85 }));
cyl(0.004, 0.004, 0.13, -1.36, 0.785, 0.64, blackMetalMat).rotation.x = Math.PI / 2;
box(0.24, 0.02, 0.20, -1.58, 0.772, 0.40, new THREE.MeshStandardMaterial({ color: 0x28322c }));
const dPhoto = box(0.018, 0.16, 0.13, -1.72, 0.84, 0.40, walnutMat); dPhoto.rotation.z = -0.18;
buildPlant(-1.72, 0.76, 0.18, whiteSheetMat, 0.045, 0.07, 12, 0.55);

addShadow(-0.96, 0.88, 0.58, 0.58, 0.65);
[[-1.14, 0.68], [-0.78, 0.68], [-1.14, 1.08], [-0.78, 1.08]].forEach(([lx, lz]) => {
  box(0.036, 0.44, 0.036, lx, 0.22, lz, walnutMat, true, true, false);
});
const studyChairSeat = rbox(0.44, 0.055, 0.44, 0.018, -0.96, 0.46, 0.88, whiteSheetMat, true, true, true);
[0.68, 1.08].forEach(sz => {
  const stile = box(0.032, 0.42, 0.034, -0.74, 0.65, sz, walnutMat, true, true, false);
  stile.rotation.z = -0.08;
});
const backrestRail = rbox(0.04, 0.22, 0.46, 0.015, -0.71, 0.76, 0.88, walnutMat, true, true, false);
backrestRail.rotation.z = -0.08;
interactables.push({ mesh: studyChairSeat, label: 'Sit at Study Desk', type: 'sit', state: false, data: { pos: new THREE.Vector3(-0.96, 1.05, 0.88), yaw: Math.PI / 2 } });

// ------------------------------------------------------------
// 11. View Presets, Walk Mode, Interactions & Smart Render Loop
// ------------------------------------------------------------
let walkMode = false;
let fanSpin = false;
const player = {
  pos: new THREE.Vector3(0.0, 1.56, 2.3),
  velY: 0, yaw: 0, pitch: -0.05, onGround: true, sitting: false, savedPos: new THREE.Vector3()
};
const keys = {};
let isLocked = false;
let isDragging = false;
let dirtyFrames = 14;
let hqRendered = false;

orbit.addEventListener('change', () => { dirtyFrames = Math.max(dirtyFrames, 6); hqRendered = false; });

const crosshair = document.getElementById('crosshair');
const interactPrompt = document.getElementById('interact-prompt');
const interactLabel = document.getElementById('interact-label');
const modeIndicator = document.getElementById('mode-indicator');
const controlsHint = document.getElementById('controls-hint');
const btnToggleCam = document.getElementById('btn-toggle-cam');
const customizer = document.getElementById('customizer');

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
  if (walkMode) setWalkMode(false);
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  camera.position.copy(v.pos);
  orbit.target.copy(v.target);
  orbit.update();
  modeIndicator.textContent = label;
  setActiveViewBtn(btnId);
  dirtyFrames = 10;
  hqRendered = false;
}

document.getElementById('btn-view-eye').addEventListener('click', () => applyOrbitView(VIEW_EYE, '👁️ Eye-Level View (Photo 2)', 'btn-view-eye'));
document.getElementById('btn-view-top').addEventListener('click', () => applyOrbitView(VIEW_TOP, '🦅 Top-Down View (Photo 1)', 'btn-view-top'));
document.getElementById('btn-view-desk').addEventListener('click', () => applyOrbitView(VIEW_DESK, '🖥️ Study Desk Close-Up', 'btn-view-desk'));

const touchPad = document.getElementById('touch-walk-pad');
const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

function setWalkMode(enable) {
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
    controlsHint.innerHTML = '<span><b>WASD</b> Walk</span><span><b>Space</b> Jump</span><span><b>E / Click</b> Interact</span><span><b>V</b> Exit</span>';
    try {
      const p = canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  } else {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    orbit.enabled = true;
    touchPad?.classList.add('hidden');
    btnToggleCam.textContent = '🚶 Walk (V)';
    btnToggleCam.classList.remove('active');
    btnToggleCam.classList.add('secondary');
    crosshair.classList.add('hidden');
    interactPrompt.classList.add('hidden');
    controlsHint.innerHTML = '<span><b>Drag</b> Orbit</span><span><b>Scroll</b> Zoom</span><span><b>Click</b> Fan / Lamps / Drawers</span><span><b>V</b> Walk</span>';
    applyOrbitView(VIEW_EYE, '👁️ Eye-Level View (Photo 2)', 'btn-view-eye');
  }
  dirtyFrames = 12;
  hqRendered = false;
}
btnToggleCam.addEventListener('click', () => setWalkMode(!walkMode));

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

document.addEventListener('pointerlockchange', () => { isLocked = document.pointerLockElement === canvas; });

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(0, 0);
let hoveredItem = null;

function interactWith(item) {
  if (!item) return;
  hqRendered = false;
  if (item.type === 'fan') {
    fanSpin = !fanSpin;
    dirtyFrames = 8;
  } else if (item.type === 'bedLamp') {
    item.state = !item.state;
    if (item.data.key === 'left') leftBedLampLight.intensity = item.state ? 1.85 : 0;
    else rightBedLampLight.intensity = item.state ? 1.85 : 0;
    dirtyFrames = 8;
  } else if (item.type === 'deskLamp') {
    item.state = !item.state;
    deskLampLight.intensity = item.state ? 1.9 : 0;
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
  if (walkMode) {
    if (!isLocked && customizer.classList.contains('collapsed')) {
      if (e.button === 0) isDragging = true;
    } else if (isLocked && e.button === 0) {
      if (player.sitting) { player.sitting = false; player.pos.copy(player.savedPos); }
      else interactWith(hoveredItem);
    }
  } else if (e.button === 0) {
    const rect = canvas.getBoundingClientRect();
    pointerNDC.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(interactables.map(i => i.mesh), false);
    if (hits.length > 0) interactWith(interactables.find(i => i.mesh === hits[0].object));
  }
});
window.addEventListener('mouseup', () => { isDragging = false; });

window.addEventListener('mousemove', (e) => {
  if (!walkMode || (!isLocked && !isDragging)) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.4, Math.min(1.4, player.pitch - e.movementY * 0.0022));
});

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyV') setWalkMode(!walkMode);
  if (e.code === 'KeyC') toggleCustomizer();
  if (e.code === 'KeyE' && walkMode) {
    if (player.sitting) { player.sitting = false; player.pos.copy(player.savedPos); }
    else interactWith(hoveredItem);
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
  if (walkMode && e.touches.length === 1) {
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  if (walkMode && e.touches.length === 1 && lastTouch) {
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
  if (val === 'warm') {
    sunLight.intensity = 1.65; hemiLight.intensity = 0.30; centerFillLight.intensity = 1.05;
  } else if (val === 'day') {
    sunLight.intensity = 2.6; hemiLight.intensity = 0.55; centerFillLight.intensity = 1.1;
  } else {
    sunLight.intensity = 0.22; hemiLight.intensity = 0.16; centerFillLight.intensity = 0.55;
  }
  renderer.shadowMap.needsUpdate = true;
  dirtyFrames = 8;
  hqRendered = false;
});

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

  ceilingGroup.visible = camera.position.y < 3.02;

  if (fanSpin && ceilingGroup.visible) {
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
      if (player.pos.y <= 1.56) { player.pos.y = 1.56; player.velY = 0; player.onGround = true; }
    }
    camera.position.copy(player.pos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;

    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = raycaster.intersectObjects(interactables.map(i => i.mesh), false);
    hoveredItem = (hits.length > 0 && hits[0].distance < 3.0) ? interactables.find(i => i.mesh === hits[0].object) : null;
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
    renderer.render(scene, camera);
  } else {
    const moved = orbit.update();
    if (moved || dirtyFrames > 0) {
      if (dirtyFrames > 0) dirtyFrames--;
      hqRendered = false;
      renderer.render(scene, camera);
    } else if (!hqRendered) {
      hqRendered = true;
      hqComposer.render();
    }
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  hqComposer.setSize(window.innerWidth, window.innerHeight);
  dirtyFrames = 6;
  hqRendered = false;
});

requestAnimationFrame(animate);
