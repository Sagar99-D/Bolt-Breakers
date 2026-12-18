import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface SolidRamp {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  // Direction the ramp climbs toward: '+z', '-z', '+x', '-x'
  climbDir: '+z' | '-z' | '+x' | '-x';
}

export interface ArenaData {
  group: THREE.Group;
  boxes: SolidBox[];
  ramps: SolidRamp[];
  raycastMeshes: THREE.Object3D[];
  spawnPoints: THREE.Vector3[];
  halfSize: number;
  dispose: () => void;
}

export function buildArena(textures: ProceduralTextureSet): ArenaData {
  const group = new THREE.Group();
  const boxes: SolidBox[] = [];
  const ramps: SolidRamp[] = [];
  const raycastMeshes: THREE.Object3D[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const HALF = 34; // 68m x 68m playable arena

  // Materials
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.floorColor,
      roughnessMap: textures.floorRoughness,
      bumpMap: textures.floorBump,
      bumpScale: 0.035,
      roughness: 0.86,
      metalness: 0.14,
    })
  );
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.wallColor,
      bumpMap: textures.wallBump,
      bumpScale: 0.045,
      roughness: 0.68,
      metalness: 0.28,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      roughness: 0.38,
      metalness: 0.78,
    })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e242e,
      roughness: 0.32,
      metalness: 0.88,
    })
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.crateColor,
      bumpMap: textures.crateBump,
      bumpScale: 0.04,
      roughness: 0.62,
      metalness: 0.32,
    })
  );
  const hazardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.hazardColor,
      roughness: 0.55,
      metalness: 0.2,
    })
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x525b68,
      bumpMap: textures.floorBump,
      bumpScale: 0.025,
      roughness: 0.9,
      metalness: 0.08,
    })
  );
  const rampMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.rampColor,
      bumpMap: textures.rampBump,
      bumpScale: 0.03,
      roughness: 0.44,
      metalness: 0.68,
    })
  );
  const beaconEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.1,
      roughness: 0.3,
    })
  );
  const floodPanelEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: 0xffd28a,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );
  const cyanEmissive = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.8,
      roughness: 0.3,
    })
  );

  // Procedural Tactical Twilight Sky Dome (visual atmosphere only, excluded from raycast/collision)
  const skyGeo = trackGeo(new THREE.SphereGeometry(148, 32, 18));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, -0.2, 1.0);
          vec3 zenith = vec3(0.03, 0.05, 0.11);
          vec3 midSky = vec3(0.09, 0.14, 0.24);
          vec3 horizon = vec3(0.24, 0.18, 0.16);
          vec3 ground = vec3(0.06, 0.08, 0.12);
          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.26, h));
          col = mix(col, zenith, smoothstep(0.22, 0.85, h));
          if (h < 0.0) {
            col = mix(horizon, ground, smoothstep(0.0, -0.18, h));
          }
          // Subtle warm sunset glow toward key light direction
          vec3 sunDir = normalize(vec3(0.55, 0.22, 0.44));
          float sunGlow = pow(max(dot(normalize(vWorldDir), sunDir), 0.0), 10.0);
          col += vec3(0.45, 0.26, 0.12) * sunGlow;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // Ground plane (extended beyond perimeter for skyline continuity)
  const floorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(160, 160)), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  raycastMeshes.push(floorMesh);

  // Helper to add a solid AABB mesh + collision box
  const addSolidBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    castShadow = true
  ) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    raycastMeshes.push(mesh);
    boxes.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: cy - h / 2,
      maxY: cy + h / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
    });
    return mesh;
  };

  // Composite Multi-part Crate (bottom-center aligned on floor or platform)
  const addCompositeCrate = (cx: number, baseY: number, cz: number, size = 2.0) => {
    const crateGroup = new THREE.Group();
    crateGroup.position.set(cx, baseY, cz);

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(size, size, size)), crateMat);
    body.position.y = size / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    crateGroup.add(body);
    raycastMeshes.push(body);

    // Top trim collar (varied metalness/roughness)
    const collar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(size + 0.08, 0.14, size + 0.08)),
      darkMetalMat
    );
    collar.position.y = size - 0.07;
    collar.castShadow = true;
    crateGroup.add(collar);

    // Hazard base band
    const band = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(size + 0.04, 0.18, size + 0.04)),
      hazardMat
    );
    band.position.y = 0.09;
    crateGroup.add(band);

    group.add(crateGroup);
    boxes.push({
      minX: cx - size / 2,
      maxX: cx + size / 2,
      minY: baseY,
      maxY: baseY + size,
      minZ: cz - size / 2,
      maxZ: cz + size / 2,
    });
  };

  // Composite Tactical Cover Barrier (bottom-center grounded)
  const addCoverBarrier = (cx: number, baseY: number, cz: number, w: number, d: number, h = 1.35) => {
    const barrierGroup = new THREE.Group();
    barrierGroup.position.set(cx, baseY, cz);

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.35, d)), darkMetalMat);
    base.position.y = 0.175;
    base.castShadow = true;
    base.receiveShadow = true;
    barrierGroup.add(base);

    const shield = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.96, h - 0.35, d * 0.72)),
      concreteMat
    );
    shield.position.y = 0.35 + (h - 0.35) / 2;
    shield.castShadow = true;
    shield.receiveShadow = true;
    barrierGroup.add(shield);
    raycastMeshes.push(base, shield);

    const topRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.98, 0.12, d * 0.78)),
      steelMat
    );
    topRail.position.y = h - 0.06;
    barrierGroup.add(topRail);

    // Subtle accent light strip
    const strip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w * 0.6, 0.06, d * 0.76)),
      cyanEmissive
    );
    strip.position.y = h * 0.68;
    barrierGroup.add(strip);

    group.add(barrierGroup);
    boxes.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
    });
  };

  // Walkable Solid Ramp Builder (extruded right-triangle wedge + side rails)
  const addRamp = (
    cx: number,
    baseY: number,
    cz: number,
    width: number,
    length: number,
    height: number,
    climbDir: '+z' | '-z' | '+x' | '-x'
  ) => {
    // Shape in XY: x from -length/2 to +length/2, y from 0 to height (climbing +X)
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0);
    shape.lineTo(length / 2, 0);
    shape.lineTo(length / 2, height);
    shape.closePath();

    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: width,
        bevelEnabled: false,
      })
    );
    // Center along Z extrusion
    geo.translate(0, 0, -width / 2);

    const rampMesh = new THREE.Mesh(geo, rampMat);
    rampMesh.position.set(cx, baseY, cz);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;

    // Rotate so local +X points in climbDir
    if (climbDir === '+x') rampMesh.rotation.y = 0;
    else if (climbDir === '-x') rampMesh.rotation.y = Math.PI;
    else if (climbDir === '-z') rampMesh.rotation.y = Math.PI / 2;
    else if (climbDir === '+z') rampMesh.rotation.y = -Math.PI / 2;

    group.add(rampMesh);
    raycastMeshes.push(rampMesh);

    const isX = climbDir === '+x' || climbDir === '-x';
    const spanX = isX ? length : width;
    const spanZ = isX ? width : length;

    ramps.push({
      minX: cx - spanX / 2,
      maxX: cx + spanX / 2,
      minZ: cz - spanZ / 2,
      maxZ: cz + spanZ / 2,
      baseY,
      topY: baseY + height,
      climbDir,
    });
  };

  // 1. Arena Perimeter Reinforced Walls (North, South, East, West)
  const wallH = 7.5;
  const wallT = 2.0;
  addSolidBox(0, wallH / 2, -HALF - wallT / 2, HALF * 2 + wallT * 2, wallH, wallT, wallMat, false);
  addSolidBox(0, wallH / 2, HALF + wallT / 2, HALF * 2 + wallT * 2, wallH, wallT, wallMat, false);
  addSolidBox(-HALF - wallT / 2, wallH / 2, 0, wallT, wallH, HALF * 2, wallMat, false);
  addSolidBox(HALF + wallT / 2, wallH / 2, 0, wallT, wallH, HALF * 2, wallMat, false);

  // Corner Industrial Pylons + Beacons (visual landmarks)
  const cornerCoords = [
    [-HALF + 1.5, -HALF + 1.5],
    [HALF - 1.5, -HALF + 1.5],
    [-HALF + 1.5, HALF - 1.5],
    [HALF - 1.5, HALF - 1.5],
  ];
  for (const [px, pz] of cornerCoords) {
    addSolidBox(px, 4.5, pz, 3.0, 9.0, 3.0, darkMetalMat, true);
    const beacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.4, 2.2)), beaconEmissive);
    beacon.position.set(px, 9.2, pz);
    group.add(beacon);

    // Overhead stadium floodlight gantry angled inward toward center arena
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 2.4, 8)), steelMat);
    mast.position.set(px, 10.4, pz);
    group.add(mast);

    const floodRig = new THREE.Group();
    floodRig.position.set(px, 11.4, pz);
    floodRig.lookAt(0, 1.5, 0);
    const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.9, 0.45)), darkMetalMat);
    const panel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.62, 0.08)), floodPanelEmissive);
    panel.position.z = 0.24;
    floodRig.add(housing, panel);
    group.add(floodRig);
  }

  // 2. Central Elevated Command Platform + Twin Ramps
  const centerH = 2.4;
  addSolidBox(0, centerH / 2, 0, 10.0, centerH, 10.0, steelMat, true);
  // Decorative top deck trim
  const centerTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.3, 0.16, 10.3)), hazardMat);
  centerTrim.position.set(0, centerH - 0.08, 0);
  group.add(centerTrim);

  // Two opposing ramps climbing onto the central platform (+X on left, -X on right)
  addRamp(-8.5, 0, 0, 4.2, 7.0, centerH, '+x');
  addRamp(8.5, 0, 0, 4.2, 7.0, centerH, '-x');
  // Cover crates on top of center platform
  addCompositeCrate(-2.8, centerH, -2.8, 1.4);
  addCompositeCrate(2.8, centerH, 2.8, 1.4);

  // 3. North & South Elevated Sniper/Flank Decks + Ramps
  const flankH = 3.0;
  addSolidBox(0, flankH / 2, -23, 14.0, flankH, 6.5, steelMat, true);
  addRamp(-10.5, 0, -23, 3.6, 7.0, flankH, '+x');
  addRamp(10.5, 0, -23, 3.6, 7.0, flankH, '-x');
  addCoverBarrier(0, flankH, -20.4, 5.2, 0.65, 1.15);

  addSolidBox(0, flankH / 2, 23, 14.0, flankH, 6.5, steelMat, true);
  addRamp(-10.5, 0, 23, 3.6, 7.0, flankH, '+x');
  addRamp(10.5, 0, 23, 3.6, 7.0, flankH, '-x');
  addCoverBarrier(0, flankH, 20.4, 5.2, 0.65, 1.15);

  // 4. Mid-field Cover Barriers, Pillars & Crate Stacks
  // West & East Tactical Cover Lanes
  addCoverBarrier(-18, 0, -7, 1.1, 4.8, 1.45);
  addCoverBarrier(-18, 0, 7, 1.1, 4.8, 1.45);
  addCoverBarrier(18, 0, -7, 1.1, 4.8, 1.45);
  addCoverBarrier(18, 0, 7, 1.1, 4.8, 1.45);

  // Inner courtyard cover
  addCoverBarrier(-7.5, 0, -11.5, 4.2, 1.0, 1.35);
  addCoverBarrier(7.5, 0, 11.5, 4.2, 1.0, 1.35);
  addCoverBarrier(7.5, 0, -11.5, 4.2, 1.0, 1.35);
  addCoverBarrier(-7.5, 0, 11.5, 4.2, 1.0, 1.35);

  // Crate clusters (some climbable/jumpable!)
  addCompositeCrate(-24, 0, -17, 2.2);
  addCompositeCrate(-21.6, 0, -17.4, 1.6);
  addCompositeCrate(-24, 2.2, -17, 1.4); // stacked crate

  addCompositeCrate(24, 0, 17, 2.2);
  addCompositeCrate(21.6, 0, 17.4, 1.6);
  addCompositeCrate(24, 2.2, 17, 1.4);

  addCompositeCrate(-24, 0, 17, 2.0);
  addCompositeCrate(24, 0, -17, 2.0);

  // Four structural pillars
  const pillarPositions = [
    [-14, -14],
    [14, -14],
    [-14, 14],
    [14, 14],
  ];
  for (const [px, pz] of pillarPositions) {
    addSolidBox(px, 3.2, pz, 2.4, 6.4, 2.4, darkMetalMat, true);
    const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.55, 0.28, 2.55)), hazardMat);
    band.position.set(px, 1.4, pz);
    group.add(band);
  }

  // 5. Distant Skyline Silhouettes outside arena walls (atmosphere & depth)
  const skylineGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const skylineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.9,
      metalness: 0.2,
    })
  );
  const towerCount = 28;
  const skylineMesh = new THREE.InstancedMesh(skylineGeo, skylineMat, towerCount);
  const skylineTrimMesh = new THREE.InstancedMesh(skylineGeo, cyanEmissive, towerCount);
  const dummy = new THREE.Object3D();
  const trimDummy = new THREE.Object3D();
  for (let i = 0; i < towerCount; i++) {
    const angle = (i / towerCount) * Math.PI * 2;
    const dist = 54 + (i % 3) * 10;
    const h = 16 + ((i * 17) % 28);
    const w = 6 + ((i * 7) % 8);
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    dummy.position.set(tx, h / 2, tz);
    dummy.scale.set(w, h, w);
    dummy.rotation.y = angle;
    dummy.updateMatrix();
    skylineMesh.setMatrixAt(i, dummy.matrix);

    trimDummy.position.set(tx, h - 1.6, tz);
    trimDummy.scale.set(w * 1.02, 0.35, w * 1.02);
    trimDummy.rotation.y = angle;
    trimDummy.updateMatrix();
    skylineTrimMesh.setMatrixAt(i, trimDummy.matrix);
  }
  skylineMesh.instanceMatrix.needsUpdate = true;
  skylineMesh.computeBoundingSphere();
  skylineTrimMesh.instanceMatrix.needsUpdate = true;
  skylineTrimMesh.computeBoundingSphere();
  group.add(skylineMesh, skylineTrimMesh);

  // Enemy perimeter spawn points (safe open zones away from center start)
  const spawnPoints = [
    new THREE.Vector3(-28, 0, -28),
    new THREE.Vector3(28, 0, -28),
    new THREE.Vector3(-28, 0, 28),
    new THREE.Vector3(28, 0, 28),
    new THREE.Vector3(-28, 0, 0),
    new THREE.Vector3(28, 0, 0),
    new THREE.Vector3(0, 0, -29),
    new THREE.Vector3(0, 0, 29),
    new THREE.Vector3(-20, 0, -28),
    new THREE.Vector3(20, 0, 28),
  ];

  return {
    group,
    boxes,
    ramps,
    raycastMeshes,
    spawnPoints,
    halfSize: HALF,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
