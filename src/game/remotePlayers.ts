import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { NetPlayerState, WeaponId } from './types';

const SLOT_COLORS = [0xf59e0b, 0x38bdf8, 0x10b981, 0xa855f7];

interface RemotePlayerRig {
  id: string;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  rightArm: THREE.Group;
  weaponMeshes: Record<WeaponId, THREE.Group>;
  muzzleFlash: THREE.Mesh;
  downedBeacon: THREE.Mesh;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  walkPhase: number;
  flashTimer: number;
  activeWeapon: WeaponId;
  state: NetPlayerState;
}

export class RemotePlayerManager {
  private scene: THREE.Scene;
  private textures: ProceduralTextureSet;
  private rigs = new Map<string, RemotePlayerRig>();
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private darkMat: THREE.MeshStandardMaterial;
  private weaponDarkMat: THREE.MeshStandardMaterial;
  private flashMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private beaconMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;

    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x1f2530,
      roughness: 0.45,
      metalness: 0.8,
    });
    this.weaponDarkMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      roughness: 0.35,
      metalness: 0.88,
    });
    this.flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sharedMats.push(
      this.darkMat,
      this.weaponDarkMat,
      this.flashMat,
      this.shadowMat,
      this.beaconMat
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  private buildWeaponProp(id: WeaponId): THREE.Group {
    const g = new THREE.Group();
    if (id === 'pistol') {
      const barrel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.05, 0.07, 0.24)), this.weaponDarkMat);
      barrel.position.set(0, 0, 0.14);
      g.add(barrel);
    } else if (id === 'shotgun') {
      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.07, 0.09, 0.58)), this.weaponDarkMat);
      body.position.set(0, 0, 0.28);
      g.add(body);
    } else if (id === 'rifle') {
      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.1, 0.62)), this.weaponDarkMat);
      body.position.set(0, 0, 0.28);
      const mag = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.04, 0.14, 0.06)), this.darkMat);
      mag.position.set(0, -0.09, 0.22);
      g.add(body, mag);
    } else if (id === 'lmg') {
      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.09, 0.12, 0.72)), this.weaponDarkMat);
      body.position.set(0, 0, 0.32);
      const box = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.16)), this.darkMat);
      box.position.set(-0.07, -0.06, 0.24);
      g.add(body, box);
    } else {
      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.09, 0.84)), this.weaponDarkMat);
      body.position.set(0, 0, 0.38);
      const scope = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 10)), this.darkMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.07, 0.24);
      g.add(body, scope);
    }
    return g;
  }

  private createRig(state: NetPlayerState): RemotePlayerRig {
    const group = new THREE.Group();
    group.position.set(state.x, state.y, state.z);

    const color = SLOT_COLORS[state.slotIndex % SLOT_COLORS.length];
    const armorMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      metalness: 0.55,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: color,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    this.sharedMats.push(armorMat, visorMat);

    const shadow = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.3, 1.3)), this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    group.add(shadow);

    const downedBeacon = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.65, 0.85, 24)),
      this.beaconMat
    );
    downedBeacon.rotation.x = -Math.PI / 2;
    downedBeacon.position.y = 0.04;
    downedBeacon.visible = false;
    group.add(downedBeacon);

    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    // Legs
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.17, 0.72, 0);
    const lLegMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.72, 0.2)), this.darkMat);
    lLegMesh.position.y = -0.36;
    lLegMesh.castShadow = true;
    leftLeg.add(lLegMesh);
    bodyPivot.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.17, 0.72, 0);
    const rLegMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.72, 0.2)), this.darkMat);
    rLegMesh.position.y = -0.36;
    rLegMesh.castShadow = true;
    rightLeg.add(rLegMesh);
    bodyPivot.add(rightLeg);

    // Torso
    const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.56, 0.64, 0.34)), armorMat);
    torso.position.y = 1.06;
    torso.castShadow = true;
    bodyPivot.add(torso);

    // Left Arm
    const leftArm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.15, 0.52, 0.16)), this.darkMat);
    leftArm.position.set(-0.37, 1.08, 0.08);
    leftArm.rotation.x = -0.45;
    leftArm.castShadow = true;
    bodyPivot.add(leftArm);

    // Right Arm + Weapons
    const rightArm = new THREE.Group();
    rightArm.position.set(0.35, 1.26, 0.04);
    const rArmMesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.15, 0.5, 0.16)), this.darkMat);
    rArmMesh.position.set(0, -0.18, 0.16);
    rArmMesh.rotation.x = -Math.PI / 2;
    rArmMesh.castShadow = true;
    rightArm.add(rArmMesh);

    const weaponMeshes: Record<WeaponId, THREE.Group> = {
      pistol: this.buildWeaponProp('pistol'),
      shotgun: this.buildWeaponProp('shotgun'),
      rifle: this.buildWeaponProp('rifle'),
      lmg: this.buildWeaponProp('lmg'),
      sniper: this.buildWeaponProp('sniper'),
    };
    (Object.keys(weaponMeshes) as WeaponId[]).forEach((wid) => {
      weaponMeshes[wid].position.set(-0.08, -0.16, 0.25);
      weaponMeshes[wid].visible = wid === state.activeWeapon;
      rightArm.add(weaponMeshes[wid]);
    });

    const muzzleFlash = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.09, 0)), this.flashMat);
    muzzleFlash.position.set(-0.08, -0.14, 0.95);
    muzzleFlash.visible = false;
    rightArm.add(muzzleFlash);

    bodyPivot.add(rightArm);

    // Helmet Head + Visor
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.56, 0);
    const helmet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.34, 0.34, 0.34)), armorMat);
    helmet.castShadow = true;
    const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.11, 0.06)), visorMat);
    visor.position.set(0, 0.02, 0.18);
    headGroup.add(helmet, visor);
    bodyPivot.add(headGroup);

    this.scene.add(group);

    return {
      id: state.id,
      group,
      bodyPivot,
      headGroup,
      leftLeg,
      rightLeg,
      rightArm,
      weaponMeshes,
      muzzleFlash,
      downedBeacon,
      targetPos: new THREE.Vector3(state.x, state.y, state.z),
      targetYaw: state.yaw,
      targetPitch: state.pitch,
      walkPhase: 0,
      flashTimer: 0,
      activeWeapon: state.activeWeapon,
      state,
    };
  }

  public syncStates(players: NetPlayerState[], localId: string): void {
    const seen = new Set<string>();
    for (const p of players) {
      if (p.id === localId) continue;
      seen.add(p.id);
      let rig = this.rigs.get(p.id);
      if (!rig) {
        rig = this.createRig(p);
        this.rigs.set(p.id, rig);
      }
      rig.state = p;
      rig.targetPos.set(p.x, p.y, p.z);
      // Player camera yaw=0 looks along -Z, while model +Z is forward -> +Math.PI
      rig.targetYaw = p.yaw + Math.PI;
      rig.targetPitch = p.pitch;

      if (rig.activeWeapon !== p.activeWeapon) {
        rig.weaponMeshes[rig.activeWeapon].visible = false;
        rig.activeWeapon = p.activeWeapon;
        rig.weaponMeshes[p.activeWeapon].visible = true;
      }

      rig.group.visible = p.alive;
      rig.downedBeacon.visible = p.downed;
    }

    for (const [id, rig] of this.rigs) {
      if (!seen.has(id)) {
        this.scene.remove(rig.group);
        this.rigs.delete(id);
      }
    }
  }

  public triggerShotFlash(playerId: string): void {
    const rig = this.rigs.get(playerId);
    if (!rig) return;
    rig.flashTimer = 0.06;
    rig.muzzleFlash.visible = true;
    rig.muzzleFlash.rotation.z = Math.random() * Math.PI;
  }

  public getRemoteStates(): RemotePlayerRig[] {
    return Array.from(this.rigs.values());
  }

  public update(dt: number): void {
    for (const rig of this.rigs.values()) {
      const prevX = rig.group.position.x;
      const prevZ = rig.group.position.z;

      rig.group.position.x = THREE.MathUtils.damp(rig.group.position.x, rig.targetPos.x, 16, dt);
      rig.group.position.y = THREE.MathUtils.damp(rig.group.position.y, rig.targetPos.y, 16, dt);
      rig.group.position.z = THREE.MathUtils.damp(rig.group.position.z, rig.targetPos.z, 16, dt);

      // Shortest angle yaw interpolation
      const curYaw = rig.group.rotation.y;
      const diff = Math.atan2(Math.sin(rig.targetYaw - curYaw), Math.cos(rig.targetYaw - curYaw));
      rig.group.rotation.y = curYaw + diff * Math.min(1, dt * 16);

      rig.headGroup.rotation.x = THREE.MathUtils.damp(
        rig.headGroup.rotation.x,
        -rig.targetPitch * 0.7,
        14,
        dt
      );
      rig.rightArm.rotation.x = THREE.MathUtils.damp(
        rig.rightArm.rotation.x,
        -rig.targetPitch * 0.85,
        14,
        dt
      );

      // Downed pose tilt in Co-op
      const targetBodyPitch = rig.state.downed ? -1.15 : 0;
      const targetBodyY = rig.state.downed ? -0.35 : 0;
      rig.bodyPivot.rotation.x = THREE.MathUtils.damp(
        rig.bodyPivot.rotation.x,
        targetBodyPitch,
        10,
        dt
      );
      rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, targetBodyY, 10, dt);

      const moveDist = Math.hypot(rig.group.position.x - prevX, rig.group.position.z - prevZ);
      if (moveDist > 0.004 && !rig.state.downed) {
        rig.walkPhase += dt * 12;
        const swing = Math.sin(rig.walkPhase) * 0.55;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
      } else {
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 10, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 10, dt);
      }

      if (rig.flashTimer > 0) {
        rig.flashTimer -= dt;
        if (rig.flashTimer <= 0) {
          rig.muzzleFlash.visible = false;
        }
      }
    }
  }

  public clearAll(): void {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.group);
    }
    this.rigs.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
