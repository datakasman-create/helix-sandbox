import * as THREE from 'three';

const MIN = 0.5, MAX = 45, FIRST_PERSON = 1.5;

// Third-person orbit camera with zoom to first person and shift-lock.
export class OrbitCamera {
  constructor(camera, canvas, level) {
    this.camera = camera;
    this.canvas = canvas;
    this.level = level;
    this.yaw = 0;
    this.pitch = 0.3;
    this.distance = 16;
    this.shiftLock = false;
    this.sensitivity = 1;
    this.dragging = false;
    this.mouse = new THREE.Vector2();
    this.target = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.onLockChange = () => {};

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) { this.dragging = true; canvas.setPointerCapture(e.pointerId); }
    });
    addEventListener('pointerup', (e) => { if (e.button === 2) this.dragging = false; });
    addEventListener('pointermove', (e) => {
      this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      if (this.dragging || this.locked) this.rotate(e.movementX, e.movementY);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const next = this.distance * Math.exp(Math.sign(e.deltaY) * 0.18);
      this.distance = THREE.MathUtils.clamp(next, MIN, MAX);
      if (!this.firstPerson && !this.shiftLock && this.locked) document.exitPointerLock();
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked && this.shiftLock) { this.shiftLock = false; this.onLockChange(); }
    });
  }

  get locked() { return document.pointerLockElement === this.canvas; }

  get firstPerson() { return this.distance < FIRST_PERSON; }

  locksFacing() { return this.shiftLock || this.firstPerson; }

  requestLock() {
    const result = this.canvas.requestPointerLock();
    if (result && result.catch) result.catch(() => {});
  }

  toggleShiftLock() {
    this.shiftLock = !this.shiftLock;
    if (this.shiftLock) this.requestLock();
    else if (this.locked && !this.firstPerson) document.exitPointerLock();
    this.onLockChange();
  }

  rotate(dx, dy) {
    const k = 0.005 * this.sensitivity;
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.35, 1.45);
  }

  // Screen point that tools aim at.
  aim() {
    return this.locked ? new THREE.Vector2(0, 0) : this.mouse;
  }

  update(focus) {
    this.target.copy(focus);
    const cp = Math.cos(this.pitch);
    const back = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    if (this.firstPerson) {
      this.target.y += 1;
      this.camera.position.copy(this.target);
      this.camera.lookAt(this.target.sub(back));
      return;
    }
    if (this.shiftLock) {
      this.target.x += Math.cos(this.yaw) * 1.8;
      this.target.z -= Math.sin(this.yaw) * 1.8;
    }
    let distance = this.distance;
    this.ray.set(this.target, back);
    this.ray.far = distance;
    const hit = this.ray.intersectObjects(this.level.solids, false)
      .find((h) => h.object.visible && h.object.material.opacity !== 0);
    if (hit) distance = Math.max(1.6, hit.distance - 0.4);
    this.camera.position.copy(this.target).addScaledVector(back, distance);
    if (this.camera.position.y < 0.5) this.camera.position.y = 0.5;
    this.camera.lookAt(this.target);
  }
}
