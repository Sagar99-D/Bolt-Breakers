import * as THREE from 'three';
import { buildHumanoidBody, buildWorldWeaponProp } from './humanoidMesh';
import { ProceduralTextureSet } from './textures';
import { NetPlayerState, WeaponId } from './types';

const SLOT_COLORS = [0xf59e0b, 0x38bdf8, 0x10b981, 0xa855f7];

const MUZZLE_Z_OFFSET: Record<WeaponId, number> = {
  pistol: 0.25,
  shotgun: 0.68,
  rifle: 0.7,
  lmg: 0.86,
  sniper: 0.96,
};

interface RemotePlayerRig {
  id: string;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  weaponMeshes: Record<WeaponId, THREE.Group>;
  muzzleFlash: THREE.Mesh;
  downedBeacon: THREE.Mesh;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  targetCrouching: boolean;
  targetLean: number;
  crouchBlend: number;
  leanBlend: number;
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

  private clothMat: THREE.MeshStandardMaterial;
  private gearMat: THREE.MeshStandardMaterial;
  private skinMat: THREE.MeshStandardMaterial;
  private weaponDarkMat: THREE.MeshStandardMaterial;
  private weaponMetalMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private flashMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;
  private beaconMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;

    this.clothMat = new THREE.MeshStandardMaterial({
      color: 0x2a3340,
      roughness: 0.85,
      metalness: 0.06,
      bumpMap: this.textures.fabricBump,
      bumpScale: 0.005,
    });
    this.gearMat = new THREE.MeshStandardMaterial({
      color: 0x1a1f28,
      roughness: 0.62,
      metalness: 0.25,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: 0xc29376,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.weaponDarkMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      roughness: 0.35,
      metalness: 0.88,
    });
    this.weaponMetalMat = new THREE.MeshStandardMaterial({
      color: 0x647082,
      roughness: 0.26,
      metalness: 0.92,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.8,
      roughness: 0.35,
    });
    this.flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.92,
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
      this.clothMat,
      this.gearMat,
      this.skinMat,
      this.weaponDarkMat,
      this.weaponMetalMat,
      this.accentMat,
      this.flashMat,
      this.shadowMat,
      this.beaconMat
    );
  }

  private trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    this.sharedGeos.push(g);
    return g;
  };

  private createRig(state: NetPlayerState): RemotePlayerRig {
    const group = new THREE.Group();
    group.position.set(state.x, state.y, state.z);

    const color = SLOT_COLORS[state.slotIndex % SLOT_COLORS.length];
    const armorMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.44,
      metalness: 0.48,
      bumpMap: this.textures.fabricBump,
      bumpScale: 0.003,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: color,
      emissiveIntensity: 1.6,
      roughness: 0.18,
    });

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

    const parts = buildHumanoidBody({
      variant: 'player',
      scale: 1,
      materials: {
        armorMat,
        clothMat: this.clothMat,
        gearMat: this.gearMat,
        visorMat,
        skinMat: this.skinMat,
        weaponDarkMat: this.weaponDarkMat,
        weaponMetalMat: this.weaponMetalMat,
        accentMat: this.accentMat,
      },
      trackGeo: this.trackGeo,
      rangedWeapon: true,
    });

    const weaponMeshes: Record<WeaponId, THREE.Group> = {
      pistol: buildWorldWeaponProp('pistol', this.weaponDarkMat, this.weaponMetalMat, visorMat, this.trackGeo, 1),
      shotgun: buildWorldWeaponProp('shotgun', this.weaponDarkMat, this.weaponMetalMat, this.accentMat, this.trackGeo, 1),
      rifle: buildWorldWeaponProp('rifle', this.weaponDarkMat, this.weaponMetalMat, visorMat, this.trackGeo, 1),
      lmg: buildWorldWeaponProp('lmg', this.weaponDarkMat, this.weaponMetalMat, this.accentMat, this.trackGeo, 1),
      sniper: buildWorldWeaponProp('sniper', this.weaponDarkMat, this.weaponMetalMat, visorMat, this.trackGeo, 1),
    };
    (Object.keys(weaponMeshes) as WeaponId[]).forEach((wid) => {
      weaponMeshes[wid].visible = wid === state.activeWeapon;
      parts.weaponMount.add(weaponMeshes[wid]);
    });

    const muzzleFlash = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.09, 0)), this.flashMat);
    muzzleFlash.position.set(0, 0.018, MUZZLE_Z_OFFSET[state.activeWeapon]);
    muzzleFlash.scale.set(1, 1, 1.8);
    muzzleFlash.visible = false;
    parts.weaponMount.add(muzzleFlash);

    group.add(parts.bodyPivot);
    this.scene.add(group);

    return {
      id: state.id,
      group,
      bodyPivot: parts.bodyPivot,
      headGroup: parts.headGroup,
      leftLeg: parts.leftLeg,
      rightLeg: parts.rightLeg,
      leftKnee: parts.leftKnee,
      rightKnee: parts.rightKnee,
      leftArm: parts.leftArm,
      rightArm: parts.rightArm,
      armorMat,
      visorMat,
      weaponMeshes,
      muzzleFlash,
      downedBeacon,
      targetPos: new THREE.Vector3(state.x, state.y, state.z),
      targetYaw: state.yaw,
      targetPitch: state.pitch,
      targetCrouching: Boolean(state.crouching),
      targetLean: state.lean ?? 0,
      crouchBlend: state.crouching ? 1 : 0,
      leanBlend: state.lean ?? 0,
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
      rig.targetYaw = p.yaw + Math.PI;
      rig.targetPitch = p.pitch;
      rig.targetCrouching = Boolean(p.crouching);
      rig.targetLean = p.lean ?? 0;

      if (rig.activeWeapon !== p.activeWeapon) {
        rig.weaponMeshes[rig.activeWeapon].visible = false;
        rig.activeWeapon = p.activeWeapon;
        rig.weaponMeshes[p.activeWeapon].visible = true;
        rig.muzzleFlash.position.z = MUZZLE_Z_OFFSET[p.activeWeapon];
      }

      rig.group.visible = p.alive;
      rig.downedBeacon.visible = p.downed;
    }

    for (const [id, rig] of this.rigs) {
      if (!seen.has(id)) {
        this.scene.remove(rig.group);
        rig.armorMat.dispose();
        rig.visorMat.dispose();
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

      rig.group.position.x = THREE.MathUtils.damp(rig.group.position.x, rig.targetPos.x, 24, dt);
      rig.group.position.y = THREE.MathUtils.damp(rig.group.position.y, rig.targetPos.y, 24, dt);
      rig.group.position.z = THREE.MathUtils.damp(rig.group.position.z, rig.targetPos.z, 24, dt);

      const curYaw = rig.group.rotation.y;
      const diff = Math.atan2(Math.sin(rig.targetYaw - curYaw), Math.cos(rig.targetYaw - curYaw));
      rig.group.rotation.y = curYaw + diff * Math.min(1, dt * 22);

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
      rig.leftArm.rotation.x = THREE.MathUtils.damp(
        rig.leftArm.rotation.x,
        -rig.targetPitch * 0.65,
        14,
        dt
      );

      rig.crouchBlend = THREE.MathUtils.damp(
        rig.crouchBlend,
        rig.state.downed ? 0 : rig.targetCrouching ? 1 : 0,
        14,
        dt
      );
      rig.leanBlend = THREE.MathUtils.damp(
        rig.leanBlend,
        rig.state.downed ? 0 : rig.targetLean,
        14,
        dt
      );

      const targetBodyPitch = rig.state.downed ? -1.15 : rig.crouchBlend * 0.14;
      const targetBodyY = rig.state.downed ? -0.35 : -rig.crouchBlend * 0.44;
      rig.bodyPivot.rotation.x = THREE.MathUtils.damp(
        rig.bodyPivot.rotation.x,
        targetBodyPitch,
        10,
        dt
      );
      rig.bodyPivot.rotation.z = -rig.leanBlend * 0.24;
      rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, targetBodyY, 12, dt);

      const moveDist = Math.hypot(rig.group.position.x - prevX, rig.group.position.z - prevZ);
      if (moveDist > 0.004 && !rig.state.downed) {
        rig.walkPhase += dt * (rig.crouchBlend > 0.5 ? 9 : 12);
        const swing = Math.sin(rig.walkPhase) * (rig.crouchBlend > 0.5 ? 0.36 : 0.52);
        rig.leftLeg.rotation.x = swing - rig.crouchBlend * 0.22;
        rig.rightLeg.rotation.x = -swing - rig.crouchBlend * 0.22;
        rig.leftKnee.rotation.x = Math.max(0, -swing * 0.85) + rig.crouchBlend * 0.48;
        rig.rightKnee.rotation.x = Math.max(0, swing * 0.85) + rig.crouchBlend * 0.48;
      } else {
        const idleHip = rig.state.downed ? 0 : -rig.crouchBlend * 0.36;
        const idleKnee = rig.state.downed ? 0 : rig.crouchBlend * 0.68;
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, idleHip, 10, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, idleHip, 10, dt);
        rig.leftKnee.rotation.x = THREE.MathUtils.damp(rig.leftKnee.rotation.x, idleKnee, 10, dt);
        rig.rightKnee.rotation.x = THREE.MathUtils.damp(rig.rightKnee.rotation.x, idleKnee, 10, dt);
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
      rig.armorMat.dispose();
      rig.visorMat.dispose();
    }
    this.rigs.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
