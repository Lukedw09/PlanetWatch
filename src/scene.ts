import type { Observer } from "astronomy-engine";
import * as THREE from "three";
import {
  AU_KM,
  dot,
  planetBasis,
  profile,
  type Basis,
  type PlanetSnapshot,
  type Vec3,
  type ViewId,
} from "./ephemeris";
import { earthFixedAxes, earthMeshLocal, earthViewUp, geographicToEqj, isEarthSnapshot } from "./earth";
import {
  EARTH_CLOUD_RADIUS,
  earthCloudOpacity,
  loadEarthCloudCanvas,
} from "./earthClouds";
import {
  DEFAULT_VIEW_ADJUST,
  SATURN_RING_OUTER,
  moonLabelPads,
  moonLabelX,
  saturnFitBodyPx,
  screenPoleAngle,
  viewCameraUp,
  zenithDirection,
  type ViewAdjust,
} from "./orient";
import {
  moonGeometry,
  moonRoughness,
  moonTextureFor,
  moonTexturesForPlanet,
  sceneVector,
  tidalLockQuaternion,
} from "./moons";
import { MIN_TWILIGHT_BAND, SHADER_NIGHT_FLOOR, TWILIGHT_FILL, terminatorSoftness } from "./shade";
import { planetTexture } from "./textures";

function v3(v: Vec3): THREE.Vector3 {
  return sceneVector(v);
}

function worldToLocal(p: Vec3, basis: Basis): THREE.Vector3 {
  const a = dot(p, basis.x);
  const b = dot(p, basis.y);
  const c = dot(p, basis.z);
  return new THREE.Vector3(-a, c, b);
}

