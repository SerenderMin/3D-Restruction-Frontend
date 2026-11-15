/**
 * pointcloud.js — 本地 3D 文件导入与解析（不依赖后端、不触碰 DOM）
 * 支持 PLY / PCD / XYZ / TXT / CSV / GLB，统一返回 { object, kind, count }：
 *   object — THREE.Points 或 THREE.Group（GLB 场景）
 *   kind   — 'points'（交给 viewer.showPoints）| 'model'（交给 viewer.showModel）
 *   count  — 点数量（仅 points 有意义，model 恒为 0）
 * PLY/PCD 复用 Three.js 自带 loader 的 parse()，输入与 load() 一致的 ArrayBuffer；
 * XYZ/TXT/CSV 为轻量文本解析器（x y z [i] [r g b]，# 开头为注释行）；
 * GLB 用 GLTFLoader.parseAsync 直接解析 ArrayBuffer（GLB 资源内嵌，无需外部路径）。
 */
import * as THREE from 'three';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { PCDLoader } from 'three/addons/loaders/PCDLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const INK = 0x3a362f; // 与 CSS --ink 同色系，适配米白影棚背景

export const EXT = ['.ply', '.pcd', '.xyz', '.txt', '.csv', '.glb'];

export function extOf(name) {
  const i = (name || '').lastIndexOf('.');
  return i < 0 ? '' : name.slice(i).toLowerCase();
}

export function supports(name) {
  return EXT.includes(extOf(name));
}

/** 解析点云文件，返回 { object, count } */
export async function parse(file) {
  const ext = extOf(file.name);
  let object;
  let kind = 'points';
  if (ext === '.ply') object = await parsePly(file);
  else if (ext === '.pcd') object = await parsePcd(file);
  else if (ext === '.glb') { object = await parseGlb(file); kind = 'model'; }
  else object = await parseXyz(file);
  return { object, kind, count: kind === 'points' ? countPoints(object) : 0 };
}

async function parsePly(file) {
  const geometry = new PLYLoader().parse(await file.arrayBuffer());
  geometry.computeBoundingSphere();
  return wrapGeometry(geometry);
}

async function parsePcd(file) {
  const points = new PCDLoader().parse(await file.arrayBuffer(), file.name);
  const geo = points.geometry;
  if (geo && !geo.getAttribute('color') && points.material) {
    points.material.color.set(INK); // 无颜色时用墨色，避免白点融入背景
  }
  return points;
}

async function parseGlb(file) {
  const gltf = await new GLTFLoader().parseAsync(await file.arrayBuffer(), '');
  return gltf.scene;
}

async function parseXyz(file) {
  const text = await file.text();
  const pos = [];
  const col = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const p = line.split(/[\s,]+/).filter(Boolean).map(Number);
    if (p.length < 3 || !p.slice(0, 3).every(Number.isFinite)) continue;
    pos.push(p[0], p[1], p[2]);

    let rgb = null;
    if (p.length >= 7) rgb = p.slice(-3);         // x y z intensity r g b
    else if (p.length === 6) rgb = p.slice(3, 6); // x y z r g b（或法线，按启发式）
    if (rgb && rgb.every((v) => Number.isFinite(v) && v >= 0)) {
      const scale = rgb.some((v) => v > 1) ? 1 / 255 : 1;
      col.push(rgb[0] * scale, rgb[1] * scale, rgb[2] * scale);
    }
  }
  if (!pos.length) throw new Error('未解析到有效坐标');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col.length === pos.length) {
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  geometry.computeBoundingSphere();
  return wrapGeometry(geometry);
}

function wrapGeometry(geometry) {
  const hasColor = !!geometry.getAttribute('color');
  const material = new THREE.PointsMaterial({
    size: 0.02,
    sizeAttenuation: true,
    vertexColors: hasColor,
    color: hasColor ? 0xffffff : INK,
  });
  return new THREE.Points(geometry, material);
}

function countPoints(object) {
  let n = 0;
  object.traverse((o) => {
    if (o.isPoints && o.geometry) {
      const a = o.geometry.getAttribute('position');
      if (a) n += a.count;
    }
  });
  return n;
}
   