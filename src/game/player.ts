import * as THREE from 'three';
import { ArenaData, SolidRamp } from './arena';
import { raycastSolidBoxes } from './arenaLayout';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

export interface PlayerInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  moveForward?: number; // Analog -1..+1 (+1 forward)
  moveRight?: number; // Analog -1..+1 (+1 right)
  sprint: boolean;
  jumpPressed: boolean;
  crouch: boolean;
  lean: number; // -1 left, 0 center, +1 right
}

export class PlayerController {
  public position = new THREE.Vector3(0, 0, 12); // Feet position
  public velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;

  public readonly radius = 0.45;
  public readonly standHeight = 1.75;
  public readonly standEyeOffset = 1.6;
  public readonly crouchHeight = 1.12;
  public readonly crouchEyeOffset = 0.98;
  public height = 1.75;
  public eyeOffset = 1.6;

  public isGrounded = false;
  public isMoving = false;
  public isSprinting = false;
  public isCrouching = false;
  public leanAmount = 0;
  public safeLeanOffset = 0;

  // Game-feel timers (coyote time + jump buffer)
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkBobPhase = 0;
  private bobVertical = 0;
  private bobHorizontal = 0;
  private landImpulse = 0;

  // Recoil & camera shake
  public recoilPitch = 0;
  public recoilYaw = 0;
  private shakeIntensity = 0;
  private shakeTime = 0;

  private readonly gravity = 24.0;
  private readonly jumpSpeed = 8.8;
  private readonly baseWalkSpeed = 7.4;
  private readonly sprintMult = 1.42;

  public reset(spawn?: { x: number; y: number; z: number }): void {
    this.position.set(spawn?.x ?? 0, spawn?.y ?? 0, spawn?.z ?? 13.5);
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.height = this.standHeight;
    this.eyeOffset = this.standEyeOffset;
    this.isGrounded = true;
    this.isCrouching = false;
    this.leanAmount = 0;
    this.safeLeanOffset = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.shakeIntensity = 0;
    this.landImpulse = 0;
  }

  private canStandUp(arena: ArenaData): boolean {
    const r = this.radius * 0.92;
    const topStand = this.position.y + this.standHeight;
    for (const box of arena.boxes) {
      if (
        this.position.x + r > box.minX &&
        this.position.x - r < box.maxX &&
        this.position.z + r > box.minZ &&
        this.position.z - r < box.maxZ
      ) {
        if (box.minY >= this.position.y + this.crouchHeight - 0.1 && box.minY < topStand) {
          return false;
        }
      }
    }
    return true;
  }

