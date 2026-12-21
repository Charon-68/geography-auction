import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface SpaceGlobeSceneProps {
  /** Incremented on bids/reveals/sold to trigger a brief golden momentum burst */
  pulseKey?: number;
  /** Subtle mode shift: 'cities' (champagne gold) | 'countries' (glacial sapphire-cyan tint) */
  mode?: 'cities' | 'countries';
  /** Zooms slightly closer on setup/splash, pulls back softly during dense tables */
  variant?: 'hero' | 'stage' | 'results';
}

const _tmpVec = new THREE.Vector3();
const _tmpObj = new THREE.Object3D();

function createGlobeTexture(accentHex: string): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian ocean base
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#07090F');
  grad.addColorStop(0.5, '#030508');
  grad.addColorStop(1, '#07090F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle latitude / longitude graticule lines
  ctx.strokeStyle = 'rgba(245, 242, 235, 0.08)';
  ctx.lineWidth = 1;
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = ((lon + 180) / 360) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Stylized continent-like glowing point clusters (deterministic pseudo-random hubs)
  const hubs: [number, number, number][] = [
    // Europe
    [10, 48, 28], [2, 46, 22], [18, 52, 22], [-3, 40, 14], [12, 42, 16], [24, 59, 14],
    // North America
    [-74, 41, 26], [-87, 42, 18], [-118, 34, 24], [-122, 37, 20], [-99, 19, 18], [-80, 26, 14], [-105, 45, 16],
    // South America
    [-46, -23, 20], [-58, -34, 18], [-74, 4, 14], [-77, -12, 14], [-43, -15, 12], [-70, -33, 12],
    // Asia
    [139, 36, 28], [121, 31, 28], [116, 40, 24], [104, 1, 20], [77, 28, 26], [73, 19, 24], [127, 37, 20], [100, 14, 18], [55, 25, 20], [37, 56, 22], [29, 41, 18],
    // Africa
    [31, 30, 18], [3, 6, 16], [18, -34, 16], [37, -1, 14], [-7, 33, 14], [28, -26, 16],
    // Oceania
    [151, -34, 18], [145, -38, 15], [175, -37, 12], [115, -32, 11],
  ];

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const [lon, lat, count] of hubs) {
    const cx = ((lon + 180) / 360) * w;
    const cy = ((90 - lat) / 180) * h;
    // Soft regional glow
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 38);
    glow.addColorStop(0, accentHex === '#5AC8FA' ? 'rgba(90,200,250,0.22)' : 'rgba(212,175,55,0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 38, 0, Math.PI * 2);
    ctx.fill();

    // Crisp city light dots
    for (let i = 0; i < count; i++) {
      const rx = cx + (rand() - 0.5) * 44;
      const ry = cy + (rand() - 0.5) * 26;
      const r = 0.8 + rand() * 1.9;
      ctx.fillStyle = i < 3 ? '#FFFFFF' : accentHex;
      ctx.globalAlpha = 0.45 + rand() * 0.5;
      ctx.beginPath();
      ctx.arc(rx, ry, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Equator delicate bright rule
  ctx.strokeStyle = accentHex === '#5AC8FA' ? 'rgba(90,200,250,0.28)' : 'rgba(212,175,55,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function createStarSprite(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(245,242,235,0.75)');
  grad.addColorStop(0.55, 'rgba(180,200,255,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function SpaceGlobeScene({
  pulseKey = 0,
  mode = 'cities',
  variant = 'hero',
}: SpaceGlobeSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  const variantRef = useRef(variant);
  const spinBoostRef = useRef(0);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    variantRef.current = variant;
  }, [variant]);

  useEffect(() => {
    if (pulseKey > 0) {
      spinBoostRef.current = Math.min(2.6, spinBoostRef.current + 1.1);
    }
  }, [pulseKey]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.fog = new THREE.FogExp2(0x000000, 0.032);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);
    camera.position.set(0, 0.4, 9.2);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    // Studio environment map for crisp metallic gimbal reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // Balanced warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xaec8ff, 0x1a1409, 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe7b3, 2.2);
    keyLight.position.set(6, 5, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x64b5f6, 1.4);
    rimLight.position.set(-7, -3, -6);
    scene.add(rimLight);

    // Composite Multi-Part Meridian Globe Assembly (THREE.Group)
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const cityTex = createGlobeTexture('#D4AF37');
    const countryTex = createGlobeTexture('#5AC8FA');
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    cityTex.anisotropy = maxAniso;
    countryTex.anisotropy = maxAniso;

    // 1. Primary Core Sphere
    const coreGeo = new THREE.SphereGeometry(2.05, 64, 48);
    const coreMat = new THREE.MeshPhysicalMaterial({
      map: modeRef.current === 'countries' ? countryTex : cityTex,
      roughness: 0.38,
      metalness: 0.45,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      emissive: new THREE.Color(0x0c111d),
      emissiveIntensity: 0.35,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    globeGroup.add(coreMesh);

    // 2. Subtle Atmospheric Rim Shell
    const atmoGeo = new THREE.SphereGeometry(2.2, 48, 36);
    const atmoMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#D4AF37'),
      transparent: true,
      opacity: 0.08,
      roughness: 0.15,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const atmoMesh = new THREE.Mesh(atmoGeo, atmoMat);
    atmoMesh.renderOrder = 2;
    globeGroup.add(atmoMesh);

    // 3. Outer Brushed Metal Meridian Gimbal Ring
    const outerRingGeo = new THREE.TorusGeometry(2.68, 0.028, 20, 128);
    const metalMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#D4AF37'),
      metalness: 0.94,
      roughness: 0.22,
      clearcoat: 0.6,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, metalMat);
    outerRing.rotation.x = Math.PI * 0.42;
    outerRing.rotation.y = Math.PI * 0.14;
    globeGroup.add(outerRing);

    // 4. Inner Tilted Secondary Orbital Ring (contrasting matte steel)
    const innerRingGeo = new THREE.TorusGeometry(2.44, 0.014, 16, 128);
    const steelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#C8D4E6'),
      metalness: 0.85,
      roughness: 0.42,
      transparent: true,
      opacity: 0.55,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, steelMat);
    innerRing.rotation.x = Math.PI * 0.58;
    innerRing.rotation.z = -Math.PI * 0.22;
    globeGroup.add(innerRing);

    // 5. Third Precision Polar Meridian Ring
    const polarRingGeo = new THREE.TorusGeometry(2.86, 0.012, 12, 128);
    const polarRing = new THREE.Mesh(polarRingGeo, steelMat);
    polarRing.rotation.y = Math.PI * 0.35;
    globeGroup.add(polarRing);

    // 6. Instanced Degree Tick Marks around the Outer Gimbal
    const tickCount = 72;
    const tickGeo = new THREE.BoxGeometry(0.016, 0.09, 0.016);
    const tickMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F5F2EB'),
      metalness: 0.9,
      roughness: 0.25,
    });
    const ticks = new THREE.InstancedMesh(tickGeo, tickMat, tickCount);
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 6 === 0;
      _tmpObj.position.set(Math.cos(a) * 2.68, Math.sin(a) * 2.68, 0);
      _tmpObj.rotation.set(0, 0, a - Math.PI / 2);
      _tmpObj.scale.set(major ? 1.5 : 0.9, major ? 1.8 : 0.85, 1);
      _tmpObj.updateMatrix();
      ticks.setMatrixAt(i, _tmpObj.matrix);
    }
    ticks.computeBoundingSphere();
    outerRing.add(ticks);

    // 7. Orbiting Beacon Satellites (3 distinct accents)
    const satGeo = new THREE.OctahedronGeometry(0.068, 0);
    const satMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFFFFF'),
      emissive: new THREE.Color('#E5C55C'),
      emissiveIntensity: 1.5,
      roughness: 0.15,
      metalness: 0.8,
    });
    const satA = new THREE.Mesh(satGeo, satMat);
    const satB = new THREE.Mesh(satGeo, satMat);
    const satC = new THREE.Mesh(satGeo, satMat);
    globeGroup.add(satA, satB, satC);

    // Deep 3D Twinkling Starfield
    const starCount = 1200;
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color('#FFFFFF'),
      new THREE.Color('#DCEBFF'),
      new THREE.Color('#F9E8B8'),
      new THREE.Color('#B5D0FF'),
    ];
    for (let i = 0; i < starCount; i++) {
      const r = 14 + Math.random() * 44;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi) - 6;
      const c = palette[Math.floor(Math.random() * palette.length)];
      starColors[i * 3] = c.r;
      starColors[i * 3 + 1] = c.g;
      starColors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starSprite = createStarSprite();
    const starMat = new THREE.PointsMaterial({
      size: 0.24,
      map: starSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Pointer parallax tracking (normalized -1..1)
    let targetMouseX = 0;
    let targetMouseY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      targetMouseY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const goldColor = new THREE.Color('#D4AF37');
    const cyanColor = new THREE.Color('#5AC8FA');
    const goldEmissive = new THREE.Color('#E5C55C');
    const cyanEmissive = new THREE.Color('#64D2FF');

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += delta;

      // Damped mouse parallax
      smoothMouseX = THREE.MathUtils.damp(smoothMouseX, targetMouseX, 3.2, delta);
      smoothMouseY = THREE.MathUtils.damp(smoothMouseY, targetMouseY, 3.2, delta);

      // Decay momentum boost from bids/reveals
      spinBoostRef.current = THREE.MathUtils.damp(spinBoostRef.current, 0, 2.2, delta);

      // Target globe framing by active view
      const v = variantRef.current;
      const targetX = v === 'hero' ? -1.9 : v === 'stage' ? 0 : 0;
      const targetY = v === 'hero' ? 0.1 : v === 'stage' ? 0.25 : 0.7;
      const targetScale = v === 'hero' ? 1.0 : v === 'stage' ? 1.08 : 0.88;

      globeGroup.position.x = THREE.MathUtils.damp(
        globeGroup.position.x,
        targetX + smoothMouseX * 0.42,
        2.5,
        delta
      );
      globeGroup.position.y = THREE.MathUtils.damp(
        globeGroup.position.y,
        targetY - smoothMouseY * 0.3,
        2.5,
        delta
      );
      const nextScale = THREE.MathUtils.damp(
        globeGroup.scale.x,
        targetScale + spinBoostRef.current * 0.04,
        3.5,
        delta
      );
      globeGroup.scale.setScalar(nextScale);

      // Mode color & texture sync
      const isCountries = modeRef.current === 'countries';
      const targetAccent = isCountries ? cyanColor : goldColor;
      const targetEmissive = isCountries ? cyanEmissive : goldEmissive;
      const desiredTex = isCountries ? countryTex : cityTex;
      if (coreMat.map !== desiredTex) {
        coreMat.map = desiredTex;
        coreMat.needsUpdate = true;
      }
      metalMat.color.lerp(targetAccent, Math.min(1, delta * 3.5));
      atmoMat.color.lerp(targetAccent, Math.min(1, delta * 3.5));
      satMat.emissive.lerp(targetEmissive, Math.min(1, delta * 3.5));

      // Continuous graceful rotation + boost
      coreMesh.rotation.y += delta * (0.14 + spinBoostRef.current * 0.55);
      outerRing.rotation.z += delta * (0.09 + spinBoostRef.current * 0.25);
      innerRing.rotation.y -= delta * (0.16 + spinBoostRef.current * 0.3);
      polarRing.rotation.z += delta * 0.05;

      // Orbiting satellites
      const a1 = elapsed * 0.65;
      satA.position.set(Math.cos(a1) * 2.68, Math.sin(a1) * 0.85, Math.sin(a1) * 2.52);
      const a2 = elapsed * -0.48 + 2.1;
      satB.position.set(Math.cos(a2) * 2.44, Math.sin(a2) * 1.95, Math.cos(a2) * 1.4);
      const a3 = elapsed * 0.38 + 4.3;
      satC.position.set(Math.sin(a3) * 2.86, Math.cos(a3) * 2.86 * 0.4, Math.cos(a3) * 2.6);

      // Gentle twinkling parallax starfield
      stars.rotation.y = elapsed * 0.012 + smoothMouseX * 0.08;
      stars.rotation.x = smoothMouseY * 0.06;
      starMat.opacity = 0.78 + Math.sin(elapsed * 1.8) * 0.14;

      // Subtle camera breathing
      _tmpVec.set(smoothMouseX * 0.5, 0.35 - smoothMouseY * 0.3, 9.2);
      camera.position.lerp(_tmpVec, Math.min(1, delta * 2.0));
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      coreGeo.dispose();
      coreMat.dispose();
      atmoGeo.dispose();
      atmoMat.dispose();
      outerRingGeo.dispose();
      innerRingGeo.dispose();
      polarRingGeo.dispose();
      metalMat.dispose();
      steelMat.dispose();
      tickGeo.dispose();
      tickMat.dispose();
      satGeo.dispose();
      satMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      starSprite.dispose();
      cityTex.dispose();
      countryTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none bg-black"
    />
  );
}
