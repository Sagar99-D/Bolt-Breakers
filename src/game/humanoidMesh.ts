import * as THREE from 'three';
import { WeaponId } from './types';

export type HumanoidVariant = 'player' | 'trooper' | 'recon' | 'juggernaut';

export interface HumanoidMaterials {
  armorMat: THREE.Material;
  clothMat: THREE.Material;
  gearMat: THREE.Material;
  visorMat: THREE.Material;
  skinMat: THREE.Material;
  weaponDarkMat: THREE.Material;
  weaponMetalMat: THREE.Material;
  accentMat: THREE.Material;
}

export interface HumanoidRigParts {
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponMount: THREE.Group;
}

export interface HumanoidOptions {
  variant: HumanoidVariant;
  scale: number;
  materials: HumanoidMaterials;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  onPartMesh?: (mesh: THREE.Mesh, isHead: boolean) => void;
  rangedWeapon?: boolean;
}

const _downAxis = new THREE.Vector3(0, -1, 0);
const _tmpDir = new THREE.Vector3();

function aimLimbSegment(obj: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): number {
  _tmpDir.subVectors(to, from);
  const len = _tmpDir.length();
  if (len > 0.0001) {
    _tmpDir.divideScalar(len);
    obj.quaternion.setFromUnitVectors(_downAxis, _tmpDir);
  }
  return len;
}

function makeBootGeometry(
  s: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.075 * s, 0);
  shape.lineTo(0.145 * s, 0);
  shape.lineTo(0.15 * s, 0.045 * s);
  shape.lineTo(0.08 * s, 0.078 * s);
  shape.lineTo(0.04 * s, 0.13 * s);
  shape.lineTo(-0.068 * s, 0.13 * s);
  shape.closePath();

  const w = 0.098 * s;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: w,
    bevelEnabled: true,
    bevelThickness: 0.008 * s,
    bevelSize: 0.008 * s,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -w / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return trackGeo(geo);
}

function makePlateGeometry(
  w: number,
  h: number,
  d: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.45, -h * 0.5);
  shape.lineTo(w * 0.45, -h * 0.5);
  shape.lineTo(w * 0.5, h * 0.18);
  shape.lineTo(w * 0.3, h * 0.5);
  shape.lineTo(-w * 0.3, h * 0.5);
  shape.lineTo(-w * 0.5, h * 0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return trackGeo(geo);
}

