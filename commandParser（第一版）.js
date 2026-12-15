// import * as THREE from 'three';
// import { createPrimitiveNode, createOperationNode, updateNodeTransform, updateNodeColor } from './csgEngine.js';

// // 多关键词映射表（内部标识 → 多个中文关键词）
// const OPERATION_MAP = {
//   'create': ['创建', '建', '绘制', '添加', '生成'],
//   'union': ['合并', '联合', '相加', '组合'],
//   'subtract': ['求差', '相减', '减去', '差集'],
//   'intersect': ['交集', '相交', '共同'],
//   'modify': ['修改', '调整', '更改', '编辑']
// };

// const GEOMETRY_MAP = {
//   'box': ['立方体', '方块', '盒子', '长方体'],
//   'sphere': ['球体', '球', '圆球','一个球'],
//   'cylinder': ['圆柱', '圆柱体', '圆筒'],
//   'cone': ['圆锥', '圆锥体']
// };

// const COLOR_MAP = {
//   '#ff0000': ['红色', '红'],
//   '#00ff00': ['绿色', '绿'],
//   '#0000ff': ['蓝色', '蓝'],
//   '#ffff00': ['黄色', '黄'],
//   '#4fc3f7': ['默认', '天蓝色', '浅蓝']
// };

// // 工具方法：反向查找中文关键词对应的内部标识
// function getInternalKey(keyword, map) {
//   for (const [internalKey, chineseKeywords] of Object.entries(map)) {
//     if (chineseKeywords.some(k => k.trim() === keyword.trim())) {
//       return internalKey;
//     }
//   }
//   return null;
// }

// // 工具方法：反向查找颜色关键词对应的色值
// function getColorValue(keyword) {
//   for (const [colorValue, chineseKeywords] of Object.entries(COLOR_MAP)) {
//     if (chineseKeywords.some(k => k.trim() === keyword.trim())) {
//       return colorValue;
//     }
//   }
//   return keyword; // 支持直接输入色值
// }

// export class CommandParser {
//   /**
//    * 解析自然语言命令
//    * @param {string} commandText - 自然语言指令
//    * @param {Array} currentNodes - 当前节点列表
//    * @returns {Object} 解析结果 { success, data, error }
//    */
//   parse(commandText, currentNodes) {
//     try {
//       const tokens = this.tokenize(commandText);
//       if (tokens.length === 0) throw new Error('空指令');

//       // 反向查找操作类型
//       const operation = getInternalKey(tokens[0], OPERATION_MAP);
//       if (!operation) throw new Error(`未知操作: ${tokens[0]}`);

//       switch (operation) {
//         case 'create':
//           return this.parseCreate(tokens.slice(1));
//         case 'union':
//         case 'subtract':
//         case 'intersect':
//           return this.parseBoolean(operation, tokens.slice(1), currentNodes);
//         case 'modify':
//           return this.parseModify(tokens.slice(1), currentNodes);
//         default:
//           throw new Error(`未实现的操作: ${operation}`);
//       }
//     } catch (error) {
//       return { success: false, error: error.message };
//     }
//   }

//   /**
//    * 分词处理（按空格分割，忽略空字符）
//    */
//   tokenize(text) {
//     return text.trim().split(/\s+/).filter(t => t);
//   }

//   /**
//    * 解析创建基元指令
//    * 格式：[几何体类型] [参数键值对...]
//    */
//   parseCreate(tokens) {
//     if (tokens.length === 0) throw new Error('缺少几何体类型');
//     // 反向查找几何体类型
//     const geometryType = getInternalKey(tokens[0], GEOMETRY_MAP);
//     if (!geometryType) throw new Error(`未知几何体: ${tokens[0]}`);

//     // 解析参数（键=值）
//     const params = this.parseParams(tokens.slice(1), geometryType);
    
//     // 创建基元节点
//     const transform = new THREE.Matrix4(); // 默认位置
//     const color = params.color || '#4fc3f7'; // 默认色值
//     const node = createPrimitiveNode(geometryType, params, transform, color);

//     return {
//       success: true,
//       data: {
//         type: 'create',
//         node: node,
//         command: `创建${tokens[0]}(${this.formatParams(params)})`
//       }
//     };
//   }

//   /**
//    * 解析布尔操作指令
//    * 格式：[节点1名称] [节点2名称]...
//    */
//   parseBoolean(operation, tokens, currentNodes) {
//     if (tokens.length < 2) throw new Error('至少需要2个节点');
    
//     // 查找节点（支持按名称模糊匹配）
//     const targetNodes = tokens.map(name => {
//       const found = currentNodes.find(node => 
//         node.id.includes(name) || this.getNodeDisplayName(node).includes(name)
//       );
//       if (!found) throw new Error(`未找到节点: ${name}`);
//       return found;
//     });

//     // 创建操作节点
//     const opType = operation.toUpperCase();
//     const node = createOperationNode(opType, targetNodes);

