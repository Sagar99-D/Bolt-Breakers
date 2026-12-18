import * as THREE from 'three';
import { stepGrenadePhysics } from './grenadePhysics';
import { GRENADE_SPEC, MapId, NetGrenadeState } from './types';

interface GrenadeMeshRig {
  group: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
  rotAxis: THREE.Vector3;
  spinSpeed: number;
}

export interface LocalGrenade {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuseRemaining: number;
  rig: GrenadeMeshRig;
}

interface NetGrenadeVisual {
  id: number;
  rig: GrenadeMeshRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuseRemaining: number;
}

export class GrenadeManager {
  private scene: THREE.Scene;
  private localGrenades: LocalGrenade[] = [];
  private netGrenades = new Map<number, NetGrenadeVisual>();
  private nextLocalId = 1;

  private bodyGeo: THREE.SphereGeometry;
  private ribGeo: THREE.TorusGeometry;
  private collarGeo: THREE.CylinderGeometry;
  private leverGeo: THREE.BoxGeometry;
  private ringGeo: THREE.TorusGeometry;
  private ledGeo: THREE.SphereGeometry;

  private bodyMat: THREE.MeshStandardMaterial;
  private trimMat: THREE.MeshStandardMaterial;
  private metalMat: THREE.MeshStandardMaterial;
  private brassMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Fragmentation tactical sphere/pineapple geometry
    this.bodyGeo = new THREE.SphereGeometry(0.115, 14, 12);
    this.bodyGeo.scale(0.92, 1.15, 0.92);
    this.ribGeo = new THREE.TorusGeometry(0.106, 0.011, 6, 14);
    this.ribGeo.rotateX(Math.PI / 2);