export function buildHumanoidBody(opts: HumanoidOptions): HumanoidRigParts {
  const { variant, scale: s, materials: m, trackGeo, onPartMesh } = opts;
  const isHeavy = variant === 'juggernaut';
  const isRecon = variant === 'recon';
  const bulk = isHeavy ? 1.18 : isRecon ? 0.92 : 1.0;

  const reg = (mesh: THREE.Mesh, isHead = false) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (onPartMesh) onPartMesh(mesh, isHead);
    return mesh;
  };

  const bodyPivot = new THREE.Group();

  // ---------------- LEGS (Hip pivot at y = 0.84*s -> Knee at -0.39*s -> Boot at -0.84*s) ----------------
  const hipY = 0.84 * s;
  const hipSpread = (isHeavy ? 0.165 : 0.135) * s;
  const bootGeo = makeBootGeometry(s, trackGeo);
  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.074 * s * bulk, 0.24 * s, 6, 12));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.064 * s * bulk, 0.048 * s * bulk, 0.33 * s, 12));
  const kneeGeo = trackGeo(new THREE.SphereGeometry(0.068 * s * bulk, 10, 8));

  const makeLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * hipSpread, hipY, 0);

    const thigh = reg(new THREE.Mesh(thighGeo, m.clothMat));
    thigh.position.y = -0.19 * s;
    thigh.scale.set(1, 1, 1.05);
    hip.add(thigh);

    const thighRig = reg(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04 * s, 0.14 * s, 0.1 * s)), m.gearMat)
    );
    thighRig.position.set(side * 0.078 * s * bulk, -0.18 * s, 0.01 * s);
    hip.add(thighRig);

    const knee = new THREE.Group();
    knee.position.set(0, -0.39 * s, 0);

    const kneePad = reg(new THREE.Mesh(kneeGeo, m.gearMat));
    kneePad.scale.set(0.95, 1.05, 0.85);
    kneePad.position.z = 0.03 * s;
    knee.add(kneePad);

    const shin = reg(new THREE.Mesh(shinGeo, isHeavy ? m.armorMat : m.clothMat));
    shin.position.y = -0.19 * s;
    knee.add(shin);

    const greave = reg(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.068 * s * bulk, 0.052 * s * bulk, 0.25 * s, 10, 1, false, -0.9, 1.8)),
        m.armorMat
      )
    );
    greave.position.set(0, -0.18 * s, 0.012 * s);
    knee.add(greave);

    const boot = reg(new THREE.Mesh(bootGeo, m.gearMat));
    boot.position.set(0, -0.45 * s, 0);
    knee.add(boot);

    hip.add(knee);
    return { hip, knee };
  };

  const leftLegParts = makeLeg(-1);
  const rightLegParts = makeLeg(1);
  bodyPivot.add(leftLegParts.hip, rightLegParts.hip);

  // ---------------- PELVIS & TACTICAL DUTY BELT ----------------
  const pelvis = reg(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.155 * s * bulk, 0.172 * s * bulk, 0.17 * s, 14)),
      m.clothMat
    )
  );
  pelvis.scale.set(1.12, 1, 0.78);
  pelvis.position.y = 0.88 * s;
  bodyPivot.add(pelvis);

  const belt = reg(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.172 * s * bulk, 0.175 * s * bulk, 0.06 * s, 14)),
      m.gearMat
    )
  );
  belt.scale.set(1.14, 1, 0.82);
  belt.position.y = 0.94 * s;
  bodyPivot.add(belt);

  const buckle = reg(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075 * s, 0.05 * s, 0.03 * s)), m.weaponMetalMat)
  );
  buckle.position.set(0, 0.94 * s, 0.14 * s * bulk);
  bodyPivot.add(buckle);

  // ---------------- TORSO & BALLISTIC PLATE CARRIER ----------------
  const torsoY = 1.18 * s;
  const chest = reg(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.205 * s * bulk, 0.152 * s * bulk, 0.46 * s, 16)),
      m.clothMat
    )
  );
  chest.scale.set(1.14, 1, 0.72);
  chest.position.y = torsoY;
  bodyPivot.add(chest);

  const plateGeo = makePlateGeometry(0.29 * s * bulk, 0.34 * s, 0.045 * s * bulk, trackGeo);
  const frontPlate = reg(new THREE.Mesh(plateGeo, m.armorMat));
  frontPlate.position.set(0, torsoY + 0.02 * s, 0.125 * s * bulk);
  const backPlate = reg(new THREE.Mesh(plateGeo, m.armorMat));
  backPlate.position.set(0, torsoY + 0.02 * s, -0.115 * s * bulk);
  bodyPivot.add(frontPlate, backPlate);

  const strapGeo = trackGeo(new THREE.BoxGeometry(0.065 * s, 0.04 * s, 0.25 * s * bulk));
  const strapL = reg(new THREE.Mesh(strapGeo, m.gearMat));
  strapL.position.set(-0.11 * s * bulk, 1.4 * s, 0);
  const strapR = reg(new THREE.Mesh(strapGeo, m.gearMat));
  strapR.position.set(0.11 * s * bulk, 1.4 * s, 0);
  bodyPivot.add(strapL, strapR);

  const pouchGeo = trackGeo(new THREE.BoxGeometry(0.065 * s, 0.11 * s, 0.045 * s));
  for (let i = -1; i <= 1; i++) {
    const pouch = reg(new THREE.Mesh(pouchGeo, m.gearMat));
    pouch.position.set(i * 0.08 * s * bulk, torsoY - 0.07 * s, 0.155 * s * bulk);
    bodyPivot.add(pouch);
  }

  const pack = reg(
    new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24 * s * bulk, 0.31 * s, 0.11 * s * bulk)),
      m.gearMat
    )
  );
  pack.position.set(0, torsoY + 0.01 * s, -0.175 * s * bulk);
  bodyPivot.add(pack);

  if (isHeavy) {
    const gorget = reg(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.145 * s, 0.165 * s, 0.09 * s, 14)),
        m.armorMat
      )
    );
    gorget.position.set(0, 1.43 * s, 0.01 * s);
    bodyPivot.add(gorget);

    const pauldronGeo = trackGeo(new THREE.SphereGeometry(0.135 * s, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65));
    const pL = reg(new THREE.Mesh(pauldronGeo, m.armorMat));
    pL.position.set(-0.275 * s, 1.36 * s, 0);
    pL.rotation.z = 0.55;
    const pR = reg(new THREE.Mesh(pauldronGeo, m.armorMat));
    pR.position.set(0.275 * s, 1.36 * s, 0);
    pR.rotation.z = -0.55;
    bodyPivot.add(pL, pR);

    const coreBar = reg(
      new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12 * s, 0.032 * s, 0.02 * s)), m.visorMat)
    );
    coreBar.position.set(0, torsoY + 0.11 * s, 0.158 * s * bulk);
    bodyPivot.add(coreBar);
  } else if (isRecon) {
    const podGeo = trackGeo(new THREE.CapsuleGeometry(0.042 * s, 0.14 * s, 4, 8));
    const podL = reg(new THREE.Mesh(podGeo, m.armorMat));
    podL.position.set(-0.08 * s, torsoY + 0.04 * s, -0.22 * s);
    podL.rotation.x = 0.22;
    const podR = reg(new THREE.Mesh(podGeo, m.armorMat));
    podR.position.set(0.08 * s, torsoY + 0.04 * s, -0.22 * s);
    podR.rotation.x = 0.22;
    bodyPivot.add(podL, podR);

    const tacNode = reg(
      new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.026 * s, 8, 8)), m.visorMat)
    );
    tacNode.position.set(0, torsoY + 0.09 * s, 0.155 * s);
    bodyPivot.add(tacNode);
  } else {
    const radioAnt = reg(
      new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.006 * s, 0.01 * s, 0.28 * s, 6)), m.gearMat)
    );
    radioAnt.position.set(-0.11 * s, 1.48 * s, -0.17 * s);
    bodyPivot.add(radioAnt);
  }

  // ---------------- NECK & SCULPTED HUMAN HEAD + HELMET ----------------
  const neck = reg(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.058 * s, 0.068 * s, 0.11 * s, 12)),
      m.skinMat
    )
  );
  neck.position.set(0, 1.44 * s, 0.01 * s);
  bodyPivot.add(neck);

  // Head pivot centered at y = 1.56*s (exact match to server headshot hitbox y+1.56*scale)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.56 * s, 0.01 * s);

  const cranium = reg(
    new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115 * s, 14, 12)), m.skinMat),
    true
  );
  cranium.scale.set(0.88, 1.04, 0.98);
  headGroup.add(cranium);

  const lowerFaceMask = reg(
    new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.092 * s, 0.072 * s, 0.105 * s, 12)),
      m.gearMat
    ),
    true
  );
  lowerFaceMask.scale.set(0.92, 1, 0.95);
  lowerFaceMask.position.set(0, -0.052 * s, 0.018 * s);
  headGroup.add(lowerFaceMask);

  const helmetShell = reg(
    new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.132 * s * (isHeavy ? 1.08 : 1), 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      m.armorMat
    ),
    true
  );
  helmetShell.scale.set(0.96, 1.02, 1.06);
  helmetShell.position.set(0, 0.022 * s, -0.008 * s);
  helmetShell.rotation.x = -0.14;
  headGroup.add(helmetShell);

  const nvgMount = reg(
    new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046 * s, 0.048 * s, 0.026 * s)), m.gearMat),
    true
  );
  nvgMount.position.set(0, 0.078 * s, 0.125 * s);
  headGroup.add(nvgMount);

  const earGeo = trackGeo(new THREE.CylinderGeometry(0.044 * s, 0.044 * s, 0.028 * s, 10));
  earGeo.rotateZ(Math.PI / 2);
  const earL = reg(new THREE.Mesh(earGeo, m.gearMat), true);
  earL.position.set(-0.115 * s, 0.005 * s, -0.01 * s);
  const earR = reg(new THREE.Mesh(earGeo, m.gearMat), true);
  earR.position.set(0.115 * s, 0.005 * s, -0.01 * s);
  headGroup.add(earL, earR);

  if (isRecon) {
    const lensGeo = trackGeo(new THREE.CylinderGeometry(0.026 * s, 0.026 * s, 0.055 * s, 10));
    lensGeo.rotateX(Math.PI / 2);
    const lEye = reg(new THREE.Mesh(lensGeo, m.visorMat), true);
    lEye.position.set(-0.042 * s, 0.018 * s, 0.118 * s);
    const rEye = reg(new THREE.Mesh(lensGeo, m.visorMat), true);
    rEye.position.set(0.042 * s, 0.018 * s, 0.118 * s);
    headGroup.add(lEye, rEye);
  } else {
    const visor = reg(
      new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.114 * s, 0.11 * s, 0.054 * s, 14, 1, false, -0.88, 1.76)),
        m.visorMat
      ),
      true
    );
    visor.position.set(0, 0.016 * s, 0.014 * s);
    headGroup.add(visor);
  }

  bodyPivot.add(headGroup);

  // ---------------- SHOULDERS, ARMS & EXACT HAND-TO-WEAPON BONE ALIGNMENT ----------------
  const shoulderY = 1.34 * s;
  const shoulderX = (isHeavy ? 0.275 : 0.235) * s * bulk;

  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.052 * s * bulk, 0.18 * s, 5, 10));
  const foreArmGeo = trackGeo(new THREE.CylinderGeometry(0.048 * s * bulk, 0.038 * s * bulk, 0.22 * s, 10));
  const handGeo = trackGeo(new THREE.BoxGeometry(0.054 * s, 0.068 * s, 0.065 * s));
  const deltoidGeo = trackGeo(new THREE.SphereGeometry(0.064 * s * bulk, 10, 8));

  const leftArm = new THREE.Group();
  leftArm.position.set(-shoulderX, shoulderY, 0.01 * s);
  leftArm.add(reg(new THREE.Mesh(deltoidGeo, m.armorMat)));

  const rightArm = new THREE.Group();
  rightArm.position.set(shoulderX, shoulderY, 0.01 * s);
  rightArm.add(reg(new THREE.Mesh(deltoidGeo, m.armorMat)));

  const weaponMount = new THREE.Group();

  if (opts.rangedWeapon !== false) {
    // Weapon sits comfortably at upper chest / right shoulder level
    const mountLocalR = new THREE.Vector3(-0.11 * s, -0.14 * s, 0.22 * s);
    weaponMount.position.copy(mountLocalR);
    rightArm.add(weaponMount);

    // Right arm aims from shoulder (0,0,0) -> rElbow -> grip hand at mountLocalR + (0, -0.04*s, 0.02*s)
    const rElbowPos = new THREE.Vector3(0.02 * s, -0.21 * s, 0.06 * s);
    const rHandPos = new THREE.Vector3(mountLocalR.x, mountLocalR.y - 0.045 * s, mountLocalR.z + 0.02 * s);

    const rUpperPivot = new THREE.Group();
    const rUpperLen = aimLimbSegment(rUpperPivot, new THREE.Vector3(0, 0, 0), rElbowPos);
    const rUpperMesh = reg(new THREE.Mesh(upperArmGeo, m.clothMat));
    rUpperMesh.position.y = -rUpperLen * 0.5;
    rUpperPivot.add(rUpperMesh);
    rightArm.add(rUpperPivot);

    const rElbowPivot = new THREE.Group();
    rElbowPivot.position.copy(rElbowPos);
    const rForeLen = aimLimbSegment(rElbowPivot, rElbowPos, rHandPos);
    const rForeMesh = reg(new THREE.Mesh(foreArmGeo, m.clothMat));
    rForeMesh.position.y = -rForeLen * 0.5;
    const rHandMesh = reg(new THREE.Mesh(handGeo, m.gearMat));
    rHandMesh.position.y = -rForeLen;
    rElbowPivot.add(rForeMesh, rHandMesh);
    rightArm.add(rElbowPivot);

    // Left arm reaches smoothly across chest to forend / handguard of weapon
    const lElbowPos = new THREE.Vector3(-0.02 * s, -0.22 * s, 0.14 * s);
    // Forend point in leftArm local space
    const lHandPos = new THREE.Vector3(
      shoulderX * 2 + mountLocalR.x - 0.01 * s,
      mountLocalR.y - 0.015 * s,
      mountLocalR.z + 0.27 * s
    );

    const lUpperPivot = new THREE.Group();
    const lUpperLen = aimLimbSegment(lUpperPivot, new THREE.Vector3(0, 0, 0), lElbowPos);
    const lUpperMesh = reg(new THREE.Mesh(upperArmGeo, m.clothMat));
    lUpperMesh.position.y = -lUpperLen * 0.5;
    lUpperPivot.add(lUpperMesh);
    leftArm.add(lUpperPivot);

    const lElbowPivot = new THREE.Group();
    lElbowPivot.position.copy(lElbowPos);
    const lForeLen = aimLimbSegment(lElbowPivot, lElbowPos, lHandPos);
    const lForeMesh = reg(new THREE.Mesh(foreArmGeo, m.clothMat));
    lForeMesh.position.y = -lForeLen * 0.5;
    const lHandMesh = reg(new THREE.Mesh(handGeo, m.gearMat));
    lHandMesh.position.y = -lForeLen;
    lElbowPivot.add(lForeMesh, lHandMesh);
    leftArm.add(lElbowPivot);
  } else {
    // Recon sprinter aggressive claw stance
    const rUpper = reg(new THREE.Mesh(upperArmGeo, m.clothMat));
    rUpper.position.set(0, -0.13 * s, 0.02 * s);
    rUpper.rotation.x = -0.35;
    const rFore = reg(new THREE.Mesh(foreArmGeo, m.clothMat));
    rFore.position.set(0, -0.31 * s, 0.12 * s);
    rFore.rotation.x = -0.75;
    const rHand = reg(new THREE.Mesh(handGeo, m.gearMat));
    rHand.position.set(0, -0.38 * s, 0.21 * s);

    const lUpper = rUpper.clone();
    const lFore = rFore.clone();
    const lHand = rHand.clone();

    const bladeGeo = trackGeo(new THREE.ConeGeometry(0.032 * s, 0.3 * s, 4));
    bladeGeo.rotateX(Math.PI / 2);
    const rBlade = reg(new THREE.Mesh(bladeGeo, m.visorMat));
    rBlade.position.set(0, -0.38 * s, 0.35 * s);
    const lBlade = reg(new THREE.Mesh(bladeGeo, m.visorMat));
    lBlade.position.set(0, -0.38 * s, 0.35 * s);

    rightArm.add(rUpper, rFore, rHand, rBlade, weaponMount);
    leftArm.add(lUpper, lFore, lHand, lBlade);
  }

  bodyPivot.add(leftArm, rightArm);

  return {
    bodyPivot,
    headGroup,
    leftLeg: leftLegParts.hip,
    rightLeg: rightLegParts.hip,
    leftKnee: leftLegParts.knee,
    rightKnee: rightLegParts.knee,
    leftArm,
    rightArm,
    weaponMount,
  };
}

