import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { evaluateCSGTree, createPrimitiveNode, createOperationNode, updateNodeTransform, updateNodeColor, getNodeMatrix } from './csgEngine2.js';
import { HistoryManager } from './historyManager2.js';
import { renderCSGTree, findNodeById } from './treeVisualizer2.js';
import { CommandParser } from './commandParser.js';

// 全局状态 - 核心修改：支持多基元节点、多选、颜色编辑
const state = {
  allNodes: [], // 存储所有创建的节点（基元+操作）
  selectedNodeIds: [], // 选中的节点ID（支持多选）
  activeNodeId: '', // 当前激活的节点（用于GUI编辑）
  scene: null,
  camera: null,
  renderer: null,
  controls: null,
  meshes: new Map(), // 存储所有节点对应的mesh: key=nodeId, value=mesh
  gui: null,
  guiParams: {}, // dat.GUI参数
  historyManager: new HistoryManager()
};

// 初始化解析器
const commandParser = new CommandParser();
// 初始化Three.js场景
function initThreeJS() {
  // 场景
  state.scene = new THREE.Scene();
  state.scene.background = new THREE.Color(0x0d1117);

  // 相机
  state.camera = new THREE.PerspectiveCamera(
    75,
    document.getElementById('canvasContainer').clientWidth / document.getElementById('canvasContainer').clientHeight,
    0.1,
    1000
  );
  state.camera.position.set(5, 5, 8);

  // 渲染器
  state.renderer = new THREE.WebGLRenderer({ antialias: true });
  state.renderer.setSize(
    document.getElementById('canvasContainer').clientWidth,
    document.getElementById('canvasContainer').clientHeight
  );
  document.getElementById('canvasContainer').appendChild(state.renderer.domElement);

  // 控制器
  state.controls = new OrbitControls(state.camera, state.renderer.domElement);
  state.controls.enableDamping = true;
  state.controls.dampingFactor = 0.05;

  // 光源
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  state.scene.add(ambientLight);

  const directionalLight = new THREE.DirectionalLight(0x4fc3f7, 0.8);
  directionalLight.position.set(5, 5, 5);
  state.scene.add(directionalLight);

  // 坐标轴辅助
  const axesHelper = new THREE.AxesHelper(5);
  state.scene.add(axesHelper);

  // 窗口大小自适应
  window.addEventListener('resize', () => {
    state.camera.aspect = document.getElementById('canvasContainer').clientWidth / document.getElementById('canvasContainer').clientHeight;
    state.camera.updateProjectionMatrix();
    state.renderer.setSize(
      document.getElementById('canvasContainer').clientWidth,
      document.getElementById('canvasContainer').clientHeight
    );
  });

  // 渲染循环
  function animate() {
    requestAnimationFrame(animate);
    state.controls.update();
    state.renderer.render(state.scene, state.camera);
  }
  animate();
}

// 初始化dat.GUI（核心修改：添加颜色控制器）
function initDatGUI() {
  if (state.gui) state.gui.destroy();

  state.gui = new dat.GUI({ container: document.getElementById('guiContainer') });
  state.guiParams = {
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    color: "#4fc3f7" // 新增：默认HEX颜色
  };

  // 添加参数控制器
  const positionFolder = state.gui.addFolder('位置 (Position)');
  positionFolder.add(state.guiParams, 'positionX', -10, 10, 0.1).name('X').onChange(updateNodeFromGUI);
  positionFolder.add(state.guiParams, 'positionY', -10, 10, 0.1).name('Y').onChange(updateNodeFromGUI);
  positionFolder.add(state.guiParams, 'positionZ', -10, 10, 0.1).name('Z').onChange(updateNodeFromGUI);

  const rotationFolder = state.gui.addFolder('旋转 (Rotation)');
  rotationFolder.add(state.guiParams, 'rotationX', 0, Math.PI * 2, 0.01).name('X (rad)').onChange(updateNodeFromGUI);
  rotationFolder.add(state.guiParams, 'rotationY', 0, Math.PI * 2, 0.01).name('Y (rad)').onChange(updateNodeFromGUI);
  rotationFolder.add(state.guiParams, 'rotationZ', 0, Math.PI * 2, 0.01).name('Z (rad)').onChange(updateNodeFromGUI);

  const scaleFolder = state.gui.addFolder('缩放 (Scale)');
  scaleFolder.add(state.guiParams, 'scaleX', 0.1, 5, 0.1).name('X').onChange(updateNodeFromGUI);
  scaleFolder.add(state.guiParams, 'scaleY', 0.1, 5, 0.1).name('Y').onChange(updateNodeFromGUI);
  scaleFolder.add(state.guiParams, 'scaleZ', 0.1, 5, 0.1).name('Z').onChange(updateNodeFromGUI);

  // 新增：颜色控制器（支持HEX输入）
  state.gui.addColor(state.guiParams, 'color')
    .name('颜色 (HEX)')
    .onChange(updateNodeFromGUI);

  // 初始隐藏GUI
  state.gui.hide();
}

