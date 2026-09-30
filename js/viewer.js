/**
 * viewer.js — Three.js 场景、相机、灯光、OrbitControls、GLTFLoader
 * 米白影棚背景：地面网格 + 环境光 + 方向光；模型/点云居中自动取景。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let renderer, scene, camera, controls;
let currentModel = null;
const loader = new GLTFLoader();

/** 初始化渲染器 / 场景 / 相机 / 灯光 / 背景，开始渲染循环 */
export function initViewer(canvas) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf5f2ec);

  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
  camera.position.set(0, 1.2, 8);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 灯光：顶点着色模型偏暗，需要较强环境光 + 方向光 + 补光
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(5, 10, 7.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xcfe0ff, 0.5);
  fill.position.set(-6, 4, -5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.35);
  rim.position.set(0, -2, -6);
  scene.add(rim);

  buildStudio();

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 0.1;
  controls.maxDistance = 200;
  controls.target.set(0, 0, 0);

  resize();
  window.addEventListener('resize', resize);
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

/** 米白影棚背景：地面网格 */
function buildStudio() {
  const grid = new THREE.GridHelper(100, 100, 0xcfc8bc, 0xe6e0d5);
  grid.position.y = -1.2;
  scene.add(grid);
}

function resize() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

/** 加载 GLB；成功后居中取景并替换旧模型 */
export function loadModel(url) {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        if (currentModel) clearModel();
        currentModel = gltf.scene;
        frameObject(currentModel);
        scene.add(currentModel);
        resolve(gltf);
      },
      undefined,
      () => reject(new Error('模型加载失败，请确认后端返回的是 GLB')),
    );
  });
}

/** 展示本地导入的 GLB 场景对象（已解析，不经过 URL 加载） */
export function showModel(object) {
  if (currentModel) clearModel();
  currentModel = object;
  normalizeObject(object);
  frameObject(object);
  scene.add(object);
}

/** 归一化后的目标尺寸：无论源文件单位如何，都缩放到一致的可视大小 */
const MODEL_SIZE = 10;

/** 展示本地导入的点云对象：归一化尺寸 → 按包围盒设置点大小 → 自动取景 */
export function showPoints(obj) {
  if (currentModel) clearModel();
  currentModel = obj;
  normalizeObject(obj);
  obj.traverse((o) => {
    if (o.isPoints && o.material && o.material.isPointsMaterial) {
      o.material.size = Math.max(MODEL_SIZE * 0.004, 0.001);
      o.material.needsUpdate = true;
    }
  });
  frameObject(obj);
  scene.add(obj);
}

/**
 * 把对象居中并缩放到统一尺寸（点云与 GLB 通用）。
 * 源文件坐标常带原始量级（毫米或大地坐标系，10^4~10^6）或任意单位，
 * 直接按原始 maxDim 取景会让模型过大/过小；这里统一归一到 MODEL_SIZE，
 * 使不同来源的模型/点云展示尺寸一致，并居中于原点。
 */
function normalizeObject(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (!maxDim || !isFinite(maxDim)) return;
  const s = MODEL_SIZE / maxDim;
  obj.position.sub(center);
  obj.scale.multiplyScalar(s);
}

/** 移除并释放当前模型 */
export function clearModel() {
  if (!currentModel) return;
  scene.remove(currentModel);
  disposeObject(currentModel);
  currentModel = null;
}

export function hasModel() {
  return currentModel !== null;
}

/** 用包围盒把模型移到原点并设置合适的相机距离 */
function frameObject(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  obj.position.sub(center);

  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const fov = (camera.fov * Math.PI) / 180;
  // 按最大尺寸反算「刚好装下」的距离，留 1.4× 余量；相机方向归一化，
  // 避免原先 1.7× 再叠加对角线 1.388× 造成的过度拉远。
  const dist = (maxDim / (2 * Math.tan(fov / 2))) * 1.4;
  camera.position.set(0.6, 0.4, 0.95).normalize().multiplyScalar(dist);
  camera.near = Math.max(0.001, dist / 1000);
  camera.far = dist * 200;
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.update();
}

/** 递归释放 geometry / material / texture */
function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        for (const k of Object.keys(m)) {
          if (m[k] && m[k].isTexture) m[k].dispose();
        }
        m.dispose();
      });
    }
  });
}
