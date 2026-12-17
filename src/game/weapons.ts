import * as THREE from 'three';
import { WEAPON_SPECS, WeaponId } from './types';

interface WeaponRig {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  flashMesh: THREE.Mesh;
  slideOrBolt?: THREE.Object3D;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
}

export class WeaponViewModelManager {
  public readonly container = new THREE.Group();
  private rigs: Record<WeaponId, WeaponRig>;
  private activeId: WeaponId = 'pistol';
  private muzzleLight: THREE.PointLight;

  private flashTimer = 0;
  private recoilZ = 0;
  private recoilRotX = 0;
  private switchOffset = 0;
  private reloadAnim = 0;
  private adsAlpha = 0;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 7, 2);
    this.muzzleLight.position.set(0.18, -0.1, -0.8);
    this.container.add(this.muzzleLight);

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

  private createSharedMats() {
    const gunmetal = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x242b35, roughness: 0.34, metalness: 0.85 })
    );
    const darkSteel = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x151921, roughness: 0.28, metalness: 0.9 })
    );
    const polymer = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.82, metalness: 0.08 })
    );
    const brushedAlloy = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b7788, roughness: 0.25, metalness: 0.92 })
    );
    const accentAmber = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.8,
        roughness: 0.4,
      })
    );
    const opticCyan = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      })
    );
    const oliveBody = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3e4b3c, roughness: 0.68, metalness: 0.25 })
    );
    const flashMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    return {
      gunmetal,
      darkSteel,
      polymer,
      brushedAlloy,
      accentAmber,
      opticCyan,
      oliveBody,
      flashMat,
    };
  }

  private addMuzzleFlash(
    parent: THREE.Group,
    pos: THREE.Vector3,
    scale: number,
    flashMat: THREE.Material
  ): { muzzlePoint: THREE.Object3D; flashMesh: THREE.Mesh } {
    const muzzlePoint = new THREE.Object3D();
    muzzlePoint.position.copy(pos);
    parent.add(muzzlePoint);

    const flashGeo = this.trackGeo(new THREE.OctahedronGeometry(0.065 * scale, 0));
    const flashMesh = new THREE.Mesh(flashGeo, flashMat);
    flashMesh.position.copy(pos);
    flashMesh.scale.set(1, 1, 2.2);
    flashMesh.visible = false;
    parent.add(flashMesh);
    return { muzzlePoint, flashMesh };
  }

  private buildPistol(): WeaponRig {
    const m = this.createSharedMats();
    const root = new THREE.Group();

    // Lower frame
    const frame = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.04, 0.22)), m.polymer);
    frame.position.set(0, -0.01, -0.02);
    root.add(frame);

    // Slide (animated kickback)
    const slide = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.042, 0.24)), m.gunmetal);
    slide.position.set(0, 0.024, -0.025);
    root.add(slide);

    // Barrel tip
    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 12)),
      m.brushedAlloy
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, -0.155);
    root.add(barrel);

    // Grip
    const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.04, 0.11, 0.055)), m.polymer);
    grip.position.set(0, -0.075, 0.055);
    grip.rotation.x = 0.24;
    root.add(grip);

    // Glowing iron sights
    const frontSight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.006, 0.01, 0.01)), m.opticCyan);
    frontSight.position.set(0, 0.05, -0.13);
    root.add(frontSight);

    const { muzzlePoint, flashMesh } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.025, -0.2),
      0.85,
      m.flashMat
    );

    return {
      root,
      muzzlePoint,
      flashMesh,
      slideOrBolt: slide,
      hipPos: new THREE.Vector3(0.22, -0.21, -0.38),
      adsPos: new THREE.Vector3(0, -0.115, -0.32),
    };
  }

  private buildShotgun(): WeaponRig {
    const m = this.createSharedMats();
    const root = new THREE.Group();

    const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.062, 0.078, 0.28)), m.gunmetal);
    receiver.position.set(0, 0, 0);
    root.add(receiver);

    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.48, 14)),
      m.darkSteel
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.024, -0.36);
    root.add(barrel);

    const magTube = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 12)),
      m.brushedAlloy
    );
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.014, -0.33);
    root.add(magTube);

    const pump = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.054, 0.052, 0.17)), m.polymer);
    pump.position.set(0, -0.018, -0.28);
    root.add(pump);

    const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.08, 0.22)), m.polymer);
    stock.position.set(0, -0.032, 0.22);
    stock.rotation.x = 0.12;
    root.add(stock);

    const sight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.01, 0.014, 0.014)), m.accentAmber);
    sight.position.set(0, 0.048, -0.57);
    root.add(sight);

    const { muzzlePoint, flashMesh } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.024, -0.62),
      1.6,
      m.flashMat
    );

    return {
      root,
      muzzlePoint,
      flashMesh,
      slideOrBolt: pump,
      hipPos: new THREE.Vector3(0.24, -0.22, -0.42),
      adsPos: new THREE.Vector3(0, -0.115, -0.35),
    };
  }

  private buildRifle(): WeaponRig {
    const m = this.createSharedMats();
    const root = new THREE.Group();

    const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.058, 0.085, 0.34)), m.gunmetal);
    root.add(receiver);

    const handguard = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.062, 0.28)), m.darkSteel);
    handguard.position.set(0, 0.008, -0.29);
    root.add(handguard);

    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.012, 0.013, 0.24, 12)),
      m.brushedAlloy
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.52);
    root.add(barrel);

    const mag = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.16, 0.062)), m.polymer);
    mag.position.set(0, -0.11, -0.06);
    mag.rotation.x = -0.18;
    root.add(mag);

    const grip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.038, 0.1, 0.048)), m.polymer);
    grip.position.set(0, -0.08, 0.1);
    grip.rotation.x = 0.28;
    root.add(grip);

    const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.046, 0.09, 0.22)), m.polymer);
    stock.position.set(0, -0.015, 0.26);
    root.add(stock);

    // Holo optic housing + glowing dot
    const optic = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.042, 0.085)), m.darkSteel);
    optic.position.set(0, 0.065, -0.02);
    root.add(optic);

    const reticleDot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.008, 0.008, 0.008)), m.opticCyan);
    reticleDot.position.set(0, 0.066, -0.02);
    root.add(reticleDot);

    const { muzzlePoint, flashMesh } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.012, -0.66),
      1.25,
      m.flashMat
    );

    return {
      root,
      muzzlePoint,
      flashMesh,
      hipPos: new THREE.Vector3(0.24, -0.22, -0.44),
      adsPos: new THREE.Vector3(0, -0.125, -0.34),
    };
  }

  private buildLmg(): WeaponRig {
    const m = this.createSharedMats();
    const root = new THREE.Group();

    const receiver = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.085, 0.1, 0.4)), m.oliveBody);
    root.add(receiver);

    const shroud = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.38, 12)),
      m.darkSteel
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.014, -0.37);
    root.add(shroud);

    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.24, 12)),
      m.brushedAlloy
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.014, -0.64);
    root.add(barrel);

    // Side-mounted drum/ammo box
    const ammoBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.11, 0.12, 0.16)), m.oliveBody);
    ammoBox.position.set(-0.085, -0.06, -0.04);
    root.add(ammoBox);

    const ammoBelt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.024, 0.08)), m.accentAmber);
    ammoBelt.position.set(-0.055, 0.02, -0.04);
    root.add(ammoBelt);

    // Carry handle
    const handle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.02, 0.04, 0.15)), m.darkSteel);
    handle.position.set(0.03, 0.075, -0.14);
    root.add(handle);

    // Folded bipod legs
    const bipodL = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8)), m.gunmetal);
    bipodL.rotation.x = Math.PI / 2;
    bipodL.position.set(-0.035, -0.03, -0.45);
    root.add(bipodL);

    const bipodR = bipodL.clone();
    bipodR.position.x = 0.035;
    root.add(bipodR);

    const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.065, 0.095, 0.22)), m.polymer);
    stock.position.set(0, -0.015, 0.28);
    root.add(stock);

    const { muzzlePoint, flashMesh } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.014, -0.78),
      1.55,
      m.flashMat
    );

    return {
      root,
      muzzlePoint,
      flashMesh,
      hipPos: new THREE.Vector3(0.26, -0.25, -0.46),
      adsPos: new THREE.Vector3(0.03, -0.15, -0.36),
    };
  }

  private buildSniper(): WeaponRig {
    const m = this.createSharedMats();
    const root = new THREE.Group();

    const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.052, 0.076, 0.44)), m.gunmetal);
    root.add(chassis);

    const barrel = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 14)),
      m.darkSteel
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.5);
    root.add(barrel);

    const muzzleBrake = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.032, 0.07)), m.brushedAlloy);
    muzzleBrake.position.set(0, 0.02, -0.82);
    root.add(muzzleBrake);

    // Scope tube + bells
    const scopeTube = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 16)),
      m.darkSteel
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.075, -0.06);
    root.add(scopeTube);

    const scopeFront = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.03, 0.024, 0.07, 16)),
      m.gunmetal
    );
    scopeFront.rotation.x = Math.PI / 2;
    scopeFront.position.set(0, 0.075, -0.24);
    root.add(scopeFront);

    const scopeLens = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.01, 16)),
      m.opticCyan
    );
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.075, 0.11);
    root.add(scopeLens);

    const bolt = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.014, 0.02)), m.brushedAlloy);
    bolt.position.set(0.035, 0.02, 0.05);
    root.add(bolt);

    const stock = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.048, 0.1, 0.28)), m.polymer);
    stock.position.set(0, -0.022, 0.32);
    root.add(stock);

    const { muzzlePoint, flashMesh } = this.addMuzzleFlash(
      root,
      new THREE.Vector3(0, 0.02, -0.87),
      1.7,
      m.flashMat
    );

    return {
      root,
      muzzlePoint,
      flashMesh,
      slideOrBolt: bolt,
      hipPos: new THREE.Vector3(0.25, -0.23, -0.46),
      adsPos: new THREE.Vector3(0, -0.135, -0.35),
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
    this.muzzleLight.intensity = 4.2;

    const rig = this.rigs[weaponId];
    rig.flashMesh.visible = true;
    rig.flashMesh.rotation.z = Math.random() * Math.PI;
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
        rig.flashMesh.visible = false;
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

    const swayScale = 1 - this.adsAlpha * 0.75;
    pos.x += bobX * 0.42 * swayScale;
    pos.y += bobY * 0.42 * swayScale - this.switchOffset - this.reloadAnim * 0.14;
    pos.z += this.recoilZ;

    const sprintRotY = isSprinting && !isAiming && !isReloading ? 0.35 : 0;
    const sprintRotX = isSprinting && !isAiming && !isReloading ? -0.18 : 0;

    rig.root.rotation.x = this.recoilRotX - this.reloadAnim * 0.55 + sprintRotX;
    rig.root.rotation.y = THREE.MathUtils.damp(rig.root.rotation.y, sprintRotY, 12, dt);
    rig.root.rotation.z = -this.reloadAnim * 0.32;

    if (rig.slideOrBolt) {
      rig.slideOrBolt.position.z =
        (this.activeId === 'pistol' ? -0.025 : this.activeId === 'shotgun' ? -0.28 : 0.05) +
        this.recoilZ * 0.45;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
