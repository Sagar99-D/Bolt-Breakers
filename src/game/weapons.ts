import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { WEAPON_SPECS, WeaponId } from './types';

interface WeaponRig {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  flashGroup: THREE.Group;
  slideOrBolt?: THREE.Object3D;
  slideRestZ: number;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
}

interface WeaponMaterials {
  gunmetal: THREE.MeshPhysicalMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  brushedAlloy: THREE.MeshStandardMaterial;
  oliveChassis: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  shellRed: THREE.MeshStandardMaterial;
  opticCyan: THREE.MeshStandardMaterial;
  opticRed: THREE.MeshStandardMaterial;
  opticRedHalo: THREE.MeshBasicMaterial;
  hollowTubeMat: THREE.MeshStandardMaterial;
  accentAmber: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  gloveKnuckleMat: THREE.MeshStandardMaterial;
  sleeveMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  flashMat: THREE.MeshBasicMaterial;
  flashCoreMat: THREE.MeshBasicMaterial;
}

export class WeaponViewModelManager {
  public readonly container = new THREE.Group();
  private rigs: Record<WeaponId, WeaponRig>;
  private activeId: WeaponId = 'pistol';
  private muzzleLight: THREE.PointLight;
  private mats: WeaponMaterials;

  private flashTimer = 0;
  private recoilZ = 0;
  private recoilRotX = 0;
  private switchOffset = 0;
  private reloadAnim = 0;
  private adsAlpha = 0;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(textures?: ProceduralTextureSet) {
    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 8, 2);
    this.muzzleLight.position.set(0.18, -0.1, -0.8);
    this.container.add(this.muzzleLight);

    this.mats = this.createSharedMats(textures);

    this.rigs = {
      pistol: this.buildPistol(),
      shotgun: this.buildShotgun(),
      rifle: this.buildRifle(),
      lmg: this.buildLmg(),
      sniper: this.buildSniper(),
    };

