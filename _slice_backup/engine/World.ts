import * as THREE from 'three'

/**
 * Altura del terreno (dunas suaves del desierto de Atacama).
 * Determinista y barata de evaluar: se usa para desplazar la malla Y para
 * que el jugador y la IA caminen sobre él.
 */
export function terrainHeight(x: number, z: number): number {
  return (
    Math.sin(x * 0.018) * Math.cos(z * 0.021) * 1.6 +
    Math.sin(x * 0.045 + 1.7) * Math.cos(z * 0.038 + 0.4) * 0.7 +
    Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.25
  )
}

/**
 * Mundo: terreno procedural, cielo, niebla desértica e iluminación.
 */
export class World {
  readonly scene: THREE.Scene
  readonly ground: THREE.Mesh
  readonly sun: THREE.DirectionalLight
  private rocks: THREE.Mesh[] = []

  constructor(scene: THREE.Scene) {
    this.scene = scene

    const skyColor = new THREE.Color(0xcfe0e8)
    scene.background = skyColor
    scene.fog = new THREE.Fog(skyColor, 60, 320)

    const hemi = new THREE.HemisphereLight(0xfff4e0, 0xb08d57, 0.9)
    scene.add(hemi)

    this.sun = new THREE.DirectionalLight(0xfff2d9, 2.2)
    this.sun.position.set(60, 80, 30)
    scene.add(this.sun)

    scene.add(new THREE.AmbientLight(0xffffff, 0.25))

    // Terreno
    const size = 400
    const segments = 160
    const geo = new THREE.PlaneGeometry(size, size, segments, segments)
    geo.rotateX(-Math.PI / 2)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      pos.setY(i, terrainHeight(x, z))
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      color: 0xd8b878,
      roughness: 1.0,
      metalness: 0.0,
    })
    this.ground = new THREE.Mesh(geo, mat)
    scene.add(this.ground)

    this.scatterRocks()
  }

  heightAt(x: number, z: number): number {
    return terrainHeight(x, z)
  }

  private scatterRocks(): void {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0)
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 1 })
    const count = 60
    for (let i = 0; i < count; i++) {
      const rock = new THREE.Mesh(rockGeo, rockMat)
      const angle = Math.random() * Math.PI * 2
      const dist = 18 + Math.random() * 160
      const x = Math.cos(angle) * dist
      const z = Math.sin(angle) * dist
      const s = 0.5 + Math.random() * 2.2
      rock.scale.set(s, s * (0.6 + Math.random() * 0.6), s)
      rock.position.set(x, terrainHeight(x, z) + s * 0.2, z)
      rock.rotation.set(Math.random(), Math.random() * Math.PI, Math.random())
      this.scene.add(rock)
      this.rocks.push(rock)
    }
  }
}