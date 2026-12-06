import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Remap interior (-X facing) UVs on a BoxGeometry along world Z [-3.4..+3.9] and Y [0..3.28]
 * so baked wall textures line up seamlessly across segmented window piers and headers.
 */
function applyRightWallWorldUV(geo, w, h, d, cx, cy, cz) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const nx = norm.getX(i);
    const worldZ = cz + pos.getZ(i);
    const worldY = cy + pos.getY(i);
    if (nx < -0.5) {
      uv.setXY(i, (worldZ + 3.4) / 7.3, worldY / 3.28);
    } else {
      // Prevent side window-reveal faces from squishing the entire 7.3m wall lightmap
      const revealZ = Math.max(-3.4, Math.min(3.9, worldZ + pos.getX(i) * 0.4));
      uv.setXY(i, (revealZ + 3.4) / 7.3, worldY / 3.28);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Build a bright daylight exterior sky + sunlit foliage cyclorama texture
 * so window views radiate crisp natural daylight rather than dark void.
 */
function createExteriorBackdropMat() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#eff6fc');
  g.addColorStop(0.38, '#e3efe4');
  g.addColorStop(0.62, '#c5dcb5');
  g.addColorStop(0.84, '#92b974');
  g.addColorStop(1.0, '#6a934c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sunlit bokeh canopy dapple
  for (let i = 0; i < 65; i++) {
    const x = (i * 79) % 512;
    const y = 210 + ((i * 53) % 270);
    const r = 24 + (i % 5) * 14;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, i % 2 === 0 ? 'rgba(218, 240, 178, 0.55)' : 'rgba(116, 162, 78, 0.45)');
    rg.addColorStop(1, 'rgba(140, 180, 100, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
}

function buildFloorAndWalls({ scene, mats, helpers, colliders }) {
  const { box, rbox } = helpers;

  // High-res planar mirror reflector under semi-transparent marble tile overlay (exact 3.8x7.3 UV span)
  const reflector = new Reflector(new THREE.PlaneGeometry(3.80, 7.30), {
    clipBias: 0.003,
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0xc6bfb2
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0.0, 0.25);
  scene.add(reflector);

  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.80, 7.30), mats.floorOverlayMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(0, 0.002, 0.25);
  floorMesh.receiveShadow = true;
  floorMesh.castShadow = false;
  scene.add(floorMesh);

  // Back Sage-Green Accent Wall (Z = -3.40) + Dark Green Marble Skirting
  box(3.96, 3.28, 0.16, 0, 1.64, -3.48, mats.backWallMat, true, true, true);
  rbox(3.80, 0.09, 0.022, 0.004, 0, 0.045, -3.392, mats.darkMarbleSkirtMat, false, true, false);

  // Left Cream Wall (X = -1.90) + Sage Structural Column + Continuous Skirting (stops cleanly at door casing)
  box(0.16, 3.28, 7.46, -1.98, 1.64, 0.25, mats.leftWallMat, true, true, true);
  rbox(0.145, 3.05, 0.22, 0.005, -1.83, 1.525, -0.35, mats.doorSageMat, true, true, true);

  // Left skirting spans: rear of column, column wrap, desk zone, and foreground past door
  rbox(0.022, 0.09, 2.94, 0.004, -1.892, 0.045, -1.93, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.022, 0.09, 0.23, 0.004, -1.752, 0.045, -0.35, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.15, 0.09, 0.02, 0.004, -1.825, 0.045, -0.465, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.15, 0.09, 0.02, 0.004, -1.825, 0.045, -0.235, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.022, 0.09, 2.04, 0.004, -1.892, 0.045, 0.785, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.022, 0.09, 1.15, 0.004, -1.892, 0.045, 3.375, mats.darkMarbleSkirtMat, false, true, false);

  // Right Cream Wall Piers (0.26m thick for deep realistic window reveals, X = +1.90..+2.16)
  const addRightWallBlock = (w, h, d, x, y, z, solid) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (mats.rightWallMat?.map) applyRightWallWorldUV(geo, w, h, d, x, y, z);
    const m = new THREE.Mesh(geo, mats.rightWallMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    if (solid) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    return m;
  };

  addRightWallBlock(0.26, 3.28, 0.63, 2.03, 1.64, -3.165, true);
  addRightWallBlock(0.26, 3.28, 3.30, 2.03, 1.64, 0.00, true);
  addRightWallBlock(0.26, 3.28, 1.13, 2.03, 1.64, 3.415, true);

  // Right wall dark marble skirting outside the 2.70m built-in wardrobe
  rbox(0.022, 0.09, 2.15, 0.004, 1.892, 0.045, -2.325, mats.darkMarbleSkirtMat, false, true, false);
  rbox(0.022, 0.09, 2.48, 0.004, 1.892, 0.045, 2.69, mats.darkMarbleSkirtMat, false, true, false);

  // Invisible front walk boundary behind starting eye-level camera
  colliders.push({ minX: -2.0, maxX: 2.0, minZ: 3.85, maxZ: 4.05 });

  return { reflector, addRightWallBlock };
}

function buildSculptedDoor({ scene, mats, helpers }) {
  const { box, rbox, cyl } = helpers;
  const doorGroup = new THREE.Group();
  const zC = 2.30;

  // Step 1: Outer chamfered walnut architrave casing (Z = 1.81..2.79, clear of switch plate at Z = 1.72)
  rbox(0.056, 2.35, 0.066, 0.010, -1.872, 1.175, zC - 0.457, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.056, 2.35, 0.066, 0.010, -1.872, 1.175, zC + 0.457, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.060, 0.068, 0.980, 0.010, -1.870, 2.316, zC, mats.walnutMat, true, true, false, doorGroup);

  // Step 2: Mid-tier beveled inner trim step
  rbox(0.042, 2.27, 0.028, 0.006, -1.879, 1.135, zC - 0.416, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.042, 2.27, 0.028, 0.006, -1.879, 1.135, zC + 0.416, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.042, 0.030, 0.860, 0.006, -1.879, 2.266, zC, mats.walnutMat, true, true, false, doorGroup);

  // Step 3: Recessed jamb stop
  rbox(0.028, 2.24, 0.018, 0.004, -1.886, 1.12, zC - 0.395, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.028, 2.24, 0.018, 0.004, -1.886, 1.12, zC + 0.395, mats.walnutMat, true, true, false, doorGroup);
  rbox(0.028, 0.018, 0.808, 0.004, -1.886, 2.241, zC, mats.walnutMat, true, true, false, doorGroup);

  // Main solid walnut door leaf (clear of wall face at -1.90)
  rbox(0.030, 2.228, 0.780, 0.004, -1.882, 1.115, zC, mats.walnutMat, true, true, false, doorGroup);

  // Twin recessed + raised beveled door panels (upper tall panel + lower panel)
  const addDoorPanel = (yCenter, panelH, panelW) => {
    const railThick = 0.028;
    const xMolding = -1.864;
    // Chamfered molding surround around recessed shadow channel
    rbox(0.016, panelH, railThick, 0.005, xMolding, yCenter, zC - panelW / 2 + railThick / 2, mats.walnutMat, true, true, false, doorGroup);
    rbox(0.016, panelH, railThick, 0.005, xMolding, yCenter, zC + panelW / 2 - railThick / 2, mats.walnutMat, true, true, false, doorGroup);
    rbox(0.016, railThick, panelW, 0.005, xMolding, yCenter + panelH / 2 - railThick / 2, zC, mats.walnutMat, true, true, false, doorGroup);
    rbox(0.016, railThick, panelW, 0.005, xMolding, yCenter - panelH / 2 + railThick / 2, zC, mats.walnutMat, true, true, false, doorGroup);
    // Raised beveled center panel floating inside molding
    rbox(0.014, panelH - railThick * 2.5, panelW - railThick * 2.5, 0.006, -1.863, yCenter, zC, mats.walnutMat, true, true, false, doorGroup);
  };
  addDoorPanel(1.62, 0.90, 0.54);
  addDoorPanel(0.56, 0.74, 0.54);

  // Matte bronze/brass lever handle, escutcheon backplate, keyhole & barrel hinges
  const handleMat = mats.bronzeMat || mats.brushedSteelMat;
  const hZ = zC - 0.320;
  rbox(0.008, 0.19, 0.042, 0.003, -1.864, 1.03, hZ, handleMat, true, true, false, doorGroup);
  const spindle = cyl(0.009, 0.010, 0.042, -1.842, 1.075, hZ, handleMat, true, false, 16, false, doorGroup);
  spindle.rotation.z = Math.PI / 2;
  rbox(0.015, 0.018, 0.125, 0.006, -1.820, 1.075, hZ + 0.052, handleMat, true, true, false, doorGroup);
  box(0.005, 0.022, 0.007, -1.859, 0.985, hZ, mats.blackMetalMat, false, false, false, doorGroup);

  [0.36, 1.15, 1.94].forEach((hy) => {
    cyl(0.006, 0.006, 0.085, -1.865, hy, zC + 0.388, handleMat, true, false, 12, false, doorGroup);
  });

  scene.add(doorGroup);
}

function buildExteriorAndWindows({ scene, mats, helpers, addRightWallBlock }) {
  const { box, rbox, cyl } = helpers;

  // Bright daylight sky + garden backdrop placed cleanly behind sunLight (X = 7.4 > sunLight.x = 6.2)
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 12.0), createExteriorBackdropMat());
  skyPlane.rotation.y = -Math.PI / 2;
  skyPlane.position.set(7.4, 2.8, 0.25);
  skyPlane.castShadow = false;
  skyPlane.receiveShadow = false;
  scene.add(skyPlane);

  const gardenGround = new THREE.Mesh(
    new THREE.PlaneGeometry(9.0, 18.0),
    new THREE.MeshStandardMaterial({ color: 0x6b9748, roughness: 0.90 })
  );
  gardenGround.rotation.x = -Math.PI / 2;
  gardenGround.position.set(6.2, -0.02, 0.25);
  gardenGround.receiveShadow = true;
  scene.add(gardenGround);

  const exteriorLeafMat = mats.waxyLeafMat1.clone();
  exteriorLeafMat.emissive = new THREE.Color(0x3b6120);
  exteriorLeafMat.emissiveIntensity = 0.42;

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.92 });
  const buildOutdoorTree = (tx, tz, scale = 1.0) => {
    const safeTx = Math.max(3.35, tx);
    cyl(0.055 * scale, 0.09 * scale, 1.55 * scale, safeTx, 0.77 * scale, tz, barkMat, true, false);
    const branches = [
      [-0.20, 1.52, -0.24, 0.48, 0.38],
      [0.16, 1.70, 0.26, -0.44, -0.32],
      [-0.24, 1.88, 0.18, 0.34, -0.46],
      [0.12, 2.04, -0.18, -0.30, 0.36],
      [-0.10, 2.22, 0.06, 0.22, -0.20]
    ];
    branches.forEach(([bx, by, bz, rz, rx]) => {
      const br = cyl(0.018 * scale, 0.036 * scale, 0.85 * scale, Math.max(2.75, safeTx + bx * scale), by * scale, tz + bz * scale, barkMat, true, false);
      br.rotation.set(rx, 0, rz);
    });

    const leafCount = 260;
    const inst = new THREE.InstancedMesh(helpers.curvedLeafGeo, exteriorLeafMat, leafCount);
    const dummy = new THREE.Object3D();
    const c1 = new THREE.Color(0x5da038);
    const c2 = new THREE.Color(0x82c44c);
    const c3 = new THREE.Color(0x457828);
    for (let i = 0; i < leafCount; i++) {
      const b = branches[i % branches.length];
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = (0.10 + ((i * 19) % 100) / 100 * 0.56) * scale;
      const lx = Math.max(2.45, safeTx + b[0] * 1.45 * scale + Math.cos(ang) * rad);
      dummy.position.set(
        lx,
        (b[1] + 0.18 + (((i * 31) % 100) / 100 - 0.46) * 0.78) * scale,
        tz + b[2] * 1.45 * scale + Math.sin(ang) * rad
      );
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(-(0.36 + (i % 5) * 0.18), ang, ((i % 3) - 1) * 0.25);
      const sc = (0.95 + ((i * 13) % 100) / 100 * 0.72) * scale;
      dummy.scale.set(sc, sc * 1.25, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, i % 3 === 0 ? c2 : (i % 2 === 0 ? c1 : c3));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = false;
    scene.add(inst);
  };

  // Continuous sinusoidal pleated sheer curtains with tapered top gather
  const buildPleatedCurtain = (x, zStart, widthZ, heightY) => {
    const geo = new THREE.PlaneGeometry(widthZ, heightY, 44, 18);
    geo.rotateY(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const u = (z + widthZ / 2) / widthZ; // 0..1 across panel
      const v = (y + heightY / 2) / heightY; // 0 bottom .. 1 top
      const amp = 0.020 + (1 - v) * 0.018;
      const wave =
        (Math.sin(u * Math.PI * 12) + 0.26 * Math.sin(u * Math.PI * 24 + 0.6)) * amp;
      // Subtle top gather pinch toward center of panel
      const gatherZ = z * (1 - 0.10 * smoothstep(0.75, 1.0, v));
      pos.setXYZ(i, pos.getX(i) + wave, y, gatherZ);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mats.curtainMat);
    m.position.set(x, heightY / 2 + 0.02, zStart + widthZ / 2);
    m.castShadow = false;
    m.receiveShadow = true;
    scene.add(m);
  };

  const buildWindow = (zCenter, isFront) => {
    const wW = 1.20;
    const winX = 2.13;

    // Lower & upper window reveal walls flush with 0.26m thick right wall
    addRightWallBlock(0.26, 0.72, wW, 2.03, 0.36, zCenter, true);
    addRightWallBlock(0.26, 0.86, wW, 2.03, 2.85, zCenter, false);

    // Beveled cream stone window sill
    rbox(0.29, 0.028, wW + 0.04, 0.006, 2.025, 0.724, zCenter, mats.ceilingMat, true, true, false);

    // Black powder-coated outer casement frame
    rbox(0.055, 1.68, 0.044, 0.004, winX, 1.57, zCenter - wW / 2 + 0.022, mats.blackMetalMat);
    rbox(0.055, 1.68, 0.044, 0.004, winX, 1.57, zCenter + wW / 2 - 0.022, mats.blackMetalMat);
    rbox(0.055, 0.044, wW, 0.004, winX, 0.752, zCenter, mats.blackMetalMat);
    rbox(0.055, 0.044, wW, 0.004, winX, 2.388, zCenter, mats.blackMetalMat);

    // 3x4 casement grid muntins (2 vertical dividers + 3 horizontal transoms) + latch handle
    [-0.195, 0.195].forEach((dz) => box(0.032, 1.62, 0.024, winX, 1.57, zCenter + dz, mats.blackMetalMat));
    [1.15, 1.57, 1.99].forEach((dy) => box(0.032, 0.024, wW - 0.04, winX, dy, zCenter, mats.blackMetalMat));
    rbox(0.020, 0.055, 0.014, 0.003, winX - 0.024, 1.57, zCenter + 0.195, mats.blackMetalMat);

    // Clear glazing (never casts shadows so exterior sun & dappled foliage illuminate the room)
    box(0.010, 1.61, wW - 0.04, winX, 1.57, zCenter, mats.glassMat, false, false, false);

    // Multi-branched trees cleanly outside window glass (X >= 3.35, leaves >= 2.45)
    buildOutdoorTree(3.45, zCenter - 0.08, 1.08);
    buildOutdoorTree(3.95, isFront ? zCenter - 0.50 : zCenter + 0.50, 1.15);

    // Black curtain rod, wall brackets, turned finials & draped sheer curtains
    const rodCenter = isFront ? zCenter + 0.02 : zCenter;
    const rodLen = isFront ? 1.56 : 1.62;
    const rod = cyl(0.011, 0.011, rodLen, 1.84, 2.50, rodCenter, mats.blackMetalMat);
    rod.rotation.x = Math.PI / 2;
    [-rodLen / 2 - 0.015, rodLen / 2 + 0.015].forEach((dz) => {
      const finial = cyl(0.018, 0.018, 0.028, 1.84, 2.50, rodCenter + dz, mats.blackMetalMat, true, false, 16);
      finial.rotation.x = Math.PI / 2;
    });
    [-0.64, 0.64].forEach((dz) => {
      box(0.065, 0.014, 0.014, 1.872, 2.50, rodCenter + dz, mats.blackMetalMat);
    });

    if (isFront) {
      buildPleatedCurtain(1.84, 1.50, 0.29, 2.48);
      buildPleatedCurtain(1.84, 2.71, 0.30, 2.48);
    } else {
      buildPleatedCurtain(1.84, -3.04, 0.29, 2.48);
      buildPleatedCurtain(1.84, -1.75, 0.30, 2.48);
    }
  };

  buildWindow(-2.25, false);
  buildWindow(2.25, true);
}

