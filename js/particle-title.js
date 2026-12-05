/* ============================================================
   粒子标题引擎：把一段文字采样成点阵，让粒子从四周汇聚过来
   —— 首屏的 dede 与三个面板标题（小游戏 / 实用工具 / 在做的东西）共用同一套

   用法：
     var pt = window.createParticleTitle({
         host: titleEl,        // 画布盒子，需 position: relative
         canvas: canvasEl,     // <canvas class="pt-canvas">
         label: labelEl,       // 被采样的文字，<span class="pt-label">
         interactive: false,   // 只有首屏开指针推开
         mode: 'stay'          // 'stay' 粒子即标题；'handoff' 落定后交给真字
     });
     pt.play();                // 汇聚
     pt.disperse(function () {}); // 散开 + 清画布
   ============================================================ */
(function () {
    'use strict';

    var DISPERSE = 260;                // 散开时长
    var PUSH_R = 120;                  // 指针影响半径
    var PUSH_MAX = 16;                 // 单颗粒子最大位移（px），硬上限
    var PUSH_EASE = 0.16;              // 位移逼近速度，越小越柔

    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

    function createParticleTitle(opts) {
        var host = opts.host;
        var canvas = opts.canvas;
        var label = opts.label;
        if (!host || !canvas || !label || !canvas.getContext) return null;

        var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        var ctx = canvas.getContext('2d');
        var dpr = Math.min(window.devicePixelRatio || 1, 2);

        var DENSITY = opts.density || 0.021;      /* 步长 = 字号 × 该系数 */
        var MAX = opts.maxParticles || 2200;      /* 粒子上限 */
        var FLIGHT = opts.flight || 780;          /* 单粒子飞行时长 */
        var STAGGER = opts.stagger || 260;        /* 入场错峰窗口 */
        var PAD = opts.pad == null ? 10 : opts.pad;
        var MODE = opts.mode || 'stay';
        var INTERACTIVE = !!opts.interactive;
        var onSettled = opts.onSettled || function () {};

        var ink = opts.color ||
            (getComputedStyle(document.documentElement).getPropertyValue('--text-1') || '').trim() ||
            '#141414';

        var W = 0, H = 0;
        var particles = [];
        var raf = 0;
        var gen = 0;
        var state = 'idle';                       /* idle | assembling | settled | dispersing */
        var t0 = 0;
        var stepPx = 3;
        var pointer = { x: -9999, y: -9999 };
        var resizeTimer = 0;
        var lastW = window.innerWidth;

        function clear() { ctx.clearRect(0, 0, W, H); }

        function measure() {
            var box = host.getBoundingClientRect();
            W = Math.max(1, Math.round(box.width));
            H = Math.max(1, Math.round(box.height));
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            canvas.style.width = W + 'px';
            canvas.style.height = H + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        /* 采样字形轮廓，返回画布坐标系里的目标点 */
        function sampleTargets() {
            var cs = getComputedStyle(label);
            var tBox = label.getBoundingClientRect();
            var hBox = host.getBoundingClientRect();
            var w = Math.ceil(tBox.width) + PAD * 2;
            var h = Math.ceil(tBox.height) + PAD * 2;
            if (w <= PAD * 2 || h <= PAD * 2) return [];

            var off = document.createElement('canvas');
            off.width = w;
            off.height = h;
            var octx = off.getContext('2d');
            octx.textAlign = 'center';
            octx.textBaseline = 'middle';
            octx.fillStyle = '#000';
            octx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
            var text = (label.textContent || '').trim();
            if (!text) return [];
            octx.fillText(text, w / 2, h / 2);

            var data = octx.getImageData(0, 0, w, h).data;
            var originX = tBox.left - hBox.left - PAD;
            var originY = tBox.top - hBox.top - PAD;

            /* 步长按字号等比缩放：小屏字小、点距也小，粒子数不会塌下去 */
            var fontPx = parseFloat(cs.fontSize) || 100;
            var step = Math.max(1.5, fontPx * DENSITY);
            stepPx = step;

            var pts = [];
            /* 步长是小数，索引必须先取整，否则行列错位采出斜条纹 */
            for (var yy = 0; yy < h; yy += step) {
                var row = Math.floor(yy) * w;
                for (var xx = 0; xx < w; xx += step) {
                    if (data[((row + Math.floor(xx)) << 2) + 3] > 128) {
                        pts.push({ x: originX + xx, y: originY + yy });
                    }
                }
            }
            return pts;
        }

        function build() {
            var pts = sampleTargets();
            if (!pts.length) return false;

            if (pts.length > MAX) {
                var stride = pts.length / MAX;
                var kept = [];
                for (var i = 0; i < MAX; i++) kept.push(pts[Math.floor(i * stride)]);
                pts = kept;
            }

            var cx = W / 2, cy = H / 2;
            var ring = Math.max(W, H) * 0.78;
            var maxD = 0;
            var jit = stepPx * 0.45;
            var rBase = Math.max(0.62, stepPx * 0.4);

            particles = pts.map(function (t) {
                var ang = Math.random() * Math.PI * 2;
                var rad = ring * (0.55 + Math.random() * 0.8);
                var tjx = t.x + (Math.random() - 0.5) * jit;
                var tjy = t.y + (Math.random() - 0.5) * jit;
                var d = Math.sqrt((t.x - cx) * (t.x - cx) + (t.y - cy) * (t.y - cy));
                if (d > maxD) maxD = d;
                var square = Math.random() < 0.1;
                return {
                    tx: tjx, ty: tjy,
                    sx: cx + Math.cos(ang) * rad,
                    sy: cy + Math.sin(ang) * rad,
                    x: tjx, y: tjy,
                    ox: 0, oy: 0,
                    size: rBase * (0.94 + Math.random() * 0.12),
                    square: square,
                    rot: Math.random() * Math.PI,
                    delay: 0,
                    wobble: (Math.random() - 0.5) * 46,
                    alpha: 0.82 + Math.random() * 0.18,
                    dist: d
                };
            });

            /* 越靠近中心的点越早落下，形成从外向内收拢的节奏 */
            particles.forEach(function (p) {
                p.delay = maxD ? (1 - p.dist / maxD) * STAGGER * 0.7 + Math.random() * STAGGER * 0.3 : 0;
            });
            return true;
        }

        function paint(p, extraAlpha) {
            var x = p.x + p.ox;
            var y = p.y + p.oy;
            ctx.globalAlpha = p.alpha * extraAlpha;
            if (p.square) {
                /* 方片按等面积折算边长，和圆点视觉分量一致 */
                var h = p.size * 0.89;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(p.rot);
                ctx.fillRect(-h, -h, h * 2, h * 2);
                ctx.restore();
            } else {
                ctx.beginPath();
                ctx.arc(x, y, p.size, 0, 6.2832);
                ctx.fill();
            }
        }

        function paintAll() {
            clear();
            ctx.fillStyle = ink;
            for (var i = 0; i < particles.length; i++) paint(particles[i], 1);
            ctx.globalAlpha = 1;
        }

        /* ---------- 汇聚 ---------- */
        function assembleStep(myGen, now) {
            if (myGen !== gen) return;
            raf = 0;
            if (!t0) t0 = now;
            var elapsed = now - t0;

            clear();
            ctx.fillStyle = ink;

            var allDone = true;
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                var t = (elapsed - p.delay) / FLIGHT;
                if (t < 0) t = 0;
                if (t < 1) allDone = false;
                var e = easeOutCubic(t);
                p.x = p.sx + (p.tx - p.sx) * e;
                p.y = p.sy + (p.ty - p.sy) * e + Math.sin(Math.PI * e) * p.wobble;
                paint(p, t < 1 ? 0.3 + 0.7 * e : 1);
            }
            ctx.globalAlpha = 1;

            if (allDone) { settle(); return; }
            raf = requestAnimationFrame(function (n) { assembleStep(myGen, n); });
        }

        function settle() {
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                p.x = p.tx;
                p.y = p.ty;
                p.ox = p.oy = 0;
            }
            paintAll();
            state = 'settled';
            if (MODE === 'handoff') {
                /* 落定后交棒给真字：点阵淡出、文字淡入，标题恢复清晰可读 */
                host.classList.remove('pt-on');
                host.classList.add('pt-handoff');
            } else {
                host.classList.add('pt-on');
            }
            onSettled();
        }

        /* ---------- 散开 ---------- */
        function disperse(done) {
            var finish = function () {
                clear();
                particles = [];
                state = 'idle';
                host.classList.remove('pt-on', 'pt-handoff');
                if (typeof done === 'function') done();
            };

            gen++;
            var myGen = gen;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }

            if (state === 'idle' || !particles.length || mqReduce.matches) { finish(); return; }

            /* handoff 模式下粒子已经淡出、文字在显示。关闭时反过来做一次：
               把粒子重新摆到字形上、立刻可见，再向外散开——
               观感是「文字碎成粒子飞散」，粒子始终只是转场效果，不接管文字 */
            if (MODE === 'handoff' && state === 'settled') {
                measure();
                if (!build()) { finish(); return; }
                for (var k = 0; k < particles.length; k++) {
                    particles[k].x = particles[k].tx;
                    particles[k].y = particles[k].ty;
                    particles[k].ox = particles[k].oy = 0;
                }
                paintAll();
                host.classList.remove('pt-handoff');
                host.classList.add('pt-on');
            }

            state = 'dispersing';
            var cx = W / 2, cy = H / 2;
            var born = performance.now();

            particles.forEach(function (p) {
                var dx = p.x - cx, dy = p.y - cy;
                var d = Math.sqrt(dx * dx + dy * dy) || 1;
                var speed = 1.6 + Math.random() * 3.4;
                p.dvx = (dx / d) * speed;
                p.dvy = (dy / d) * speed - 0.8;
            });

            (function step() {
                if (myGen !== gen) return;
                raf = 0;
                var t = Math.min(1, (performance.now() - born) / DISPERSE);
                clear();
                ctx.fillStyle = ink;
                for (var i = 0; i < particles.length; i++) {
                    var p = particles[i];
                    p.x += p.dvx * (1 + t * 1.6);
                    p.y += p.dvy * (1 + t * 1.6);
                    paint(p, 1 - t);
                }
                ctx.globalAlpha = 1;
                if (t >= 1) { finish(); return; }
                raf = requestAnimationFrame(step);
            })();
        }

        /* ---------- 指针压坑（首屏专用） ---------- */
        function idleStep(myGen) {
            if (myGen !== gen) return;
            raf = 0;
            var alive = false;
            clear();
            ctx.fillStyle = ink;
            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                var dx = pointer.x - p.tx;
                var dy = pointer.y - p.ty;
                var d = Math.sqrt(dx * dx + dy * dy);
                var tOx = 0, tOy = 0;
                if (d < PUSH_R && d > 0.001) {
                    var cap = PUSH_MAX * (1 - d / PUSH_R);
                    tOx = -(dx / d) * cap;
                    tOy = -(dy / d) * cap;
                }
                p.ox += (tOx - p.ox) * PUSH_EASE;
                p.oy += (tOy - p.oy) * PUSH_EASE;
                if (Math.abs(p.ox - tOx) + Math.abs(p.oy - tOy) > 0.08) alive = true;
                paint(p, 1);
            }
            ctx.globalAlpha = 1;
            if (alive) {
                raf = requestAnimationFrame(function () { idleStep(myGen); });
                return;
            }
            for (var j = 0; j < particles.length; j++) particles[j].ox = particles[j].oy = 0;
            paintAll();
        }

        function wakeIdle() {
            if (state !== 'settled' || raf) return;
            var myGen = gen;
            raf = requestAnimationFrame(function () { idleStep(myGen); });
        }

        /* ---------- 对外 API ---------- */
        function settleInstant() {
            gen++;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            measure();
            if (!build()) { fallback(); return; }
            settle();
        }

        function fallback() {
            state = 'idle';
            host.classList.remove('pt-on', 'pt-handoff');
            host.classList.add('pt-fallback');
        }

        function play() {
            if (state === 'assembling' || state === 'settled') return;
            if (mqReduce.matches) { settleInstant(); return; }

            gen++;
            var myGen = gen;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            t0 = 0;
            measure();
            if (!build()) { fallback(); return; }
            state = 'assembling';
            host.classList.add('pt-on');
            host.classList.remove('pt-handoff', 'pt-fallback');
            raf = requestAnimationFrame(function (n) { assembleStep(myGen, n); });
        }

        function resize() {
            if (state === 'idle') return;
            measure();
            if (!build()) return;
            settle();
        }

        function destroy() {
            gen++;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            clear();
            particles = [];
            state = 'idle';
        }

        /* ---------- 监听 ---------- */
        if (INTERACTIVE) {
            host.addEventListener('pointermove', function (e) {
                var box = host.getBoundingClientRect();
                pointer.x = e.clientX - box.left;
                pointer.y = e.clientY - box.top;
                wakeIdle();
            }, { passive: true });
            host.addEventListener('pointerleave', function () {
                pointer.x = pointer.y = -9999;
                wakeIdle();
            });
        }

        /* 只在宽度真正变化时重排，避免移动端地址栏伸缩触发重算 */
        window.addEventListener('resize', function () {
            if (Math.abs(window.innerWidth - lastW) < 40) return;
            lastW = window.innerWidth;
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () {
                if (state === 'settled') resize();
                else if (state === 'assembling') settleInstant();
            }, 220);
        }, { passive: true });

        mqReduce.addEventListener('change', function (e) {
            if (e.matches && state === 'assembling') settleInstant();
        });

        return {
            play: play,
            disperse: disperse,
            settleInstant: settleInstant,
            resize: resize,
            destroy: destroy,
            state: function () { return state; }
        };
    }

    /* 便捷入口：给一个标题容器，自动找里面的 .pt-label / .pt-canvas */
    function particleTitleFor(host, opts) {
        if (typeof host === 'string') host = document.querySelector(host);
        if (!host) return null;
        var label = host.querySelector('.pt-label');
        var canvas = host.querySelector('.pt-canvas');
        if (!label || !canvas) return null;
        var merged = { host: host, label: label, canvas: canvas };
        if (opts) for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) merged[k] = opts[k];
        return createParticleTitle(merged);
    }

    window.createParticleTitle = createParticleTitle;
    window.particleTitleFor = particleTitleFor;
})();