  public addLookDelta(dx: number, dy: number, sensitivity: number, fovScale: number): void {
    const scale = 0.0021 * sensitivity * fovScale;
    this.yaw -= dx * scale;
    this.pitch -= dy * scale;
    const maxPitch = Math.PI / 2 - 0.04;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -maxPitch, maxPitch);
  }

  public addRecoil(pitchKick: number, yawKick: number): void {
    this.recoilPitch += pitchKick;
    this.recoilYaw += yawKick;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.45, this.shakeIntensity + amount);
  }

  private getRampSurfaceY(x: number, z: number, ramp: SolidRamp): number | null {
    if (x < ramp.minX || x > ramp.maxX || z < ramp.minZ || z > ramp.maxZ) {
      return null;
    }
    let t = 0;
    if (ramp.climbDir === '+x') {
      t = (x - ramp.minX) / (ramp.maxX - ramp.minX);
    } else if (ramp.climbDir === '-x') {
      t = (ramp.maxX - x) / (ramp.maxX - ramp.minX);
    } else if (ramp.climbDir === '+z') {
      t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
    } else {
      t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
    }
    t = THREE.MathUtils.clamp(t, 0, 1);
    return ramp.baseY + t * (ramp.topY - ramp.baseY);
  }

  private getFloorHeightAt(x: number, z: number, currentFootY: number, arena: ArenaData): number {
    let bestY = 0;

    // Check ramps
    for (const ramp of arena.ramps) {
      const rY = this.getRampSurfaceY(x, z, ramp);
      if (rY !== null && rY <= currentFootY + 0.65 && rY > bestY) {
        bestY = rY;
      }
    }

    // Check solid box tops (player footprint overlap)
    const r = this.radius * 0.88;
    for (const box of arena.boxes) {
      if (
        x + r > box.minX &&
        x - r < box.maxX &&
        z + r > box.minZ &&
        z - r < box.maxZ
      ) {
        if (box.maxY <= currentFootY + 0.45 && box.maxY > bestY) {
          bestY = box.maxY;
        }
      }
    }

    return bestY;
  }

  public update(
    dt: number,
    input: PlayerInputState,
    arena: ArenaData,
    weaponSpeedMult: number,
    isAiming: boolean
  ): { bobX: number; bobY: number } {
    const wasGrounded = this.isGrounded;

    // Jump buffer & coyote time
    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.12;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.isGrounded) {
      this.coyoteTimer = 0.11;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const wantsCrouch = input.crouch || !this.canStandUp(arena);
    this.isCrouching = wantsCrouch;
    const targetHeight = wantsCrouch ? this.crouchHeight : this.standHeight;
    const targetEye = wantsCrouch ? this.crouchEyeOffset : this.standEyeOffset;
    this.height = THREE.MathUtils.damp(this.height, targetHeight, 15, dt);
    this.eyeOffset = THREE.MathUtils.damp(this.eyeOffset, targetEye, 15, dt);

    // Smooth left/right peek (-1..+1)
    const targetLean = THREE.MathUtils.clamp(input.lean, -1, 1);
    this.leanAmount = THREE.MathUtils.damp(this.leanAmount, targetLean, 14, dt);
    if (Math.abs(this.leanAmount) < 0.004 && targetLean === 0) {
      this.leanAmount = 0;
    }

    // Compute horizontal wish direction from yaw (digital WASD + analog joystick)
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let fwdAxis = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    let rightAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (input.moveForward !== undefined) fwdAxis += input.moveForward;
    if (input.moveRight !== undefined) rightAxis += input.moveRight;

    _moveDir.set(0, 0, 0);
    _moveDir.addScaledVector(_forward, fwdAxis);
    _moveDir.addScaledVector(_right, rightAxis);

    const rawMag = _moveDir.length();
    const hasMoveInput = rawMag > 0.04;
    const analogScale = hasMoveInput ? Math.min(1, rawMag) : 0;
    if (hasMoveInput) _moveDir.divideScalar(rawMag);

    const movingForward = fwdAxis > 0.25;
    this.isSprinting =
      input.sprint && movingForward && !isAiming && !wantsCrouch && hasMoveInput;
    const adsMult = isAiming ? 0.72 : 1.0;
    const crouchMult = wantsCrouch ? 0.58 : 1.0;
    const targetSpeed =
      this.baseWalkSpeed *
      (this.isSprinting ? this.sprintMult : 1.0) *
      weaponSpeedMult *
      adsMult *
      crouchMult *
      analogScale;

    const accel = this.isGrounded ? 16.0 : 5.5;
    const targetVx = hasMoveInput ? _moveDir.x * targetSpeed : 0;
    const targetVz = hasMoveInput ? _moveDir.z * targetSpeed : 0;

    this.velocity.x = THREE.MathUtils.damp(this.velocity.x, targetVx, accel, dt);
    this.velocity.z = THREE.MathUtils.damp(this.velocity.z, targetVz, accel, dt);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.isMoving = horizSpeed > 0.45 && this.isGrounded;

    // Jump execution
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.velocity.y = this.jumpSpeed;
      this.isGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    // Gravity
    this.velocity.y -= this.gravity * dt;

    // Separate X and Z axis movement with step-up / wall sliding
    const r = this.radius;
    const stepAllowance = 0.42;

    // Move X
    this.position.x += this.velocity.x * dt;
    for (const box of arena.boxes) {
      if (
        this.position.y + this.height > box.minY + 0.05 &&
        this.position.y + stepAllowance < box.maxY &&
        this.position.z + r > box.minZ &&
        this.position.z - r < box.maxZ
      ) {
        if (this.position.x + r > box.minX && this.position.x - r < box.maxX) {
          const pushLeft = box.minX - r - this.position.x;
          const pushRight = box.maxX + r - this.position.x;
          if (Math.abs(pushLeft) < Math.abs(pushRight)) {
            this.position.x = box.minX - r;
          } else {
            this.position.x = box.maxX + r;
          }
          this.velocity.x = 0;
        }
      }
    }

    // Move Z
    this.position.z += this.velocity.z * dt;
    for (const box of arena.boxes) {
      if (
        this.position.y + this.height > box.minY + 0.05 &&
        this.position.y + stepAllowance < box.maxY &&
        this.position.x + r > box.minX &&
        this.position.x - r < box.maxX
      ) {
        if (this.position.z + r > box.minZ && this.position.z - r < box.maxZ) {
          const pushBack = box.minZ - r - this.position.z;
          const pushFront = box.maxZ + r - this.position.z;
          if (Math.abs(pushBack) < Math.abs(pushFront)) {
            this.position.z = box.minZ - r;
          } else {
            this.position.z = box.maxZ + r;
          }
          this.velocity.z = 0;
        }
      }
    }

    // Clamp to arena outer bounds
    const bound = arena.halfSize - r - 0.1;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -bound, bound);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -bound, bound);

    // Move Y & resolve floor/ramp/ceiling
    const prevY = this.position.y;
    this.position.y += this.velocity.y * dt;

    // Ceiling check
    if (this.velocity.y > 0) {
      for (const box of arena.boxes) {
        if (
          this.position.x + r > box.minX &&
          this.position.x - r < box.maxX &&
          this.position.z + r > box.minZ &&
          this.position.z - r < box.maxZ
        ) {
          if (prevY + this.height <= box.minY + 0.1 && this.position.y + this.height > box.minY) {
            this.position.y = box.minY - this.height;
            this.velocity.y = 0;
          }
        }
      }
    }

    const floorY = this.getFloorHeightAt(this.position.x, this.position.z, prevY, arena);

    if (this.position.y <= floorY) {
      if (!wasGrounded && this.velocity.y < -5.5) {
        this.landImpulse = Math.min(0.14, Math.abs(this.velocity.y) * 0.012);
      }
      this.position.y = floorY;
      this.velocity.y = 0;
      this.isGrounded = true;
    } else if (wasGrounded && this.velocity.y <= 0 && this.position.y - floorY < 0.35) {
      // Smoothly stick to downward ramp slopes
      this.position.y = floorY;
      this.velocity.y = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    // Prevent leaning camera into solid cover walls
    if (Math.abs(this.leanAmount) > 0.01) {
      const sign = Math.sign(this.leanAmount);
      const maxOffset = Math.abs(this.leanAmount) * 0.44;
      const rx = _right.x * sign;
      const rz = _right.z * sign;
      const wallDist = raycastSolidBoxes(
        this.position.x,
        this.position.y + this.eyeOffset,
        this.position.z,
        rx,
        0,
        rz,
        maxOffset + 0.22,
        arena.boxes
      );
      const clampedMag = Math.max(0, Math.min(maxOffset, wallDist - 0.18));
      this.safeLeanOffset = clampedMag * sign;
    } else {
      this.safeLeanOffset = 0;
    }

    // Head bob & landing impulse
    if (this.isMoving) {
      const freq = this.isSprinting ? 13.5 : wantsCrouch ? 6.8 : 9.2;
      const amp =
        (this.isSprinting ? 0.052 : 0.03) *
        (isAiming ? 0.3 : 1.0) *
        (wantsCrouch ? 0.45 : 1.0);
      this.walkBobPhase += dt * freq;
      this.bobVertical = Math.sin(this.walkBobPhase * 2) * amp;
      this.bobHorizontal = Math.cos(this.walkBobPhase) * amp * 0.65;
    } else {
      this.bobVertical = THREE.MathUtils.damp(this.bobVertical, 0, 12, dt);
      this.bobHorizontal = THREE.MathUtils.damp(this.bobHorizontal, 0, 12, dt);
    }

    this.landImpulse = THREE.MathUtils.damp(this.landImpulse, 0, 14, dt);

    // Recoil spring recovery
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 11, dt);

    // Camera trauma shake decay
    this.shakeTime += dt * 42;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);

    return {
      bobX: this.bobHorizontal,
      bobY: this.bobVertical - this.landImpulse,
    };
  }

  public applyToCamera(camera: THREE.PerspectiveCamera, bobX: number, bobY: number): void {
    const shakeX = Math.sin(this.shakeTime * 1.7) * this.shakeIntensity * 0.04;
    const shakeY = Math.cos(this.shakeTime * 2.3) * this.shakeIntensity * 0.04;
    const leanDrop = Math.abs(this.leanAmount) * 0.05;

    camera.position.set(
      this.position.x,
      this.position.y + this.eyeOffset + bobY - leanDrop,
      this.position.z
    );

    const euler = new THREE.Euler(
      THREE.MathUtils.clamp(this.pitch + this.recoilPitch + shakeY, -1.52, 1.52),
      this.yaw + this.recoilYaw + shakeX,
      -this.leanAmount * 0.13,
      'YXZ'
    );
    camera.quaternion.setFromEuler(euler);
    // Offset horizontal peek + walk bob in camera local right
    camera.translateX(this.safeLeanOffset + bobX);
  }
}