function buildTrayCeilingAndFan({ scene, mats, helpers, interactables }) {
  const { box, rbox, cyl } = helpers;
  const ceilingGroup = new THREE.Group();

  // Perimeter dropped ceiling soffit (Y = 3.05..3.27)
  box(1.00, 0.22, 7.40, -1.42, 3.16, 0.25, mats.ceilingMat, false, true, false, ceilingGroup);
  box(1.08, 0.22, 7.40, 1.38, 3.16, 0.25, mats.ceilingMat, false, true, false, ceilingGroup);
  box(1.80, 0.22, 0.60, -0.04, 3.16, -3.15, mats.ceilingMat, false, true, false, ceilingGroup);
  box(1.80, 0.22, 1.20, -0.04, 3.16, 3.35, mats.ceilingMat, false, true, false, ceilingGroup);

  // Upper recessed tray ceiling with warm cove gradient
  const trayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 5.70), mats.trayCeilingMat);
  trayMesh.rotation.x = Math.PI / 2;
  trayMesh.position.set(-0.04, 3.26, -0.05);
  ceilingGroup.add(trayMesh);

  // Subtle architectural undercut cove lip casting crisp shadow channel
  box(1.78, 0.024, 0.045, -0.04, 3.065, -2.84, mats.ceilingMat, false, true, false, ceilingGroup);
  box(1.78, 0.024, 0.045, -0.04, 3.065, 2.74, mats.ceilingMat, false, true, false, ceilingGroup);
  box(0.045, 0.024, 5.62, -0.91, 3.065, -0.05, mats.ceilingMat, false, true, false, ceilingGroup);
  box(0.045, 0.024, 5.62, 0.83, 3.065, -0.05, mats.ceilingMat, false, true, false, ceilingGroup);

  // Warm illuminated cove LED perimeter channel
  box(1.74, 0.024, 0.028, -0.04, 3.16, -2.835, mats.coveLedMat, false, false, false, ceilingGroup);
  box(1.74, 0.024, 0.028, -0.04, 3.16, 2.735, mats.coveLedMat, false, false, false, ceilingGroup);
  box(0.028, 0.024, 5.58, -0.895, 3.16, -0.05, mats.coveLedMat, false, false, false, ceilingGroup);
  box(0.028, 0.024, 5.58, 0.815, 3.16, -0.05, mats.coveLedMat, false, false, false, ceilingGroup);

  // 7 flush rimmed downlights (3 left, 3 right centered over walkway, 1 back center above painting)
  const baffleMat = new THREE.MeshStandardMaterial({ color: 0x262420, roughness: 0.7 });
  [
    [-1.40, -1.80], [-1.40, 0.10], [-1.40, 2.00],
    [1.18, -1.80], [1.18, 0.10], [1.18, 2.00],
    [-0.04, -3.12]
  ].forEach(([dx, dz]) => {
    cyl(0.052, 0.054, 0.008, dx, 3.049, dz, mats.ceilingMat, false, false, 24, false, ceilingGroup);
    cyl(0.038, 0.038, 0.010, dx, 3.047, dz, baffleMat, false, false, 20, false, ceilingGroup);
    cyl(0.030, 0.030, 0.012, dx, 3.046, dz, mats.coveLedMat, false, false, 18, false, ceilingGroup);
  });

  // Sage-green beveled ceiling medallion (LatheGeometry profile)
  const medPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.44, -0.018),
    new THREE.Vector2(0.435, -0.042),
    new THREE.Vector2(0.39, -0.050),
    new THREE.Vector2(0.0, -0.050)
  ];
  const medGeo = new THREE.LatheGeometry(medPts, 48);
  const medMesh = new THREE.Mesh(medGeo, mats.medallionMat);
  medMesh.position.set(-0.04, 3.255, -0.55);
  medMesh.castShadow = true;
  medMesh.receiveShadow = true;
  ceilingGroup.add(medMesh);

  // Matte black 3-blade designer ceiling fan with sculpted motor hub & tapered airfoil blades
  const fanGroup = new THREE.Group();
  fanGroup.position.set(-0.04, 3.205, -0.55);

  const canopyGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.064, 0.0),
    new THREE.Vector2(0.058, -0.022),
    new THREE.Vector2(0.022, -0.048),
    new THREE.Vector2(0.015, -0.055)
  ], 24);
  const canopy = new THREE.Mesh(canopyGeo, mats.blackMetalMat);
  fanGroup.add(canopy);

  cyl(0.014, 0.014, 0.25, 0, -0.175, 0, mats.blackMetalMat, true, false, 16, false, fanGroup);

  const motorGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.036),
    new THREE.Vector2(0.072, 0.036),
    new THREE.Vector2(0.090, 0.022),
    new THREE.Vector2(0.090, -0.024),
    new THREE.Vector2(0.068, -0.040),
    new THREE.Vector2(0.0, -0.044)
  ], 32);
  const motorMesh = new THREE.Mesh(motorGeo, mats.blackMetalMat);
  motorMesh.position.y = -0.315;
  motorMesh.castShadow = true;
  fanGroup.add(motorMesh);

  // Tapered airfoil blade silhouette extruded & beveled
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.04, -0.024);
  bladeShape.bezierCurveTo(0.18, -0.046, 0.42, -0.070, 0.57, -0.048);
  bladeShape.bezierCurveTo(0.61, -0.035, 0.61, 0.035, 0.57, 0.048);
  bladeShape.bezierCurveTo(0.42, 0.070, 0.18, 0.046, 0.04, 0.024);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 16
  });
  bladeGeo.rotateX(Math.PI / 2);

  const fanBlades = new THREE.Group();
  fanBlades.position.set(0, -0.308, 0);
  for (let b = 0; b < 3; b++) {
    const holder = new THREE.Group();
    holder.rotation.y = (b / 3) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, mats.blackMetalMat);
    blade.rotation.x = 0.17;
    blade.castShadow = true;
    holder.add(blade);
    fanBlades.add(holder);
    interactables.push({ mesh: blade, label: 'Toggle Ceiling Fan', type: 'fan', state: false, data: {} });
  }
  interactables.push({ mesh: motorMesh, label: 'Toggle Ceiling Fan', type: 'fan', state: false, data: {} });
  interactables.push({ mesh: fanBlades, label: 'Toggle Ceiling Fan', type: 'fan', state: false, data: {} });

  fanGroup.add(fanBlades);
  ceilingGroup.add(fanGroup);
  scene.add(ceilingGroup);

  return { ceilingGroup, fanBlades };
}

