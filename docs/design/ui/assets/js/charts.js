/* 辰光 Agent 平台 · 手写 SVG / HTML 图表（无第三方依赖，颜色由 app.css 中的设计令牌控制） */
(function () {
  'use strict';

  let uid = 0;
  const NS = 'http://www.w3.org/2000/svg';

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtNum(n) {
    return Number(n).toLocaleString('zh-CN');
  }

  function fmtK(n) {
    if (n >= 1000000) return (n / 1000000) + 'M';
    if (n >= 1000) {
      const v = n / 1000;
      return (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1)) + 'K';
    }
    return String(Math.round(n));
  }

  function niceStep(range, count) {
    const raw = range / Math.max(count, 1);
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const norm = raw / mag;
    let step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5;
    else step = 10;
    return step * mag;
  }

  function sparklineHTML(values, options) {
    options = options || {};
    const w = options.width || 96;
    const h = options.height || 28;
    const pad = 2;
    const min = Math.min.apply(null, values);
    const max = Math.max.apply(null, values);
    const span = max - min || 1;
    const step = (w - pad * 2) / Math.max(values.length - 1, 1);
    const pts = values.map(function (v, i) {
      return [pad + i * step, h - pad - ((v - min) / span) * (h - pad * 2)];
    });
    const line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    const area = line + ' L' + (w - pad) + ' ' + (h - pad) + ' L' + pad + ' ' + (h - pad) + ' Z';
    const last = pts[pts.length - 1];
    return '<svg class="spark-svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' +
      '<path class="spark-area" d="' + area + '"></path>' +
      '<path class="spark-line" d="' + line + '"></path>' +
      '<circle class="spark-dot" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.6"></circle>' +
      '</svg>';
  }

  function line(container, config) {
    if (!container) return;
    const labels = config.labels || [];
    const series = config.series || [];
    const W = 720;
    const H = config.height || 224;
    const m = { top: 18, right: 62, bottom: 32, left: 46 };
    const pw = W - m.left - m.right;
    const ph = H - m.top - m.bottom;
    const all = [];
    series.forEach(function (s) { s.values.forEach(function (v) { all.push(Number(v)); }); });
    const dataMax = Math.max.apply(null, all.concat([1]));
    const dataMin = Math.min.apply(null, all.concat([0]));
    const min = config.zero === false ? dataMin : 0;
    const ticks = config.yTicks || 4;
    const step = niceStep((dataMax - min) * 1.08, ticks);
    const max = Math.ceil((dataMax * 1.04) / step) * step;
    const tickVals = [];
    for (let v = Math.max(0, Math.floor(min / step) * step); v <= max + step * 0.001; v += step) tickVals.push(v);
    const n = labels.length;
    const xAt = function (i) { return m.left + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw); };
    const yAt = function (v) { return m.top + ph - ((v - min) / (max - min || 1)) * ph; };
    const gid = 'chart-grad-' + (++uid);
    const colors = ['blue', 'teal', 'amber'];
    const legend = series.length > 1 && config.legend !== false
      ? '<div class="chart-legend">' + series.map(function (s, i) {
          return '<span class="legend-item"><i class="legend-swatch legend-' + colors[i % 3] + '"></i>' + esc(s.name || ('系列 ' + (i + 1))) + '</span>';
        }).join('') + '</div>'
      : '';
    let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(config.ariaLabel || config.name || '趋势图') + '" tabindex="0" preserveAspectRatio="xMidYMid meet">';
    svg += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" class="stop-blue-top"></stop><stop offset="100%" class="stop-blue-bottom"></stop></linearGradient></defs>';
    tickVals.forEach(function (v) {
      const y = yAt(v);
      svg += '<line class="chart-grid" x1="' + m.left + '" y1="' + y.toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="chart-tick chart-tick-y" x="' + (m.left - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + fmtK(v) + '</text>';
    });
    const skip = n > 9 ? Math.ceil(n / 7) : 1;
    labels.forEach(function (label, i) {
      if (i % skip !== 0 && i !== n - 1) return;
      svg += '<text class="chart-tick" x="' + xAt(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(label) + '</text>';
    });
    svg += '<line class="chart-axis" x1="' + m.left + '" y1="' + (m.top + ph) + '" x2="' + (W - m.right) + '" y2="' + (m.top + ph) + '"></line>';
    series.forEach(function (s, si) {
      const color = s.color || colors[si % 3];
      const pts = s.values.map(function (v, i) { return [xAt(i), yAt(Number(v))]; });
      const linePath = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
      if (si === 0 && s.area !== false) {
        const areaPath = linePath + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (m.top + ph).toFixed(1) + ' L' + pts[0][0].toFixed(1) + ' ' + (m.top + ph).toFixed(1) + ' Z';
        svg += '<path class="chart-area" d="' + areaPath + '" fill="url(#' + gid + ')"></path>';
      }
      svg += '<path class="chart-line series-stroke-' + color + '" d="' + linePath + '"></path>';
      const last = pts[pts.length - 1];
      svg += '<circle class="chart-dot series-fill-' + color + '" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4"></circle>';
      if (s.endLabel !== false) {
        const lastVal = s.values[s.values.length - 1];
        const text = typeof config.format === 'function' ? config.format(lastVal) : fmtNum(lastVal);
        svg += '<text class="chart-endlabel" x="' + (last[0] + 10).toFixed(1) + '" y="' + (last[1] + 4).toFixed(1) + '">' + esc(text) + '</text>';
      }
    });
    svg += '<line class="chart-crosshair" x1="0" y1="' + m.top + '" x2="0" y2="' + (m.top + ph) + '" visibility="hidden"></line>';
    series.forEach(function (s, si) {
      const color = s.color || colors[si % 3];
      svg += '<circle class="chart-focus series-fill-' + color + '" r="5" cx="0" cy="0" visibility="hidden"></circle>';
    });
    svg += '</svg>';
    container.innerHTML = '<div class="chart-wrap">' + legend + svg + '<div class="chart-tip" role="status" hidden></div></div>';

    const wrap = container.querySelector('.chart-wrap');
    const svgEl = wrap.querySelector('svg');
    const tip = wrap.querySelector('.chart-tip');
    const cross = svgEl.querySelector('.chart-crosshair');
    const focuses = Array.prototype.slice.call(svgEl.querySelectorAll('.chart-focus'));
    let active = -1;
    function show(i, clientX) {
      if (i < 0 || i >= n) return;
      active = i;
      const x = xAt(i);
      cross.setAttribute('x1', x.toFixed(1));
      cross.setAttribute('x2', x.toFixed(1));
      cross.setAttribute('visibility', 'visible');
      series.forEach(function (s, si) {
        const y = yAt(Number(s.values[i]));
        focuses[si].setAttribute('cx', x.toFixed(1));
        focuses[si].setAttribute('cy', y.toFixed(1));
        focuses[si].setAttribute('visibility', 'visible');
      });
      let html = '<div class="chart-tip-title">' + esc(labels[i]) + '</div>';
      series.forEach(function (s, si) {
        const color = s.color || colors[si % 3];
        const val = typeof config.format === 'function' ? config.format(s.values[i]) : fmtNum(s.values[i]);
        html += '<div class="chart-tip-row"><i class="legend-swatch legend-' + color + '"></i><span>' + esc(s.name || '') + '</span><b>' + esc(val) + (config.unit ? ' ' + esc(config.unit) : '') + '</b></div>';
      });
      tip.innerHTML = html;
      tip.hidden = false;
      const rect = svgEl.getBoundingClientRect();
      const px = rect.width ? ((x / W) * rect.width) : 0;
      const wrapW = wrap.clientWidth || rect.width;
      tip.style.left = Math.min(Math.max(px + 14, 8), Math.max(wrapW - 184, 8)) + 'px';
      tip.style.top = '6px';
    }
    function hide() {
      active = -1;
      cross.setAttribute('visibility', 'hidden');
      focuses.forEach(function (f) { f.setAttribute('visibility', 'hidden'); });
      tip.hidden = true;
    }
    function nearest(clientX) {
      const rect = svgEl.getBoundingClientRect();
      if (!rect.width) return 0;
      const vx = ((clientX - rect.left) / rect.width) * W;
      return Math.max(0, Math.min(n - 1, Math.round(((vx - m.left) / pw) * (n - 1))));
    }
    svgEl.addEventListener('pointermove', function (e) { show(nearest(e.clientX)); });
    svgEl.addEventListener('pointerleave', hide);
    svgEl.addEventListener('focus', function () { show(n - 1); });
    svgEl.addEventListener('blur', hide);
    svgEl.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, (active < 0 ? n - 1 : active - 1))); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(Math.min(n - 1, (active < 0 ? 0 : active + 1))); }
      if (e.key === 'Escape') hide();
    });
    wrap.dataset.chartReady = '1';
  }

  function area(container, config) {
    const c = Object.assign({}, config, { series: [{ name: config.name || '数值', values: config.values, color: config.color || 'blue' }], legend: false });
    line(container, c);
  }

  function hbars(container, config) {
    if (!container) return;
    const items = config.items || [];
    const W = 720;
    const rowH = config.rowHeight || 34;
    const H = Math.max(items.length * rowH + 10, rowH + 10);
    const labelW = config.labelWidth || 168;
    const valueW = config.valueWidth || 70;
    const barX = labelW + 12;
    const barMax = W - barX - valueW - 14;
    const max = config.max || Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
    const color = config.color || 'blue';
    let svg = '<svg class="chart-svg hbar-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(config.ariaLabel || '排行条形图') + '">';
    items.forEach(function (item, i) {
      const cy = 8 + i * rowH + rowH / 2;
      const bw = Math.max(4, (item.value / max) * barMax);
      const x = barX;
      const y = cy - 7;
      svg += '<text class="chart-label" x="0" y="' + (cy + 4).toFixed(1) + '">' + esc(item.label) + '</text>';
      svg += '<rect class="chart-track" x="' + x + '" y="' + y + '" width="' + barMax + '" height="14" rx="4"></rect>';
      svg += '<path class="chart-bar series-fill-' + color + '" d="M' + x + ' ' + y + ' H' + (x + bw - 4).toFixed(1) + ' Q' + (x + bw).toFixed(1) + ' ' + y + ' ' + (x + bw).toFixed(1) + ' ' + (y + 4) + ' V' + (y + 10) + ' Q' + (x + bw).toFixed(1) + ' ' + (y + 14) + ' ' + (x + bw - 4).toFixed(1) + ' ' + (y + 14) + ' H' + x + ' Z"><title>' + esc(item.label) + '：' + fmtNum(item.value) + '</title></path>';
      const text = item.display || (typeof config.format === 'function' ? config.format(item.value) : fmtNum(item.value));
      svg += '<text class="chart-value" x="' + W + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="end">' + esc(text) + '</text>';
    });
    svg += '</svg>';
    container.innerHTML = '<div class="chart-wrap">' + svg + '</div>';
  }

  function columns(container, config) {
    if (!container) return;
    const labels = config.labels || [];
    const values = config.values || [];
    const W = 720;
    const H = config.height || 220;
    const m = { top: 26, right: 18, bottom: 32, left: 46 };
    const pw = W - m.left - m.right;
    const ph = H - m.top - m.bottom;
    const dataMax = Math.max.apply(null, values.concat([1]));
    const step = niceStep(dataMax * 1.12, config.yTicks || 4);
    const max = Math.ceil((dataMax * 1.06) / step) * step;
    const tickVals = [];
    for (let v = 0; v <= max + step * 0.001; v += step) tickVals.push(v);
    const band = pw / Math.max(labels.length, 1);
    const bw = Math.min(24, band * 0.44);
    const yAt = function (v) { return m.top + ph - (v / max) * ph; };
    const maxIndex = values.indexOf(Math.max.apply(null, values));
    let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(config.ariaLabel || '柱状图') + '" preserveAspectRatio="xMidYMid meet">';
    tickVals.forEach(function (v) {
      const y = yAt(v);
      svg += '<line class="chart-grid" x1="' + m.left + '" y1="' + y.toFixed(1) + '" x2="' + (W - m.right) + '" y2="' + y.toFixed(1) + '"></line>';
      svg += '<text class="chart-tick" x="' + (m.left - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + fmtK(v) + '</text>';
    });
    labels.forEach(function (label, i) {
      const cx = m.left + band * i + band / 2;
      const y = yAt(values[i]);
      const x = cx - bw / 2;
      const h = Math.max(m.top + ph - y, 2);
      const r = Math.min(4, bw / 2, h);
      const top = m.top + ph - h;
      svg += '<path class="chart-bar series-fill-' + (config.color || 'blue') + '" d="M' + x.toFixed(1) + ' ' + (m.top + ph) + ' V' + (top + r).toFixed(1) + ' Q' + x.toFixed(1) + ' ' + top.toFixed(1) + ' ' + (x + r).toFixed(1) + ' ' + top.toFixed(1) + ' H' + (x + bw - r).toFixed(1) + ' Q' + (x + bw).toFixed(1) + ' ' + top.toFixed(1) + ' ' + (x + bw).toFixed(1) + ' ' + (top + r).toFixed(1) + ' V' + (m.top + ph) + ' Z"><title>' + esc(label) + '：' + fmtNum(values[i]) + '</title></path>';
      if (i === maxIndex || i === labels.length - 1) {
        svg += '<text class="chart-value" x="' + cx.toFixed(1) + '" y="' + (top - 8).toFixed(1) + '" text-anchor="middle">' + fmtNum(values[i]) + '</text>';
      }
      svg += '<text class="chart-tick" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(label) + '</text>';
    });
    svg += '<line class="chart-axis" x1="' + m.left + '" y1="' + (m.top + ph) + '" x2="' + (W - m.right) + '" y2="' + (m.top + ph) + '"></line>';
    svg += '</svg>';
    container.innerHTML = '<div class="chart-wrap">' + svg + '</div>';
  }

  function heatmap(container, config) {
    if (!container) return;
    const rows = config.rows || [];
    const cols = config.cols || [];
    const values = config.values || [];
    const total = { 0: '低', 1: '较低', 2: '中等', 3: '较高', 4: '高' };
    let html = '<div class="heat-wrap"><div class="heat-grid" role="img" aria-label="' + esc(config.ariaLabel || '时段热力图') + '">';
    html += '<span class="heat-corner"></span>';
    cols.forEach(function (c) { html += '<span class="heat-col">' + esc(c) + '</span>'; });
    rows.forEach(function (r, ri) {
      html += '<span class="heat-row">' + esc(r) + '</span>';
      (values[ri] || []).forEach(function (v, ci) {
        html += '<button type="button" class="heat-cell heat-' + v + '" title="' + esc(r + ' ' + cols[ci] + ':00 · ' + total[v]) + '" aria-label="' + esc(r + ' ' + cols[ci] + '时，' + total[v]) + '"></button>';
      });
    });
    html += '</div><div class="heat-legend"><span>低</span><i class="heat-key heat-0"></i><i class="heat-key heat-1"></i><i class="heat-key heat-2"></i><i class="heat-key heat-3"></i><i class="heat-key heat-4"></i><span>高</span></div></div>';
    container.innerHTML = html;
  }

  function auto(root) {
    (root || document).querySelectorAll('[data-spark]').forEach(function (el) {
      if (el.dataset.chartReady === '1') return;
      const vals = el.dataset.spark.split(',').map(Number);
      el.innerHTML = sparklineHTML(vals);
      el.dataset.chartReady = '1';
    });
  }

  window.Charts = {
    line: line,
    area: area,
    hbars: hbars,
    columns: columns,
    heatmap: heatmap,
    sparklineHTML: sparklineHTML,
    auto: auto,
    fmtNum: fmtNum,
    fmtK: fmtK
  };
})();
