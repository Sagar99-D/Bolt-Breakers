import * as THREE from 'three';
import { ArenaData } from './arena';

interface Tracer {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface Spark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface EnemyProjectile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  damage: number;
  life: number;
}

interface ExplosionBlast {
  fireball: THREE.Mesh;
  fireMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  life: number;
  maxLife: number;
}

export class VfxManager {
  private scene: THREE.Scene;
  private tracers: Tracer[] = [];
  private sparks: Spark[] = [];
  private puffs: SmokePuff[] = [];
  private shells: ShellCasing[] = [];
  private blasts: ExplosionBlast[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];

  private tracerGeo: THREE.CylinderGeometry;
  private sparkGeo: THREE.OctahedronGeometry;
  private puffGeo: THREE.IcosahedronGeometry;
  private shellGeo: THREE.CylinderGeometry;
  private projGeo: THREE.SphereGeometry;
  private fireballGeo: THREE.IcosahedronGeometry;
  private ringGeo: THREE.RingGeometry;
  private sparkMatHit: THREE.MeshBasicMaterial;
  private sparkMatKill: THREE.MeshBasicMaterial;
  private shellMat: THREE.MeshStandardMaterial;
  private projMatNormal: THREE.MeshBasicMaterial;
  private projMatHeavy: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    // Tapered glowing bullet tracer bolt
    this.tracerGeo = new THREE.CylinderGeometry(0.005, 0.014, 1, 6);
    this.tracerGeo.rotateX(Math.PI / 2);

