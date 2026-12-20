/* Three.js 2.5D Living Cartography Engine
 * - Displaced relief mesh from *-fx.png (R=height, G=water, B=warm village lights)
 * - Custom GLSL water shimmer, moving cloud shadows, day/golden-hour/night lighting & flickering lanterns
 * - 3D particle systems: chimney smoke plumes over collected pieces, snow/petals/leaves/fireflies & gliding birds
 * - Smooth pan/zoom/tilt-parallax + cinematic dive transition
 */

import * as THREE from "../vendor/three.module.min.js";

const VERTEX_SHADER = `
  uniform sampler2D uFx;
  uniform float uRelief;
  varying vec2 vUv;
  varying float vHeight;

  void main() {
    vUv = uv;
    vec4 fx = texture2D(uFx, uv);
    vHeight = fx.r;
    vec3 displaced = position;
    displaced.z += (fx.r - 0.35) * uRelief;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  uniform sampler2D uMap;
  uniform sampler2D uFx;
  uniform float uTime;
  uniform float uDayFactor;
  uniform float uNightFactor;
  uniform float uGoldenFactor;
  uniform float uCloudCover;
  uniform float uIsWinter;
  varying vec2 vUv;
  varying float vHeight;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec4 fx = texture2D(uFx, vUv);
    float water = fx.g;
    float glowMask = fx.b;

    // Gentle living water ripple distortion & specular shimmer
    vec2 sampleUv = vUv;
    float ripple = 0.0;
    if (water > 0.05) {
      float w1 = sin(vUv.y * 120.0 + uTime * 2.1 + sin(vUv.x * 55.0 + uTime * 1.4)) * 0.5 + 0.5;
      float w2 = sin(vUv.x * 95.0 - uTime * 1.7 + cos(vUv.y * 70.0 + uTime * 1.1)) * 0.5 + 0.5;
      ripple = (w1 * 0.6 + w2 * 0.4);
      vec2 offset = vec2(
        sin(vUv.y * 85.0 + uTime * 1.9),
        cos(vUv.x * 78.0 - uTime * 1.5)
      ) * 0.0014 * water;
      sampleUv = clamp(vUv + offset, 0.001, 0.999);
    }

    vec3 col = texture2D(uMap, sampleUv).rgb;

    // Subtle sunlight glints on flowing rivers & lakes
    if (water > 0.08) {
      float sparkle = smoothstep(0.76, 0.98, ripple) * water;
      vec3 waterTint = mix(vec3(0.78, 0.92, 1.0), vec3(0.55, 0.72, 0.92), uNightFactor);
      col = mix(col, waterTint, water * 0.08);
      col += mix(vec3(0.28, 0.31, 0.30), vec3(0.14, 0.20, 0.32), uNightFactor) * sparkle * (0.45 + uGoldenFactor * 0.4);
    }

    // Soft drifting cloud shadows across the parchment landscape
    float cloudNoise = fbm(vUv * vec2(4.2, 3.1) + vec2(uTime * 0.022, uTime * 0.009));
    float cloudShadow = smoothstep(0.46, 0.80, cloudNoise) * (0.08 + uCloudCover * 0.16);
    col *= (1.0 - cloudShadow);

    // Subtle terrain shading from relief height
    col *= (0.94 + vHeight * 0.12);

    // Atmospheric time-of-day grading (keeps cartography legible even at night!)
    vec3 goldenTint = vec3(1.10, 0.98, 0.82);
    col = mix(col, col * goldenTint, uGoldenFactor * 0.55);

    vec3 nightTint = vec3(0.58, 0.66, 0.84);
    col = mix(col, col * nightTint, uNightFactor * 0.68);

    // Soft cool overcast wash
    float overcast = max(0.0, (uCloudCover - 0.5) * 0.38);
    col = mix(col, col * vec3(0.92, 0.95, 0.98), overcast);

    // Warm flickering village windows & lanterns at dusk/night!
    float lanternFactor = smoothstep(0.18, 0.85, uNightFactor + uGoldenFactor * 0.52);
    if (glowMask > 0.04 && lanternFactor > 0.02) {
      float flicker = 0.82 + 0.18 * sin(uTime * 4.3 + vUv.x * 130.0 + vUv.y * 95.0);
      vec3 warmLight = vec3(1.0, 0.76, 0.34);
      col += warmLight * glowMask * lanternFactor * flicker * (0.28 + uIsWinter * 0.14);
    }

    // Gentle aged-parchment border vignette
    vec2 edge = abs(vUv - 0.5) * 2.0;
    float vig = 1.0 - smoothstep(0.86, 1.38, length(edge * vec2(0.86, 1.0)));
    col *= mix(0.80, 1.0, vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class MapEngine {
  constructor(container) {
    this.container = container;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.mapMesh = null;
    this.material = null;
    this.particleGroup = new THREE.Group();
    this.smokeSystem = null;
    this.weatherSystem = null;
    this.birdGroup = new THREE.Group();
    this.textureLoader = new THREE.TextureLoader();

    this.mapWidthWorld = 13.33;
    this.mapHeightWorld = 10;
    this.currentBiome = "kingdom";

    // Camera navigation state
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = 1.0;
    this.curX = 0;
    this.curY = 0;
    this.curZoom = 1.0;
    this.mouseTiltX = 0;
    this.mouseTiltY = 0;
    this.baseCameraZ = 9.0;

    this.isDragging = false;
    this.dragMoved = false;
    this.lastPx = 0;
    this.lastPy = 0;
    this.pinchDist = 0;

    this.onFrameCallback = null;
    this.onDragCallback = null;
    this.rafId = null;
    this.running = false;
    this.clock = new THREE.Clock();
    this.env = {
      dayFactor: 1,
      nightFactor: 0,
      goldenFactor: 0,
      cloudCover: 25,
      condition: "clear",
      season: "spring",
      showSnowflakes: false,
    };

    this.smokePoints = []; // { x, y, life, maxLife, speed, drift }
    this.init();
  }

  init() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1510);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.1, 100);
    this.camera.position.set(0, 0, this.baseCameraZ);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.container.innerHTML = "";
    this.container.appendChild(this.renderer.domElement);

    this.scene.add(this.particleGroup);
    this.scene.add(this.birdGroup);

    this.bindEvents();
  }

  bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPx = e.clientX;
      this.lastPy = e.clientY;
      this.container.classList.add("is-dragging");
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      const rect = this.container.getBoundingClientRect();
      this.mouseTiltX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      this.mouseTiltY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;

      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPx;
      const dy = e.clientY - this.lastPy;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragMoved = true;
      this.lastPx = e.clientX;
      this.lastPy = e.clientY;

      const worldPerPx = this.getWorldUnitsPerPixel();
      this.targetX -= dx * worldPerPx;
      this.targetY += dy * worldPerPx;
      this.clampTarget();
    });

    const endDrag = () => {
      this.isDragging = false;
      this.container.classList.remove("is-dragging");
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    el.addEventListener("pointerleave", endDrag);

    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.88 : 1.13;
        this.zoomBy(factor);
      },
      { passive: false }
    );

    // Basic pinch zoom for mobile
    el.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pinchDist = Math.hypot(dx, dy);
      }
    }, { passive: true });
    el.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && this.pinchDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const nd = Math.hypot(dx, dy);
        this.zoomBy(nd / this.pinchDist);
        this.pinchDist = nd;
      }
    }, { passive: true });

    window.addEventListener("resize", () => this.resize());
  }

  getWorldUnitsPerPixel() {
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleHeight = 2 * Math.tan(vFov / 2) * (this.baseCameraZ / this.curZoom);
    return visibleHeight / h;
  }

  computeFitZoom() {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const viewAspect = w / h;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    // Account for negative relief displacement and subtle parallax tilt so map edges never enter view
    const reliefMarginZ = 0.24;
    const edgeMargin = 0.22;
    const safeHalfW = Math.max(1, this.mapWidthWorld * 0.5 - edgeMargin);
    const safeHalfH = Math.max(1, this.mapHeightWorld * 0.5 - edgeMargin);
    const maxCamZForH = safeHalfH / tanHalfFov - reliefMarginZ;
    const maxCamZForW = (safeHalfW / viewAspect) / tanHalfFov - reliefMarginZ;
    const maxCamZ = Math.max(0.5, Math.min(maxCamZForH, maxCamZForW));
    return this.baseCameraZ / maxCamZ;
  }

  clampTarget() {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const viewAspect = w / h;
    const minZ = this.computeFitZoom();
    if (this.targetZoom < minZ) this.targetZoom = minZ;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const zCam = this.baseCameraZ / this.targetZoom;
    const visH = 2 * tanHalfFov * (zCam + 0.24);
    const visW = visH * viewAspect;
    const edgeMargin = 0.22;
    const maxX = Math.max(0, (this.mapWidthWorld - visW) * 0.5 - edgeMargin);
    const maxY = Math.max(0, (this.mapHeightWorld - visH) * 0.5 - edgeMargin);
    this.targetX = Math.max(-maxX, Math.min(maxX, this.targetX));
    this.targetY = Math.max(-maxY, Math.min(maxY, this.targetY));
  }

  zoomBy(factor) {
    const minZ = this.computeFitZoom();
    const maxZ = Math.max(minZ * 3.4, 3.4);
    this.targetZoom = Math.max(minZ, Math.min(maxZ, this.targetZoom * factor));
    this.clampTarget();
  }

  recenter() {
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = this.computeFitZoom();
    this.clampTarget();
  }

  focusNormalized(nx, ny, zoomBoost = 1.9) {
    const wx = (nx - 0.5) * this.mapWidthWorld;
    const wy = (0.5 - ny) * this.mapHeightWorld;
    this.targetX = wx;
    this.targetY = wy;
    this.targetZoom = Math.max(this.computeFitZoom() * zoomBoost, this.targetZoom);
    this.clampTarget();
  }

  async loadMap({ mapImage, fxImage, mapWidth, mapHeight, biome, smokeAnchors = [] }) {
    this.currentBiome = biome || "kingdom";
    const aspect = (mapWidth || 4) / Math.max(1, mapHeight || 3);
    this.mapHeightWorld = 10;
    this.mapWidthWorld = 10 * aspect;

    const loadTex = (url) =>
      new Promise((resolve, reject) => {
        this.textureLoader.load(`./${url}`, resolve, undefined, reject);
      });

    const [mapTex, fxTex] = await Promise.all([loadTex(mapImage), loadTex(fxImage)]);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    mapTex.minFilter = THREE.LinearMipmapLinearFilter;
    mapTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    fxTex.minFilter = THREE.LinearFilter;
    fxTex.magFilter = THREE.LinearFilter;

    if (this.mapMesh) {
      this.scene.remove(this.mapMesh);
      this.mapMesh.geometry.dispose();
      this.mapMesh.material.dispose();
    }

    const geo = new THREE.PlaneGeometry(this.mapWidthWorld, this.mapHeightWorld, 128, 96);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: mapTex },
        uFx: { value: fxTex },
        uTime: { value: 0 },
        uRelief: { value: biome === "kingdom" ? 0.55 : 0.44 },
        uDayFactor: { value: this.env.dayFactor },
        uNightFactor: { value: this.env.nightFactor },
        uGoldenFactor: { value: this.env.goldenFactor },
        uCloudCover: { value: (this.env.cloudCover || 25) / 100 },
        uIsWinter: { value: biome === "winter" ? 1.0 : 0.0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
    });

    this.mapMesh = new THREE.Mesh(geo, this.material);
    this.scene.add(this.mapMesh);

    this.rebuildParticles(smokeAnchors);
    this.rebuildBirds();

    // Reset view cleanly at full-bleed cover zoom
    this.targetX = 0;
    this.targetY = 0;
    this.targetZoom = this.computeFitZoom();
    this.curX = this.targetX;
    this.curY = this.targetY;
    this.curZoom = this.targetZoom;
    this.clampTarget();
  }

  updateSmokeAnchors(anchors) {
    this.rebuildSmoke(anchors);
  }

  rebuildParticles(smokeAnchors) {
    while (this.particleGroup.children.length) {
      const ch = this.particleGroup.children[0];
      this.particleGroup.remove(ch);
      ch.geometry?.dispose();
      ch.material?.dispose();
    }
    this.rebuildSmoke(smokeAnchors);
    this.rebuildWeatherParticles();
  }

  rebuildSmoke(anchors) {
    if (this.smokeSystem) {
      this.particleGroup.remove(this.smokeSystem);
      this.smokeSystem.geometry.dispose();
      this.smokeSystem.material.dispose();
      this.smokeSystem = null;
    }
    const list = (anchors || []).slice(0, 28);
    if (list.length === 0) {
      this.smokePoints = [];
      return;
    }

    this.smokePoints = [];
    for (const a of list) {
      const wx = (a.x - 0.5) * this.mapWidthWorld;
      const wy = (0.5 - a.y) * this.mapHeightWorld + 0.16;
      for (let i = 0; i < 6; i++) {
        this.smokePoints.push({
          ox: wx,
          oy: wy,
          life: Math.random() * 4.5,
          maxLife: 3.4 + Math.random() * 1.8,
          drift: (Math.random() - 0.35) * 0.14,
        });
      }
    }
    const pos = new Float32Array(this.smokePoints.length * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xf4eee2,
      size: 0.24,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      map: this.createSoftDotTexture(),
    });
    this.smokeSystem = new THREE.Points(geo, mat);
    this.smokeSystem.position.z = 0.26;
    this.particleGroup.add(this.smokeSystem);
  }

  rebuildWeatherParticles() {
    if (this.weatherSystem) {
      this.particleGroup.remove(this.weatherSystem);
      this.weatherSystem.geometry.dispose();
      this.weatherSystem.material.dispose();
      this.weatherSystem = null;
    }

    const isSnow = this.currentBiome === "winter" || this.env.showSnowflakes;
    const isNight = this.env.nightFactor > 0.42;
    const isForest = this.currentBiome === "forest" || this.currentBiome === "castle";
    const isSpringMeadow = this.currentBiome === "meadow" && !isSnow;

    let count = 140;
    let color = 0xfff8e6;
    let size = 0.13;
    let opacity = 0.65;

    if (isSnow) {
      count = 240;
      color = 0xffffff;
      size = 0.16;
      opacity = 0.85;
    } else if (isNight) {
      // Warm golden fireflies dancing across the village at night
      count = 95;
      color = 0xffdc72;
      size = 0.18;
      opacity = 0.82;
    } else if (isForest) {
      count = 75;
      color = 0xd98a3c;
      size = 0.15;
      opacity = 0.72;
    } else if (isSpringMeadow) {
      count = 85;
      color = 0xf8d8de;
      size = 0.12;
      opacity = 0.68;
    } else {
      count = 65;
      color = 0xfbf2d6;
      size = 0.09;
      opacity = 0.42;
    }

    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * this.mapWidthWorld * 1.1;
      pos[i * 3 + 1] = (Math.random() - 0.5) * this.mapHeightWorld * 1.1;
      pos[i * 3 + 2] = 0.35 + Math.random() * 1.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      map: this.createSoftDotTexture(),
    });
    this.weatherSystem = new THREE.Points(geo, mat);
    this.weatherSystem.userData = { isSnow, isNight, isForest, count };
    this.particleGroup.add(this.weatherSystem);
  }

  rebuildBirds() {
    while (this.birdGroup.children.length) {
      this.birdGroup.remove(this.birdGroup.children[0]);
    }
    const birdMat = new THREE.LineBasicMaterial({ color: 0x3b2c20, transparent: true, opacity: 0.52 });
    const count = this.currentBiome === "kingdom" ? 6 : 3;
    for (let i = 0; i < count; i++) {
      const pts = [
        new THREE.Vector3(-0.14, 0.05, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.14, 0.05, 0),
      ];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), birdMat);
      line.position.set(
        (Math.random() - 0.5) * this.mapWidthWorld,
        (Math.random() - 0.35) * this.mapHeightWorld,
        0.95 + Math.random() * 0.6
      );
      line.userData = {
        speed: 0.42 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
      };
      this.birdGroup.add(line);
    }
  }

  createSoftDotTexture() {
    if (this._dotTex) return this._dotTex;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this._dotTex = new THREE.CanvasTexture(c);
    return this._dotTex;
  }

  setEnvironment(env) {
    const prevNight = this.env.nightFactor > 0.42;
    const prevSnow = this.env.showSnowflakes;
    this.env = env;
    if (this.material) {
      this.material.uniforms.uDayFactor.value = env.dayFactor;
      this.material.uniforms.uNightFactor.value = env.nightFactor;
      this.material.uniforms.uGoldenFactor.value = env.goldenFactor;
      this.material.uniforms.uCloudCover.value = (env.cloudCover || 25) / 100;
    }
    if (this.scene) {
      this.scene.background = new THREE.Color(env.nightFactor > 0.45 ? 0x111722 : 0x1c150f);
    }
    if (prevNight !== (env.nightFactor > 0.42) || prevSnow !== env.showSnowflakes) {
      this.rebuildWeatherParticles();
    }
    this.birdGroup.visible = env.nightFactor < 0.55 && env.condition !== "storm";
  }

  projectNormalizedToScreen(nx, ny) {
    if (!this.camera || !this.container) return { x: -9999, y: -9999, visible: false };
    const wx = (nx - 0.5) * this.mapWidthWorld;
    const wy = (0.5 - ny) * this.mapHeightWorld;
    const v = new THREE.Vector3(wx, wy, 0.14);
    v.project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1 && v.x >= -1.18 && v.x <= 1.18 && v.y >= -1.18 && v.y <= 1.18,
    };
  }

  getZoomRatio() {
    return this.curZoom / Math.max(0.1, this.computeFitZoom());
  }

  resize() {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    const minZ = this.computeFitZoom();
    if (this.targetZoom < minZ) this.targetZoom = minZ;
    if (this.curZoom < minZ) this.curZoom = minZ;
    this.clampTarget();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const tick = () => {
      if (!this.running) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      this.update(elapsed, dt);
      this.renderer.render(this.scene, this.camera);
      if (this.onFrameCallback) this.onFrameCallback(this.mouseTiltX, this.mouseTiltY);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  update(elapsed, dt) {
    if (this.material) this.material.uniforms.uTime.value = elapsed;

    // Smooth camera pan/zoom damping
    const k = Math.min(1, dt * 8.5);
    const minZ = this.computeFitZoom();
    this.curX += (this.targetX - this.curX) * k;
    this.curY += (this.targetY - this.curY) * k;
    this.curZoom = Math.max(minZ, this.curZoom + (this.targetZoom - this.curZoom) * k);

    // Subtle living 2.5D tilt parallax — damped when zoomed out so background edges never peek in
    const zoomMargin = Math.min(1, Math.max(0, (this.curZoom / Math.max(0.1, minZ) - 1) * 1.6));
    const tiltAmt = (this.isDragging ? 0.04 : 0.16) * (0.28 + 0.72 * zoomMargin);
    const camX = this.curX + this.mouseTiltX * tiltAmt;
    const camY = this.curY - this.mouseTiltY * tiltAmt * 0.7;
    this.camera.position.set(camX, camY, this.baseCameraZ / Math.max(0.45, this.curZoom));
    this.camera.lookAt(this.curX, this.curY, 0);

    // Animate chimney smoke plumes
    if (this.smokeSystem && this.smokePoints.length > 0) {
      const attr = this.smokeSystem.geometry.getAttribute("position");
      for (let i = 0; i < this.smokePoints.length; i++) {
        const sp = this.smokePoints[i];
        sp.life += dt;
        if (sp.life > sp.maxLife) sp.life = 0;
        const p = sp.life / sp.maxLife;
        attr.setXYZ(
          i,
          sp.ox + p * sp.drift * 4.5 + Math.sin(elapsed * 1.4 + i) * 0.06 * p,
          sp.oy + p * 0.85,
          0.12 + p * 0.45
        );
      }
      attr.needsUpdate = true;
    }

    // Animate weather/biome particles
    if (this.weatherSystem) {
      const { isSnow, isNight, isForest, count } = this.weatherSystem.userData;
      const attr = this.weatherSystem.geometry.getAttribute("position");
      const hw = this.mapWidthWorld * 0.56;
      const hh = this.mapHeightWorld * 0.56;
      for (let i = 0; i < count; i++) {
        let x = attr.getX(i);
        let y = attr.getY(i);
        if (isSnow) {
          y -= 0.48 * dt;
          x += Math.sin(elapsed + i) * 0.14 * dt;
        } else if (isNight) {
          x += Math.sin(elapsed * 0.8 + i * 1.7) * 0.18 * dt;
          y += Math.cos(elapsed * 0.7 + i * 2.1) * 0.14 * dt;
        } else if (isForest) {
          y -= 0.24 * dt;
          x += Math.sin(elapsed * 1.1 + i) * 0.22 * dt;
        } else {
          x += 0.12 * dt;
          y += Math.sin(elapsed * 0.9 + i) * 0.1 * dt;
        }
        if (y < -hh) y = hh;
        if (y > hh) y = -hh;
        if (x < -hw) x = hw;
        if (x > hw) x = -hw;
        attr.setXYZ(i, x, y, attr.getZ(i));
      }
      attr.needsUpdate = true;
    }

    // Animate gliding birds
    if (this.birdGroup.visible) {
      for (const b of this.birdGroup.children) {
        b.position.x += b.userData.speed * dt;
        b.position.y += Math.sin(elapsed * 1.3 + b.userData.phase) * 0.08 * dt;
        const flap = Math.sin(elapsed * 6.5 + b.userData.phase) * 0.04;
        const pos = b.geometry.getAttribute("position");
        pos.setY(0, 0.04 + flap);
        pos.setY(2, 0.04 + flap);
        pos.needsUpdate = true;
        if (b.position.x > this.mapWidthWorld * 0.6) {
          b.position.x = -this.mapWidthWorld * 0.6;
          b.position.y = (Math.random() - 0.35) * this.mapHeightWorld * 0.8;
        }
      }
    }
  }
}
