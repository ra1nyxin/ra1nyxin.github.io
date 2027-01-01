(function () {
  'use strict';
  var button = document.querySelector('.draw-toggle');
  if (!button) return;
  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext('2d');
  if (!ctx || !window.PointerEvent) return;
  var mainCtx = ctx, layer = document.createElement('canvas'), layerCtx = layer.getContext('2d');
  var base = document.createElement('canvas'), baseCtx = base.getContext('2d'), frame = 0;
  canvas.className = 'draw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  var panel = document.createElement('div');
  panel.className = 'draw-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '画笔设置');
  panel.innerHTML = '<div class="draw-panel-title">☆ Brush settings <button type="button" class="draw-close" aria-label="关闭画笔设置">×</button></div>' +
    '<label>工具 <select name="tool"><option value="pencil">铅笔</option><option value="highlighter">荧光笔</option><option value="correction">涂改带</option><option value="brush">刷子</option><option value="bucket">油漆桶</option><option value="eraser">橡皮擦</option></select></label>' +
    '<label>颜色 <input type="color" name="color" value="#d879ad"></label>' +
    '<label>大小 <input type="range" name="size" min="2" max="80" value="10"><output>10</output></label>' +
    '<label>柔硬度 <input type="range" name="hardness" min="0" max="100" value="100"><output>100%</output></label>' +
    '<label>平滑度 <input type="range" name="smoothing" min="0" max="90" value="20"><output>20%</output></label>' +
    '<label>不透明度 <input type="range" name="opacity" min="1" max="100" value="100"><output>100%</output></label>' +
    '<label>填充容差 <input type="range" name="tolerance" min="0" max="100" value="25"><output>25%</output></label>' +
    '<button type="button" class="draw-undo">↶ Undo</button><p>Ctrl+Z 撤销 · 右键设置 · 退出后不保存</p><p class="draw-status" aria-live="polite"></p>';
  var settings = document.createElement('button');
  settings.type = 'button';
  settings.className = 'draw-settings';
  settings.textContent = '✎';
  settings.title = '画笔设置';
  settings.setAttribute('aria-label', '画笔设置');
  settings.hidden = true;
  var toolbar = document.createElement('div');
  toolbar.className = 'draw-toolbar'; toolbar.hidden = true;
  var quickUndo = document.createElement('button');
  quickUndo.type = 'button'; quickUndo.textContent = '↶'; quickUndo.title = '撤销'; quickUndo.setAttribute('aria-label', '撤销');
  var fullscreen = document.createElement('button');
  fullscreen.type = 'button'; fullscreen.textContent = '⛶'; fullscreen.title = '全屏'; fullscreen.setAttribute('aria-label', '全屏');
  var resetView = document.createElement('button');
  resetView.type = 'button'; resetView.textContent = '⟲'; resetView.title = '重置画布视角'; resetView.setAttribute('aria-label', '重置画布视角');
  var placeholder = document.createComment('draw toggle position');
  button.parentNode.insertBefore(placeholder, button);
  toolbar.append(settings, quickUndo, fullscreen, resetView);
  document.body.append(canvas, panel, toolbar);
  var site = document.querySelector('.site');
  var originalTransform = site.style.transform, originalOrigin = site.style.transformOrigin;
  var view = {scale: 1, angle: 0, x: 0, y: 0};
  var touches = new Map(), gesture = null, gestureFrame = 0, touchDrawing = false, ownFullscreen = false;
  var active = false, current = null, pointerId = null, last = null, strokes = [], undoable = 0;
  var tool = panel.querySelector('[name=tool]');
  var opacity = panel.querySelector('[name=opacity]');
  var tolerance = panel.querySelector('[name=tolerance]');
  var status = panel.querySelector('.draw-status');
  var undoButton = panel.querySelector('.draw-undo');
  var ratio = 1;
  var color = panel.querySelector('[name=color]');
  var size = panel.querySelector('[name=size]');
  var hardness = panel.querySelector('[name=hardness]');
  var smoothing = panel.querySelector('[name=smoothing]');
  panel.querySelectorAll('input[type=range]').forEach(function (input) {
    input.addEventListener('input', function () {
      input.nextElementSibling.textContent = input.value + (input.name === 'size' ? '' : '%');
    });
  });
  function showPanel(x, y) {
    panel.hidden = false;
    panel.style.left = '0px'; panel.style.top = '0px';
    var rect = panel.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
    panel.style.top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) + 'px';
  }
  function applyView() {
    var c = Math.cos(view.angle) * view.scale, n = Math.sin(view.angle) * view.scale;
    var ox = site.offsetLeft - window.scrollX, oy = site.offsetTop - window.scrollY;
    site.style.transformOrigin = '0 0';
    site.style.transform = 'matrix(' + [c, n, -n, c, c*ox-n*oy+view.x-ox, n*ox+c*oy+view.y-oy].join(',') + ')';
  }
  function toScreen(x, y) {
    var c = Math.cos(view.angle) * view.scale, n = Math.sin(view.angle) * view.scale;
    x -= window.scrollX; y -= window.scrollY;
    return {x: c*x-n*y+view.x, y: n*x+c*y+view.y};
  }
  function toDocument(x, y) {
    x -= view.x; y -= view.y;
    var c = Math.cos(view.angle)/view.scale, n = Math.sin(view.angle)/view.scale;
    return {x: c*x+n*y+window.scrollX, y: -n*x+c*y+window.scrollY};
  }
  function resetTransform() {
    view = {scale: 1, angle: 0, x: 0, y: 0};
    applyView(); redraw();
  }
  function resize() {
    if (!active) return;
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    mainCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layer.width = canvas.width; layer.height = canvas.height;
    base.width = canvas.width; base.height = canvas.height;
    baseCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layerCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    applyView(); redraw();
  }
  function rgba(hex, alpha) {
    return 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + alpha + ')';
  }
  function stamp(x, y, stroke) {
    var pt = toScreen(x, y), radius = stroke.size * view.scale / 2, sx = pt.x, sy = pt.y;
    if (sx < -radius || sy < -radius || sx > window.innerWidth + radius || sy > window.innerHeight + radius) return;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    if (stroke.hardness >= 100) ctx.fillStyle = stroke.color;
    else {
      var grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
      grad.addColorStop(0, rgba(stroke.color, 1));
      grad.addColorStop(stroke.hardness / 100, rgba(stroke.color, 1));
      grad.addColorStop(1, rgba(stroke.color, 0));
      ctx.fillStyle = grad;
    }
    ctx.fill();
  }
  function segment(a, b, stroke) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, stroke.size / 4)));
    for (var i = 1; i <= steps; i++) stamp(a.x + dx * i / steps, a.y + dy * i / steps, stroke);
  }
  // Rebuild the cached completed drawing only when history or viewport changes.
  function redraw() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    mainCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    strokes.forEach(function (stroke) {
      if (stroke === current) return;
      if (stroke.image) {
        mainCtx.save();
        mainCtx.translate(view.x, view.y); mainCtx.rotate(view.angle); mainCtx.scale(view.scale, view.scale);
        mainCtx.translate(-window.scrollX, -window.scrollY);
        mainCtx.translate(stroke.scrollX, stroke.scrollY);
        mainCtx.rotate(-stroke.angle); mainCtx.scale(1 / stroke.scale, 1 / stroke.scale);
        mainCtx.translate(-stroke.viewX, -stroke.viewY);
        mainCtx.drawImage(stroke.image, stroke.x, stroke.y, stroke.width, stroke.height);
        mainCtx.restore();
        return;
      }
      if (!stroke.points.length) return;
      layerCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx = layerCtx;
      stamp(stroke.points[0].x, stroke.points[0].y, stroke);
      for (var i = 1; i < stroke.points.length; i++) segment(stroke.points[i - 1], stroke.points[i], stroke);
      ctx = mainCtx;
      mainCtx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      mainCtx.globalAlpha = stroke.alpha;
      mainCtx.drawImage(layer, 0, 0, canvas.width, canvas.height, 0, 0, window.innerWidth, window.innerHeight);
      mainCtx.globalAlpha = 1;
      mainCtx.globalCompositeOperation = 'source-over';
    });
    if (current) {
      captureBase();
      layerCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx = layerCtx;
      stamp(current.points[0].x, current.points[0].y, current);
      for (var i = 1; i < current.points.length; i++) segment(current.points[i - 1], current.points[i], current);
      ctx = mainCtx;
      present();
    }
  }
  function captureBase() {
    baseCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    baseCtx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, window.innerWidth, window.innerHeight);
  }
  function present() {
    frame = 0;
    if (!active || !current) return;
    mainCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    mainCtx.drawImage(base, 0, 0, canvas.width, canvas.height, 0, 0, window.innerWidth, window.innerHeight);
    mainCtx.globalCompositeOperation = current.tool === 'eraser' ? 'destination-out' : 'source-over';
    mainCtx.globalAlpha = current.alpha;
    mainCtx.drawImage(layer, 0, 0, canvas.width, canvas.height, 0, 0, window.innerWidth, window.innerHeight);
    mainCtx.globalAlpha = 1;
    mainCtx.globalCompositeOperation = 'source-over';
  }
  function schedulePresent() {
    if (!frame) frame = requestAnimationFrame(present);
  }
  function commit(action) {
    strokes.push(action);
    undoable = Math.min(50, undoable + 1);
    undoButton.disabled = false; quickUndo.disabled = false;
  }
  function undo() {
    if (!active || current || !undoable) return;
    strokes.pop();
    undoable--;
    undoButton.disabled = !undoable; quickUndo.disabled = !undoable;
    status.textContent = '已撤销一步';
    redraw();
  }
  function fillAt(e) {
    var width = canvas.width, height = canvas.height;
    var x = Math.floor(e.clientX * ratio), y = Math.floor(e.clientY * ratio);
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    var pixels = ctx.getImageData(0, 0, width, height).data;
    var alphaLimit = Math.max(1, Math.round(255 * Number(tolerance.value) / 100));
    var start = y * width + x;
    if (pixels[start * 4 + 3] >= alphaLimit) {
      status.textContent = '请点在笔迹围成的空白区域内';
      return;
    }
    var seen = new Uint8Array(width * height), stack = [start], spans = [];
    var minX = width, minY = height, maxX = 0, maxY = 0, leaks = false;
    while (stack.length) {
      var idx = stack.pop(), row = Math.floor(idx / width), col = idx % width;
      if (seen[idx] || pixels[idx * 4 + 3] >= alphaLimit) continue;
      var left = col, right = col;
      while (left > 0 && !seen[row * width + left - 1] && pixels[(row * width + left - 1) * 4 + 3] < alphaLimit) left--;
      while (right + 1 < width && !seen[row * width + right + 1] && pixels[(row * width + right + 1) * 4 + 3] < alphaLimit) right++;
      if (left === 0 || right === width - 1 || row === 0 || row === height - 1) { leaks = true; break; }
      spans.push([row, left, right]);
      minX = Math.min(minX, left); maxX = Math.max(maxX, right);
      minY = Math.min(minY, row); maxY = Math.max(maxY, row);
      for (var n = left; n <= right; n++) {
        seen[row * width + n] = 1;
        if (!seen[(row - 1) * width + n] && pixels[((row - 1) * width + n) * 4 + 3] < alphaLimit &&
            (n === left || seen[(row - 1) * width + n - 1] || pixels[((row - 1) * width + n - 1) * 4 + 3] >= alphaLimit)) stack.push((row - 1) * width + n);
        if (!seen[(row + 1) * width + n] && pixels[((row + 1) * width + n) * 4 + 3] < alphaLimit &&
            (n === left || seen[(row + 1) * width + n - 1] || pixels[((row + 1) * width + n - 1) * 4 + 3] >= alphaLimit)) stack.push((row + 1) * width + n);
      }
    }
    if (leaks || !spans.length) { status.textContent = '区域未闭合或超出屏幕，未填充'; showPanel(e.clientX, e.clientY); return; }
    var patch = document.createElement('canvas');
    patch.width = maxX - minX + 1; patch.height = maxY - minY + 1;
    var pc = patch.getContext('2d'), data = pc.createImageData(patch.width, patch.height);
    var hex = color.value, red = parseInt(hex.slice(1,3),16), green = parseInt(hex.slice(3,5),16), blue = parseInt(hex.slice(5,7),16);
    spans.forEach(function (span) {
      for (var col = span[1]; col <= span[2]; col++) {
        var i = ((span[0] - minY) * patch.width + col - minX) * 4;
        data.data[i] = red; data.data[i+1] = green; data.data[i+2] = blue; data.data[i+3] = Math.round(Number(opacity.value) * 2.55);
      }
    });
    pc.putImageData(data, 0, 0);
    commit({image:patch, x:minX / ratio, y:minY / ratio, width:patch.width / ratio, height:patch.height / ratio, scrollX:window.scrollX, scrollY:window.scrollY, angle:view.angle, scale:view.scale, viewX:view.x, viewY:view.y});
    status.textContent = '填充完成'; redraw();
  }
  undoButton.addEventListener('click', undo);
  quickUndo.addEventListener('click', undo);
  resetView.addEventListener('click', resetTransform);
  fullscreen.addEventListener('click', async function () {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); ownFullscreen = false; }
      else { await document.documentElement.requestFullscreen(); ownFullscreen = true; }
    } catch (err) { status.textContent = '当前浏览器无法进入全屏'; showPanel(8, 8); }
  });
  document.addEventListener('fullscreenchange', function () {
    fullscreen.textContent = document.fullscreenElement ? '⛶−' : '⛶';
    fullscreen.setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '全屏');
    if (!document.fullscreenElement) ownFullscreen = false;
  });
  document.addEventListener('keydown', function (e) {
    if (!active || !e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.key.toLowerCase() !== 'z') return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault(); undo();
  });
  function position(e) { return toDocument(e.clientX, e.clientY); }
  function finish() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (current) present();
    current = null; last = null; pointerId = null;
  }
  button.addEventListener('click', function () {
    if (active) {
      if (!window.confirm('退出画笔模式？本次涂鸦不会保存，并会被清除。')) return;
      active = false; finish(); strokes = []; undoable = 0; undoButton.disabled = true; quickUndo.disabled = true; status.textContent = '';
      touches.clear(); gesture = null; touchDrawing = false;
      if (gestureFrame) { cancelAnimationFrame(gestureFrame); gestureFrame = 0; }
      if (ownFullscreen && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      ownFullscreen = false;
      site.style.transform = originalTransform; site.style.transformOrigin = originalOrigin;
      view = {scale:1, angle:0, x:0, y:0};
      placeholder.parentNode.insertBefore(button, placeholder.nextSibling);
      panel.hidden = true; toolbar.hidden = true; settings.hidden = true; canvas.hidden = true;
      ctx = mainCtx;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      button.classList.remove('drawing');
      button.setAttribute('aria-pressed', 'false');
      button.textContent = '✎';
      button.setAttribute('aria-label', '开启画笔');
      button.title = '开启画笔';
    } else {
      active = true;
      canvas.hidden = false; settings.hidden = false; toolbar.hidden = false;
      toolbar.appendChild(button);
      button.classList.add('drawing');
      button.setAttribute('aria-pressed', 'true');
      button.innerHTML = '<svg class="draw-exit-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 21h14M7 21V4l10-2v19M7 4l10 2M13.5 12h.01" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      button.setAttribute('aria-label', '退出画笔');
      button.title = '退出画笔';
      resize();
    }
  });
  function pair() {
    var a = Array.from(touches.values());
    var dx = a[1].x-a[0].x, dy = a[1].y-a[0].y;
    return {x:(a[0].x+a[1].x)/2, y:(a[0].y+a[1].y)/2, distance:Math.max(1,Math.hypot(dx,dy)), angle:Math.atan2(dy,dx)};
  }
  function beginGesture() {
    if (current && touchDrawing) {
      finish(); strokes.pop(); undoable = Math.max(0, undoable-1);
      undoButton.disabled = quickUndo.disabled = !undoable; redraw();
    }
    pointerId = null; touchDrawing = false;
    var p = pair();
    gesture = {distance:p.distance, angle:p.angle, scale:view.scale, rotation:view.angle, anchor:toDocument(p.x,p.y)};
  }
  function updateGesture() {
    var p = pair(), a = gesture.anchor;
    view.scale = Math.max(0.3, Math.min(4, gesture.scale * p.distance / gesture.distance));
    view.angle = gesture.rotation + p.angle - gesture.angle;
    var c=Math.cos(view.angle)*view.scale, n=Math.sin(view.angle)*view.scale;
    var dx=a.x-window.scrollX, dy=a.y-window.scrollY;
    view.x=p.x-(c*dx-n*dy); view.y=p.y-(n*dx+c*dy);
    applyView();
    if (!gestureFrame) gestureFrame=requestAnimationFrame(function () { gestureFrame=0; if (active) redraw(); });
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!active || e.button !== 0) return;
    if (e.pointerType === 'touch') {
      if (current && !touchDrawing) return;
      touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      canvas.setPointerCapture(e.pointerId);
      if (touches.size === 2) { e.preventDefault(); beginGesture(); return; }
      if (touches.size > 1 || gesture) return;
    } else if (current || touches.size) return;
    panel.hidden = true; e.preventDefault();
    if (tool.value === 'bucket') {
      if (e.pointerType === 'touch') { pointerId = e.pointerId; touchDrawing = true; }
      else fillAt(e);
      return;
    }
    pointerId = e.pointerId; canvas.setPointerCapture(pointerId);
    touchDrawing = e.pointerType === 'touch';
    last = position(e);
    var chosen = tool.value;
    current = {tool: chosen, color: chosen === 'correction' ? '#ffffff' : color.value,
      size: Number(size.value), hardness: chosen === 'pencil' || chosen === 'correction' || chosen === 'eraser' ? 100 : Number(hardness.value),
      alpha: chosen === 'eraser' || chosen === 'correction' ? 1 : Number(opacity.value) / 100 * (chosen === 'highlighter' ? 0.3 : 1), points: [last]};
    captureBase(); layerCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx = layerCtx; stamp(last.x, last.y, current); ctx = mainCtx;
    commit(current); schedulePresent();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if (gesture && touches.size >= 2) { e.preventDefault(); updateGesture(); return; }
      if (gesture) return;
    }
    if (!current || e.pointerId !== pointerId) return;
    var target = position(e), factor = 1 - Number(smoothing.value) / 100;
    var point = {x: last.x + (target.x - last.x) * factor, y: last.y + (target.y - last.y) * factor};
    current.points.push(point);
    ctx = layerCtx; segment(last, point, current); ctx = mainCtx;
    last = point; schedulePresent();
  });
  function pointerEnd(e, cancelled) {
    if (touches.has(e.pointerId)) {
      touches.delete(e.pointerId);
      if (gesture) {
        if (!touches.size) gesture = null;
        return;
      }
    }
    if (e.pointerId !== pointerId) return;
    if (current && !cancelled) {
      var point = position(e); current.points.push(point);
      ctx = layerCtx; segment(last, point, current); ctx = mainCtx;
    } else if (!current && touchDrawing && !cancelled && tool.value === 'bucket') fillAt(e);
    finish(); touchDrawing = false;
  }
  canvas.addEventListener('pointerup', function(e) { pointerEnd(e, false); });
  canvas.addEventListener('pointercancel', function(e) { pointerEnd(e, true); });
  canvas.addEventListener('lostpointercapture', function(e) { pointerEnd(e, true); });
  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault(); finish(); showPanel(e.clientX, e.clientY);
  });
  panel.querySelector('.draw-close').addEventListener('click', function () { panel.hidden = true; });
  settings.addEventListener('click', function () {
    if (!panel.hidden) { panel.hidden = true; return; }
    var rect = settings.getBoundingClientRect();
    panel.hidden = false;
    showPanel(rect.left, rect.top - panel.getBoundingClientRect().height - 6);
  });
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', function () { if (active) { applyView(); redraw(); } }, {passive: true});
  undoButton.disabled = true; quickUndo.disabled = true;
  button.hidden = false;
}());
