import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

let _cachedShadowTex = null;
let _cachedGlowTex = null;
let _cachedLeafTex = null;
let _cachedLeafMat1 = null;
let _cachedLeafMat2 = null;
let _cachedSoilMat = null;

function makeCanvasTex(w, h, drawFn, isColor = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function getShadowTex() {
  if (_cachedShadowTex) return _cachedShadowTex;
  _cachedShadowTex = makeCanvasTex(256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, w * 0.08, cx, cy, w * 0.5);
    g.addColorStop(0.0, 'rgba(10, 12, 9, 0.56)');
    g.addColorStop(0.45, 'rgba(10, 12, 9, 0.30)');
    g.addColorStop(0.75, 'rgba(10, 12, 9, 0.10)');
    g.addColorStop(1.0, 'rgba(10, 12, 9, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, true);
  return _cachedShadowTex;
}

function getGlowTex() {
  if (_cachedGlowTex) return _cachedGlowTex;
  _cachedGlowTex = makeCanvasTex(128, 128, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, w * 0.5);
    g.addColorStop(0.0, 'rgba(255, 228, 160, 0.90)');
    g.addColorStop(0.28, 'rgba(255, 198, 105, 0.45)');
    g.addColorStop(0.62, 'rgba(255, 172, 70, 0.12)');
    g.addColorStop(1.0, 'rgba(255, 165, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, true);
  return _cachedGlowTex;
}

function getFallbackLeafAssets() {
  if (!_cachedLeafTex) {
    _cachedLeafTex = makeCanvasTex(256, 512, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0.0, '#274d17');
      g.addColorStop(0.22, '#3c6e24');
      g.addColorStop(0.5, '#548c32');
      g.addColorStop(0.78, '#3c6e24');
      g.addColorStop(1.0, '#274d17');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Subtle mottled chlorophyll variation
      for (let i = 0; i < 45; i++) {
        const rx = ((i * 53) % 100) / 100 * w;
        const ry = ((i * 89) % 100) / 100 * h;
        const rg = ctx.createRadialGradient(rx, ry, 2, rx, ry, 24);
        rg.addColorStop(0, i % 2 === 0 ? 'rgba(115, 165, 65, 0.14)' : 'rgba(25, 52, 14, 0.16)');
        rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rg;
        ctx.fillRect(rx - 26, ry - 26, 52, 52);
      }

      // Central midrib & curved lateral veins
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
    }, true);
  }

  if (!_cachedLeafMat1) {
    _cachedLeafMat1 = new THREE.MeshPhysicalMaterial({
      map: _cachedLeafTex,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide
    });
  }
  if (!_cachedLeafMat2) {
    _cachedLeafMat2 = new THREE.MeshPhysicalMaterial({
      map: _cachedLeafTex,
      color: 0xbde0a0,
      roughness: 0.32,
      metalness: 0.02,
      clearcoat: 0.38,
      clearcoatRoughness: 0.28,
      side: THREE.DoubleSide
    });
  }
  if (!_cachedSoilMat) {
    _cachedSoilMat = new THREE.MeshStandardMaterial({
      color: 0x22170e,
      roughness: 0.96,
      metalness: 0.0
    });
  }
  return {
    leafMat1: _cachedLeafMat1,
    leafMat2: _cachedLeafMat2,
    soilMat: _cachedSoilMat
  };
}

/**
 * Create sculpted 3D curved botanical leaf geometry with midrib arch, V-fold, and lanceolate taper.
 */
export function makeCurvedLeafGeo() {
  const geo = new THREE.PlaneGeometry(0.082, 0.24, 6, 12);
  geo.translate(0, 0.12, 0); // Pivot cleanly at petiole stem base
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / 0.24));

    // Narrow petiole base widening to mid-belly, tapering sharply to tip
    const petiole = t < 0.08 ? 0.22 + (t / 0.08) * 0.78 : 1.0;
    const widthEnv = Math.sin(Math.pow(t, 0.56) * Math.PI) * (1.06 - 0.18 * t);
    const taper = Math.max(0.02, widthEnv * petiole * 1.30 + 0.03 * (1 - t));
    const nx = x * taper;

    // Natural upward lift near base transitioning into smooth gravity-arched tip droop
    const archY = y - 0.036 * Math.pow(t, 2.25);
    const archZ = 0.012 * Math.sin(t * Math.PI * 0.65) - 0.072 * Math.pow(t, 2.05);

    // V-fold trough along central midrib + subtle blade edge camber & organic twist
    const midribV = Math.abs(nx) * 0.28;
    const edgeCamber = -0.003 * Math.pow(nx / 0.04, 2) * t;
    const organicTwist = 0.004 * (nx / 0.04) * Math.sin(t * Math.PI);

    pos.setXYZ(i, nx, archY, archZ + midribV + edgeCamber + organicTwist);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Create geometry, prop, shadow, and lighting-halo helpers bound to a scene & collider list.
 */
