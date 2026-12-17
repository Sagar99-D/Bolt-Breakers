import * as THREE from 'three';
import { NetPickupState } from './types';

export type PickupKind = 'health' | 'armor' | 'ammo';

interface PickupEntity {
  netId?: number;
  kind: PickupKind;
  group: THREE.Group;
  core: THREE.Object3D;
  ttl: number;
}

export class PickupManager {
  private pickups: PickupEntity[] = [];
  private scene: THREE.Scene;
  private geometries: THREE.BufferGeometry[] = [];
  private materials: Record<PickupKind, THREE.MeshStandardMaterial>;
  private ringMaterials: Record<PickupKind, THREE.MeshBasicMaterial>;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.materials = {
      health: new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x059669,
        emissiveIntensity: 1.2,
        roughness: 0.3,
        metalness: 0.3,
      }),
      armor: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.2,
        roughness: 0.25,
        metalness: 0.7,
      }),
      ammo: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 1.0,
        roughness: 0.35,
        metalness: 0.55,
      }),
    };

    this.ringMaterials = {
      health: new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      armor: new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      ammo: new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    };
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  public spawn(kind: PickupKind, pos: THREE.Vector3, netId?: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    // Ground glow ring
    const ring = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.42, 0.56, 24)),
      this.ringMaterials[kind]
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);

    const core = new THREE.Group();
    core.position.y = 0.65;

    const mat = this.materials[kind];
    if (kind === 'health') {
      const hBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.44, 0.16, 0.16)), mat);
      const vBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.44, 0.16)), mat);
      core.add(hBar, vBar);
    } else if (kind === 'armor') {
      const shield = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.28, 0)), mat);
      shield.scale.set(1, 1.2, 0.65);
      core.add(shield);
    } else {
      const crate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.24)), mat);
      const cap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.4, 0.07, 0.28)), mat);
      cap.position.y = 0.14;
      core.add(crate, cap);
    }

    group.add(core);
    this.scene.add(group);
    this.pickups.push({ netId, kind, group, core, ttl: 26 });
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onCollect: (kind: PickupKind) => boolean
  ): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.scene.remove(p.group);
        this.pickups.splice(i, 1);
        continue;
      }

      p.core.rotation.y += dt * 2.2;
      p.core.position.y = 0.62 + Math.sin(elapsed * 3.5 + i) * 0.1;

      const dx = p.group.position.x - playerPos.x;
      const dz = p.group.position.z - playerPos.z;
      const dy = Math.abs(p.group.position.y - playerPos.y);
      if (dx * dx + dz * dz < 1.85 * 1.85 && dy < 2.1) {
        if (onCollect(p.kind)) {
          this.scene.remove(p.group);
          this.pickups.splice(i, 1);
        }
      }
    }
  }

  public syncFromServer(netPickups: NetPickupState[], dt: number, elapsed: number): void {
    const seen = new Set<number>();
    for (const np of netPickups) {
      seen.add(np.id);
      let existing = this.pickups.find((p) => p.netId === np.id);
      if (!existing) {
        this.spawn(np.kind, new THREE.Vector3(np.x, np.y, np.z), np.id);
        existing = this.pickups[this.pickups.length - 1];
      }
      existing.core.rotation.y += dt * 2.2;
      existing.core.position.y = 0.62 + Math.sin(elapsed * 3.5 + np.id) * 0.1;
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.netId !== undefined && !seen.has(p.netId)) {
        this.scene.remove(p.group);
        this.pickups.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    for (const p of this.pickups) {
      this.scene.remove(p.group);
    }
    this.pickups = [];
  }

  public dispose(): void {
    this.clearAll();
    this.geometries.forEach((g) => g.dispose());
    Object.values(this.materials).forEach((m) => m.dispose());
    Object.values(this.ringMaterials).forEach((m) => m.dispose());
  }
}
