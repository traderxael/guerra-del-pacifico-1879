// Constructor de mallas fusionadas con color por vértice (bajo coste de draw calls).

import * as THREE from 'three';

export interface XZ {
  x: number;
  z: number;
}

type ColorInput = THREE.ColorRepresentation;

export class PartsBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private tmpColor = new THREE.Color();
  private upVec = new THREE.Vector3(0, 1, 0);

  public get isEmpty(): boolean {
    return this.positions.length === 0;
  }

  private resolveColor(color: ColorInput): THREE.Color {
    return this.tmpColor.set(color);
  }

  private pushVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color): void {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.colors.push(c.r, c.g, c.b);
  }

  private pushTriangleN(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, col: THREE.Color): void {
    this.pushVertex(a.x, a.y, a.z, n.x, n.y, n.z, col);
    this.pushVertex(b.x, b.y, b.z, n.x, n.y, n.z, col);
    this.pushVertex(c.x, c.y, c.z, n.x, n.y, n.z, col);
  }

  /** Cuadrilátero con normal plana; el orden (a,b,c,d) debe ser antihorario visto desde fuera. */
  public addQuad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: ColorInput): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const col = this.resolveColor(color).clone();
    this.pushTriangleN(a, b, c, n, col);
    this.pushTriangleN(a, c, d, n, col);
  }

  public addTri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: ColorInput): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const col = this.resolveColor(color).clone();
    this.pushTriangleN(a, b, c, n, col);
  }

  private pushGeom(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, color: ColorInput): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(matrix);
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const col = this.resolveColor(color).clone();
    for (let i = 0; i < pos.count; i++) {
      this.pushVertex(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), col);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }

  private composeMatrix(x: number, y: number, z: number, rotY: number): THREE.Matrix4 {
    const q = new THREE.Quaternion().setFromAxisAngle(this.upVec, rotY);
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  }

  /** Caja centrada en (x,y,z). */
  public addBox(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY: number, color: ColorInput): void {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    this.pushGeom(geo, this.composeMatrix(x, y, z, rotY), color);
  }

  /** Caja con rotación Euler completa (orden YXZ: primero Z local, luego X, luego Y). */
  public addBoxEuler(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx: number,
    ry: number,
    rz: number,
    color: ColorInput
  ): void {
    const geo = new THREE.BoxGeometry(sx, sy, sz);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    this.pushGeom(geo, m, color);
  }

  /** Caja apoyada en baseY (más cómoda para edificios y muros). */
  public addBoxBase(x: number, baseY: number, z: number, sx: number, sy: number, sz: number, rotY: number, color: ColorInput): void {
    this.addBox(x, baseY + sy / 2, z, sx, sy, sz, rotY, color);
  }

  public addCylinder(
    x: number,
    baseY: number,
    z: number,
    rTop: number,
    rBottom: number,
    height: number,
    segments: number,
    color: ColorInput,
    rotY = 0
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
    this.pushGeom(geo, this.composeMatrix(x, baseY + height / 2, z, rotY), color);
  }

  /** Cilindro con centro (x,y,z) y rotación Euler YXZ (para cañones y ruedas). */
  public addCylinderEuler(
    x: number,
    y: number,
    z: number,
    rTop: number,
    rBottom: number,
    height: number,
    segments: number,
    color: ColorInput,
    rx: number,
    ry: number,
    rz: number
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, height, segments);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    this.pushGeom(geo, m, color);
  }

  public addCone(x: number, baseY: number, z: number, radius: number, height: number, segments: number, color: ColorInput, rotY = 0): void {
    const geo = new THREE.ConeGeometry(radius, height, segments);
    this.pushGeom(geo, this.composeMatrix(x, baseY + height / 2, z, rotY), color);
  }

  private rotYPoint(lx: number, ly: number, lz: number, x: number, y: number, z: number, rotY: number): THREE.Vector3 {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    return new THREE.Vector3(x + lx * c + lz * s, y + ly, z - lx * s + lz * c);
  }

  /** Tejado a dos aguas con cumbrera paralela al eje local Z. */
  public addGable(x: number, baseY: number, z: number, width: number, height: number, depth: number, rotY: number, color: ColorInput): void {
    const w = width / 2;
    const d = depth / 2;
    const P = (lx: number, ly: number, lz: number) => this.rotYPoint(lx, ly, lz, x, baseY, z, rotY);
    const A = P(-w, 0, -d);
    const B = P(w, 0, -d);
    const C = P(w, 0, d);
    const D = P(-w, 0, d);
    const E = P(0, height, -d);
    const F = P(0, height, d);
    const col = this.resolveColor(color).clone();
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
      const n = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p)).normalize();
      this.pushTriangleN(p, q, r, n, col);
    };
    // faldón izquierdo y derecho
    tri(A, D, F);
    tri(A, F, E);
    tri(B, E, F);
    tri(B, F, C);
    // hastiales
    tri(B, A, E);
    tri(D, C, F);
  }

  /** Pirámide de base rectangular (torres, techumbres). */
  public addPyramid(x: number, baseY: number, z: number, halfW: number, height: number, halfD: number, rotY: number, color: ColorInput): void {
    const P = (lx: number, ly: number, lz: number) => this.rotYPoint(lx, ly, lz, x, baseY, z, rotY);
    const A = P(-halfW, 0, -halfD);
    const B = P(halfW, 0, -halfD);
    const C = P(halfW, 0, halfD);
    const D = P(-halfW, 0, halfD);
    const Pk = P(0, height, 0);
    const col = this.resolveColor(color).clone();
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
      const n = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(r, p)).normalize();
      this.pushTriangleN(p, q, r, n, col);
    };
    tri(B, A, Pk);
    tri(C, B, Pk);
    tri(D, C, Pk);
    tri(A, D, Pk);
  }

  /** Cinta de terreno (caminos, vías, terraplenes) elevada offsetY sobre heightAt. */
  public addRibbon(points: readonly XZ[], width: number, offsetY: number, color: ColorInput, heightAt: (x: number, z: number) => number): void {
    if (points.length < 2) return;
    const col = this.resolveColor(color).clone();
    const left: THREE.Vector3[] = [];
    const right: THREE.Vector3[] = [];
    for (let i = 0; i < points.length; i++) {
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const px = -tz;
      const pz = tx;
      const p = points[i];
      const lx = p.x + (px * width) / 2;
      const lz = p.z + (pz * width) / 2;
      const rx = p.x - (px * width) / 2;
      const rz = p.z - (pz * width) / 2;
      left.push(new THREE.Vector3(lx, heightAt(lx, lz) + offsetY, lz));
      right.push(new THREE.Vector3(rx, heightAt(rx, rz) + offsetY, rz));
    }
    for (let i = 0; i < points.length - 1; i++) {
      const a = left[i];
      const b = left[i + 1];
      const c = right[i + 1];
      const d = right[i];
      this.pushTriangleN(a, b, c, this.upVec, col);
      this.pushTriangleN(a, c, d, this.upVec, col);
    }
  }

  /** Cuadrilátero horizontal a altura fija (franjas de espuma, cubiertas). */
  public addFlatQuad(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    x3: number,
    z3: number,
    x4: number,
    z4: number,
    y: number,
    color: ColorInput
  ): void {
    const col = this.resolveColor(color).clone();
    const a = new THREE.Vector3(x1, y, z1);
    const b = new THREE.Vector3(x2, y, z2);
    const c = new THREE.Vector3(x3, y, z3);
    const d = new THREE.Vector3(x4, y, z4);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    if (n.y < 0) {
      this.pushTriangleN(a, c, b, new THREE.Vector3(0, 1, 0), col);
      this.pushTriangleN(a, d, c, new THREE.Vector3(0, 1, 0), col);
    } else {
      this.pushTriangleN(a, b, c, new THREE.Vector3(0, 1, 0), col);
      this.pushTriangleN(a, c, d, new THREE.Vector3(0, 1, 0), col);
    }
  }

  public build(material: THREE.Material, castShadow = false, receiveShadow = true): THREE.Mesh | null {
    if (this.positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.positions), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.normals), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.colors), 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }
}