// 从GUI参数更新节点 - 支持颜色修改
function updateNodeFromGUI() {
  if (!state.activeNodeId) return;

  const node = findNodeById(state.allNodes, state.activeNodeId);
  if (!node) return; // 不再限制只能是primitive类型

  // 构建新的变换矩阵 - 正确计算旋转
  const position = new THREE.Vector3(
    state.guiParams.positionX,
    state.guiParams.positionY,
    state.guiParams.positionZ
  );

  const quaternion = new THREE.Quaternion();
  quaternion.setFromEuler(new THREE.Euler(
    state.guiParams.rotationX,
    state.guiParams.rotationY,
    state.guiParams.rotationZ,
    'XYZ' // 明确旋转顺序
  ));

  const scale = new THREE.Vector3(
    state.guiParams.scaleX,
    state.guiParams.scaleY,
    state.guiParams.scaleZ
  );

  const matrix = new THREE.Matrix4();
  matrix.compose(position, quaternion, scale);

  // 更新节点变换
  updateNodeTransform(node, matrix);

  // 新增：更新节点颜色
  updateNodeColor(node, state.guiParams.color);

  // 更新mesh
  updateNodeMesh(node);

  // 记录历史
  const nodeType = node.type === 'primitive' ? '基元' : '操作体';
  state.historyManager.recordState({ allNodes: [...state.allNodes] }, `修改${nodeType} ${node.id} (变换+颜色)`);

  // 更新JSON显示
  updateJSONDisplay();
}

// 同步节点数据到GUI - 支持颜色同步
function syncNodeToGUI(node) {
  if (!node) {
    state.gui.hide();
    return;
  }

  const matrix = getNodeMatrix(node);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  // 正确分解矩阵
  matrix.decompose(position, quaternion, scale);

  // 转换为欧拉角（明确旋转顺序）
  const rotation = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ');

  // 更新GUI参数（避免触发onChange）
  state.guiParams.positionX = position.x;
  state.guiParams.positionY = position.y;
  state.guiParams.positionZ = position.z;
  state.guiParams.rotationX = rotation.x;
  state.guiParams.rotationY = rotation.y;
  state.guiParams.rotationZ = rotation.z;
  state.guiParams.scaleX = scale.x;
  state.guiParams.scaleY = scale.y;
  state.guiParams.scaleZ = scale.z;

  // 新增：同步颜色（支持HEX）
  state.guiParams.color = node.color || "#4fc3f7";

  // 刷新GUI显示
  state.gui.updateDisplay();
  state.gui.show();
}

// 创建节点对应的mesh（带选中描边+颜色）
function createNodeMesh(node) {
  const result = evaluateCSGTree(node);
  if (!result || !result.mesh) return null;

  const mesh = result.mesh;

  // 为选中状态准备描边
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0xff0000,
    wireframe: true,
    linewidth: 3,
    transparent: true,
    opacity: 1.0
  });

  const outlineMesh = new THREE.Mesh(mesh.geometry.clone(), outlineMaterial);
  outlineMesh.scale.multiplyScalar(1.05);
  outlineMesh.visible = false; // 默认隐藏描边
  mesh.add(outlineMesh);

  // 存储描边mesh引用
  mesh.userData.outlineMesh = outlineMesh;

  return mesh;
}

// 更新节点mesh
function updateNodeMesh(node) {
  const existingMesh = state.meshes.get(node.id);
  if (existingMesh) {
    // 移除旧mesh
    state.scene.remove(existingMesh);
    existingMesh.geometry.dispose();
    existingMesh.material.dispose();
    if (existingMesh.userData.outlineMesh) {
      existingMesh.userData.outlineMesh.geometry.dispose();
      existingMesh.userData.outlineMesh.material.dispose();
    }
    state.meshes.delete(node.id);
  }

  // 创建新mesh
  const newMesh = createNodeMesh(node);
  if (newMesh) {
    state.scene.add(newMesh);
    state.meshes.set(node.id, newMesh);

    // 更新选中状态
    updateNodeSelectionState(node.id, state.selectedNodeIds.includes(node.id));
  }
}

