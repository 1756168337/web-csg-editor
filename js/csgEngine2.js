import * as THREE from 'three';
import CSG from './three-csg.js';

// 材质定义
const DEFAULT_COLOR = 0x4fc3f7; // 默认颜色
const MATERIAL = new THREE.MeshStandardMaterial({
  color: DEFAULT_COLOR,
  wireframe: false,
  metalness: 0.3,
  roughness: 0.7
});

const GHOST_MATERIAL = new THREE.MeshStandardMaterial({
  color: DEFAULT_COLOR,
  wireframe: true,
  transparent: true,
  opacity: 0.6,
  metalness: 0.1,
  roughness: 0.5
});

/**
 * 递归解析CSG树，生成Three.js Mesh（支持多子节点布尔操作+颜色）
 * @param {Object} node - CSG树节点
 * @returns {Object} { mesh: THREE.Mesh, csg: CSG }
 */
export function evaluateCSGTree(node) {
  if (!node) return null;

  // 基元节点（叶子节点）
  if (node.type === 'primitive') {
    let geometry;
    switch (node.geometry) {
      case 'box':
        geometry = new THREE.BoxGeometry(
          node.params.width || 1,
          node.params.height || 1,
          node.params.depth || 1
        );
        break;
      case 'sphere':
        geometry = new THREE.SphereGeometry(
          node.params.radius || 0.5,
          32,
          32
        );
        break;
      // 新增圆柱支持
      case 'cylinder':
        geometry = new THREE.CylinderGeometry(
          node.params.radiusTop || 0.5,
          node.params.radiusBottom || 0.5,
          node.params.height || 2,
          node.params.radialSegments || 32
        );
        break;
      // 新增圆锥支持
      case 'cone':
        geometry = new THREE.ConeGeometry(
          node.params.radius || 0.5,
          node.params.height || 2,
          node.params.radialSegments || 32
        );
        break;
      default:
        throw new Error(`不支持的基元类型: ${node.geometry}`);
    }

    // 应用节点颜色（支持HEX）
    const nodeColor = node.color ? new THREE.Color(node.color) : new THREE.Color(DEFAULT_COLOR);
    const material = new THREE.MeshStandardMaterial({
      color: nodeColor,
      wireframe: false,
      metalness: 0.3,
      roughness: 0.7
    });

    const mesh = new THREE.Mesh(geometry, material);
    // 应用变换矩阵
    const matrix = new THREE.Matrix4().fromArray(node.transform || new THREE.Matrix4().toArray());
    mesh.applyMatrix4(matrix);
    mesh.updateMatrixWorld();

    return {
      mesh: mesh,
      csg: CSG.fromMesh(mesh),
      node: node
    };
  }

  // 操作节点（中间节点）- 支持多子节点+颜色
  if (node.type === 'operation') {
    // 兼容旧的left/right结构 + 新的children数组
    const children = node.children || (node.left && node.right ? [node.left, node.right] : []);
    if (!children || children.length < 2) return null;

    // 从第一个子节点开始累积布尔操作
    let result = evaluateCSGTree(children[0]);
    if (!result) return null;

    // 依次与其他子节点进行布尔运算
    for (let i = 1; i < children.length; i++) {
      const childResult = evaluateCSGTree(children[i]);
      if (!childResult) return null;

      let currentCSG;
      switch (node.op) {
        case 'UNION':
          currentCSG = result.csg.union(childResult.csg);
          break;
        case 'SUBTRACT':
          currentCSG = result.csg.subtract(childResult.csg);
          break;
        case 'INTERSECT':
          currentCSG = result.csg.intersect(childResult.csg);
          break;
        default:
          throw new Error(`不支持的布尔操作: ${node.op}`);
      }

      result = {
        csg: currentCSG,
        mesh: CSG.toMesh(currentCSG, new THREE.Matrix4()),
        node: node
      };
    }

    // 应用节点颜色（支持HEX）
    const nodeColor = node.color ? new THREE.Color(node.color) : new THREE.Color(DEFAULT_COLOR);
    result.mesh.material = new THREE.MeshStandardMaterial({
      color: nodeColor,
      metalness: 0.3,
      roughness: 0.7
    });

    // 应用节点自身变换
    if (node.transform) {
      const matrix = new THREE.Matrix4().fromArray(node.transform);
      result.mesh.applyMatrix4(matrix);
      result.mesh.updateMatrixWorld();
    }

    return result;
  }

  return null;
}

/**
 * 创建基元节点（新增color属性）
 * @param {string} type - 基元类型（box/sphere/cylinder/cone）
 * @param {Object} params - 基元参数
 * @param {THREE.Matrix4} transform - 变换矩阵
 * @param {string} color - HEX颜色代码（如#4fc3f7）
 * @returns {Object} 基元节点
 */
export function createPrimitiveNode(type, params = {}, transform = new THREE.Matrix4(), color = '#4fc3f7') {
  return {
    id: `prim_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type: 'primitive',
    geometry: type,
    params: params,
    transform: transform.toArray(),
    color: color // 新增颜色属性
  };
}

/**
 * 创建操作节点（支持多子节点+颜色）
 * @param {string} op - 布尔操作类型（UNION/SUBTRACT/INTERSECT）
 * @param {Array} children - 子节点数组
 * @param {string} color - HEX颜色代码（如#4fc3f7）
 * @returns {Object} 操作节点
 */
export function createOperationNode(op, children, color = '#4fc3f7') {
  return {
    id: `op_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type: 'operation',
    op: op,
    children: children, // 支持多子节点
    transform: new THREE.Matrix4().toArray(), // 默认单位矩阵
    color: color // 新增颜色属性
  };
}

/**
 * 更新节点的变换矩阵
 * @param {Object} node - 要更新的节点（支持基元/操作节点）
 * @param {THREE.Matrix4} newMatrix - 新的变换矩阵
 */
export function updateNodeTransform(node, newMatrix) {
  if (node.type === 'primitive' || node.type === 'operation') {
    node.transform = newMatrix.toArray();
  }
}

/**
 * 更新节点的颜色（新增）
 * @param {Object} node - 要更新的节点
 * @param {string} hexColor - HEX颜色代码
 */
export function updateNodeColor(node, hexColor) {
  if (node.type === 'primitive' || node.type === 'operation') {
    node.color = hexColor;
  }
}

/**
 * 获取节点的世界矩阵
 * @param {Object} node - CSG节点
 * @returns {THREE.Matrix4} 世界矩阵
 */
export function getNodeMatrix(node) {
  return new THREE.Matrix4().fromArray(node.transform || new THREE.Matrix4().toArray());
}