    this.collarGeo = new THREE.CylinderGeometry(0.038, 0.046, 0.065, 10);
    this.leverGeo = new THREE.BoxGeometry(0.022, 0.145, 0.035);
    this.ringGeo = new THREE.TorusGeometry(0.024, 0.005, 6, 12);
    this.ledGeo = new THREE.SphereGeometry(0.02, 8, 8);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b4933,
      roughness: 0.56,
      metalness: 0.48,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x1e242b,
      roughness: 0.42,
      metalness: 0.78,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.3,
      metalness: 0.88,
    });
    this.brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.28,
      metalness: 0.9,
    });
  }

  private createRig(): GrenadeMeshRig {
    const group = new THREE.Group();

    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.castShadow = true;
    group.add(body);

    // Fragmentation band grooves
    const ribUpper = new THREE.Mesh(this.ribGeo, this.trimMat);
    ribUpper.position.y = 0.032;
    group.add(ribUpper);

    const ribLower = new THREE.Mesh(this.ribGeo, this.trimMat);
    ribLower.position.y = -0.032;
    group.add(ribLower);

    // Fuze collar & striker head
    const collar = new THREE.Mesh(this.collarGeo, this.metalMat);
    collar.position.y = 0.14;
    group.add(collar);

    // Safety lever spoon
    const lever = new THREE.Mesh(this.leverGeo, this.trimMat);
    lever.position.set(0.068, 0.075, 0);
    lever.rotation.z = -0.22;
    group.add(lever);

    // Pull ring collar
    const ring = new THREE.Mesh(this.ringGeo, this.brassMat);
    ring.position.set(-0.048, 0.155, 0);
    ring.rotation.y = Math.PI / 3;
    group.add(ring);

    // Blinking arming beacon LED
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const led = new THREE.Mesh(this.ledGeo, ledMat);
    led.position.set(0, 0.178, 0);
    group.add(led);

    const rotAxis = new THREE.Vector3(
      Math.random() - 0.5,
      Math.random() - 0.5,
      Math.random() - 0.5
    );
    if (rotAxis.lengthSq() < 0.01) rotAxis.set(1, 0.3, 0.2);
    rotAxis.normalize();

    return {
      group,
      ledMat,
      rotAxis,
      spinSpeed: 8 + Math.random() * 6,
    };
  }

  private updateLedAndSpin(rig: GrenadeMeshRig, fuseRemaining: number, speedSq: number, dt: number): void {
    const progress = 1 - Math.max(0, Math.min(1, fuseRemaining / GRENADE_SPEC.fuseTime));
    const blinkHz = 4 + progress * 18;
    const on = Math.sin(progress * blinkHz * Math.PI * 2) > 0;
    rig.ledMat.color.setHex(on ? 0xff3b30 : 0xfbbf24);
    rig.ledMat.opacity = on ? 1 : 0.35;

    if (speedSq > 0.25) {
      rig.group.rotateOnAxis(rig.rotAxis, rig.spinSpeed * dt);
    }
  }

  public spawnLocal(
    ox: number,
    oy: number,
    oz: number,
    vx: number,
    vy: number,
    vz: number
  ): void {
    const rig = this.createRig();
    rig.group.position.set(ox, oy, oz);
    this.scene.add(rig.group);

    this.localGrenades.push({
      id: this.nextLocalId++,
      x: ox,
      y: oy,
      z: oz,
      vx,
      vy,
      vz,
      fuseRemaining: GRENADE_SPEC.fuseTime,
      rig,
    });
  }

  public updateLocal(
    dt: number,
    onBounce: (pos: THREE.Vector3, intensity: number) => void,
    onDetonate: (pos: THREE.Vector3) => void,
    mapId: MapId = 'foundry'
  ): void {
    for (let i = this.localGrenades.length - 1; i >= 0; i--) {
      const g = this.localGrenades[i];
      const bounceIntensity = stepGrenadePhysics(g, dt, mapId);
      if (bounceIntensity > 0) {
        onBounce(new THREE.Vector3(g.x, g.y, g.z), bounceIntensity);
      }

      g.fuseRemaining -= dt;
      g.rig.group.position.set(g.x, g.y, g.z);
      const speedSq = g.vx * g.vx + g.vy * g.vy + g.vz * g.vz;
      this.updateLedAndSpin(g.rig, g.fuseRemaining, speedSq, dt);

      if (g.fuseRemaining <= 0) {
        const pos = new THREE.Vector3(g.x, g.y, g.z);
        this.scene.remove(g.rig.group);
        g.rig.ledMat.dispose();
        this.localGrenades.splice(i, 1);
        onDetonate(pos);
      }
    }
  }

  public syncFromServer(netList: NetGrenadeState[], dt: number): void {
    const seen = new Set<number>();

    for (const ng of netList) {
      seen.add(ng.id);
      let vis = this.netGrenades.get(ng.id);
      if (!vis) {
        const rig = this.createRig();
        rig.group.position.set(ng.x, ng.y, ng.z);
        this.scene.add(rig.group);
        vis = {
          id: ng.id,
          rig,
          pos: new THREE.Vector3(ng.x, ng.y, ng.z),
          vel: new THREE.Vector3(ng.vx, ng.vy, ng.vz),
          fuseRemaining: ng.fuseRemaining,
        };
        this.netGrenades.set(ng.id, vis);
      } else {
        vis.pos.lerp(new THREE.Vector3(ng.x, ng.y, ng.z), 0.55);
        vis.vel.set(ng.vx, ng.vy, ng.vz);
        vis.fuseRemaining = ng.fuseRemaining;
      }

      // Predict slightly between 20Hz ticks
      vis.pos.addScaledVector(vis.vel, Math.min(dt, 0.04) * 0.45);
      vis.rig.group.position.copy(vis.pos);
      this.updateLedAndSpin(vis.rig, vis.fuseRemaining, vis.vel.lengthSq(), dt);
    }

    for (const [id, vis] of this.netGrenades.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(vis.rig.group);
        vis.rig.ledMat.dispose();
        this.netGrenades.delete(id);
      }
    }
  }

  public clearAll(): void {
    for (const g of this.localGrenades) {
      this.scene.remove(g.rig.group);
      g.rig.ledMat.dispose();
    }
    this.localGrenades = [];

    for (const vis of this.netGrenades.values()) {
      this.scene.remove(vis.rig.group);
      vis.rig.ledMat.dispose();
    }
    this.netGrenades.clear();
  }

  public dispose(): void {
    this.clearAll();
    this.bodyGeo.dispose();
    this.ribGeo.dispose();
    this.collarGeo.dispose();
    this.leverGeo.dispose();
    this.ringGeo.dispose();
    this.ledGeo.dispose();
    this.bodyMat.dispose();
    this.trimMat.dispose();
    this.metalMat.dispose();
    this.brassMat.dispose();
  }
}
