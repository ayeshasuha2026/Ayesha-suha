import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AssetFocusId,
  CameraPresetId,
  PumpStatus,
  RiskAssessment,
  SensorReading,
} from '../types/telemetry';

interface FarmScene3DProps {
  reading: SensorReading;
  risk: RiskAssessment;
  pumpStatus: PumpStatus;
  theme: 'light' | 'dark';
  cameraPreset: CameraPresetId;
  selectedAsset: AssetFocusId;
  onSelectAsset: (asset: AssetFocusId) => void;
  onCameraPresetChange?: (preset: CameraPresetId) => void;
  compact?: boolean;
}

interface LiveSceneState {
  reading: SensorReading;
  risk: RiskAssessment;
  pumpStatus: PumpStatus;
  theme: 'light' | 'dark';
  selectedAsset: AssetFocusId;
}

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [6.8, 4.8, 7.4], target: [0.0, 0.7, 0.0] },
  pump: { pos: [2.3, 2.1, 3.2], target: [-0.2, 0.75, 0.2] },
  panel: { pos: [4.2, 2.3, 1.8], target: [2.35, 1.35, -1.0] },
  grounding: { pos: [3.2, 2.4, 3.8], target: [1.3, 0.2, 1.0] },
};

// Reusable math objects outside render loop (Zero GC)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _colorDry = new THREE.Color(0x8d6e4c);
const _colorWet = new THREE.Color(0x3a2d1f);
const _colorTemp = new THREE.Color();
const _colorSkyLight = new THREE.Color(0xe6eef6);
const _colorSkyDark = new THREE.Color(0x0d1526);

function createSoilTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7c6244';
  ctx.fillRect(0, 0, 512, 512);

  // Organic soil grain & furrow bands
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 3.5;
    const shade = Math.random() > 0.5 ? 'rgba(40,28,16,0.16)' : 'rgba(180,152,118,0.12)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(42, 30, 18, 0.14)';
  ctx.lineWidth = 6;
  for (let y = 16; y < 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPanelFaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  // Brushed industrial cabinet door
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 368);

  // Header nameplate
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(28, 24, 200, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FARMLIFE SSR-30', 128, 50);

  // Analog meter windows
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(32, 84, 88, 64);
  ctx.fillRect(136, 84, 88, 64);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(38, 90, 76, 52);
  ctx.fillRect(142, 90, 76, 52);

  // Gauge arcs
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(76, 134, 24, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(180, 134, 24, Math.PI, 0);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('VOLT', 76, 108);
  ctx.fillText('LEAK mA', 180, 108);

  // High voltage warning triangle
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(128, 178);
  ctx.lineTo(166, 242);
  ctx.lineTo(90, 242);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('⚡', 128, 234);

  // Ventilation louvers
  ctx.fillStyle = '#475569';
  for (let y = 278; y < 346; y += 12) {
    ctx.fillRect(42, y, 172, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const FarmScene3D: React.FC<FarmScene3DProps> = ({
  reading,
  risk,
  pumpStatus,
  theme,
  cameraPreset,
  selectedAsset,
  onSelectAsset,
  onCameraPresetChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const liveRef = useRef<LiveSceneState>({
    reading,
    risk,
    pumpStatus,
    theme,
    selectedAsset,
  });
  liveRef.current = { reading, risk, pumpStatus, theme, selectedAsset };

  const cameraTargetRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
  });

  const onSelectAssetRef = useRef(onSelectAsset);
  onSelectAssetRef.current = onSelectAsset;
  const onPresetChangeRef = useRef(onCameraPresetChange);
  onPresetChangeRef.current = onCameraPresetChange;

  // Trigger smooth camera transition when preset prop changes
  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraPreset];
    if (preset) {
      cameraTargetRef.current.pos.set(...preset.pos);
      cameraTargetRef.current.target.set(...preset.target);
      cameraTargetRef.current.active = true;
    }
  }, [cameraPreset]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL probe (only scales rendering cost, never scene content)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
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

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialBg = liveRef.current.theme === 'dark' ? _colorSkyDark : _colorSkyLight;
    scene.background = initialBg.clone();
    scene.fog = new THREE.FogExp2(initialBg.getHex(), 0.032);

    // Procedural Studio Environment Map for metallic & water reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 2.6;
    controls.maxDistance = 18;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.update();

    // Cancel scripted camera glide if user grabs controls
    const onControlStart = () => {
      cameraTargetRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Warm/Cool Agricultural Daylight Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x5c4732, 0.78);
    hemiLight.position.set(0, 20, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.85);
    keyLight.position.set(8, 12, 7);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 35;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-7, 6, -8);
    scene.add(rimLight);

    // Track disposables
    const disposables: Array<{ dispose: () => void }> = [envRT];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    // ---------------- 1. FARM TERRAIN & MOISTURE-REACTIVE SOIL ----------------
    const soilTex = track(createSoilTexture());
    soilTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const terrainGeo = track(new THREE.CircleGeometry(28, 64));
    terrainGeo.rotateX(-Math.PI / 2);
    const soilMat = track(
      new THREE.MeshStandardMaterial({
        map: soilTex,
        color: 0x8d6e4c,
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    const terrainMesh = new THREE.Mesh(terrainGeo, soilMat);
    terrainMesh.receiveShadow = true;
    scene.add(terrainMesh);

    // Moisture sheen puddle ring around pump pad
    const wetPatchGeo = track(new THREE.RingGeometry(0.95, 3.6, 48));
    wetPatchGeo.rotateX(-Math.PI / 2);
    const wetPatchMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2b2219,
        roughness: 0.18,
        metalness: 0.15,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const wetPatch = new THREE.Mesh(wetPatchGeo, wetPatchMat);
    wetPatch.position.set(0.3, 0.015, 0.3);
    scene.add(wetPatch);

    // Concrete Pump Plinth Pad
    const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.05 }));
    const padGeo = track(new THREE.BoxGeometry(2.6, 0.16, 2.0));
    const pumpPad = new THREE.Mesh(padGeo, concreteMat);
    pumpPad.position.set(0.0, 0.08, 0.1);
    pumpPad.receiveShadow = true;
    pumpPad.castShadow = true;
    scene.add(pumpPad);

    // ---------------- 2. WATER SOURCE (BOREWELL SUMP & IRRIGATION CANAL) ----------------
    const waterGroup = new THREE.Group();
    waterGroup.position.set(-2.7, 0, 0.2);

    const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.05 }));
    // Sump outer circular masonry wall
    const sumpWallGeo = track(new THREE.CylinderGeometry(1.35, 1.42, 0.55, 28, 1, true));
    const sumpWall = new THREE.Mesh(sumpWallGeo, stoneMat);
    sumpWall.position.y = 0.275;
    sumpWall.castShadow = true;
    sumpWall.receiveShadow = true;
    waterGroup.add(sumpWall);

    // Sump rim cap
    const sumpRimGeo = track(new THREE.TorusGeometry(1.35, 0.11, 12, 32));
    sumpRimGeo.rotateX(Math.PI / 2);
    const sumpRim = new THREE.Mesh(sumpRimGeo, concreteMat);
    sumpRim.position.y = 0.55;
    sumpRim.castShadow = true;
    waterGroup.add(sumpRim);

    // Sump inner dark floor
    const sumpFloorGeo = track(new THREE.CircleGeometry(1.33, 28));
    sumpFloorGeo.rotateX(-Math.PI / 2);
    const sumpFloorMat = track(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 1 }));
    const sumpFloor = new THREE.Mesh(sumpFloorGeo, sumpFloorMat);
    sumpFloor.position.y = 0.03;
    waterGroup.add(sumpFloor);

    // Animated translucent water surface inside sump
    const waterGeo = track(new THREE.CircleGeometry(1.28, 32));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.86,
      })
    );
    const sumpWater = new THREE.Mesh(waterGeo, waterMat);
    sumpWater.position.y = 0.4;
    waterGroup.add(sumpWater);

    // Irrigation discharge trough/channel leading to crops
    const troughMat = track(new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.88 }));
    const troughBaseGeo = track(new THREE.BoxGeometry(0.85, 0.08, 4.4));
    const troughBase = new THREE.Mesh(troughBaseGeo, troughMat);
    troughBase.position.set(1.35, 0.05, 2.8);
    troughBase.receiveShadow = true;
    waterGroup.add(troughBase);

    const troughWallGeo = track(new THREE.BoxGeometry(0.1, 0.24, 4.4));
    const troughLeft = new THREE.Mesh(troughWallGeo, troughMat);
    troughLeft.position.set(0.95, 0.14, 2.8);
    const troughRight = new THREE.Mesh(troughWallGeo, troughMat);
    troughRight.position.set(1.75, 0.14, 2.8);
    waterGroup.add(troughLeft, troughRight);

    const canalWaterGeo = track(new THREE.PlaneGeometry(0.7, 4.3));
    canalWaterGeo.rotateX(-Math.PI / 2);
    const canalWater = new THREE.Mesh(canalWaterGeo, waterMat);
    canalWater.position.set(1.35, 0.14, 2.8);
    waterGroup.add(canalWater);

    scene.add(waterGroup);

    // ---------------- 3. COMPOSITE 9-PART IRRIGATION PUMP ASSEMBLY ----------------
    const pumpGroup = new THREE.Group();
    pumpGroup.position.set(-0.2, 0.16, 0.1);

    const castIronMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.72 }));
    const motorEnamelMat = track(new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.34, metalness: 0.45 }));
    const brassMat = track(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.3, metalness: 0.85 }));
    const pipeSteelMat = track(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.88 }));

    // Part 1: Cast-iron motor skid baseplate
    const baseSkid = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.1, 0.78)), castIronMat);
    baseSkid.position.y = 0.05;
    baseSkid.castShadow = true;
    pumpGroup.add(baseSkid);

    // Part 2: Motor mounting feet
    const footGeo = track(new THREE.BoxGeometry(0.65, 0.12, 0.52));
    const motorFeet = new THREE.Mesh(footGeo, castIronMat);
    motorFeet.position.set(0.22, 0.16, 0);
    motorFeet.castShadow = true;
    pumpGroup.add(motorFeet);

    // Part 3: Main electric motor stator cylinder
    const statorGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.76, 24));
    statorGeo.rotateZ(Math.PI / 2);
    const stator = new THREE.Mesh(statorGeo, motorEnamelMat);
    stator.position.set(0.24, 0.48, 0);
    stator.castShadow = true;
    pumpGroup.add(stator);

    // Part 4: Cooling ribs along motor housing
    const ribGeo = track(new THREE.TorusGeometry(0.33, 0.018, 8, 24));
    ribGeo.rotateY(Math.PI / 2);
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(ribGeo, motorEnamelMat);
      rib.position.set(0.24 + i * 0.12, 0.48, 0);
      pumpGroup.add(rib);
    }

    // Part 5: Rear cooling fan shroud + spinning blades
    const shroudGeo = track(new THREE.CylinderGeometry(0.3, 0.32, 0.18, 20, 1, true));
    shroudGeo.rotateZ(Math.PI / 2);
    const shroud = new THREE.Mesh(shroudGeo, castIronMat);
    shroud.position.set(0.7, 0.48, 0);
    pumpGroup.add(shroud);

    const fanHub = new THREE.Group();
    fanHub.position.set(0.72, 0.48, 0);
    const bladeGeo = track(new THREE.BoxGeometry(0.02, 0.46, 0.08));
    const blade1 = new THREE.Mesh(bladeGeo, pipeSteelMat);
    const blade2 = new THREE.Mesh(bladeGeo, pipeSteelMat);
    blade2.rotation.x = Math.PI / 2;
    const hubCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12)), brassMat);
    hubCap.rotation.z = Math.PI / 2;
    fanHub.add(blade1, blade2, hubCap);
    pumpGroup.add(fanHub);

    // Part 6: Top terminal junction box (leakage point!)
    const jBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.16, 0.22)), castIronMat);
    jBox.position.set(0.22, 0.85, 0);
    jBox.castShadow = true;
    pumpGroup.add(jBox);

    // Part 7: Centrifugal volute pump casing
    const voluteGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 24));
    voluteGeo.rotateZ(Math.PI / 2);
    const volute = new THREE.Mesh(voluteGeo, brassMat);
    volute.position.set(-0.34, 0.48, 0);
    volute.castShadow = true;
    pumpGroup.add(volute);

    // Coupling shaft between motor and volute
    const shaftGeo = track(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 16));
    shaftGeo.rotateZ(Math.PI / 2);
    const shaft = new THREE.Mesh(shaftGeo, pipeSteelMat);
    shaft.position.set(-0.18, 0.48, 0);
    pumpGroup.add(shaft);

    // Part 8: Curved Suction Pipe into Borewell Sump
    const suctionCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, 0.48, 0),
      new THREE.Vector3(-1.35, 0.48, 0.05),
      new THREE.Vector3(-2.35, 0.48, 0.1),
      new THREE.Vector3(-2.5, 0.25, 0.1),
      new THREE.Vector3(-2.5, -0.1, 0.1),
    ]);
    const suctionPipe = new THREE.Mesh(track(new THREE.TubeGeometry(suctionCurve, 32, 0.09, 14, false)), pipeSteelMat);
    suctionPipe.castShadow = true;
    pumpGroup.add(suctionPipe);

    // Part 9: Discharge Riser & Elbow pouring into canal
    const dischargeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.78, 0),
      new THREE.Vector3(-0.34, 1.32, 0),
      new THREE.Vector3(-0.65, 1.48, 0.35),
      new THREE.Vector3(-1.12, 1.38, 0.78),
    ]);
    const dischargePipe = new THREE.Mesh(track(new THREE.TubeGeometry(dischargeCurve, 28, 0.075, 14, false)), pipeSteelMat);
    dischargePipe.castShadow = true;
    pumpGroup.add(dischargePipe);

    scene.add(pumpGroup);

    // Animated Water Jet Droplets (InstancedMesh)
    const DROP_COUNT = 36;
    const dropGeo = track(new THREE.SphereGeometry(0.045, 8, 8));
    const dropMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.85,
      })
    );
    const waterDrops = new THREE.InstancedMesh(dropGeo, dropMat, DROP_COUNT);
    waterDrops.frustumCulled = false;
    scene.add(waterDrops);

    // ---------------- 4. COMPOSITE 8-PART ELECTRICAL CONTROL PANEL & EARTHING ----------------
    const panelGroup = new THREE.Group();
    panelGroup.position.set(2.35, 0, -1.0);

    // Panel concrete footing
    const panelFooting = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 0.14, 0.65)), concreteMat);
    panelFooting.position.y = 0.07;
    panelFooting.receiveShadow = true;
    panelGroup.add(panelFooting);

    // Galvanized mounting post
    const postMat = track(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.8 }));
    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.065, 1.65, 16)), postMat);
    post.position.y = 0.88;
    post.castShadow = true;
    panelGroup.add(post);

    // Enclosure cabinet with procedural meter texture
    const panelFaceTex = track(createPanelFaceTexture());
    panelFaceTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const cabinetSideMat = track(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.6 }));
    const cabinetFrontMat = track(new THREE.MeshStandardMaterial({ map: panelFaceTex, roughness: 0.32, metalness: 0.45 }));
    const cabinet = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.68, 0.92, 0.34)),
      [cabinetSideMat, cabinetSideMat, cabinetSideMat, cabinetSideMat, cabinetFrontMat, cabinetSideMat]
    );
    cabinet.position.set(0, 1.38, 0.06);
    cabinet.castShadow = true;
    panelGroup.add(cabinet);

    // Slanted rain hood
    const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.05, 0.42)), postMat);
    hood.position.set(0, 1.86, 0.08);
    hood.rotation.x = 0.08;
    hood.castShadow = true;
    panelGroup.add(hood);

    // Rotary Isolator / Emergency Trip Breaker Lever (pivots on fault/trip!)
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.36, 1.32, 0.06);
    const leverArm = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.08, 0.26, 0.07)),
      track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.2 }))
    );
    leverArm.position.set(0.03, 0.1, 0);
    leverPivot.add(leverArm);
    panelGroup.add(leverPivot);

    // Top Status Beacon Lamp
    const beaconBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.08, 0.08, 16)), castIronMat);
    beaconBase.position.set(0, 1.92, 0.06);
    panelGroup.add(beaconBase);

    const beaconMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x16a34a,
        emissive: 0x16a34a,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
    );
    const beaconLamp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.058, 0.058, 0.16, 16)), beaconMat);
    beaconLamp.position.set(0, 2.04, 0.06);
    panelGroup.add(beaconLamp);

    scene.add(panelGroup);

    // Armored Power Cable connecting Control Panel -> Pump Terminal Box
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.35, 0.92, -0.94),
      new THREE.Vector3(2.35, 0.14, -0.7),
      new THREE.Vector3(1.4, 0.06, -0.15),
      new THREE.Vector3(0.55, 0.22, 0.1),
      new THREE.Vector3(0.02, 1.0, 0.1),
    ]);
    const cableMat = track(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.15 }));
    const powerCable = new THREE.Mesh(track(new THREE.TubeGeometry(cableCurve, 36, 0.032, 10, false)), cableMat);
    powerCable.castShadow = true;
    scene.add(powerCable);

    // Copper Earthing Rod & Pit
    const earthingGroup = new THREE.Group();
    earthingGroup.position.set(1.55, 0, 1.15);
    const copperMat = track(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.9 }));
    const pitRing = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 18)), concreteMat);
    pitRing.position.y = 0.04;
    const copperRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.48, 12)), copperMat);
    copperRod.position.y = 0.24;
    copperRod.castShadow = true;
    const earthClamp = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.06, 0.08)), brassMat);
    earthClamp.position.y = 0.36;
    earthingGroup.add(pitRing, copperRod, earthClamp);
    scene.add(earthingGroup);

    // Copper grounding wire from Pump Skid to Earthing Rod
    const groundWireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.35, 0.22, 0.45),
      new THREE.Vector3(0.95, 0.06, 0.8),
      new THREE.Vector3(1.55, 0.36, 1.15),
    ]);
    const groundWire = new THREE.Mesh(track(new THREE.TubeGeometry(groundWireCurve, 20, 0.015, 8, false)), copperMat);
    scene.add(groundWire);

    // ---------------- 5. FARM CROPS & BOUNDARY FENCE (INSTANCED) ----------------
    const cropPositions: Array<[number, number]> = [];
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 10; col++) {
        const x = -5.5 + col * 1.15;
        const z = 3.2 + row * 1.25;
        if (Math.abs(x + 1.35) < 0.8) continue; // Keep clear of irrigation channel
        cropPositions.push([x, z]);
      }
    }
    const stalkGeo = track(new THREE.ConeGeometry(0.18, 0.72, 6));
    stalkGeo.translate(0, 0.36, 0);
    const stalkMat = track(new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.78 }));
    const cropInstanced = new THREE.InstancedMesh(stalkGeo, stalkMat, cropPositions.length);
    cropInstanced.castShadow = true;
    cropInstanced.receiveShadow = true;
    cropPositions.forEach(([x, z], i) => {
      const s = 0.82 + ((i * 37) % 30) / 100;
      _vec3A.set(x, 0, z);
      _scale.set(s, s, s);
      _quat.setFromAxisAngle(_vec3B.set(0, 1, 0), (i * 0.7) % Math.PI);
      _mat4.compose(_vec3A, _quat, _scale);
      cropInstanced.setMatrixAt(i, _mat4);
      _colorTemp.setHSL(0.32 + ((i % 5) - 2) * 0.012, 0.62, 0.36 + (i % 3) * 0.04);
      cropInstanced.setColorAt(i, _colorTemp);
    });
    cropInstanced.instanceMatrix.needsUpdate = true;
    if (cropInstanced.instanceColor) cropInstanced.instanceColor.needsUpdate = true;
    cropInstanced.computeBoundingSphere();
    scene.add(cropInstanced);

    // Wooden perimeter fence posts behind pump
    const woodMat = track(new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.9 }));
    const fencePosts = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(0.06, 0.07, 1.05, 8)), woodMat, 9);
    for (let i = 0; i < 9; i++) {
      _vec3A.set(-5.6 + i * 1.4, 0.525, -3.4);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_vec3A, _quat, _scale);
      fencePosts.setMatrixAt(i, _mat4);
    }
    fencePosts.instanceMatrix.needsUpdate = true;
    fencePosts.computeBoundingSphere();
    fencePosts.castShadow = true;
    scene.add(fencePosts);

    const railGeo = track(new THREE.BoxGeometry(11.3, 0.06, 0.05));
    const railTop = new THREE.Mesh(railGeo, woodMat);
    railTop.position.set(0, 0.82, -3.4);
    const railMid = new THREE.Mesh(railGeo, woodMat);
    railMid.position.set(0, 0.45, -3.4);
    scene.add(railTop, railMid);

    // ---------------- 6. STEP-VOLTAGE / GROUND POTENTIAL RISE RINGS & LEAKAGE ARCS ----------------
    const RING_COUNT = 3;
    const hazardRings: THREE.Mesh[] = [];
    const hazardRingMats: THREE.MeshBasicMaterial[] = [];
    const ringGeo = track(new THREE.RingGeometry(0.85, 1.0, 48));
    ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < RING_COUNT; i++) {
      const mat = track(
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.position.set(0.35, 0.025, 0.35);
      scene.add(ring);
      hazardRings.push(ring);
      hazardRingMats.push(mat);
    }

    // Electrical Fault Arcs (LineSegments updated procedurally when leakage is high)
    const ARC_SEGMENTS = 18;
    const arcPositions = new Float32Array(ARC_SEGMENTS * 2 * 3);
    const arcGeo = track(new THREE.BufferGeometry());
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    const arcMat = track(
      new THREE.LineBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0,
      })
    );
    const faultArcs = new THREE.LineSegments(arcGeo, arcMat);
    scene.add(faultArcs);

    // ---------------- 7. RAYCASTING INTERACTION PROXIES ----------------
    const proxyMat = track(new THREE.MeshBasicMaterial({ visible: false }));
    const clickables: THREE.Mesh[] = [];

    const addProxy = (name: AssetFocusId, w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), proxyMat);
      m.position.set(x, y, z);
      m.layers.set(1);
      m.userData.assetId = name;
      scene.add(m);
      clickables.push(m);
    };
    addProxy('pump', 1.8, 1.3, 1.2, -0.2, 0.75, 0.1);
    addProxy('panel', 1.0, 2.2, 0.8, 2.35, 1.1, -1.0);
    addProxy('grounding', 0.9, 0.8, 0.9, 1.55, 0.35, 1.15);
    addProxy('water', 2.8, 0.9, 2.8, -2.7, 0.4, 0.2);

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return; // Ignore orbit drag
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const asset = hits[0].object.userData.assetId as AssetFocusId;
        onSelectAssetRef.current(asset);
        if (asset === 'pump') onPresetChangeRef.current?.('pump');
        else if (asset === 'panel') onPresetChangeRef.current?.('panel');
        else if (asset === 'grounding') onPresetChangeRef.current?.('grounding');
      } else {
        onSelectAssetRef.current(null);
      }
    };

    let lastHoverCheck = 0;
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    // WebGL Context Loss Safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // ResizeObserver for crisp container adaptation
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ---------------- 8. ANIMATION LOOP ----------------
    const clock = new THREE.Clock();
    let fanSpeed = 0;
    let leverAngle = 0;
    let waterFlowAlpha = 1;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const { reading: r, risk: rk, pumpStatus: status, theme: currentTheme } = liveRef.current;

      // Theme-aware sky & fog interpolation
      const targetSky = currentTheme === 'dark' ? _colorSkyDark : _colorSkyLight;
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(targetSky, 0.12);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.lerp(targetSky, 0.12);
      }

      // Smooth damped camera preset transitions
      if (cameraTargetRef.current.active) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraTargetRef.current.pos.x, 5.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraTargetRef.current.pos.y, 5.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraTargetRef.current.pos.z, 5.5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraTargetRef.current.target.x, 5.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraTargetRef.current.target.y, 5.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraTargetRef.current.target.z, 5.5, delta);

        if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.04) {
          cameraTargetRef.current.active = false;
        }
      }
      controls.update();

      // Pump fan & water flow kinematics
      const isRunning = status === 'RUNNING';
      const targetFanSpeed = isRunning ? 16.0 : 0.0;
      fanSpeed = THREE.MathUtils.damp(fanSpeed, targetFanSpeed, 4.0, delta);
      fanHub.rotation.x += fanSpeed * delta;

      // Motor vibration when running or under voltage stress
      const vibAmp = isRunning ? (rk.level === 'Warning' ? 0.004 : 0.0018) : 0;
      pumpGroup.position.y = 0.16 + Math.sin(elapsed * 42) * vibAmp;

      // Water jet droplets arcing from discharge nozzle (-1.32, 1.54, 0.88) into canal
      waterFlowAlpha = THREE.MathUtils.damp(waterFlowAlpha, isRunning ? 1.0 : 0.0, 5.0, delta);
      dropMat.opacity = waterFlowAlpha * 0.88;
      waterDrops.visible = waterFlowAlpha > 0.02;

      if (waterDrops.visible) {
        for (let i = 0; i < DROP_COUNT; i++) {
          const t = ((elapsed * 1.45 + i / DROP_COUNT) % 1);
          const wx = -1.32 - t * 0.24;
          const wy = 1.54 - t * t * 1.38;
          const wz = 0.88 + t * 0.45 + Math.sin(i * 2.1 + elapsed * 8) * 0.03;
          const s = 0.75 + 0.45 * Math.sin(t * Math.PI);
          _vec3A.set(wx, wy, wz);
          _quat.identity();
          _scale.set(s, s, s);
          _mat4.compose(_vec3A, _quat, _scale);
          waterDrops.setMatrixAt(i, _mat4);
        }
        waterDrops.instanceMatrix.needsUpdate = true;
      }

      // Sump water subtle ripple
      sumpWater.position.y = 0.4 + Math.sin(elapsed * 2.4) * 0.008;

      // Soil Moisture visual reactivity
      const moistureNorm = THREE.MathUtils.clamp((r.soilMoisturePct - 15) / 80, 0, 1);
      soilMat.color.copy(_colorDry).lerp(_colorWet, moistureNorm);
      soilMat.roughness = THREE.MathUtils.lerp(0.95, 0.32, moistureNorm);
      wetPatchMat.opacity = THREE.MathUtils.clamp((r.soilMoisturePct - 45) / 55, 0, 0.65);

      // Control panel breaker lever & beacon lamp
      const targetLeverAngle = status === 'TRIPPED' ? -1.35 : status === 'STANDBY' ? -0.65 : 0.0;
      leverAngle = THREE.MathUtils.damp(leverAngle, targetLeverAngle, 12.0, delta);
      leverPivot.rotation.z = leverAngle;

      if (status === 'TRIPPED' || rk.level === 'Critical') {
        const flash = 0.6 + 0.4 * Math.sin(elapsed * 10);
        beaconMat.color.setHex(0xef4444);
        beaconMat.emissive.setHex(0xef4444);
        beaconMat.emissiveIntensity = 1.2 + flash * 1.4;
      } else if (rk.level === 'Warning') {
        beaconMat.color.setHex(0xf59e0b);
        beaconMat.emissive.setHex(0xf59e0b);
        beaconMat.emissiveIntensity = 1.4;
      } else {
        beaconMat.color.setHex(0x16a34a);
        beaconMat.emissive.setHex(0x16a34a);
        beaconMat.emissiveIntensity = status === 'RUNNING' ? 1.25 : 0.35;
      }

      // Step-voltage / Ground Potential Rise Rings
      const hazardStrength = THREE.MathUtils.clamp((r.leakageCurrentMa - 6) / 38, 0, 1);
      const ringColor = rk.level === 'Critical' || status === 'TRIPPED' ? 0xef4444 : 0xf59e0b;
      const maxRadius = Math.max(1.2, Math.min(4.2, rk.stepVoltageRadiusM * 1.35));

      for (let i = 0; i < RING_COUNT; i++) {
        const phase = (elapsed * 0.55 + i / RING_COUNT) % 1;
        const radius = 0.65 + phase * maxRadius;
        hazardRings[i].scale.set(radius, radius, 1);
        hazardRingMats[i].color.setHex(ringColor);
        hazardRingMats[i].opacity = hazardStrength * (1 - phase) * (status === 'TRIPPED' ? 0.32 : 0.72);
      }

      // Electrical leakage sparks near terminal box & earthing pit when energized & leaking
      const showArcs = r.leakageCurrentMa >= 20 && status !== 'TRIPPED';
      faultArcs.visible = showArcs;
      if (showArcs) {
        arcMat.opacity = 0.45 + 0.55 * Math.abs(Math.sin(elapsed * 28));
        const posAttr = arcGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < ARC_SEGMENTS; i++) {
          const sx = i < 9 ? 0.02 : 1.55;
          const sy = i < 9 ? 0.98 : 0.32;
          const sz = i < 9 ? 0.1 : 1.15;
          const jx = (Math.random() - 0.5) * 0.38;
          const jy = (Math.random() - 0.5) * 0.32;
          const jz = (Math.random() - 0.5) * 0.38;
          posAttr.setXYZ(i * 2, sx, sy, sz);
          posAttr.setXYZ(i * 2 + 1, sx + jx, sy + jy, sz + jz);
        }
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800">
        <p className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
          3D WebGL Viewport Unavailable
        </p>
        <p className="text-sm mt-1 max-w-md">
          Hardware acceleration or WebGL context was interrupted. Telemetry monitoring and AI safety controls remain active.
        </p>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full relative select-none" aria-label="3D Agricultural Pump & Electrical Safety Simulation" />;
};
