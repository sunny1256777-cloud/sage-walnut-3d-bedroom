import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Builds the photorealistic Study Desk Zone, Ergonomic Curved Walnut Chair,
 * Articulated Architect Desk Lamp, Desk Props, Wall Calendar Pinboard,
 * Triple Rocker Switch Plate, Illuminated Floating Shelves, and Cascading Ivy.
 *
 * @param {object} ctx
 * @returns {{ deskLampShade: THREE.Mesh, chairSeat: THREE.Mesh }}
 */
export function buildDeskAndProps({ scene, tex, mats, helpers, colliders, interactables }) {
  const { box, rbox, cyl, curvedLeafGeo, addShadow, addGlowHalo } = helpers;

  const bronzeMat = mats.bronzeMat ?? new THREE.MeshStandardMaterial({
    color: 0x5c472d, roughness: 0.34, metalness: 0.84
  });
  const stonewareMat = mats.stonewareMat ?? new THREE.MeshStandardMaterial({
    color: 0xbfb8ac, roughness: 0.78, metalness: 0.02
  });
  const darkCeramicMat = new THREE.MeshStandardMaterial({
    color: 0x3b3f39, roughness: 0.72, metalness: 0.04
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x22170e, roughness: 0.96
  });
  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x160f09, roughness: 0.85
  });
  const bookPageMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd0, roughness: 0.90
  });

  // ---------------------------------------------------------------------------
  // Geometry Helpers Local to Desk & Props
  // ---------------------------------------------------------------------------

  function createTaperedSquareLeg(topW, botW, h, x, y, z, mat, parent = scene) {
    const legH = h - 0.004;
    const geo = new THREE.BoxGeometry(topW, legH, topW, 1, 2, 1);
    const pos = geo.attributes.position;
    const ratio = botW / topW;
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      const t = Math.max(0, (legH / 2 - vy) / legH);
      const s = 1 - t * (1 - ratio);
      pos.setX(i, pos.getX(i) * s);
      pos.setZ(i, pos.getZ(i) * s);
    }
    geo.computeVertexNormals();
    const leg = new THREE.Mesh(geo, mat);
    leg.position.set(x, y + 0.002, z);
    leg.castShadow = true;
    leg.receiveShadow = true;
    parent.add(leg);

    // Subtle dark felt foot glide at floor contact
    const glide = new THREE.Mesh(
      new THREE.BoxGeometry(botW * 0.94, 0.004, botW * 0.94),
      darkRecessMat
    );
    glide.position.set(x, y - h / 2 + 0.002, z);
    parent.add(glide);
    return leg;
  }

  function createJointRod(pA, pB, radius, mat, parent) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12), mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function createSweptRoundedBeam(points, halfW, halfD, cornerR, mat, parent) {
    const shape = new THREE.Shape();
    const r = Math.min(cornerR, halfW * 0.8, halfD * 0.8);
    shape.moveTo(-halfW + r, -halfD);
    shape.lineTo(halfW - r, -halfD);
    shape.quadraticCurveTo(halfW, -halfD, halfW, -halfD + r);
    shape.lineTo(halfW, halfD - r);
    shape.quadraticCurveTo(halfW, halfD, halfW - r, halfD);
    shape.lineTo(-halfW + r, halfD);
    shape.quadraticCurveTo(-halfW, halfD, -halfW, halfD - r);
    shape.lineTo(-halfW, -halfD + r);
    shape.quadraticCurveTo(-halfW, -halfD, -halfW + r, -halfD);

    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.ExtrudeGeometry(shape, {
      steps: 18,
      bevelEnabled: false,
      extrudePath: curve
    });
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function populatePotFoliage(x, yBase, z, count, baseScale, spreadR, tiltBase) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 4) * 0.35;
      const tier = i % 3;
      const leaf = new THREE.Mesh(curvedLeafGeo, i % 2 === 0 ? mats.waxyLeafMat1 : mats.waxyLeafMat2);
      leaf.scale.setScalar(baseScale * (0.80 + (i % 4) * 0.12));
      leaf.position.set(
        x + Math.cos(a) * (spreadR + tier * 0.009),
        yBase + tier * 0.020,
        z + Math.sin(a) * (spreadR + tier * 0.009)
      );
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = -a + Math.PI / 2;
      leaf.rotation.x = tiltBase + tier * 0.25;
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      scene.add(leaf);
    }
  }

  function createLathePot(rTop, rBot, h, x, y, z, potMat, ribbed = false, parent = scene) {
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(rBot, 0)];
    const steps = 14;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const py = t * h;
      let pr = THREE.MathUtils.lerp(rBot, rTop, Math.pow(t, 0.82));
      if (ribbed && t > 0.12 && t < 0.92) {
        pr += Math.sin(t * Math.PI * 10) * 0.0022;
      }
      pts.push(new THREE.Vector2(pr, py));
    }
    pts.push(new THREE.Vector2(rTop * 0.88, h));
    pts.push(new THREE.Vector2(rTop * 0.84, h - 0.012));
    pts.push(new THREE.Vector2(0, h - 0.012));

    const geo = new THREE.LatheGeometry(pts, 28);
    const mesh = new THREE.Mesh(geo, potMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);

    const soil = new THREE.Mesh(new THREE.CylinderGeometry(rTop * 0.84, rTop * 0.82, 0.01, 20), soilMat);
    soil.position.set(x, y + h - 0.012, z);
    soil.receiveShadow = true;
    parent.add(soil);
    return mesh;
  }

  function createDetailedBook(w, h, d, x, yBottom, z, colHex, leanX = 0, rotY = 0, parent = scene) {
    const group = new THREE.Group();
    group.position.set(x, yBottom, z);
    group.rotation.y = rotY;
    group.rotation.x = leanX;

    const coverMat = new THREE.MeshStandardMaterial({
      map: tex.bookSpineTex,
      color: colHex,
      roughness: 0.62,
      metalness: 0.03
    });

    // Recessed cream page block inside the hardcover boards
    const pageW = w - 0.010;
    const pageH = h - 0.010;
    const pageD = d - 0.008;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(pageW, pageH, pageD), bookPageMat);
    pages.position.set(-0.002, h / 2, 0);
    pages.castShadow = true;
    pages.receiveShadow = true;
    group.add(pages);

    // Beveled spine facing room (+X) + left/right boards overhanging the page block
    const spine = new THREE.Mesh(new RoundedBoxGeometry(0.014, h, d, 3, 0.004), coverMat);
    spine.position.set(w / 2 - 0.007, h / 2, 0);
    spine.castShadow = true;
    spine.receiveShadow = true;
    group.add(spine);

    const boardThickness = 0.0045;
    [-d / 2 + boardThickness / 2, d / 2 - boardThickness / 2].forEach((bz) => {
      const board = new THREE.Mesh(new RoundedBoxGeometry(w - 0.004, h, boardThickness, 2, 0.0018), coverMat);
      board.position.set(-0.001, h / 2, bz);
      board.castShadow = true;
      board.receiveShadow = true;
      group.add(board);
    });

    parent.add(group);
    return group;
  }

  function createHorizontalBookStack(x, yBottom, z, books, parent = scene) {
    let curY = yBottom;
    books.forEach(({ w, d, thickness, color, rotY = 0 }) => {
      const group = new THREE.Group();
      group.position.set(x, curY, z);
      group.rotation.y = rotY;

      const coverMat = new THREE.MeshStandardMaterial({
        map: tex.bookSpineTex,
        color,
        roughness: 0.64
      });
      const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.008, thickness - 0.007, d - 0.008), bookPageMat);
      pages.position.set(-0.002, thickness / 2, 0);
      pages.receiveShadow = true;
      group.add(pages);

      const spine = new THREE.Mesh(new RoundedBoxGeometry(0.012, thickness, d, 2, 0.003), coverMat);
      spine.position.set(w / 2 - 0.006, thickness / 2, 0);
      spine.castShadow = true;
      group.add(spine);

      [0.002, thickness - 0.002].forEach((cy) => {
        const board = new THREE.Mesh(new RoundedBoxGeometry(w, 0.004, d, 2, 0.0015), coverMat);
        board.position.set(0, cy, 0);
        board.castShadow = true;
        board.receiveShadow = true;
        group.add(board);
      });

      parent.add(group);
      curY += thickness;
    });
    return curY;
  }

  // ---------------------------------------------------------------------------
  // 1. Walnut Study Desk (X = -1.48, Z = 0.88)
  // ---------------------------------------------------------------------------
  addShadow(-1.48, 0.88, 0.94, 1.74, 0.72);

  // Chamfered rounded walnut desktop (top surface at Y = 0.760)
  rbox(0.78, 0.036, 1.60, 0.008, -1.48, 0.742, 0.88, mats.walnutMat, true, true, false);
  // Subtle recessed dark shadow-gap reveal under the tabletop overhang
  box(0.72, 0.008, 1.54, -1.50, 0.720, 0.88, darkRecessMat, false, true, false);

  // Dual-drawer apron carcass with real shadow-gap reveals + proud beveled drawer fronts
  rbox(0.69, 0.122, 1.51, 0.005, -1.50, 0.655, 0.88, mats.walnutMat, true, true, false);
  // Dark shadow backing along the front (+X) drawer bay so gaps around drawers read crisp
  box(0.012, 0.114, 1.44, -1.150, 0.655, 0.88, darkRecessMat, false, true, false);
  // Center vertical walnut stile between the two drawers
  box(0.016, 0.114, 0.026, -1.142, 0.655, 0.88, mats.walnutMat, true, true, false);

  [0.518, 1.242].forEach((dz) => {
    // Beveled proud drawer front panel
    rbox(0.016, 0.104, 0.692, 0.003, -1.139, 0.655, dz, mats.walnutMat, true, true, false);
    // Dark bronze horizontal bar pull with two standoffs
    [-0.044, 0.044].forEach((oz) => {
      const post = cyl(0.0035, 0.0035, 0.014, -1.125, 0.655, dz + oz, bronzeMat, true, false, 10);
      post.rotation.z = Math.PI / 2;
    });
    rbox(0.009, 0.009, 0.114, 0.003, -1.116, 0.655, dz, bronzeMat, true, true, false);
  });

  // Four tapered walnut legs
  [[-1.81, 0.15], [-1.16, 0.15], [-1.81, 1.61], [-1.16, 1.61]].forEach(([lx, lz]) => {
    createTaperedSquareLeg(0.052, 0.034, 0.60, lx, 0.30, lz, mats.walnutMat);
  });

  // Clean desk footprint collider for Walk Mode
  colliders.push({ minX: -1.89, maxX: -1.08, minZ: 0.08, maxZ: 1.68 });

  // ---------------------------------------------------------------------------
  // 2. Articulated Black Architect Desk Lamp (interactables: 'deskLamp')
  // ---------------------------------------------------------------------------
  const lampGroup = new THREE.Group();
  scene.add(lampGroup);

  const bx = -1.64, by = 0.760, bz = 1.44;
  // Heavy stepped round base + swivel turret
  cyl(0.084, 0.088, 0.016, bx, by + 0.008, bz, mats.blackMetalMat, true, true, 32, false, lampGroup);
  cyl(0.068, 0.082, 0.010, bx, by + 0.021, bz, mats.blackMetalMat, true, true, 32, false, lampGroup);
  cyl(0.016, 0.020, 0.024, bx, by + 0.038, bz, mats.blackMetalMat, true, true, 20, false, lampGroup);

  const pBase = new THREE.Vector3(bx, by + 0.048, bz);
  const pElbow = new THREE.Vector3(-1.75, 1.03, 1.42);
  const pWrist = new THREE.Vector3(-1.53, 1.24, 1.32);
  const pNeck = new THREE.Vector3(-1.50, 1.21, 1.29);

  // Twin parallel lower arm rods + upper arm + brace
  const zOff = new THREE.Vector3(0, 0, 0.0085);
  createJointRod(pBase.clone().add(zOff), pElbow.clone().add(zOff), 0.0042, mats.blackMetalMat, lampGroup);
  createJointRod(pBase.clone().sub(zOff), pElbow.clone().sub(zOff), 0.0042, mats.blackMetalMat, lampGroup);
  createJointRod(pElbow.clone().add(zOff), pWrist.clone().add(zOff), 0.0040, mats.blackMetalMat, lampGroup);
  createJointRod(pElbow.clone().sub(zOff), pWrist.clone().sub(zOff), 0.0040, mats.blackMetalMat, lampGroup);
  createJointRod(pWrist, pNeck, 0.0055, mats.blackMetalMat, lampGroup);

  // Brass/bronze & black pivot hinge knuckles
  [pBase, pElbow, pWrist].forEach((jp, idx) => {
    const knuckle = cyl(idx === 1 ? 0.012 : 0.010, idx === 1 ? 0.012 : 0.010, 0.024, jp.x, jp.y, jp.z, bronzeMat, true, true, 16, false, lampGroup);
    knuckle.rotation.x = Math.PI / 2;
  });

  // Flared bell/cone matte black shade (bottom-to-top = outward normals) + inward glowing reflector
  const shadeProfile = [
    new THREE.Vector2(0.082, -0.064),
    new THREE.Vector2(0.086, -0.060),
    new THREE.Vector2(0.070, -0.026),
    new THREE.Vector2(0.046, 0.012),
    new THREE.Vector2(0.025, 0.032),
    new THREE.Vector2(0.023, 0.068),
    new THREE.Vector2(0.000, 0.068)
  ];
  const outerShadeGeo = new THREE.LatheGeometry(shadeProfile, 32);
  const deskLampShade = new THREE.Mesh(outerShadeGeo, mats.blackMetalMat);
  deskLampShade.castShadow = true;
  deskLampShade.receiveShadow = true;

  // Top-to-bottom winding with FrontSide produces inward-facing normals only
  const innerShadeProfile = [
    new THREE.Vector2(0.000, 0.032),
    new THREE.Vector2(0.021, 0.032),
    new THREE.Vector2(0.043, 0.010),
    new THREE.Vector2(0.067, -0.026),
    new THREE.Vector2(0.080, -0.060)
  ];
  const innerShadeMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: 0xffc770,
    emissiveIntensity: 1.85,
    roughness: 0.45,
    side: THREE.FrontSide
  });
  const innerShadeMesh = new THREE.Mesh(new THREE.LatheGeometry(innerShadeProfile, 32), innerShadeMat);
  deskLampShade.add(innerShadeMesh);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff7e2,
    emissive: 0xffe0a3,
    emissiveIntensity: 4.8,
    roughness: 0.2
  });
  const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.020, 16, 12), bulbMat);
  bulbMesh.position.set(0, -0.016, 0);
  deskLampShade.add(bulbMesh);

  // Aim shade mouth (-Y local) downward & slightly toward +X/-Z so glowing interior shows in Eye-Level
  const shadeHolder = new THREE.Group();
  shadeHolder.position.copy(pNeck);
  const aimDir = new THREE.Vector3(-1.24, 0.80, 1.19).sub(pNeck).normalize();
  shadeHolder.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), aimDir);
  shadeHolder.add(deskLampShade);
  lampGroup.add(shadeHolder);

  const deskLampHalo = addGlowHalo(-1.46, 1.13, 1.26, 0.46, 0xffcc7a, 0.45);

  interactables.push({
    mesh: deskLampShade,
    label: 'Toggle Desk Lamp',
    type: 'deskLamp',
    state: true,
    data: { bulbMat, innerShadeMat, halo: deskLampHalo }
  });

  // ---------------------------------------------------------------------------
  // 3. Study Desk Props (Tablet, Leather Mat, Curved Sketchbook, Journal, Frame, Plant)
  // ---------------------------------------------------------------------------

  // 3A. Angled Dark Tablet on Sleek Aluminum/Black Stand (displaying '10:25')
  const tabletGroup = new THREE.Group();
  tabletGroup.position.set(-1.69, 0.760, 1.21);
  tabletGroup.rotation.y = 0.36; // Angled toward eye-level & macro cameras
  scene.add(tabletGroup);

  const standMat = mats.brushedSteelMat ?? mats.blackMetalMat;
  // Stand base foot + angled rear easel strut
  const standBase = new THREE.Mesh(new RoundedBoxGeometry(0.095, 0.004, 0.11, 2, 0.0015), standMat);
  standBase.position.set(-0.005, 0.002, 0);
  standBase.castShadow = true;
  standBase.receiveShadow = true;
  tabletGroup.add(standBase);

  const standArm = new THREE.Mesh(new RoundedBoxGeometry(0.006, 0.105, 0.044, 2, 0.0015), standMat);
  standArm.position.set(-0.020, 0.052, 0);
  standArm.rotation.z = 0.26;
  standArm.castShadow = true;
  tabletGroup.add(standArm);

  // Tablet body leaned back onto stand (+Z rot tilts top toward -X wall)
  const tabletTilt = new THREE.Group();
  tabletTilt.position.set(0.006, 0.080, 0);
  tabletTilt.rotation.z = 0.30;
  tabletGroup.add(tabletTilt);

  const tabletBezelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22, roughness: 0.32, metalness: 0.70
  });
  const tabletBody = new THREE.Mesh(new RoundedBoxGeometry(0.008, 0.146, 0.206, 3, 0.003), tabletBezelMat);
  tabletBody.castShadow = true;
  tabletBody.receiveShadow = true;
  tabletTilt.add(tabletBody);

  const screenMat = new THREE.MeshStandardMaterial({
    map: tex.tabletScreenTex ?? null,
    emissiveMap: tex.tabletScreenTex ?? null,
    color: 0xffffff,
    emissive: 0xdbe6f6,
    emissiveIntensity: 0.85,
    roughness: 0.14,
    metalness: 0.05
  });
  const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.192, 0.132), screenMat);
  tabletScreen.position.set(0.0044, 0, 0);
  tabletScreen.rotation.y = Math.PI / 2;
  tabletTilt.add(tabletScreen);

  // Subtle front bezel camera lens dot
  const camDot = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 12), mats.blackMetalMat);
  camDot.position.set(0.0045, 0.069, 0);
  camDot.rotation.y = Math.PI / 2;
  tabletTilt.add(camDot);

  // 3B. Dark Leather Desk Mat + Curved Open Ruled Sketchbook + Diagonal Pen
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x221f1c,
    bumpMap: tex.linenNormal ?? tex.walnutNormal ?? null,
    bumpScale: 0.002,
    roughness: 0.74,
    metalness: 0.04
  });
  rbox(0.36, 0.006, 0.56, 0.0025, -1.42, 0.763, 0.88, leatherMat, true, true, false);

  // Sketchbook outer dark hardcover resting on the leather mat (Y = 0.766)
  const sbCoverMat = new THREE.MeshStandardMaterial({ color: 0x1e1d1b, roughness: 0.68 });
  rbox(0.268, 0.005, 0.378, 0.002, -1.42, 0.7685, 0.88, sbCoverMat, true, true, false);

  // Cream page block sides beneath left & right page halves
  [-0.091, 0.091].forEach((oz) => {
    rbox(0.252, 0.011, 0.178, 0.002, -1.42, 0.7765, 0.88 + oz, bookPageMat, true, true, false);
  });
  // Dark center spine crease strip
  box(0.258, 0.004, 0.014, -1.42, 0.772, 0.88, darkRecessMat, false, true, false);

  // Sculpted curved open ruled pages (spine along X, left page +Z, right page -Z, page top -X)
  const sbW = 0.364, sbH = 0.254;
  const pageGeo = new THREE.PlaneGeometry(sbW, sbH, 32, 8);
  const pPos = pageGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const px = pPos.getX(i);
    const s = Math.abs(px) / (sbW / 2);
    // Zero at center crease (s=0), gentle lifted page arch across each half
    const arch = Math.sin(Math.pow(s, 0.75) * Math.PI) * 0.010 + (s > 0.04 ? 0.002 : -0.002);
    pPos.setZ(i, arch);
  }
  pageGeo.rotateX(-Math.PI / 2);
  pageGeo.rotateY(Math.PI / 2);
  pageGeo.computeVertexNormals();

  const openPagesMesh = new THREE.Mesh(pageGeo, new THREE.MeshStandardMaterial({
    map: tex.openBookTex,
    roughness: 0.84,
    metalness: 0.01
  }));
  openPagesMesh.position.set(-1.42, 0.782, 0.88);
  openPagesMesh.castShadow = true;
  openPagesMesh.receiveShadow = true;
  scene.add(openPagesMesh);

  // Diagonal gel/fountain pen resting beside the sketchbook
  const penGroup = new THREE.Group();
  penGroup.position.set(-1.35, 0.7705, 0.64);
  penGroup.rotation.y = 0.42;
  scene.add(penGroup);
  const penBarrel = cyl(0.0042, 0.0042, 0.115, 0, 0, 0, mats.blackMetalMat, true, true, 12, false, penGroup);
  penBarrel.rotation.x = Math.PI / 2;
  const penTip = cyl(0.0009, 0.0042, 0.022, 0, 0, -0.0685, standMat, true, false, 12, false, penGroup);
  penTip.rotation.x = -Math.PI / 2;
  const penRing = cyl(0.0046, 0.0046, 0.005, 0, 0, 0.012, standMat, false, false, 12, false, penGroup);
  penRing.rotation.x = Math.PI / 2;
  box(0.002, 0.003, 0.036, 0, 0.0048, 0.034, standMat, false, false, false, penGroup);

  // 3C. Closed Sage/Dark-Green Hardcover Journal at Back-Right of Desk
  const journalGroup = new THREE.Group();
  journalGroup.position.set(-1.55, 0.760, 0.46);
  journalGroup.rotation.y = 0.06;
  scene.add(journalGroup);
  const journalMat = new THREE.MeshStandardMaterial({ color: 0x2f3d33, roughness: 0.62 });
  rbox(0.22, 0.0035, 0.165, 0.0015, 0, 0.0018, 0, journalMat, true, true, false, journalGroup);
  box(0.212, 0.011, 0.157, 0.002, 0.009, 0, bookPageMat, false, true, false, journalGroup);
  rbox(0.22, 0.0035, 0.165, 0.0015, 0, 0.0162, 0, journalMat, true, true, false, journalGroup);
  rbox(0.012, 0.018, 0.165, 0.004, -0.105, 0.009, 0, journalMat, true, true, false, journalGroup);
  // Subtle elastic band strap near edge
  box(0.006, 0.019, 0.167, 0.082, 0.009, 0, darkRecessMat, false, false, false, journalGroup);

  // 3D. Small Angled Wooden Photo Frame Leaning Near Wall
  const frameGroup = new THREE.Group();
  frameGroup.position.set(-1.73, 0.760, 0.42);
  frameGroup.rotation.y = 0.22;
  scene.add(frameGroup);

  const frameTilt = new THREE.Group();
  frameTilt.position.set(0, 0.078, 0);
  frameTilt.rotation.z = 0.19; // Leans back toward wall
  frameGroup.add(frameTilt);

  // 4-piece walnut frame around recessed passe-partout + print
  box(0.014, 0.155, 0.014, 0, 0, -0.056, mats.walnutMat, true, true, false, frameTilt);
  box(0.014, 0.155, 0.014, 0, 0, 0.056, mats.walnutMat, true, true, false, frameTilt);
  box(0.014, 0.014, 0.126, 0, 0.0705, 0, mats.walnutMat, true, true, false, frameTilt);
  box(0.014, 0.014, 0.126, 0, -0.0705, 0, mats.walnutMat, true, true, false, frameTilt);
  box(0.005, 0.130, 0.102, -0.003, 0, 0, new THREE.MeshStandardMaterial({ color: 0xefeae0, roughness: 0.85 }), false, true, false, frameTilt);
  const framePrint = new THREE.Mesh(
    new THREE.PlaneGeometry(0.076, 0.102),
    new THREE.MeshStandardMaterial({ map: tex.forestArtTex, roughness: 0.65 })
  );
  framePrint.position.set(0.0005, 0, 0);
  framePrint.rotation.y = Math.PI / 2;
  frameTilt.add(framePrint);
  // Rear easel prop
  const easel = box(0.006, 0.10, 0.022, -0.022, 0.044, 0, darkRecessMat, true, false, false, frameGroup);
  easel.rotation.z = -0.35;

  // 3E. Ribbed Stoneware Desk Pot with Crisp Waxy Plant (Z = 0.18)
  createLathePot(0.052, 0.042, 0.088, -1.70, 0.760, 0.18, stonewareMat, true);
  populatePotFoliage(-1.70, 0.838, 0.18, 16, 0.54, 0.010, 0.24);

  // ---------------------------------------------------------------------------
  // 4. Ergonomic Curved Walnut & Linen Study Chair (interactables: 'sit')
  // ---------------------------------------------------------------------------
  const chairX = -0.96, chairZ = 0.88;
  addShadow(chairX, chairZ, 0.60, 0.60, 0.66);

  const chairGroup = new THREE.Group();
  chairGroup.position.set(chairX, 0, chairZ);
  scene.add(chairGroup);

  // Tapered splayed walnut legs (top inset, floor flared outward)
  [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([sx, sz]) => {
    const pTop = new THREE.Vector3(sx * 0.18, 0.425, sz * 0.185);
    const pBot = new THREE.Vector3(sx * 0.215, 0.004, sz * 0.205);
    const dir = new THREE.Vector3().subVectors(pTop, pBot);
    const len = dir.length();
    const legGeo = new THREE.BoxGeometry(0.036, len, 0.036, 1, 2, 1);
    const lp = legGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const t = Math.max(0, (len / 2 - lp.getY(i)) / len);
      const s = 1 - t * 0.34;
      lp.setX(i, lp.getX(i) * s);
      lp.setZ(i, lp.getZ(i) * s);
    }
    legGeo.computeVertexNormals();
    const leg = new THREE.Mesh(legGeo, mats.walnutMat);
    leg.position.addVectors(pTop, pBot).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    leg.castShadow = true;
    leg.receiveShadow = true;
    chairGroup.add(leg);
  });

  // Under-seat walnut apron rails + side & cross stretchers
  rbox(0.40, 0.034, 0.026, 0.005, 0, 0.422, -0.185, mats.walnutMat, true, true, false, chairGroup);
  rbox(0.40, 0.034, 0.026, 0.005, 0, 0.422, 0.185, mats.walnutMat, true, true, false, chairGroup);
  rbox(0.026, 0.034, 0.40, 0.005, -0.18, 0.422, 0, mats.walnutMat, true, true, false, chairGroup);
  rbox(0.026, 0.034, 0.40, 0.005, 0.18, 0.422, 0, mats.walnutMat, true, true, false, chairGroup);

  [-0.196, 0.196].forEach((sz) => {
    createJointRod(new THREE.Vector3(-0.198, 0.175, sz), new THREE.Vector3(0.198, 0.175, sz), 0.011, mats.walnutMat, chairGroup);
  });
  createJointRod(new THREE.Vector3(0.02, 0.175, -0.196), new THREE.Vector3(0.02, 0.175, 0.196), 0.010, mats.walnutMat, chairGroup);

  // Sculpted ergonomic upholstered linen seat cushion (must remain a direct Mesh!)
  const seatGeo = new RoundedBoxGeometry(0.45, 0.064, 0.46, 5, 0.022);
  const sPos = seatGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const vx = sPos.getX(i), vy = sPos.getY(i), vz = sPos.getZ(i);
    const nx = vx / 0.225, nz = vz / 0.23;
    const bucketDip = vy > 0 ? -0.008 * (1 - nx * nx) * (1 - nz * nz) : 0;
    const waterfallFront = vx < -0.09 ? -0.015 * Math.pow((-0.09 - vx) / 0.135, 2) : 0;
    sPos.setY(i, vy + bucketDip + waterfallFront);
  }
  seatGeo.computeVertexNormals();

  const chairSeatMat = new THREE.MeshPhysicalMaterial({
    color: 0xe3dcd0,
    bumpMap: tex.linenNormal ?? null,
    bumpScale: 0.008,
    roughness: 0.90,
    sheen: 0.55,
    sheenRoughness: 0.78
  });
  const chairSeat = new THREE.Mesh(seatGeo, chairSeatMat);
  chairSeat.position.set(chairX - 0.01, 0.468, chairZ);
  chairSeat.castShadow = true;
  chairSeat.receiveShadow = true;
  scene.add(chairSeat);

  // Gently curved walnut back stiles swept cleanly into rear face of backrest
  [-1, 1].forEach((sz) => {
    const pts = [
      new THREE.Vector3(0.178, 0.405, sz * 0.185),
      new THREE.Vector3(0.205, 0.545, sz * 0.192),
      new THREE.Vector3(0.231, 0.695, sz * 0.199),
      new THREE.Vector3(0.244, 0.820, sz * 0.202)
    ];
    createSweptRoundedBeam(pts, 0.014, 0.015, 0.005, mats.walnutMat, chairGroup);
  });

  // Arched ergonomic curved walnut backrest wrapping around the sitter
  const backGeo = new RoundedBoxGeometry(0.026, 0.215, 0.485, 4, 0.008);
  const bPos = backGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const bx0 = bPos.getX(i), by0 = bPos.getY(i), bz0 = bPos.getZ(i);
    const nz = bz0 / 0.2425;
    const ny = by0 / 0.1075;
    // Wrap wings forward (-X) around sitter while bowing center back (+X)
    const wrapX = -0.072 * (nz * nz) + 0.026;
    const lumbarX = 0.009 * (1 - ny * ny);
    const crownY = by0 > 0 ? 0.014 * (1 - nz * nz) : 0.005 * (1 - nz * nz);
    bPos.setXYZ(i, bx0 + wrapX + lumbarX, by0 + crownY, bz0);
  }
  backGeo.computeVertexNormals();
  const backrest = new THREE.Mesh(backGeo, mats.walnutMat);
  backrest.position.set(0.248, 0.762, 0);
  backrest.rotation.z = -0.14;
  backrest.castShadow = true;
  backrest.receiveShadow = true;
  chairGroup.add(backrest);

  colliders.push({ minX: -1.18, maxX: -0.73, minZ: 0.65, maxZ: 1.11 });
  interactables.push({
    mesh: chairSeat,
    label: 'Sit at Study Desk',
    type: 'sit',
    state: false,
    data: { pos: new THREE.Vector3(-0.96, 1.05, 0.88), yaw: Math.PI / 2 }
  });

  // ---------------------------------------------------------------------------
  // 5. Wall Calendar Pinboard & White Triple Rocker Switch Plate
  // ---------------------------------------------------------------------------
  // 4-piece walnut frame around recessed calendar pinboard (X = -1.89, Z = 0.86)
  const pbY = 1.18, pbZ = 0.86;
  rbox(0.022, 0.024, 1.30, 0.003, -1.889, pbY + 0.338, pbZ, mats.walnutMat, true, true, false);
  rbox(0.022, 0.024, 1.30, 0.003, -1.889, pbY - 0.338, pbZ, mats.walnutMat, true, true, false);
  rbox(0.022, 0.652, 0.024, 0.003, -1.889, pbY, pbZ - 0.638, mats.walnutMat, true, true, false);
  rbox(0.022, 0.652, 0.024, 0.003, -1.889, pbY, pbZ + 0.638, mats.walnutMat, true, true, false);

  const pinboardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.252, 0.652),
    new THREE.MeshStandardMaterial({
      map: tex.pinboardTex,
      roughness: 0.42, // Catches bright warm reflection from the desk lamp!
      metalness: 0.04
    })
  );
  pinboardFace.position.set(-1.888, pbY, pbZ);
  pinboardFace.rotation.y = Math.PI / 2;
  pinboardFace.receiveShadow = true;
  scene.add(pinboardFace);

  // 3D Pinned Pastel Notes + Tiny Pushpins
  const pinnedNotes = [
    { y: 1.32, z: 1.28, w: 0.072, h: 0.062, color: 0xd8e0c9, tilt: 0.04, pinColor: 0x2a2c29 },
    { y: 1.24, z: 1.06, w: 0.082, h: 0.058, color: 0xf0e4c4, tilt: -0.05, pinColor: 0x9c7b46 },
    { y: 1.04, z: 1.18, w: 0.068, h: 0.055, color: 0xe9dcd0, tilt: 0.03, pinColor: 0x2a2c29 },
    { y: 1.30, z: 0.78, w: 0.075, h: 0.064, color: 0xdde5d3, tilt: -0.03, pinColor: 0x9c7b46 },
    { y: 1.12, z: 0.62, w: 0.078, h: 0.060, color: 0xf1e8cf, tilt: 0.05, pinColor: 0x2a2c29 },
    { y: 1.28, z: 0.44, w: 0.070, h: 0.060, color: 0xd7decb, tilt: -0.04, pinColor: 0x2a2c29 }
  ];
  pinnedNotes.forEach((n) => {
    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.002, n.h, n.w),
      new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.85 })
    );
    note.position.set(-1.884, n.y, n.z);
    note.rotation.x = n.tilt;
    note.castShadow = true;
    note.receiveShadow = true;
    scene.add(note);

    const pin = new THREE.Mesh(
      new THREE.SphereGeometry(0.0042, 10, 8),
      new THREE.MeshStandardMaterial({ color: n.pinColor, roughness: 0.35, metalness: 0.5 })
    );
    pin.position.set(-1.880, n.y + n.h * 0.36, n.z);
    pin.castShadow = true;
    scene.add(pin);
  });

  // White Beveled Triple Rocker Light Switch Plate (X = -1.89, Y = 1.24, Z = 1.705 — clear of door casing at 1.770)
  const switchMat = new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.36, metalness: 0.02 });
  const switchPlate = rbox(0.010, 0.086, 0.112, 0.003, -1.893, 1.24, 1.705, switchMat, true, true, false);
  switchPlate.castShadow = true;
  box(0.004, 0.052, 0.080, -1.888, 1.24, 1.705, darkRecessMat, false, true, false);
  [-0.026, 0, 0.026].forEach((dz, idx) => {
    const rocker = rbox(0.010, 0.048, 0.022, 0.0015, -1.886, 1.24, 1.705 + dz, switchMat, true, true, false);
    rocker.rotation.z = idx === 1 ? -0.09 : 0.09;
  });

  // ---------------------------------------------------------------------------
  // 6. Two Floating Walnut Shelves (Y=1.68 & 2.15, Z=0.86) + LEDs + Books + Ivy
  // ---------------------------------------------------------------------------
  const bookColors = [0x2a2723, 0x8f826d, 0x4b5936, 0x6b4b32, 0x1e2226, 0x7c6548, 0x565e4d];

  // Lower Shelf (Y = 1.68, top = 1.699) & Upper Shelf (Y = 2.15, top = 2.169)
  [1.68, 2.15].forEach((sy, sIdx) => {
    const topY = sy + 0.019;
    rbox(0.28, 0.038, 1.62, 0.008, -1.76, sy, 0.86, mats.walnutMat, true, true, false);

    // Recessed under-shelf warm LED strip + aluminum channel
    box(0.024, 0.005, 1.54, -1.855, sy - 0.020, 0.86, mats.blackMetalMat, false, false, false);
    box(0.014, 0.004, 1.50, -1.855, sy - 0.023, 0.86, mats.coveLedMat, false, false, false);
    addGlowHalo(-1.79, sy - 0.11, 0.86, 0.92, 0xffbe64, 0.30);

    // Left-end planter (Z = 1.50)
    createLathePot(0.052, 0.042, 0.082, -1.74, topY, 1.50, sIdx === 0 ? stonewareMat : darkCeramicMat, false);
    populatePotFoliage(-1.74, topY + 0.075, 1.50, 15, 0.58, 0.012, 0.25);

    if (sIdx === 1) {
      // Upper Shelf: Tall left book group + natural leaning end book resting against neighbor
      let curZ = 1.34;
      [0.24, 0.22, 0.25, 0.21, 0.23, 0.20].forEach((bh, b) => {
        const th = 0.036 + (b % 2) * 0.006;
        const lean = b === 5 ? 0.17 : 0;
        const zPos = b === 5 ? curZ - 0.034 : curZ;
        const yOff = lean ? (th / 2) * Math.sin(Math.abs(lean)) : 0;
        createDetailedBook(0.18, bh, th, -1.76 + (b % 3 - 1) * 0.006, topY + yOff, zPos, bookColors[b % bookColors.length], lean);
        curZ -= th + 0.004;
      });
      // Mid-right book group
      let curZ2 = 0.88;
      [0.20, 0.22, 0.19, 0.21, 0.18].forEach((bh, b) => {
        const th = 0.034 + (b % 2) * 0.004;
        createDetailedBook(0.175, bh, th, -1.76 + (b % 2) * 0.008, topY, curZ2, bookColors[(b + 2) % bookColors.length]);
        curZ2 -= th + 0.003;
      });
      // Horizontal books + small ceramic vase toward right
      const stackTop = createHorizontalBookStack(-1.75, topY, 0.48, [
        { w: 0.18, d: 0.23, thickness: 0.034, color: bookColors[1], rotY: 0.04 },
        { w: 0.16, d: 0.21, thickness: 0.030, color: bookColors[3], rotY: -0.03 }
      ]);
      createLathePot(0.034, 0.028, 0.075, -1.74, stackTop, 0.47, stonewareMat, true);
    } else {
      // Lower Shelf: Upright book group + horizontal stack + ceramic pot
      let curZ = 1.32;
      [0.21, 0.23, 0.19, 0.22, 0.20, 0.21, 0.18].forEach((bh, b) => {
        const th = 0.035 + (b % 3 === 0 ? 0.006 : 0);
        const lean = b === 6 ? 0.16 : 0;
        const zPos = b === 6 ? curZ - 0.032 : curZ;
        const yOff = lean ? (th / 2) * Math.sin(Math.abs(lean)) : 0;
        createDetailedBook(0.18, bh, th, -1.76 + (b % 2 - 0.5) * 0.01, topY + yOff, zPos, bookColors[(b + 3) % bookColors.length], lean);
        curZ -= th + 0.004;
      });
      const stackTop = createHorizontalBookStack(-1.75, topY, 0.72, [
        { w: 0.18, d: 0.24, thickness: 0.034, color: bookColors[0], rotY: 0.02 },
        { w: 0.17, d: 0.22, thickness: 0.032, color: bookColors[5], rotY: -0.05 },
        { w: 0.15, d: 0.19, thickness: 0.028, color: bookColors[2], rotY: 0.03 }
      ]);
      createLathePot(0.040, 0.032, 0.062, -1.74, stackTop, 0.71, darkCeramicMat, true);
    }
  });

  // Right-end Ivy Planters on Upper (Y=2.169) & Lower (Y=1.699) Shelves (Z = 0.17)
  createLathePot(0.060, 0.048, 0.095, -1.70, 2.169, 0.17, darkCeramicMat, false);
  createLathePot(0.054, 0.044, 0.088, -1.70, 1.699, 0.17, stonewareMat, true);

  // Lush Multi-Tendril Cascading Ivy Plant (Curved Stems + 90+ Waxy Leaves!)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x334b1e, roughness: 0.74 });

  // Crown foliage bursting out of both right-end pots
  populatePotFoliage(-1.70, 2.255, 0.17, 18, 0.52, 0.015, 0.42);
  populatePotFoliage(-1.70, 1.778, 0.17, 14, 0.48, 0.015, 0.42);

  // 8 organic cascading vine stems draping over shelf lips down beside sage column (X=-1.60, Z=0.14)
  const tendrils = [
    // Upper shelf long primary cascades beside column
    {
      pts: [
        new THREE.Vector3(-1.69, 2.25, 0.13),
        new THREE.Vector3(-1.60, 2.18, 0.09),
        new THREE.Vector3(-1.58, 1.88, 0.05),
        new THREE.Vector3(-1.60, 1.52, 0.08),
        new THREE.Vector3(-1.61, 1.22, 0.05),
        new THREE.Vector3(-1.62, 0.96, 0.08)
      ],
      leaves: 17
    },
    {
      pts: [
        new THREE.Vector3(-1.68, 2.25, 0.18),
        new THREE.Vector3(-1.59, 2.16, 0.16),
        new THREE.Vector3(-1.56, 1.84, 0.14),
        new THREE.Vector3(-1.59, 1.48, 0.17),
        new THREE.Vector3(-1.60, 1.12, 0.13)
      ],
      leaves: 15
    },
    {
      pts: [
        new THREE.Vector3(-1.69, 2.24, 0.09),
        new THREE.Vector3(-1.61, 2.15, -0.02),
        new THREE.Vector3(-1.60, 1.82, -0.10),
        new THREE.Vector3(-1.62, 1.44, -0.06),
        new THREE.Vector3(-1.63, 1.14, -0.11)
      ],
      leaves: 14
    },
    {
      pts: [
        new THREE.Vector3(-1.68, 2.24, 0.23),
        new THREE.Vector3(-1.58, 2.15, 0.25),
        new THREE.Vector3(-1.57, 1.86, 0.21),
        new THREE.Vector3(-1.59, 1.50, 0.24),
        new THREE.Vector3(-1.61, 1.26, 0.20)
      ],
      leaves: 12
    },
    {
      pts: [
        new THREE.Vector3(-1.69, 2.24, 0.26),
        new THREE.Vector3(-1.59, 2.14, 0.31),
        new THREE.Vector3(-1.59, 1.86, 0.33),
        new THREE.Vector3(-1.61, 1.56, 0.29)
      ],
      leaves: 10
    },
    // Lower shelf fuller cascading tendrils
    {
      pts: [
        new THREE.Vector3(-1.68, 1.77, 0.16),
        new THREE.Vector3(-1.59, 1.69, 0.13),
        new THREE.Vector3(-1.58, 1.40, 0.11),
        new THREE.Vector3(-1.60, 1.04, 0.14)
      ],
      leaves: 11
    },
    {
      pts: [
        new THREE.Vector3(-1.68, 1.77, 0.21),
        new THREE.Vector3(-1.59, 1.68, 0.24),
        new THREE.Vector3(-1.58, 1.42, 0.27),
        new THREE.Vector3(-1.61, 1.18, 0.23)
      ],
      leaves: 10
    },
    {
      pts: [
        new THREE.Vector3(-1.69, 1.76, 0.10),
        new THREE.Vector3(-1.60, 1.68, 0.01),
        new THREE.Vector3(-1.61, 1.38, -0.04),
        new THREE.Vector3(-1.63, 1.08, -0.01)
      ],
      leaves: 11
    }
  ];

  tendrils.forEach(({ pts, leaves }, tIdx) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const stemGeo = new THREE.TubeGeometry(curve, 22, 0.0038, 6, false);
    const stemMesh = new THREE.Mesh(stemGeo, stemMat);
    stemMesh.castShadow = true;
    scene.add(stemMesh);

    for (let i = 0; i < leaves; i++) {
      const t = 0.07 + (i / Math.max(1, leaves - 1)) * 0.91;
      const p = curve.getPointAt(t);
      const side = i % 2 === 0 ? 1 : -1;
      const scale = THREE.MathUtils.lerp(0.60, 0.36, t) * (0.90 + ((i + tIdx) % 3) * 0.12);

      const lf = new THREE.Mesh(curvedLeafGeo, (i + tIdx) % 2 === 0 ? mats.waxyLeafMat1 : mats.waxyLeafMat2);
      lf.scale.setScalar(scale);
      lf.position.set(p.x + 0.005, p.y, p.z + side * 0.008);
      lf.rotation.order = 'YXZ';
      // Spread blades naturally toward room (+X) and eye-level viewer (+Z) while drooping down (-Y)
      lf.rotation.y = Math.PI / 2 - 0.35 + side * 0.62 + Math.sin(i * 1.9 + tIdx) * 0.42;
      lf.rotation.x = 1.78 + Math.cos(i * 2.1 + tIdx) * 0.30;
      lf.rotation.z = side * 0.28;
      lf.castShadow = true;
      lf.receiveShadow = true;
      scene.add(lf);
    }
  });

  return { deskLampShade, chairSeat };
}