function makeGuideLine(points: number, opacity: number): THREE.Line {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points * 3), 3));
  const line = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({
      color: 0xd7e6f2,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  line.visible = false;
  line.renderOrder = 4;
  line.frustumCulled = false;
  return line;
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

const RING_INNER = 1.15;
const RING_OUTER = SATURN_RING_OUTER;

const RIM: Record<ViewId, string> = {
  mercury: "#d5d0c8",
  venus: "#ffe6b0",
  mars: "#f0a070",
  jupiter: "#f3d7b0",
  saturn: "#f6e0b8",
  uranus: "#d8fff6",
  neptune: "#9ec8ff",
  earth: "#8ec8ff",
};

function ringMaterial(fallback: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(1, 0, 0) },
      sunLocal: { value: new THREE.Vector3(0, 1, 0) },
      ringMap: { value: fallback },
      hasRingMap: { value: 0 },
    },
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
      uniform vec3 sunLocal;
      uniform sampler2D ringMap;
      uniform float hasRingMap;
      void main() {
        float r = length(vPos.xy);
        float u = clamp((r - ${RING_INNER.toFixed(2)}) / ${(RING_OUTER - RING_INNER).toFixed(2)}, 0.0, 1.0);
        vec4 tex = texture2D(ringMap, vec2(u, 0.5));
        float alpha = 0.0;
        vec3 col = vec3(0.86, 0.76, 0.56);
        if (hasRingMap > 0.5) {
          col = tex.rgb * 1.55;
          alpha = tex.a;
        } else if (r >= 1.236 && r < 1.53) { alpha = 0.28; col = vec3(0.62, 0.52, 0.38); }
        else if (r >= 1.53 && r < 1.95) { alpha = 0.82; col = vec3(0.93, 0.82, 0.60); }
        else if (r >= 1.95 && r < 2.025) { alpha = 0.05; col = vec3(0.25, 0.2, 0.14); }
        else if (r >= 2.025 && r <= 2.29) { alpha = 0.58; col = vec3(0.84, 0.75, 0.55); }
        vec3 n = normalize(vNormalW);
        vec3 s = normalize(sunDir);
        vec3 sl = normalize(sunLocal);
        float opening = abs(dot(n, s));
        float light = 1.05 + 0.55 * pow(max(opening, 0.0), 0.4);
        vec3 pLocal = vec3(vPos.x, 0.0, -vPos.y);
        float shadow = 0.0;
        float b = dot(pLocal, sl);
        float c = dot(pLocal, pLocal) - 1.0;
        float disc = b * b - c;
        if (disc > 0.0) {
          float t = -b - sqrt(disc);
          if (t > 0.02) shadow = 1.0;
        }
        if (shadow > 0.5) light *= 0.07;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col * light, alpha);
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
  private readonly textures = new Map<ViewId, THREE.CanvasTexture>();
  private readonly photos = new Map<ViewId, THREE.Texture>();
  private readonly bumps = new Map<ViewId, THREE.Texture>();
  private nightMap: THREE.Texture | null = null;
  private readonly moonPhotos = new Map<string, THREE.Texture>();
  private readonly moonBumps = new Map<string, THREE.Texture>();
  private readonly loading = new Set<string>();
  private readonly moonMissed = new Set<string>();
  private readonly loader = new THREE.TextureLoader();
  private readonly moonRecords = new Map<string, THREE.Mesh>();
  private readonly shadowGeo = new THREE.CircleGeometry(1, 24);
  private readonly blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  private readonly limbUniform = { value: 0.45 };
  private readonly twilightUniform = { value: 0.12 };
  private readonly sunLocalUniform = { value: new THREE.Vector3(1, 0, 0) };
  private readonly ringShadowUniform = { value: 0 };
  private readonly ringMapUniform = { value: null as THREE.Texture | null };
  private readonly nightMapUniform = { value: null as THREE.Texture | null };
  private readonly hasNightUniform = { value: 0 };
  private readonly pin: THREE.Mesh;
  private atmosphere: THREE.Mesh;
  private clouds: THREE.Mesh;
  private cloudMap: THREE.CanvasTexture | null = null;
  private cloudFailed = false;
  private readonly cloudOpacityUniform = { value: 0 };
  private readonly axisLine: THREE.Line;
  private readonly equatorLine: THREE.Line;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 400);
    this.scene.add(new THREE.AmbientLight(0x1a1c28, 0.018));
    this.sun = new THREE.DirectionalLight(0xfff6e8, 3.7);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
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
    this.blank.needsUpdate = true;
    this.blank.colorSpace = THREE.NoColorSpace;
    this.ringMapUniform.value = this.blank;
    this.bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
    this.bodyMat.onBeforeCompile = (shader) => {
      shader.uniforms.uLimb = this.limbUniform;
      shader.uniforms.uTwilight = this.twilightUniform;
      shader.uniforms.uSunLocal = this.sunLocalUniform;
      shader.uniforms.uRingShadow = this.ringShadowUniform;
      shader.uniforms.uRingMap = this.ringMapUniform;
      this.bodyMat.userData.shader = shader;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vLocalPos;\nvarying vec2 vEarthUv;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLocalPos = position;\nvEarthUv = uv;");
      shader.uniforms.uNightMap = this.nightMapUniform;
      shader.uniforms.uHasNight = this.hasNightUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vLocalPos;\nvarying vec2 vEarthUv;\nuniform float uLimb;\nuniform float uTwilight;\nuniform vec3 uSunLocal;\nuniform float uRingShadow;\nuniform sampler2D uRingMap;\nuniform sampler2D uNightMap;\nuniform float uHasNight;")
        .replace(
          "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;",
          `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
           {
             float muL = dot(normalize(vLocalPos), normalize(uSunLocal));
             float band = max(uTwilight, ${MIN_TWILIGHT_BAND.toFixed(2)});
             float floorLit = ${SHADER_NIGHT_FLOOR.toFixed(3)};
             float t = (muL + band) / (1.0 + band);
             float shade;
             if (t <= 0.0) {
               float tail = exp((muL + band) / (band * 1.35));
               shade = floorLit * (0.35 + 0.65 * tail);
             } else {
               float x = min(1.0, t);
               float lit = 0.5 - 0.5 * cos(3.14159265 * x);
               shade = floorLit + (1.0 - floorLit) * lit;
             }
             float missing = max(0.0, shade - max(muL, 0.0));
             outgoingLight += diffuseColor.rgb * missing * ${TWILIGHT_FILL.toFixed(4)};
             if (uHasNight > 0.5) {
               vec3 lights = texture2D(uNightMap, vEarthUv).rgb;
               float night = 1.0 - smoothstep(-0.12, 0.08, muL);
               outgoingLight += lights * night * 1.35;
             }
           }
           float mu = saturate(dot(normalize(normal), normalize(geometryViewDir)));
           outgoingLight *= mix(0.72, 1.0, pow(mu, uLimb));
           if (uRingShadow > 0.5 && abs(uSunLocal.y) > 1e-4) {
             float t = -vLocalPos.y / uSunLocal.y;
             if (t > 0.0) {
               vec3 hit = vLocalPos + uSunLocal * t;
               float rr = length(hit.xz);
               float u = (rr - ${RING_INNER.toFixed(2)}) / ${(RING_OUTER - RING_INNER).toFixed(2)};
               if (u > 0.0 && u < 1.0) {
                 float a = texture2D(uRingMap, vec2(u, 0.5)).a;
                 outgoingLight *= 1.0 - 0.78 * a;
               }
             }
           }`,
        );
    };
    this.body = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.bodyMat);
    this.group.add(this.body);
    const atmosMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      uniforms: {
        glow: { value: new THREE.Color("#f3d7b0") },
        strength: { value: 0.22 },
        sunDir: { value: new THREE.Vector3(1, 0, 0) },
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vWorld;
        void main() {
          vec4 wpos = modelMatrix * vec4(position, 1.0);
          vWorld = wpos.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wpos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormalW;
        varying vec3 vWorld;
        uniform vec3 glow;
        uniform float strength;
        uniform vec3 sunDir;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorld);
          vec3 n = normalize(vNormalW);
          float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.1);
          float day = max(dot(n, normalize(sunDir)), 0.0);
          gl_FragColor = vec4(glow, fres * strength * day);
        }
      `,
    });
    this.atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.02, 96, 64), atmosMat);
    this.atmosphere.renderOrder = 2;
    this.group.add(this.atmosphere);
    this.ringMat = ringMaterial(this.blank);
    this.ringMat.uniforms.ringMap = this.ringMapUniform;
    this.rings = new THREE.Mesh(new THREE.RingGeometry(RING_INNER, RING_OUTER, 192, 4), this.ringMat);
    this.rings.rotation.x = -Math.PI / 2;
    this.rings.renderOrder = 1;
    this.group.add(this.rings);
    this.group.add(this.shadowRoot);
    this.pin = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfce4b4 }),
    );
    this.pin.visible = false;
    this.pin.renderOrder = 3;
    this.body.add(this.pin);
    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_CLOUD_RADIUS, 96, 64),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uCloudMap: { value: this.blank },
          uSunLocal: this.sunLocalUniform,
          uOpacity: this.cloudOpacityUniform,
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vLocalPos;
          void main() {
            vUv = uv;
            vLocalPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          varying vec3 vLocalPos;
          uniform sampler2D uCloudMap;
          uniform vec3 uSunLocal;
          uniform float uOpacity;
          void main() {
            float alpha = texture2D(uCloudMap, vUv).a;
            if (alpha < 0.02 || uOpacity < 0.01) discard;
            float mu = dot(normalize(vLocalPos), normalize(uSunLocal));
            float day = smoothstep(-0.18, 0.22, mu);
            float shade = mix(0.52, 1.0, day);
            gl_FragColor = vec4(vec3(0.94, 0.96, 0.99) * shade, alpha * uOpacity * 0.93);
          }
        `,
      }),
    );
    this.clouds.visible = false;
    this.clouds.renderOrder = 1;
    this.body.add(this.clouds);
    this.axisLine = makeGuideLine(2, 0.34);
    this.equatorLine = makeGuideLine(97, 0.2);
    this.scene.add(this.axisLine);
    this.scene.add(this.equatorLine);
    this.scene.add(this.group);
    this.scene.add(this.moonRoot);
    this.nightMapUniform.value = this.blank;
  }

  private texture(id: ViewId): THREE.CanvasTexture {
    const cached = this.textures.get(id);
    if (cached) return cached;
    const tex = new THREE.CanvasTexture(planetTexture(id));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.textures.set(id, tex);
    return tex;
  }

  private prep(tex: THREE.Texture, srgb: boolean): void {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
  }

  private requestMaps(id: ViewId): void {
    const colorKey = `color:${id}`;
    if (!this.photos.has(id) && !this.loading.has(colorKey)) {
      this.loading.add(colorKey);
      this.loader.load(
        `/textures/${id}.jpg`,
        (tex) => {
          this.prep(tex, true);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          this.photos.set(id, tex);
        },
        undefined,
        () => {
          this.loading.delete(colorKey);
        },
      );
    }
    if ((id === "mars" || id === "mercury") && !this.bumps.has(id) && !this.loading.has(`bump:${id}`)) {
      const key = `bump:${id}`;
      this.loading.add(key);
      this.loader.load(
        `/textures/${id}_bump.jpg`,
        (tex) => {
          this.prep(tex, false);
          this.bumps.set(id, tex);
        },
        undefined,
        () => {
          this.loading.delete(key);
        },
      );
    }
    if (id === "earth" && !this.nightMap && !this.loading.has("earth-night")) {
      this.loading.add("earth-night");
      this.loader.load(
        "/textures/earth_night.jpg",
        (tex) => {
          this.prep(tex, true);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          this.nightMap = tex;
          this.nightMapUniform.value = tex;
        },
        undefined,
        () => {
          this.loading.delete("earth-night");
        },
      );
    }
    if (this.ringMat.uniforms.hasRingMap.value === 0 && !this.loading.has("ring")) {
      this.loading.add("ring");
      this.loader.load(
        "/textures/saturn_ring_alpha.png",
        (tex) => {
          this.prep(tex, true);
          this.ringMapUniform.value = tex;
          this.ringMat.uniforms.hasRingMap.value = 1;
        },
        undefined,
        () => {
          this.loading.delete("ring");
        },
      );
    }
  }

  private titanHaze(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      uniforms: { color: { value: new THREE.Color("#e8a24a") } },
      vertexShader: `
        varying vec3 vN;
        varying vec3 vW;
        void main() {
          vec4 wpos = modelMatrix * vec4(position, 1.0);
          vW = wpos.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wpos;
        }
      `,
      fragmentShader: `
        varying vec3 vN;
        varying vec3 vW;
        uniform vec3 color;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vW);
          float ndv = max(dot(normalize(vN), viewDir), 0.0);
          float rim = pow(1.0 - ndv, 2.5);
          float wide = pow(1.0 - ndv, 1.45);
          gl_FragColor = vec4(color, rim * 0.7 + wide * 0.18);
        }
      `,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.055, 64, 40), mat);
    mesh.renderOrder = 3;
    return mesh;
  }

  private prepMoon(tex: THREE.Texture, srgb: boolean): void {
    this.prep(tex, srgb);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }

  private applyMoonMaps(mesh: THREE.Mesh, name: string): void {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const photo = this.moonPhotos.get(name);
    const spec = moonTextureFor(name);
    if (photo) {
      mat.map = photo;
      mat.color.set(0xffffff);
    }
    const bump = this.moonBumps.get(name);
    if (bump && spec && spec.bumpScale > 0) {
      mat.bumpMap = bump;
      mat.bumpScale = spec.bumpScale;
    }
    mat.needsUpdate = true;
  }

  private requestMoonFile(name: string, url: string, bump: boolean): void {
    const key = `${bump ? "moonbump" : "moon"}:${name}`;
    const store = bump ? this.moonBumps : this.moonPhotos;
    if (store.has(name) || this.loading.has(key) || this.moonMissed.has(key)) return;
    this.loading.add(key);
    this.loader.load(
      url,
      (tex) => {
        this.prepMoon(tex, !bump);
        store.set(name, tex);
        this.loading.delete(key);
        const mesh = this.moonRecords.get(name);
        if (mesh) this.applyMoonMaps(mesh, name);
      },
      undefined,
      () => {
        this.loading.delete(key);
        this.moonMissed.add(key);
      },
    );
  }

  /** Color and bump files for the planet on screen. Other moons stay unloaded. */
  private requestMoonMaps(planet: ViewId): void {
    if (planet === "earth") return;
    for (const spec of moonTexturesForPlanet(planet)) {
      this.requestMoonFile(spec.name, spec.url, false);
      if (spec.bumpUrl) this.requestMoonFile(spec.name, spec.bumpUrl, true);
    }
  }

  private meshForMoon(name: string): THREE.Mesh {
    const existing = this.moonRecords.get(name);
    if (existing) return existing;
    const spec = moonTextureFor(name);
    const mat = new THREE.MeshStandardMaterial({
      color: spec?.fallback ?? "#d9d4cc",
      roughness: moonRoughness(name),
      metalness: 0,
    });
    const mesh = new THREE.Mesh(moonGeometry(name), mat);
    if (name === "Titan") mesh.add(this.titanHaze());
    this.applyMoonMaps(mesh, name);
    this.moonRoot.add(mesh);
    this.moonRecords.set(name, mesh);
    return mesh;
  }

  private ensureMoons(count: number): void {
    while (this.shadowRoot.children.length < count) {
      const mesh = new THREE.Mesh(
        this.shadowGeo,
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.72, depthWrite: false }),
      );
      this.shadowRoot.add(mesh);
    }
  }

  render(
    snap: PlanetSnapshot,
    cssW: number,
    cssH: number,
    mode: "desktop" | "mobile",
    viewAdjust: ViewAdjust = { preset: "sky", rollDeg: 0, mirror: false },
    observer?: Observer,
  ): void {
    if (cssW < 2 || cssH < 2) return;
    const earthView = isEarthSnapshot(snap);
    const view = earthView ? DEFAULT_VIEW_ADJUST : viewAdjust;
    const pr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH;
    const p = profile(snap.id);
    const angScale = Math.min(1.32, Math.max(0.74, Math.sqrt(snap.angularDiameterArcsec / p.refArcsec)));
    const framePx = mode === "mobile" ? cssH : Math.min(cssW, cssH);
    let bodyPx = framePx * (mode === "mobile" ? 0.38 : 0.22) * angScale;
    if (snap.id === "earth") bodyPx = framePx * (mode === "mobile" ? 0.4 : 0.26);
    const zenith = observer ? zenithDirection(snap.date, observer) : { x: 0, y: 0, z: 1 };
    const up =
      earthView
        ? earthViewUp(snap.toEarth, snap.earth.eclipticNorth)
        : viewCameraUp(view, snap.toEarth, zenith, snap.north);
    if (snap.id === "saturn") {
      const pa = screenPoleAngle(snap.north, snap.toEarth, up);
      bodyPx = saturnFitBodyPx(bodyPx, cssW, cssH, mode, pa, snap.subLatDeg);
    }
    const fov = (35 * Math.PI) / 180;
    const dist = cssH / 2 / (bodyPx * Math.tan(fov / 2));
    const look = v3(snap.toEarth).normalize();
    this.camera.position.copy(look).multiplyScalar(Math.max(dist, 3.2));
    this.camera.up.copy(v3(up));
    this.camera.near = Math.max(0.02, this.camera.position.length() - 10);
    this.camera.far = this.camera.position.length() + 120;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    const sunDir = v3(snap.toSun).normalize();
    this.sun.position.copy(sunDir).multiplyScalar(40);
    this.ringMat.uniforms.sunDir.value.copy(sunDir);
    this.glow.position.copy(look).multiplyScalar(-3.5);
    const basis = planetBasis(snap.north, snap.toEarth, snap.subLonDeg);
    // Planet sky views flip X so east/west match the sky. Earth is drawn in its
    // geographic body frame so the pin, continents, and terminator stay aligned.
    let x = v3(basis.x).multiplyScalar(-1);
    let y = v3(basis.z);
    let z = v3(basis.y);
    if (earthView) {
      const axes = earthFixedAxes(snap.date);
      x = v3(axes.prime);
      y = v3(axes.north);
      z = v3(axes.east).multiplyScalar(-1);
    }
    this.group.matrix.makeBasis(x, y, z);
    this.group.matrix.setPosition(0, 0, 0);
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrixWorld(true);
    this.requestMaps(snap.id);
    this.requestMoonMaps(snap.id);
    this.bodyMat.map = this.photos.get(snap.id) ?? this.texture(snap.id);
    this.bodyMat.bumpMap = this.bumps.get(snap.id) ?? null;
    this.bodyMat.bumpScale = snap.id === "mars" ? 0.07 : snap.id === "mercury" ? 0.14 : 0;
    this.bodyMat.roughness = snap.id === "mercury" || snap.id === "mars" ? 0.88 : snap.id === "venus" ? 0.78 : snap.id === "earth" ? 0.72 : 0.66;
    this.limbUniform.value = snap.id === "mercury" ? 0.35 : snap.id === "mars" ? 0.45 : 0.55;
    this.twilightUniform.value = terminatorSoftness(snap.id);
    this.ringShadowUniform.value = snap.id === "saturn" ? 1 : 0;
    this.hasNightUniform.value = snap.id === "earth" && this.nightMap ? 1 : 0;
    if (this.nightMap) this.nightMapUniform.value = this.nightMap;
    const sunLocal = sunDir.clone().transformDirection(this.group.matrixWorld.clone().invert());
    this.sunLocalUniform.value.copy(sunLocal);
    this.ringMat.uniforms.sunLocal.value.copy(sunLocal);
    const atmos = this.atmosphere.material as THREE.ShaderMaterial;
    (atmos.uniforms.glow.value as THREE.Color).set(RIM[snap.id]);
    (atmos.uniforms.sunDir.value as THREE.Vector3).copy(sunDir);
    atmos.uniforms.strength.value =
      snap.id === "venus" ? 0.34 : snap.id === "mercury" ? 0.05 : snap.id === "mars" ? 0.1 : snap.id === "earth" ? 0.28 : 0.16;
    this.bodyMat.needsUpdate = true;
    const polarScale = p.polarRadiusKm / p.radiusKm;
    this.body.scale.set(1, polarScale, 1);
    this.atmosphere.scale.set(1, polarScale, 1);
    this.rings.visible = snap.id === "saturn";
    if (earthView) {
      const local = earthMeshLocal(snap.earth.observerLatDeg, snap.earth.observerLonDeg);
      this.pin.position.set(local.x, local.y, local.z).multiplyScalar(1.02);
      const pinEqj = geographicToEqj(snap.date, snap.earth.observerLatDeg, snap.earth.observerLonDeg);
      this.pin.visible = dot(pinEqj, snap.toEarth) > 0.02;
      this.updateClouds(snap.date);
      this.updateEarthGuides(snap.north);
    } else {
      this.pin.visible = false;
      this.clouds.visible = false;
      this.cloudOpacityUniform.value = 0;
      this.axisLine.visible = false;
      this.equatorLine.visible = false;
    }
    const radiusAu = p.radiusKm / AU_KM;
    this.ensureMoons(snap.moons.length);
    this.labels.length = 0;
    const shown = new Set<string>();
    const pole = v3(snap.north);
    snap.moons.forEach((moon, i) => {
      const mesh = this.meshForMoon(moon.name);
      shown.add(moon.name);
      const world = v3(moon.position).multiplyScalar(1 / radiusAu);
      mesh.position.copy(world);
      const display = Math.max((moon.radiusKm / p.radiusKm) * 2.4, moon.name === "Phobos" || moon.name === "Deimos" ? 0.11 : 0.08);
      mesh.scale.setScalar(display);
      mesh.visible = true;
      if (world.lengthSq() > 1e-12) tidalLockQuaternion(world, pole, mesh.quaternion);
      const shadow = this.shadowRoot.children[i] as THREE.Mesh;
      if (moon.shadow && moon.shadowOnDisk) {
        const local = worldToLocal(
          { x: moon.shadow.x / radiusAu, y: moon.shadow.y / radiusAu, z: moon.shadow.z / radiusAu },
          basis,
        );
        const polarScale = p.polarRadiusKm / p.radiusKm;
        local.y /= polarScale;
        local.normalize();
        local.y *= polarScale;
        local.multiplyScalar(1.02);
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
          const mirror = view.mirror;
          const lx = moonLabelX((projected.x * 0.5 + 0.5) * cssW, cssW, mirror);
          const ly = (-projected.y * 0.5 + 0.5) * cssH;
          const { leftPad, rightPad } = moonLabelPads(mode, mirror);
          const bottomPad = mode === "mobile" ? 8 : 160;
          if (lx > leftPad && ly > 64 && lx < cssW - rightPad && ly < cssH - bottomPad) {
            this.labels.push({ name: moon.name, x: lx, y: ly });
          }
        }
      }
    });
    for (const [name, mesh] of this.moonRecords) {
      if (!shown.has(name)) mesh.visible = false;
    }
    for (let i = snap.moons.length; i < this.shadowRoot.children.length; i++) {
      this.shadowRoot.children[i]!.visible = false;
    }
    this.renderer.domElement.classList.toggle("mirror-x", view.mirror);
    this.renderer.render(this.scene, this.camera);
  }

  private updateEarthGuides(north: Vec3): void {
    const pole = v3(north).normalize();
    const axis = this.axisLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    axis.setXYZ(0, -pole.x * 1.28, -pole.y * 1.28, -pole.z * 1.28);
    axis.setXYZ(1, pole.x * 1.28, pole.y * 1.28, pole.z * 1.28);
    axis.needsUpdate = true;
    const ref = Math.abs(pole.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const east = new THREE.Vector3().crossVectors(pole, ref).normalize();
    const bit = new THREE.Vector3().crossVectors(pole, east).normalize();
    const equator = this.equatorLine.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i <= 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      equator.setXYZ(i, (east.x * c + bit.x * s) * 1.01, (east.y * c + bit.y * s) * 1.01, (east.z * c + bit.z * s) * 1.01);
    }
    equator.needsUpdate = true;
    this.axisLine.visible = true;
    this.equatorLine.visible = true;
  }

  private updateClouds(date: Date): void {
    const opacity = earthCloudOpacity(date.getTime(), Date.now());
    this.cloudOpacityUniform.value = opacity;
    if (opacity <= 0.01) {
      this.clouds.visible = false;
      return;
    }
    this.requestClouds();
    this.clouds.visible = this.cloudMap != null;
  }

  private requestClouds(): void {
    if (this.cloudMap || this.cloudFailed || this.loading.has("earth-clouds")) return;
    this.loading.add("earth-clouds");
    void loadEarthCloudCanvas()
      .then((canvas) => {
        if (!canvas) {
          this.cloudFailed = true;
          return;
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        this.cloudMap = tex;
        const mat = this.clouds.material as THREE.ShaderMaterial;
        mat.uniforms.uCloudMap.value = tex;
      })
      .catch(() => {
        this.cloudFailed = true;
      })
      .finally(() => {
        this.loading.delete("earth-clouds");
      });
  }
}
