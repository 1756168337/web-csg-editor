import * as THREE from 'three';
import { createPrimitiveNode, createOperationNode, updateNodeTransform, updateNodeColor } from './csgEngine2.js';

// 多关键词映射表（内部标识 → 多个中文关键词）
const OPERATION_MAP = {
  'create': ['创建', '建', '绘制', '添加', '生成'],
  'union': ['合并', '联合', '相加', '组合'],
  'subtract': ['求差', '相减', '减去', '差集'],
  'intersect': ['交集', '相交', '共同'],
  'modify': ['修改', '调整', '更改', '编辑', '改成', '换成', '变为', '设为']
};

const GEOMETRY_MAP = {
  'box': ['立方体', '方块', '盒子', '长方体'],
  'sphere': ['球体', '球', '圆球'],
  'cylinder': ['圆柱', '圆柱体', '圆筒'],
  'cone': ['圆锥', '圆锥体']
};

const COLOR_MAP = {
  '#ff0000': ['红色', '红'],
  '#00ff00': ['绿色', '绿'],
  '#0000ff': ['蓝色', '蓝'],
  '#ffff00': ['黄色', '黄'],
  '#4fc3f7': ['默认', '天蓝色', '浅蓝']
};

// 虚词列表，用于过滤
const STOP_WORDS = ['把', '的', '在', '将', '给', '为', '之', '于', '，', '。', '；', '：', '、'];

// 匹配随机ID的正则（prim_数字_数字 或 op_数字_数字）
const NODE_ID_REGEX = /(prim|op)_\d+_\d+/g;

// 参数关键词映射
const PARAM_KEY_MAP = {
  '位置': {
    'x': ['x', 'X', '横向', '左右'],
    'y': ['y', 'Y', '纵向', '前后'],
    'z': ['z', 'Z', '垂直', '上下']
  },
  '旋转': {
    'x': ['x', 'X', '横向', '左右'],
    'y': ['y', 'Y', '纵向', '前后'],
    'z': ['z', 'Z', '垂直', '上下']
  },
  '尺寸': {
    'width': ['宽', '宽度'],
    'height': ['高', '高度'],
    'depth': ['深', '深度'],
    'radius': ['半径']
  }
};

// 工具方法：反向查找中文关键词对应的内部标识
function getInternalKey(keyword, map) {
  for (const [internalKey, chineseKeywords] of Object.entries(map)) {
    if (chineseKeywords.some(k => keyword.includes(k))) {
      return internalKey;
    }
  }
  return null;
}

// 工具方法：反向查找颜色关键词对应的色值
function getColorValue(keyword) {
  for (const [colorValue, chineseKeywords] of Object.entries(COLOR_MAP)) {
    if (chineseKeywords.some(k => keyword.includes(k))) {
      return colorValue;
    }
  }
  return keyword; // 支持直接输入色值
}

// 移除虚词
function removeStopWords(text) {
  let processed = text;
  STOP_WORDS.forEach(word => {
    processed = processed.replace(new RegExp(word, 'g'), '');
  });
  return processed;
}

// 提取数字（支持整数、小数和负数）
function extractNumber(text) {
  const numMatch = text.match(/-?\d+(\.\d+)?/);
  if (numMatch) {
    return {
      value: parseFloat(numMatch[0]),
      remaining: text.replace(numMatch[0], '')
    };
  }
  return { value: null, remaining: text };
}

// 🌟 核心修改：优先提取并匹配随机ID
function extractNodeById(text, currentNodes) {
  // 第一步：从文本中提取所有符合ID格式的内容
  const idMatches = text.match(NODE_ID_REGEX);
  if (!idMatches || idMatches.length === 0) {
    return { node: null, remaining: text, id: null };
  }

  // 第二步：遍历提取到的ID，精准匹配节点
  for (const id of idMatches) {
    const foundNode = currentNodes.find(node => node.id === id);
    if (foundNode) {
      // 从文本中移除已匹配的ID，避免重复解析
      const remainingText = text.replace(id, '');
      return { node: foundNode, remaining: remainingText, id: id };
    }
  }

  // 没找到匹配的ID，返回原文本
  return { node: null, remaining: text, id: null };
}