function buildBedZoneAndArt({ scene, tex, mats, helpers, interactables, colliders }) {
  const { box, rbox, cyl, buildSoftPillow, buildPlant, addShadow, addGlowHalo } = helpers;

  // Misty pine forest artwork with slim matte-black metal frame + cast shadow
  const artX = -0.05, artY = 2.06, artZ = -3.385;
  rbox(0.84, 0.020, 0.028, 0.004, artX, artY + 0.47, artZ, mats.blackMetalMat, true, true, false);
  rbox(0.84, 0.020, 0.028, 0.004, artX, artY - 0.47, artZ, mats.blackMetalMat, true, true, false);
  rbox(0.020, 0.96, 0.028, 0.004, artX - 0.41, artY, artZ, mats.blackMetalMat, true, true, false);
  rbox(0.020, 0.96, 0.028, 0.004, artX + 0.41, artY, artZ, mats.blackMetalMat, true, true, false);
  box(0.80, 0.92, 0.012, artX, artY, artZ - 0.002, new THREE.MeshStandardMaterial({
    map: tex.forestArtTex,
    roughness: 0.68,
    metalness: 0.02
  }), false, true, false);

  // Left corner walnut floating mini-shelves (2 levels) + potted plants
  [1.46, 1.78].forEach((sy) => {
    rbox(0.26, 0.024, 0.16, 0.005, -1.75, sy, -3.31, mats.walnutMat, true, true, false);
    buildPlant(-1.74, sy + 0.012, -3.31, mats.stonewareMat || new THREE.MeshStandardMaterial({ color: 0x3b3d38 }), 0.036, 0.055, 12, 0.42);
  });

  // Braided textured jute rug with beveled edges + subtle border fringe shadow
  addShadow(-0.05, -0.78, 1.66, 1.12, 0.44);
  const juteMat = new THREE.MeshStandardMaterial({
    map: tex.juteColor,
    normalMap: tex.juteNormal || null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.96,
    metalness: 0.0
  });
  rbox(1.58, 0.018, 1.04, 0.006, -0.05, 0.009, -0.78, juteMat, false, true, false);

  // Walnut bed frame + rounded cream linen mattress
  addShadow(-0.05, -2.38, 1.80, 2.16, 0.72);
  [[-0.81, -3.31], [0.71, -3.31], [-0.81, -1.44], [0.71, -1.44]].forEach(([lx, lz]) => {
    cyl(0.026, 0.020, 0.26, lx, 0.13, lz, mats.walnutMat, true, true, 16);
  });
  rbox(1.62, 0.84, 0.056, 0.012, -0.05, 0.71, -3.34, mats.walnutMat, true, true, true);
  rbox(1.62, 0.145, 1.96, 0.012, -0.05, 0.31, -2.38, mats.walnutMat, true, true, true);
  rbox(1.54, 0.21, 1.90, 0.045, -0.05, 0.455, -2.38, mats.whiteSheetMat, true, true, false);

  // High-subdivision (36x6x28) organic olive quilted duvet clearing mattress top (0.560) cleanly everywhere
  const duvetW = 1.76, duvetH = 0.13, duvetD = 1.28;
  const duvetPosY = 0.552;
  const duvetPosZ = -1.94; // Spans Z = -2.58..-1.30 (mattress foot ends at Z = -1.43)
  const duvetGeo = new THREE.BoxGeometry(duvetW, duvetH, duvetD, 36, 6, 28);
  const dPos = duvetGeo.attributes.position;
  for (let i = 0; i < dPos.count; i++) {
    const vx = dPos.getX(i);
    const vy = dPos.getY(i);
    const vz = dPos.getZ(i);

    const ax = Math.abs(vx) / (duvetW / 2);        // 0 center -> 1 side edge (mattress halfW=0.77 => ax=0.875)
    const nz = (vz + duvetD / 2) / duvetD;         // 0 top cuff -> 1 foot edge (mattress foot=-1.43 => nz=0.898)
    const ny = (vy + duvetH / 2) / duvetH;         // 0 bottom -> 1 top

    const sideT = smoothstep(0.88, 1.0, ax);
    const footT = smoothstep(0.895, 1.0, nz);
    const edgeT = Math.max(sideT, footT);

    // Smooth gravity drape strictly outside mattress footprint (zero poke-through!)
    const sideDrape = -0.185 * sideT * sideT;
    const footDrape = -0.185 * footT * footT;
    const cornerFlare = sideT * footT * 0.028;
    const baseDrape = Math.min(sideDrape, footDrape) - 0.025 * sideT * footT;

    const sideFold = sideT * (0.015 * Math.sin(vz * 13.5) + 0.008 * Math.cos(vz * 22.0));
    const footFold = footT * (0.014 * Math.sin(vx * 11.0 + 0.4) + 0.008 * Math.cos(vx * 19.0));

    // Soft rolled top bolster + stitched horizontal tuck crease + gentle quilted top loft
    const topBolster = 0.032 * Math.sin(smoothstep(0.0, 0.17, nz) * Math.PI) * (1 - 0.55 * sideT);
    const seamLip = -0.010 * Math.exp(-Math.pow((nz - 0.19) / 0.032, 2)) * (1 - 0.5 * sideT);
    const quiltLoft = 0.016 * (1 - edgeT) * smoothstep(0.18, 0.35, nz);
    const clothWave =
      (0.006 * Math.sin(vx * 7.2 + vz * 3.8) + 0.004 * Math.cos(vx * 12.0 - vz * 5.8)) *
      (1 - 0.45 * edgeT);

    // Taper thickness smoothly along hanging overhang edges; clamp top surface safely above mattress Y=0.560
    const localY = vy * (1 - 0.42 * edgeT);
    const topInfluence = smoothstep(0.15, 0.9, ny);
    let finalY = localY + baseDrape + (topBolster + seamLip + quiltLoft + clothWave) * topInfluence;
    if (ny > 0.5 && ax <= 0.895 && nz <= 0.905) {
      finalY = Math.max(finalY, 0.578 - duvetPosY);
    }
    const finalX = vx * (1 + cornerFlare) + (vx >= 0 ? 1 : -1) * sideFold;
    const finalZ = vz + footFold;

    dPos.setXYZ(i, finalX, finalY, finalZ);
  }
  duvetGeo.computeVertexNormals();

  const duvetMesh = new THREE.Mesh(duvetGeo, mats.oliveDuvetMat);
  duvetMesh.position.set(-0.05, duvetPosY, duvetPosZ);
  duvetMesh.castShadow = true;
  duvetMesh.receiveShadow = true;
  scene.add(duvetMesh);

  // 7 ultra-plush subdivided pillows (2 tall rear white king, 2 front white, 2 pinched olive square, 1 lumbar olive)
  const bp1 = buildSoftPillow(0.70, 0.42, 0.16, -0.41, 0.75, -3.14, mats.whiteSheetMat);
  bp1.rotation.set(-0.20, 0.03, 0.0);
  const bp2 = buildSoftPillow(0.70, 0.42, 0.16, 0.31, 0.75, -3.14, mats.whiteSheetMat);
  bp2.rotation.set(-0.20, -0.03, 0.0);

  const fp1 = buildSoftPillow(0.60, 0.33, 0.145, -0.40, 0.695, -2.96, mats.whiteSheetMat);
  fp1.rotation.set(-0.32, -0.02, 0.02);
  const fp2 = buildSoftPillow(0.60, 0.33, 0.145, 0.30, 0.695, -2.96, mats.whiteSheetMat);
  fp2.rotation.set(-0.32, 0.02, -0.02);

  const sp1 = buildSoftPillow(0.34, 0.28, 0.12, -0.25, 0.67, -2.79, mats.sagePillowMat);
  sp1.rotation.set(-0.30, 0.16, 0.03);
  const sp2 = buildSoftPillow(0.34, 0.28, 0.12, 0.15, 0.67, -2.79, mats.sagePillowMat);
  sp2.rotation.set(-0.30, -0.16, -0.03);

  const sp3 = buildSoftPillow(0.30, 0.23, 0.11, -0.05, 0.65, -2.65, mats.sagePillowMat);
  sp3.rotation.set(-0.40, 0.0, 0.0);

  // Dual Walnut Nightstands (-1.16 & +1.06) with hollow open cubbies, drawer pulls, lamps & succulents
  const lampBaseMat = mats.bronzeMat || new THREE.MeshStandardMaterial({ color: 0x261e16, roughness: 0.5 });
  const cubbyBookMat = new THREE.MeshStandardMaterial({ color: 0x8b7e6a, roughness: 0.78 });
  const cubbyBookMat2 = new THREE.MeshStandardMaterial({ color: 0x454f38, roughness: 0.78 });
  const lampVaseGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.052, 0.035),
    new THREE.Vector2(0.048, 0.080),
    new THREE.Vector2(0.030, 0.115),
    new THREE.Vector2(0.032, 0.128),
    new THREE.Vector2(0.0, 0.128)
  ], 24);

  const buildNightstand = (nx, lampKey) => {
    addShadow(nx, -3.10, 0.54, 0.50, 0.72);
    [[nx - 0.19, -3.29], [nx + 0.19, -3.29], [nx - 0.19, -2.91], [nx + 0.19, -2.91]].forEach(([lx, lz]) => {
      cyl(0.017, 0.012, 0.11, lx, 0.055, lz, mats.walnutMat, true, true, 14);
    });
    // Bottom board, side panels, back panel, middle divider, and top slab
    rbox(0.46, 0.024, 0.44, 0.004, nx, 0.122, -3.10, mats.walnutMat, true, true, true);
    rbox(0.024, 0.39, 0.44, 0.004, nx - 0.218, 0.325, -3.10, mats.walnutMat, true, true, false);
    rbox(0.024, 0.39, 0.44, 0.004, nx + 0.218, 0.325, -3.10, mats.walnutMat, true, true, false);
    box(0.42, 0.39, 0.02, nx, 0.325, -3.31, mats.walnutMat, true, true, false);
    rbox(0.42, 0.022, 0.42, 0.004, nx, 0.325, -3.10, mats.walnutMat, true, true, false);
    rbox(0.47, 0.026, 0.45, 0.006, nx, 0.525, -3.10, mats.walnutMat, true, true, false);

    // Upper drawer box + recessed beveled face + bronze horizontal pull
    box(0.40, 0.15, 0.38, nx, 0.425, -3.10, mats.walnutMat, true, true, false);
    rbox(0.406, 0.162, 0.022, 0.004, nx, 0.425, -2.885, mats.walnutMat, true, true, false);
    rbox(0.078, 0.012, 0.018, 0.004, nx, 0.425, -2.868, mats.bronzeMat || mats.blackMetalMat, true, true, false);

    // Lower open cubby contents (stacked book + storage journal)
    rbox(0.24, 0.032, 0.19, 0.004, nx - 0.02, 0.150, -3.05, cubbyBookMat, true, true, false);
    rbox(0.21, 0.028, 0.17, 0.004, nx - 0.01, 0.180, -3.05, cubbyBookMat2, true, true, false);

    // Sculpted ceramic/bronze lamp base + brass stem + glowing gradient shade + bulb
    const base = new THREE.Mesh(lampVaseGeo, lampBaseMat);
    base.position.set(nx, 0.538, -3.07);
    base.castShadow = true;
    base.receiveShadow = true;
    scene.add(base);

    cyl(0.007, 0.007, 0.05, nx, 0.68, -3.07, mats.bronzeMat || mats.blackMetalMat, false, false, 12);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), mats.coveLedMat);
    bulb.position.set(nx, 0.725, -3.07);
    scene.add(bulb);

    const shade = cyl(0.068, 0.108, 0.16, nx, 0.74, -3.07, mats.lampShadeMat, false, false, 28, true);
    addGlowHalo(nx, 0.74, -3.07, 0.62, 0xffc66e, 0.52);
    interactables.push({ mesh: shade, label: 'Toggle Bedside Lamp', type: 'bedLamp', state: true, data: { key: lampKey } });
  };

  buildNightstand(-1.16, 'left');
  buildNightstand(1.06, 'right');

  // Tiny ceramic succulent pots on outer edges of nightstands
  const potMat = mats.stonewareMat || new THREE.MeshStandardMaterial({ color: 0x454a42 });
  buildPlant(-1.31, 0.538, -3.21, potMat, 0.036, 0.052, 12, 0.40);
  buildPlant(1.21, 0.538, -3.21, potMat, 0.036, 0.052, 12, 0.40);
}

