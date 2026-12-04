/* ============================================================
   2048：方向键 / 滑动合并方块
   4x4 / 计分 + 最佳 / 撤销 / 达成 2048 或满盘结束
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const boardEl = document.getElementById('g2048Board');
    const scoreEl = document.getElementById('g2048Score');
    const bestEl = document.getElementById('g2048Best');
    const newBtn = document.getElementById('g2048New');
    const undoBtn = document.getElementById('g2048Undo');
    const msgEl = document.getElementById('g2048Msg');

    const N = 4;
    const BEST_KEY = 'dede.2048.best';
    let grid, score, best, prev;   // prev = {grid, score} 撤销快照
    let over, won, keepGoing, active = false;

    function readBest() {
        try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
    }
    function writeBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { } }

    // ---------- 初始化 ----------
    function init() {
        removeOverlay();
        grid = Array.from({ length: N }, function () { return new Array(N).fill(0); });
        score = 0; prev = null; over = false; won = false; keepGoing = false;
        addRandom(); addRandom();
        best = readBest();
        setMsg('合并相同数字，凑出 2048');
        render();
    }

    function emptyCells() {
        const out = [];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!grid[y][x]) out.push([x, y]);
        return out;
    }
    function addRandom() {
        const cells = emptyCells();
        if (!cells.length) return;
        const p = cells[(Math.random() * cells.length) | 0];
        grid[p[1]][p[0]] = Math.random() < 0.9 ? 2 : 4;
    }

    // ---------- 核心：一行/列向左压缩合并 ----------
    function collapse(line) {
        const arr = line.filter(function (v) { return v !== 0; });
        let gained = 0;
        for (let i = 0; i < arr.length - 1; i++) {
            if (arr[i] === arr[i + 1]) {
                arr[i] *= 2;
                gained += arr[i];
                arr.splice(i + 1, 1);
            }
        }
        while (arr.length < N) arr.push(0);
        return { line: arr, gained: gained };
    }

    function move(dir) {
        if (over) return;
        const snapshot = { grid: grid.map(function (r) { return r.slice(); }), score: score };
        let gained = 0, changed = false;

        for (let i = 0; i < N; i++) {
            let line = [];
            if (dir === 'left') for (let j = 0; j < N; j++) line.push(grid[i][j]);
            if (dir === 'right') for (let j = N - 1; j >= 0; j--) line.push(grid[i][j]);
            if (dir === 'up') for (let j = 0; j < N; j++) line.push(grid[j][i]);
            if (dir === 'down') for (let j = N - 1; j >= 0; j--) line.push(grid[j][i]);

            const r = collapse(line);
            gained += r.gained;

            for (let j = 0; j < N; j++) {
                let val = r.line[j];
                let x, y;
                if (dir === 'left') { x = j; y = i; }
                if (dir === 'right') { x = N - 1 - j; y = i; }
                if (dir === 'up') { x = i; y = j; }
                if (dir === 'down') { x = i; y = N - 1 - j; }
                if (grid[y][x] !== val) changed = true;
                grid[y][x] = val;
            }
        }

        if (!changed) return;         // 没动，不加块不计分
        prev = snapshot;
        score += gained;
        if (score > best) { best = score; writeBest(best); }
        addRandom();
        render();

        if (!won && hasValue(2048)) {
            won = true;
            setMsg('凑出 2048 了！继续玩还是收手？');
            showOverlay('你赢了！', '再玩一会');
        } else if (!canMove()) {
            over = true;
            setMsg('没有可走的了，最终 ' + score + ' 分');
            showOverlay('结束', '得分 ' + score);
        }
    }

    function hasValue(v) {
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (grid[y][x] === v) return true;
        return false;
    }
    function canMove() {
        if (emptyCells().length) return true;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            if (x < N - 1 && grid[y][x] === grid[y][x + 1]) return true;
            if (y < N - 1 && grid[y][x] === grid[y + 1][x]) return true;
        }
        return false;
    }

    function showOverlay(title, sub) {
        removeOverlay();
        const ov = document.createElement('div');
        ov.className = 'g2048-overlay';
        ov.id = 'g2048Overlay';
        ov.innerHTML = '<div class="g2048-over-title">' + title + '</div>' +
            '<div class="g2048-over-sub">' + sub + '</div>' +
            '<button class="game-btn" id="g2048Continue">' + (won && !over ? '继续' : '再来一局') + '</button>';
        boardEl.parentElement.appendChild(ov);
        document.getElementById('g2048Continue').addEventListener('click', function () {
            if (won && !over) { keepGoing = true; removeOverlay(); }
            else init();
        });
    }
    function removeOverlay() {
        const ov = document.getElementById('g2048Overlay');
        if (ov) ov.remove();
    }

    function undo() {
        if (!prev) { setMsg('没有可撤销的步骤'); return; }
        grid = prev.grid.map(function (r) { return r.slice(); });
        score = prev.score;
        prev = null;
        over = false; won = false;
        removeOverlay();
        setMsg('撤销了一步');
        render();
    }

    function setMsg(t) { msgEl.textContent = t; }

    // ---------- 渲染 ----------
    const COLORS = {
        2: '#eee4da', 4: '#ede0c8', 8: '#f2b179', 16: '#f59563',
        32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72', 256: '#edcc61',
        512: '#edc850', 1024: '#edc53f', 2048: '#edc22e'
    };
    function render() {
        const frag = document.createDocumentFragment();
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                const v = grid[y][x];
                const el = document.createElement('div');
                el.className = 'g2048-cell' + (v ? ' has' : '');
                if (v) {
                    el.textContent = v;
                    el.style.background = COLORS[v] || '#3c3a32';
                    el.style.color = (v === 2 || v === 4) ? '#776e65' : '#f9f6f2';
                    if (v >= 1024) el.classList.add('big');
                }
                frag.appendChild(el);
            }
        }
        boardEl.replaceChildren(frag);
        scoreEl.textContent = score;
        bestEl.textContent = best;
    }

    // ---------- 输入 ----------
    window.addEventListener('keydown', function (e) {
        if (!active) return;
        const map = {
            ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
            a: 'left', d: 'right', w: 'up', s: 'down'
        };
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (!(key in map)) return;
        e.preventDefault();
        move(map[key]);
    });

    let touchX = 0, touchY = 0;
    boardEl.addEventListener('touchstart', function (e) {
        const t = e.touches[0];
        touchX = t.clientX; touchY = t.clientY;
    }, { passive: true });
    boardEl.addEventListener('touchend', function (e) {
        const t = e.changedTouches[0];
        const dx = t.clientX - touchX, dy = t.clientY - touchY;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
        else move(dy > 0 ? 'down' : 'up');
    }, { passive: true });

    newBtn.addEventListener('click', function () { init(); });
    undoBtn.addEventListener('click', undo);

    // ---------- 生命周期 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'game2048';
        if (nowActive && !active) {
            if (!grid) init();
        }
        active = nowActive;
    });
})();