// 🌟 补充：模糊匹配（几何体+数字）
function extractNodeByGeometry(text, currentNodes) {
  // 尝试几何体类型+数字的模糊匹配
  for (const [geomType, geomNames] of Object.entries(GEOMETRY_MAP)) {
    for (const name of geomNames) {
      if (text.includes(name)) {
        const numMatch = text.match(/\d+/);
        if (numMatch) {
          const nodeNum = parseInt(numMatch[0]);
          const candidates = currentNodes
            .filter(n => n.type === 'primitive' && n.geometry === geomType)
            .sort((a, b) => a.id.localeCompare(b.id));
          
          if (candidates[nodeNum - 1]) {
            return {
              node: candidates[nodeNum - 1],
              remaining: text.replace(name, '').replace(numMatch[0], '')
            };
          }
        }
      }
    }
  }
  return { node: null, remaining: text };
}

// 获取节点显示名称（用于匹配）
function getNodeDisplayName(node) {
  if (node.type === 'primitive') {
    const geomKey = Object.keys(GEOMETRY_MAP).find(k => k === node.geometry);
    const geomName = geomKey ? GEOMETRY_MAP[geomKey][0] : node.geometry;
    return `${geomName}_${node.id.slice(-4)}`;
  }
  const opKey = Object.keys(OPERATION_MAP).find(k => k === node.op.toLowerCase());
  const opName = opKey ? OPERATION_MAP[opKey][0] : node.op;
  return `${opName}_${node.id.slice(-4)}`;
}

