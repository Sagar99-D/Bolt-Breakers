import * as THREE from 'three';
import { ArenaData } from './arena';
import { buildHumanoidBody, buildWorldWeaponProp } from './humanoidMesh';
import { ProceduralTextureSet } from './textures';
import { ENEMY_SPECS, EnemySpec, EnemyType, NetEnemyState } from './types';

const _toPlayer = new THREE.Vector3();
const _steer = new THREE.Vector3();

export interface EnemyDifficultyMults {
  hpMult: number;
  speedMult: number;
  damageMult: number;
  fireRateMult: number;
}

export interface EnemyInstance {
  id: number;
  type: EnemyType;
  spec: EnemySpec;
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  headMesh: THREE.Mesh;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  bodyMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackInterval: number;
  velocity: THREE.Vector3;
  walkPhase: number;
  attackCooldown: number;
  windupTimer: number;
  hitFlashTimer: number;
  strafeSign: number;
  strafeTimer: number;
}

export class EnemyManager {
  public enemies: EnemyInstance[] = [];
  private nextId = 1;
  private scene: THREE.Scene;
  private textures: ProceduralTextureSet;
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private clothMat: THREE.MeshStandardMaterial;
  private clothFastMat: THREE.MeshStandardMaterial;
  private gearMat: THREE.MeshStandardMaterial;
  private skinMat: THREE.MeshStandardMaterial;
  private weaponDarkMat: THREE.MeshStandardMaterial;
  private weaponMetalMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private shadowMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;

    this.clothMat = new THREE.MeshStandardMaterial({
      color: 0x262d38,
      roughness: 0.84,
      metalness: 0.08,
      bumpMap: this.textures.fabricBump,
      bumpScale: 0.005,
    });
    this.clothFastMat = new THREE.MeshStandardMaterial({
      color: 0x1d1c24,
      roughness: 0.78,
      metalness: 0.14,
      bumpMap: this.textures.fabricBump,
      bumpScale: 0.004,
    });
    this.gearMat = new THREE.MeshStandardMaterial({
      color: 0x171b22,
      roughness: 0.58,
      metalness: 0.28,
    });
    this.skinMat = new THREE.MeshStandardMaterial({
      color: 0xb68a6f,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.weaponDarkMat = new THREE.MeshStandardMaterial({
      color: 0x151921,
      roughness: 0.34,
      metalness: 0.88,
    });
    this.weaponMetalMat = new THREE.MeshStandardMaterial({
      color: 0x5c6778,
      roughness: 0.26,
      metalness: 0.92,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.8,
      roughness: 0.35,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.sharedMats.push(
      this.clothMat,
      this.clothFastMat,
      this.gearMat,
      this.skinMat,
      this.weaponDarkMat,
      this.weaponMetalMat,
      this.accentMat,
      this.shadowMat
    );
  }

  private trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    this.sharedGeos.push(g);
    return g;
  };

  public spawn(
    type: EnemyType,
    pos: THREE.Vector3,
    waveScale: number,
    forcedId?: number,
    diffMults?: EnemyDifficultyMults
  ): EnemyInstance {
    const spec = ENEMY_SPECS[type];
    const id = forcedId ?? this.nextId++;
    const group = new THREE.Group();
    group.position.copy(pos);

    const armorColor =
      type === 'fast' ? 0xb93818 : type === 'heavy' ? 0x4b553a : 0x3b6088;
    const visorColor =
      type === 'fast' ? 0xff4d4d : type === 'heavy' ? 0xfbbf24 : 0x38bdf8;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: armorColor,
      roughness: type === 'heavy' ? 0.52 : 0.42,
      metalness: type === 'heavy' ? 0.58 : 0.48,
      bumpMap: this.textures.fabricBump,
      bumpScale: 0.003,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: visorColor,
      emissive: visorColor,
      emissiveIntensity: 1.9,
      roughness: 0.18,
    });

    const hitMeshes: THREE.Mesh[] = [];
    const s = spec.scale;

    const shadowPlane = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(1.45 * s, 1.45 * s)),
      this.shadowMat
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    group.add(shadowPlane);

    const registerHitMesh = (mesh: THREE.Mesh, isHead: boolean) => {
      mesh.userData.enemyId = id;
      mesh.userData.isHead = isHead;
      hitMeshes.push(mesh);
    };

