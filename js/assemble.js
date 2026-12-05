/* ============================================================
   首屏入场：碎片 / 粒子聚合成 dede
   - 把 h1 的字形渲染到离屏 canvas，按步长采样成目标点
   - 每个点生成粒子，从画面外围绕飞入、带弧线落位
   - 落定后粒子就是字标，静态黑字始终不显示（h1 留在 DOM 里给读屏）
   - 指针靠近会推开粒子，阻尼弹簧回位；静止即停循环省电
   - prefers-reduced-motion：不算动画，粒子直接摆在字形上
   ============================================================ */
(function () {
    'use strict';

    var hero = document.getElementById('hero');
    var canvas = document.getElementById('assembleCanvas');
    var title = document.getElementById('logo');
    if (!hero || !canvas || !title || !canvas.getContext) return;

    var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var small = window.matchMedia('(hover: none)').matches || window.innerWidth < 640;

    var STEP = small ? 4 : 3;          // 采样步长（CSS px）
    var MAX = small ? 1600 : 3600;     // 粒子上限
    var FLIGHT = 1050;                 // 单粒子飞行时长
    var STAGGER = 430;                 // 入场错峰窗口
    var PUSH_R = 120;                  // 指针影响半径
    var PUSH_MAX = 16;                 // 单颗粒子最大位移（px），硬上限
    var PUSH_EASE = 0.16;              // 位移逼近速度，越小越柔

    var ink = (getComputedStyle(document.documentElement).getPropertyValue('--text-1') || '').trim() || '#141414';

    var W = 0, H = 0;
    var particles = [];
    var raf = 0;
    var gen = 0;                       // 循环代号：旧循环看到一个过期的 gen 就自己退出
    var phase = 'boot';                // boot | assemble | settled
    var t0 = 0;
    var pointer = { x: -9999, y: -9999 };

    hero.classList.add('assembling');

    function measure() {
        var box = hero.getBoundingClientRect();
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
        var cs = getComputedStyle(title);
        var tBox = title.getBoundingClientRect();
        var hBox = hero.getBoundingClientRect();
        var pad = 10;
        var w = Math.ceil(tBox.width) + pad * 2;
        var h = Math.ceil(tBox.height) + pad * 2;

        var off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        var octx = off.getContext('2d');
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillStyle = '#000';
        octx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        var text = (title.textContent || '').trim();
        if (!text) return [];
        octx.fillText(text, w / 2, h / 2);

        var data = octx.getImageData(0, 0, w, h).data;
        var originX = tBox.left - hBox.left - pad;
        var originY = tBox.top - hBox.top - pad;

        var pts = [];
        for (var y = 0; y < h; y += STEP) {
            for (var x = 0; x < w; x += STEP) {
                if (data[((y * w + x) << 2) + 3] > 128) {
                    pts.push({ x: originX + x, y: originY + y });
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

        particles = pts.map(function (t) {
            var ang = Math.random() * Math.PI * 2;
            var rad = ring * (0.55 + Math.random() * 0.8);
            /* 目标点加一点抖动，打散采样网格的规整感 */
            var tjx = t.x + (Math.random() - 0.5) * 1.3;
            var tjy = t.y + (Math.random() - 0.5) * 1.3;
            var d = Math.sqrt((t.x - cx) * (t.x - cx) + (t.y - cy) * (t.y - cy));
            if (d > maxD) maxD = d;
            var square = Math.random() < 0.1;
            /* 统一基准半径 + 极小抖动：粒子整体看起来一样大，不抢字的形 */
            var rBase = small ? 1.6 : 1.3;
            var r = rBase * (0.94 + Math.random() * 0.12);
            return {
                tx: tjx, ty: tjy,
                sx: cx + Math.cos(ang) * rad,
                sy: cy + Math.sin(ang) * rad,
                x: tjx, y: tjy,
                ox: 0, oy: 0,
                size: r,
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

    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

    function paint(p, extraAlpha) {
        var x = p.x + p.ox;
        var y = p.y + p.oy;
        ctx.globalAlpha = p.alpha * extraAlpha;
        if (p.square) {
            /* 方片按等面积折算边长（1.78r），和圆点视觉分量一致，不会显得比旁边重 */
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

    function clear() { ctx.clearRect(0, 0, W, H); }

    function paintAll() {
        clear();
        ctx.fillStyle = ink;
        for (var i = 0; i < particles.length; i++) paint(particles[i], 1);
        ctx.globalAlpha = 1;
    }

    /* ---------- 入场：从四周飞向字形 ---------- */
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

        if (allDone) {
            settle();
            return;
        }
        raf = requestAnimationFrame(function (n) { assembleStep(myGen, n); });
    }

    /* 落定：粒子精确停在字形上，字标从此由粒子呈现 */
    function settle() {
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i];
            p.x = p.tx;
            p.y = p.ty;
            p.ox = p.oy = 0;
        }
        paintAll();
        phase = 'settled';
        hero.classList.add('particles-on');     /* 粒子层已就位，兜底不必再露真字 */
    }

    /* 静态呈现：减少动效时把粒子直接摆到目标位置，不跑飞行 */
    function drawStatic() {
        gen++;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        canvas.style.transition = '';
        canvas.style.display = '';
        canvas.style.opacity = '1';
        measure();
        if (!build()) { scheduleRetry(); return; }
        settle();
    }

    /* 采不到点就短间隔重试（字体或布局还没稳），retry 完仍失败就保持空白，绝不回退到真字 */
    var buildTries = 0;
    function scheduleRetry() {
        if (buildTries >= 3) return;
        buildTries++;
        setTimeout(function () {
            if (mqReduce.matches) { drawStatic(); } else { run(); }
        }, 400);
    }

    /* ---------- 落定后：指针压出一个平滑的坑 ----------
       位移量有硬上限（PUSH_MAX），并且用指数逼近而不是速度积分，
       所以既不会过冲回弹，也不会因为指针停住而越推越远 */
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
        /* 收敛：抹掉残余偏移，画一帧干净的 */
        for (var j = 0; j < particles.length; j++) {
            particles[j].ox = particles[j].oy = 0;
        }
        paintAll();
    }

    /* 交棒已完成：粒子长期留在字上，不再有真字/粒子切换 */
    function wakeIdle() {
        if (phase !== 'settled' || raf) return;
        var myGen = gen;
        raf = requestAnimationFrame(function () { idleStep(myGen); });
    }

    function run() {
        gen++;                          /* 让所有旧循环失效 */
        var myGen = gen;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        canvas.style.transition = '';
        canvas.style.display = '';
        canvas.style.opacity = '1';
        t0 = 0;
        measure();
        if (!build()) {                 /* 采不到点：短间隔重试，不回退到真字 */
            scheduleRetry();
            return;
        }
        buildTries = 0;
        phase = 'assemble';
        raf = requestAnimationFrame(function (n) { assembleStep(myGen, n); });
    }

    hero.addEventListener('pointermove', function (e) {
        var box = hero.getBoundingClientRect();
        pointer.x = e.clientX - box.left;
        pointer.y = e.clientY - box.top;
        wakeIdle();
    }, { passive: true });

    hero.addEventListener('pointerleave', function () {
        pointer.x = pointer.y = -9999;
        wakeIdle();
    });

    /* 只在宽度真正变化时重排，避免移动端地址栏伸缩触发重跑 */
    var lastW = window.innerWidth;
    var resizeTimer = 0;
    window.addEventListener('resize', function () {
        if (Math.abs(window.innerWidth - lastW) < 40) return;
        lastW = window.innerWidth;
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            if (mqReduce.matches) { drawStatic(); } else { run(); }
        }, 220);
    }, { passive: true });

    mqReduce.addEventListener('change', function (e) {
        if (e.matches) { drawStatic(); } else { run(); }
    });

    var booted = false;
    function bootOnce() {
        if (booted) return;
        booted = true;
        if (mqReduce.matches) { drawStatic(); return; }
        run();
    }

    /* 等字体就位再采样，量到的才是真字形；等不到也不能空着，1.2s 后先起动画 */
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(bootOnce);
    }
    setTimeout(bootOnce, 1200);

})();
