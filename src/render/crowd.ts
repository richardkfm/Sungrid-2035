// Draws many copies of each model with one call per model. The lists are filled anew every frame with what the camera can see.
import * as THREE from 'three';
import type { Assets, Model } from './assets.ts';
import { RESTING, type Pose } from './rig.ts';

/** Team (0 none, 1, 2), lights on (0..1), damage (0..1), construction height in metres. */
export type Info = [team: number, lit: number, hurt: number, height: number];
export const PLAIN: Info = [0, 1, 0, 1000];

interface Batch {
  model: Model;
  mesh: THREE.InstancedMesh;
  info: THREE.InstancedBufferAttribute;
  /** Only for models with moving parts. */
  pose: THREE.InstancedBufferAttribute | undefined;
  room: number;
  count: number;
}

export class Crowd {
  readonly group = new THREE.Group();
  private readonly batches = new Map<string, Batch>();
  private readonly assets: Assets;
  private readonly material: THREE.Material;
  private readonly depth: THREE.Material;
  private readonly frustum = new THREE.Frustum();
  private readonly ball = new THREE.Sphere();
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly at = new THREE.Vector3();
  private readonly size = new THREE.Vector3();

  constructor(assets: Assets, material: THREE.Material, depth: THREE.Material) {
    this.assets = assets;
    this.material = material;
    this.depth = depth;
  }

  begin(camera: THREE.Camera): void {
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const b of this.batches.values()) b.count = 0;
  }

  model(name: string): Model {
    const model = this.assets.models.get(this.assets.looks.get(name) ?? name);
    if (!model) throw new Error(`There is no model called ${name}`);
    return model;
  }

  /** Whether anything within the radius may be in the picture, or throw a shadow into it. */
  inView(x: number, y: number, z: number, radius: number): boolean {
    this.ball.center.set(x, y, z);
    this.ball.radius = radius;
    return this.frustum.intersectsSphere(this.ball);
  }

  add(name: string, x: number, y: number, z: number, turn: number, info: Info, scale = 1, pitch = 0, roll = 0, pose: Pose = RESTING): void {
    const model = this.model(name);
    if (!this.inView(x, y, z, (model.radius + 4) * scale)) return;
    this.angles.set(pitch, turn, roll);
    this.matrix.compose(this.at.set(x, y, z), this.turn.setFromEuler(this.angles), this.size.setScalar(scale));
    const batch = this.batch(this.assets.looks.get(name) ?? name, model);
    if (batch.count === batch.room) this.grow(batch);
    batch.mesh.setMatrixAt(batch.count, this.matrix);
    batch.info.setXYZW(batch.count, info[0], info[1], info[2], info[3]);
    batch.pose?.setXYZW(batch.count, pose[0], pose[1], pose[2], pose[3]);
    batch.count++;
  }

  end(): void {
    for (const b of this.batches.values()) {
      b.mesh.count = b.count;
      b.mesh.visible = b.count > 0;
      if (b.count === 0) continue;
      for (const a of [b.mesh.instanceMatrix, b.info, b.pose]) {
        if (!a) continue;
        a.clearUpdateRanges();
        a.addUpdateRange(0, b.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  private batch(name: string, model: Model): Batch {
    let batch = this.batches.get(name);
    if (!batch) {
      batch = this.make(model, 16);
      this.batches.set(name, batch);
    }
    return batch;
  }

  private make(model: Model, room: number): Batch {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(model.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(model.geometry.index);
    const info = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iInfo', info);
    const pose = model.geometry.hasAttribute('aMotion') ? new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage) : undefined;
    if (pose) geometry.setAttribute('iPose', pose);
    const mesh = new THREE.InstancedMesh(geometry, this.material, room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = this.depth;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return { model, mesh, info, pose, room, count: 0 };
  }

  private grow(batch: Batch): void {
    const bigger = this.make(batch.model, batch.room * 2);
    (bigger.mesh.instanceMatrix.array as Float32Array).set(batch.mesh.instanceMatrix.array);
    (bigger.info.array as Float32Array).set(batch.info.array);
    if (batch.pose) (bigger.pose!.array as Float32Array).set(batch.pose.array);
    this.group.remove(batch.mesh);
    batch.mesh.geometry.deleteAttribute('iInfo');
    batch.mesh.geometry.deleteAttribute('iPose');
    batch.mesh.dispose();
    Object.assign(batch, { mesh: bigger.mesh, info: bigger.info, pose: bigger.pose, room: bigger.room });
  }
}