    const variant = type === 'fast' ? 'recon' : type === 'heavy' ? 'juggernaut' : 'trooper';
    const parts = buildHumanoidBody({
      variant,
      scale: s,
      materials: {
        armorMat: bodyMat,
        clothMat: type === 'fast' ? this.clothFastMat : this.clothMat,
        gearMat: this.gearMat,
        visorMat,
        skinMat: this.skinMat,
        weaponDarkMat: this.weaponDarkMat,
        weaponMetalMat: this.weaponMetalMat,
        accentMat: this.accentMat,
      },
      trackGeo: this.trackGeo,
      onPartMesh: registerHitMesh,
      rangedWeapon: spec.ranged,
    });

    if (spec.ranged) {
      const gunProp = buildWorldWeaponProp(
        type === 'heavy' ? 'heavy_cannon' : 'rifle',
        this.weaponDarkMat,
        this.weaponMetalMat,
        visorMat,
        this.trackGeo,
        s
      );
      parts.weaponMount.add(gunProp);
    }

    group.add(parts.bodyPivot);
    this.scene.add(group);

    const headMesh = (parts.headGroup.children[0] as THREE.Mesh) || hitMeshes[hitMeshes.length - 1];
    const hpMult = diffMults?.hpMult ?? 1;
    const speedMult = diffMults?.speedMult ?? 1;
    const damageMult = diffMults?.damageMult ?? 1;
    const fireRateMult = diffMults?.fireRateMult ?? 1;
    const maxHp = Math.round(spec.maxHp * waveScale * hpMult);
    const attackInterval = spec.attackRate / Math.max(0.4, fireRateMult);
    const enemy: EnemyInstance = {
      id,
      type,
      spec,
      group,
      hitMeshes,
      headMesh,
      leftLeg: parts.leftLeg,
      rightLeg: parts.rightLeg,
      leftKnee: parts.leftKnee,
      rightKnee: parts.rightKnee,
      leftArm: parts.leftArm,
      rightArm: parts.rightArm,
      bodyMat,
      visorMat,
      hp: maxHp,
      maxHp,
      speed: spec.speed * speedMult,
      damage: Math.max(1, Math.round(spec.damage * damageMult)),
      attackInterval,
      velocity: new THREE.Vector3(),
      walkPhase: Math.random() * Math.PI * 2,
      attackCooldown: 0.7 + Math.random() * 0.8,
      windupTimer: 0,
      hitFlashTimer: 0,
      strafeSign: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 1.5 + Math.random() * 2,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  public getAllHitMeshes(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    for (const e of this.enemies) {
      for (const m of e.hitMeshes) list.push(m);
    }
    return list;
  }

  public findById(id: number): EnemyInstance | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  public damageEnemy(enemy: EnemyInstance, amount: number): boolean {
    enemy.hp -= amount;
    enemy.hitFlashTimer = 0.09;
    enemy.bodyMat.emissive.setHex(0xffffff);
    enemy.bodyMat.emissiveIntensity = 0.75;
    return enemy.hp <= 0;
  }

  public removeEnemy(enemy: EnemyInstance): void {
    this.scene.remove(enemy.group);
    enemy.bodyMat.dispose();
    enemy.visorMat.dispose();
    this.enemies = this.enemies.filter((e) => e.id !== enemy.id);
  }

  public clearAll(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      e.bodyMat.dispose();
      e.visorMat.dispose();
    }
    this.enemies = [];
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    arena: ArenaData,
    hasLineOfSight: (from: THREE.Vector3, to: THREE.Vector3) => boolean,
    onEnemyAttack: (enemy: EnemyInstance, origin: THREE.Vector3) => void,
    playerEyeOffset = 1.35
  ): void {
    for (const e of this.enemies) {
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        if (e.hitFlashTimer <= 0) {
          e.bodyMat.emissive.setHex(0x000000);
          e.bodyMat.emissiveIntensity = 0;
        }
      }

      _toPlayer.set(playerPos.x - e.group.position.x, 0, playerPos.z - e.group.position.z);
      const dist = _toPlayer.length();
      if (dist > 0.001) _toPlayer.divideScalar(dist);

      const targetYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      const diff = Math.atan2(
        Math.sin(targetYaw - e.group.rotation.y),
        Math.cos(targetYaw - e.group.rotation.y)
      );
      e.group.rotation.y += diff * Math.min(1, dt * 8);

      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeTimer = 1.6 + Math.random() * 1.8;
        e.strafeSign *= -1;
      }

      const eyeOrigin = new THREE.Vector3(
        e.group.position.x,
        e.group.position.y + e.spec.height * 0.72,
        e.group.position.z
      );
      const playerAimTarget = new THREE.Vector3(
        playerPos.x,
        playerPos.y + playerEyeOffset,
        playerPos.z
      );
      const canSee = dist < e.spec.attackRange + 6 && hasLineOfSight(eyeOrigin, playerAimTarget);