// 更新所有节点mesh
function updateAllMeshes() {
  // 清空场景
  state.meshes.forEach(mesh => {
    state.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    if (mesh.userData.outlineMesh) {
      mesh.userData.outlineMesh.geometry.dispose();
      mesh.userData.outlineMesh.material.dispose();
    }
  });
  state.meshes.clear();

  // 重新创建所有节点mesh
  state.allNodes.forEach(node => {
    const mesh = createNodeMesh(node);
    if (mesh) {
      state.scene.add(mesh);
      state.meshes.set(node.id, mesh);
      updateNodeSelectionState(node.id, state.selectedNodeIds.includes(node.id));
    }
  });
}

// 更新节点选中状态（显示/隐藏描边）
function updateNodeSelectionState(nodeId, isSelected) {
  const mesh = state.meshes.get(nodeId);
  if (mesh && mesh.userData.outlineMesh) {
    mesh.userData.outlineMesh.visible = isSelected;

    // 同时高亮主体
    if (mesh.material instanceof THREE.MeshStandardMaterial) {
      if (isSelected) {
        // 选中时在原有颜色基础上加亮
        const baseColor = mesh.material.color.clone();
        mesh.material.color = baseColor.multiplyScalar(1.2);
        mesh.material.emissive = baseColor.multiplyScalar(0.2);
      } else {
        // 恢复原有颜色
        const node = findNodeById(state.allNodes, nodeId);
        const originalColor = node.color ? new THREE.Color(node.color) : new THREE.Color(0x4fc3f7);
        mesh.material.color = originalColor;
        mesh.material.emissive.set(0x000000);
      }
    }
  }
}

// 处理节点选择（支持多选）
function handleNodeSelect(nodeId, toggle = true) {
  // 切换选中状态
  if (toggle) {
    if (state.selectedNodeIds.includes(nodeId)) {
      state.selectedNodeIds = state.selectedNodeIds.filter(id => id !== nodeId);
    } else {
      state.selectedNodeIds.push(nodeId);
    }
  } else {
    state.selectedNodeIds = [nodeId]; // 直接选中
  }

  // 设置激活节点（用于GUI编辑）
  state.activeNodeId = nodeId;

  // 更新所有节点的选中状态
  state.allNodes.forEach(node => {
    updateNodeSelectionState(node.id, state.selectedNodeIds.includes(node.id));
  });

  // 同步到GUI
  const activeNode = findNodeById(state.allNodes, nodeId);
  syncNodeToGUI(activeNode);

  // 更新树状图
  renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, nodeId);
}

// 添加新基元节点（新增圆柱/圆锥支持+默认颜色）
function addPrimitive(type) {
  // 生成带偏移的新基元（避免重叠）
  const offset = state.allNodes.length * 2;
  const matrix = new THREE.Matrix4().makeTranslation(offset, 0, 0);

  // 不同基元的默认参数
  let params;
  switch (type) {
    case 'box':
      params = { width: 1, height: 1, depth: 1 };
      break;
    case 'sphere':
      params = { radius: 0.5 };
      break;
    case 'cylinder':
      params = { radiusTop: 0.5, radiusBottom: 0.5, height: 2 };
      break;
    case 'cone':
      params = { radius: 0.5, height: 2 };
      break;
    default:
      params = {};
  }

  // 新增：默认颜色
  const defaultColor = "#4fc3f7";
  const newNode = createPrimitiveNode(type, params, matrix, defaultColor);

  // 添加到节点列表
  state.allNodes.push(newNode);

  // 创建并添加mesh
  updateNodeMesh(newNode);

  // 选中新节点
  handleNodeSelect(newNode.id, false);

  // 记录历史
  const typeName = {
    box: '立方体',
    sphere: '球体',
    cylinder: '圆柱',
    cone: '圆锥'
  }[type] || type;
  state.historyManager.recordState({ allNodes: [...state.allNodes] }, `添加${typeName}基元`);

  // 更新UI
  updateJSONDisplay();
  renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, newNode.id);
  updateHistoryList();
}

