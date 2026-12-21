import * as THREE from "three";
import {
  AU_KM,
  dot,
  planetBasis,
  profile,
  type Basis,
  type PlanetId,
  type PlanetSnapshot,
  type Vec3,
} from "./ephemeris";
import { planetTexture } from "./textures";

function v3(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.z, -v.y);
}

function worldToLocal(p: Vec3, basis: Basis): THREE.Vector3 {
  const a = dot(p, basis.x);
  const b = dot(p, basis.y);
  const c = dot(p, basis.z);
  return new THREE.Vector3(-a, c, b);
}

function makeGlow(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) return new THREE.CanvasTexture(canvas);
  const grd = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  grd.addColorStop(0, "rgba(48, 40, 136, 0.55)");
  grd.addColorStop(0.42, "rgba(16, 28, 64, 0.28)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ringMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { sunDir: { value: new THREE.Vector3(1, 0, 0) } },
    vertexShader: `
      varying vec3 vPos;
      varying vec3 vNormalW;
      void main() {
        vPos = position;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      varying vec3 vNormalW;
      uniform vec3 sunDir;
      void main() {
        float r = length(vPos.xy);
        float alpha = 0.0;
        vec3 col = vec3(0.86, 0.76, 0.56);
        if (r >= 1.236 && r < 1.53) { alpha = 0.28; col = vec3(0.62, 0.52, 0.38); }
        else if (r >= 1.53 && r < 1.95) { alpha = 0.82; col = vec3(0.93, 0.82, 0.60); }
        else if (r >= 1.95 && r < 2.025) { alpha = 0.05; col = vec3(0.25, 0.2, 0.14); }
        else if (r >= 2.025 && r <= 2.29) { alpha = 0.58; col = vec3(0.84, 0.75, 0.55); }
        if (abs(r - 2.215) < 0.012) alpha = 0.04;
        float streak = 0.9 + 0.1 * sin(r * 90.0);
        float ndl = abs(dot(normalize(vNormalW), normalize(sunDir)));
        float light = 0.22 + 0.78 * ndl;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * light * streak, alpha);
      }
    `,
  });
}

export interface MoonLabel {
  name: string;
  x: number;
  y: number;
}

