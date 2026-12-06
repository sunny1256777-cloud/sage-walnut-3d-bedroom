import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    offset: { value: 1.08 },
    darkness: { value: 0.22 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float offset;
    uniform float darkness;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 uv = (vUv - vec2(0.5)) * vec2(offset);
      float vig = clamp(1.0 - dot(uv, uv) * darkness, 0.72, 1.0);
      gl_FragColor = vec4(texel.rgb * vig, texel.a);
    }
  `
};

function createSeededRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTex(w, h, drawFn, maxAniso = 8, isColor = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = maxAniso;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function heightToNormalTex(heights, w, h, strength, maxAniso = 8, wrap = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const ym1 = wrap ? (y === 0 ? h - 1 : y - 1) : (y === 0 ? 0 : y - 1);
    const yp1 = wrap ? (y === h - 1 ? 0 : y + 1) : (y === h - 1 ? h - 1 : y + 1);
    const rowM = ym1 * w;
    const row0 = y * w;
    const rowP = yp1 * w;

    for (let x = 0; x < w; x++) {
      const xm1 = wrap ? (x === 0 ? w - 1 : x - 1) : (x === 0 ? 0 : x - 1);
      const xp1 = wrap ? (x === w - 1 ? 0 : x + 1) : (x === w - 1 ? w - 1 : x + 1);

      const tl = heights[rowM + xm1];
      const t = heights[rowM + x];
      const tr = heights[rowM + xp1];
      const l = heights[row0 + xm1];
      const r = heights[row0 + xp1];
      const bl = heights[rowP + xm1];
      const b = heights[rowP + x];
      const br = heights[rowP + xp1];

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (row0 + x) * 4;
      data[idx] = ((nx * 0.5 + 0.5) * 255 + 0.5) | 0;
      data[idx + 1] = ((ny * 0.5 + 0.5) * 255 + 0.5) | 0;
      data[idx + 2] = ((nz * 0.5 + 0.5) * 255 + 0.5) | 0;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  if (wrap) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

/**
 * Build custom architectural PMREM environment: warm interior shell + bright +X sky windows + ceiling cove.
 */
function buildArchitecturalEnv(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x141512);

  // Dark warm interior shell so shadows stay deep instead of gray RoomEnvironment washout
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(16, 9, 16),
    new THREE.MeshBasicMaterial({ color: 0x1e1b16, side: THREE.BackSide })
  );
  envScene.add(shell);

  // Warm floor bounce slab
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 12),
    new THREE.MeshBasicMaterial({ color: 0x3b352c })
  );
  floorBounce.rotation.x = -Math.PI / 2;
  floorBounce.position.set(0, -3.2, 0);
  envScene.add(floorBounce);

  // Overhead warm tray cove ring + subtle sky zenith
  const coveOuter = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 7.6),
    new THREE.MeshBasicMaterial({ color: 0xffd18c })
  );
  coveOuter.rotation.x = Math.PI / 2;
  coveOuter.position.set(0, 4.2, 0);
  envScene.add(coveOuter);

  const coveInner = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 6.2),
    new THREE.MeshBasicMaterial({ color: 0x3a332a })
  );
  coveInner.rotation.x = Math.PI / 2;
  coveInner.position.set(0, 4.18, 0);
  envScene.add(coveInner);

  // Bright +X cool-daylight window portals matching rear & front window openings
  const skyPanelMat = new THREE.MeshBasicMaterial({ color: 0xeaf4ff });
  const leafBounceMat = new THREE.MeshBasicMaterial({ color: 0x76995a });
  [-2.6, 2.6].forEach((wz) => {
    const skyPane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.2), skyPanelMat);
    skyPane.rotation.y = -Math.PI / 2;
    skyPane.position.set(6.5, 1.3, wz);
    envScene.add(skyPane);

    const gardenPane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), leafBounceMat);
    gardenPane.rotation.y = -Math.PI / 2;
    gardenPane.position.set(6.5, -0.6, wz);
    envScene.add(gardenPane);
  });

  // Subtle warm amber bounce patches on -X (desk/shelves) and -Z (bedside lamps)
  const warmAmberMat = new THREE.MeshBasicMaterial({ color: 0xffb866 });
  const deskBounce = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), warmAmberMat);
  deskBounce.rotation.y = Math.PI / 2;
  deskBounce.position.set(-6.0, 0.2, 1.0);
  envScene.add(deskBounce);

  const bedBounce = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.6), warmAmberMat);
  bedBounce.position.set(0, -0.4, -6.2);
  envScene.add(bedBounce);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Initialize WebGLRenderer, Scene, Camera, OrbitControls, and MSAA + SSAO + Bloom EffectComposer.
 */
export function initRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  const basePR = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(basePR);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x131612);
  scene.environment = buildArchitecturalEnv(renderer);
  scene.environmentIntensity = 0.42;

  const VIEW_EYE = {
    pos: new THREE.Vector3(-0.04, 1.44, 3.65),
    target: new THREE.Vector3(-0.04, 1.40, -1.65),
    fov: 72
  };
  const VIEW_TOP = {
    pos: new THREE.Vector3(-0.04, 4.48, 3.85),
    target: new THREE.Vector3(-0.04, 0.65, -0.58),
    fov: 58
  };
  const VIEW_DESK = {
    pos: new THREE.Vector3(0.32, 1.38, 1.12),
    target: new THREE.Vector3(-1.62, 1.05, 0.90),
    fov: 44
  };

  const camera = new THREE.PerspectiveCamera(
    VIEW_EYE.fov,
    window.innerWidth / window.innerHeight,
    0.06,
    80
  );
  camera.position.copy(VIEW_EYE.pos);

  const orbit = new OrbitControls(camera, canvas);
  orbit.target.copy(VIEW_EYE.target);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.07;
  orbit.minDistance = 0.9;
  orbit.maxDistance = 12;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.update();

  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const hqPR = Math.min(window.devicePixelRatio || 1, 1.25);
  const isWebGL2 = renderer.capabilities.isWebGL2;

  const hqTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(w * hqPR)),
    Math.max(1, Math.floor(h * hqPR)),
    {
      type: THREE.HalfFloatType,
      samples: isWebGL2 ? 4 : 0
    }
  );

  const hqComposer = new EffectComposer(renderer, hqTarget);
  hqComposer.setPixelRatio(hqPR);
  hqComposer.setSize(w, h);
  hqComposer.addPass(new RenderPass(scene, camera));

  const hideRoofBeforeSSAO = {
    enabled: true,
    needsSwap: false,
    renderToScreen: false,
    setSize() {},
    dispose() {},
    render() {
      if (scene.userData.roofShadowBlocker) {
        scene.userData.roofShadowBlocker.visible = false;
      }
    }
  };
  const restoreRoofAfterSSAO = {
    enabled: true,
    needsSwap: false,
    renderToScreen: false,
    setSize() {},
    dispose() {},
    render() {
      if (scene.userData.roofShadowBlocker) {
        scene.userData.roofShadowBlocker.visible = true;
      }
    }
  };

  hqComposer.addPass(hideRoofBeforeSSAO);
  const ssaoPass = new SSAOPass(scene, camera, w, h, 16);
  ssaoPass.kernelRadius = 0.45;
  ssaoPass.minDistance = 0.0015;
  ssaoPass.maxDistance = 0.14;
  hqComposer.addPass(ssaoPass);
  hqComposer.addPass(restoreRoofAfterSSAO);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(w, h),
    0.24,
    0.65,
    0.82
  );
  hqComposer.addPass(bloomPass);

  const vignettePass = new ShaderPass(VignetteShader);
  hqComposer.addPass(vignettePass);
  hqComposer.addPass(new OutputPass());

  function renderFrame(isHQ = false) {
    camera.updateMatrixWorld();
    if (isHQ) {
      ssaoPass.ssaoMaterial.uniforms['cameraProjectionMatrix'].value.copy(camera.projectionMatrix);
      ssaoPass.ssaoMaterial.uniforms['cameraInverseProjectionMatrix'].value.copy(camera.projectionMatrixInverse);
      hqComposer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function setSize(width, height) {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    camera.aspect = safeW / safeH;
    camera.updateProjectionMatrix();
    renderer.setSize(safeW, safeH);
    hqComposer.setSize(safeW, safeH);
  }

  return {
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
  };
}

/**
 * Generate high-res procedural PBR color, normal, and roughness maps matching both reference photos.
 */
export function createTextures(maxAniso = 8) {
  // 1. Seamless 5-Column Porcelain Cream Marble + Dark Green Marble Inlay + Normal + Roughness
  const floorSize = 2048;
  const normSize = 512;
  const floorHeight = new Float32Array(normSize * normSize);
  floorHeight.fill(0.5);

  const xColEdgesWorld = [-1.90, -1.31, -0.51, 0.28, 1.07, 1.90];
  const zRowEdgesWorld = [-3.40, -2.69, -1.877, -1.064, -0.251, 0.562, 1.375, 2.188, 3.00, 3.90];
  const mapFloorX = (wx) => ((wx + 1.9) / 3.8) * floorSize;
  const mapFloorY = (wz) => ((wz + 3.4) / 7.3) * floorSize;

  const xL = mapFloorX(-1.46);
  const xR = mapFloorX(1.22);
  const yB = mapFloorY(-2.84);
  const yF = mapFloorY(3.15);
  const bw = (0.15 / 3.8) * floorSize;
  const bh = (0.15 / 7.3) * floorSize;

  const floorMarbleColor = makeTex(floorSize, floorSize, (ctx, w, h) => {
    const rng = createSeededRng(104729);
    ctx.fillStyle = '#e3ddd2';
    ctx.fillRect(0, 0, w, h);

    // Individual tile tone variation + per-tile clipped mineral veining (5 columns x 9 rows)
    for (let r = 0; r < zRowEdgesWorld.length - 1; r++) {
      const y0 = mapFloorY(zRowEdgesWorld[r]);
      const y1 = mapFloorY(zRowEdgesWorld[r + 1]);
      for (let c = 0; c < xColEdgesWorld.length - 1; c++) {
        const x0 = mapFloorX(xColEdgesWorld[c]);
        const x1 = mapFloorX(xColEdgesWorld[c + 1]);
        const tw = x1 - x0;
        const th = y1 - y0;

        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, y0, tw, th);
        ctx.clip();

        // Subtle warm/cool porcelain batch shift per tile
        const dLum = Math.round((rng() - 0.5) * 12);
        const rTone = Math.min(255, Math.max(0, 227 + dLum));
        const gTone = Math.min(255, Math.max(0, 221 + dLum));
        const bTone = Math.min(255, Math.max(0, 209 + dLum - Math.round((rng() - 0.5) * 4)));
        ctx.fillStyle = `rgb(${rTone},${gTone},${bTone})`;
        ctx.fillRect(x0, y0, tw, th);

        // Soft porcelain clouds inside each tile
        for (let cl = 0; cl < 4; cl++) {
          const cx = x0 + rng() * tw;
          const cy = y0 + rng() * th;
          const rad = 65 + rng() * 110;
          const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
          cg.addColorStop(0, cl % 2 === 0 ? 'rgba(248, 245, 238, 0.24)' : 'rgba(182, 170, 152, 0.12)');
          cg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = cg;
          ctx.fillRect(x0, y0, tw, th);
        }

        // Multi-scale branching marble veins
        const veinCount = 4 + Math.floor(rng() * 4);
        for (let v = 0; v < veinCount; v++) {
          const isHighlight = v % 3 === 0;
          ctx.strokeStyle = isHighlight
            ? 'rgba(252, 249, 242, 0.42)'
            : (v % 2 === 0 ? 'rgba(148, 136, 118, 0.28)' : 'rgba(176, 166, 148, 0.22)');
          ctx.lineWidth = isHighlight ? (1.2 + rng() * 2.2) : (0.9 + rng() * 2.6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          let vx = x0 + rng() * tw;
          let vy = y0 + rng() * th;
          const angle = rng() * Math.PI * 2;
          let dx = Math.cos(angle);
          let dy = Math.sin(angle);
          ctx.moveTo(vx, vy);
          for (let s = 0; s < 10; s++) {
            dx += (rng() - 0.5) * 0.85;
            dy += (rng() - 0.5) * 0.85;
            const len = Math.hypot(dx, dy) || 1;
            dx /= len;
            dy /= len;
            vx += dx * (24 + rng() * 28);
            vy += dy * (24 + rng() * 28);
            ctx.lineTo(vx, vy);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Tile grout lines
    ctx.strokeStyle = 'rgba(126, 116, 102, 0.55)';
    ctx.lineWidth = 3.2;
    for (let c = 1; c < xColEdgesWorld.length - 1; c++) {
      const gx = mapFloorX(xColEdgesWorld[c]);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let r = 1; r < zRowEdgesWorld.length - 1; r++) {
      const gy = mapFloorY(zRowEdgesWorld[r]);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Dark forest-green honed marble inlay border
    const drawGreenStrip = (sx, sy, sw, sh) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, sw, sh);
      ctx.clip();
      ctx.fillStyle = '#17251c';
      ctx.fillRect(sx, sy, sw, sh);

      for (let m = 0; m < 18; m++) {
        const mx = sx + rng() * sw;
        const my = sy + rng() * sh;
        const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
        mg.addColorStop(0, m % 2 === 0 ? 'rgba(34, 52, 40, 0.35)' : 'rgba(12, 20, 15, 0.35)');
        mg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = mg;
        ctx.fillRect(sx, sy, sw, sh);
      }

      ctx.lineCap = 'round';
      for (let v = 0; v < 55; v++) {
        ctx.strokeStyle = v % 3 === 0 ? 'rgba(218, 228, 214, 0.32)' : 'rgba(148, 172, 150, 0.24)';
        ctx.lineWidth = 0.9 + rng() * 1.8;
        ctx.beginPath();
        let vx = sx + rng() * sw;
        let vy = sy + rng() * sh;
        ctx.moveTo(vx, vy);
        for (let s = 0; s < 5; s++) {
          vx += (rng() - 0.5) * 75;
          vy += (rng() - 0.5) * 75;
          ctx.lineTo(vx, vy);
        }
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(20, 26, 22, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(sx, sy, sw, sh);
    };

    drawGreenStrip(xL, yB, xR - xL, bh);
    drawGreenStrip(xL, yF - bh, xR - xL, bh);
    drawGreenStrip(xL, yB + bh, bw, yF - yB - 2 * bh);
    drawGreenStrip(xR - bw, yB + bh, bw, yF - yB - 2 * bh);
  }, maxAniso, true);

  // Build beveled grout & subtle stone undulation heightmap for 512x512 floorMarbleNormal
  const normScale = normSize / floorSize;
  for (let y = 0; y < normSize; y++) {
    for (let x = 0; x < normSize; x++) {
      floorHeight[y * normSize + x] = 0.5 + 0.012 * Math.sin(x * 0.072) * Math.cos(y * 0.072);
    }
  }
  const carveVGrooveX = (gx, halfW, depth, yStart = 0, yEnd = floorSize - 1) => {
    const ix = Math.round(gx * normScale);
    const ys = Math.max(0, Math.round(yStart * normScale));
    const ye = Math.min(normSize - 1, Math.round(yEnd * normScale));
    for (let y = ys; y <= ye; y++) {
      for (let dx = -halfW; dx <= halfW; dx++) {
        const px = ix + dx;
        if (px < 0 || px >= normSize) continue;
        const falloff = 1 - Math.abs(dx) / (halfW + 0.5);
        floorHeight[y * normSize + px] -= depth * falloff * falloff;
      }
    }
  };
  const carveVGrooveY = (gy, halfW, depth, xStart = 0, xEnd = floorSize - 1) => {
    const iy = Math.round(gy * normScale);
    const xs = Math.max(0, Math.round(xStart * normScale));
    const xe = Math.min(normSize - 1, Math.round(xEnd * normScale));
    for (let x = xs; x <= xe; x++) {
      for (let dy = -halfW; dy <= halfW; dy++) {
        const py = iy + dy;
        if (py < 0 || py >= normSize) continue;
        const falloff = 1 - Math.abs(dy) / (halfW + 0.5);
        floorHeight[py * normSize + x] -= depth * falloff * falloff;
      }
    }
  };

  for (let c = 1; c < xColEdgesWorld.length - 1; c++) {
    carveVGrooveX(mapFloorX(xColEdgesWorld[c]), 1, 0.30);
  }
  for (let r = 1; r < zRowEdgesWorld.length - 1; r++) {
    carveVGrooveY(mapFloorY(zRowEdgesWorld[r]), 1, 0.30);
  }
  // Inlay border edge seams
  carveVGrooveX(xL, 1, 0.32, yB, yF);
  carveVGrooveX(xL + bw, 1, 0.32, yB + bh, yF - bh);
  carveVGrooveX(xR - bw, 1, 0.32, yB + bh, yF - bh);
  carveVGrooveX(xR, 1, 0.32, yB, yF);
  carveVGrooveY(yB, 1, 0.32, xL, xR);
  carveVGrooveY(yB + bh, 1, 0.32, xL + bw, xR - bw);
  carveVGrooveY(yF - bh, 1, 0.32, xL + bw, xR - bw);
  carveVGrooveY(yF, 1, 0.32, xL, xR);

  const floorMarbleNormal = heightToNormalTex(floorHeight, normSize, normSize, 1.15, maxAniso, false);

  const floorMarbleRoughness = makeTex(1024, 1024, (ctx, w, h) => {
    const rng = createSeededRng(731);
    const scale = w / floorSize;
    ctx.fillStyle = '#212121'; // Polished porcelain ~0.13 roughness
    ctx.fillRect(0, 0, w, h);

    // Subtle tile-to-tile gloss variation
    for (let r = 0; r < zRowEdgesWorld.length - 1; r++) {
      const y0 = mapFloorY(zRowEdgesWorld[r]) * scale;
      const y1 = mapFloorY(zRowEdgesWorld[r + 1]) * scale;
      for (let c = 0; c < xColEdgesWorld.length - 1; c++) {
        const x0 = mapFloorX(xColEdgesWorld[c]) * scale;
        const x1 = mapFloorX(xColEdgesWorld[c + 1]) * scale;
        const val = 28 + Math.floor(rng() * 14);
        ctx.fillStyle = `rgb(${val},${val},${val})`;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }

    // Honed dark forest-green border slightly satin (~0.23 roughness)
    ctx.fillStyle = '#3b3b3b';
    ctx.fillRect(xL * scale, yB * scale, (xR - xL) * scale, bh * scale);
    ctx.fillRect(xL * scale, (yF - bh) * scale, (xR - xL) * scale, bh * scale);
    ctx.fillRect(xL * scale, (yB + bh) * scale, bw * scale, (yF - yB - 2 * bh) * scale);
    ctx.fillRect((xR - bw) * scale, (yB + bh) * scale, bw * scale, (yF - yB - 2 * bh) * scale);

    // Matte grout joints (~0.80 roughness)
    ctx.strokeStyle = '#cccccc';
    ctx.lineWidth = 2.6;
    for (let c = 1; c < xColEdgesWorld.length - 1; c++) {
      const gx = mapFloorX(xColEdgesWorld[c]) * scale;
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
    }
    for (let r = 1; r < zRowEdgesWorld.length - 1; r++) {
      const gy = mapFloorY(zRowEdgesWorld[r]) * scale;
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }
    ctx.strokeRect(xL * scale, yB * scale, (xR - xL) * scale, (yF - yB) * scale);
    ctx.strokeRect((xL + bw) * scale, (yB + bh) * scale, (xR - xL - 2 * bw) * scale, (yF - yB - 2 * bh) * scale);
  }, maxAniso, false);

  // 2. Wall Plaster Normal Map + Fast Tileable Plaster Noise Pattern + Baked Scalloped Wall Textures
  const plasterSize = 256;
  const plasterH = new Float32Array(plasterSize * plasterSize);
  const pRng = createSeededRng(4242);
  for (let i = 0; i < plasterH.length; i++) {
    const x = i % plasterSize;
    const y = (i / plasterSize) | 0;
    const wave = Math.sin(x * 0.08) * Math.cos(y * 0.08) * 0.14;
    plasterH[i] = 0.5 + wave + (pRng() - 0.5) * 0.32;
  }
  const wallPlasterNormal = heightToNormalTex(plasterH, plasterSize, plasterSize, 0.22, maxAniso, true);
  wallPlasterNormal.repeat.set(6, 4);

  const plasterNoiseCanvas = document.createElement('canvas');
  plasterNoiseCanvas.width = 256;
  plasterNoiseCanvas.height = 256;
  {
    const nCtx = plasterNoiseCanvas.getContext('2d');
    const nImg = nCtx.createImageData(256, 256);
    const nRng = createSeededRng(7331);
    for (let i = 0; i < nImg.data.length; i += 4) {
      const v = Math.round(128 + (nRng() - 0.5) * 28);
      nImg.data[i] = v;
      nImg.data[i + 1] = v;
      nImg.data[i + 2] = v;
      nImg.data[i + 3] = 36;
    }
    nCtx.putImageData(nImg, 0, 0);
  }
  const addPlasterNoise = (ctx, w, h) => {
    const pat = ctx.createPattern(plasterNoiseCanvas, 'repeat');
    if (!pat) return;
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };

  // Left Wall Baked Plaster + Accurate +X Face Scalloped IES Cones + Shelf LEDs + Desk Lamp Glare
  const leftWallBakedTex = makeTex(2048, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#ddd5c7';
    ctx.fillRect(0, 0, w, h);

    // Architectural ceiling/floor AO gradient
    const vert = ctx.createLinearGradient(0, 0, 0, h);
    vert.addColorStop(0.0, '#aba293');
    vert.addColorStop(0.11, '#dad2c4');
    vert.addColorStop(0.84, '#d6cebf');
    vert.addColorStop(1.0, '#9a9183');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, w, h);

    // Corner shadows at back (-Z -> x=w) & front (+Z -> x=0)
    const leftEdgeAO = ctx.createLinearGradient(0, 0, w * 0.08, 0);
    leftEdgeAO.addColorStop(0, 'rgba(72, 66, 56, 0.35)');
    leftEdgeAO.addColorStop(1, 'rgba(72, 66, 56, 0)');
    ctx.fillStyle = leftEdgeAO;
    ctx.fillRect(0, 0, w * 0.1, h);

    const rightEdgeAO = ctx.createLinearGradient(w, 0, w * 0.90, 0);
    rightEdgeAO.addColorStop(0, 'rgba(65, 60, 50, 0.42)');
    rightEdgeAO.addColorStop(1, 'rgba(65, 60, 50, 0)');
    ctx.fillStyle = rightEdgeAO;
    ctx.fillRect(w * 0.88, 0, w * 0.12, h);

    addPlasterNoise(ctx, w, h);

    // Map world Z (-3.48..+3.98) onto BoxGeometry +X face (u=0 at +3.98, u=1 at -3.48)
    const mapZ = (z) => ((3.98 - z) / 7.46) * w;
    const mapY = (y) => ((3.28 - y) / 3.28) * h;

    // 3 crisp scalloped IES downlight washes from ceiling downlights (Z = +2.0, +0.1, -1.8)
    [-1.8, 0.1, 2.0].forEach((zPos) => {
      const cx = mapZ(zPos);
      const peakY = mapY(2.98);

      ctx.save();
      ctx.translate(cx, peakY);
      ctx.scale(1.0, 2.15);
      const outer = ctx.createRadialGradient(0, 42, 8, 0, 82, 205);
      outer.addColorStop(0.0, 'rgba(255, 245, 220, 0.88)');
      outer.addColorStop(0.28, 'rgba(255, 230, 182, 0.50)');
      outer.addColorStop(0.65, 'rgba(255, 214, 154, 0.16)');
      outer.addColorStop(1.0, 'rgba(255, 205, 140, 0.0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(0, 82, 205, 0, Math.PI * 2);
      ctx.fill();

      // Hot parabolic IES core right near ceiling soffit
      const core = ctx.createRadialGradient(0, 16, 4, 0, 32, 78);
      core.addColorStop(0.0, 'rgba(255, 253, 242, 0.90)');
      core.addColorStop(0.5, 'rgba(255, 235, 192, 0.44)');
      core.addColorStop(1.0, 'rgba(255, 220, 165, 0.0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 32, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Floating shelf warm linear under-LED wall washes (Z = +0.86, Y = 2.15 & 1.68)
    const sxCenter = mapZ(0.86);
    const shelfSpan = (1.62 / 7.46) * w;
    [2.15, 1.68].forEach((syWorld) => {
      const syPx = mapY(syWorld);
      // Soft contact shadow directly above shelf line
      const topShadow = ctx.createLinearGradient(0, syPx - 28, 0, syPx);
      topShadow.addColorStop(0, 'rgba(62, 56, 46, 0)');
      topShadow.addColorStop(1, 'rgba(62, 56, 46, 0.20)');
      ctx.fillStyle = topShadow;
      ctx.fillRect(sxCenter - shelfSpan * 0.52, syPx - 28, shelfSpan * 1.04, 28);

      // Warm golden under-shelf LED wall splash
      const ledGrad = ctx.createLinearGradient(0, syPx, 0, syPx + 145);
      ledGrad.addColorStop(0.0, 'rgba(255, 226, 162, 0.82)');
      ledGrad.addColorStop(0.28, 'rgba(255, 196, 114, 0.44)');
      ledGrad.addColorStop(1.0, 'rgba(255, 180, 95, 0)');
      ctx.fillStyle = ledGrad;
      ctx.fillRect(sxCenter - shelfSpan * 0.48, syPx, shelfSpan * 0.96, 145);
    });

    // Desk architect lamp glare on pinboard & wall (Z ~ 1.18, Y ~ 1.16)
    const dx = mapZ(1.14);
    const dy = mapY(1.16);
    const deskGlare = ctx.createRadialGradient(dx, dy, 12, dx, dy, 175);
    deskGlare.addColorStop(0.0, 'rgba(255, 245, 212, 0.72)');
    deskGlare.addColorStop(0.45, 'rgba(255, 218, 154, 0.34)');
    deskGlare.addColorStop(1.0, 'rgba(255, 200, 128, 0)');
    ctx.fillStyle = deskGlare;
    ctx.fillRect(dx - 185, dy - 185, 370, 370);

    // Subtle shadow around sage structural column (Z = -0.35) & entrance door (Z = +2.30)
    const colX = mapZ(-0.35);
    const colAO = ctx.createRadialGradient(colX, h * 0.5, 18, colX, h * 0.5, 90);
    colAO.addColorStop(0, 'rgba(55, 50, 42, 0.24)');
    colAO.addColorStop(1, 'rgba(55, 50, 42, 0)');
    ctx.fillStyle = colAO;
    ctx.fillRect(colX - 95, 40, 190, h - 60);
  }, maxAniso, true);

  // Right Wall Plaster + World-Z Aligned Upper Soffit Scallops & Window Reveal Daylight Bounce
  const rightWallTex = makeTex(1536, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#dbd3c5';
    ctx.fillRect(0, 0, w, h);

    const vert = ctx.createLinearGradient(0, 0, 0, h);
    vert.addColorStop(0.0, '#b5ad9e');
    vert.addColorStop(0.11, '#e1d9cc');
    vert.addColorStop(0.84, '#d8d0c2');
    vert.addColorStop(1.0, '#a39a8b');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, w, h);

    addPlasterNoise(ctx, w, h);

    // Matches room-bed.js applyRightWallWorldUV: u = (worldZ + 3.4) / 7.3, v = worldY / 3.28
    const mapRightZ = (z) => ((z + 3.4) / 7.3) * w;
    const mapRightY = (y) => ((3.28 - y) / 3.28) * h;

    // 3 ceiling downlight scallops along right soffit (Z = -1.80, +0.10, +2.00)
    [-1.80, 0.10, 2.00].forEach((zPos) => {
      const cx = mapRightZ(zPos);
      const peakY = mapRightY(2.96);
      ctx.save();
      ctx.translate(cx, peakY);
      ctx.scale(1.0, 2.0);
      const sg = ctx.createRadialGradient(0, 38, 8, 0, 70, 165);
      sg.addColorStop(0.0, 'rgba(255, 242, 214, 0.72)');
      sg.addColorStop(0.36, 'rgba(255, 226, 178, 0.34)');
      sg.addColorStop(1.0, 'rgba(255, 210, 150, 0.0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 70, 165, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Subtle crisp natural daylight glow around both recessed window openings (Z = -2.25 & +2.25)
    [-2.25, 2.25].forEach((wz) => {
      const wx = mapRightZ(wz);
      const wy = mapRightY(1.57);
      const wg = ctx.createRadialGradient(wx, wy, 30, wx, wy, 230);
      wg.addColorStop(0.0, 'rgba(244, 248, 255, 0.38)');
      wg.addColorStop(0.55, 'rgba(240, 244, 248, 0.15)');
      wg.addColorStop(1.0, 'rgba(240, 244, 248, 0.0)');
      ctx.fillStyle = wg;
      ctx.fillRect(wx - 240, wy - 240, 480, 480);
    });
  }, maxAniso, true);
  rightWallTex.wrapS = THREE.ClampToEdgeWrapping;
  rightWallTex.wrapT = THREE.ClampToEdgeWrapping;

  // Back Sage-Green Wall (#576644 rich earthy sage + corner AO + dual lamp pools + painting accent)
  const backWallBakedTex = makeTex(1536, 1536, (ctx, w, h) => {
    ctx.fillStyle = '#576644';
    ctx.fillRect(0, 0, w, h);

    // Rich architectural corner & ceiling vignette AO
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.16, w * 0.5, h * 0.5, w * 0.78);
    rad.addColorStop(0.0, 'rgba(112, 128, 88, 0.32)');
    rad.addColorStop(0.58, 'rgba(87, 102, 68, 0.0)');
    rad.addColorStop(1.0, 'rgba(26, 32, 20, 0.58)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Top ceiling shadow & bottom floor shadow
    const topAO = ctx.createLinearGradient(0, 0, 0, h * 0.14);
    topAO.addColorStop(0, 'rgba(28, 34, 21, 0.42)');
    topAO.addColorStop(1, 'rgba(28, 34, 21, 0)');
    ctx.fillStyle = topAO;
    ctx.fillRect(0, 0, w, h * 0.14);

    addPlasterNoise(ctx, w, h);

    const mapBackX = (x) => ((x + 1.98) / 3.96) * w;
    const mapBackY = (y) => ((3.28 - y) / 3.28) * h;

    // Top center accent downlight washing above the forest painting
    const topSpotX = mapBackX(-0.04);
    ctx.save();
    ctx.translate(topSpotX, 24);
    ctx.scale(1.05, 1.85);
    const cg = ctx.createRadialGradient(0, 48, 12, 0, 120, 260);
    cg.addColorStop(0.0, 'rgba(255, 240, 198, 0.62)');
    cg.addColorStop(0.45, 'rgba(255, 222, 158, 0.25)');
    cg.addColorStop(1.0, 'rgba(255, 205, 130, 0.0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 120, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Dual bedside lamp upward cone + warm halo pools (X = -1.16 & +1.06, Y = 0.70)
    [-1.16, 1.06].forEach((lx) => {
      const gx = mapBackX(lx);
      const gy = mapBackY(0.70);

      // Wide warm ambient pool
      const lg = ctx.createRadialGradient(gx, gy, 18, gx, gy, 290);
      lg.addColorStop(0.0, 'rgba(255, 224, 152, 0.70)');
      lg.addColorStop(0.38, 'rgba(255, 194, 108, 0.30)');
      lg.addColorStop(1.0, 'rgba(255, 178, 86, 0.0)');
      ctx.fillStyle = lg;
      ctx.fillRect(gx - 300, gy - 300, 600, 600);

      // Upward hourglass shade cone projection onto sage plaster
      ctx.save();
      ctx.translate(gx, gy - 55);
      ctx.scale(0.82, 1.55);
      const cone = ctx.createRadialGradient(0, 20, 10, 0, -45, 190);
      cone.addColorStop(0.0, 'rgba(255, 236, 178, 0.56)');
      cone.addColorStop(0.45, 'rgba(255, 202, 120, 0.22)');
      cone.addColorStop(1.0, 'rgba(255, 180, 90, 0.0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.arc(0, -45, 190, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Subtle soft contact shadow behind framed painting (X=-0.05, Y=2.06) without relying on CSS blur filter
    const artX = mapBackX(-0.05);
    const artY = mapBackY(2.06);
    const artW = (0.84 / 3.96) * w;
    const artH = (0.96 / 3.28) * h;
    for (let s = 4; s >= 1; s--) {
      const pad = s * 10;
      ctx.fillStyle = 'rgba(18, 22, 14, 0.09)';
      ctx.fillRect(artX - artW * 0.5 - pad * 0.5, artY - artH * 0.5 + 8 - pad * 0.3, artW + pad, artH + pad);
    }
  }, maxAniso, true);

  // 3. Tray Ceiling Cove Gradient
  const trayCeilingTex = makeTex(512, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#d3cabd';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.14, w * 0.5, h * 0.5, w * 0.78);
    g.addColorStop(0.0, '#c6bcb0');
    g.addColorStop(0.58, '#ddd0bc');
    g.addColorStop(0.84, '#f8dcb2');
    g.addColorStop(1.0, '#ffe6bc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, maxAniso, true);

  // 4. Straight Refined Dark Chocolate Walnut Color + 512x512 Normal + Roughness
  const walnutColor = makeTex(1024, 1024, (ctx, w, h) => {
    const rng = createSeededRng(1919);
    ctx.fillStyle = '#563720';
    ctx.fillRect(0, 0, w, h);

    // Subtle warm veneer plank banding
    for (let p = 0; p < 8; p++) {
      const y0 = (p / 8) * h;
      ctx.fillStyle = p % 2 === 0 ? 'rgba(98, 63, 35, 0.10)' : 'rgba(34, 19, 9, 0.10)';
      ctx.fillRect(0, y0, w, h / 8);
    }

    // Refined straight-grained quarter-sawn walnut fibers (subtle 1.6..4.0px undulation)
    for (let i = 0; i < 280; i++) {
      const dark = i % 3 !== 0;
      ctx.strokeStyle = dark
        ? `rgba(26, 14, 7, ${(0.16 + rng() * 0.20).toFixed(2)})`
        : `rgba(128, 86, 50, ${(0.12 + rng() * 0.14).toFixed(2)})`;
      ctx.lineWidth = 0.7 + rng() * 1.9;
      const yBase = rng() * h;
      const amp = 1.6 + rng() * 2.4;
      const freq = 1 + Math.floor(rng() * 2);
      const phase = rng() * Math.PI * 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 64) {
        const y = yBase + Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Fine wood vessel pores
    ctx.fillStyle = 'rgba(20, 10, 4, 0.24)';
    for (let p = 0; p < 1800; p++) {
      const px = rng() * w;
      const py = rng() * h;
      const plen = 8 + rng() * 26;
      ctx.fillRect(px, py, plen, 1.0);
    }
  }, maxAniso, true);
  walnutColor.wrapS = walnutColor.wrapT = THREE.RepeatWrapping;

  const walnutNormSize = 512;
  const walnutHeights = new Float32Array(walnutNormSize * walnutNormSize);
  {
    const wRng = createSeededRng(2025);
    for (let y = 0; y < walnutNormSize; y++) {
      for (let x = 0; x < walnutNormSize; x++) {
        const u = x / walnutNormSize;
        const v = y / walnutNormSize;
        const grain =
          Math.sin(v * 95 + Math.sin(u * Math.PI * 2) * 0.85) * 0.22 +
          Math.sin(v * 210 + Math.cos(u * Math.PI * 4) * 0.45) * 0.12;
        const pore = wRng() > 0.94 ? -0.26 : (wRng() - 0.5) * 0.05;
        walnutHeights[y * walnutNormSize + x] = 0.5 + grain + pore;
      }
    }
  }
  const walnutNormal = heightToNormalTex(walnutHeights, walnutNormSize, walnutNormSize, 0.55, maxAniso, true);

  const walnutRoughness = makeTex(512, 512, (ctx, w, h) => {
    const rng = createSeededRng(6161);
    ctx.fillStyle = '#6c6c6c'; // Satin oil-rubbed walnut ~0.42 roughness
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 180; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(135, 135, 135, 0.35)' : 'rgba(82, 82, 82, 0.32)';
      ctx.lineWidth = 1.0 + rng() * 2.4;
      const y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + (rng() - 0.5) * 10, w * 0.67, y + (rng() - 0.5) * 10, w, y);
      ctx.stroke();
    }
  }, maxAniso, false);
  walnutRoughness.wrapS = walnutRoughness.wrapT = THREE.RepeatWrapping;

  // 5. Bookcase Back Panel with Dramatic Warm Amber Top-Down Cubby Gradient
  const bookcaseBackTex = makeTex(512, 1024, (ctx, w, h) => {
    const rng = createSeededRng(9901);
    ctx.fillStyle = '#3f2615';
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical walnut back grain
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(22, 12, 5, 0.28)' : 'rgba(92, 58, 32, 0.16)';
      ctx.lineWidth = 1.5;
      const x = rng() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rng() - 0.5) * 8, h);
      ctx.stroke();
    }

    // Align warm amber under-shelf LED washes to shelf tiers (Y = 3.00, 2.20, 1.48, 0.76 on 0.02..3.02 span)
    const mapShelfY = (y) => ((3.02 - y) / 3.00) * h;
    const tiers = [
      [3.00, 2.24],
      [2.20, 1.52],
      [1.48, 0.80],
      [0.76, 0.10]
    ];
    tiers.forEach(([yTop, yBot]) => {
      const sy = mapShelfY(yTop);
      const ey = mapShelfY(yBot);
      const span = ey - sy;

      const lg = ctx.createLinearGradient(0, sy, 0, ey);
      lg.addColorStop(0.0, 'rgba(255, 224, 154, 0.94)');
      lg.addColorStop(0.14, 'rgba(255, 186, 86, 0.72)');
      lg.addColorStop(0.45, 'rgba(182, 102, 34, 0.34)');
      lg.addColorStop(0.82, 'rgba(42, 22, 10, 0.38)');
      lg.addColorStop(1.0, 'rgba(20, 10, 4, 0.58)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, sy, w, span);

      // Subtle dark horizontal contact crease at side walls
      const edgeVig = ctx.createLinearGradient(0, 0, w, 0);
      edgeVig.addColorStop(0.0, 'rgba(18, 9, 4, 0.42)');
      edgeVig.addColorStop(0.12, 'rgba(18, 9, 4, 0.0)');
      edgeVig.addColorStop(0.88, 'rgba(18, 9, 4, 0.0)');
      edgeVig.addColorStop(1.0, 'rgba(18, 9, 4, 0.42)');
      ctx.fillStyle = edgeVig;
      ctx.fillRect(0, sy, w, span);
    });
  }, maxAniso, true);

  // 6. Linen Normal + Quilted Olive Duvet Normal (512x512) & Color
  const linenSize = 256;
  const linenH = new Float32Array(linenSize * linenSize);
  for (let y = 0; y < linenSize; y++) {
    for (let x = 0; x < linenSize; x++) {
      const wx = Math.sin((x / linenSize) * Math.PI * 64);
      const wy = Math.sin((y / linenSize) * Math.PI * 64);
      const slub = Math.sin((x + y) * 0.28) * 0.08;
      linenH[y * linenSize + x] = 0.5 + 0.24 * wx + 0.24 * wy + slub;
    }
  }
  const linenNormal = heightToNormalTex(linenH, linenSize, linenSize, 0.55, maxAniso, true);
  linenNormal.repeat.set(7, 7);

  const quiltSize = 512;
  const quiltH = new Float32Array(quiltSize * quiltSize);
  for (let y = 0; y < quiltSize; y++) {
    for (let x = 0; x < quiltSize; x++) {
      const u = (x / quiltSize) * 5.0; // 5 horizontal quilted chambers
      const v = (y / quiltSize) * 4.0; // 4 vertical quilted chambers
      const fx = Math.abs((u % 1) - 0.5) * 2;
      const fy = Math.abs((v % 1) - 0.5) * 2;
      const pillow = (1 - Math.pow(fx, 2.4)) * (1 - Math.pow(fy, 2.4));
      const stitch = (Math.sin(x * 1.6) * Math.cos(y * 1.6)) * 0.05;
      const weave = (Math.sin(x * 0.85) + Math.sin(y * 0.85)) * 0.04;
      quiltH[y * quiltSize + x] = 0.25 + pillow * 0.65 + stitch + weave;
    }
  }
  const duvetQuiltNormal = heightToNormalTex(quiltH, quiltSize, quiltSize, 0.72, maxAniso, true);

  const oliveDuvetColor = makeTex(1024, 1024, (ctx, w, h) => {
    const rng = createSeededRng(31415);
    ctx.fillStyle = '#ffffff'; // Multiplied by oliveDuvetMat.color (0x617144)
    ctx.fillRect(0, 0, w, h);

    // Subtle quilted chamber shading + cotton weave mottling
    const cols = 5;
    const rows = 4;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + 0.5) * cw;
        const cy = (r + 0.5) * ch;
        const g = ctx.createRadialGradient(cx, cy, cw * 0.08, cx, cy, cw * 0.65);
        g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
        g.addColorStop(0.75, 'rgba(240, 243, 234, 0.95)');
        g.addColorStop(1.0, 'rgba(205, 212, 195, 0.92)');
        ctx.fillStyle = g;
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }

    // Subtle stitched channel lines
    ctx.strokeStyle = 'rgba(170, 178, 158, 0.48)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([7, 5]);
    for (let c = 1; c < cols; c++) {
      ctx.beginPath(); ctx.moveTo(c * cw, 0); ctx.lineTo(c * cw, h); ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath(); ctx.moveTo(0, r * ch); ctx.lineTo(w, r * ch); ctx.stroke();
    }
    ctx.setLineDash([]);

    // Soft organic fabric micro-variation
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(rng() * w, rng() * h, 14 + rng() * 28, 3);
    }
  }, maxAniso, true);

  // 7. Heavy Braided Jute Rug Color (Warm Oat-Tan #b3946c) & Deep Fiber Normal Map (512x512)
  const juteColorSize = 1024;
  const juteNormSize = 512;
  const juteHeights = new Float32Array(juteNormSize * juteNormSize);
  const juteColor = makeTex(juteColorSize, juteColorSize, (ctx, w, h) => {
    const rng = createSeededRng(7711);
    ctx.fillStyle = '#b3946c';
    ctx.fillRect(0, 0, w, h);

    const numRibs = 58;
    const ribW = w / numRibs;
    for (let c = 0; c < numRibs; c++) {
      const rx = c * ribW;
      const g = ctx.createLinearGradient(rx, 0, rx + ribW, 0);
      g.addColorStop(0.0, '#856744');
      g.addColorStop(0.28, '#ba9c73');
      g.addColorStop(0.55, '#d0b489');
      g.addColorStop(0.85, '#a88960');
      g.addColorStop(1.0, '#785b3a');
      ctx.fillStyle = g;
      ctx.fillRect(rx, 0, ribW + 0.5, h);

      // Diagonal braided herringbone knots running along Z
      const stepY = 12;
      for (let y = 0; y < h; y += stepY) {
        const dir = c % 2 === 0 ? 1 : -1;
        ctx.strokeStyle = rng() > 0.5 ? 'rgba(242, 218, 178, 0.28)' : 'rgba(84, 60, 35, 0.24)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(rx + 2, y + (dir > 0 ? 0 : stepY * 0.5));
        ctx.lineTo(rx + ribW - 2, y + (dir > 0 ? stepY * 0.5 : 0));
        ctx.stroke();
      }
    }

    // Subtle woven end-hem border strips
    ctx.fillStyle = 'rgba(92, 66, 39, 0.28)';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);
    ctx.fillRect(0, 0, 12, h);
    ctx.fillRect(w - 12, 0, 12, h);
  }, maxAniso, true);

  {
    const jRng = createSeededRng(7712);
    const numRibs = 58;
    for (let y = 0; y < juteNormSize; y++) {
      for (let x = 0; x < juteNormSize; x++) {
        const ribPhase = ((x / juteNormSize) * numRibs) % 1;
        const ribIdx = Math.floor((x / juteNormSize) * numRibs);
        const dir = ribIdx % 2 === 0 ? 1 : -1;
        const crown = Math.sin(ribPhase * Math.PI);
        const knot = Math.sin(y * 0.84 + dir * x * 1.30);
        const fuzz = (jRng() - 0.5) * 0.12;
        juteHeights[y * juteNormSize + x] = 0.25 + crown * 0.55 + knot * 0.14 + fuzz;
      }
    }
  }
  const juteNormal = heightToNormalTex(juteHeights, juteNormSize, juteNormSize, 0.85, maxAniso, false);

  // 8. Waxy Botanical Leaf Vein Texture
  const leafVeinTex = makeTex(256, 512, (ctx, w, h) => {
    const rng = createSeededRng(411);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, '#274d17');
    g.addColorStop(0.22, '#3c6e24');
    g.addColorStop(0.5, '#548c32');
    g.addColorStop(0.78, '#3c6e24');
    g.addColorStop(1.0, '#274d17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 42; i++) {
      const rx = rng() * w;
      const ry = rng() * h;
      const rg = ctx.createRadialGradient(rx, ry, 2, rx, ry, 26);
      rg.addColorStop(0, i % 2 === 0 ? 'rgba(115, 165, 65, 0.14)' : 'rgba(22, 48, 14, 0.15)');
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(rx - 28, ry - 28, 56, 56);
    }

    ctx.strokeStyle = 'rgba(135, 184, 82, 0.78)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w / 2, h);
    ctx.lineTo(w / 2, 10);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(118, 168, 70, 0.45)';
    ctx.lineWidth = 1.6;
    for (let y = 38; y < h - 24; y += 28) {
      ctx.beginPath();
      ctx.moveTo(w / 2, y);
      ctx.quadraticCurveTo(w * 0.28, y - 10, 14, y - 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w / 2, y);
      ctx.quadraticCurveTo(w * 0.72, y - 10, w - 14, y - 34);
      ctx.stroke();
    }
  }, maxAniso, true);

  // 9. High-Res 1024x1200 Misty Pine Forest Painting (matching Photo 2)
  const forestArtTex = makeTex(1024, 1200, (ctx, w, h) => {
    const rng = createSeededRng(24680);
    const sky = ctx.createRadialGradient(w * 0.5, h * 0.32, 32, w * 0.5, h * 0.44, w * 0.88);
    sky.addColorStop(0.0, '#f4f6ee');
    sky.addColorStop(0.45, '#d6ded0');
    sky.addColorStop(0.80, '#9aa78d');
    sky.addColorStop(1.0, '#6a765e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    function drawFeatheredPine(cx, baseY, height, width, color, depthAlpha = 1.0) {
      ctx.save();
      ctx.globalAlpha = depthAlpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(2, width * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx, baseY - height);
      ctx.lineTo(cx, baseY);
      ctx.stroke();

      const layers = 24;
      for (let i = 1; i <= layers; i++) {
        const t = i / layers;
        const ly = baseY - height * (1 - t * 0.90);
        const span = width * Math.pow(t, 0.82) * (0.72 + ((i * 7) % 4) * 0.12);
        const droop = span * 0.24;
        ctx.beginPath();
        ctx.moveTo(cx, ly - 14);
        ctx.quadraticCurveTo(cx - span * 0.5, ly + 2, cx - span, ly + droop);
        ctx.lineTo(cx, ly + 4);
        ctx.lineTo(cx + span, ly + droop);
        ctx.quadraticCurveTo(cx + span * 0.5, ly + 2, cx, ly - 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Far misty ridge silhouettes
    for (let i = 0; i < 22; i++) {
      const px = 22 + i * 48 + (rng() - 0.5) * 18;
      const ph = 240 + (i % 4) * 65 + rng() * 45;
      drawFeatheredPine(px, h * 0.72, ph, 38, '#4e5d42', 0.30);
    }

    // Luminous morning valley mist veil
    const mist1 = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.78);
    mist1.addColorStop(0.0, 'rgba(238, 242, 232, 0.0)');
    mist1.addColorStop(0.45, 'rgba(238, 242, 232, 0.74)');
    mist1.addColorStop(0.75, 'rgba(214, 222, 206, 0.42)');
    mist1.addColorStop(1.0, 'rgba(42, 54, 34, 0.25)');
    ctx.fillStyle = mist1;
    ctx.fillRect(0, h * 0.36, w, h * 0.42);

    // Mid-distance pines flanking sunlit trail
    [130, 210, 290, 730, 810, 895].forEach((px, idx) => {
      drawFeatheredPine(px, h * 0.82, 340 + (idx % 3) * 75, 58, '#283420', 0.68);
    });

    // Lower mist wisps across trail head
    const mist2 = ctx.createRadialGradient(w * 0.5, h * 0.66, 20, w * 0.5, h * 0.68, w * 0.42);
    mist2.addColorStop(0.0, 'rgba(242, 245, 234, 0.76)');
    mist2.addColorStop(1.0, 'rgba(242, 245, 234, 0.0)');
    ctx.fillStyle = mist2;
    ctx.fillRect(0, h * 0.48, w, h * 0.38);

    // Foreground dark majestic pine trees framing left and right
    const fgTrees = [
      [34, h * 0.96, 620, 96, '#141d10'],
      [108, h * 0.94, 540, 84, '#1b2615'],
      [196, h * 0.92, 450, 72, '#222f1b'],
      [826, h * 0.92, 460, 72, '#222f1b'],
      [914, h * 0.95, 560, 86, '#1a2515'],
      [992, h * 0.97, 640, 98, '#131b0f']
    ];
    fgTrees.forEach(([tx, ty, th, tw, col]) => drawFeatheredPine(tx, ty, th, tw, col, 0.96));

    // Mossy foreground hills + winding sunlit forest path
    ctx.fillStyle = '#151d11';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.76);
    ctx.quadraticCurveTo(w * 0.32, h * 0.84, w * 0.52, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, h * 0.74);
    ctx.quadraticCurveTo(w * 0.68, h * 0.84, w * 0.50, h);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    const pathGrad = ctx.createLinearGradient(0, h * 0.70, 0, h);
    pathGrad.addColorStop(0.0, 'rgba(240, 244, 224, 0.88)');
    pathGrad.addColorStop(0.45, '#a8b68e');
    pathGrad.addColorStop(1.0, '#62734d');
    ctx.strokeStyle = pathGrad;
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.53, h * 0.71);
    ctx.bezierCurveTo(w * 0.44, h * 0.82, w * 0.66, h * 0.90, w * 0.48, h + 10);
    ctx.stroke();

    // Subtle canvas linen texture over painting
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 6) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  }, maxAniso, true);

  // 10. Embossed Leather / Cloth Book Spine Texture
  const bookSpineTex = makeTex(256, 512, (ctx, w, h) => {
    const rng = createSeededRng(5050);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Subtle cloth weave
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(rng() * w, rng() * h, 10, 2);
    }

    // Spine hinge grooves
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, 0, 22, h);
    ctx.fillRect(w - 22, 0, 22, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(22, 0, 6, h);
    ctx.fillRect(w - 28, 0, 6, h);

    // Embossed gold foil bands & minimal architectural title badge
    ctx.fillStyle = '#d1ae62';
    ctx.fillRect(16, 54, w - 32, 12);
    ctx.fillRect(16, 78, w - 32, 6);
    ctx.fillRect(16, h - 72, w - 32, 12);
    ctx.fillRect(16, h - 92, w - 32, 5);

    ctx.fillStyle = 'rgba(218, 184, 108, 0.88)';
    ctx.fillRect(36, 152, w - 72, 86);
    ctx.strokeStyle = 'rgba(130, 102, 48, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 158, w - 84, 74);
  }, maxAniso, true);

  // 11. Detailed Calendar Pinboard Texture (1024x640)
  const pinboardTex = makeTex(1024, 640, (ctx, w, h) => {
    const rng = createSeededRng(8181);
    ctx.fillStyle = '#f6f1e8';
    ctx.fillRect(0, 0, w, h);

    // Warm desk-lamp highlight gradient from front-right (bottom-left in UVs)
    const lampWash = ctx.createRadialGradient(w * 0.24, h * 0.65, 24, w * 0.28, h * 0.62, w * 0.72);
    lampWash.addColorStop(0.0, 'rgba(255, 250, 232, 0.92)');
    lampWash.addColorStop(0.55, 'rgba(250, 241, 220, 0.45)');
    lampWash.addColorStop(1.0, 'rgba(222, 214, 198, 0.35)');
    ctx.fillStyle = lampWash;
    ctx.fillRect(0, 0, w, h);

    // Crisp calendar header & weekday labels
    ctx.fillStyle = '#4e5846';
    ctx.font = 'bold 28px Georgia, serif';
    ctx.fillText('DECEMBER · STUDIO SCHEDULE', 44, 52);

    ctx.strokeStyle = '#d3cbbd';
    ctx.lineWidth = 2;
    const gx0 = 40;
    const gy0 = 76;
    const gw = w - 80;
    const gh = h - 112;
    ctx.strokeRect(gx0, gy0, gw, gh);

    for (let c = 1; c < 7; c++) {
      const cx = gx0 + (c / 7) * gw;
      ctx.beginPath(); ctx.moveTo(cx, gy0); ctx.lineTo(cx, gy0 + gh); ctx.stroke();
    }
    for (let r = 1; r < 5; r++) {
      const ry = gy0 + (r / 5) * gh;
      ctx.beginPath(); ctx.moveTo(gx0, ry); ctx.lineTo(gx0 + gw, ry); ctx.stroke();
    }

    // Day numbers & micro-notes
    ctx.fillStyle = '#8b8375';
    ctx.font = '15px sans-serif';
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 7; c++) {
        const day = r * 7 + c + 1;
        if (day > 31) continue;
        const cx = gx0 + (c / 7) * gw + 10;
        const cy = gy0 + (r / 5) * gh + 22;
        ctx.fillText(String(day), cx, cy);
        if (rng() > 0.48) {
          ctx.fillStyle = 'rgba(110, 118, 98, 0.32)';
          ctx.fillRect(cx, cy + 12, 46 + rng() * 52, 4);
          ctx.fillRect(cx, cy + 22, 32 + rng() * 44, 4);
          ctx.fillStyle = '#8b8375';
        }
      }
    }

    // Pastel pinned sticky notes with drop shadows + metallic pins
    const notes = [
      [82, 136, 118, 86, '#dce4cc', -0.04],
      [386, 232, 124, 92, '#f1e3bc', 0.03],
      [682, 138, 128, 90, '#d8e3d4', -0.025],
      [540, 396, 114, 84, '#ebe0cc', 0.04]
    ];
    notes.forEach(([nx, ny, nw, nh, col, rot]) => {
      ctx.save();
      ctx.translate(nx + nw / 2, ny + nh / 2);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(40, 36, 28, 0.16)';
      ctx.fillRect(-nw / 2 + 5, -nh / 2 + 6, nw, nh);
      ctx.fillStyle = col;
      ctx.fillRect(-nw / 2, -nh / 2, nw, nh);
      ctx.fillStyle = 'rgba(72, 76, 62, 0.45)';
      ctx.fillRect(-nw / 2 + 14, -nh / 2 + 24, nw - 28, 4);
      ctx.fillRect(-nw / 2 + 14, -nh / 2 + 36, nw - 40, 4);
      ctx.fillRect(-nw / 2 + 14, -nh / 2 + 48, nw - 34, 4);
      // Pushpin dot
      ctx.fillStyle = '#2d332c';
      ctx.beginPath(); ctx.arc(0, -nh / 2 + 10, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }, maxAniso, true);

  // 12. Open Lined Notebook / Sketchbook Pages (1024x768)
  const openBookTex = makeTex(1024, 768, (ctx, w, h) => {
    ctx.fillStyle = '#f5f0e6';
    ctx.fillRect(0, 0, w, h);

    // Center gutter spine shadow & page curvature shading
    const spine = ctx.createLinearGradient(w * 0.44, 0, w * 0.56, 0);
    spine.addColorStop(0.0, 'rgba(130, 120, 102, 0.0)');
    spine.addColorStop(0.44, 'rgba(130, 120, 102, 0.28)');
    spine.addColorStop(0.50, 'rgba(65, 58, 46, 0.52)');
    spine.addColorStop(0.56, 'rgba(130, 120, 102, 0.28)');
    spine.addColorStop(1.0, 'rgba(130, 120, 102, 0.0)');
    ctx.fillStyle = spine;
    ctx.fillRect(w * 0.44, 0, w * 0.12, h);

    // Subtle ruled lines on left & right pages
    ctx.strokeStyle = 'rgba(138, 152, 168, 0.46)';
    ctx.lineWidth = 2;
    for (let y = 76; y < h - 54; y += 36) {
      ctx.beginPath(); ctx.moveTo(52, y); ctx.lineTo(w * 0.46, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * 0.54, y); ctx.lineTo(w - 52, y); ctx.stroke();
    }

    // Faint vertical margin lines
    ctx.strokeStyle = 'rgba(195, 132, 126, 0.34)';
    ctx.beginPath(); ctx.moveTo(96, 48); ctx.lineTo(96, h - 48); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.54 + 44, 48); ctx.lineTo(w * 0.54 + 44, h - 48); ctx.stroke();

    // Subtle handwritten architectural notes & floorplan doodle
    ctx.strokeStyle = 'rgba(55, 58, 52, 0.55)';
    ctx.lineWidth = 2.2;
    [112, 148, 184, 256, 292, 328].forEach((ly, i) => {
      ctx.beginPath();
      ctx.moveTo(114, ly);
      ctx.lineTo(290 + (i % 3) * 48, ly);
      ctx.stroke();
    });
    ctx.strokeRect(w * 0.62, 150, 260, 190);
    ctx.beginPath();
    ctx.moveTo(w * 0.62, 230);
    ctx.lineTo(w * 0.62 + 160, 230);
    ctx.lineTo(w * 0.62 + 160, 340);
    ctx.stroke();
  }, maxAniso, true);

  // 13. Tablet Clock Display Texture (512x384)
  const tabletScreenTex = makeTex(512, 384, (ctx, w, h) => {
    // Matte dark screen glass background
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, '#101419');
    bg.addColorStop(1.0, '#182028');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle architectural sage wallpaper glow
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 16, w * 0.5, h * 0.45, w * 0.55);
    glow.addColorStop(0.0, 'rgba(98, 124, 78, 0.28)');
    glow.addColorStop(1.0, 'rgba(16, 20, 25, 0.0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Sleek border inset
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Crisp digital clock widget ("10:25")
    ctx.fillStyle = '#f2f0ea';
    ctx.textAlign = 'center';
    ctx.font = '600 112px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('10:25', w * 0.5, h * 0.52);

    ctx.fillStyle = '#a8b89b';
    ctx.font = '500 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SUNDAY · DEC 6', w * 0.5, h * 0.66);

    // Minimal warm amber focus pill
    ctx.fillStyle = 'rgba(255, 198, 110, 0.18)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(w * 0.30, h * 0.74, w * 0.40, 34, 17);
    } else {
      ctx.rect(w * 0.30, h * 0.74, w * 0.40, 34);
    }
    ctx.fill();
    ctx.fillStyle = '#ffd594';
    ctx.font = '500 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('STUDIO · 22°C', w * 0.5, h * 0.74 + 23);
  }, maxAniso, true);

  // 14. Soft Radial Contact Shadow & Warm Glow Halo
  const shadowTex = makeTex(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.08, w / 2, h / 2, w * 0.5);
    g.addColorStop(0.0, 'rgba(10, 12, 9, 0.56)');
    g.addColorStop(0.45, 'rgba(10, 12, 9, 0.30)');
    g.addColorStop(0.75, 'rgba(10, 12, 9, 0.10)');
    g.addColorStop(1.0, 'rgba(10, 12, 9, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, maxAniso, true);

  const glowSpriteTex = makeTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * 0.5);
    g.addColorStop(0.0, 'rgba(255, 228, 160, 0.90)');
    g.addColorStop(0.28, 'rgba(255, 198, 105, 0.45)');
    g.addColorStop(0.62, 'rgba(255, 172, 70, 0.12)');
    g.addColorStop(1.0, 'rgba(255, 165, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, maxAniso, true);

  // 15. Woven Linen Lamp Shade Gradient
  const lampShadeTex = makeTex(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#c4ad8b');
    g.addColorStop(0.20, '#ffdfb0');
    g.addColorStop(0.52, '#fff9eb');
    g.addColorStop(0.84, '#ffda9e');
    g.addColorStop(1.0, '#bfa684');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle woven linen slub threads
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(115, 92, 62, 0.08)' : 'rgba(255, 250, 235, 0.06)';
      ctx.fillRect(0, y, w, 1.5);
    }
    for (let x = 0; x < w; x += 6) {
      ctx.fillStyle = 'rgba(110, 88, 58, 0.04)';
      ctx.fillRect(x, 0, 1.2, h);
    }
  }, maxAniso, true);

  return {
    floorMarbleColor,
    floorMarbleRoughness,
    floorMarbleNormal,
    leftWallBakedTex,
    rightWallTex,
    backWallBakedTex,
    wallPlasterNormal,
    trayCeilingTex,
    walnutColor,
    walnutNormal,
    walnutRoughness,
    bookcaseBackTex,
    linenNormal,
    duvetQuiltNormal,
    oliveDuvetColor,
    juteColor,
    juteNormal,
    leafVeinTex,
    forestArtTex,
    bookSpineTex,
    pinboardTex,
    openBookTex,
    tabletScreenTex,
    shadowTex,
    glowSpriteTex,
    lampShadeTex
  };
}

/**
 * Create physically tuned architectural materials from the generated texture dictionary.
 */
export function createMaterials(tex) {
  const leftWallMat = new THREE.MeshStandardMaterial({
    map: tex.leftWallBakedTex,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.90,
    metalness: 0.0
  });

  const rightWallMat = new THREE.MeshStandardMaterial({
    map: tex.rightWallTex,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.90,
    metalness: 0.0
  });

  const backWallMat = new THREE.MeshStandardMaterial({
    map: tex.backWallBakedTex,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.92,
    metalness: 0.0
  });

  const doorSageMat = new THREE.MeshStandardMaterial({
    color: 0x627050,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.06, 0.06),
    roughness: 0.52,
    metalness: 0.02
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xded7cb,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.10, 0.10),
    roughness: 0.92,
    metalness: 0.0
  });

  const trayCeilingMat = new THREE.MeshStandardMaterial({
    map: tex.trayCeilingTex,
    emissive: 0xffe0ad,
    emissiveMap: tex.trayCeilingTex,
    emissiveIntensity: 0.30,
    roughness: 0.84,
    metalness: 0.0
  });

  const medallionMat = new THREE.MeshStandardMaterial({
    color: 0x6c7749,
    roughness: 0.74,
    metalness: 0.02
  });

  const darkMarbleSkirtMat = new THREE.MeshStandardMaterial({
    color: 0x16221b,
    roughness: 0.24,
    metalness: 0.04
  });

  const walnutMat = new THREE.MeshStandardMaterial({
    map: tex.walnutColor,
    normalMap: tex.walnutNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughnessMap: tex.walnutRoughness,
    roughness: 1.0,
    metalness: 0.02
  });

  const bookcaseBackMat = new THREE.MeshStandardMaterial({
    map: tex.bookcaseBackTex,
    normalMap: tex.walnutNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    emissive: 0xffb259,
    emissiveMap: tex.bookcaseBackTex,
    emissiveIntensity: 0.26,
    roughness: 0.56,
    metalness: 0.02
  });

  const blackMetalMat = new THREE.MeshStandardMaterial({
    color: 0x171a1d,
    roughness: 0.34,
    metalness: 0.78
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x8f7146,
    roughness: 0.30,
    metalness: 0.85
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xbcc2ca,
    roughness: 0.26,
    metalness: 0.88
  });

  const whiteSheetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf0ebe1,
    normalMap: tex.linenNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.88,
    sheen: 0.55,
    sheenColor: new THREE.Color(0xfaf6ee),
    sheenRoughness: 0.75
  });

  const oliveDuvetMat = new THREE.MeshPhysicalMaterial({
    color: 0x617144,
    map: tex.oliveDuvetColor,
    normalMap: tex.duvetQuiltNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.86,
    sheen: 0.72,
    sheenColor: new THREE.Color(0x9aae7a),
    sheenRoughness: 0.72
  });

  const sagePillowMat = new THREE.MeshPhysicalMaterial({
    color: 0x54633b,
    normalMap: tex.linenNormal,
    normalScale: new THREE.Vector2(0.40, 0.40),
    roughness: 0.86,
    sheen: 0.68,
    sheenColor: new THREE.Color(0x889c68),
    sheenRoughness: 0.74
  });

  const curtainMat = new THREE.MeshPhysicalMaterial({
    color: 0xf0eadf,
    normalMap: tex.linenNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.88,
    transparent: true,
    opacity: 0.86,
    sheen: 0.65,
    emissive: 0x3e3a32,
    emissiveIntensity: 0.24,
    side: THREE.DoubleSide
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9edff,
    transparent: true,
    opacity: 0.24,
    roughness: 0.06,
    metalness: 0.12,
    reflectivity: 0.9,
    envMapIntensity: 1.4
  });

  const coveLedMat = new THREE.MeshStandardMaterial({
    color: 0xffebbf,
    emissive: 0xffb858,
    emissiveIntensity: 3.0
  });

  const lampShadeMat = new THREE.MeshStandardMaterial({
    map: tex.lampShadeTex,
    emissiveMap: tex.lampShadeTex,
    emissive: 0xffc66e,
    emissiveIntensity: 1.55,
    roughness: 0.78,
    side: THREE.DoubleSide
  });

  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0x9e5e44,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.78,
    metalness: 0.0
  });

  const stonewareMat = new THREE.MeshStandardMaterial({
    color: 0x565148,
    normalMap: tex.wallPlasterNormal,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughness: 0.72,
    metalness: 0.02
  });

  const waxyLeafMat1 = new THREE.MeshPhysicalMaterial({
    map: tex.leafVeinTex,
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.24,
    side: THREE.DoubleSide
  });

  const waxyLeafMat2 = new THREE.MeshPhysicalMaterial({
    map: tex.leafVeinTex,
    color: 0xbde0a0,
    roughness: 0.32,
    metalness: 0.02,
    clearcoat: 0.38,
    clearcoatRoughness: 0.28,
    side: THREE.DoubleSide
  });

  const floorOverlayMat = new THREE.MeshStandardMaterial({
    map: tex.floorMarbleColor,
    normalMap: tex.floorMarbleNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: tex.floorMarbleRoughness,
    roughness: 1.0,
    metalness: 0.04,
    transparent: true,
    opacity: 0.73,
    depthWrite: true
  });

  return {
    leftWallMat,
    rightWallMat,
    backWallMat,
    doorSageMat,
    ceilingMat,
    trayCeilingMat,
    medallionMat,
    darkMarbleSkirtMat,
    walnutMat,
    bookcaseBackMat,
    blackMetalMat,
    bronzeMat,
    brushedSteelMat,
    whiteSheetMat,
    oliveDuvetMat,
    sagePillowMat,
    curtainMat,
    glassMat,
    coveLedMat,
    lampShadeMat,
    terracottaMat,
    stonewareMat,
    waxyLeafMat1,
    waxyLeafMat2,
    floorOverlayMat
  };
}

/**
 * Configure high-contrast architectural lighting & lighting mood preset switcher.
 */
export function setupLighting(scene, renderer) {
  const hemiLight = new THREE.HemisphereLight(0xf6ead6, 0x26231d, 0.22);
  scene.add(hemiLight);

  // Invisible roof shadow blocker prevents DirectionalLight from leaking over top of 3.28m right wall
  // (toggled off during SSAOPass so Top-Down cutaway view gets clean floor AO)
  const roofShadowBlocker = new THREE.Mesh(
    new THREE.PlaneGeometry(4.20, 7.70),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
  );
  roofShadowBlocker.rotation.x = -Math.PI / 2;
  roofShadowBlocker.position.set(0, 3.29, 0.25);
  roofShadowBlocker.castShadow = true;
  roofShadowBlocker.receiveShadow = false;
  scene.add(roofShadowBlocker);
  scene.userData.roofShadowBlocker = roofShadowBlocker;

  // Sunlit shaft streaming through +X windows with crisp 2048 soft foliage shadows
  const sunLight = new THREE.DirectionalLight(0xffebc8, 1.95);
  sunLight.position.set(6.2, 2.65, 0.40);
  sunLight.target.position.set(-0.4, 1.0, 0.1);
  scene.add(sunLight.target);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 16;
  sunLight.shadow.camera.left = -4.5;
  sunLight.shadow.camera.right = 4.5;
  sunLight.shadow.camera.top = 4.5;
  sunLight.shadow.camera.bottom = -4.5;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.015;
  sunLight.shadow.radius = 4.5;
  scene.add(sunLight);

  // Cool-sky daylight bounces from rear & front +X windows to illuminate Dracaena & bookcase edges
  const windowBounceLight = new THREE.PointLight(0xdceeff, 0.56, 5.2, 1.55);
  windowBounceLight.position.set(1.75, 1.65, -0.45);
  scene.add(windowBounceLight);

  const frontWindowBounceLight = new THREE.PointLight(0xe6f2ff, 0.92, 4.8, 1.45);
  frontWindowBounceLight.position.set(1.75, 1.55, 2.25);
  scene.add(frontWindowBounceLight);

  const coveFillLight = new THREE.PointLight(0xffd7a0, 0.96, 9.0, 1.45);
  coveFillLight.position.set(-0.04, 2.86, -0.25);
  scene.add(coveFillLight);

  const leftBedLampLight = new THREE.PointLight(0xffbb5c, 2.05, 3.8, 1.55);
  leftBedLampLight.position.set(-1.16, 0.88, -3.06);
  scene.add(leftBedLampLight);

  const rightBedLampLight = new THREE.PointLight(0xffbb5c, 2.05, 3.8, 1.55);
  rightBedLampLight.position.set(1.06, 0.88, -3.06);
  scene.add(rightBedLampLight);

  const deskLampLight = new THREE.PointLight(0xffca7a, 2.15, 3.4, 1.55);
  deskLampLight.position.set(-1.52, 1.12, 1.24);
  scene.add(deskLampLight);

  const shelfLight = new THREE.PointLight(0xffbc5e, 1.55, 3.5, 1.55);
  shelfLight.position.set(-1.42, 1.88, 0.86);
  scene.add(shelfLight);

  const bookcaseLight1 = new THREE.PointLight(0xffb04c, 1.85, 3.5, 1.45);
  bookcaseLight1.position.set(1.38, 1.72, -0.80);
  scene.add(bookcaseLight1);

  const bookcaseLight2 = new THREE.PointLight(0xffb04c, 1.85, 3.5, 1.45);
  bookcaseLight2.position.set(1.38, 1.72, 1.00);
  scene.add(bookcaseLight2);

  const lights = {
    hemiLight,
    sunLight,
    coveFillLight,
    leftBedLampLight,
    rightBedLampLight,
    deskLampLight,
    shelfLight,
    bookcaseLight1,
    bookcaseLight2
  };

  function setLightingPreset(val) {
    if (val === 'day') {
      sunLight.color.setHex(0xfff4e0);
      sunLight.intensity = 2.70;
      hemiLight.intensity = 0.44;
      windowBounceLight.intensity = 0.95;
      frontWindowBounceLight.intensity = 1.35;
      coveFillLight.intensity = 0.98;
      leftBedLampLight.intensity = 1.25;
      rightBedLampLight.intensity = 1.25;
      deskLampLight.intensity = 1.45;
      shelfLight.intensity = 1.15;
      bookcaseLight1.intensity = 1.35;
      bookcaseLight2.intensity = 1.35;
      scene.environmentIntensity = 0.60;
      renderer.toneMappingExposure = 1.08;
    } else if (val === 'night') {
      sunLight.color.setHex(0x88a6d6);
      sunLight.intensity = 0.24;
      hemiLight.intensity = 0.12;
      windowBounceLight.intensity = 0.12;
      frontWindowBounceLight.intensity = 0.16;
      coveFillLight.intensity = 0.65;
      leftBedLampLight.intensity = 2.40;
      rightBedLampLight.intensity = 2.40;
      deskLampLight.intensity = 2.45;
      shelfLight.intensity = 1.85;
      bookcaseLight1.intensity = 2.15;
      bookcaseLight2.intensity = 2.15;
      scene.environmentIntensity = 0.20;
      renderer.toneMappingExposure = 0.98;
    } else {
      // 'warm' — default Warm Architectural matching Photo 1 & 2
      sunLight.color.setHex(0xffebc8);
      sunLight.intensity = 1.95;
      hemiLight.intensity = 0.22;
      windowBounceLight.intensity = 0.56;
      frontWindowBounceLight.intensity = 0.92;
      coveFillLight.intensity = 0.96;
      leftBedLampLight.intensity = 2.05;
      rightBedLampLight.intensity = 2.05;
      deskLampLight.intensity = 2.15;
      shelfLight.intensity = 1.55;
      bookcaseLight1.intensity = 1.85;
      bookcaseLight2.intensity = 1.85;
      scene.environmentIntensity = 0.42;
      renderer.toneMappingExposure = 1.04;
    }
    renderer.shadowMap.needsUpdate = true;
  }

  return { lights, setLightingPreset };
}
