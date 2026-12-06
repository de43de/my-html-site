/* ============================================================
   想法流：把卡片用两条绳子串起来（绳子是软的，能剪断，剪断的卡片堆在下面还能拖走扔掉）
   - 上端固定在横梁的两颗钉子上，绳子一路穿下来，末端挂在最后一张卡
   - 每张卡是一个独立的摆：绕横梁摆动，绳长 = 自己到横梁的距离
     → 上面的卡绳短、摆得快，下面的卡绳长、摆得慢，晃起来有先后
   - 相邻卡之间用「弯曲刚度」耦合（离散拉普拉斯），所以整条绳子
     看起来是连贯的一条软绳，而不是一张卡各摆各的
   - 左右晃浏览器窗口（screenX 变化）会给整串灌入横向加速度
   - 双击露出来的那段绳子 → 从那儿剪断：上面那截留着、断口挂两小截
     毛线头，下面那截连同卡片一起掉下去，落到列表底部错落着堆成一摞
   - 堆里的卡片可以按住拖走，甩得够快就扔掉（飞出画面后消失），
     扔完剩下那摞会重新排好、地面跟着收
   - 点「重新挂上」：还在堆里的被拽回绳子上（被扔掉的不会回来）
   - 免动效偏好下只画绳子、不摆动；剪断/拖动这类主动操作照常
   - 对外接口 window.feedRope：poke / cut / restore / state / refresh / hit
   ============================================================ */
