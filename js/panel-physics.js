/* ============================================================
   面板钉子和重力
   - 每个菜单框左上 / 右上各钉一颗钉子，点一下钉子就脱落
   - 两颗钉子都掉了 → 面板脱离固定，获得重力，可以拖、可以抛，能飞出屏幕
   - 飞出去（或用户关掉）后自动复位：位置归零、钉子重新钉上

   用法：
     var phys = window.attachPanelPhysics({
         panel:  el,          // 要被抛的面板
         handle: el,          // 拖拽把手（不传就用 panel 自己）
         inside: false,       // 钉子是否钉在框内（全屏舞台用 true）
         onOffscreen: fn      // 飞出屏幕后回调，通常是 closeX()
     });
     phys.reset();            // 面板关闭时调用，复位
   ============================================================ */
(function () {
    'use strict';

    var GRAVITY = 2200;          /* px/s² */
    var MAX_THROW = 3400;        /* 抛掷速度上限 px/s */
    var SPIN = 0.00022;          /* 水平速度 → 角速度 */
    var OFF_MARGIN = 40;         /* 完全离开视口多少像素算飞出 */

    var NAIL_SVG =
        '<svg viewBox="0 0 24 24" aria-hidden="true">' +
        '<circle cx="12" cy="8.5" r="6.2" fill="currentColor"/>' +
        '<rect x="10.9" y="13" width="2.2" height="8" rx="1.1" fill="currentColor"/>' +
        '</svg>';

    function now() { return performance.now(); }

    function attachPanelPhysics(opts) {
        var panel = opts.panel;
        if (!panel) return null;

        var handle = opts.handle || panel;
        var inside = !!opts.inside;
        var onOffscreen = opts.onOffscreen || function () {};
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        var pins = [];
        var free = false;            /* 钉子都掉了？ */
        var raf = 0;
        var last = 0;
        var x = 0, y = 0, rot = 0;   /* 位移与旋转（相对居中位置） */
        var vx = 0, vy = 0, vrot = 0;
        var grab = null;
        var samples = [];

        /* ---------- 钉子 ---------- */
        /* 面板带 overflow:hidden，钉子钉在框外会被裁掉；
           所以钉在 panel 的父容器上（全屏舞台自己就是容器时用 inside）。 */
        var pinHost = opts.pinHost || (inside ? panel : panel.parentElement);

        function makePin(side) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'panel-pin pin-' + side + (inside ? ' pin-inside' : '');
            btn.setAttribute('aria-label', '取下' + (side === 'left' ? '左上' : '右上') + '角的钉子');
            btn.title = '点一下，钉子会掉';
            btn.innerHTML = NAIL_SVG;
            btn.style.position = 'absolute';
            btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                popPin(btn);
            });
            return btn;
        }

        /* 让钉子贴住面板的左右上角（面板不可见时不动） */
        function syncPins() {
            if (!pinHost || pinHost === panel || !pins.length) return;
            var pr = panel.getBoundingClientRect();
            var hr = pinHost.getBoundingClientRect();
            if (pr.width < 4 || pr.height < 4) return;
            var top = pr.top - hr.top - 13;
            var left = pr.left - hr.left - 13;
            var right = hr.right - pr.right - 13;
            pins.forEach(function (p) {
                p.style.top = top + 'px';
                if (p.classList.contains('pin-left')) { p.style.left = left + 'px'; p.style.right = ''; }
                else { p.style.right = right + 'px'; p.style.left = ''; }
            });
        }

        function pinUp() {
            pins.forEach(function (p) { if (p.parentNode) p.parentNode.removeChild(p); });
            pins = [];
            ['left', 'right'].forEach(function (side) {
                var p = makePin(side);
                (pinHost || panel).appendChild(p);
                pins.push(p);
            });
            panel.classList.add('has-pins');
            syncPins();
        }

        function popPin(btn) {
            if (!btn || btn.classList.contains('is-out')) return;
            btn.classList.add('is-out');
            btn.disabled = true;
            window.setTimeout(function () {
                if (btn.parentNode) btn.parentNode.removeChild(btn);
                pins = pins.filter(function (p) { return p !== btn; });
                if (!pins.length) loosen();
            }, 460);
        }

        /* ---------- 脱钩：开始受力 ---------- */
        function loosen() {
            if (free) return;
            free = true;
            panel.classList.add('is-free');
            panel.classList.remove('is-grabbing', 'has-pins');
            x = 0; y = 0; rot = 0; vx = 0; vy = 0; vrot = 0;
            paint();
            start();
        }

        function paint() {
            panel.style.transform =
                'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) rotate(' + rot.toFixed(3) + 'deg)';
        }

        /* ---------- 物理 ---------- */
        function start() {
            if (raf) return;
            last = now();
            raf = requestAnimationFrame(step);
        }

        function stop() {
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        }

        function step(t) {
            raf = 0;
            var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
            last = t;

            if (!grab) {
                vy += GRAVITY * dt;
                vx *= 0.995;
                x += vx * dt;
                y += vy * dt;
                rot += vrot * dt * 1000;
                paint();
            }

            if (offscreen()) {
                var cb = onOffscreen;
                reset();
                stop();
                cb();
                return;
            }
            raf = requestAnimationFrame(step);
        }

        function offscreen() {
            var r = panel.getBoundingClientRect();
            var vw = window.innerWidth, vh = window.innerHeight;
            return r.right < -OFF_MARGIN || r.left > vw + OFF_MARGIN ||
                r.top > vh + OFF_MARGIN || r.bottom < -OFF_MARGIN;
        }

        /* ---------- 拖 / 抛 ---------- */
        function onDown(e) {
            if (!free) return;
            if (e.button != null && e.button !== 0) return;
            var target = e.target;
            if (target.closest && target.closest('button, a, input, canvas, .panel-pin')) return;

            grab = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                baseX: x,
                baseY: y
            };
            samples = [{ t: now(), x: e.clientX, y: e.clientY }];
            vx = 0; vy = 0; vrot = 0;
            panel.classList.add('is-grabbing');
            if (handle.setPointerCapture) {
                try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
            start();
            e.preventDefault();
        }

        function onMove(e) {
            if (!grab || e.pointerId !== grab.pointerId) return;
            x = grab.baseX + (e.clientX - grab.startX);
            y = grab.baseY + (e.clientY - grab.startY);
            paint();

            var t = now();
            samples.push({ t: t, x: e.clientX, y: e.clientY });
            while (samples.length > 2 && t - samples[0].t > 90) samples.shift();
        }

        function onUp(e) {
            if (!grab || e.pointerId !== grab.pointerId) return;
            var t = now();
            var oldest = samples[0];
            var dt = (t - oldest.t) / 1000;
            if (dt > 0.008) {
                vx = (e.clientX - oldest.x) / dt;
                vy = (e.clientY - oldest.y) / dt;
            }
            var mag = Math.sqrt(vx * vx + vy * vy);
            if (mag > MAX_THROW) {
                vx = vx / mag * MAX_THROW;
                vy = vy / mag * MAX_THROW;
            }
            vrot = reduce ? 0 : vx * SPIN;
            grab = null;
            panel.classList.remove('is-grabbing');
            if (handle.releasePointerCapture) {
                try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            }
            last = now();
            start();
        }

        /* ---------- 复位 ---------- */
        function reset() {
            stop();
            grab = null;
            free = false;
            x = 0; y = 0; rot = 0; vx = 0; vy = 0; vrot = 0;
            panel.classList.remove('is-free', 'is-grabbing');
            panel.style.transform = '';
            pinUp();
        }

        /* ---------- 绑定 ---------- */
        handle.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);

        var syncTimer = 0;
        window.addEventListener('resize', function () {
            clearTimeout(syncTimer);
            syncTimer = setTimeout(syncPins, 120);
        }, { passive: true });

        pinUp();

        return {
            reset: reset,
            refresh: syncPins,
            isFree: function () { return free; },
            pinsLeft: function () { return pins.length; }
        };
    }

    window.attachPanelPhysics = attachPanelPhysics;
})();
