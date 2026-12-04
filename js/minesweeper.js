/* ============================================================
   扫雷：三档难度 / 首击安全 / 左键翻开 右键标旗 / 计时 / 胜负统计
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const boardEl = document.getElementById('msBoard');
    const faceBtn = document.getElementById('msFace');
    const mineCountEl = document.getElementById('msMines');
    const timeEl = document.getElementById('msTime');
    const levelSelect = document.getElementById('msLevel');
    const flagModeBtn = document.getElementById('msFlagMode');
    const msgEl = document.getElementById('msMsg');

    const LEVELS = {
        easy:   { cols: 9,  rows: 9,  mines: 10 },
        normal: { cols: 16, rows: 16, mines: 40 },
        hard:   { cols: 16, rows: 30, mines: 99 }
    };

    let cols, rows, mines, total;
    let cells = [];          // 每个格子: {mine, adj, revealed, flagged}
    let started, over, won, flags, revealedCount;
    let timer = null, seconds = 0;
    let flagMode = false;
    let active = false;      // 本游戏是否处于前台

    // ---------- 初始化 ----------
    function init() {
        const lv = LEVELS[levelSelect.value] || LEVELS.easy;
        cols = lv.cols; rows = lv.rows; mines = lv.mines; total = cols * rows;
        cells = Array.from({ length: total }, function () {
            return { mine: false, adj: 0, revealed: false, flagged: false };
        });
        started = false; over = false; won = false; flags = 0; revealedCount = 0; seconds = 0;
        stopTimer();
        timeEl.textContent = '0';
        mineCountEl.textContent = mines;
        setFace('🙂');
        setMsg('');
        setFlagMode(false);
        render();
    }

    function idx(x, y) { return y * cols + x; }

    function neighbors(x, y) {
        const list = [];
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = x + dx, ny = y + dy;
                if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) list.push(idx(nx, ny));
            }
        }
        return list;
    }

    // ---------- 首击安全：第一次点才布雷，且避开首格及其邻格 ----------
    function plantMines(safeIdx) {
        const safe = new Set([safeIdx].concat(neighbors(safeIdx % cols, (safeIdx / cols) | 0)));
        const pool = [];
        for (let i = 0; i < total; i++) if (!safe.has(i)) pool.push(i);
        // Fisher-Yates 洗牌取前 mines 个
        for (let i = pool.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
        }
        for (let i = 0; i < mines && i < pool.length; i++) cells[pool[i]].mine = true;
        // 计算邻雷数
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const c = cells[idx(x, y)];
                c.adj = neighbors(x, y).reduce(function (n, ni) { return n + (cells[ni].mine ? 1 : 0); }, 0);
            }
        }
    }

    function startTimer() {
        stopTimer();
        timer = setInterval(function () {
            seconds++;
            if (seconds > 999) seconds = 999;
            timeEl.textContent = seconds;
        }, 1000);
    }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

    // ---------- 翻开 ----------
    function reveal(i) {
        if (over) return;
        const c = cells[i];
        if (c.revealed || c.flagged) return;
        if (!started) {
            plantMines(i);
            started = true;
            startTimer();
        }
        if (c.mine) { lose(i); return; }
        floodReveal(i);
        checkWin();
    }

    // BFS 展开：空白格连带展开相邻格
    function floodReveal(start) {
        const queue = [start];
        const seen = new Set();
        while (queue.length) {
            const i = queue.shift();
            if (seen.has(i)) continue;
            seen.add(i);
            const c = cells[i];
            if (c.revealed || c.flagged || c.mine) continue;
            c.revealed = true;
            revealedCount++;
            if (c.adj === 0) {
                neighbors(i % cols, (i / cols) | 0).forEach(function (ni) {
                    if (!cells[ni].revealed && !cells[ni].flagged && !cells[ni].mine) queue.push(ni);
                });
            }
        }
        render();
    }

    // 双击数字：周围旗数 == 数字时翻开其余相邻格
    function chord(i) {
        if (over) return;
        const c = cells[i];
        if (!c.revealed || c.adj === 0) return;
        const nb = neighbors(i % cols, (i / cols) | 0);
        const flagged = nb.filter(function (ni) { return cells[ni].flagged; }).length;
        if (flagged !== c.adj) return;
        let boom = -1;
        nb.forEach(function (ni) {
            if (!cells[ni].flagged && !cells[ni].revealed) {
                if (cells[ni].mine) boom = ni;
            }
        });
        if (boom >= 0) lose(boom);
        else { nb.forEach(function (ni) { if (!cells[ni].flagged) reveal(ni); }); checkWin(); }
    }

    function toggleFlag(i) {
        if (over || cells[i].revealed) return;
        cells[i].flagged = !cells[i].flagged;
        flags += cells[i].flagged ? 1 : -1;
        mineCountEl.textContent = mines - flags;
        render();
    }

    // ---------- 胜负 ----------
    function lose(boomIdx) {
        over = true; won = false;
        stopTimer();
        cells[boomIdx].revealed = true;          // 踩中的雷
        cells.forEach(function (c, i) {
            if (c.mine && !c.flagged) c.revealed = true; // 亮出其余雷
            if (!c.mine && c.flagged) c.flagged = false; // 错旗标记
        });
        setFace('😵');
        setMsg('踩雷了，再来一局？');
        render(boomIdx);
    }

    function checkWin() {
        if (revealedCount === total - mines) {
            over = true; won = true;
            stopTimer();
            // 自动给剩余雷插旗
            cells.forEach(function (c) { if (c.mine) c.flagged = true; });
            flags = mines;
            mineCountEl.textContent = 0;
            setFace('😎');
            setMsg('排雷成功！用时 ' + seconds + ' 秒');
            render();
        }
    }

    function setFace(s) { faceBtn.textContent = s; }
    function setMsg(t) { msgEl.textContent = t; }

    // ---------- 渲染 ----------
    function render(boomIdx) {
        boardEl.style.gridTemplateColumns = 'repeat(' + cols + ', var(--ms-cell))';
        boardEl.classList.toggle('hard', cols >= 16);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < total; i++) {
            const c = cells[i];
            const el = document.createElement('div');
            el.className = 'ms-cell';
            el.dataset.i = i;
            if (c.revealed) {
                el.classList.add('revealed');
                if (c.mine) {
                    el.classList.add('mine');
                    el.textContent = '💣';
                    if (i === boomIdx) el.classList.add('boom');
                } else if (c.adj > 0) {
                    el.textContent = c.adj;
                    el.classList.add('n' + c.adj);
                }
            } else if (c.flagged) {
                el.classList.add('flagged');
                el.textContent = '🚩';
            }
            frag.appendChild(el);
        }
        boardEl.replaceChildren(frag);
    }

    // ---------- 交互（事件委托） ----------
    boardEl.addEventListener('click', function (e) {
        const el = e.target.closest('.ms-cell');
        if (!el) return;
        const i = +el.dataset.i;
        if (flagMode) toggleFlag(i);
        else reveal(i);
    });

    boardEl.addEventListener('dblclick', function (e) {
        const el = e.target.closest('.ms-cell');
        if (!el) return;
        chord(+el.dataset.i);
    });

    boardEl.addEventListener('contextmenu', function (e) {
        const el = e.target.closest('.ms-cell');
        if (!el) return;
        e.preventDefault();
        toggleFlag(+el.dataset.i);
    });

    faceBtn.addEventListener('click', init);
    levelSelect.addEventListener('change', init);
    function setFlagMode(on) {
        flagMode = on;
        flagModeBtn.classList.toggle('active', on);
        flagModeBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        flagModeBtn.textContent = on ? '🚩 标旗模式：开（点格子=插旗）' : '🚩 标旗模式：关';
    }
    flagModeBtn.addEventListener('click', function () { setFlagMode(!flagMode); });

    // ---------- 生命周期：由 game.js 的 games-panel 事件驱动 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'minesweeper';
        if (nowActive && !active) {
            if (!cells.length) init();   // 首次进入才初始化，切走再回来保留进度
        }
        if (!nowActive) stopTimer();      // 离开时暂停计时
        active = nowActive;
    });
})();