(function () {
    'use strict';

    var list = document.getElementById('postList');
    if (!list) return;

    /* ---- 摆动 ---- */
    var PIVOT_LIFT = 34;        /* 横梁在列表顶部上方多少像素 */
    var NAIL_INSET = 150;       /* 钉子/绳子离中线多远（会被卡片宽度夹住） */
    var DAMPING = 1.5;          /* 每秒角速度衰减系数 */
    var STIFF = 3.2;            /* 相邻卡之间的弯曲刚度：越大越像一根硬绳 */
    var MAX_ANGLE = 0.12;       /* 单张卡最大摆角（约 6.9°） */
    var GRAVITY = 3600;         /* 等效重力（px/s²） */
    var WINDOW_GAIN = 0.0004;   /* 窗口加速度 → 角加速度系数 */
    var POINTER_GAIN = 0.00003;

    /* ---- 坠落与堆 ---- */
    var FALL_G = 2400;          /* 剪断后坠落加速度 */
    var PILE_LAYER = 44;        /* 堆起来时每张卡错开多少像素（露出的可抓边） */
    var PILE_SPREAD = 17;       /* 每层横向错开多少像素 */
    var PILE_GAP = 66;          /* 堆顶离还挂着的那张卡留多少空 */
    var PILE_TILT = 1.05;       /* 每层歪多少度（卡片很宽，多了会互相压） */
    var COLLAPSE_SEC = 0.55;    /* 落定后收掉空洞用多久 */
    var LAND_EASE = 11;         /* 落到堆上的缓和速度 */
    var RISE_EASE = 8;          /* 重新挂上、被拽回去的速度 */
    var THROW_SPEED = 620;      /* 甩多快算「扔掉」（px/s） */
    var THROW_FADE = 0.5;       /* 扔掉时淡出用多久 */
    var HIT_SLOP = 15;          /* 双击多近算点在绳子上 */
    var FRAY_LEN = 15;          /* 断口的毛线头长度 */

    var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    var cards = [];
    var geo = [];
    var thetas = [];
    var omegas = [];
    var fall = [];              /* 每张卡的坠落/堆叠状态，没参与的是 null */
    var removed = [];           /* 已经被扔掉、彻底离场的卡 */
    var svg = null;
    var ropes = [];             /* 还挂着的那两段 */
    var fropes = [];            /* 掉下去的那两截 */
    var nails = [];
    var chip = null;            /* 「重新挂上」按钮 */
    var shadow = null;          /* 堆底下那圈影子 */
    var currentPts = [[], []];  /* 当前渲染出的节点，供双击命中判定 */
    var W = 0, H = 0;
    var pivotX = 0, pivotY = 0;
    var raf = 0, last = 0, clock = 0;
    var screen = { x: window.screenX || 0, vx: 0 };
    var pointer = { x: 0, t: 0 };
    var built = false;
    var cut = null;             /* {after: j, ropeGone: bool} */
    var pile = 0;               /* 堆里还有几张 */
    var order = 0;              /* 落地顺序计数 */
    var rising = false;         /* 正在被拽回绳子上 */
    var floorYv = 0;            /* 当前的「地面」（相对列表顶部） */
    var collapse = null;        /* {t, sec, from, to} 收掉空洞 */
    var drag = null;            /* 正在被拖动的卡 */
    var fitDone = false;        /* 堆已定妆：不再重排、地面不再收 */

    function now() { return performance.now(); }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

    function svgEl(tag, cls) {
        var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
        if (cls) n.setAttribute('class', cls);
        return n;
    }

    function build() {
        if (built) return;
        cards = Array.prototype.slice.call(list.querySelectorAll('.post-card'));
        if (!cards.length) return;

        list.classList.add('rope-on');
        svg = svgEl('svg', 'rope-layer');
        svg.setAttribute('aria-hidden', 'true');
        list.insertBefore(svg, list.firstChild);

        /* 掉下去的那截先画，压在还挂着的那截下面 */
        ['left', 'right'].forEach(function (side) {
            var line = svgEl('polyline', 'rope rope-fall rope-' + side);
            line.setAttribute('fill', 'none');
            line.setAttribute('points', '');
            svg.appendChild(line);
            fropes.push(line);
        });
        ['left', 'right'].forEach(function (side) {
            var line = svgEl('polyline', 'rope rope-main rope-' + side);
            line.setAttribute('fill', 'none');
            svg.appendChild(line);
            ropes.push(line);
        });
        ['left', 'right'].forEach(function (side) {
            var c = svgEl('circle', 'rope-nail nail-' + side);
            c.setAttribute('r', '3.6');
            svg.appendChild(c);
            nails.push(c);
        });

        chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'rope-restore';
        chip.textContent = '重新挂上';
        chip.setAttribute('aria-label', '把堆在下面的卡片重新挂回绳子上');
        chip.addEventListener('click', function (e) {
            e.preventDefault();
            restore();
        });
        list.appendChild(chip);

        shadow = document.createElement('div');
        shadow.className = 'rope-pile-shadow';
        shadow.setAttribute('aria-hidden', 'true');
        list.appendChild(shadow);

        thetas = cards.map(function () { return 0; });
        omegas = cards.map(function () { return 0; });
        fall = cards.map(function () { return null; });
        removed = cards.map(function () { return false; });

        built = true;
        measure();
        apply(clock);
    }

    /* 量尺寸：先把旋转清零，避免量到旋转后的包围盒。
       用 none 而不是 '' —— 入场动画还没跑完的卡带 translateY(26px)，
       清成 '' 会把那 26px 量进去，绳子就整段偏低 */
    function measure() {
        cards.forEach(function (c, i) {
            if (fall[i] || removed[i]) return;
            c.style.transform = 'none';
        });

        var r = list.getBoundingClientRect();
        W = Math.max(1, Math.round(r.width));
        H = Math.max(1, Math.round(list.scrollHeight));
        pivotX = Math.round(W / 2);
        pivotY = -PIVOT_LIFT;

        geo = cards.map(function (c) {
            var b = c.getBoundingClientRect();
            return {
                left: b.left - r.left,
                top: b.top - r.top,
                w: b.width,
                h: b.height,
                /* 这张卡自己的绳长：从横梁到它的上沿 */
                len: Math.max(60, (b.top - r.top) - pivotY)
            };
        });

        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.style.width = W + 'px';
        svg.style.height = H + 'px';

        /* 每张卡的转轴都落在横梁中点上 */
        cards.forEach(function (c, i) {
            if (fall[i] || removed[i]) return;
            c.style.transformOrigin = '50% ' + Math.round(pivotY - geo[i].top) + 'px';
        });
    }

    function rotateAbout(x, y, angle) {
        var dx = x - pivotX;
        var dy = y - pivotY;
        var cos = Math.cos(angle), sin = Math.sin(angle);
        return { x: pivotX + dx * cos - dy * sin, y: pivotY + dx * sin + dy * cos };
    }

    /* 坠落/堆放中的卡：绕自身中心转，所以点位要按中心做旋转 + 平移 */
    function fallPoint(i, x, y) {
        var f = fall[i];
        var g = geo[i];
        if (!f || !g) return { x: x, y: y };
        var cx = g.left + g.w / 2;
        var cy = g.top + g.h / 2;
        var rad = f.rot * Math.PI / 180;
        var cos = Math.cos(rad), sin = Math.sin(rad);
        var dx = x - cx, dy = y - cy;
        return {
            x: cx + f.dx + dx * cos - dy * sin,
            y: cy + f.dy + dx * sin + dy * cos
        };
    }

    function nodePoint(i, x, y) {
        return (fall[i] && !removed[i]) ? fallPoint(i, x, y) : rotateAbout(x, y, thetas[i]);
    }

    function insetFor(w) {
        return Math.min(NAIL_INSET, Math.max(16, w / 2 - 12));
    }

    /* 横梁上钉子离中线多远：按还活着的最宽的那张卡算 */
    function ropeInset() {
        for (var i = cards.length - 1; i >= 0; i--) {
            if (!removed[i]) return insetFor(geo[i].w);
        }
        return NAIL_INSET;
    }

    /* 还挂着的一段：钉子 → 每张卡的左右上沿 → 断口 */
    function liveNodes(side) {
        var sign = side === 0 ? -1 : 1;
        var ins = ropeInset();
        var out = [{ x: pivotX + sign * ins, y: pivotY, card: -1 }];
        var lastLive = cut ? cut.after : geo.length - 1;

        for (var k = 0; k <= lastLive; k++) {
            if (removed[k]) continue;
            var g = geo[k];
            var sw = insetFor(g.w);
            var cx = g.left + g.w / 2;
            var p = nodePoint(k, cx + sign * sw, g.top);
            out.push({ x: p.x, y: p.y, card: k });
        }
        if (lastLive >= 0 && !removed[lastLive]) {
            var gl = geo[lastLive];
            var sl = insetFor(gl.w);
            var cxl = gl.left + gl.w / 2;
            var pb = nodePoint(lastLive, cxl + sign * sl, gl.top + gl.h);
            out.push({ x: pb.x, y: pb.y, card: lastLive });
        }
        return out;
    }

    /* 断口的两小截毛线头，会随着空气轻轻抖 */
    function addFray(pts, side, t) {
        var base = pts[pts.length - 1];
        var ph = side === 0 ? 0 : 1.9;
        var sway = Math.sin(t * 6.4 + ph) * 2.6 + Math.sin(t * 11.3 + ph) * 0.9;
        pts.push({ x: base.x + sway * 0.45, y: base.y + FRAY_LEN * 0.42, card: base.card });
        pts.push({ x: base.x + sway, y: base.y + FRAY_LEN * 0.78, card: base.card });
        pts.push({ x: base.x + sway * 1.4, y: base.y + FRAY_LEN, card: base.card });
    }

    /* 掉下去的那截绳子，跟着卡片一起坠 */
    function fallenNodes(side) {
        var sign = side === 0 ? -1 : 1;
        var out = [];
        if (!cut) return out;
        for (var k = cut.after + 1; k < geo.length; k++) {
            if (removed[k]) continue;
            var g = geo[k];
            var sw = insetFor(g.w);
            var cx = g.left + g.w / 2;
            var p = fallPoint(k, cx + sign * sw, g.top);
            out.push({ x: p.x, y: p.y, card: k });
            if (k === geo.length - 1) {
                var pb = fallPoint(k, cx + sign * sw, g.top + g.h);
                out.push({ x: pb.x, y: pb.y, card: k });
            }
        }
        return out;
    }

    function ptsStr(pts) {
        var a = [];
        for (var i = 0; i < pts.length; i++) {
            a.push(pts[i].x.toFixed(1) + ',' + pts[i].y.toFixed(1));
        }
        return a.join(' ');
    }

    function apply(t) {
        var n = cards.length;
        for (var i = 0; i < n; i++) {
            if (removed[i] || fall[i]) continue;   /* 掉落/堆叠中的卡由 step 直接写 */
            cards[i].style.transform = 'rotate(' + (thetas[i] * 180 / Math.PI).toFixed(3) + 'deg)';
        }
        if (!svg || !geo.length) return;

        for (var s = 0; s < 2; s++) {
            var pts = liveNodes(s);
            if (cut) addFray(pts, s, t);
            currentPts[s] = pts;
            ropes[s].setAttribute('points', ptsStr(pts));
        }

        for (var s2 = 0; s2 < 2; s2++) {
            if (cut && !cut.ropeGone) {
                fropes[s2].setAttribute('points', ptsStr(fallenNodes(s2)));
            } else if (fropes[s2].getAttribute('points')) {
                fropes[s2].setAttribute('points', '');
            }
        }

        var ins = ropeInset();
        var nl = rotateAbout(pivotX - ins, pivotY, 0);
        var nr = rotateAbout(pivotX + ins, pivotY, 0);
        nails[0].setAttribute('cx', nl.x.toFixed(1));
        nails[0].setAttribute('cy', nl.y.toFixed(1));
        nails[1].setAttribute('cx', nr.x.toFixed(1));
        nails[1].setAttribute('cy', nr.y.toFixed(1));
    }

    /* ---------- 一堆的排布：谁在第几层、歪多少、离多远 ---------- */
    function activePile() {
        var out = [];
        for (var i = 0; i < cards.length; i++) {
            var f = fall[i];
            if (!f || !f.landed || f.thrown || removed[i]) continue;
            out.push({ i: i, f: f });
        }
        out.sort(function (a, b) { return a.f.order - b.f.order; });
        return out;
    }

    function pileTargets() {
        if (fitDone) return;                /* 堆已经定妆：不再重排，扔掉的格子就空着 */
        var act = activePile();
        pile = act.length;
        var spread = clamp(W / 700, 0.45, 1);
        var mid = (act.length - 1) / 2;
        for (var k = 0; k < act.length; k++) {
            var f = act[k].f;
            var i = act[k].i;
            var d = k - mid;                    /* 相对中间那张的位置，负数在左、正数在右 */
            /* 每张再按自己的序号抖一点，别排得像机械的阶梯 */
            var jx = (((i * 37) % 23) - 11) * spread;
            var jr = (((i * 13) % 7) - 3) * 0.26;
            f.layer = k;
            f.targetDy = (floorYv - k * PILE_LAYER) - (geo[i].top + geo[i].h);
            f.targetDx = d * PILE_SPREAD * spread + jx;
            f.targetRot = d * PILE_TILT + jr;
            cards[i].style.zIndex = String(4 + k);
        }
        if (shadow) {
            if (act.length) shadow.classList.add('is-on');
            else shadow.classList.remove('is-on');
        }
        if (!rising) chipOn(!!cut);
    }

    /* 地面：堆的下沿；收完之后贴着还挂着的那张卡，堆变小了地面也跟着上来 */
    function pileFloor() {
        var act = activePile();
        var maxH = 0;
        for (var k = 0; k < act.length; k++) {
            var h = geo[act[k].i].h;
            if (h > maxH) maxH = h;
        }
        var hangBottom = (cut && cut.after >= 0) ? (geo[cut.after].top + geo[cut.after].h) : (PIVOT_LIFT + 8);
        return Math.max(PIVOT_LIFT + 24, hangBottom + PILE_GAP + Math.max(0, act.length - 1) * PILE_LAYER + maxH);
    }

    function allSettled() {
        for (var i = 0; i < cards.length; i++) {
            var f = fall[i];
            if (f && !f.thrown && !f.done) return false;
        }
        return true;
    }

    /* 地面需要变化时开一段收/放动画（只在第一次落定时做一次，之后不再动） */
    function ensureFit(sec) {
        if (!cut || rising || fitDone) return;
        var want = pileFloor();
        if (Math.abs(want - floorYv) < 1.5) { floorYv = want; fitDone = true; return; }
        collapse = { t: 0, sec: sec || COLLAPSE_SEC, from: floorYv, to: want };
        start();
    }

    /* ---------- 摆动 + 坠落 + 堆放 ---------- */
    function step(t) {
        raf = 0;
        var dts = (t - last) / 1000;
        var dt = Math.min(0.05, dts > 0 ? dts : 0.016);
        last = t;
        clock += dt;

        var reduce = mqReduce.matches;
        var n = cards.length;
        var busy = false;

        /* 窗口位置 → 横向加速度 */
        var impulse = 0;
        var sx = window.screenX || 0;
        var vx = (sx - screen.x) / dt;
        var ax = (vx - screen.vx) / dt;
        screen.x = sx;
        screen.vx = vx;
        if (!reduce && Math.abs(ax) > 40) {
            var axc = clamp(ax, -8000, 8000);
            impulse = -(axc * WINDOW_GAIN) * dt;
        }

        var damp = Math.exp(-DAMPING * dt);

        for (var i = 0; i < n; i++) {
            if (removed[i]) continue;
            if (fall[i]) continue;
            if (cut && i > cut.after) continue;
            var L = geo[i].len;
            /* 单摆自身：绳越短摆得越快 */
            omegas[i] += -(GRAVITY / L) * Math.sin(thetas[i]) * dt;
            /* 相邻耦合：让整串像一根连续软绳（断口一侧按自由端算） */
            var lv = (i > 0) ? thetas[i - 1] : 0;
            var rv = (i < n - 1) ? thetas[i + 1] : 0;
            omegas[i] += (lv + rv - 2 * thetas[i]) * STIFF * dt;
            /* 窗口惯性：按下摆的等效长度衰减 */
            if (impulse) omegas[i] += impulse * clamp(585 / L, 0.55, 2.2);
            omegas[i] *= damp;
            thetas[i] += omegas[i] * dt;
            if (thetas[i] > MAX_ANGLE) { thetas[i] = MAX_ANGLE; omegas[i] = -Math.abs(omegas[i]) * 0.35; }
            if (thetas[i] < -MAX_ANGLE) { thetas[i] = -MAX_ANGLE; omegas[i] = Math.abs(omegas[i]) * 0.35; }
        }

        /* 每张掉下来的卡：坠落 → 堆放 → 被甩出去 */
        for (var k = 0; k < n; k++) {
            var f = fall[k];
            if (!f || f.thrown || removed[k]) continue;
            if (drag && drag.i === k) { busy = true; continue; }   /* 手指捏着，位置由指针决定 */

            if (f.throwing) {
                f.vy += FALL_G * 0.5 * dt;
                f.dy += f.vy * dt;
                f.dx += f.vx * dt;
                f.rot += f.vrot * dt;
                f.alpha -= dt / THROW_FADE;
                writeFall(k, f);
                if (f.alpha <= 0) finishThrow(k);
                else busy = true;
                continue;
            }

            if (rising) {
                var rk = Math.min(1, RISE_EASE * dt);
                f.dy += (0 - f.dy) * rk;
                f.dx += (0 - f.dx) * rk;
                f.rot += (0 - f.rot) * rk;
                if (Math.abs(f.dy) < 0.6 && Math.abs(f.dx) < 0.6 && Math.abs(f.rot) < 0.15) {
                    f.dy = 0; f.dx = 0; f.rot = 0;
                    f.done = true;
                } else {
                    busy = true;
                }
                writeFall(k, f);
                continue;
            }

            if (!f.landed) {
                f.vy += FALL_G * dt;
                f.dy += f.vy * dt;
                f.vx *= Math.exp(-0.6 * dt);
                f.dx += f.vx * dt;
                f.vrot += 14 * dt;
                f.rot += f.vrot * dt;
                busy = true;
                if (geo[k].top + geo[k].h + f.dy >= floorYv) land(k);
                writeFall(k, f);
                continue;
            }

            if (f.done) continue;
            /* 在堆里：缓缓靠到自己那一层 */
            var lk = Math.min(1, LAND_EASE * dt);
            f.dy += (f.targetDy - f.dy) * lk;
            f.dx += (f.targetDx - f.dx) * lk;
            f.rot += (f.targetRot - f.rot) * lk;
            if (Math.abs(f.dy - f.targetDy) < 0.5 &&
                Math.abs(f.dx - f.targetDx) < 0.5 &&
                Math.abs(f.rot - f.targetRot) < 0.12) {
                f.dy = f.targetDy;
                f.dx = f.targetDx;
                f.rot = f.targetRot;
                f.done = true;
            } else {
                busy = true;
            }
            writeFall(k, f);
        }

        /* 落定 → 收掉上一轮留下来的空洞（只做一次，之后地面就钉住了） */
        if (cut && !rising && !collapse && allSettled()) ensureFit();
        if (collapse) {
            busy = true;
            collapse.t += dt;
            var ck = Math.min(1, collapse.t / collapse.sec);
            var ce = 1 - Math.pow(1 - ck, 3);
            floorYv = collapse.from + (collapse.to - collapse.from) * ce;
            pileTargets();
            for (var q = 0; q < n; q++) {
                if (fall[q] && fall[q].landed && !fall[q].thrown) fall[q].done = false;
            }
            list.style.height = Math.round(floorYv) + 'px';
            if (ck >= 1) {
                floorYv = collapse.to;
                collapse = null;
                pileTargets();
                fitDone = true;      /* 定妆：之后扔掉卡片不再重排、不再收地面 */
            }
        }

        apply(clock);

        if (rising && !busy) { finishRise(); return; }

        var moving = false;
        for (var j = 0; j < n; j++) {
            if (Math.abs(omegas[j]) > 0.006 || Math.abs(thetas[j]) > 0.004) { moving = true; break; }
        }
        if (moving || busy || collapse) {
            raf = requestAnimationFrame(step);
            return;
        }
        for (var m = 0; m < n; m++) {
            if (fall[m] || removed[m]) continue;
            thetas[m] = 0; omegas[m] = 0;
        }
        apply(clock);
    }

    function writeFall(i, f) {
        cards[i].style.transform = 'translate3d(' + f.dx.toFixed(2) + 'px,' + f.dy.toFixed(2) +
            'px,0) rotate(' + f.rot.toFixed(2) + 'deg)';
        if (f.alpha < 1) cards[i].style.opacity = Math.max(0, f.alpha).toFixed(3);
        else if (cards[i].style.opacity) cards[i].style.opacity = '';
    }

    function start() {
        if (raf) return;
        last = now();
        raf = requestAnimationFrame(step);
    }

    function poke(v) {
        var n = cards.length || 1;
        for (var i = 0; i < n; i++) {
            if (fall[i] || removed[i]) continue;
            omegas[i] += (typeof v === 'number' ? v : 0.9);
        }
        start();
    }

    /* ---------- 剪断 ---------- */
    function chipOn(on) {
        if (!chip) return;
        if (on) chip.classList.add('is-on');
        else chip.classList.remove('is-on');
    }

    function cutAt(after) {
        if (!built || cut) return false;
        if (typeof after !== 'number') return false;
        if (after < -1 || after > cards.length - 2) return false;

        /* 剪之前重新量一次：卡片可能是后来才排好的，量旧了堆的高度会算歪 */
        measure();
        apply(clock);
        /* 先把列表高度固定住，掉下来的卡马上要脱离文档流，别让它当场塌 */
        list.style.height = Math.round(H) + 'px';

        cut = { after: after, ropeGone: false };
        pile = 0;
        order = 0;
        fitDone = false;
        rising = false;
        collapse = null;
        floorYv = H;
        for (var i = 0; i < cards.length; i++) {
            if (i <= after || removed[i]) continue;
            var g = geo[i];
            var cx = g.left + g.w / 2;
            var cy = g.top + g.h / 2;
            var th = thetas[i];
            /* 剪的瞬间把原来「绕横梁转」的位姿换算成「绕自身中心转 + 平移」，
               换算之后画面不跳，之后才按自由落体往下掉 */
            var cc = rotateAbout(cx, cy, th);
            var c = cards[i];
            c.classList.add('is-fallen');
            c.style.transformOrigin = '50% 50%';
            c.style.opacity = '';
            /* 脱离文档流：这样列表高度怎么收都不会把卡片挤扁，
               位置和原来一模一样（left/top 就用刚才量到的值） */
            c.style.position = 'absolute';
            c.style.left = geo[i].left + 'px';
            c.style.top = geo[i].top + 'px';
            c.style.width = geo[i].w + 'px';
            fall[i] = {
                dx: cc.x - cx,
                dy: cc.y - cy,
                vx: (Math.random() - 0.5) * 90,
                vy: 40 + Math.random() * 90,
                rot: th * 180 / Math.PI,
                vrot: (Math.random() - 0.5) * 70,
                alpha: 1,
                landed: false,
                throwing: false,
                thrown: false,
                done: false,
                order: 0,
                layer: 0,
                targetDy: 0,
                targetDx: 0,
                targetRot: 0
            };
            thetas[i] = 0;
            omegas[i] = 0;
            writeFall(i, fall[i]);
        }
        pileTargets();
        /* 上面还挂着的被震一下 */
        for (var k = 0; k <= after; k++) {
            if (!removed[k]) omegas[k] += (Math.random() - 0.5) * 0.4;
        }
        start();
        return true;
    }

    /* 落地：按到达顺序排层，后面的压在前面上面 */
    function land(i) {
        var f = fall[i];
        f.landed = true;
        f.order = ++order;
        f.vy = 0;
        f.vx = 0;
        f.vrot = 0;
        pileTargets();
        /* 绳子那一截跟着掉到地上就散了，别让它穿过堆 */
        if (cut && !cut.ropeGone) {
            cut.ropeGone = true;
            fropes[0].setAttribute('points', '');
            fropes[1].setAttribute('points', '');
        }
    }

    function cancelDrag() {
        if (!drag) return;
        var d = drag;
        drag = null;
        var c = cards[d.i];
        if (!c) return;
        c.classList.remove('is-dragging');
        c.style.zIndex = '';
        try { c.releasePointerCapture(d.id); } catch (err) { }
    }

    /* ---------- 扔掉 ---------- */
    /* 扔掉的卡直接离场；**剩下那摞不动**：不重排、地面也不收，
       所以空出来的那一格就这么空着，谁还在原来那一层就还在那一层 */
    function finishThrow(i) {
        var c = cards[i];
        var f = fall[i];
        f.thrown = true;
        removed[i] = true;
        fall[i] = null;
        c.style.display = 'none';
        c.style.opacity = '';
        c.style.zIndex = '';
        c.classList.remove('is-fallen', 'is-dragging');
        pile = activePile().length;
        if (!pile && shadow) shadow.classList.remove('is-on');
        if (!rising) chipOn(!!cut);
        start();
    }

    /* ---------- 重新挂上：把堆里剩下那摞重新拽回绳子上 ---------- */
    function restore(instant) {
        if (!built || !cut) return false;
        cut = null;
        chipOn(false);
        if (shadow) shadow.classList.remove('is-on');
        if (instant || mqReduce.matches) { snapshotReset(); return true; }
        rising = true;
        collapse = null;
        for (var i = 0; i < cards.length; i++) {
            var f = fall[i];
            if (!f || removed[i]) continue;
            f.landed = false;
            f.throwing = false;
            f.done = false;
            f.alpha = 1;
            f.vy = 0;
            f.vx = 0;
            f.vrot = 0;
        }
        start();
        return true;
    }

    /* 立刻收回绳子（窗口尺寸变化、免动效时用） */
    function snapshotReset() {
        if (!built) return;
        cut = null;
        chipOn(false);
        if (shadow) shadow.classList.remove('is-on');
        finishRise();
    }

    function finishRise() {
        rising = false;
        pile = 0;
        fitDone = false;
        order = 0;
        collapse = null;
        floorYv = 0;
        list.style.height = '';
        cards.forEach(function (c, i) {
            if (removed[i]) return;         /* 扔掉的永远躺平 */
            c.style.transform = '';
            c.style.opacity = '';
            c.style.visibility = '';
            c.style.transformOrigin = '';
            c.style.zIndex = '';
            c.style.position = '';
            c.style.left = '';
            c.style.top = '';
            c.style.width = '';
            c.classList.remove('is-fallen', 'is-dragging');
        });
        for (var i = 0; i < cards.length; i++) fall[i] = null;
        thetas = cards.map(function () { return 0; });
        omegas = cards.map(function () { return 0; });
        measure();
        apply(clock);
        poke(0.06);
    }

    /* ---------- 双击命中：只认真正露出来的那段绳子 ---------- */
    function distToSeg(px, py, a, b) {
        var vx = b.x - a.x, vy = b.y - a.y;
        var wx = px - a.x, wy = py - a.y;
        var l2 = vx * vx + vy * vy;
        var t = l2 > 0 ? clamp((wx * vx + wy * vy) / l2, 0, 1) : 0;
        var dx = wx - vx * t, dy = wy - vy * t;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function hitRope(clientX, clientY) {
        var r = list.getBoundingClientRect();
        var x = clientX - r.left;
        var y = clientY - r.top;
        var bestD = HIT_SLOP;
        var after = null;
        for (var s = 0; s < currentPts.length; s++) {
            var pts = currentPts[s];
            for (var j = 0; j + 1 < pts.length; j++) {
                var d = distToSeg(x, y, pts[j], pts[j + 1]);
                if (d < bestD) {
                    bestD = d;
                    after = pts[j + 1].card >= 0 ? pts[j + 1].card - 1 : -1;
                }
            }
        }
        return { hit: after !== null, after: after };
    }

    /* 自己判双击：鼠标连点两次和手机双指点两下走同一套逻辑，
       比听 dblclick 稳（移动端双击缩放会把 dblclick 吃掉） */
    var tapLast = { t: 0, x: 0, y: 0 };
    var tapDown = { x: 0, y: 0, moved: false };

    function cardOf(el) {
        return (el && el.closest) ? el.closest('.post-card') : null;
    }

    /* ---------- 拖动堆里的卡片 ---------- */
    list.addEventListener('pointerdown', function (e) {
        if (!built || !cut || rising || drag) return;
        var c = cardOf(e.target);
        if (!c) return;
        var i = cards.indexOf(c);
        if (i < 0) return;
        var f = fall[i];
        if (!f || !f.landed || f.thrown || f.throwing || removed[i]) return;

        drag = {
            i: i,
            id: e.pointerId,
            x0: e.clientX, y0: e.clientY,
            dx0: f.dx, dy0: f.dy, rot0: f.rot,
            px: e.clientX, py: e.clientY, pt: now(),
            vx: 0, vy: 0, moved: false
        };
        f.done = false;
        c.classList.add('is-dragging');
        c.style.zIndex = '60';
        try { c.setPointerCapture(e.pointerId); } catch (err) { }
        if (e.cancelable) e.preventDefault();
        start();
    }, { passive: false });

    window.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var f = fall[drag.i];
        if (!f) return;
        var t = now();
        var dt = Math.max(0.001, (t - drag.pt) / 1000);
        drag.vx = (e.clientX - drag.px) / dt * 0.75 + drag.vx * 0.25;
        drag.vy = (e.clientY - drag.py) / dt * 0.75 + drag.vy * 0.25;
        drag.px = e.clientX;
        drag.py = e.clientY;
        drag.pt = t;
        if (Math.abs(e.clientX - drag.x0) > 3 || Math.abs(e.clientY - drag.y0) > 3) drag.moved = true;
        if (!drag.moved) return;
        f.dx = drag.dx0 + (e.clientX - drag.x0);
        f.dy = drag.dy0 + (e.clientY - drag.y0);
        f.rot = drag.rot0 + clamp((e.clientX - drag.x0) * 0.05, -12, 12);
        writeFall(drag.i, f);
    }, { passive: true });

    function endDrag(e, cancel) {
        if (!drag || (e && e.pointerId !== drag.id)) return;
        var d = drag;
        drag = null;
        var c = cards[d.i];
        var f = fall[d.i];
        c.classList.remove('is-dragging');
        if (!f) return;
        try { c.releasePointerCapture(d.id); } catch (err) { }
        c.style.zIndex = '';

        var speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
        if (!cancel && d.moved && speed > THROW_SPEED) {
            f.throwing = true;
            f.thrown = false;
            f.alpha = 1;
            f.landed = false;
            f.done = false;
            f.vx = d.vx;
            f.vy = d.vy;
            f.vrot = clamp(d.vx * 0.02, -280, 280);
            c.style.zIndex = '70';
            start();
        } else {
            /* 甩得不够快：放回自己原来那一层（目标没变过，缓动自己会拉回去） */
            f.done = false;
            start();
        }
    }

    window.addEventListener('pointerup', function (e) { if (drag) endDrag(e); });
    window.addEventListener('pointercancel', function (e) { if (drag) endDrag(e, true); });

    /* ---------- 双击剪绳子 / 再连点两下挂回去 ---------- */
    list.addEventListener('pointerdown', function (e) {
        tapDown.x = e.clientX;
        tapDown.y = e.clientY;
        tapDown.moved = false;
    }, { passive: true });

    list.addEventListener('pointermove', function (e) {
        if (Math.abs(e.clientX - tapDown.x) > 12 || Math.abs(e.clientY - tapDown.y) > 12) tapDown.moved = true;
    }, { passive: true });

    list.addEventListener('pointercancel', function () { tapLast.t = 0; }, { passive: true });

    list.addEventListener('pointerup', function (e) {
        if (!built) return;
        if (tapDown.moved) { tapLast.t = 0; return; }
        if (cardOf(e.target)) { tapLast.t = 0; return; }

        var t = now();
        var dbl = t - tapLast.t < 420 &&
            Math.abs(e.clientX - tapLast.x) < 26 &&
            Math.abs(e.clientY - tapLast.y) < 26;
        if (!dbl) {
            tapLast.t = t;
            tapLast.x = e.clientX;
            tapLast.y = e.clientY;
            return;
        }
        tapLast.t = 0;
        /* 连点两下容易顺手选中旁边的字，清掉 */
        var sel = window.getSelection && window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();

        if (cut) { restore(); return; }
        var h = hitRope(e.clientX, e.clientY);
        if (h.hit) cutAt(h.after);
    });

    /* ---------- 输入 ---------- */
    window.addEventListener('resize', function () {
        if (!built) return;
        if (cut || rising) { snapshotReset(); return; }
        measure();
        apply(clock);
        if (!mqReduce.matches) poke(0.05);
    }, { passive: true });

    window.addEventListener('pointermove', function (e) {
        if (!built || mqReduce.matches || drag) return;
        var t = now();
        var dt = (t - pointer.t) / 1000;
        if (pointer.t && dt > 0.004) {
            var v = (e.clientX - pointer.x) / dt;
            if (Math.abs(v) > 2600) {
                var j = -(v * POINTER_GAIN) * Math.min(0.05, dt);
                for (var i = 0; i < omegas.length; i++) {
                    if (fall[i] || removed[i]) continue;
                    omegas[i] += j;
                }
                start();
            }
        }
        pointer.x = e.clientX;
        pointer.t = t;
    }, { passive: true });

    mqReduce.addEventListener('change', function (e) {
        if (!e.matches) return;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        thetas = thetas.map(function () { return 0; });
        omegas = omegas.map(function () { return 0; });
        apply(clock);
    });

    /* ---------- 启动 ---------- */
    function boot() {
        build();
        if (!built) return;
        measure();
        apply(clock);
        if (!mqReduce.matches) start();
    }

    /* 卡片是异步加 .visible 的（入场时先往下 26px 再归位），
       量尺寸时它们还没到位，绳子会整段偏低 —— 补一次重新量 */
    function resync() {
        if (!built || cut || rising) return;
        measure();
        apply(clock);
    }

    if (window.MutationObserver) {
        var resyncTimer = 0;
        var mo = new MutationObserver(function () {
            clearTimeout(resyncTimer);
            resyncTimer = setTimeout(resync, 60);
        });
        cards.forEach(function (c) { mo.observe(c, { attributes: true, attributeFilter: ['class'] }); });
        list.addEventListener('transitionend', function (e) {
            if (e.target && e.target.classList && e.target.classList.contains('post-card')) resync();
        });
    }

    if (document.fonts && document.fonts.ready) document.fonts.ready.then(boot);
    setTimeout(boot, 300);
    setTimeout(resync, 1500);

    window.feedRope = {
        poke: poke,
        cut: function (i) { return cutAt(i); },
        restore: function (instant) { return restore(instant); },
        /* 调试用：某个视口坐标能不能点中绳子 */
        hit: function (x, y) { return hitRope(x, y); },
        tap: function () { return { last: tapLast, down: tapDown }; },
        dragState: function () {
            return drag ? { i: drag.i, moved: drag.moved } : null;
        },
        state: function () {
            return {
                built: built,
                cards: cards.length,
                removed: removed.filter(Boolean).length,
                ropes: ropes.length,
                cut: cut ? cut.after : null,
                pile: pile,
                floor: Math.round(floorYv),
                listH: Math.round(list.getBoundingClientRect().height),
                landed: fall.filter(function (f) { return !!(f && f.landed); }).length,
                ropeGone: !!(cut && cut.ropeGone),
                fallen: fall.filter(function (f) { return !!f; }).length,
                collapsing: !!collapse,
                targets: fall.map(function (f) {
                    return f ? { k: f.layer, t: Math.round(f.targetDy), d: Math.round(f.dy), done: !!f.done } : null;
                }),
                fallenY: fall.map(function (f) { return f ? Math.round(f.dy) : null; }),
                thetas: thetas.map(function (v) { return Number(v.toFixed(4)); }),
                lens: geo.map(function (g) { return Math.round(g.len); })
            };
        },
        refresh: function () {
            if (!built) return;
            if (cut || rising) { snapshotReset(); return; }
            measure();
            apply(clock);
        }
    };
})();