      _steer.set(0, 0, 0);
      let moveSpeed = e.speed;

      if (!e.spec.ranged) {
        if (dist > 1.7) {
          _steer.copy(_toPlayer);
        }
      } else {
        const preferredDist = e.type === 'heavy' ? 12 : 9.5;
        if (dist > preferredDist || !canSee) {
          _steer.copy(_toPlayer);
        } else {
          _steer.set(-_toPlayer.z * e.strafeSign, 0, _toPlayer.x * e.strafeSign);
          moveSpeed *= 0.6;
        }
      }

      for (const other of this.enemies) {
        if (other === e) continue;
        const dx = e.group.position.x - other.group.position.x;
        const dz = e.group.position.z - other.group.position.z;
        const dSq = dx * dx + dz * dz;
        const minSep = e.spec.hitboxRadius + other.spec.hitboxRadius + 0.35;
        if (dSq > 0.0001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = ((minSep - d) / minSep) * 1.4;
          _steer.x += (dx / d) * push;
          _steer.z += (dz / d) * push;
        }
      }

      if (_steer.lengthSq() > 0.001) {
        _steer.normalize();
      }

      const r = e.spec.hitboxRadius;
      const vx = _steer.x * moveSpeed;
      const vz = _steer.z * moveSpeed;

      e.group.position.x += vx * dt;
      for (const box of arena.boxes) {
        if (box.minY < 1.8 && box.maxY > 0.25) {
          if (e.group.position.z + r > box.minZ && e.group.position.z - r < box.maxZ) {
            if (e.group.position.x + r > box.minX && e.group.position.x - r < box.maxX) {
              const pL = box.minX - r - e.group.position.x;
              const pR = box.maxX + r - e.group.position.x;
              e.group.position.x = Math.abs(pL) < Math.abs(pR) ? box.minX - r : box.maxX + r;
            }
          }
        }
      }

      e.group.position.z += vz * dt;
      for (const box of arena.boxes) {
        if (box.minY < 1.8 && box.maxY > 0.25) {
          if (e.group.position.x + r > box.minX && e.group.position.x - r < box.maxX) {
            if (e.group.position.z + r > box.minZ && e.group.position.z - r < box.maxZ) {
              const pB = box.minZ - r - e.group.position.z;
              const pF = box.maxZ + r - e.group.position.z;
              e.group.position.z = Math.abs(pB) < Math.abs(pF) ? box.minZ - r : box.maxZ + r;
            }
          }
        }
      }

      const bound = arena.halfSize - r - 0.3;
      e.group.position.x = THREE.MathUtils.clamp(e.group.position.x, -bound, bound);
      e.group.position.z = THREE.MathUtils.clamp(e.group.position.z, -bound, bound);

      let targetFloorY = 0;
      const ex = e.group.position.x;
      const ez = e.group.position.z;
      const curY = e.group.position.y;
      for (const ramp of arena.ramps) {
        if (ex >= ramp.minX && ex <= ramp.maxX && ez >= ramp.minZ && ez <= ramp.maxZ) {
          let t = 0;
          if (ramp.climbDir === '+x') t = (ex - ramp.minX) / (ramp.maxX - ramp.minX);
          else if (ramp.climbDir === '-x') t = (ramp.maxX - ex) / (ramp.maxX - ramp.minX);
          else if (ramp.climbDir === '+z') t = (ez - ramp.minZ) / (ramp.maxZ - ramp.minZ);
          else t = (ramp.maxZ - ez) / (ramp.maxZ - ramp.minZ);
          const ry = ramp.baseY + THREE.MathUtils.clamp(t, 0, 1) * (ramp.topY - ramp.baseY);
          if (ry <= curY + 0.7 && ry > targetFloorY) targetFloorY = ry;
        }
      }
      for (const box of arena.boxes) {
        if (ex + r > box.minX && ex - r < box.maxX && ez + r > box.minZ && ez - r < box.maxZ) {
          if (box.maxY <= curY + 0.5 && box.maxY > targetFloorY) targetFloorY = box.maxY;
        }
      }
      e.group.position.y = THREE.MathUtils.damp(curY, targetFloorY, 14, dt);