export class PlanetStage {
  readonly labels: MoonLabel[] = [];
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly group = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly rings: THREE.Mesh;
  private readonly ringMat: THREE.ShaderMaterial;
  private readonly moonRoot = new THREE.Group();
  private readonly shadowRoot = new THREE.Group();
  private readonly sun: THREE.DirectionalLight;
  private readonly glow: THREE.Sprite;
  private readonly textures = new Map<PlanetId, THREE.CanvasTexture>();
  private readonly moonGeo = new THREE.SphereGeometry(1, 24, 16);
  private readonly shadowGeo = new THREE.CircleGeometry(1, 24);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 400);
    this.scene.add(new THREE.AmbientLight(0x223044, 0.22));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 3.1);
    this.scene.add(this.sun);
    const stars = new THREE.BufferGeometry();
    const positions = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const z = Math.random() * 2 - 1;
      const t = Math.random() * Math.PI * 2;
      const k = Math.sqrt(1 - z * z);
      const radius = 40 + Math.random() * 30;
      positions[i * 3] = k * Math.cos(t) * radius;
      positions[i * 3 + 1] = z * radius;
      positions[i * 3 + 2] = k * Math.sin(t) * radius;
    }
    stars.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.scene.add(
      new THREE.Points(
        stars,
        new THREE.PointsMaterial({ color: 0xd5dced, size: 0.09, sizeAttenuation: true }),
      ),
    );
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlow(), transparent: true, depthWrite: false }));
    this.glow.scale.set(16, 16, 1);
    this.glow.renderOrder = -1;
    this.scene.add(this.glow);
    this.bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
    this.body = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), this.bodyMat);
    this.group.add(this.body);
    this.ringMat = ringMaterial();
    this.rings = new THREE.Mesh(new THREE.RingGeometry(1.22, 2.3, 160, 1), this.ringMat);
    this.rings.rotation.x = -Math.PI / 2;
    this.rings.renderOrder = 1;
    this.group.add(this.rings);
    this.group.add(this.shadowRoot);
    this.scene.add(this.group);
    this.scene.add(this.moonRoot);
  }

  private texture(id: PlanetId): THREE.CanvasTexture {
    const cached = this.textures.get(id);
    if (cached) return cached;
    const tex = new THREE.CanvasTexture(planetTexture(id));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.set(id, tex);
    return tex;
  }

  private ensureMoons(count: number): void {
    while (this.moonRoot.children.length < count) {
      const mesh = new THREE.Mesh(
        this.moonGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
      );
      this.moonRoot.add(mesh);
    }
    while (this.shadowRoot.children.length < count) {
      const mesh = new THREE.Mesh(
        this.shadowGeo,
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      this.shadowRoot.add(mesh);
    }
  }

  render(snap: PlanetSnapshot, cssW: number, cssH: number, mode: "desktop" | "mobile"): void {
    if (cssW < 2 || cssH < 2) return;
    const pr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH;
    const p = profile(snap.id);
    const angScale = Math.min(1.32, Math.max(0.74, Math.sqrt(snap.angularDiameterArcsec / p.refArcsec)));
    const bodyPx =
      (snap.id === "saturn"
        ? Math.min(cssW, cssH) * (mode === "mobile" ? 0.16 : 0.105)
        : Math.min(cssW, cssH) * (mode === "mobile" ? 0.4 : 0.22)) * angScale;
    const fov = (35 * Math.PI) / 180;
    const dist = cssH / 2 / (bodyPx * Math.tan(fov / 2));
    const view = v3(snap.toEarth).normalize();
    this.camera.position.copy(view).multiplyScalar(Math.max(dist, 3.2));
    const up = v3(snap.north);
    up.addScaledVector(view, -up.dot(view));
    if (up.lengthSq() < 1e-8) up.set(0, 1, 0);
    this.camera.up.copy(up.normalize());
    this.camera.near = Math.max(0.02, this.camera.position.length() - 10);
    this.camera.far = this.camera.position.length() + 120;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    const sunDir = v3(snap.toSun).normalize();
    this.sun.position.copy(sunDir).multiplyScalar(40);
    this.ringMat.uniforms.sunDir.value.copy(sunDir);
    this.glow.position.copy(view).multiplyScalar(-3.5);
    const basis = planetBasis(snap.north, snap.toEarth, snap.subLonDeg);
    const x = v3(basis.x).multiplyScalar(-1);
    const y = v3(basis.z);
    const z = v3(basis.y);
    this.group.matrix.makeBasis(x, y, z);
    this.group.matrix.setPosition(0, 0, 0);
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrixWorld(true);
    this.bodyMat.map = this.texture(snap.id);
    this.bodyMat.roughness = snap.id === "mercury" || snap.id === "mars" ? 0.94 : 0.72;
    this.bodyMat.needsUpdate = true;
    this.rings.visible = snap.id === "saturn";
    const radiusAu = p.radiusKm / AU_KM;
    this.ensureMoons(snap.moons.length);
    this.labels.length = 0;
    snap.moons.forEach((moon, i) => {
      const mesh = this.moonRoot.children[i] as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(moon.color);
      const world = v3(moon.position).multiplyScalar(1 / radiusAu);
      mesh.position.copy(world);
      const display = Math.max((moon.radiusKm / p.radiusKm) * 2.4, 0.08);
      mesh.scale.setScalar(display);
      mesh.visible = true;
      const shadow = this.shadowRoot.children[i] as THREE.Mesh;
      if (moon.shadow && moon.shadowOnDisk) {
        const local = worldToLocal(
          { x: moon.shadow.x / radiusAu, y: moon.shadow.y / radiusAu, z: moon.shadow.z / radiusAu },
          basis,
        );
        local.normalize().multiplyScalar(1.02);
        shadow.position.copy(local);
        shadow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), local.clone().normalize());
        shadow.scale.setScalar((moon.radiusKm / p.radiusKm) * 1.25);
        shadow.visible = true;
      } else {
        shadow.visible = false;
      }
      const rho = Math.hypot(moon.eastAu, moon.northAu) / radiusAu;
      if (rho > 1.35) {
        const projected = world.clone().project(this.camera);
        if (projected.z < 1) {
          const lx = (projected.x * 0.5 + 0.5) * cssW;
          const ly = (-projected.y * 0.5 + 0.5) * cssH;
          const rightPad = mode === "mobile" ? 8 : 310;
          const leftPad = mode === "mobile" ? 8 : 300;
          const bottomPad = mode === "mobile" ? 8 : 160;
          if (lx > leftPad && ly > 64 && lx < cssW - rightPad && ly < cssH - bottomPad) {
            this.labels.push({ name: moon.name, x: lx, y: ly });
          }
        }
      }
    });
    for (let i = snap.moons.length; i < this.moonRoot.children.length; i++) {
      this.moonRoot.children[i]!.visible = false;
      this.shadowRoot.children[i]!.visible = false;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
