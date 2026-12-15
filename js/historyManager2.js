/**
 * 历史记录管理器
 * 负责Undo/Redo、指令记录与回放
 */
export class HistoryManager {
  constructor() {
    this.historyStack = []; // 历史状态栈（存储完整CSG树）
    this.redoStack = []; // 重做栈
    this.commandQueue = []; // 指令队列（用于回放）
    this.currentIndex = -1; // 当前历史索引
    this.replayTimer = null; // 回放定时器
    this.isReplaying = false; // 是否正在回放
  }

  /**
   * 记录当前状态到历史栈
   * @param {Object} csgTree - 当前CSG树
   * @param {string} command - 操作指令描述
   */
  recordState(csgTree, command) {
    // 清空重做栈（新操作后无法重做之前的步骤）
    this.redoStack = [];

    // 深拷贝CSG树（避免引用问题）
    const deepCopyTree = JSON.parse(JSON.stringify(csgTree));
    this.historyStack.push(deepCopyTree);

    // 记录指令
    this.commandQueue.push({
      time: Date.now(),
      command: command,
      tree: deepCopyTree
    });

    this.currentIndex = this.historyStack.length - 1;
  }

  /**
   * 撤销操作
   * @returns {Object|null} 撤销后的CSG树
   */
  undo() {
    if (this.currentIndex <= 0) return null;

    // 将当前状态压入重做栈
    this.redoStack.push(this.historyStack.pop());
    this.currentIndex--;

    return JSON.parse(JSON.stringify(this.historyStack[this.currentIndex]));
  }

  /**
   * 重做操作
   * @returns {Object|null} 重做后的CSG树
   */
  redo() {
    if (this.redoStack.length === 0) return null;

    const restoredState = this.redoStack.pop();
    this.historyStack.push(restoredState);
    this.currentIndex++;

    return JSON.parse(JSON.stringify(restoredState));
  }

  /**
   * 开始指令回放（修改：播放完停在最后一步）
   * @param {Function} updateCallback - 状态更新回调（参数：CSG树）
   * @param {number} speed - 回放速度（毫秒/步）
   */
  startReplay(updateCallback, speed = 1000) {
    if (this.isReplaying) this.stopReplay();
    if (this.commandQueue.length === 0) return;

    this.isReplaying = true;
    let currentStep = 0;

    this.replayTimer = setInterval(() => {
      if (currentStep >= this.commandQueue.length) {
        this.stopReplay();
        // 停留在最后一条记录
        if (this.commandQueue.length > 0) {
          const lastRecord = this.commandQueue[this.commandQueue.length - 1];
          updateCallback(JSON.parse(JSON.stringify(lastRecord.tree)));
          // 更新进度条到最后位置
          document.getElementById('replaySlider').value = this.commandQueue.length - 1;
        }
        return;
      }

      const { tree } = this.commandQueue[currentStep];
      updateCallback(JSON.parse(JSON.stringify(tree)));
      // 更新进度条
      document.getElementById('replaySlider').value = currentStep;
      currentStep++;
    }, speed);
  }

  /**
   * 暂停回放
   */
  pauseReplay() {
    if (this.replayTimer) {
      clearInterval(this.replayTimer);
      this.replayTimer = null;
    }
  }

  /**
   * 停止回放
   */
  stopReplay() {
    this.pauseReplay();
    this.isReplaying = false;
  }

  /**
   * 根据进度条位置跳转回放
   * @param {number} percent - 进度百分比（0-100）
   * @param {Function} updateCallback - 状态更新回调
   */
  jumpToReplayProgress(percent, updateCallback) {
    if (this.commandQueue.length === 0) return;

    const stepIndex = Math.min(
      Math.floor((percent / 100) * this.commandQueue.length),
      this.commandQueue.length - 1
    );

    const { tree } = this.commandQueue[stepIndex];
    updateCallback(JSON.parse(JSON.stringify(tree)));
    // 更新进度条显示
    document.getElementById('replaySlider').value = stepIndex;
  }

  /**
   * 获取指令队列（用于渲染历史记录列表）
   * @returns {Array} 指令队列
   */
  getCommandQueue() {
    return [...this.commandQueue];
  }

  /**
   * 清空所有历史记录
   */
  clearAll() {
    this.historyStack = [];
    this.redoStack = [];
    this.commandQueue = [];
    this.currentIndex = -1;
    this.stopReplay();
  }
}