function buildWardrobeAndDracaena({ scene, tex, mats, helpers, colliders }) {
  const { box, rbox, cyl, buildPlant, addShadow, addGlowHalo } = helpers;
  const unitX = 1.69;

  // Full-height 3-bay walnut carcass + warm amber illuminated back panel
  [-1.25, -0.35, 0.55, 1.45].forEach((gz, idx) => {
    const isOuter = idx === 0 || idx === 3;
    rbox(0.42, 3.04, 0.038, 0.004, unitX, 1.52, gz, mats.walnutMat, true, true, isOuter);
  });
  rbox(0.43, 0.042, 2.74, 0.005, unitX, 3.02, 0.10, mats.walnutMat, true, true, false);
  box(0.40, 0.05, 2.70, unitX, 0.025, 0.10, mats.walnutMat, true, true, false);
  box(0.02, 3.00, 2.70, 1.885, 1.52, 0.10, mats.bookcaseBackMat, false, true, false);
  colliders.push({ minX: 1.46, maxX: 1.92, minZ: -1.27, maxZ: 1.47 });

  // Center Bay 2 double sage-lacquered wardrobe doors + overhead doors + brushed steel U-bar handles
  [
    [-0.115, 1.135, 2.165],
    [0.315, 1.135, 2.165],
    [-0.115, 2.615, 0.750],
    [0.315, 2.615, 0.750]
  ].forEach(([dz, dy, dh]) => {
    rbox(0.032, dh, 0.424, 0.005, 1.472, dy, dz, mats.doorSageMat, true, true, false);
  });

  const addSteelHandle = (y, z, h) => {
    rbox(0.010, h, 0.012, 0.003, 1.434, y, z, mats.brushedSteelMat, true, false, false);
    box(0.024, 0.010, 0.010, 1.446, y + h / 2 - 0.012, z, mats.brushedSteelMat, true, false, false);
    box(0.024, 0.010, 0.010, 1.446, y - h / 2 + 0.012, z, mats.brushedSteelMat, true, false, false);
  };
  addSteelHandle(1.14, 0.068, 0.15);
  addSteelHandle(1.14, 0.132, 0.15);
  addSteelHandle(2.40, 0.068, 0.10);
  addSteelHandle(2.40, 0.132, 0.10);

  // Front Bay 3 lower closed sage cabinet doors
  rbox(0.032, 0.71, 0.424, 0.005, 1.476, 0.405, 0.785, mats.doorSageMat, true, true, false);
  rbox(0.032, 0.71, 0.424, 0.005, 1.476, 0.405, 1.215, mats.doorSageMat, true, true, false);

  // Cached 3-part beveled hardcover book materials
  const bookHexes = [0x2a2723, 0x8f826d, 0x4b5936, 0x6b4b32, 0x1e2226, 0x7c6548, 0x3b4434];
  const bookMats = bookHexes.map((hex) => new THREE.MeshStandardMaterial({
    map: tex.bookSpineTex,
    color: hex,
    roughness: 0.62
  }));
  const bookPageMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.90 });

  const buildDetailedBook = (w, h, d, x, y, z, matIdx, tiltX = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.x = tiltX;
    rbox(w, h, d, 0.004, 0, 0, 0, bookMats[matIdx % bookMats.length], true, true, false, g);
    box(w - 0.008, h - 0.012, d - 0.006, 0, 0, 0, bookPageMat, false, true, false, g);
    scene.add(g);
  };

  const ceramicPotMat = mats.stonewareMat || new THREE.MeshStandardMaterial({ color: 0x4b4e45, roughness: 0.78 });
  const clayBowlMat = mats.terracottaMat || new THREE.MeshStandardMaterial({ color: 0x8b674d, roughness: 0.8 });
  const miniArtMat = new THREE.MeshStandardMaterial({ map: tex.forestArtTex, roughness: 0.70 });

  const buildOpenShelf = (zCenter, yBottom, widthZ, styleIdx, hasArt, hasTrailing) => {
    // Shelf plank + front valence lip + top-edge recessed warm LED emitter strip
    rbox(0.40, 0.034, widthZ, 0.005, unitX, yBottom, zCenter, mats.walnutMat, true, true, false);
    const yLight = yBottom + 0.67;
    rbox(0.024, 0.026, widthZ - 0.01, 0.004, 1.495, yLight, zCenter, mats.walnutMat, true, false, false);
    box(0.014, 0.008, widthZ - 0.05, 1.515, yLight - 0.008, zCenter, mats.coveLedMat, false, false, false);
    addGlowHalo(1.66, yBottom + 0.48, zCenter, 0.74, 0xffb85c, 0.34);

    // Varied vertical + slightly leaning books
    const numBooks = 4 + (styleIdx % 3);
    for (let b = 0; b < numBooks; b++) {
      const bh = 0.185 + ((b * 7 + styleIdx * 3) % 5) * 0.022;
      const isLastLean = b === numBooks - 1 && styleIdx % 2 === 0;
      const bz = zCenter - widthZ * 0.35 + b * 0.038 + (isLastLean ? 0.018 : 0);
      buildDetailedBook(0.16, bh, 0.033, 1.72, yBottom + 0.017 + bh / 2, bz, b + styleIdx, isLastLean ? -0.14 : 0);
    }

    if (hasArt) {
      const frame = new THREE.Group();
      frame.position.set(1.73, yBottom + 0.135, zCenter + 0.08);
      frame.rotation.z = 0.08;
      rbox(0.018, 0.24, 0.19, 0.003, 0, 0, 0, mats.walnutMat, true, true, false, frame);
      box(0.010, 0.195, 0.145, -0.008, 0, 0, miniArtMat, false, true, false, frame);
      scene.add(frame);
    } else if (styleIdx % 2 === 1) {
      // Horizontal stacked books + small ceramic bowl on top
      buildDetailedBook(0.18, 0.032, 0.14, 1.66, yBottom + 0.033, zCenter + 0.05, styleIdx + 2, 0);
      buildDetailedBook(0.16, 0.028, 0.13, 1.66, yBottom + 0.063, zCenter + 0.05, styleIdx + 4, 0);
      cyl(0.042, 0.028, 0.036, 1.66, yBottom + 0.095, zCenter + 0.05, clayBowlMat, true, true, 16);
    }

    buildPlant(1.63, yBottom + 0.017, zCenter + widthZ * 0.30, ceramicPotMat, 0.044, 0.072, 12, 0.50);

    // Optional soft trailing greenery cascading from upper-right shelf edge (matches Photo 2!)
    if (hasTrailing) {
      for (let t = 0; t < 14; t++) {
        const lf = new THREE.Mesh(helpers.curvedLeafGeo, t % 2 === 0 ? mats.waxyLeafMat1 : mats.waxyLeafMat2);
        lf.scale.setScalar(0.38 + (t % 3) * 0.10);
        lf.position.set(
          1.49 + Math.cos(t * 0.7) * 0.03,
          yBottom + 0.06 - t * 0.032,
          zCenter + widthZ * 0.28 + Math.sin(t * 0.9) * 0.05
        );
        lf.rotation.set(0.55, t * 1.1, 0.30);
        lf.castShadow = true;
        scene.add(lf);
      }
    }
  };

  [0.08, 0.78, 1.50, 2.22].forEach((yb, idx) => buildOpenShelf(-0.80, yb, 0.86, idx, idx === 1 || idx === 2, false));
  [0.78, 1.50, 2.22].forEach((yb, idx) => buildOpenShelf(1.00, yb, 0.86, idx + 3, idx === 0, idx === 2));

  // Foreground-right stoneware Dracaena / Corn Plant on saucer (X = 1.55, Z = 1.63)
  const px = 1.55, pz = 1.63;
  addShadow(px, pz, 0.46, 0.46, 0.65);
  colliders.push({ minX: px - 0.16, maxX: px + 0.16, minZ: pz - 0.16, maxZ: pz + 0.16 });

  const potMat = mats.stonewareMat || new THREE.MeshStandardMaterial({ color: 0x575248, roughness: 0.75 });
  const saucerMat = new THREE.MeshStandardMaterial({ color: 0x38342e, roughness: 0.72 });
  const saucerGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.125, 0.0),
    new THREE.Vector2(0.155, 0.026),
    new THREE.Vector2(0.145, 0.030),
    new THREE.Vector2(0.118, 0.008),
    new THREE.Vector2(0.0, 0.008)
  ], 28);
  const saucer = new THREE.Mesh(saucerGeo, saucerMat);
  saucer.position.set(px, 0.002, pz);
  saucer.castShadow = true;
  saucer.receiveShadow = true;
  scene.add(saucer);

  const potGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.110, 0.0),
    new THREE.Vector2(0.135, 0.13),
    new THREE.Vector2(0.146, 0.27),
    new THREE.Vector2(0.136, 0.27),
    new THREE.Vector2(0.126, 0.23),
    new THREE.Vector2(0.0, 0.23)
  ], 28);
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.position.set(px, 0.012, pz);
  pot.castShadow = true;
  pot.receiveShadow = true;
  scene.add(pot);

  cyl(0.128, 0.128, 0.02, px, 0.245, pz, new THREE.MeshStandardMaterial({ color: 0x261a10, roughness: 0.95 }), false, true, 20);

  const caneMat = new THREE.MeshStandardMaterial({ color: 0x50422e, roughness: 0.88 });
  const stems = [
    { dx: -0.036, dz: -0.028, h: 0.44, tiltX: -0.06, tiltZ: 0.07, count: 16, sc: 1.05 },
    { dx: 0.032, dz: 0.012, h: 0.64, tiltX: 0.04, tiltZ: -0.05, count: 18, sc: 1.20 },
    { dx: -0.008, dz: 0.038, h: 0.52, tiltX: 0.07, tiltZ: 0.03, count: 17, sc: 1.12 }
  ];
  stems.forEach((st) => {
    const sx = px + st.dx, sz = pz + st.dz;
    const cane = cyl(0.013, 0.018, st.h, sx, 0.24 + st.h / 2, sz, caneMat, true, true, 12);
    cane.rotation.set(st.tiltX, 0, st.tiltZ);
    const tipY = 0.24 + st.h;
    for (let l = 0; l < st.count; l++) {
      const tier = l % 3;
      const la = (l / st.count) * Math.PI * 2 + tier * 0.35;
      const lf = new THREE.Mesh(helpers.curvedLeafGeo, l % 2 === 0 ? mats.waxyLeafMat1 : mats.waxyLeafMat2);
      lf.scale.set(st.sc * 1.05, st.sc * (1.65 + tier * 0.22), st.sc * 1.05);
      lf.position.set(sx + Math.sin(la) * 0.01, tipY - tier * 0.035, sz + Math.cos(la) * 0.01);
      lf.rotation.order = 'YXZ';
      lf.rotation.y = la;
      lf.rotation.x = -(0.28 + tier * 0.30);
      lf.castShadow = true;
      lf.receiveShadow = false;
      scene.add(lf);
    }
  });
}

export function buildRoomAndBed({ scene, tex, mats, helpers, colliders, interactables }) {
  const { reflector, addRightWallBlock } = buildFloorAndWalls({ scene, mats, helpers, colliders });
  buildSculptedDoor({ scene, mats, helpers });
  buildExteriorAndWindows({ scene, mats, helpers, addRightWallBlock });
  const { ceilingGroup, fanBlades } = buildTrayCeilingAndFan({ scene, mats, helpers, interactables });
  buildBedZoneAndArt({ scene, tex, mats, helpers, interactables, colliders });
  buildWardrobeAndDracaena({ scene, tex, mats, helpers, colliders });

  return { ceilingGroup, fanBlades, reflector };
}