export class CommandParser {
  /**
   * 解析自然语言命令（核心方法）
   */
  parse(commandText, currentNodes) {
    try {
      if (!commandText.trim()) throw new Error('空指令');

      // 预处理：移除虚词，但保留ID的完整性
      const processedText = removeStopWords(commandText);
      if (!processedText) throw new Error('指令内容为空');

      // 确定操作类型
      const operation = this.detectOperation(processedText);
      if (!operation) throw new Error(`无法识别操作: ${commandText}`);

      switch (operation) {
        case 'create':
          return this.parseCreate(processedText);
        case 'union':
        case 'subtract':
        case 'intersect':
          return this.parseBoolean(operation, processedText, currentNodes);
        case 'modify':
          return this.parseModify(processedText, currentNodes);
        default:
          throw new Error(`未实现的操作: ${operation}`);
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * 检测操作类型
   */
  detectOperation(text) {
    for (const [op, keywords] of Object.entries(OPERATION_MAP)) {
      if (keywords.some(keyword => text.includes(keyword))) {
        return op;
      }
    }
    return null;
  }

  /**
   * 解析创建基元指令
   */
  parseCreate(text) {
    // 提取几何体类型
    let geometryType = null;
    let geomName = '';
    let remainingText = text;
    
    // 先提取几何体类型并从文本中移除，以便后续解析尺寸参数
    for (const [type, names] of Object.entries(GEOMETRY_MAP)) {
      for (const name of names) {
        if (remainingText.includes(name)) {
          geometryType = type;
          geomName = name;
          // 从文本中移除几何体名称，避免干扰尺寸解析
          remainingText = remainingText.replace(name, '');
          break;
        }
      }
      if (geometryType) break;
    }
    if (!geometryType) throw new Error(`未找到几何体类型: ${text}`);

    // 解析参数（使用移除几何体名称后的文本）
    const params = this.parseParams(remainingText, geometryType);
    
    // 创建基元节点
    const transform = new THREE.Matrix4();
    const color = params.color || '#4fc3f7';
    const node = createPrimitiveNode(geometryType, params, transform, color);

    return {
      success: true,
      data: {
        type: 'create',
        node: node,
        command: `创建${geomName}(${this.formatParams(params)})`
      }
    };
  }

  /**
   * 解析布尔操作指令
   */
  parseBoolean(operation, text, currentNodes) {
    // 提取参与操作的节点（优先ID匹配）
    const targetNodes = [];
    let remainingText = text;
    
    // 第一步：提取所有ID并匹配节点
    const idMatches = remainingText.match(NODE_ID_REGEX) || [];
    for (const id of idMatches) {
      const foundNode = currentNodes.find(node => node.id === id);
      if (foundNode) {
        targetNodes.push(foundNode);
        remainingText = remainingText.replace(id, '');
      }
    }

    // 第二步：如果ID匹配的节点不足，补充模糊匹配
    if (targetNodes.length < 2) {
      const { node: node1, remaining: rem1 } = extractNodeByGeometry(remainingText, currentNodes);
      if (node1) {
        targetNodes.push(node1);
        remainingText = rem1;
        const { node: node2 } = extractNodeByGeometry(remainingText, currentNodes);
        if (node2) targetNodes.push(node2);
      }
    }

    if (targetNodes.length < 2) throw new Error('至少需要2个节点进行布尔操作');
    
    // 创建操作节点
    const opType = operation.toUpperCase();
    const node = createOperationNode(opType, targetNodes);

    const nodeNames = targetNodes.map(n => n.id).join(',');
    return {
      success: true,
      data: {
        type: 'boolean',
        node: node,
        command: `${operation}(${nodeNames})`
      }
    };
  }

  /**
   * 解析修改指令（核心修复：优先匹配ID）
   */
  parseModify(text, currentNodes) {
    // 第一步：优先提取ID并匹配节点（核心修复）
    const { node: idNode, remaining: afterId } = extractNodeById(text, currentNodes);
    if (idNode) {
      // 解析修改参数
      const params = this.parseParams(afterId);
      
      // 生成修改后的节点（深拷贝）
      const updatedNode = JSON.parse(JSON.stringify(idNode));
      if (params.position || params.rotation) {
        const matrix = this.buildTransformMatrix(params);
        updateNodeTransform(updatedNode, matrix);
      }
      if (params.color) {
        updateNodeColor(updatedNode, params.color);
      }

      return {
        success: true,
        data: {
          type: 'modify',
          originalId: idNode.id,
          updatedNode: updatedNode,
          command: `修改${idNode.id}(${this.formatParams(params)})`
        }
      };
    }

    // 第二步：ID匹配失败，尝试模糊匹配
    const { node: geomNode, remaining: afterGeom } = extractNodeByGeometry(text, currentNodes);
    if (!geomNode) throw new Error(`未找到节点: ${text}`);

    // 解析修改参数
    const params = this.parseParams(afterGeom);
    
    // 生成修改后的节点
    const updatedNode = JSON.parse(JSON.stringify(geomNode));
    if (params.position || params.rotation) {
      const matrix = this.buildTransformMatrix(params);
      updateNodeTransform(updatedNode, matrix);
    }
    if (params.color) {
      updateNodeColor(updatedNode, params.color);
    }

    const nodeName = getNodeDisplayName(geomNode);
    return {
      success: true,
      data: {
        type: 'modify',
        originalId: geomNode.id,
        updatedNode: updatedNode,
        command: `修改${nodeName}(${this.formatParams(params)})`
      }
    };
  }

  /**
   * 解析参数（位置、颜色、尺寸等）
   * 核心修改：移除颜色必须包含"颜色"关键词的限制
   */
  parseParams(text, geometryType = '') {
    const params = {};
    let remainingText = text;

    // 处理颜色参数（核心修改）
    // 1. 先检查是否有"颜色"关键词（兼容原有格式）
    if (remainingText.includes('颜色')) {
      const colorStart = remainingText.indexOf('颜色') + 2;
      const colorPart = remainingText.substring(colorStart);
      params.color = getColorValue(colorPart);
      remainingText = remainingText.substring(0, remainingText.indexOf('颜色'));
    } else {
      // 2. 无"颜色"关键词时，直接匹配颜色名称（新增逻辑）
      for (const [colorValue, colorKeywords] of Object.entries(COLOR_MAP)) {
        for (const keyword of colorKeywords) {
          if (remainingText.includes(keyword)) {
            params.color = colorValue;
            // 移除已匹配的颜色关键词，避免干扰后续解析
            remainingText = remainingText.replace(keyword, '');
            // 找到第一个匹配的颜色后继续解析其他参数
            break;
          }
        }
        // 如果已找到颜色，退出外层循环
        if (params.color) break;
      }
    }

    // 继续解析其他参数
    return this.continueParsingParams(remainingText, geometryType, params);
  }

  /**
   * 继续解析位置、旋转、尺寸等参数（提取为独立方法，便于复用）
   */
  continueParsingParams(remainingText, geometryType, params) {
    let text = remainingText;

    // 处理尺寸参数（针对基元）- 移到前面优先解析，支持任意位置的尺寸关键词
    if (geometryType) {
      // 宽度
      if (text.includes('宽')) {
        const { value } = this.extractNumberAfterKeyword(text, '宽');
        if (value !== null) {
          params.width = value;
          text = this.removeKeywordAndNumber(text, '宽', value);
        }
      }
      // 高度
      if (text.includes('高')) {
        const { value } = this.extractNumberAfterKeyword(text, '高');
        if (value !== null) {
          params.height = value;
          text = this.removeKeywordAndNumber(text, '高', value);
        }
      }
      // 深度
      if (text.includes('深')) {
        const { value } = this.extractNumberAfterKeyword(text, '深');
        if (value !== null) {
          params.depth = value;
          text = this.removeKeywordAndNumber(text, '深', value);
        }
      }
      // 半径
      if (text.includes('半径')) {
        const { value } = this.extractNumberAfterKeyword(text, '半径');
        if (value !== null) {
          params.radius = value;
          if (geometryType === 'cylinder') {
            params.radiusTop = value;
            params.radiusBottom = value;
          }
          text = this.removeKeywordAndNumber(text, '半径', value);
        }
      }
    }

    // 处理位置参数
    if (text.includes('位置')) {
      const posStart = text.indexOf('位置') + 2;
      const posPart = text.substring(posStart);
      text = text.substring(0, text.indexOf('位置'));
      
      params.position = {};
      // 检查X轴
      for (const key of PARAM_KEY_MAP['位置']['x']) {
        if (posPart.includes(key)) {
          const { value } = extractNumber(posPart);
          if (value !== null) {
            params.position.x = value;
            break;
          }
        }
      }
      // 检查Y轴
      for (const key of PARAM_KEY_MAP['位置']['y']) {
        if (posPart.includes(key)) {
          const { value } = extractNumber(posPart);
          if (value !== null) {
            params.position.y = value;
            break;
          }
        }
      }
      // 检查Z轴
      for (const key of PARAM_KEY_MAP['位置']['z']) {
        if (posPart.includes(key)) {
          const { value } = extractNumber(posPart);
          if (value !== null) {
            params.position.z = value;
            break;
          }
        }
      }
    }

    // 处理旋转参数
    if (text.includes('旋转')) {
      const rotStart = text.indexOf('旋转') + 2;
      const rotPart = text.substring(rotStart);
      text = text.substring(0, text.indexOf('旋转'));
      
      params.rotation = {};
      // 检查X轴旋转
      for (const key of PARAM_KEY_MAP['旋转']['x']) {
        if (rotPart.includes(key)) {
          const { value } = extractNumber(rotPart);
          if (value !== null) {
            params.rotation.x = value * Math.PI / 180; // 度转弧度
            break;
          }
        }
      }
      // 检查Y轴旋转
      for (const key of PARAM_KEY_MAP['旋转']['y']) {
        if (rotPart.includes(key)) {
          const { value } = extractNumber(rotPart);
          if (value !== null) {
            params.rotation.y = value * Math.PI / 180;
            break;
          }
        }
      }
      // 检查Z轴旋转
      for (const key of PARAM_KEY_MAP['旋转']['z']) {
        if (rotPart.includes(key)) {
          const { value } = extractNumber(rotPart);
          if (value !== null) {
            params.rotation.z = value * Math.PI / 180;
            break;
          }
        }
      }
    }

    return params;
  }

  /**
   * 提取关键词后面的数字
   */
  extractNumberAfterKeyword(text, keyword) {
    const keywordIndex = text.indexOf(keyword);
    if (keywordIndex === -1) return { value: null };
    
    const afterKeyword = text.substring(keywordIndex + keyword.length);
    return extractNumber(afterKeyword);
  }

  /**
   * 从文本中移除关键词和对应的数字
   */
  removeKeywordAndNumber(text, keyword, number) {
    const numStr = number.toString();
    // 创建匹配关键词和数字的正则表达式
    const regex = new RegExp(`${keyword}\\s*${numStr}|${numStr}\\s*${keyword}`, 'i');
    return text.replace(regex, '').trim();
  }

  /**
   * 根据位置/旋转参数构建变换矩阵
   */
  buildTransformMatrix(params) {
    const matrix = new THREE.Matrix4();
    if (params.position) {
      matrix.setPosition(
        params.position.x || 0,
        params.position.y || 0,
        params.position.z || 0
      );
    }
    if (params.rotation) {
      const quaternion = new THREE.Quaternion()
        .setFromEuler(new THREE.Euler(
          params.rotation.x || 0,
          params.rotation.y || 0,
          params.rotation.z || 0
        ));
      matrix.multiply(new THREE.Matrix4().makeRotationFromQuaternion(quaternion));
    }
    return matrix;
  }

  /**
   * 格式化参数为可读字符串
   */
  formatParams(params) {
    return Object.entries(params).map(([k, v]) => {
      if (typeof v === 'object') {
        return `${k}=${Object.entries(v).map(([k2, v2]) => `${k2}=${v2}`).join(',')}`;
      }
      return `${k}=${v}`;
    }).join(' ');
  }
}