// dsh-splash animation core.
//
// A zero-dependency Canvas 2D "particle spiral" opening animation:
//   - deep space radial gradient background
//   - hundreds of tinted particles spiralling inwards from the edges and
//     forming a soft ring around the center
//   - a glowing "DSH" wordmark that fades in over the ring
//   - a subtle vignette
// The whole animation runs once (opts.duration) and calls opts.onDone.
//
// The browser half never needs the network for this; it is a pure visual
// fallback used whenever the user has not uploaded a custom video.
(function () {
  'use strict';

  // Palettes: outer → inner colour for the particle ring.
  var PALETTES = {
    aurora: { outer: [0, 231, 210], inner: [60, 200, 255], glow: 'rgba(60,200,255,0.35)' },
    sunset: { outer: [255, 58, 167], inner: [255, 128, 80], glow: 'rgba(255,128,80,0.32)' },
    violet: { outer: [139, 92, 246], inner: [49, 88, 255], glow: 'rgba(139,92,246,0.35)' },
  };

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function create(canvas, opts) {
    opts = opts || {};
    var duration = Math.max(500, Number(opts.duration) || 2600);
    var palette = PALETTES[opts.palette] || PALETTES.aurora;
    var wordmark = opts.wordmark || 'DSH';
    var ctx = canvas.getContext('2d');
    var W = 0;
    var H = 0;
    var DPR = Math.min(2, window.devicePixelRatio || 1);
    var particles = [];
    var start = 0;
    var raf = 0;
    var destroyed = false;

    function resize() {
      var w = canvas.clientWidth || window.innerWidth;
      var h = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.round(w * DPR);
      canvas.height = Math.round(h * DPR);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      W = w;
      H = h;
      buildParticles();
    }

    function buildParticles() {
      var cx = W / 2;
      var cy = H / 2;
      var count = Math.max(120, Math.min(420, Math.round((W * H) / 9000)));
      var maxR = Math.max(W, H) * 0.75;
      particles = [];
      for (var i = 0; i < count; i++) {
        var angle = Math.random() * Math.PI * 2;
        var r = maxR * (0.35 + Math.random() * 0.65);
        particles.push({
          angle: angle,
          r: r,
          startR: r,
          spin: (0.4 + Math.random() * 1.1) * (Math.random() < 0.5 ? -1 : 1),
          size: 0.6 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
        });
      }
      // Center glow helper state.
      particles._cx = cx;
      particles._cy = cy;
      particles._ring = Math.min(W, H) * 0.14;
    }

    function drawBackground(progress) {
      var p = easeOutCubic(clamp(progress, 0, 1));
      var g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, 'rgba(8,12,24,' + (0.55 + 0.45 * p) + ')');
      g.addColorStop(0.55, 'rgba(5,8,18,' + (0.8 * p) + ')');
      g.addColorStop(1, 'rgba(2,3,10,' + p + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    function drawParticles(elapsed) {
      var cx = particles._cx;
      var cy = particles._cy;
      var ring = particles._ring;
      var t = clamp(elapsed / duration, 0, 1);
      var settle = easeOutCubic(clamp(t * 1.15, 0, 1));
      var o = palette.outer;
      var iC = palette.inner;
      var a = ctx.globalAlpha;
      for (var i = 0; i < particles.length; i++) {
        var pt = particles[i];
        // Logarithmic spiral: shrink radius while rotating.
        var r = pt.startR * Math.pow(1 - settle, 2.1);
        var aRot = pt.angle + pt.spin * settle * 2.6 + pt.phase * 0.05;
        if (r < ring) {
          // settle on the ring, orbit gently
          r = ring * (0.92 + 0.08 * Math.sin(elapsed * 0.003 + pt.phase));
          aRot += (elapsed * 0.0012) * (pt.spin > 0 ? 1 : -1);
        }
        var x = cx + Math.cos(aRot) * r;
        var y = cy + Math.sin(aRot) * r;
        var m = r / (particles[0].startR || 1);
        var mix = clamp(m, 0, 1);
        var cr = Math.round(o[0] + (iC[0] - o[0]) * mix);
        var cg = Math.round(o[1] + (iC[1] - o[1]) * mix);
        var cb = Math.round(o[2] + (iC[2] - o[2]) * mix);
        var alpha = clamp(0.5 + 0.5 * Math.sin(elapsed * 0.004 + pt.phase), 0.25, 0.9) * settle;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        ctx.beginPath();
        ctx.arc(x, y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = a;
    }

    function drawCenterGlow(elapsed) {
      var t = clamp(elapsed / duration, 0, 1);
      if (t <= 0.12) return;
      var p = easeOutCubic((t - 0.12) / 0.6);
      var cx = W / 2;
      var cy = H / 2;
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.3);
      g.addColorStop(0, palette.glow);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = p * 0.9;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    function drawWordmark(elapsed) {
      var t = clamp(elapsed / duration, 0, 1);
      if (t <= 0.34) return;
      var p = easeOutCubic(clamp((t - 0.34) / 0.4, 0, 1));
      var cx = W / 2;
      var cy = H / 2;
      var size = Math.round(Math.min(W, H) * 0.09);
      ctx.save();
      ctx.globalAlpha = p;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = 26 * p;
      ctx.font = '700 ' + size + 'px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.fillText(wordmark, cx, cy - size * 0.05);
      // thin underline accent
      var uw = size * 2.1 * p;
      var uh = Math.max(2, Math.round(size * 0.06));
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(cx - uw / 2, cy + size * 0.52, uw, uh);
      ctx.restore();
    }

    function frame(now) {
      if (destroyed) return;
      if (!start) start = now;
      var elapsed = now - start;
      ctx.clearRect(0, 0, W, H);
      drawBackground(elapsed / duration);
      drawParticles(elapsed);
      drawCenterGlow(elapsed);
      drawWordmark(elapsed);
      if (elapsed < duration) {
        raf = requestAnimationFrame(frame);
      } else {
        if (typeof opts.onDone === 'function') {
          try { opts.onDone(); } catch (e) { /* ignore */ }
        }
      }
    }

    resize();
    raf = requestAnimationFrame(frame);

    return {
      destroy: function () {
        destroyed = true;
        if (raf) cancelAnimationFrame(raf);
      },
    };
  }

  // Expose on the module loader global used by the DSH browser half.
  window.DshSplash = {
    create: create,
    PALETTES: PALETTES,
  };
})();