      const moving = _steer.lengthSq() > 0.05;
      if (moving) {
        e.walkPhase += dt * (e.type === 'fast' ? 14 : 8.5);
        const swing = Math.sin(e.walkPhase) * 0.52;
        e.leftLeg.rotation.x = swing;
        e.rightLeg.rotation.x = -swing;
        e.leftKnee.rotation.x = Math.max(0, -swing * 0.85);
        e.rightKnee.rotation.x = Math.max(0, swing * 0.85);
        if (!e.spec.ranged) {
          e.leftArm.rotation.x = -swing * 0.6;
          e.rightArm.rotation.x = swing * 0.6;
        }
      } else {
        e.leftLeg.rotation.x = THREE.MathUtils.damp(e.leftLeg.rotation.x, 0, 10, dt);
        e.rightLeg.rotation.x = THREE.MathUtils.damp(e.rightLeg.rotation.x, 0, 10, dt);
        e.leftKnee.rotation.x = THREE.MathUtils.damp(e.leftKnee.rotation.x, 0, 10, dt);
        e.rightKnee.rotation.x = THREE.MathUtils.damp(e.rightKnee.rotation.x, 0, 10, dt);
      }

      e.attackCooldown -= dt;
      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        e.visorMat.emissiveIntensity = 4.2;
        if (e.windupTimer <= 0) {
          e.visorMat.emissiveIntensity = 1.9;
          e.attackCooldown = e.attackInterval + Math.random() * 0.35;
          onEnemyAttack(e, eyeOrigin);
        }
      } else if (e.attackCooldown <= 0 && dist <= e.spec.attackRange && (canSee || !e.spec.ranged)) {
        e.windupTimer = e.spec.ranged ? 0.24 : 0.16;
      }
    }
  }

  public syncFromServer(netEnemies: NetEnemyState[], dt: number): void {
    const seen = new Set<number>();
    for (const ne of netEnemies) {
      seen.add(ne.id);
      let inst = this.enemies.find((e) => e.id === ne.id);
      if (!inst) {
        inst = this.spawn(ne.type, new THREE.Vector3(ne.x, ne.y, ne.z), 1, ne.id);
        inst.maxHp = ne.maxHp;
      }
      if (ne.hp < inst.hp) {
        inst.hitFlashTimer = 0.09;
        inst.bodyMat.emissive.setHex(0xffffff);
        inst.bodyMat.emissiveIntensity = 0.75;
      }
      inst.hp = ne.hp;
      inst.maxHp = ne.maxHp;

      inst.group.position.x = THREE.MathUtils.damp(inst.group.position.x, ne.x, 15, dt);
      inst.group.position.y = THREE.MathUtils.damp(inst.group.position.y, ne.y, 15, dt);
      inst.group.position.z = THREE.MathUtils.damp(inst.group.position.z, ne.z, 15, dt);

      const diff = Math.atan2(
        Math.sin(ne.yaw - inst.group.rotation.y),
        Math.cos(ne.yaw - inst.group.rotation.y)
      );
      inst.group.rotation.y += diff * Math.min(1, dt * 15);

      if (inst.hitFlashTimer > 0) {
        inst.hitFlashTimer -= dt;
        if (inst.hitFlashTimer <= 0) {
          inst.bodyMat.emissive.setHex(0x000000);
          inst.bodyMat.emissiveIntensity = 0;
        }
      }

      inst.visorMat.emissiveIntensity = ne.windingUp ? 4.2 : 1.9;

      if (ne.moving) {
        inst.walkPhase += dt * (inst.type === 'fast' ? 14 : 8.5);
        const swing = Math.sin(inst.walkPhase) * 0.52;
        inst.leftLeg.rotation.x = swing;
        inst.rightLeg.rotation.x = -swing;
        inst.leftKnee.rotation.x = Math.max(0, -swing * 0.85);
        inst.rightKnee.rotation.x = Math.max(0, swing * 0.85);
        if (!inst.spec.ranged) {
          inst.leftArm.rotation.x = -swing * 0.6;
          inst.rightArm.rotation.x = swing * 0.6;
        }
      } else {
        inst.leftLeg.rotation.x = THREE.MathUtils.damp(inst.leftLeg.rotation.x, 0, 10, dt);
        inst.rightLeg.rotation.x = THREE.MathUtils.damp(inst.rightLeg.rotation.x, 0, 10, dt);
        inst.leftKnee.rotation.x = THREE.MathUtils.damp(inst.leftKnee.rotation.x, 0, 10, dt);
        inst.rightKnee.rotation.x = THREE.MathUtils.damp(inst.rightKnee.rotation.x, 0, 10, dt);
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!seen.has(this.enemies[i].id)) {
        this.removeEnemy(this.enemies[i]);
      }
    }
  }

  public dispose(): void {
    this.clearAll();
    this.sharedGeos.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
