/* charts.js — Lightweight canvas chart utilities for AttendIQ */

var AttendIQ = window.AttendIQ || {};

AttendIQ.charts = (function () {

  /* ---- Animate progress ring ---- */
  function renderProgressRing(ringEl, percentage, options) {
    if (!ringEl) return;
    const pct = Math.max(0, Math.min(100, percentage || 0));
    const circumference = 314;
    const offset = circumference - (pct / 100) * circumference;
    ringEl.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(0.4,0,0.2,1)';
    ringEl.style.strokeDashoffset = offset;

    // Color based on pct
    const threshold = (options && options.threshold) || 75;
    if (pct >= threshold + 5) {
      ringEl.style.stroke = '#10b981';
    } else if (pct >= threshold) {
      ringEl.style.stroke = '#f59e0b';
    } else {
      ringEl.style.stroke = '#f43f5e';
    }
  }

  /* ---- Horizontal bar chart on canvas ---- */
  function renderBarChart(canvasId, data, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = data.length * 44 + 20;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.height = h + 'px';
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const threshold = (options && options.threshold) || 75;
    const barArea = w - 120;
    const barH = 18;
    const rowH = 44;

    data.forEach(function (item, i) {
      const y = i * rowH + 16;
      const pct = Math.max(0, Math.min(100, item.value || 0));
      const barW = (pct / 100) * barArea;

      // Label
      ctx.fillStyle = 'rgba(241,245,249,0.9)';
      ctx.font = '600 12px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.label, 0, y + barH / 2 + 4);

      // Track
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(90, y, barArea, barH, 99);
      ctx.fill();

      // Bar gradient
      const grad = ctx.createLinearGradient(90, 0, 90 + barW, 0);
      if (pct >= threshold + 5) {
        grad.addColorStop(0, '#059669');
        grad.addColorStop(1, '#10b981');
      } else if (pct >= threshold) {
        grad.addColorStop(0, '#d97706');
        grad.addColorStop(1, '#f59e0b');
      } else {
        grad.addColorStop(0, '#be123c');
        grad.addColorStop(1, '#f43f5e');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(90, y, Math.max(barW, 4), barH, 99);
      ctx.fill();

      // Threshold line
      const threshX = 90 + (threshold / 100) * barArea;
      ctx.strokeStyle = 'rgba(244,63,94,0.5)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(threshX, y - 2);
      ctx.lineTo(threshX, y + barH + 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Percentage label
      ctx.fillStyle = pct >= threshold ? '#10b981' : '#f43f5e';
      ctx.font = '700 12px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(pct.toFixed(1) + '%', w, y + barH / 2 + 4);
    });
  }

  /* ---- Line / trend chart ---- */
  function renderTrendChart(canvasId, data, options) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || !data || data.length < 2) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = 160;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.height = h + 'px';
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const threshold = (options && options.threshold) || 75;
    const padL = 36, padR = 12, padT = 12, padB = 28;
    const chartW = w - padL - padR;
    const chartH = h - padT - padB;

    // Grid lines
    [0, 25, 50, 75, 100].forEach(function (val) {
      const y = padT + chartH - (val / 100) * chartH;
      ctx.strokeStyle = val === threshold ? 'rgba(244,63,94,0.4)' : 'rgba(255,255,255,0.05)';
      ctx.lineWidth = val === threshold ? 1.5 : 1;
      if (val === threshold) ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148,163,184,0.7)';
      ctx.font = '10px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val + '%', padL - 4, y + 4);
    });

    // Points
    const pts = data.map(function (d, i) {
      return {
        x: padL + (i / (data.length - 1)) * chartW,
        y: padT + chartH - (Math.max(0, Math.min(100, d.value)) / 100) * chartH,
        label: d.label,
        value: d.value
      };
    });

    // Gradient fill
    const grad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
    grad.addColorStop(0, 'rgba(99,102,241,0.3)');
    grad.addColorStop(1, 'rgba(99,102,241,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, padT + chartH);
    pts.forEach(function (p) { ctx.lineTo(p.x, p.y); });
    ctx.lineTo(pts[pts.length - 1].x, padT + chartH);
    ctx.closePath();
    ctx.fill();

    // Line
    const lineGrad = ctx.createLinearGradient(padL, 0, w - padR, 0);
    lineGrad.addColorStop(0, '#6366f1');
    lineGrad.addColorStop(1, '#06b6d4');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(function (p, i) { i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); });
    ctx.stroke();

    // Dots
    pts.forEach(function (p) {
      ctx.fillStyle = p.value >= threshold ? '#10b981' : '#f43f5e';
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, Math.PI * 2); ctx.fill();
    });

    // X-axis labels (every other point if many)
    ctx.fillStyle = 'rgba(148,163,184,0.7)';
    ctx.font = '9px Inter, sans-serif';
    ctx.textAlign = 'center';
    pts.forEach(function (p, i) {
      if (i % Math.ceil(pts.length / 7) === 0 || i === pts.length - 1) {
        ctx.fillText(p.label, p.x, h - 6);
      }
    });
  }

  return { renderProgressRing, renderBarChart, renderTrendChart };

}());