    (Object.keys(this.rigs) as WeaponId[]).forEach((id) => {
      this.rigs[id].root.visible = id === this.activeId;
      this.container.add(this.rigs[id].root);
    });
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private createSharedMats(textures?: ProceduralTextureSet): WeaponMaterials {
    const knurl = textures?.gunKnurlBump ?? null;
    const fabric = textures?.fabricBump ?? null;

    const gunmetal = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x262d38,
        roughness: 0.3,
        metalness: 0.88,
        clearcoat: 0.2,
        clearcoatRoughness: 0.45,
      })
    );
    const darkSteel = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x141820,
        roughness: 0.28,
        metalness: 0.92,
      })
    );
    const polymer = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x252a32,
        roughness: 0.82,
        metalness: 0.08,
        bumpMap: knurl,
        bumpScale: knurl ? 0.004 : 0,
      })
    );
    const brushedAlloy = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7a8799,
        roughness: 0.22,
        metalness: 0.95,
      })
    );
    const oliveChassis = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4739,
        roughness: 0.62,
        metalness: 0.28,
        bumpMap: knurl,
        bumpScale: knurl ? 0.0025 : 0,
      })
    );
    const brass = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd6a13c,
        roughness: 0.24,
        metalness: 0.94,
      })
    );
    const shellRed = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        roughness: 0.48,
        metalness: 0.12,
      })
    );
    const opticCyan = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 2.1,
        roughness: 0.15,
      })
    );
    const opticRed = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1111,
        emissiveIntensity: 3.6,
        roughness: 0.1,
      })
    );
    const opticRedHalo = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff3b30,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const hollowTubeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x141820,
        roughness: 0.28,
        metalness: 0.92,
        side: THREE.DoubleSide,
      })
    );
    const accentAmber = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 1.3,
        roughness: 0.3,
      })
    );
    const opticGlass = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xa5d8ff,
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const gloveMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e222a,
        roughness: 0.78,
        metalness: 0.05,
        bumpMap: fabric,
        bumpScale: fabric ? 0.004 : 0,
      })
    );
    const gloveKnuckleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2d333d,
        roughness: 0.52,
        metalness: 0.22,
      })
    );
    const sleeveMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2e3744,
        roughness: 0.88,
        metalness: 0.04,
        bumpMap: fabric,
        bumpScale: fabric ? 0.005 : 0,
      })
    );
    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc6987b,
        roughness: 0.68,
        metalness: 0.02,
      })
    );
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffc857,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const flashCoreMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff7d6,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );

    return {
      gunmetal,
      darkSteel,
      polymer,
      brushedAlloy,
      oliveChassis,
      brass,
      shellRed,
      opticCyan,
      opticRed,
      opticRedHalo,
      hollowTubeMat,
      accentAmber,
      opticGlass,
      gloveMat,
      gloveKnuckleMat,
      sleeveMat,
      skinMat,
      flashMat,
      flashCoreMat,
    };
  }

  /**
   * Extrudes a side-view polygon where shape X maps to forward (-Z) and shape Y maps to up (+Y).
   */
  private makeSideExtrude(
    pts: [number, number][],
    width: number,
    bevel = 0.0025
  ): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();

    const innerDepth = Math.max(0.002, width - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: innerDepth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 8,
    });
    geo.translate(0, 0, -innerDepth / 2);
    geo.rotateY(Math.PI / 2);
    geo.computeVertexNormals();
    return this.trackGeo(geo);
  }

  /**
   * Revolves a profile [radius, forwardDist] around forward (-Z) axis.
   */
  private makeForwardLathe(profile: [number, number][], segments = 16): THREE.LatheGeometry {
    const vecs = profile.map(([r, z]) => new THREE.Vector2(Math.max(0.0001, r), z));
    const geo = new THREE.LatheGeometry(vecs, segments);
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return this.trackGeo(geo);
  }

  private addPicatinnyRail(
    parent: THREE.Group,
    zStart: number,
    zEnd: number,
    yTop: number,
    width: number
  ): void {
    const len = Math.abs(zStart - zEnd);
    const base = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(width * 0.85, 0.005, len)),
      this.mats.darkSteel
    );
    base.position.set(0, yTop, (zStart + zEnd) / 2);
    parent.add(base);

    const toothGeo = this.trackGeo(new THREE.BoxGeometry(width, 0.0045, 0.008));
    const zMin = Math.min(zStart, zEnd);
    const zMax = Math.max(zStart, zEnd);
    for (let z = zMin + 0.008; z < zMax - 0.004; z += 0.015) {
      const tooth = new THREE.Mesh(toothGeo, this.mats.darkSteel);
      tooth.position.set(0, yTop + 0.004, z);
      parent.add(tooth);
    }
  }

  /**
   * Builds a see-through glowing red-dot optic and returns the local Y center of the dot.
   */
  private addRedDotOptic(
    parent: THREE.Group,
    yMount: number,
    zPos: number,
    style: 'micro' | 'reflex' | 'tube'
  ): number {
    const m = this.mats;

    if (style === 'micro') {
      // Compact slide-mounted RMR-style mini reflex sight
      const base = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.032, 0.006, 0.044)),
        m.darkSteel
      );
      base.position.set(0, yMount + 0.003, zPos);
      parent.add(base);

      const dotY = yMount + 0.017;
      const postL = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.0035, 0.022, 0.03)),
        m.gunmetal
      );
      postL.position.set(-0.0155, dotY, zPos);
      const postR = postL.clone();
      postR.position.x = 0.0155;
      const topBar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.0345, 0.0032, 0.03)),
        m.gunmetal
      );
      topBar.position.set(0, dotY + 0.0115, zPos);
      parent.add(postL, postR, topBar);

      const glass = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(0.027, 0.02)),
        m.opticGlass
      );
      glass.position.set(0, dotY, zPos);
      parent.add(glass);

      const dot = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.00135, 8, 8)),
        m.opticRed
      );
      dot.position.set(0, dotY, zPos - 0.002);
      const halo = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(0.0018, 0.0029, 16)),
        m.opticRedHalo
      );
      halo.position.set(0, dotY, zPos - 0.002);
      parent.add(dot, halo);

      return dotY;
    }

    if (style === 'reflex') {
      // Wide open-frame tactical reflex red-dot optic
      const base = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.042, 0.012, 0.078)),
        m.darkSteel
      );
      base.position.set(0, yMount + 0.006, zPos);
      parent.add(base);

      const dotY = yMount + 0.025;
      const hoodL = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.0045, 0.028, 0.062)),
        m.gunmetal
      );
      hoodL.position.set(-0.0215, dotY, zPos);
      const hoodR = hoodL.clone();
      hoodR.position.x = 0.0215;
      const hoodTop = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.0475, 0.0045, 0.062)),
        m.gunmetal
      );
      hoodTop.position.set(0, dotY + 0.0155, zPos);
      parent.add(hoodL, hoodR, hoodTop);

      const glass = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(0.038, 0.026)),
        m.opticGlass
      );
      glass.position.set(0, dotY, zPos);
      parent.add(glass);

      const dot = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.0015, 8, 8)),
        m.opticRed
      );
      dot.position.set(0, dotY, zPos - 0.002);
      const halo = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(0.0021, 0.0032, 16)),
        m.opticRedHalo
      );
      halo.position.set(0, dotY, zPos - 0.002);
      const outerRing = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(0.0082, 0.0091, 20)),
        m.opticRedHalo
      );
      outerRing.position.set(0, dotY, zPos - 0.002);
      parent.add(dot, halo, outerRing);

      return dotY;
    }

    // 'tube': Rugged open-ended see-through circular red-dot optic
    const riser = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.03, 0.014, 0.056)),
      m.darkSteel
    );
    riser.position.set(0, yMount + 0.007, zPos);
    parent.add(riser);

    const dotY = yMount + 0.031;
    const tube = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.072, 20, 1, true)),
      m.hollowTubeMat
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, dotY, zPos);
    parent.add(tube);

    const bezelGeo = this.trackGeo(new THREE.TorusGeometry(0.0205, 0.003, 8, 22));
    const bezelFront = new THREE.Mesh(bezelGeo, m.gunmetal);
    bezelFront.position.set(0, dotY, zPos - 0.035);
    const bezelRear = new THREE.Mesh(bezelGeo, m.gunmetal);
    bezelRear.position.set(0, dotY, zPos + 0.035);
    parent.add(bezelFront, bezelRear);

    const turretTop = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 10)),
      m.brushedAlloy
    );
    turretTop.position.set(0, dotY + 0.023, zPos);
    parent.add(turretTop);

    const lens = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.019, 20)),
      m.opticGlass
    );
    lens.position.set(0, dotY, zPos);
    parent.add(lens);

    const dot = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.0016, 8, 8)),
      m.opticRed
    );
    dot.position.set(0, dotY, zPos - 0.002);
    const halo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.0022, 0.0034, 16)),
      m.opticRedHalo
    );
    halo.position.set(0, dotY, zPos - 0.002);
    parent.add(dot, halo);

    return dotY;
  }

  private addMuzzleFlash(
    parent: THREE.Group,
    pos: THREE.Vector3,
    scale: number
  ): { muzzlePoint: THREE.Object3D; flashGroup: THREE.Group } {
    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.copy(pos);
    parent.add(muzzlePoint);

    const flashGroup = new THREE.Group();
    flashGroup.position.copy(pos);
    flashGroup.visible = false;

    const core = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.026 * scale, 8, 8)),
      this.mats.flashCoreMat
    );
    core.scale.set(1, 1, 1.9);
    flashGroup.add(core);

    const spikeGeo = this.trackGeo(new THREE.ConeGeometry(0.022 * scale, 0.14 * scale, 5));
    spikeGeo.translate(0, 0.07 * scale, 0);
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(spikeGeo, this.mats.flashMat);
      spike.rotation.z = (i * Math.PI) / 2;
      spike.rotation.x = -0.35;
      flashGroup.add(spike);
    }

    const forwardCone = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.036 * scale, 0.18 * scale, 6)),
      this.mats.flashMat
    );
    forwardCone.rotation.x = -Math.PI / 2;
    forwardCone.position.z = -0.09 * scale;
    flashGroup.add(forwardCone);

    parent.add(flashGroup);
    return { muzzlePoint, flashGroup };
  }

  /**
   * Builds a realistic gloved hand & combat forearm sleeve.
   */
  private buildArmRig(
    handPos: THREE.Vector3,
    shoulderTarget: THREE.Vector3,
    isRight: boolean,
    gripRadius = 0.024
  ): THREE.Group {
    const g = new THREE.Group();
    const sideSign = isRight ? 1 : -1;

    // Palm + thumb + knuckle guard
    const handGroup = new THREE.Group();
    handGroup.position.copy(handPos);

    const palm = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.044, 0.056, 0.072)),
      this.mats.gloveMat
    );
    palm.position.set(sideSign * 0.014, -0.004, 0.012);
    handGroup.add(palm);

    const knuckleGuard = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.012, 0.044, 4, 8)),
      this.mats.gloveKnuckleMat
    );
    knuckleGuard.rotation.z = Math.PI / 2;
    knuckleGuard.position.set(sideSign * 0.005, 0.016, -0.015);
    handGroup.add(knuckleGuard);

    // Wrapped fingers (3 finger segments curving around grip)
    const fingerGeo = this.trackGeo(new THREE.CapsuleGeometry(0.0085, 0.032, 4, 8));
    for (let i = 0; i < 3; i++) {
      const finger = new THREE.Mesh(fingerGeo, this.mats.gloveMat);
      finger.rotation.z = Math.PI / 2;
      finger.position.set(0, -0.003 - i * 0.017, -gripRadius * 0.85);
      handGroup.add(finger);
    }

    // Trigger / index finger
    const indexFinger = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0075, 0.034, 4, 8)),
      this.mats.gloveMat
    );
    indexFinger.rotation.x = Math.PI / 2;
    indexFinger.position.set(sideSign * 0.022, 0.012, -0.03);
    handGroup.add(indexFinger);

    // Thumb resting high along frame
    const thumb = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.009, 0.036, 4, 8)),
      this.mats.gloveMat
    );
    thumb.rotation.x = Math.PI / 2 - 0.25;
    thumb.position.set(-sideSign * 0.022, 0.019, -0.018);
    handGroup.add(thumb);

    // Wrist strap / cuff
    const wrist = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.029, 0.031, 0.045, 10)),
      this.mats.skinMat
    );
    wrist.rotation.x = Math.PI / 2;
    wrist.position.set(sideSign * 0.016, -0.008, 0.056);
    handGroup.add(wrist);

    g.add(handGroup);

    // Forearm + Tactical Combat Sleeve extending toward off-screen shoulder
    const wristWorld = new THREE.Vector3(
      handPos.x + sideSign * 0.016,
      handPos.y - 0.008,
      handPos.z + 0.068
    );
    const armVec = new THREE.Vector3().subVectors(shoulderTarget, wristWorld);
    const armLen = armVec.length();
    const forearm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.052, armLen, 12)),
      this.mats.sleeveMat
    );
    forearm.position.copy(wristWorld).addScaledVector(armVec, 0.5);
    forearm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armVec.clone().normalize());
    g.add(forearm);

    return g;
  }

  private buildPistol(): WeaponRig {
    const m = this.mats;
    const root = new THREE.Group();

    // Sculpted polymer lower frame with beaver tail & dust cover
    const frame = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.085, 0.012],
          [-0.05, 0.012],
          [-0.02, 0.006],
          [0.145, 0.006],
          [0.145, -0.016],
          [0.055, -0.016],
          [0.052, -0.006],
          [-0.075, -0.006],
        ],
        0.036,
        0.0025
      ),
      m.polymer
    );
    root.add(frame);

    // Underbarrel tactical weapon light
    const tacLight = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.011, 0.06],
          [0.013, 0.07],
          [0.013, 0.132],
          [0.015, 0.135],
          [0.015, 0.148],
          [0.001, 0.148],
        ],
        12
      ),
      m.darkSteel
    );
    tacLight.position.set(0, -0.027, 0);
    root.add(tacLight);

    // Trigger guard + curved trigger
    const guard = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.015, -0.004],
          [0.048, -0.004],
          [0.042, -0.044],
          [-0.012, -0.044],
          [-0.012, -0.036],
          [0.034, -0.036],
          [0.038, -0.011],
          [-0.015, -0.011],
        ],
        0.018,
        0.0015
      ),
      m.polymer
    );
    root.add(guard);

    const trigger = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.012, -0.008],
          [0.02, -0.008],
          [0.013, -0.03],
          [0.006, -0.028],
        ],
        0.007,
        0.001
      ),
      m.brushedAlloy
    );
    root.add(trigger);

    // Ergonomic pistol grip + magazine baseplate
    const grip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.068, -0.004],
          [-0.016, -0.004],
          [-0.042, -0.118],
          [-0.095, -0.108],
        ],
        0.034,
        0.003
      ),
      m.polymer
    );
    root.add(grip);

    const magPad = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.036, 0.014, 0.056)),
      m.darkSteel
    );
    magPad.position.set(0, -0.116, 0.072);
    magPad.rotation.x = 0.22;
    root.add(magPad);

    // Reciprocating Chamfered Slide Group
    const slideGroup = new THREE.Group();
    const slideBody = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.075, -0.014],
          [0.148, -0.014],
          [0.152, 0.014],
          [0.14, 0.022],
          [-0.066, 0.022],
          [-0.075, 0.01],
        ],
        0.038,
        0.003
      ),
      m.gunmetal
    );
    slideGroup.add(slideBody);

    // Rear & front cocking serrations
    const serrationGeo = this.trackGeo(new THREE.BoxGeometry(0.041, 0.024, 0.004));
    for (let i = 0; i < 6; i++) {
      const sRear = new THREE.Mesh(serrationGeo, m.darkSteel);
      sRear.position.set(0, 0.004, 0.035 + i * 0.007);
      slideGroup.add(sRear);
      if (i < 4) {
        const sFront = new THREE.Mesh(serrationGeo, m.darkSteel);
        sFront.position.set(0, 0.004, -0.105 - i * 0.007);
        slideGroup.add(sFront);
      }
    }

    // Ejection port revealing brass barrel hood
    const chamber = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.026, 0.014, 0.044)),
      m.brass
    );
    chamber.position.set(0.006, 0.018, -0.03);
    slideGroup.add(chamber);

    // Backup iron sights + slide-mounted micro red-dot reflex optic
    const rearSightL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.006, 0.007, 0.012)), m.darkSteel);
    rearSightL.position.set(-0.014, 0.024, 0.072);
    const rearSightR = rearSightL.clone();
    rearSightR.position.x = 0.014;
    slideGroup.add(rearSightL, rearSightR);

    const frontSight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0045, 0.008, 0.011)), m.darkSteel);
    frontSight.position.set(0, 0.025, -0.138);
    const frontDot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.0035, 0.004, 0.0035)), m.accentAmber);
    frontDot.position.set(0, 0.027, -0.132);
    slideGroup.add(frontSight, frontDot);

    const pistolDotLocalY = this.addRedDotOptic(slideGroup, 0.021, 0.044, 'micro');

    slideGroup.position.set(0, 0.024, 0);
    root.add(slideGroup);

    // Protruding threaded match barrel
    const barrel = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.0095, 0.13],
          [0.0095, 0.16],
          [0.011, 0.164],
          [0.011, 0.174],
          [0.006, 0.174],
        ],
        14
      ),
      m.brushedAlloy
    );
    barrel.position.set(0, 0.024, 0);
    root.add(barrel);

    // Two-handed tactical weaver grip
    root.add(this.buildArmRig(new THREE.Vector3(0, -0.058, 0.055), new THREE.Vector3(0.24, -0.24, 0.34), true, 0.022));
    root.add(this.buildArmRig(new THREE.Vector3(-0.022, -0.054, 0.036), new THREE.Vector3(-0.28, -0.25, 0.34), false, 0.022));

    const { muzzlePoint, flashGroup } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.024, -0.195),
      0.88
    );

    const pistolOpticY = 0.024 + pistolDotLocalY;

    return {
      root,
      muzzlePoint,
      flashGroup,
      slideOrBolt: slideGroup,
      slideRestZ: 0,
      hipPos: new THREE.Vector3(0.21, -0.2, -0.37),
      adsPos: new THREE.Vector3(0, -pistolOpticY, -0.24),
    };
  }

  private buildShotgun(): WeaponRig {
    const m = this.mats;
    const root = new THREE.Group();

    // Sculpted receiver
    const receiver = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.14, -0.036],
          [0.14, -0.036],
          [0.14, 0.032],
          [0.11, 0.042],
          [-0.12, 0.042],
          [-0.14, 0.022],
        ],
        0.056,
        0.0035
      ),
      m.gunmetal
    );
    root.add(receiver);

    this.addPicatinnyRail(root, -0.11, 0.1, 0.045, 0.028);

    // Tactical reflex red-dot optic on receiver rail
    const shotgunOpticY = this.addRedDotOptic(root, 0.048, 0.01, 'reflex');

    // Ejection port + brass shell carrier
    const port = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.008, 0.024, 0.08)),
      m.brushedAlloy
    );
    port.position.set(0.027, 0.012, -0.02);
    root.add(port);

    // Side saddle 4-shell carrier on left receiver
    const saddle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.01, 0.03, 0.135)),
      m.polymer
    );
    saddle.position.set(-0.032, 0.002, 0);
    root.add(saddle);

    const shellBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.046, 10));
    const shellBrassGeo = this.trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 10));
    for (let i = 0; i < 4; i++) {
      const zPos = -0.045 + i * 0.03;
      const hull = new THREE.Mesh(shellBodyGeo, m.shellRed);
      hull.position.set(-0.039, 0.005, zPos);
      const base = new THREE.Mesh(shellBrassGeo, m.brass);
      base.position.set(-0.039, -0.02, zPos);
      root.add(hull, base);
    }

    // Heavy stepped barrel + vented heat shield + breacher choke
    const barrel = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.016, 0.12],
          [0.016, 0.56],
          [0.019, 0.57],
          [0.019, 0.615],
          [0.012, 0.615],
        ],
        16
      ),
      m.darkSteel
    );
    barrel.position.set(0, 0.022, 0);
    root.add(barrel);

    // Magazine tube & barrel clamp
    const magTube = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.014, 0.12],
          [0.014, 0.535],
          [0.016, 0.545],
          [0.001, 0.555],
        ],
        14
      ),
      m.brushedAlloy
    );
    magTube.position.set(0, -0.016, 0);
    root.add(magTube);

    const clamp = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.036, 0.068, 0.022)),
      m.darkSteel
    );
    clamp.position.set(0, 0.004, -0.49);
    root.add(clamp);

    // Front fiber-optic bead sight
    const frontPost = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.007, 0.016, 0.014)), m.darkSteel);
    frontPost.position.set(0, 0.044, -0.57);
    const bead = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.0045, 8, 8)), m.accentAmber);
    bead.position.set(0, 0.052, -0.57);
    root.add(frontPost, bead);

    // Sliding Ribbed Pump Forend + Left Support Hand attached to pump!
    const pumpGroup = new THREE.Group();
    const pumpBody = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.09, -0.022],
          [0.09, -0.022],
          [0.082, 0.02],
          [-0.082, 0.02],
        ],
        0.052,
        0.004
      ),
      m.polymer
    );
    pumpGroup.add(pumpBody);
    const ribGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.028, 0.006));
    for (let z = -0.065; z <= 0.065; z += 0.016) {
      const rib = new THREE.Mesh(ribGeo, m.darkSteel);
      rib.position.set(0, -0.004, z);
      pumpGroup.add(rib);
    }
    pumpGroup.add(
      this.buildArmRig(new THREE.Vector3(-0.005, -0.02, 0.015), new THREE.Vector3(-0.34, -0.22, 0.42), false, 0.024)
    );
    pumpGroup.position.set(0, -0.018, -0.3);
    root.add(pumpGroup);

    // Pistol-grip tactical stock
    const grip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.17, -0.025],
          [-0.115, -0.025],
          [-0.145, -0.118],
          [-0.195, -0.108],
        ],
        0.036,
        0.003
      ),
      m.polymer
    );
    root.add(grip);

    const stock = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.36, -0.088],
          [-0.15, -0.028],
          [-0.14, 0.015],
          [-0.36, 0.002],
        ],
        0.044,
        0.004
      ),
      m.polymer
    );
    root.add(stock);

    // Right firing hand on pistol grip
    root.add(this.buildArmRig(new THREE.Vector3(0, -0.068, 0.165), new THREE.Vector3(0.24, -0.25, 0.42), true, 0.022));

    const { muzzlePoint, flashGroup } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.022, -0.635),
      1.65
    );

    return {
      root,
      muzzlePoint,
      flashGroup,
      slideOrBolt: pumpGroup,
      slideRestZ: -0.3,
      hipPos: new THREE.Vector3(0.23, -0.21, -0.4),
      adsPos: new THREE.Vector3(0, -shotgunOpticY, -0.25),
    };
  }

  private buildRifle(): WeaponRig {
    const m = this.mats;
    const root = new THREE.Group();

    // Sculpted AR/HK416 upper + lower receiver
    const receiver = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.165, -0.028],
          [-0.08, -0.032],
          [0.02, -0.038],
          [0.145, -0.038],
          [0.16, 0.04],
          [-0.16, 0.04],
        ],
        0.052,
        0.003
      ),
      m.gunmetal
    );
    root.add(receiver);

    // Ejection port + brass deflector + reciprocating bolt carrier
    const deflector = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.012, 0.022, 0.022)),
      m.gunmetal
    );
    deflector.position.set(0.03, 0.018, 0.01);
    root.add(deflector);

    const boltCarrier = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.008, 0.02, 0.072)),
      m.brushedAlloy
    );
    boltCarrier.position.set(0.025, 0.018, -0.04);
    root.add(boltCarrier);

    // Charging handle latch at rear
    const chHandle = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.036, 0.012, 0.018)),
      m.darkSteel
    );
    chHandle.position.set(0, 0.034, 0.165);
    root.add(chHandle);

    // M-LOK / Quad-Rail Handguard
    const handguard = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.155, -0.024],
          [0.435, -0.022],
          [0.44, 0.036],
          [0.155, 0.038],
        ],
        0.048,
        0.004
      ),
      m.darkSteel
    );
    root.add(handguard);

    // Handguard cooling slots
    const slotGeo = this.trackGeo(new THREE.BoxGeometry(0.052, 0.01, 0.034));
    for (let z = -0.21; z >= -0.39; z -= 0.055) {
      const slot = new THREE.Mesh(slotGeo, m.brushedAlloy);
      slot.position.set(0, 0.008, z);
      root.add(slot);
    }

    // Continuous full-length Picatinny top rail
    this.addPicatinnyRail(root, -0.43, 0.14, 0.041, 0.026);

    // Free-float stepped barrel + 3-prong flash suppressor
    const barrel = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.011, 0.42],
          [0.011, 0.56],
          [0.014, 0.565],
          [0.014, 0.615],
          [0.01, 0.618],
          [0.013, 0.642],
          [0.006, 0.642],
        ],
        14
      ),
      m.brushedAlloy
    );
    barrel.position.set(0, 0.01, 0);
    root.add(barrel);

    // Gas block & front flip sight
    const gasBlock = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.024, 0.034, 0.028)),
      m.darkSteel
    );
    gasBlock.position.set(0, 0.016, -0.45);
    root.add(gasBlock);

    // Curved 30-round PMAG magazine
    const mag = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.05, -0.034],
          [0.125, -0.034],
          [0.155, -0.155],
          [0.142, -0.178],
          [0.072, -0.158],
        ],
        0.03,
        0.003
      ),
      m.polymer
    );
    root.add(mag);

    const magWindow = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.032, 0.042, 0.014)),
      m.brass
    );
    magWindow.position.set(0, -0.11, -0.105);
    magWindow.rotation.x = -0.24;
    root.add(magWindow);

    // Ergonomic grip & trigger guard
    const grip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.125, -0.026],
          [-0.075, -0.026],
          [-0.105, -0.124],
          [-0.155, -0.114],
        ],
        0.033,
        0.003
      ),
      m.polymer
    );
    root.add(grip);

    // Angled foregrip
    const foregrip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.24, -0.02],
          [0.32, -0.02],
          [0.29, -0.075],
          [0.255, -0.075],
        ],
        0.03,
        0.003
      ),
      m.polymer
    );
    root.add(foregrip);

    // Adjustable SOPMOD Crane Stock
    const bufferTube = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 12)),
      m.gunmetal
    );
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.014, 0.26);
    root.add(bufferTube);

    const stockBody = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.39, -0.068],
          [-0.21, -0.015],
          [-0.21, 0.032],
          [-0.39, 0.032],
        ],
        0.044,
        0.004
      ),
      m.polymer
    );
    root.add(stockBody);

    // Reflex Red-Dot Optic Housing + Tinted Glass + Glowing Red Dot Reticle
    const rifleOpticY = this.addRedDotOptic(root, 0.044, -0.02, 'reflex');

    // Gloved tactical hands
    root.add(this.buildArmRig(new THREE.Vector3(0, -0.075, 0.115), new THREE.Vector3(0.24, -0.25, 0.42), true, 0.022));
    root.add(this.buildArmRig(new THREE.Vector3(-0.008, -0.048, -0.275), new THREE.Vector3(-0.34, -0.24, 0.42), false, 0.024));

    const { muzzlePoint, flashGroup } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.01, -0.665),
      1.3
    );

    return {
      root,
      muzzlePoint,
      flashGroup,
      slideOrBolt: boltCarrier,
      slideRestZ: -0.04,
      hipPos: new THREE.Vector3(0.23, -0.21, -0.43),
      adsPos: new THREE.Vector3(0, -rifleOpticY, -0.24),
    };
  }

  private buildLmg(): WeaponRig {
    const m = this.mats;
    const root = new THREE.Group();

    // Heavy Squad Automatic Receiver
    const receiver = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.2, -0.045],
          [0.2, -0.045],
          [0.21, 0.045],
          [-0.18, 0.052],
          [-0.2, 0.03],
        ],
        0.078,
        0.004
      ),
      m.oliveChassis
    );
    root.add(receiver);

    // Top feed tray cover + rail
    const feedCover = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.068, 0.018, 0.22)),
      m.darkSteel
    );
    feedCover.position.set(0, 0.056, 0.02);
    root.add(feedCover);
    this.addPicatinnyRail(root, -0.08, 0.12, 0.067, 0.028);

    // See-through cylindrical tactical red-dot optic
    const lmgOpticY = this.addRedDotOptic(root, 0.07, 0.02, 'tube');

    // Perforated Barrel Shroud + Heavy Fluted Barrel + Flash Suppressor
    const shroud = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.032, 0.19],
          [0.036, 0.21],
          [0.036, 0.54],
          [0.028, 0.56],
          [0.014, 0.56],
        ],
        16
      ),
      m.darkSteel
    );
    shroud.position.set(0, 0.012, 0);
    root.add(shroud);

    const barrel = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.015, 0.55],
          [0.015, 0.72],
          [0.019, 0.728],
          [0.019, 0.77],
          [0.008, 0.77],
        ],
        14
      ),
      m.brushedAlloy
    );
    barrel.position.set(0, 0.012, 0);
    root.add(barrel);

    // Carry handle angled right
    const carryStem = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.014, 0.055, 0.018)), m.gunmetal);
    carryStem.position.set(0.032, 0.068, -0.24);
    carryStem.rotation.z = -0.35;
    const carryGrip = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.13, 10)),
      m.polymer
    );
    carryGrip.rotation.x = Math.PI / 2;
    carryGrip.position.set(0.044, 0.095, -0.24);
    root.add(carryStem, carryGrip);

    // 100-round Drum/Box Magazine + Linked Brass Ammo Belt
    const ammoBox = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.04, -0.14],
          [0.12, -0.14],
          [0.13, -0.025],
          [-0.03, -0.025],
        ],
        0.105,
        0.005
      ),
      m.oliveChassis
    );
    ammoBox.position.set(-0.075, 0, 0);
    root.add(ammoBox);

    const roundGeo = this.trackGeo(new THREE.CylinderGeometry(0.0055, 0.006, 0.044, 8));
    const linkGeo = this.trackGeo(new THREE.BoxGeometry(0.012, 0.006, 0.022));
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const bx = THREE.MathUtils.lerp(-0.088, -0.036, t);
      const by = THREE.MathUtils.lerp(-0.03, 0.032, Math.sin(t * Math.PI * 0.6));
      const bz = -0.04 + Math.sin(i * 0.3) * 0.004;
      const round = new THREE.Mesh(roundGeo, m.brass);
      round.rotation.x = Math.PI / 2;
      round.position.set(bx, by, bz);
      const link = new THREE.Mesh(linkGeo, m.darkSteel);
      link.position.set(bx, by + 0.004, bz);
      root.add(round, link);
    }

    // Reciprocating Charging Handle
    const boltHandle = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.045, 8)),
      m.brushedAlloy
    );
    boltHandle.rotation.z = Math.PI / 2;
    boltHandle.position.set(0.05, 0.015, -0.02);
    root.add(boltHandle);

    // Folded bipod legs
    const bipodGeo = this.trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.28, 8));
    const bL = new THREE.Mesh(bipodGeo, m.gunmetal);
    bL.rotation.x = Math.PI / 2;
    bL.position.set(-0.04, -0.032, -0.44);
    const bR = bL.clone();
    bR.position.x = 0.04;
    root.add(bL, bR);

    // Rear grip + heavy hydraulic stock
    const grip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.145, -0.038],
          [-0.095, -0.038],
          [-0.125, -0.132],
          [-0.175, -0.122],
        ],
        0.035,
        0.003
      ),
      m.polymer
    );
    root.add(grip);

    const stock = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.41, -0.075],
          [-0.19, -0.032],
          [-0.19, 0.035],
          [-0.41, 0.028],
        ],
        0.058,
        0.004
      ),
      m.polymer
    );
    root.add(stock);

    // Gloved tactical hands
    root.add(this.buildArmRig(new THREE.Vector3(0, -0.088, 0.135), new THREE.Vector3(0.26, -0.26, 0.44), true, 0.022));
    root.add(this.buildArmRig(new THREE.Vector3(0.005, -0.042, -0.31), new THREE.Vector3(-0.36, -0.26, 0.44), false, 0.026));

    const { muzzlePoint, flashGroup } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.012, -0.79),
      1.6
    );

    return {
      root,
      muzzlePoint,
      flashGroup,
      slideOrBolt: boltHandle,
      slideRestZ: -0.02,
      hipPos: new THREE.Vector3(0.25, -0.24, -0.45),
      adsPos: new THREE.Vector3(0, -lmgOpticY, -0.25),
    };
  }

  private buildSniper(): WeaponRig {
    const m = this.mats;
    const root = new THREE.Group();

    // Precision CNC Aluminum Rifle Chassis
    const chassis = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.19, -0.034],
          [0.24, -0.03],
          [0.34, -0.018],
          [0.34, 0.028],
          [0.14, 0.032],
          [0.11, 0.042],
          [-0.18, 0.042],
        ],
        0.048,
        0.003
      ),
      m.gunmetal
    );
    root.add(chassis);

    this.addPicatinnyRail(root, -0.16, 0.14, 0.044, 0.026);

    // Detachable long-action precision box mag
    const mag = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.015, -0.03],
          [0.1, -0.03],
          [0.092, -0.105],
          [0.02, -0.1],
        ],
        0.028,
        0.0025
      ),
      m.darkSteel
    );
    root.add(mag);

    // Heavy Free-Floating Fluted Barrel + Multi-Chamber Muzzle Brake
    const barrel = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.018, 0.16],
          [0.018, 0.28],
          [0.014, 0.29],
          [0.014, 0.77],
          [0.008, 0.77],
        ],
        16
      ),
      m.darkSteel
    );
    barrel.position.set(0, 0.02, 0);
    root.add(barrel);

    const brake = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [0.77, -0.016],
          [0.855, -0.016],
          [0.855, 0.016],
          [0.77, 0.016],
        ],
        0.034,
        0.0025
      ),
      m.brushedAlloy
    );
    brake.position.set(0, 0.02, 0);
    root.add(brake);

    const portSlotGeo = this.trackGeo(new THREE.BoxGeometry(0.038, 0.014, 0.012));
    for (let z = -0.79; z >= -0.84; z -= 0.024) {
      const pSlot = new THREE.Mesh(portSlotGeo, m.darkSteel);
      pSlot.position.set(0, 0.02, z);
      root.add(pSlot);
    }

    // Long-Range Variable Optic Scope (Lathe bells + rings + turrets + glass)
    const scopeTube = new THREE.Mesh(
      this.makeForwardLathe(
        [
          [0.024, -0.12],
          [0.024, -0.06],
          [0.019, -0.04],
          [0.019, 0.16],
          [0.031, 0.205],
          [0.031, 0.275],
          [0.026, 0.275],
        ],
        18
      ),
      m.darkSteel
    );
    scopeTube.position.set(0, 0.082, 0);
    root.add(scopeTube);

    // Dual scope mount rings + elevation/windage turrets
    const ringGeo = this.trackGeo(new THREE.CylinderGeometry(0.023, 0.023, 0.02, 14));
    ringGeo.rotateX(Math.PI / 2);
    const ring1 = new THREE.Mesh(ringGeo, m.gunmetal);
    ring1.position.set(0, 0.082, 0.01);
    const ring2 = new THREE.Mesh(ringGeo, m.gunmetal);
    ring2.position.set(0, 0.082, -0.11);
    root.add(ring1, ring2);

    const turretTop = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.022, 12)),
      m.brushedAlloy
    );
    turretTop.position.set(0, 0.108, -0.05);
    const turretSide = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.01, 0.011, 0.02, 12)),
      m.brushedAlloy
    );
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(0.024, 0.082, -0.05);
    root.add(turretTop, turretSide);

    const rearLens = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.021, 16)),
      m.opticGlass
    );
    rearLens.position.set(0, 0.082, 0.121);
    const frontLens = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.027, 16)),
      m.opticCyan
    );
    frontLens.rotation.y = Math.PI;
    frontLens.position.set(0, 0.082, -0.274);
    root.add(rearLens, frontLens);

    // Reciprocating Bolt Handle
    const boltGroup = new THREE.Group();
    const boltArm = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.048, 8)),
      m.brushedAlloy
    );
    boltArm.rotation.z = Math.PI / 2;
    boltArm.position.set(0.036, 0.022, 0);
    const boltKnob = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.013, 10, 10)), m.darkSteel);
    boltKnob.position.set(0.058, 0.018, 0);
    boltGroup.add(boltArm, boltKnob);
    boltGroup.position.set(0, 0, 0.04);
    root.add(boltGroup);

    // Skeletonized Sniper Stock + Cheek Rest + Grip
    const grip = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.14, -0.028],
          [-0.09, -0.028],
          [-0.115, -0.122],
          [-0.165, -0.114],
        ],
        0.034,
        0.003
      ),
      m.polymer
    );
    root.add(grip);

    const stock = new THREE.Mesh(
      this.makeSideExtrude(
        [
          [-0.44, -0.078],
          [-0.185, -0.028],
          [-0.185, 0.038],
          [-0.44, 0.034],
        ],
        0.04,
        0.003
      ),
      m.polymer
    );
    root.add(stock);

    // Folded bipod under forend
    const bipodL = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8)),
      m.gunmetal
    );
    bipodL.rotation.x = Math.PI / 2;
    bipodL.position.set(-0.028, -0.028, -0.42);
    const bipodR = bipodL.clone();
    bipodR.position.x = 0.028;
    root.add(bipodL, bipodR);

    // Gloved tactical hands
    root.add(this.buildArmRig(new THREE.Vector3(0, -0.074, 0.125), new THREE.Vector3(0.25, -0.25, 0.44), true, 0.022));
    root.add(this.buildArmRig(new THREE.Vector3(-0.008, -0.034, -0.24), new THREE.Vector3(-0.35, -0.24, 0.44), false, 0.024));

    const { muzzlePoint, flashGroup } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.02, -0.875),
      1.75
    );

    return {
      root,
      muzzlePoint,
      flashGroup,
      slideOrBolt: boltGroup,
      slideRestZ: 0.04,
      hipPos: new THREE.Vector3(0.24, -0.22, -0.45),
      adsPos: new THREE.Vector3(0, -0.145, -0.34),
    };
  }

  public setActiveWeapon(id: WeaponId): void {
    if (this.activeId === id) return;
    this.rigs[this.activeId].root.visible = false;
    this.activeId = id;
    this.rigs[id].root.visible = true;
    this.switchOffset = 0.22;
    this.recoilZ = 0;
    this.recoilRotX = 0;
  }

  public triggerFire(weaponId: WeaponId): void {
    const spec = WEAPON_SPECS[weaponId];
    this.flashTimer = 0.055;
    this.recoilZ = Math.min(0.14, 0.04 + spec.recoilPitch * 1.1);
    this.recoilRotX = Math.min(0.32, 0.08 + spec.recoilPitch * 2.2);
    this.muzzleLight.intensity = 4.6;

    const rig = this.rigs[weaponId];
    rig.flashGroup.visible = true;
    rig.flashGroup.rotation.z = Math.random() * Math.PI * 2;
  }

  public getMuzzleWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    const rig = this.rigs[this.activeId];
    return rig.muzzlePoint.getWorldPosition(target);
  }

  public update(
    dt: number,
    isAiming: boolean,
    isSniperScoped: boolean,
    isReloading: boolean,
    reloadProgress: number,
    bobX: number,
    bobY: number,
    isSprinting: boolean
  ): void {
    const rig = this.rigs[this.activeId];
    rig.root.visible = !isSniperScoped;

    this.adsAlpha = THREE.MathUtils.damp(this.adsAlpha, isAiming && !isReloading ? 1 : 0, 14, dt);
    this.recoilZ = THREE.MathUtils.damp(this.recoilZ, 0, 16, dt);
    this.recoilRotX = THREE.MathUtils.damp(this.recoilRotX, 0, 14, dt);
    this.switchOffset = THREE.MathUtils.damp(this.switchOffset, 0, 12, dt);

    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        rig.flashGroup.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    if (isReloading) {
      this.reloadAnim = Math.sin(reloadProgress * Math.PI);
    } else {
      this.reloadAnim = THREE.MathUtils.damp(this.reloadAnim, 0, 15, dt);
    }

    const pos = rig.root.position;
    pos.lerpVectors(rig.hipPos, rig.adsPos, this.adsAlpha);

    const swayScale = 1 - this.adsAlpha * 0.94;
    const adsRecoilScale = 1 - this.adsAlpha * 0.35;
    pos.x += bobX * 0.42 * swayScale;
    pos.y += bobY * 0.42 * swayScale - this.switchOffset - this.reloadAnim * 0.14;
    pos.z += this.recoilZ * adsRecoilScale;

    const sprintRotY = isSprinting && !isAiming && !isReloading ? 0.35 : 0;
    const sprintRotX = isSprinting && !isAiming && !isReloading ? -0.18 : 0;

    rig.root.rotation.x = this.recoilRotX * adsRecoilScale - this.reloadAnim * 0.55 + sprintRotX;
    rig.root.rotation.y = THREE.MathUtils.damp(rig.root.rotation.y, sprintRotY, 12, dt);
    rig.root.rotation.z = -this.reloadAnim * 0.32;

    if (rig.slideOrBolt) {
      rig.slideOrBolt.position.z = rig.slideRestZ + this.recoilZ * 0.52;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
