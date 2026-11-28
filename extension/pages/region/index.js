/**
 * 区域框选页（静态页，不经过 webpack；MV3 CSP 禁止内联脚本，故逻辑独立成文件）。
 *
 * 快照来自 offscreen 文档捕获流的首帧，选区以 0~1 归一化坐标回传，
 * 因此不受预览图缩放、浏览器缩放、devicePixelRatio 影响。
 */
(function () {
  'use strict';

  // 与 src/interface/index.ts 的 Cmd / storage key 保持一致（静态页无法 import TS）
  var CMD_CLOSE_TAB = 6;
  var CMD_REGION_CONFIRM = 8;
  var CMD_REGION_CANCEL = 9;
  var SNAPSHOT_KEY = 'region_snapshot';

  var stage = document.getElementById('stage');
  var img = document.getElementById('snap');
  var sel = document.getElementById('sel');
  var sizeLabel = document.getElementById('size');
  var errBox = document.getElementById('err');
  var confirmBtn = document.getElementById('confirm');
  var cancelBtn = document.getElementById('cancel');
  var errCloseBtn = document.getElementById('err-close');

  var frameW = 0;
  var frameH = 0;
  var rect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  var ready = false;
  var decided = false;
  var drag = null;
  var MIN_SIZE = 0.02;

  function clamp (v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function imageRect () {
    return img.getBoundingClientRect();
  }

  function render () {
    if (!ready) {
      return;
    }
    var ir = imageRect();
    sel.style.left = (rect.x * ir.width) + 'px';
    sel.style.top = (rect.y * ir.height) + 'px';
    sel.style.width = (rect.w * ir.width) + 'px';
    sel.style.height = (rect.h * ir.height) + 'px';
    // 尺寸按捕获帧原始像素显示，与设计稿一致
    sizeLabel.textContent = Math.max(2, Math.round(rect.w * frameW)) + ' × ' +
      Math.max(2, Math.round(rect.h * frameH)) + ' px';
  }

  function send (cmd, extra) {
    var payload = { cmd: cmd };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) {
          payload[k] = extra[k];
        }
      }
    }
    try {
      chrome.runtime.sendMessage(payload, function () {
        // 读取 lastError，避免无回调时的 unchecked 警告
        void chrome.runtime.lastError;
      });
    } catch (e) {
      // 扩展上下文已卸载，忽略
    }
  }

  function closeTab () {
    send(CMD_CLOSE_TAB);
    try {
      window.close();
    } catch (e) {
      // tabs.create 打开的标签由 background 关闭
    }
  }

  function finish (cmd, extra) {
    if (decided) {
      return;
    }
    decided = true;
    send(cmd, extra);
    closeTab();
  }

  function cancel () {
    finish(CMD_REGION_CANCEL);
  }

  function confirmSel () {
    finish(CMD_REGION_CONFIRM, { rect: rect });
  }

  function showError () {
    errBox.classList.add('show');
  }

  function toNorm (e) {
    var ir = imageRect();
    return {
      x: clamp((e.clientX - ir.left) / ir.width, 0, 1),
      y: clamp((e.clientY - ir.top) / ir.height, 0, 1)
    };
  }

  function onDown (e) {
    if (!ready || decided || e.button !== 0) {
      return;
    }
    var p = toNorm(e);
    var corner = e.target && e.target.getAttribute ? e.target.getAttribute('data-corner') : null;
    var mode;
    if (corner) {
      mode = 'resize';
    } else if (e.target === sel || sel.contains(e.target)) {
      mode = 'move';
    } else {
      mode = 'create';
    }
    drag = {
      mode: mode,
      corner: corner,
      start: p,
      base: { x: rect.x, y: rect.y, w: rect.w, h: rect.h }
    };
    if (mode === 'create') {
      rect = { x: p.x, y: p.y, w: 0, h: 0 };
      render();
    }
    e.preventDefault();
  }

  function onMove (e) {
    if (!drag || !ready || decided) {
      return;
    }
    var p = toNorm(e);
    var b = drag.base;

    if (drag.mode === 'create') {
      var x0 = Math.min(drag.start.x, p.x);
      var y0 = Math.min(drag.start.y, p.y);
      var x1 = Math.max(drag.start.x, p.x);
      var y1 = Math.max(drag.start.y, p.y);
      rect = {
        x: x0,
        y: y0,
        w: clamp(Math.max(MIN_SIZE, x1 - x0), MIN_SIZE, 1 - x0),
        h: clamp(Math.max(MIN_SIZE, y1 - y0), MIN_SIZE, 1 - y0)
      };
    } else if (drag.mode === 'move') {
      rect = {
        x: clamp(b.x + (p.x - drag.start.x), 0, 1 - b.w),
        y: clamp(b.y + (p.y - drag.start.y), 0, 1 - b.h),
        w: b.w,
        h: b.h
      };
    } else {
      // 四角缩放：对角固定，跟随拖拽角
      var fixedX = (drag.corner === 'nw' || drag.corner === 'sw') ? (b.x + b.w) : b.x;
      var fixedY = (drag.corner === 'nw' || drag.corner === 'ne') ? (b.y + b.h) : b.y;
      var nx = Math.min(fixedX, p.x);
      var nx2 = Math.max(fixedX, p.x);
      var ny = Math.min(fixedY, p.y);
      var ny2 = Math.max(fixedY, p.y);
      rect = {
        x: nx,
        y: ny,
        w: clamp(Math.max(MIN_SIZE, nx2 - nx), MIN_SIZE, 1 - nx),
        h: clamp(Math.max(MIN_SIZE, ny2 - ny), MIN_SIZE, 1 - ny)
      };
    }
    render();
  }

  function onUp () {
    drag = null;
  }

  stage.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  window.addEventListener('resize', render);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      cancel();
    }
  });

  confirmBtn.addEventListener('click', confirmSel);
  cancelBtn.addEventListener('click', cancel);
  errCloseBtn.addEventListener('click', cancel);

  // 用户直接关闭标签页时兜底：通知 offscreen 释放尚未开始录制的捕获流
  window.addEventListener('pagehide', function () {
    if (!decided) {
      decided = true;
      try {
        chrome.runtime.sendMessage({ cmd: CMD_REGION_CANCEL });
      } catch (e) {
        // 忽略
      }
    }
  });

  chrome.storage.session.get(SNAPSHOT_KEY, function (result) {
    var raw = result ? result[SNAPSHOT_KEY] : '';
    var snap = null;
    try {
      snap = JSON.parse(raw);
    } catch (e) {
      snap = null;
    }
    if (!snap || !snap.dataUrl || !snap.width || !snap.height) {
      showError();
      return;
    }
    frameW = snap.width;
    frameH = snap.height;
    img.onload = function () {
      ready = true;
      render();
    };
    img.onerror = showError;
    img.src = snap.dataUrl;
  });
})();
