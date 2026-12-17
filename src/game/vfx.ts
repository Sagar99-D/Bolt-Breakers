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
}

export interface EnemyProjectile {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  damage: number;
  life: number;
}

export class VfxManager {
  private scene: THREE.Scene;
  private tracers: Tracer[] = [];
  private sparks: Spark[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];

  private tracerGeo: THREE.CylinderGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private projGeo: THREE.SphereGeometry;
  private sparkMatHit: THREE.MeshBasicMaterial;
  private sparkMatKill: THREE.MeshBasicMaterial;
  private projMatNormal: THREE.MeshBasicMaterial;
  private projMatHeavy: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.projGeo = new THREE.SphereGeometry(0.14, 8, 8);

    this.sparkMatHit = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    this.sparkMatKill = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
    this.projMatNormal = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.projMatHeavy = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.lerpVectors(start, end, 0.5);
    mesh.scale.set(1, 1, dist);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, mat, life: 0.075, maxLife: 0.075 });
  }

  public spawnImpactSparks(pos: THREE.Vector3, count: number, isKill = false): void {
    const mat = isKill ? this.sparkMatKill : this.sparkMatHit;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      const scale = isKill ? 1.8 : 1.0;
      mesh.scale.setScalar(scale);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (isKill ? 11 : 6.5),
        Math.random() * (isKill ? 8 : 4.5) + 1,
        (Math.random() - 0.5) * (isKill ? 11 : 6.5)
      );
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        life: isKill ? 0.45 : 0.24,
        maxLife: isKill ? 0.45 : 0.24,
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

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    arena: ArenaData,
    onPlayerHit: (damage: number) => void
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
        t.mat.opacity = (t.life / t.maxLife) * 0.9;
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
        s.mesh.scale.setScalar(Math.max(0.05, s.life / s.maxLife));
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
        const py = p.mesh.position.y - (playerPos.y + 1.0);
        if (px * px + pz * pz < 0.55 * 0.55 && Math.abs(py) < 0.95) {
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
  }

  public clearAll(): void {
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      t.mat.dispose();
    }
    this.tracers = [];
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.sparks = [];
    for (const p of this.enemyProjectiles) this.scene.remove(p.mesh);
    this.enemyProjectiles = [];
  }

  public dispose(): void {
    this.clearAll();
    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.projGeo.dispose();
    this.sparkMatHit.dispose();
    this.sparkMatKill.dispose();
    this.projMatNormal.dispose();
    this.projMatHeavy.dispose();
  }
}