// 执行布尔操作（支持多个对象+颜色继承）
function performBooleanOperation(opType) {
  // 筛选选中的有效节点
  const selectedNodes = state.selectedNodeIds.map(id =>
    findNodeById(state.allNodes, id)
  ).filter(Boolean);

  if (selectedNodes.length < 2) {
    alert('请至少选择两个对象进行布尔操作！');
    return;
  }

  // 新增：继承第一个选中节点的颜色作为默认颜色
  const defaultColor = selectedNodes[0].color || "#4fc3f7";

  // 创建多子节点操作节点（带颜色）
  const newOpNode = createOperationNode(opType, selectedNodes, defaultColor);

  // 从根节点中移除被操作的节点
  state.allNodes = state.allNodes.filter(
    node => !state.selectedNodeIds.includes(node.id)
  );

  // 将新操作节点添加为根节点
  state.allNodes.push(newOpNode);

  // 重建所有mesh
  updateAllMeshes();

  // 选中新操作节点
  state.selectedNodeIds = [newOpNode.id];
  state.activeNodeId = newOpNode.id;

  // 更新所有选中状态
  state.allNodes.forEach(node => {
    updateNodeSelectionState(node.id, state.selectedNodeIds.includes(node.id));
  });

  // 记录历史
  const opName = {
    UNION: '合并',
    SUBTRACT: '求差',
    INTERSECT: '交集'
  }[opType] || opType;
  state.historyManager.recordState(
    { allNodes: [...state.allNodes] },
    `${opName}操作 (${selectedNodes.length}个对象)`
  );

  // 更新UI
  updateJSONDisplay();
  renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, newOpNode.id);
  updateHistoryList();

  // 同步操作节点到GUI（支持编辑）
  syncNodeToGUI(newOpNode);
}

// 获取操作名称
function getOperationName(opType) {
  const names = {
    UNION: '合并',
    SUBTRACT: '求差',
    INTERSECT: '交集'
  };
  return names[opType] || opType;
}

// 更新JSON显示
function updateJSONDisplay() {
  const jsonTextarea = document.getElementById('jsonTextarea');
  jsonTextarea.value = state.allNodes.length > 0
    ? JSON.stringify(state.allNodes, null, 2)
    : '暂无CSG树数据';
}

// 更新历史记录列表
function updateHistoryList() {
  const historyList = document.getElementById('historyList');
  historyList.innerHTML = '';

  const commands = state.historyManager.getCommandQueue();
  commands.forEach((cmd, index) => {
    const item = document.createElement('div');
    item.className = `history-item ${index === commands.length - 1 ? 'current' : ''}`;
    item.innerHTML = `
            <span>[${new Date(cmd.time).toLocaleTimeString()}]</span>
            <span>${cmd.command}</span>
        `;
    item.addEventListener('click', () => {
      state.historyManager.jumpToReplayProgress((index / commands.length) * 100, (tree) => {
        state.allNodes = tree.allNodes || [];
        state.selectedNodeIds = [];
        state.activeNodeId = '';

        // 重建所有mesh
        updateAllMeshes();

        updateJSONDisplay();
        renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
      });
    });
    historyList.appendChild(item);
  });

  // 更新进度条最大值
  document.getElementById('replaySlider').max = commands.length > 0 ? commands.length - 1 : 0;
}

