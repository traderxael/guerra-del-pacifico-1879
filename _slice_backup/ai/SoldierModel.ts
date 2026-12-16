import * as THREE from 'three'

export interface SoldierAppearance {
  uniformColor: number
  skinColor?: number
  hatColor?: number
}

/**
 * Soldado procedural placeholder (cápsulas + esferas). Los modelos reales
 * (Blender/CC0) llegarán en fases posteriores; esta malla permite jugar ya.
 */
export function buildSoldierModel(appearance: SoldierAppearance): THREE.Group {
  const g = new THREE.Group()
  const uniform = new THREE.MeshStandardMaterial({ color: appearance.uniformColor, roughness: 0.9 })
  const skin = new THREE.MeshStandardMaterial({ color: appearance.skinColor ?? 0xc8a080, roughness: 0.8 })
  const dark = new THREE.MeshStandardMaterial({ color: appearance.hatColor ?? 0x2a2a2a, roughness: 0.9 })

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.5, 4, 8), uniform)
  torso.position.y = 1.05
  g.add(torso)

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skin)
  head.position.y = 1.62
  g.add(head)

  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.12, 10), dark)
  hat.position.y = 1.76
  g.add(hat)

  const legGeo = new THREE.CapsuleGeometry(0.11, 0.5, 4, 6)
  const leftLeg = new THREE.Mesh(legGeo, dark)
  leftLeg.position.set(-0.13, 0.45, 0)
  g.add(leftLeg)
  const rightLeg = new THREE.Mesh(legGeo, dark)
  rightLeg.position.set(0.13, 0.45, 0)
  g.add(rightLeg)

  const armGeo = new THREE.CapsuleGeometry(0.08, 0.45, 4, 6)
  const leftArm = new THREE.Mesh(armGeo, uniform)
  leftArm.position.set(-0.36, 1.15, 0)
  g.add(leftArm)
  const rightArm = new THREE.Mesh(armGeo, uniform)
  rightArm.position.set(0.36, 1.15, 0)
  g.add(rightArm)

  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), dark)
  rifle.position.set(0.3, 1.1, -0.3)
  g.add(rifle)

  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) m.castShadow = true
  })

  return g
}