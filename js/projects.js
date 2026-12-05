/* ============================================================
   项目抽屉
   - 数据来自 js/projects.generated.js（scripts/fetch-projects.mjs 生成）
   - 入口 #/projects，支持 × / 点遮罩 / Esc 关闭
   - 与工具、游戏面板共用同一套「overlay 打开时锁滚动、关掉乱码层」约定
   ============================================================ */
(function () {
    'use strict';

    const view = document.getElementById('projView');
    const listEl = document.getElementById('projList');
    const backdrop = document.getElementById('projBackdrop');
    if (!view || !listEl) return;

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

    projects.forEach(function (pr) {
        const card = document.createElement('article');
        card.className = 'proj-card';
        const dot = LANG_COLOR[pr.lang] || '#9a9a94';
        const stars = pr.stars > 0
            ? '<span class="proj-meta-item"><i class="fas fa-star"></i> ' + pr.stars + '</span>'
            : '';
        card.innerHTML =
            '<div class="proj-head"><span class="proj-name">' + escapeHtml(pr.name) + '</span></div>' +
            '<p class="proj-desc">' + escapeHtml(pr.desc || '') + '</p>' +
            '<div class="proj-meta">' +
                '<span class="proj-meta-item"><span class="lang-dot" style="background:' + dot + '"></span>' +
                    escapeHtml(pr.lang || '') + '</span>' +
                stars +
                '<span class="proj-meta-item">更新于 ' + escapeHtml(pr.updated || '') + '</span>' +
            '</div>' +
            '<div class="proj-links">' +
                '<a class="proj-link" href="' + escapeHtml(pr.repo) + '" target="_blank" rel="noopener noreferrer">' +
                    '<i class="fab fa-github"></i> 仓库</a>' +
                (pr.demo
                    ? '<a class="proj-link" href="' + escapeHtml(pr.demo) + '" target="_blank" rel="noopener noreferrer">' +
                        '<i class="fas fa-arrow-up-right-from-square"></i> 在线预览</a>'
                    : '') +
            '</div>';
        listEl.appendChild(card);
    });

    const countEl = document.getElementById('projCount');
    if (countEl) countEl.textContent = projects.length ? projects.length + ' 个' : '';
    const tagEl = document.getElementById('projTag');
    if (tagEl && projects.length) tagEl.textContent = projects.length + ' 个';

    if (!projects.length) {
        listEl.innerHTML = '<p class="proj-empty">项目数据还没生成，跑一下 <code>npm run projects</code>。</p>';
    }

    // ---------- 路由 ----------
    const glitchCanvas = document.getElementById('glitchCanvas');

    function applyRoute() {
        const open = location.hash === '#/projects';
        const anyOverlay = open || location.hash === '#/tools' || location.hash === '#/game';
        view.classList.toggle('open', open);
        view.setAttribute('aria-hidden', open ? 'false' : 'true');
        document.body.style.overflow = anyOverlay ? 'hidden' : '';
        if (glitchCanvas) glitchCanvas.style.display = anyOverlay ? 'none' : '';
    }

    function closeDrawer() {
        if (location.hash !== '#/projects') return;
        /* replaceState 不触发 hashchange，也不会让浏览器跳回顶部 */
        history.replaceState(null, '', location.pathname + location.search);
        applyRoute();
    }

    window.addEventListener('hashchange', applyRoute);
    document.getElementById('projClose').addEventListener('click', closeDrawer);
    if (backdrop) backdrop.addEventListener('click', closeDrawer);
    window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && location.hash === '#/projects') closeDrawer();
    });

    applyRoute();
})();
