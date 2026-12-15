/**
 * 渲染CSG树到DOM（适配多子节点操作）
 * @param {Object} tree - CSG树（支持多根节点）
 * @param {HTMLElement} container - 渲染容器
 * @param {Function} selectCallback - 节点选中回调（参数：节点id）
 * @param {string} selectedNodeId - 当前选中的节点id
 */
export function renderCSGTree(tree, container, selectCallback, selectedNodeId = '') {
  if (!tree || !container) return;

  // 清空容器
  container.innerHTML = '';

  // 处理多根节点情况
  const renderNodes = Array.isArray(tree) ? tree : (tree.children ? tree.children : [tree]);

  // 递归渲染节点
  function renderNode(node, parentDom) {
    if (!node) return;

    // 创建节点DOM
    const nodeDom = document.createElement('div');
    nodeDom.className = `tree-node ${node.type}`;
    nodeDom.dataset.nodeId = node.id;

    // 设置节点文本
    if (node.type === 'primitive') {
      nodeDom.innerHTML = `
              <span>[基元]</span> ${getPrimitiveDisplayName(node.geometry, node.params)}
          `;
    } else if (node.type === 'operation') {
      nodeDom.innerHTML = `
              <span>[操作]</span> ${getOperationDisplayName(node.op)} (${node.children ? node.children.length : 2}个对象)
          `;
    }

    // 选中状态
    if (node.id === selectedNodeId) {
      nodeDom.classList.add('selected');
    }

    // 点击事件
    nodeDom.addEventListener('click', (e) => {
      e.stopPropagation();
      selectCallback(node.id);
    });

    parentDom.appendChild(nodeDom);

    // 渲染子节点（操作节点才有子节点）
    if (node.type === 'operation') {
      const childrenDom = document.createElement('div');
      childrenDom.className = 'tree-children';
      nodeDom.appendChild(childrenDom);

      // 渲染多子节点
      if (node.children && Array.isArray(node.children)) {
        node.children.forEach(child => renderNode(child, childrenDom));
      }
      // 兼容旧的left/right结构
      else if (node.left && node.right) {
        renderNode(node.left, childrenDom);
        renderNode(node.right, childrenDom);
      }
    }
  }

  // 渲染所有根节点
  renderNodes.forEach(node => {
    if (node.id !== 'virtual-root') { // 跳过虚拟根节点
      renderNode(node, container);
    }
  });
}

/**
* 获取基元显示名称（新增圆柱/圆锥）
* @param {string} geometry - 基元类型
* @param {Object} params - 基元参数
* @returns {string} 显示名称
*/
function getPrimitiveDisplayName(geometry, params) {
  switch (geometry) {
    case 'box':
      return `立方体 (${params.width || 1}x${params.height || 1}x${params.depth || 1})`;
    case 'sphere':
      return `球体 (半径: ${params.radius || 0.5})`;
    case 'cylinder':
      return `圆柱 (半径: ${params.radiusTop || 0.5}, 高度: ${params.height || 2})`;
    case 'cone':
      return `圆锥 (半径: ${params.radius || 0.5}, 高度: ${params.height || 2})`;
    default:
      return geometry;
  }
}

/**
* 获取操作显示名称
* @param {string} op - 操作类型
* @returns {string} 显示名称
*/
function getOperationDisplayName(op) {
  switch (op) {
    case 'UNION':
      return '合并（Union）';
    case 'SUBTRACT':
      return '求差（Subtract）';
    case 'INTERSECT':
      return '交集（Intersect）';
    case 'ROOT':
      return '根节点';
    default:
      return op;
  }
}

/**
* 根据节点id查找节点（支持多子节点）
* @param {Object|Array} tree - CSG树（支持数组/对象）
* @param {string} nodeId - 节点id
* @returns {Object|null} 找到的节点
*/
export function findNodeById(tree, nodeId) {
  if (!tree) return null;

  // 处理数组类型的树
  if (Array.isArray(tree)) {
    for (const node of tree) {
      const found = findNodeById(node, nodeId);
      if (found) return found;
    }
    return null;
  }

  // 处理单个节点
  if (tree.id === nodeId) return tree;

  // 递归查找子节点
  if (tree.type === 'operation') {
    // 支持多子节点
    if (tree.children && Array.isArray(tree.children)) {
      for (const child of tree.children) {
        const childFind = findNodeById(child, nodeId);
        if (childFind) return childFind;
      }
    }
    // 兼容旧结构
    const leftFind = findNodeById(tree.left, nodeId);
    if (leftFind) return leftFind;

    const rightFind = findNodeById(tree.right, nodeId);
    if (rightFind) return rightFind;
  }

  return null;
}