/* ============================================================
   项目卡片：像杀戮尖塔的手牌那样摆开、抬起、可以拖着走
   - 数据来自 js/projects.generated.js（scripts/fetch-projects.mjs 生成）
   - 入口 #/projects；Esc / × / 点背景关闭
   - 指针：悬停抬起并推开邻居；按住可拖动，松手弹回；轻点打开仓库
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
        card.setAttribute('aria-label', pr.name + '，点击打开仓库');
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
        cards.push({ el: card, data: pr, bx: 0, by: 0, brot: 0, loaded: false });
    });

    const countEl = document.getElementById('projCount');
    if (countEl) countEl.textContent = projects.length ? projects.length + ' 个' : '';
    const tagEl = document.getElementById('projTag');
    if (tagEl && projects.length) tagEl.textContent = projects.length + ' 个';

    if (!projects.length) {
        hand.innerHTML = '<p class="pcard-empty">项目数据还没生成，跑一下 <code>npm run projects</code>。</p>';
    }

    // ---------- 布局：扇形手牌 ----------
    const N = cards.length;
    let hovered = -1;
    let drag = null;

    function layout() {
        const vw = window.innerWidth;
        const compact = vw < 760;
        const spacing = compact
            ? Math.min(96, (vw - 90) / Math.max(1, N))
            : Math.min(150, (vw - 520) / Math.max(1, N));
        const rotStep = compact ? 4 : 7.5;
        const mid = (N - 1) / 2;
        cards.forEach(function (c, i) {
            const off = i - mid;
            c.bx = off * spacing;
            c.by = Math.abs(off) * (compact ? 6 : 12);
            c.brot = off * rotStep;
        });
    }

    function render() {
        cards.forEach(function (c, i) {
            let x = c.bx, y = c.by, rot = c.brot, scale = 1, z = 10 + i;
            const isDrag = drag && drag.i === i;
            const isHover = hovered === i && !drag;

            if (hovered >= 0 && !isHover && !drag) {
                x += i < hovered ? -28 : 28;
            }
            if (isHover) {
                y -= 84;
                rot = 0;
                scale = 1.08;
                z = 120;
            }
            if (isDrag) {
                x += drag.dx;
                y += drag.dy;
                rot += drag.dx * 0.035;
                scale = 1.06;
                z = 200;
            }

            c.el.style.transform =
                'translate(-50%, -100%) translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) ' +
                'rotate(' + rot.toFixed(2) + 'deg) scale(' + scale + ')';
            c.el.style.zIndex = String(z);
            c.el.classList.toggle('is-hover', isHover);
            c.el.classList.toggle('is-drag', !!isDrag);
        });
    }

    layout();
    render();

    // ---------- 指针：悬停抬起 ----------
    cards.forEach(function (c, i) {
        c.el.addEventListener('pointerenter', function () {
            if (drag) return;
            hovered = i;
            render();
        });
        c.el.addEventListener('pointerleave', function () {
            if (drag) return;
            if (hovered === i) { hovered = -1; render(); }
        });
    });

    // ---------- 指针：按住拖动，松手弹回；轻点开仓库 ----------
    let pressed = null;

    hand.addEventListener('pointerdown', function (e) {
        const el = e.target.closest('.pcard');
        if (!el) return;
        /* 卡片内的预览按钮自己处理点击，不参与拖动 */
        if (e.target.closest('.pcard-demo')) return;

        const i = Number(el.dataset.idx);
        pressed = {
            i: i,
            el: el,
            startX: e.clientX,
            startY: e.clientY,
            t0: Date.now(),
            moved: false,
            pointerId: e.pointerId
        };
        drag = { i: i, dx: 0, dy: 0 };
        el.setPointerCapture(e.pointerId);
        e.preventDefault();
    });

    hand.addEventListener('pointermove', function (e) {
        if (!pressed || e.pointerId !== pressed.pointerId) return;
        const dx = e.clientX - pressed.startX;
        const dy = e.clientY - pressed.startY;
        if (!pressed.moved && Math.sqrt(dx * dx + dy * dy) > 6) pressed.moved = true;
        if (pressed.moved) {
            drag.dx = dx;
            drag.dy = dy;
            render();
        }
    });

    function endPress(commit) {
        if (!pressed) return;
        const p = pressed;
        pressed = null;
        drag = null;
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

    // ---------- 路由 ----------
    const glitchCanvas = document.getElementById('glitchCanvas');

    function applyRoute() {
        const open = location.hash === '#/projects';
        const anyOverlay = open || location.hash === '#/tools' || location.hash === '#/game';
        view.classList.toggle('open', open);
        view.setAttribute('aria-hidden', open ? 'false' : 'true');
        document.body.style.overflow = anyOverlay ? 'hidden' : '';
        if (glitchCanvas) glitchCanvas.style.display = anyOverlay ? 'none' : '';
        if (open) {
            hovered = -1;
            drag = null;
            layout();
            render();
        }
    }

    function closePanel() {
        if (location.hash !== '#/projects') return;
        history.replaceState(null, '', location.pathname + location.search);
        applyRoute();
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
        resizeTimer = setTimeout(function () { layout(); render(); }, 150);
    }, { passive: true });

    applyRoute();
})();