/**
 * Multi-part realistic third-person weapon props (+Z forward) for remote players & soldiers.
 */
export function buildWorldWeaponProp(
  id: WeaponId | 'heavy_cannon',
  darkMat: THREE.Material,
  metalMat: THREE.Material,
  accentMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  const s = scale;

  if (id === 'pistol') {
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036 * s, 0.044 * s, 0.21 * s)), darkMat);
    frame.position.set(0, 0, 0.08 * s);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011 * s, 0.011 * s, 0.08 * s, 8)), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012 * s, 0.2 * s);
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032 * s, 0.095 * s, 0.048 * s)), darkMat);
    grip.position.set(0, -0.055 * s, 0.01 * s);
    grip.rotation.x = -0.22;
    g.add(frame, barrel, grip);
  } else if (id === 'shotgun') {
    const rec = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052 * s, 0.068 * s, 0.28 * s)), darkMat);
    rec.position.set(0, 0, 0.1 * s);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016 * s, 0.016 * s, 0.44 * s, 10)), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018 * s, 0.42 * s);
    const pump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048 * s, 0.044 * s, 0.16 * s)), darkMat);
    pump.position.set(0, -0.015 * s, 0.34 * s);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044 * s, 0.072 * s, 0.2 * s)), darkMat);
    stock.position.set(0, -0.02 * s, -0.1 * s);
    g.add(rec, barrel, pump, stock);
  } else if (id === 'rifle') {
    const rec = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05 * s, 0.072 * s, 0.3 * s)), darkMat);
    rec.position.set(0, 0, 0.12 * s);
    const handguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046 * s, 0.056 * s, 0.24 * s)), metalMat);
    handguard.position.set(0, 0.008 * s, 0.38 * s);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.2 * s, 10)), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01 * s, 0.56 * s);
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032 * s, 0.14 * s, 0.052 * s)), darkMat);
    mag.position.set(0, -0.095 * s, 0.16 * s);
    mag.rotation.x = 0.2;
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042 * s, 0.08 * s, 0.19 * s)), darkMat);
    stock.position.set(0, -0.01 * s, -0.11 * s);
    const optic = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038 * s, 0.038 * s, 0.08 * s)), darkMat);
    optic.position.set(0, 0.054 * s, 0.12 * s);
    const opticDot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012 * s, 0.012 * s, 0.01 * s)), accentMat);
    opticDot.position.set(0, 0.056 * s, 0.165 * s);
    g.add(rec, handguard, barrel, mag, stock, optic, opticDot);
  } else if (id === 'lmg' || id === 'heavy_cannon') {
    const rec = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08 * s, 0.095 * s, 0.36 * s)), darkMat);
    rec.position.set(0, 0, 0.14 * s);
    const shroud = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034 * s, 0.034 * s, 0.34 * s, 12)), metalMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.012 * s, 0.45 * s);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016 * s, 0.018 * s, 0.24 * s, 10)), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012 * s, 0.7 * s);
    const ammoBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1 * s, 0.11 * s, 0.15 * s)), darkMat);
    ammoBox.position.set(-0.075 * s, -0.055 * s, 0.16 * s);
    const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055 * s, 0.022 * s, 0.07 * s)), accentMat);
    belt.position.set(-0.045 * s, 0.015 * s, 0.16 * s);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056 * s, 0.085 * s, 0.2 * s)), darkMat);
    stock.position.set(0, -0.01 * s, -0.12 * s);
    g.add(rec, shroud, barrel, ammoBox, belt, stock);
  } else {
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048 * s, 0.07 * s, 0.44 * s)), darkMat);
    chassis.position.set(0, 0, 0.16 * s);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014 * s, 0.018 * s, 0.56 * s, 12)), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.018 * s, 0.62 * s);
    const brake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032 * s, 0.028 * s, 0.065 * s)), metalMat);
    brake.position.set(0, 0.018 * s, 0.91 * s);
    const scope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024 * s, 0.02 * s, 0.3 * s, 12)), darkMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.068 * s, 0.22 * s);
    const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.02 * s, 10)), accentMat);
    lens.position.set(0, 0.068 * s, 0.372 * s);
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044 * s, 0.09 * s, 0.24 * s)), darkMat);
    stock.position.set(0, -0.018 * s, -0.14 * s);
    g.add(chassis, barrel, brake, scope, lens, stock);
  }

  g.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
    }
  });
  return g;
}
