// Browser half of the dsh-splash DSH bundle.
//
// Shows a full-screen splash when the DSH web app starts:
//   - Mode "canvas": the built-in Canvas particle-spiral animation (no network,
//     zero dependency).
//   - Mode "video": plays the user's uploaded video from /splash/video (looped
//     until the splash duration elapses).
//   - Mode "auto": video if one is uploaded, otherwise the canvas animation.
//
// The splash never blocks the app; it overlays the UI with the highest z-index
// and fades out on its own (or on click if skipOnClick is on). The overlay is
// shown once per web-app boot.
//
// Hand-written lazy-CJS bundle protocol + React.createElement (no build step).
window.__ModuleLoader__.load({
  id: 'dsh-splash',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    var React = require('react');

    var BASE = '/splash';
    var CONFIG_URL = BASE + '/config';
    var VIDEO_URL = BASE + '/video';
    var ASSETS = BASE + '/assets';
    var ROOT_ID = 'dsh-splash-root';
    var STYLE_ID = 'dsh-splash/styles';

    var DEFAULT_CFG = { mode: 'auto', canvasDurationMs: 2600, skipOnClick: true, palette: 'aurora', hasVideo: false };
    var PALETTE_LABELS = { aurora: '极光', sunset: '落日', violet: '紫罗兰' };

    // ── Styles ───────────────────────────────────────────────────────────────
    function injectStyle() {
      if (document.querySelector('style[data-plugin-css=' + JSON.stringify(STYLE_ID) + ']')) return;
      var tag = document.createElement('style');
      tag.dataset.plugin = 'dsh-splash';
      tag.dataset.pluginCss = STYLE_ID;
      tag.textContent = [
        '#' + ROOT_ID + '{',
        '  position: fixed;',
        '  inset: 0;',
        '  z-index: 2147483646;',
        '  background: #02030a;',
        '  overflow: hidden;',
        '  display: flex;',
        '  align-items: center;',
        '  justify-content: center;',
        '  opacity: 1;',
        '  transition: opacity .5s ease;',
        '  -webkit-user-select: none;',
        '  user-select: none;',
        '  cursor: default;',
        '}',
        '#' + ROOT_ID + '.is-leaving{ opacity: 0; }',
        '#' + ROOT_ID + '.is-hidden{ display: none; }',
        '#' + ROOT_ID + ' canvas.dsp-canvas{ position: absolute; inset: 0; width: 100%; height: 100%; display: block; }',
        '#' + ROOT_ID + ' video.dsp-video{ width: 100%; height: 100%; object-fit: cover; }',
        '#' + ROOT_ID + ' .dsp-skip{',
        '  position: absolute;',
        '  right: 18px;',
        '  bottom: 16px;',
        '  font-size: 12px;',
        '  letter-spacing: .12em;',
        '  color: rgba(255,255,255,.5);',
        '  padding: 6px 12px;',
        '  border: 1px solid rgba(255,255,255,.18);',
        '  border-radius: 999px;',
        '  cursor: pointer;',
        '  background: rgba(0,0,0,.2);',
        '  -webkit-backdrop-filter: blur(6px);',
        '  backdrop-filter: blur(6px);',
        '}',
        '#' + ROOT_ID + ' .dsp-skip:hover{ color:#fff; border-color: rgba(255,255,255,.5); }',
        // settings panel shared styles
        '.dsp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px;}',
        '.dsp-row{display:flex;align-items:center;gap:12px;min-height:28px;}',
        '.dsp-label{flex:0 0 92px;font-size:13px;color:var(--dsw-alias-label-secondary, #888);}',
        '.dsp-row select,.dsp-row input[type=range],.dsp-row input[type=number]{flex:1;min-width:120px;}',
        '.dsp-value{flex:0 0 48px;text-align:right;font-size:13px;color:var(--dsw-alias-label-secondary, #888);font-variant-numeric:tabular-nums;}',
        '.dsp-btn{padding:5px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));background:transparent;color:var(--dsw-alias-label-primary, #222);font-size:13px;cursor:pointer;white-space:nowrap;}',
        '.dsp-btn.is-primary{border-color:var(--dsw-accent, #4c9afe);color:var(--dsw-accent, #4c9afe);}',
        '.dsp-btn.is-danger{border-color:#e5484d;color:#e5484d;}',
        '.dsp-status{font-size:12px;color:var(--dsw-accent, #4c9afe);white-space:nowrap;}',
        '.dsp-hint{font-size:12px;color:var(--dsw-alias-label-tertiary, #999);line-height:1.6;}',
        '.dsp-palettes{display:flex;gap:8px;flex-wrap:wrap;}',
        '.dsp-palette{padding:4px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35));background:transparent;color:var(--dsw-alias-label-primary, #222);font-size:13px;cursor:pointer;}',
        '.dsp-palette.is-active{border-color:var(--dsw-accent, #4c9afe);color:var(--dsw-accent, #4c9afe);}',
      ].join('\n');
      document.head.appendChild(tag);
    }

    // ── Splash overlay ───────────────────────────────────────────────────────
    var splashEl = null;
    var splashHandle = null;

    function loadScript(src) {
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src;
        s.onload = function () { resolve(); };
        s.onerror = function () { reject(new Error('failed to load ' + src)); };
        document.head.appendChild(s);
      });
    }

    function removeSplash() {
      if (!splashEl) return;
      var el = splashEl;
      splashEl = null;
      if (splashHandle && typeof splashHandle.destroy === 'function') {
        try { splashHandle.destroy(); } catch (e) { /* ignore */ }
        splashHandle = null;
      }
      if (el.parentNode) el.parentNode.removeChild(el);
    }

    function fadeOutAndRemove() {
      if (!splashEl) return;
      splashEl.classList.add('is-leaving');
      setTimeout(function () {
        if (splashEl && splashEl.classList.contains('is-leaving')) removeSplash();
      }, 520);
    }

    function showCanvasSplash(cfg) {
      var canvas = document.createElement('canvas');
      canvas.className = 'dsp-canvas';
      splashEl.appendChild(canvas);
      return loadScript(ASSETS + '/core.js').then(function () {
        if (!window.DshSplash || typeof window.DshSplash.create !== 'function') throw new Error('DshSplash core not available');
        if (!splashEl) return;
        splashHandle = window.DshSplash.create(canvas, {
          duration: cfg.canvasDurationMs || 2600,
          palette: cfg.palette || 'aurora',
          wordmark: 'DSH',
          onDone: function () { fadeOutAndRemove(); },
        });
      });
    }

    function showVideoSplash(cfg) {
      var video = document.createElement('video');
      video.className = 'dsp-video';
      video.src = VIDEO_URL;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.loop = false; // play through once, then fade out
      splashEl.appendChild(video);
      video.addEventListener('ended', function () { fadeOutAndRemove(); });
      video.addEventListener('error', function () {
        // unreadable / unsupported — fall back to the canvas animation
        try { video.remove(); } catch (e) { /* ignore */ }
        if (splashEl) showCanvasSplash(cfg);
      });
      var play = video.play();
      if (play && typeof play.catch === 'function') {
        play.catch(function () {
          try { video.remove(); } catch (e) { /* ignore */ }
          if (splashEl) showCanvasSplash(cfg);
        });
      }
      return {
        destroy: function () {
          try { video.pause(); video.removeAttribute('src'); } catch (e) { /* ignore */ }
        },
      };
    }

    function startSplash(cfg) {
      if (!cfg || cfg === 'disabled') return;
      // mode resolution: auto → video if present else canvas
      var useVideo = cfg.mode === 'video' || (cfg.mode === 'auto' && cfg.hasVideo);
      if (useVideo) {
        showVideoSplash(cfg);
      } else {
        showCanvasSplash(cfg);
      }
      // skip on click
      if (cfg.skipOnClick) {
        splashEl.addEventListener('click', function (e) {
          if (e.target && e.target.classList && e.target.classList.contains('dsp-skip')) return;
          fadeOutAndRemove();
        });
      }
      var skipBtn = document.createElement('div');
      skipBtn.className = 'dsp-skip';
      skipBtn.textContent = '跳过 ›';
      skipBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        fadeOutAndRemove();
      });
      splashEl.appendChild(skipBtn);
    }

    function bootSplash(cfg) {
      if (splashEl) removeSplash();
      injectStyle();
      splashEl = document.createElement('div');
      splashEl.id = ROOT_ID;
      document.body.appendChild(splashEl);
      try { startSplash(cfg); } catch (e) {
        console.error('[dsh-splash] boot failed:', e);
        removeSplash();
      }
    }

    // ── Settings section (DSH Settings → Splash) ─────────────────────────────
    function SplashSettingsSection() {
      var cfgState = React.useState(DEFAULT_CFG);
      var cfg = cfgState[0];
      var setCfg = cfgState[1];
      var msgState = React.useState('');
      var msg = msgState[0];
      var setMsg = msgState[1];
      var videoInputRef = React.useRef(null);

      React.useEffect(function () {
        fetch(CONFIG_URL)
          .then(function (r) { return r.json(); })
          .then(function (c) { setCfg({ ...DEFAULT_CFG, ...c }); })
          .catch(function () { /* host may not be ready */ });
      }, []);

      function savePatch(patch) {
        setMsg('保存中…');
        fetch(CONFIG_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
          .then(function (r) { return r.json(); })
          .then(function (c) { setCfg({ ...DEFAULT_CFG, ...c }); setMsg('已保存 ✓'); })
          .catch(function () { setMsg('保存失败'); });
      }

      function onPickVideo(e) {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        if (file.size > 50 * 1024 * 1024) { setMsg('文件超过 50MB'); return; }
        var m = /\.(mp4|webm|mov)$/i.exec(file.name);
        if (!m) { setMsg('仅支持 mp4 / webm / mov'); return; }
        setMsg('上传中…');
        fetch(VIDEO_URL + '?ext=' + m[1].toLowerCase(), { method: 'POST', body: file })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (!res || !res.ok) { setMsg('上传失败'); return; }
            setMsg('已上传 ✓ 下次启动生效');
            setCfg(function (prev) { return { ...prev, hasVideo: true }; });
          })
          .catch(function () { setMsg('上传失败'); });
      }

      function onRemoveVideo() {
        setMsg('删除中…');
        fetch(VIDEO_URL, { method: 'DELETE' })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            setMsg(res && res.ok ? '已删除，恢复默认动画' : '删除失败');
            setCfg(function (prev) { return { ...prev, hasVideo: false }; });
          })
          .catch(function () { setMsg('删除失败'); });
      }

      function preview() {
        bootSplash(cfg);
      }

      // Duration only applies to the code animation; hidden while a video is
      // being used (video mode or auto-with-video) since video plays once.
      var usingVideo = cfg.mode === 'video' || (cfg.mode === 'auto' && cfg.hasVideo);

      return React.createElement('ul', { className: 'dsp-list' },
        React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '开屏模式'),
          React.createElement('select', {
            value: cfg.mode,
            onChange: function (e) { savePatch({ mode: e.target.value }); },
          },
            React.createElement('option', { value: 'auto' }, '自动（有视频用视频，否则动画）'),
            React.createElement('option', { value: 'canvas' }, '代码动画'),
            React.createElement('option', { value: 'video' }, '自定义视频'),
          ),
        ),
        !usingVideo ? React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '动画时长'),
          React.createElement('input', {
            type: 'range', min: 1000, max: 8000, step: 200, value: cfg.canvasDurationMs,
            onChange: function (e) { savePatch({ canvasDurationMs: Number(e.target.value) }); },
          }),
          React.createElement('span', { className: 'dsp-value' }, (cfg.canvasDurationMs / 1000).toFixed(1) + 's'),
        ) : null,
        React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '点击跳过'),
          React.createElement('input', {
            type: 'checkbox', checked: !!cfg.skipOnClick,
            onChange: function (e) { savePatch({ skipOnClick: e.target.checked }); },
          }),
        ),
        React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '动画配色'),
          React.createElement('div', { className: 'dsp-palettes' },
            Object.keys(PALETTE_LABELS).map(function (key) {
              return React.createElement('button', {
                key: key,
                className: cfg.palette === key ? 'dsp-palette is-active' : 'dsp-palette',
                onClick: function () { savePatch({ palette: key }); },
              }, PALETTE_LABELS[key]);
            }),
          ),
        ),
        React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '自定义视频'),
          React.createElement('input', {
            ref: videoInputRef,
            type: 'file', accept: '.mp4,.webm,.mov', style: { display: 'none' },
            onChange: onPickVideo,
          }),
          React.createElement('button', { className: 'dsp-btn is-primary', onClick: function () { if (videoInputRef.current) videoInputRef.current.click(); } }, '选择视频'),
          cfg.hasVideo
            ? React.createElement('button', { className: 'dsp-btn is-danger', onClick: onRemoveVideo }, '删除视频')
            : null,
        ),
        React.createElement('li', { className: 'dsp-row' },
          React.createElement('span', { className: 'dsp-label' }, '预览'),
          React.createElement('button', { className: 'dsp-btn', onClick: preview }, '立即预览'),
          msg ? React.createElement('span', { className: 'dsp-status' }, msg) : null,
        ),
        React.createElement('li', { className: 'dsp-hint' },
          '视频保存在本机 ~/.dsh-splash/，最大 50MB，支持 mp4 / webm / mov。视频模式播放完自动结束；动画时长仅对代码动画生效。开屏只在 DSH 启动时显示，不影响使用。',
        ),
      );
    }

    var inject = ['slots'];

    function apply(ctx) {
      if (ctx.slots) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'splash', order: 620, label: 'Splash' },
            () => React.createElement(SplashSettingsSection),
          ),
        );
      }

      if (ctx.effect) {
        ctx.effect(function () {
          var disposed = false;
          try { injectStyle(); } catch (e) { /* ignore */ }
          fetch(CONFIG_URL, { cache: 'no-store' })
            .then(function (r) { if (!r.ok) throw new Error('cfg ' + r.status); return r.json(); })
            .then(function (cfg) {
              if (disposed) return;
              bootSplash({ ...DEFAULT_CFG, ...cfg });
            })
            .catch(function () { /* host may not be ready yet; skip splash this boot */ });
          return function () {
            disposed = true;
            removeSplash();
          };
        });
      }
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
