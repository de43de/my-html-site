/* ============================================================
   首屏入场：碎片 / 粒子聚合成 dede
   - 把 h1 的字形渲染到离屏 canvas，按步长采样成目标点
   - 每个点生成粒子，从画面外围绕飞入、带弧线落位
   - 落定后粒子即字标（真实文字保留在 DOM 里，只做视觉隐藏，读屏照常）
   - 指针靠近会推开粒子，阻尼弹簧回位；静止即停循环省电
   - prefers-reduced-motion：直接显示文字，不跑动画
   ============================================================ */
(function () {
    'use strict';

    var hero = document.getElementById('hero');
    var canvas = document.getElementById('assembleCanvas');
    var title = document.getElementById('logo');
    if (!hero || !canvas || !title || !canvas.getContext) return;

    var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mqReduce.matches) {
        canvas.style.display = 'none';
        hero.classList.add('assembled');
        return;
    }

    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var small = window.matchMedia('(hover: none)').matches || window.innerWidth < 640;

    var STEP = small ? 4 : 3;          // 采样步长（CSS px）
    var MAX = small ? 1600 : 3600;     // 粒子上限
    var FLIGHT = 1050;                 // 单粒子飞行时长
    var STAGGER = 430;                 // 入场错峰窗口
    var HOLD = 380;                    // 落定后停留多久再亮字
    var TEXT_FADE = 360;               // 真字淡入时长（与 CSS 的 0.35s 对齐）
    var PARTICLE_FADE = 420;           // 真字亮起后粒子淡出时长
    var PUSH_R = 130;                  // 指针影响半径
    var PUSH_F = 2.4;                  // 推力

    var ink = (getComputedStyle(document.documentElement).getPropertyValue('--text-1') || '').trim() || '#141414';

    var W = 0, H = 0;
    var particles = [];
    var raf = 0;
    var gen = 0;                       // 循环代号：旧循环看到一个过期的 gen 就自己退出
    var phase = 'boot';                // boot | assemble | settled
    var t0 = 0;
    var handedOff = false;             // 是否已经开始交棒
    var handoffTimer = 0;
    var fadeTimer = 0;
    var hideTimer = 0;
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
            var square = Math.random() < 0.12;
            return {
                tx: tjx, ty: tjy,
                sx: cx + Math.cos(ang) * rad,
                sy: cy + Math.sin(ang) * rad,
                x: tjx, y: tjy,
                ox: 0, oy: 0, vx: 0, vy: 0,
                size: square ? 1.5 + Math.random() * 1.3 : 0.85 + Math.random() * 0.85,
                square: square,
                rot: Math.random() * Math.PI,
                delay: 0,
                wobble: (Math.random() - 0.5) * 46,
                alpha: 0.55 + Math.random() * 0.45,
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
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(p.rot);
            ctx.fillRect(-p.size, -p.size, p.size * 2.2, p.size * 2.2);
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
            /* 补齐到精确落点，避免最后一帧带着缓动残差停在半路 */
            for (var j = 0; j < particles.length; j++) {
                particles[j].x = particles[j].tx;
                particles[j].y = particles[j].ty;
            }
            paintAll();
            phase = 'settled';
            clearTimeout(handoffTimer);
            handoffTimer = setTimeout(handoff, HOLD);
            return;
        }
        raf = requestAnimationFrame(function (n) { assembleStep(myGen, n); });
    }

    /* ---------- 落定后：指针推开 + 阻尼弹簧回位 ---------- */
    function idleStep(myGen) {
        if (myGen !== gen) return;
        raf = 0;
        var alive = false;
        clear();
        ctx.fillStyle = ink;
        for (var i = 0; i < particles.length; i++) {
            var p = particles[i];
            var dx = pointer.x - (p.tx + p.ox);
            var dy = pointer.y - (p.ty + p.oy);
            var d = Math.sqrt(dx * dx + dy * dy) || 1;
            if (d < PUSH_R) {
                var f = (1 - d / PUSH_R) * PUSH_F;
                p.vx -= (dx / d) * f;
                p.vy -= (dy / d) * f;
            }
            p.vx += (-0.14 * p.ox) - 0.24 * p.vx;
            p.vy += (-0.14 * p.oy) - 0.24 * p.vy;
            p.ox += p.vx;
            p.oy += p.vy;
            if (Math.abs(p.ox) + Math.abs(p.oy) + Math.abs(p.vx) + Math.abs(p.vy) > 0.06) alive = true;
            paint(p, 1);
        }
        ctx.globalAlpha = 1;
        if (alive) raf = requestAnimationFrame(function () { idleStep(myGen); });
    }

    /* 交棒：先让真字淡入，等它亮稳了粒子再消失（顺序不能反过来） */
    function handoff() {
        handoffTimer = 0;
        if (handedOff) return;
        handedOff = true;
        hero.classList.add('assembled');       /* 真字开始淡入 */
        fadeTimer = setTimeout(function () {
            if (!handedOff) return;
            canvas.style.transition = 'opacity ' + (PARTICLE_FADE / 1000) + 's ease';
            canvas.style.opacity = '0';        /* 真字亮稳后粒子才开始淡出 */
            hideTimer = setTimeout(function () {
                if (!handedOff) return;
                canvas.style.display = 'none';
                clear();
            }, PARTICLE_FADE + 40);
        }, TEXT_FADE);
    }

    function wakeIdle() {
        if (handedOff || phase !== 'settled' || raf) return;
        var myGen = gen;
        raf = requestAnimationFrame(function () { idleStep(myGen); });
    }

    function run() {
        gen++;                          /* 让所有旧循环失效 */
        var myGen = gen;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        clearTimeout(handoffTimer);
        clearTimeout(fadeTimer);
        clearTimeout(hideTimer);
        handoffTimer = fadeTimer = hideTimer = 0;
        handedOff = false;
        canvas.style.transition = '';
        canvas.style.display = '';
        canvas.style.opacity = '1';
        t0 = 0;
        measure();
        if (!build()) {                 /* 采样失败就当没有这层，别把字藏起来 */
            hero.classList.remove('assembling');
            hero.classList.add('assembled');
            return;
        }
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
            hero.classList.remove('assembled');
            hero.classList.add('assembling');
            run();
        }, 220);
    }, { passive: true });

    mqReduce.addEventListener('change', function (e) {
        if (!e.matches) return;
        gen++;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        clearTimeout(handoffTimer);
        clearTimeout(fadeTimer);
        clearTimeout(hideTimer);
        handoffTimer = fadeTimer = hideTimer = 0;
        clear();
        canvas.style.display = 'none';
        hero.classList.add('assembled');
    });

    function boot() { run(); }

    /* 等字体就位再采样，否则量到的是回退字体的字形 */
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(boot);
    } else {
        boot();
    }

})();