export function createHelpers(scene, colliders, tex = null, mats = null) {
  const curvedLeafGeo = makeCurvedLeafGeo();
  const fallback = getFallbackLeafAssets();
  const leafMat1 = mats?.waxyLeafMat1 || fallback.leafMat1;
  const leafMat2 = mats?.waxyLeafMat2 || fallback.leafMat2;
  const soilMat = fallback.soilMat;
  const shadowTex = tex?.shadowTex || getShadowTex();
  const glowTex = tex?.glowSpriteTex || getGlowTex();

  function box(w, h, d, x, y, z, mat, cast = true, recv = true, solid = false, parent = scene) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = recv;
    parent.add(m);
    if (solid && colliders) {
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    }
    return m;
  }

  function rbox(w, h, d, r, x, y, z, mat, cast = true, recv = true, solid = false, parent = scene) {
    const safeR = Math.min(r, Math.min(w, h, d) * 0.45);
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, safeR), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = recv;
    parent.add(m);
    if (solid && colliders) {
      colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    }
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

  function buildSoftPillow(w, h, d, x, y, z, mat, parent = scene) {
    const geo = new THREE.BoxGeometry(w, h, d, 18, 18, 6);
    const pos = geo.attributes.position;
    const hw = w / 2;
    const hh = h / 2;
    const hd = d / 2;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);

      const nx = vx / hw;
      const ny = vy / hh;
      const nz = vz / hd;
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);

      // Plump corner ear pinches + gentle waist tuck along mid-edges
      const cornerness = Math.pow(ax * ay, 1.35);
      const midEdgeX = (1 - ay * ay) * ax * ax;
      const midEdgeY = (1 - ax * ax) * ay * ay;
      const px = vx * (1 + 0.065 * cornerness - 0.045 * midEdgeY);
      const py = vy * (1 + 0.075 * cornerness - 0.045 * midEdgeX);

      // Tapered pillow edge + plump belly + perimeter seam welt bevel
      const edgeDist = Math.max(ax, ay);
      const edgeEnv = Math.max(0.14, (1 - 0.44 * ax * ax) * (1 - 0.44 * ay * ay));
      const centerPuff = 1.0 + 0.46 * (1 - ax * ax) * (1 - ay * ay);
      const seamBevel = 1.0 - 0.22 * Math.exp(-Math.pow((edgeDist - 0.91) / 0.055, 2));

      // Subtle center tension creases & diagonal folds radiating from corner ears
      const tensionCrease =
        0.0085 * Math.sin(nx * 5.4 + ny * 0.8) * (1 - ay * ay) +
        0.0065 * Math.cos(ny * 4.6) * (1 - ax * ax);
      const cornerCrease =
        0.0075 * Math.sin((ax - ay) * 9.0) * Math.pow(ax * ay, 0.8) * (1 - 0.28 * edgeDist);

      const zSign = vz >= 0 ? 1 : -1;
      const faceWeight = 0.35 + 0.65 * Math.abs(nz);
      const pz = vz * edgeEnv * centerPuff * seamBevel + (tensionCrease + cornerCrease) * faceWeight * zSign;

      pos.setXYZ(i, px, py, pz);
    }

    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function buildPlant(x, y, z, potMat, potR, potH, count = 18, scale = 1.0, parent = scene) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    // Tapered pot + subtle top rim lip + dark recessed potting soil
    cyl(potR, potR * 0.78, potH, 0, potH / 2, 0, potMat, true, true, 24, false, group);
    cyl(potR * 1.03, potR * 1.01, potH * 0.11, 0, potH - potH * 0.055, 0, potMat, true, true, 24, false, group);
    cyl(potR * 0.89, potR * 0.89, 0.012, 0, potH - 0.011, 0, soilMat, false, true, 20, false, group);

    const goldenAngle = 2.39996323;
    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0.5;
      const angle = i * goldenAngle + ((i % 3) - 1) * 0.14;
      const tier = i % 4;
      const radDist = potR * (0.14 + frac * 0.42);
      const lx = Math.cos(angle) * radDist;
      const lz = Math.sin(angle) * radDist;
      const ly = potH + (0.008 + (1 - frac) * 0.038) * scale;

      const isYoungShoot = frac < 0.32;
      const leaf = new THREE.Mesh(curvedLeafGeo, isYoungShoot || i % 2 === 1 ? leafMat2 : leafMat1);
      const leafScale = scale * (0.76 + (1 - Math.abs(frac - 0.5)) * 0.32 + (i % 3) * 0.06);
      leaf.scale.set(leafScale * (isYoungShoot ? 0.88 : 1.04), leafScale, leafScale);
      leaf.position.set(lx, ly, lz);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = -angle + Math.PI / 2;
      leaf.rotation.x = 0.18 + frac * 0.68 + tier * 0.04;
      leaf.rotation.z = ((i % 5) - 2) * 0.06;
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      group.add(leaf);
    }

    parent.add(group);
    return group;
  }

  function addShadow(x, z, w, d, op = 0.76, y = 0.004, parent = scene) {
    const mat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: op,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 1;
    parent.add(m);
    return m;
  }

  function addGlowHalo(x, y, z, scale = 0.55, color = 0xffc66e, opacity = 0.55, parent = scene) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    parent.add(sp);
    return sp;
  }

  return {
    box,
    rbox,
    cyl,
    buildSoftPillow,
    curvedLeafGeo,
    buildPlant,
    addShadow,
    addGlowHalo
  };
}
