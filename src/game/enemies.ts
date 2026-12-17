import * as THREE from 'three';
import { ArenaData } from './arena';
import { ProceduralTextureSet } from './textures';
import { ENEMY_SPECS, EnemySpec, EnemyType, NetEnemyState } from './types';

const _toPlayer = new THREE.Vector3();
const _steer = new THREE.Vector3();

export interface EnemyInstance {
  id: number;
  type: EnemyType;
  spec: EnemySpec;
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  headMesh: THREE.Mesh;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  bodyMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  hp: number;
  maxHp: number;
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

  private darkJointMat: THREE.MeshStandardMaterial;
  private shadowMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, textures: ProceduralTextureSet) {
    this.scene = scene;
    this.textures = textures;

    this.darkJointMat = new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.45,
      metalness: 0.85,
    });
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    this.sharedMats.push(this.darkJointMat, this.shadowMat);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.sharedGeos.push(g);
    return g;
  }

  public spawn(type: EnemyType, pos: THREE.Vector3, waveScale: number, forcedId?: number): EnemyInstance {
    const spec = ENEMY_SPECS[type];
    const id = forcedId ?? this.nextId++;
    const group = new THREE.Group();
    group.position.copy(pos);

    const armorColor =
      type === 'fast' ? 0xd9480f : type === 'heavy' ? 0x4b553a : 0x3b6998;
    const visorColor =
      type === 'fast' ? 0xff4d4d : type === 'heavy' ? 0xfbbf24 : 0x38bdf8;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: armorColor,
      roughness: type === 'heavy' ? 0.58 : 0.38,
      metalness: type === 'heavy' ? 0.65 : 0.72,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: visorColor,
      emissive: visorColor,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    const hitMeshes: THREE.Mesh[] = [];
    const s = spec.scale;

    // Contact shadow grounded at y=0.02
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
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      hitMeshes.push(mesh);
    };

    // Legs (pivoted at hip)
    const legH = 0.72 * s;
    const legW = (type === 'heavy' ? 0.28 : 0.19) * s;
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.22 * s, legH, 0);
    const leftLegMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(legW, legH, legW * 1.15)),
      this.darkJointMat
    );
    leftLegMesh.position.y = -legH / 2;
    registerHitMesh(leftLegMesh, false);
    leftLeg.add(leftLegMesh);
    group.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.22 * s, legH, 0);
    const rightLegMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(legW, legH, legW * 1.15)),
      this.darkJointMat
    );
    rightLegMesh.position.y = -legH / 2;
    registerHitMesh(rightLegMesh, false);
    rightLeg.add(rightLegMesh);
    group.add(rightLeg);

    // Pelvis / Waist
    const waist = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.54 * s, 0.18 * s, 0.36 * s)),
      this.darkJointMat
    );
    waist.position.y = legH + 0.08 * s;
    registerHitMesh(waist, false);
    group.add(waist);

    // Torso
    const torsoW = (type === 'heavy' ? 0.88 : type === 'fast' ? 0.56 : 0.68) * s;
    const torsoH = (type === 'heavy' ? 0.78 : 0.66) * s;
    const torsoD = (type === 'heavy' ? 0.56 : 0.42) * s;
    const torsoY = legH + 0.16 * s + torsoH / 2;

    const torso = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(torsoW, torsoH, torsoD)),
      bodyMat
    );
    torso.position.y = torsoY;
    registerHitMesh(torso, false);
    group.add(torso);

    // Glowing Reactor Core on Chest
    const core = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.11 * s, 0.11 * s, 0.08 * s, 12)),
      visorMat
    );
    core.rotation.x = Math.PI / 2;
    core.position.set(0, torsoY + 0.05 * s, torsoD / 2 + 0.02 * s);
    group.add(core);

    // Heavy Shoulder Pauldrons
    if (type === 'heavy' || type === 'normal') {
      const pauldronGeo = this.trackGeo(new THREE.BoxGeometry(0.28 * s, 0.24 * s, 0.44 * s));
      const pL = new THREE.Mesh(pauldronGeo, bodyMat);
      pL.position.set(-torsoW / 2 - 0.11 * s, torsoY + torsoH * 0.36, 0);
      registerHitMesh(pL, false);
      group.add(pL);

      const pR = new THREE.Mesh(pauldronGeo, bodyMat);
      pR.position.set(torsoW / 2 + 0.11 * s, torsoY + torsoH * 0.36, 0);
      registerHitMesh(pR, false);
      group.add(pR);
    }

    // Arms + Weapon Barrels
    const armLen = 0.58 * s;
    const leftArm = new THREE.Group();
    leftArm.position.set(-torsoW / 2 - 0.12 * s, torsoY + torsoH * 0.22, 0);
    const lArmMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16 * s, armLen, 0.18 * s)),
      this.darkJointMat
    );
    lArmMesh.position.y = -armLen / 2 + 0.06 * s;
    registerHitMesh(lArmMesh, false);
    leftArm.add(lArmMesh);
    group.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(torsoW / 2 + 0.12 * s, torsoY + torsoH * 0.22, 0);
    const rArmMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.16 * s, armLen, 0.18 * s)),
      this.darkJointMat
    );
    rArmMesh.position.y = -armLen / 2 + 0.06 * s;
    registerHitMesh(rArmMesh, false);
    rightArm.add(rArmMesh);

    if (spec.ranged) {
      const gunBarrel = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.055 * s, 0.065 * s, 0.48 * s, 10)),
        bodyMat
      );
      gunBarrel.rotation.x = Math.PI / 2;
      gunBarrel.position.set(0, -armLen * 0.65, 0.22 * s);
      rightArm.add(gunBarrel);
      rightArm.rotation.x = -0.35;
    } else {
      // Stalker dual claws
      const clawR = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.08 * s, 0.34 * s, 6)),
        visorMat
      );
      clawR.rotation.x = Math.PI / 2;
      clawR.position.set(0, -armLen * 0.72, 0.2 * s);
      rightArm.add(clawR);
    }
    group.add(rightArm);

    // Head Hitbox (2x Headshot Damage!)
    const headSize = (type === 'heavy' ? 0.38 : 0.34) * s;
    const headY = torsoY + torsoH / 2 + headSize * 0.62;
    const headMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(headSize, headSize * 0.92, headSize)),
      bodyMat
    );
    headMesh.position.y = headY;
    registerHitMesh(headMesh, true);
    group.add(headMesh);

    // Glowing Visor Strip on Head
    const visor = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(headSize * 0.86, headSize * 0.26, 0.06 * s)),
      visorMat
    );
    visor.position.set(0, headY + 0.02 * s, headSize / 2 + 0.015 * s);
    visor.userData.enemyId = id;
    visor.userData.isHead = true;
    hitMeshes.push(visor);
    group.add(visor);

    // Antenna fin on fast/normal bots
    if (type !== 'heavy') {
      const antenna = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.018 * s, 0.024 * s, 0.24 * s, 6)),
        this.darkJointMat
      );
      antenna.position.set(headSize * 0.3, headY + headSize * 0.56, 0);
      group.add(antenna);
    }

    this.scene.add(group);

    const maxHp = Math.round(spec.maxHp * waveScale);
    const enemy: EnemyInstance = {
      id,
      type,
      spec,
      group,
      hitMeshes,
      headMesh,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      bodyMat,
      visorMat,
      hp: maxHp,
      maxHp,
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
    onEnemyAttack: (enemy: EnemyInstance, origin: THREE.Vector3) => void
  ): void {
    for (const e of this.enemies) {
      // Hit flash decay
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

      // Face player smoothly
      const targetYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      const diff = Math.atan2(
        Math.sin(targetYaw - e.group.rotation.y),
        Math.cos(targetYaw - e.group.rotation.y)
      );
      e.group.rotation.y += diff * Math.min(1, dt * 8);

      // Strafe timer for ranged bots
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeTimer = 1.6 + Math.random() * 1.8;
        e.strafeSign *= -1;
      }

      // Movement logic
      const eyeOrigin = new THREE.Vector3(
        e.group.position.x,
        e.group.position.y + e.spec.height * 0.72,
        e.group.position.z
      );
      const playerAimTarget = new THREE.Vector3(
        playerPos.x,
        playerPos.y + 1.35,
        playerPos.z
      );
      const canSee = dist < e.spec.attackRange + 6 && hasLineOfSight(eyeOrigin, playerAimTarget);

      _steer.set(0, 0, 0);
      let moveSpeed = e.spec.speed;

      if (!e.spec.ranged) {
        // Fast stalker: relentless direct chase
        if (dist > 1.7) {
          _steer.copy(_toPlayer);
        }
      } else {
        // Ranged bots advance until within comfortable range, then strafe
        const preferredDist = e.type === 'heavy' ? 12 : 9.5;
        if (dist > preferredDist || !canSee) {
          _steer.copy(_toPlayer);
        } else {
          // Strafe perpendicular
          _steer.set(-_toPlayer.z * e.strafeSign, 0, _toPlayer.x * e.strafeSign);
          moveSpeed *= 0.6;
        }
      }

      // Soft separation from other enemies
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

      // Apply movement + solid obstacle sliding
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

      // Compute floor height (ramps + walkable boxes) so enemies climb ramps smoothly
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

      // Walk limb animation
      const moving = _steer.lengthSq() > 0.05;
      if (moving) {
        e.walkPhase += dt * (e.type === 'fast' ? 14 : 8.5);
        const swing = Math.sin(e.walkPhase) * 0.55;
        e.leftLeg.rotation.x = swing;
        e.rightLeg.rotation.x = -swing;
        e.leftArm.rotation.x = -swing * 0.55;
        if (!e.spec.ranged) e.rightArm.rotation.x = swing * 0.65;
      } else {
        e.leftLeg.rotation.x = THREE.MathUtils.damp(e.leftLeg.rotation.x, 0, 10, dt);
        e.rightLeg.rotation.x = THREE.MathUtils.damp(e.rightLeg.rotation.x, 0, 10, dt);
      }

      // Attack with windup telegraph
      e.attackCooldown -= dt;
      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        e.visorMat.emissiveIntensity = 4.2;
        if (e.windupTimer <= 0) {
          e.visorMat.emissiveIntensity = 1.8;
          e.attackCooldown = e.spec.attackRate + Math.random() * 0.35;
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

      inst.visorMat.emissiveIntensity = ne.windingUp ? 4.2 : 1.8;

      if (ne.moving) {
        inst.walkPhase += dt * (inst.type === 'fast' ? 14 : 8.5);
        const swing = Math.sin(inst.walkPhase) * 0.55;
        inst.leftLeg.rotation.x = swing;
        inst.rightLeg.rotation.x = -swing;
        inst.leftArm.rotation.x = -swing * 0.55;
        if (!inst.spec.ranged) inst.rightArm.rotation.x = swing * 0.65;
      } else {
        inst.leftLeg.rotation.x = THREE.MathUtils.damp(inst.leftLeg.rotation.x, 0, 10, dt);
        inst.rightLeg.rotation.x = THREE.MathUtils.damp(inst.rightLeg.rotation.x, 0, 10, dt);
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