//     return {
//       success: true,
//       data: {
//         type: 'boolean',
//         node: node,
//         command: `${operation}(${tokens.join(',')})`
//       }
//     };
//   }

//   /**
//    * 解析修改指令
//    * 格式：[节点名称] [参数键值对...]
//    */
//   parseModify(tokens, currentNodes) {
//     if (tokens.length < 2) throw new Error('缺少节点名称或参数');
//     const nodeName = tokens[0];
//     const node = currentNodes.find(n => 
//       n.id.includes(nodeName) || this.getNodeDisplayName(n).includes(nodeName)
//     );
//     if (!node) throw new Error(`未找到节点: ${nodeName}`);

//     // 解析修改参数
//     const params = this.parseParams(tokens.slice(1));
    
//     // 生成修改后的节点（深拷贝）
//     const updatedNode = JSON.parse(JSON.stringify(node));
//     if (params.position || params.rotation || params.scale) {
//       const matrix = this.buildTransformMatrix(params);
//       updateNodeTransform(updatedNode, matrix);
//     }
//     if (params.color) {
//       updateNodeColor(updatedNode, params.color);
//     }

//     return {
//       success: true,
//       data: {
//         type: 'modify',
//         originalId: node.id,
//         updatedNode: updatedNode,
//         command: `修改${nodeName}(${this.formatParams(params)})`
//       }
//     };
//   }

//   /**
//    * 解析参数键值对（如 宽度=2 颜色=红色）
//    */
//   parseParams(paramTokens, geometryType = '') {
//     const params = {};
//     paramTokens.forEach(token => {
//       const [key, value] = token.split('=');
//       if (!key || value === undefined) throw new Error(`无效参数格式: ${token}`);

//       // 转换值类型（数字/颜色）
//       let parsedValue = isNaN(Number(value)) ? value : Number(value);
      
//       // 特殊参数处理
//       switch (key) {
//         case '颜色':
//           params.color = getColorValue(parsedValue); // 调用颜色反向查找
//           break;
//         case '宽度':
//           params.width = parsedValue;
//           break;
//         case '高度':
//           params.height = parsedValue;
//           break;
//         case '深度':
//           params.depth = parsedValue;
//           break;
//         case '半径':
//           params.radius = parsedValue;
//           if (geometryType === 'cylinder') {
//             params.radiusTop = parsedValue;
//             params.radiusBottom = parsedValue;
//           }
//           break;
//         case '位置X':
//           params.position = { ...params.position, x: parsedValue };
//           break;
//         case '位置Y':
//           params.position = { ...params.position, y: parsedValue };
//           break;
//         case '位置Z':
//           params.position = { ...params.position, z: parsedValue };
//           break;
//         case '旋转X':
//           params.rotation = { ...params.rotation, x: parsedValue * Math.PI / 180 }; // 度转弧度
//           break;
//         case '旋转Y':
//           params.rotation = { ...params.rotation, y: parsedValue * Math.PI / 180 };
//           break;
//         case '旋转Z':
//           params.rotation = { ...params.rotation, z: parsedValue * Math.PI / 180 };
//           break;
//         default:
//           params[key] = parsedValue;
//       }
//     });
//     return params;
//   }

//   /**
//    * 根据位置/旋转/缩放参数构建变换矩阵
//    */
//   buildTransformMatrix(params) {
//     const matrix = new THREE.Matrix4();
//     if (params.position) {
//       matrix.setPosition(
//         params.position.x || 0,
//         params.position.y || 0,
//         params.position.z || 0
//       );
//     }
//     if (params.rotation) {
//       const quaternion = new THREE.Quaternion()
//         .setFromEuler(new THREE.Euler(
//           params.rotation.x || 0,
//           params.rotation.y || 0,
//           params.rotation.z || 0
//         ));
//       matrix.multiply(new THREE.Matrix4().makeRotationFromQuaternion(quaternion));
//     }
//     return matrix;
//   }

//   /**
//    * 获取节点显示名称（用于匹配）
//    */
//   getNodeDisplayName(node) {
//     if (node.type === 'primitive') {
//       // 反向查找几何体中文名称（取第一个）
//       const geomKey = Object.keys(GEOMETRY_MAP).find(k => k === node.geometry);
//       const geomName = geomKey ? GEOMETRY_MAP[geomKey][0] : node.geometry;
//       return `${geomName}_${node.id.slice(-4)}`; // 取ID后4位简化名称
//     }
//     // 反向查找操作中文名称（取第一个）
//     const opKey = Object.keys(OPERATION_MAP).find(k => k === node.op.toLowerCase());
//     const opName = opKey ? OPERATION_MAP[opKey][0] : node.op;
//     return `${opName}_${node.id.slice(-4)}`;
//   }

//   /**
//    * 格式化参数为可读字符串
//    */
//   formatParams(params) {
//     return Object.entries(params).map(([k, v]) => `${k}=${v}`).join(' ');
//   }
// }