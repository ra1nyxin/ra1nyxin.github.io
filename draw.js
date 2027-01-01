(function () {
  'use strict';
  var button = document.querySelector('.draw-toggle');
  if (!button) return;
  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext('2d');
  if (!ctx || !window.PointerEvent) return;
  canvas.className = 'draw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  var panel = document.createElement('div');
  panel.className = 'draw-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '画笔设置');
  panel.innerHTML = '<div class="draw-panel-title">☆ Brush settings <button type="button" class="draw-close" aria-label="关闭画笔设置">×</button></div>' +
    '<label>颜色 <input type="color" name="color" value="#d879ad"></label>' +
    '<label>大小 <input type="range" name="size" min="2" max="80" value="10"><output>10</output></label>' +
    '<label>柔硬度 <input type="range" name="hardness" min="0" max="100" value="100"><output>100%</output></label>' +
    '<label>平滑度 <input type="range" name="smoothing" min="0" max="90" value="20"><output>20%</output></label>' +
    '<p>右键打开设置 · 退出后涂鸦不会保存</p>';
  var settings = document.createElement('button');
  settings.type = 'button';
  settings.className = 'draw-settings';
  settings.textContent = '⚙';
  settings.title = '画笔设置';
  settings.setAttribute('aria-label', '画笔设置');
  settings.hidden = true;
  document.body.append(canvas, panel, settings);
  var active = false, current = null, pointerId = null, last = null, strokes = [];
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
  function resize() {
    if (!active) return;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    redraw();
  }
  function rgba(hex, alpha) {
    return 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + alpha + ')';
  }
  function stamp(x, y, stroke) {
    var radius = stroke.size / 2, sx = x - window.scrollX, sy = y - window.scrollY;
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
  function redraw() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    strokes.forEach(function (stroke) {
      if (!stroke.points.length) return;
      stamp(stroke.points[0].x, stroke.points[0].y, stroke);
      for (var i = 1; i < stroke.points.length; i++) segment(stroke.points[i - 1], stroke.points[i], stroke);
    });
  }
  function position(e) { return {x: e.clientX + window.scrollX, y: e.clientY + window.scrollY}; }
  function finish() {
    current = null; last = null; pointerId = null;
  }
  button.addEventListener('click', function () {
    if (active) {
      if (!window.confirm('退出画笔模式？本次涂鸦不会保存，并会被清除。')) return;
      active = false; finish(); strokes = [];
      panel.hidden = true; settings.hidden = true; canvas.hidden = true;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      button.classList.remove('drawing');
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', '开启画笔');
      button.title = '开启画笔';
    } else {
      active = true;
      canvas.hidden = false; settings.hidden = false;
      button.classList.add('drawing');
      button.setAttribute('aria-pressed', 'true');
      button.setAttribute('aria-label', '退出画笔');
      button.title = '退出画笔';
      resize();
    }
  });
  canvas.addEventListener('pointerdown', function (e) {
    if (!active || current || e.button !== 0) return;
    panel.hidden = true;
    e.preventDefault();
    pointerId = e.pointerId;
    canvas.setPointerCapture(pointerId);
    last = position(e);
    current = {color: color.value, size: Number(size.value), hardness: Number(hardness.value), points: [last]};
    strokes.push(current);
    stamp(last.x, last.y, current);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!current || e.pointerId !== pointerId) return;
    var target = position(e), factor = 1 - Number(smoothing.value) / 100;
    var point = {x: last.x + (target.x - last.x) * factor, y: last.y + (target.y - last.y) * factor};
    segment(last, point, current);
    current.points.push(point);
    last = point;
  });
  canvas.addEventListener('pointerup', function (e) {
    if (!current || e.pointerId !== pointerId) return;
    var point = position(e);
    segment(last, point, current); current.points.push(point);
    finish();
  });
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('lostpointercapture', finish);
  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault(); finish(); showPanel(e.clientX, e.clientY);
  });
  panel.querySelector('.draw-close').addEventListener('click', function () { panel.hidden = true; });
  settings.addEventListener('click', function () {
    if (!panel.hidden) { panel.hidden = true; return; }
    var rect = settings.getBoundingClientRect();
    showPanel(rect.left, rect.bottom + 6);
  });
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', function () { if (active) redraw(); }, {passive: true});
  button.hidden = false;
}());
