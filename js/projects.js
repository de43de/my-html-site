/* ============================================================
   项目卡片：像杀戮尖塔的手牌那样摆开、抬起、可以拖着走、上拖打出手牌
   - 数据来自 js/projects.generated.js（scripts/fetch-projects.mjs 生成）
   - 入口 #/projects；Esc / × / 点背景关闭
   - 指针：悬停抬起并推开邻居；按住可拖动；向上拖过阈值松手 = 打出，
     卡片飞出并化成灰烬，剩下的牌自动重新摊开
   ============================================================ */
(function () {
    'use strict';

    const view = document.getElementById('projView');
    const hand = document.getElementById('projHand');
    if (!view || !hand) return;

    const LANG_COLOR = {
        JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5',
        HTML: '#e34c26', CSS: '#563d7c', Rust: '#dea584', Go: '#00ADD8',
        'C++': '#f34b7d', Vue: '#41b883', Shell: '#89e051'
    };

    const PLAY_DIST = -150;     // 上拖超过这个距离松手 = 打出
    const PLAY_FLY = 420;       // 卡片飞出的时长
    const ASH_COUNT = 64;       // 每次打出的灰烬粒子数

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    const projects = window.GITHUB_PROJECTS || [];
    const cards = [];

    projects.forEach(function (pr, i) {
        const card = document.createElement('article');
        card.className = 'pcard';
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-label', pr.name + '，点击打开仓库，向上拖动可以打出');
        card.dataset.idx = String(i);
        card.dataset.repo = pr.repo || '';

        const dot = LANG_COLOR[pr.lang] || '#9a9a94';
        card.innerHTML =
            '<div class="pcard-top">' +
                '<span class="pcard-lang"><span class="lang-dot" style="background:' + dot + '"></span>' +
                    escapeHtml(pr.lang || '未知') + '</span>' +
                '<span class="pcard-no">' + String(i + 1).padStart(2, '0') + '</span>' +
            '</div>' +
            '<h3 class="pcard-name">' + escapeHtml(pr.name) + '</h3>' +
            '<p class="pcard-desc">' + escapeHtml(pr.desc || '') + '</p>' +
            '<div class="pcard-foot">' +
                (pr.stars > 0 ? '<span><i class="fas fa-star"></i> ' + pr.stars + '</span>' : '<span></span>') +
                '<span>' + escapeHtml(pr.updated || '') + '</span>' +
            '</div>' +
            (pr.demo
                ? '<a class="pcard-demo" href="' + escapeHtml(pr.demo) + '" target="_blank" rel="noopener noreferrer">' +
                    '<i class="fas fa-arrow-up-right-from-square"></i> 预览</a>'
                : '');

        hand.appendChild(card);
        cards.push({ el: card, data: pr, bx: 0, by: 0, brot: 0, played: false });
    });

    const countEl = document.getElementById('projCount');
    const tagEl = document.getElementById('projTag');

    if (!projects.length) {
        hand.innerHTML = '<p class="pcard-empty">项目数据还没生成，跑一下 <code>npm run projects</code>。</p>';
    }

    // ---------- 提示行 + 重新发牌 ----------
    const hintEl = view.querySelector('.cardstage-hint');
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hand-reset';
    resetBtn.textContent = '重新发牌';
    resetBtn.hidden = true;
    if (hintEl && hintEl.parentNode) hintEl.parentNode.insertBefore(resetBtn, hintEl);

    function activeCards() { return cards.filter(function (c) { return !c.played; }); }
    function playedCount() { return cards.length - activeCards().length; }

    function refreshChrome() {
        const left = activeCards().length;
        if (countEl) countEl.textContent = left ? left + ' / ' + cards.length : '已打完';
        if (tagEl && projects.length) tagEl.textContent = projects.length + ' 个';
        if (resetBtn) resetBtn.hidden = left === cards.length;
        if (!hintEl) return;
        hintEl.textContent = left
            ? '悬停抬起 · 按住拖动 · 上拖打出手牌 · 轻点打开仓库 · Esc 关闭'
            : '手牌打完了 · 点「重新发牌」回到初始手牌';
    }

    // ---------- 布局：扇形手牌（只排还没打出的卡） ----------
    let hovered = -1;
    let drag = null;

    function layout() {
        const list = activeCards();
        const M = list.length;
        const vw = window.innerWidth;
        const compact = vw < 760;
        const spacing = compact
            ? Math.min(96, (vw - 90) / Math.max(1, M))
            : Math.min(150, (vw - 520) / Math.max(1, M));
        const rotStep = compact ? 4 : 7.5;
        const mid = (M - 1) / 2;
        list.forEach(function (c, i) {
            const off = i - mid;
            c.bx = off * spacing;
            c.by = Math.abs(off) * (compact ? 6 : 12);
            c.brot = off * rotStep;
        });
    }

    function render() {
        const list = activeCards();
        cards.forEach(function (c) { c.el.classList.remove('is-hover'); });
        list.forEach(function (c, i) {
            let x = c.bx, y = c.by, rot = c.brot, scale = 1, z = 10 + i;
            const isDrag = drag && drag.card === c;
            const isHover = !drag && hovered === c;

            if (hovered && hovered !== c && !drag) {
                x += list.indexOf(c) < list.indexOf(hovered) ? -28 : 28;
            }
            if (isHover) {
                y -= 84;
                rot = 0;
                scale = 1.08;
                z = 120;
                c.el.classList.add('is-hover');
            }
            if (isDrag) {
                x += drag.dx;
                y += drag.dy;
                rot += drag.dx * 0.035;
                scale = drag.armed ? 1.1 : 1.06;
                z = 200;
                c.el.classList.toggle('is-armed', !!drag.armed);
            }
            c.el.style.transform =
                'translate(-50%, -100%) translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) ' +
                'rotate(' + rot.toFixed(2) + 'deg) scale(' + scale + ')';
            c.el.style.zIndex = String(z);
        });
    }

    layout();
    render();
    refreshChrome();

    // ---------- 悬停 ----------
    cards.forEach(function (c) {
        if (c.played) return;
        c.el.addEventListener('pointerenter', function () {
            if (drag) return;
            hovered = c;
            render();
        });
        c.el.addEventListener('pointerleave', function () {
            if (drag) return;
            if (hovered === c) { hovered = null; render(); }
        });
    });

    // ---------- 拖动 / 打出 ----------
    let pressed = null;

    hand.addEventListener('pointerdown', function (e) {
        const el = e.target.closest('.pcard');
        if (!el) return;
        if (e.target.closest('.pcard-demo')) return;
        const card = cards[Number(el.dataset.idx)];
        if (!card || card.played) return;

        pressed = { card: card, el: el, startX: e.clientX, startY: e.clientY, t0: Date.now(), moved: false, pointerId: e.pointerId };
        drag = { card: card, dx: 0, dy: 0, armed: false };
        el.setPointerCapture(e.pointerId);
        e.preventDefault();
    });

    hand.addEventListener('pointermove', function (e) {
        if (!pressed || e.pointerId !== pressed.pointerId) return;
        const dx = e.clientX - pressed.startX;
        const dy = e.clientY - pressed.startY;
        if (!pressed.moved && Math.sqrt(dx * dx + dy * dy) > 6) pressed.moved = true;
        if (!pressed.moved) return;
        drag.dx = dx;
        drag.dy = dy;
        const armed = dy < PLAY_DIST;
        if (armed !== drag.armed) {
            drag.armed = armed;
            if (hintEl) {
                hintEl.textContent = armed
                    ? '松手打出这张牌'
                    : '悬停抬起 · 按住拖动 · 上拖打出手牌 · 轻点打开仓库 · Esc 关闭';
            }
        }
        render();
    });

    function endPress(commit) {
        if (!pressed) return;
        const p = pressed;
        const d = drag;
        pressed = null;
        drag = null;

        if (p.moved && d && d.armed && commit) {
            playCard(p.card);
            return;
        }
        p.el.classList.remove('is-armed');
        render();
        if (!p.moved && commit && Date.now() - p.t0 < 600) {
            const url = p.el.dataset.repo;
            if (url) window.open(url, '_blank', 'noopener');
        }
    }

    hand.addEventListener('pointerup', function (e) {
        if (!pressed || e.pointerId !== pressed.pointerId) return;
        endPress(true);
    });
    hand.addEventListener('pointercancel', function () { endPress(false); });

    // 键盘可达：Enter / 空格打开仓库
    hand.addEventListener('keydown', function (e) {
        const el = e.target.closest('.pcard');
        if (!el) return;
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const url = el.dataset.repo;
            if (url) window.open(url, '_blank', 'noopener');
        }
    });

    // ---------- 打出：飞出 + 灰烬 ----------
    function playCard(card) {
        if (card.played) return;
        card.played = true;
        card.el.classList.remove('is-armed', 'is-hover');
        card.el.classList.add('is-play');

        const rect = card.el.getBoundingClientRect();
        spawnAsh(rect);

        const drift = (Math.random() * 90 - 45).toFixed(0);
        card.el.style.transition = 'transform ' + PLAY_FLY + 'ms cubic-bezier(.3,0,.45,1), opacity ' + PLAY_FLY + 'ms ease';
        card.el.style.transform =
            'translate(-50%, -100%) translate3d(' + drift + 'px,' + (card.by - 560) + 'px,0) ' +
            'rotate(' + (Math.random() * 34 - 17).toFixed(1) + 'deg) scale(.82)';
        card.el.style.opacity = '0';
        card.el.style.zIndex = '400';

        window.setTimeout(function () {
            card.el.style.display = 'none';
            card.el.style.transition = '';
            layout();
            render();
            refreshChrome();
        }, PLAY_FLY);
    }

    // 灰烬层
    let ashCanvas = null, ashCtx = null, ashRaf = 0;
    const ashParts = [];

    function ensureAsh() {
        if (ashCanvas) return;
        ashCanvas = document.createElement('canvas');
        ashCanvas.className = 'ash-layer';
        view.appendChild(ashCanvas);
        ashCtx = ashCanvas.getContext('2d');
    }

    function sizeAsh() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = view.clientWidth || window.innerWidth;
        const h = view.clientHeight || window.innerHeight;
        ashCanvas.width = Math.round(w * dpr);
        ashCanvas.height = Math.round(h * dpr);
        ashCanvas.style.width = w + 'px';
        ashCanvas.style.height = h + 'px';
        ashCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnAsh(rect) {
        ensureAsh();
        sizeAsh();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        for (let i = 0; i < ASH_COUNT; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.6 + Math.random() * 2.6;
            ashParts.push({
                x: cx + (Math.random() - 0.5) * rect.width * 0.86,
                y: cy + (Math.random() - 0.5) * rect.height * 0.7,
                vx: Math.cos(a) * sp * 0.7,
                vy: Math.sin(a) * sp - 1.4 - Math.random() * 1.6,
                size: 1.3 + Math.random() * 3,
                rot: Math.random() * Math.PI,
                spin: (Math.random() - 0.5) * 0.28,
                life: 1,
                decay: 0.006 + Math.random() * 0.011
            });
        }
        if (!ashRaf) ashRaf = requestAnimationFrame(ashStep);
    }

    function ashStep() {
        ashRaf = 0;
        if (!ashCtx) return;
        const w = ashCanvas.clientWidth, h = ashCanvas.clientHeight;
        ashCtx.clearRect(0, 0, w, h);

        for (let i = ashParts.length - 1; i >= 0; i--) {
            const p = ashParts[i];
            p.vy += 0.045;          // 灰烬往下沉
            p.vx *= 0.985;
            p.x += p.vx;
            p.y += p.vy;
            p.rot += p.spin;
            p.life -= p.decay;
            if (p.life <= 0 || p.y > h + 40) { ashParts.splice(i, 1); continue; }

            ashCtx.globalAlpha = Math.max(0, p.life) * 0.9;
            ashCtx.fillStyle = '#cfc9bd';
            ashCtx.save();
            ashCtx.translate(p.x, p.y);
            ashCtx.rotate(p.rot);
            ashCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.4);
            ashCtx.restore();
        }
        ashCtx.globalAlpha = 1;

        if (ashParts.length) ashRaf = requestAnimationFrame(ashStep);
    }

    // ---------- 重新发牌 ----------
    resetBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        cards.forEach(function (c) {
            c.played = false;
            c.el.style.display = '';
            c.el.style.opacity = '';
            c.el.style.transition = '';
            c.el.classList.remove('is-play', 'is-armed', 'is-hover');
        });
        hovered = null;
        drag = null;
        layout();
        render();
        refreshChrome();
    });

    // ---------- 路由 ----------
    const glitchCanvas = document.getElementById('glitchCanvas');

    /* 钉子 + 重力：整块舞台都能被抛出去 */
    var physics = window.attachPanelPhysics ? window.attachPanelPhysics({
        panel: view,
        handle: view.querySelector('.cardstage-head'),
        inside: true,
        onOffscreen: function () { closePanel(); }
    }) : null;

    /* 标题粒子层（惰性创建） */
    let titlePT = null;
    let closing = false;
    function titleParticles() {
        if (!titlePT && window.particleTitleFor) {
            titlePT = window.particleTitleFor('.cardstage-title', { maxParticles: 1600, flight: 780, stagger: 260, mode: 'handoff' });
        }
        return titlePT;
    }

    function applyRoute() {
        const open = location.hash === '#/projects';
        const anyOverlay = open || location.hash === '#/tools' || location.hash === '#/game';
        view.classList.toggle('open', open);
        view.setAttribute('aria-hidden', open ? 'false' : 'true');
        document.body.style.overflow = anyOverlay ? 'hidden' : '';
        if (glitchCanvas) glitchCanvas.style.display = anyOverlay ? 'none' : '';
        if (open) {
            hovered = null;
            drag = null;
            layout();
            render();
            refreshChrome();
        }
        const pt = titleParticles();
        if (pt) { if (open) pt.play(); else pt.disperse(); }
        if (physics) { if (open) physics.refresh(); else physics.reset(); }
    }

    function closePanel() {
        if (location.hash !== '#/projects' || closing) return;
        closing = true;
        view.classList.add('is-closing');
        const pt = titleParticles();
        if (pt) pt.disperse();
        window.setTimeout(function () {
            history.replaceState(null, '', location.pathname + location.search);
            applyRoute();
            view.classList.remove('is-closing');
            closing = false;
        }, 320);
    }

    window.addEventListener('hashchange', applyRoute);
    document.getElementById('projClose').addEventListener('click', closePanel);
    const backdrop = document.getElementById('projBackdrop');
    if (backdrop) backdrop.addEventListener('click', closePanel);
    window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && location.hash === '#/projects') closePanel();
    });

    let resizeTimer = 0;
    window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            layout();
            render();
            if (ashCanvas) sizeAsh();
        }, 150);
    }, { passive: true });

    applyRoute();
})();