// 绑定按钮事件
function bindEvents() {
  // 基元创建按钮（新增圆柱、圆锥）
  document.getElementById('addBoxBtn').addEventListener('click', () => addPrimitive('box'));
  document.getElementById('addSphereBtn').addEventListener('click', () => addPrimitive('sphere'));
  document.getElementById('addCylinderBtn').addEventListener('click', () => addPrimitive('cylinder'));
  document.getElementById('addConeBtn').addEventListener('click', () => addPrimitive('cone'));

  // 布尔操作按钮（支持多对象）
  document.getElementById('unionBtn').addEventListener('click', () => performBooleanOperation('UNION'));
  document.getElementById('subtractBtn').addEventListener('click', () => performBooleanOperation('SUBTRACT'));
  document.getElementById('intersectBtn').addEventListener('click', () => performBooleanOperation('INTERSECT'));

  // 历史控制按钮
  document.getElementById('undoBtn').addEventListener('click', () => {
    const prevState = state.historyManager.undo();
    if (prevState) {
      state.allNodes = prevState.allNodes || [];
      state.selectedNodeIds = [];
      state.activeNodeId = '';

      // 重建所有mesh
      updateAllMeshes();

      updateJSONDisplay();
      renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
      updateHistoryList();
    }
  });

  document.getElementById('redoBtn').addEventListener('click', () => {
    const nextState = state.historyManager.redo();
    if (nextState) {
      state.allNodes = nextState.allNodes || [];
      state.selectedNodeIds = [];
      state.activeNodeId = '';

      // 重建所有mesh
      updateAllMeshes();

      updateJSONDisplay();
      renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
      updateHistoryList();
    }
  });

  // 回放控制按钮
  document.getElementById('playBtn').addEventListener('click', () => {
    state.historyManager.startReplay((tree) => {
      state.allNodes = tree.allNodes || [];
      state.selectedNodeIds = [];
      state.activeNodeId = '';

      // 重建所有mesh
      updateAllMeshes();

      updateJSONDisplay();
      renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
    }, 1500);
  });

  document.getElementById('pauseBtn').addEventListener('click', () => {
    state.historyManager.pauseReplay();
  });

  // 回放进度条
  document.getElementById('replaySlider').addEventListener('input', (e) => {
    const progress = parseInt(e.target.value);
    const totalSteps = state.historyManager.getCommandQueue().length;
    if (totalSteps === 0) return;

    const percent = (progress / (totalSteps - 1)) * 100;
    state.historyManager.jumpToReplayProgress(percent, (tree) => {
      state.allNodes = tree.allNodes || [];
      state.selectedNodeIds = [];
      state.activeNodeId = '';

      // 重建所有mesh
      updateAllMeshes();

      updateJSONDisplay();
      renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
    });
  });

  // JSON导入导出
  document.getElementById('exportBtn').addEventListener('click', () => {
    if (state.allNodes.length === 0) {
      alert('暂无CSG树数据可导出！');
      return;
    }

    const blob = new Blob([JSON.stringify(state.allNodes, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `csg_tree_${new Date().getTime()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importBtn').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const importedNodes = JSON.parse(event.target.result);
        state.allNodes = importedNodes;

        // 重置历史记录
        state.historyManager.clearAll();
        state.historyManager.recordState({ allNodes: [...state.allNodes] }, '导入CSG树');

        // 重建所有mesh
        updateAllMeshes();

        // 更新UI
        updateJSONDisplay();
        renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
        updateHistoryList();

        alert('导入成功！');
      } catch (error) {
        alert('导入失败：无效的JSON文件！');
        console.error(error);
      }
    };
    reader.readAsText(file);
  });

  // 标签页切换
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;

      // 更新按钮状态
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // 更新内容显示
      document.querySelectorAll('.tab-pane').forEach(pane => pane.classList.remove('active'));
      document.getElementById(`${tabId}Tab`).classList.add('active');
    });
  });

// 自然语言命令执行
  document.getElementById('executeCommandBtn').addEventListener('click', () => {
    const commandText = document.getElementById('commandInput').value;
    const errorEl = document.getElementById('commandError');
    errorEl.textContent = '';

    if (!commandText) {
      errorEl.textContent = '请输入指令';
      return;
    }

    // 解析命令
    const result = commandParser.parse(commandText, state.allNodes);
    if (!result.success) {
      errorEl.textContent = `解析失败: ${result.error}`;
      return;
    }

    // 处理解析结果并更新模型
    handleParsedCommand(result.data);
    document.getElementById('commandInput').value = '';
  });
}

/**
 * 处理解析后的命令，更新节点并记录历史
 */
function handleParsedCommand(data) {
  switch (data.type) {
    case 'create':
      // 添加新节点
      state.allNodes.push(data.node);
      break;
    case 'boolean':
      // 移除子节点，添加操作节点
      data.node.children.forEach(child => {
        state.allNodes = state.allNodes.filter(n => n.id !== child.id);
      });
      state.allNodes.push(data.node);
      break;
    case 'modify':
      // 更新现有节点
      const index = state.allNodes.findIndex(n => n.id === data.originalId);
      if (index !== -1) {
        state.allNodes[index] = data.updatedNode;
      }
      break;
  }

  // 记录历史并刷新模型
  state.historyManager.recordState({ allNodes: [...state.allNodes] }, data.command);
  updateAllMeshes();
  updateJSONDisplay();
  renderCSGTree(state.allNodes, document.getElementById('treeContainer'), handleNodeSelect, '');
  updateHistoryList();


}

// 初始化应用
function initApp() {
  initThreeJS();
  initDatGUI();
  bindEvents();

  // 初始渲染空树
  renderCSGTree([], document.getElementById('treeContainer'), handleNodeSelect, '');
  updateJSONDisplay();
  updateHistoryList();
}

// 启动应用
initApp();