    this.sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
    this.puffGeo = new THREE.IcosahedronGeometry(0.14, 1);
    this.shellGeo = new THREE.CylinderGeometry(0.007, 0.0075, 0.028, 8);
    this.projGeo = new THREE.SphereGeometry(0.13, 10, 10);
    this.fireballGeo = new THREE.IcosahedronGeometry(1, 2);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.sparkMatHit = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.sparkMatKill = new THREE.MeshBasicMaterial({ color: 0xff6b2b });
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.25,
      metalness: 0.92,
    });
    this.projMatNormal = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.projMatHeavy = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.lerpVectors(start, end, 0.5);
    mesh.scale.set(1, 1, dist);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, mat, life: 0.075, maxLife: 0.075 });
  }

  public spawnShellCasing(origin: THREE.Vector3, rightDir: THREE.Vector3, upDir: THREE.Vector3): void {
    if (this.shells.length > 28) {
      const oldest = this.shells.shift()!;
      this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position.copy(origin);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    const vel = new THREE.Vector3()
      .addScaledVector(rightDir, 2.2 + Math.random() * 1.1)
      .addScaledVector(upDir, 1.4 + Math.random() * 0.8);
    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 28,
      (Math.random() - 0.5) * 28,
      (Math.random() - 0.5) * 28
    );
    this.scene.add(mesh);
    this.shells.push({ mesh, vel, rotVel, life: 0.55 });
  }

  public spawnImpactSparks(pos: THREE.Vector3, count: number, isKill = false): void {
    const mat = isKill ? this.sparkMatKill : this.sparkMatHit;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      const scale = isKill ? 1.85 : 1.0;
      mesh.scale.setScalar(scale);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (isKill ? 11.5 : 6.8),
        Math.random() * (isKill ? 8.2 : 4.6) + 1,
        (Math.random() - 0.5) * (isKill ? 11.5 : 6.8)
      );
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        life: isKill ? 0.45 : 0.24,
        maxLife: isKill ? 0.45 : 0.24,
        baseScale: scale,
      });
    }

    // Brief tactical dust / muzzle impact puff
    if (this.puffs.length < 36) {
      const puffMat = new THREE.MeshBasicMaterial({
        color: isKill ? 0x3f4654 : 0x94a3b8,
        transparent: true,
        opacity: isKill ? 0.36 : 0.24,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(this.puffGeo, puffMat);
      puff.position.copy(pos);
      const startScale = isKill ? 1.6 : 0.65;
      puff.scale.setScalar(startScale);
      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        mat: puffMat,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8),
        life: isKill ? 0.55 : 0.3,
        maxLife: isKill ? 0.55 : 0.3,
        startScale,
      });
    }
  }

  public spawnEnemyProjectile(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    speed: number,
    damage: number,
    isHeavy: boolean
  ): void {
    const dir = new THREE.Vector3().subVectors(target, origin).normalize();
    const mesh = new THREE.Mesh(
      this.projGeo,
      isHeavy ? this.projMatHeavy : this.projMatNormal
    );
    mesh.position.copy(origin);
    if (isHeavy) mesh.scale.setScalar(1.45);
    this.scene.add(mesh);
    this.enemyProjectiles.push({
      mesh,
      vel: dir.multiplyScalar(speed),
      damage,
      life: 3.2,
    });
  }

  public spawnExplosion(pos: THREE.Vector3): void {
    // Core fireball sphere
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xff9f2e,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const fireball = new THREE.Mesh(this.fireballGeo, fireMat);
    fireball.position.copy(pos);
    fireball.scale.setScalar(0.35);
    this.scene.add(fireball);

    // Expanding ground shockwave ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(pos.x, Math.max(0.08, pos.y + 0.04), pos.z);
    ring.scale.setScalar(0.5);
    this.scene.add(ring);

    const light = new THREE.PointLight(0xff8c2b, 16, 20);
    light.position.set(pos.x, pos.y + 0.6, pos.z);
    this.scene.add(light);

    this.blasts.push({
      fireball,
      fireMat,
      ring,
      ringMat,
      light,
      life: 0.44,
      maxLife: 0.44,
    });

    // High-velocity shrapnel sparks & rising dark blast smoke
    this.spawnImpactSparks(pos, 22, true);
    for (let i = 0; i < 4; i++) {
      const smokeMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x262930 : 0x475569,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(this.puffGeo, smokeMat);
      puff.position.set(
        pos.x + (Math.random() - 0.5) * 1.1,
        pos.y + 0.25 + Math.random() * 0.5,
        pos.z + (Math.random() - 0.5) * 1.1
      );
      const startScale = 2.4 + Math.random() * 1.2;
      puff.scale.setScalar(startScale);
      this.scene.add(puff);
      this.puffs.push({
        mesh: puff,
        mat: smokeMat,
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, 2.1 + Math.random() * 1.6, (Math.random() - 0.5) * 2.2),
        life: 0.85,
        maxLife: 0.85,
        startScale,
      });
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    arena: ArenaData,
    onPlayerHit: (damage: number) => void,
    playerHeight = 1.75
  ): void {
    // Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mat.opacity = (t.life / t.maxLife) * 0.95;
      }
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      } else {
        s.vel.y -= 16 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += dt * 10;
        s.mesh.rotation.y += dt * 8;
        s.mesh.scale.setScalar(Math.max(0.05, (s.life / s.maxLife) * s.baseScale));
      }
    }

    // Impact dust puffs
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const pf = this.puffs[i];
      pf.life -= dt;
      if (pf.life <= 0) {
        this.scene.remove(pf.mesh);
        pf.mat.dispose();
        this.puffs.splice(i, 1);
      } else {
        const progress = 1 - pf.life / pf.maxLife;
        pf.mesh.position.addScaledVector(pf.vel, dt);
        pf.mesh.scale.setScalar(pf.startScale * (1 + progress * 2.2));
        pf.mat.opacity = (1 - progress) * 0.28;
      }
    }

    // Brass shell casings
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.scene.remove(sh.mesh);
        this.shells.splice(i, 1);
      } else {
        sh.vel.y -= 14 * dt;
        sh.mesh.position.addScaledVector(sh.vel, dt);
        sh.mesh.rotation.x += sh.rotVel.x * dt;
        sh.mesh.rotation.y += sh.rotVel.y * dt;
        sh.mesh.rotation.z += sh.rotVel.z * dt;
      }
    }

    // Enemy projectiles
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      let remove = p.life <= 0;

      // Player sphere/capsule hit check
      if (!remove) {
        const px = p.mesh.position.x - playerPos.x;
        const pz = p.mesh.position.z - playerPos.z;
        const py = p.mesh.position.y - (playerPos.y + playerHeight * 0.57);
        const halfH = playerHeight * 0.54;
        if (px * px + pz * pz < 0.55 * 0.55 && Math.abs(py) < halfH) {
          onPlayerHit(p.damage);
          this.spawnImpactSparks(p.mesh.position, 4, false);
          remove = true;
        }
      }

      // Arena box collision
      if (!remove) {
        const pos = p.mesh.position;
        if (pos.y <= 0.05) remove = true;
        for (const box of arena.boxes) {
          if (
            pos.x > box.minX &&
            pos.x < box.maxX &&
            pos.y > box.minY &&
            pos.y < box.maxY &&
            pos.z > box.minZ &&
            pos.z < box.maxZ
          ) {
            this.spawnImpactSparks(pos, 3, false);
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }
    // Explosion blasts
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.fireball);
        this.scene.remove(b.ring);
        this.scene.remove(b.light);
        b.fireMat.dispose();
        b.ringMat.dispose();
        this.blasts.splice(i, 1);
      } else {
        const t = 1 - b.life / b.maxLife;
        const fireScale = 0.4 + Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 2.8;
        b.fireball.scale.setScalar(fireScale);
        b.fireMat.opacity = Math.max(0, (1 - t) * 0.92);
        b.fireMat.color.setHex(t < 0.25 ? 0xfff3b0 : t < 0.6 ? 0xff8c2b : 0xd9480f);

        b.ring.scale.setScalar(0.5 + t * 6.5);
        b.ringMat.opacity = Math.max(0, (1 - t) * 0.78);
        b.light.intensity = Math.max(0, (1 - t) * 16);
      }
    }
  }

  public clearAll(): void {
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      t.mat.dispose();
    }
    this.tracers = [];
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.sparks = [];
    for (const pf of this.puffs) {
      this.scene.remove(pf.mesh);
      pf.mat.dispose();
    }
    this.puffs = [];
    for (const sh of this.shells) this.scene.remove(sh.mesh);
    this.shells = [];
    for (const p of this.enemyProjectiles) this.scene.remove(p.mesh);
    this.enemyProjectiles = [];
    for (const b of this.blasts) {
      this.scene.remove(b.fireball);
      this.scene.remove(b.ring);
      this.scene.remove(b.light);
      b.fireMat.dispose();
      b.ringMat.dispose();
    }
    this.blasts = [];
  }

  public dispose(): void {
    this.clearAll();
    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.puffGeo.dispose();
    this.shellGeo.dispose();
    this.projGeo.dispose();
    this.fireballGeo.dispose();
    this.ringGeo.dispose();
    this.sparkMatHit.dispose();
    this.sparkMatKill.dispose();
    this.shellMat.dispose();
    this.projMatNormal.dispose();
    this.projMatHeavy.dispose();
  }
}
