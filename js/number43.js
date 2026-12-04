/* ============================================================
   凑 43：站点专属小游戏
   给 5 个数，用 + − × ÷ 两两合并，最后凑出 43
   保证每题有解（生成时用求解器验证）
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const tilesEl = document.getElementById('n43Tiles');
    const opsEl = document.getElementById('n43Ops');
    const timeEl = document.getElementById('n43Time');
    const bestEl = document.getElementById('n43Best');
    const msgEl = document.getElementById('n43Msg');
    const newBtn = document.getElementById('n43New');
    const undoBtn = document.getElementById('n43Undo');
    const hintBtn = document.getElementById('n43Hint');
    const resetBtn = document.getElementById('n43Reset');

    const TARGET = 43;
    const COUNT = 5;          // 每题 5 个数
    const LIMIT = 43;         // 43 秒倒计时
    const BEST_KEY = 'dede43.best';

    // ---------- 分数运算 ----------
    function gcd(a, b) {
        a = Math.abs(a); b = Math.abs(b);
        while (b) { const t = a % b; a = b; b = t; }
        return a;
    }
    function frac(n, d) {
        if (d < 0) { n = -n; d = -d; }
        const g = gcd(n, d) || 1;
        return [n / g, d / g];
    }
    function add(a, b) { return frac(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); }
    function sub(a, b) { return frac(a[0] * b[1] - b[0] * a[1], a[1] * b[1]); }
    function mul(a, b) { return frac(a[0] * b[0], a[1] * b[1]); }
    function div(a, b) { return b[0] === 0 ? null : frac(a[0] * b[1], a[1] * b[0]); }

    function apply(a, b, op) {
        if (op === '+') return add(a, b);
        if (op === '-') return sub(a, b);
        if (op === '*') return mul(a, b);
        if (op === '/') return div(a, b);
        return null;
    }
    function key(v) { return v[0] + '/' + v[1]; }
    function fmt(v) { return v[1] === 1 ? String(v[0]) : v[0] + '/' + v[1]; }
    function isTarget(v) { return v[0] === TARGET && v[1] === 1; }

    // ---------- 求解器：判断当前这堆数还能不能凑出 43 ----------
    // 返回一条可走通的移动序列（每步 {i, j, op}），无解返回 null
    function solve(vals) {
        const memo = new Set();
        const path = [];
        function canon(list) {
            return list.map(key).sort().join('|');
        }
        function dfs(list) {
            const k = canon(list);
            if (memo.has(k)) return null;
            if (list.length === 1) {
                return isTarget(list[0]) ? path.slice() : null;
            }
            memo.add(k);
            for (let i = 0; i < list.length; i++) {
                for (let j = 0; j < list.length; j++) {
                    if (i === j) continue;
                    for (let oi = 0; oi < 4; oi++) {
                        const op = ['+', '-', '*', '/'][oi];
                        const r = apply(list[i], list[j], op);
                        if (!r) continue;
                        const next = list.slice();
                        // 先删大的下标，再替代另一个
                        const hi = Math.max(i, j), lo = Math.min(i, j);
                        next.splice(hi, 1);
                        next[lo] = r;
                        // 记录原始操作数顺序：apply(list[i], list[j]) 用的就是 i,j
                        // （减/除非交换，不能用 lo/hi 重排，否则提示会算反）
                        path.push({ i: i, j: j, op: op });
                        const res = dfs(next);
                        if (res) return res;
                        path.pop();
                    }
                }
            }
            return null;
        }
        return dfs(vals.slice());
    }

    // ---------- 出题：随机取数并验证有解 ----------
    function makePuzzle() {
        for (let attempt = 0; attempt < 400; attempt++) {
            const nums = [];
            for (let i = 0; i < COUNT; i++) nums.push(1 + ((Math.random() * 13) | 0));
            const vals = nums.map(function (n) { return [n, 1]; });
            if (solve(vals)) return nums;
        }
        // 兜底题库（均经求解器验证）
        const fallback = [
            [7, 8, 9, 10, 13],
            [3, 5, 8, 11, 12],
            [2, 6, 9, 10, 11],
            [4, 5, 7, 12, 13],
            [1, 6, 8, 9, 12]
        ];
        // 兜底里也挑一个真正有解的
        for (let i = 0; i < fallback.length; i++) {
            const vals = fallback[i].map(function (n) { return [n, 1]; });
            if (solve(vals)) return fallback[i].slice();
        }
        return [6, 7, 8, 9, 13];
    }

    // ---------- 状态 ----------
    let nums = [];            // 本题初始数字
    let tiles = [];           // [{id, val}]
    let selectedId = null;
    let pendingOp = null;
    let history = [];         // 快照栈
    let moves = 0;
    let seconds = 0;
    let timer = null;
    let over = false;         // 本局结束（成功/失败/超时）
    let solvedCount = 0;
    let active = false;
    let uid = 1;

    function readBest() {
        try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
    }
    function writeBest(v) {
        try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { }
    }
    function renderBest() {
        const b = readBest();
        bestEl.textContent = b ? b + 's' : '—';
    }

    // ---------- 新题 ----------
    function newPuzzle() {
        nums = makePuzzle();
        tiles = nums.map(function (n) { return { id: uid++, val: [n, 1] }; });
        selectedId = null; pendingOp = null; history = []; moves = 0; over = false;
        seconds = 0;
        timeEl.textContent = LIMIT;
        stopTimer();
        startTimer();
        setMsg('点一个数字 → 选运算符 → 再点一个数字');
        renderTiles();
        renderOps();
    }

    function restart() {
        tiles = nums.map(function (n) { return { id: uid++, val: [n, 1] }; });
        selectedId = null; pendingOp = null; history = []; moves = 0; over = false;
        seconds = 0;
        timeEl.textContent = LIMIT;
        stopTimer();
        startTimer();
        setMsg('重新开始这道题');
        renderTiles();
        renderOps();
    }

    function startTimer() {
        stopTimer();
        timer = setInterval(function () {
            seconds++;
            const left = LIMIT - seconds;
            if (left <= 0) {
                timeEl.textContent = '0';
                stopTimer();
                if (!over) setMsg('43 秒到了，继续慢慢想');
                return;
            }
            timeEl.textContent = left;
        }, 1000);
    }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

    function setMsg(t) { msgEl.textContent = t; }

    // ---------- 渲染 ----------
    function renderTiles() {
        const frag = document.createDocumentFragment();
        tiles.forEach(function (t) {
            const el = document.createElement('button');
            el.className = 'n43-tile';
            el.dataset.id = t.id;
            el.type = 'button';
            el.textContent = fmt(t.val);
            if (t.val[1] !== 1) el.classList.add('frac');
            if (t.id === selectedId) el.classList.add('sel');
            if (isTarget(t.val)) el.classList.add('hit');
            frag.appendChild(el);
        });
        tilesEl.replaceChildren(frag);
    }

    function renderOps() {
        opsEl.querySelectorAll('.n43-op').forEach(function (b) {
            b.classList.toggle('sel', b.dataset.op === pendingOp);
        });
    }

    // ---------- 交互 ----------
    tilesEl.addEventListener('click', function (e) {
        const el = e.target.closest('.n43-tile');
        if (!el) return;
        const id = +el.dataset.id;
        if (over) return;
        // 已选数字且选了运算符 → 合并
        if (selectedId !== null && pendingOp) {
            if (id === selectedId) { selectedId = null; pendingOp = null; renderTiles(); renderOps(); return; }
            merge(selectedId, id, pendingOp);
            return;
        }
        // 只选数字
        if (selectedId === id) {
            selectedId = null;
        } else {
            selectedId = id;
        }
        renderTiles();
    });

    opsEl.addEventListener('click', function (e) {
        const b = e.target.closest('.n43-op');
        if (!b || over) return;
        if (selectedId === null) { setMsg('先点一个数字，再选运算符'); return; }
        const op = b.dataset.op;
        pendingOp = (pendingOp === op) ? null : op;
        renderOps();
        if (pendingOp) setMsg('再点一个数字完成 ' + opName(pendingOp));
    });

    function opName(op) {
        return op === '*' ? '×' : op === '/' ? '÷' : op === '-' ? '−' : '+';
    }

    function pushHistory() {
        history.push({
            tiles: tiles.map(function (t) { return { id: t.id, val: t.val.slice() }; }),
            selectedId: selectedId,
            pendingOp: pendingOp
        });
        if (history.length > 50) history.shift();
    }

    function merge(idA, idB, op) {
        const ia = tiles.findIndex(function (t) { return t.id === idA; });
        const ib = tiles.findIndex(function (t) { return t.id === idB; });
        if (ia < 0 || ib < 0 || ia === ib) return;
        const r = apply(tiles[ia].val, tiles[ib].val, op);
        if (!r) { setMsg('不能除以 0'); return; }
        pushHistory();
        moves++;
        const resultId = uid++;
        const next = [];
        tiles.forEach(function (t, idx) {
            if (idx === ib) { next.push({ id: resultId, val: r }); return; }
            if (idx === ia) return;
            next.push(t);
        });
        tiles = next;
        selectedId = null; pendingOp = null;
        renderTiles(); renderOps();
        check();
    }

    function check() {
        if (tiles.length === 1) {
            if (isTarget(tiles[0].val)) {
                over = true;
                stopTimer();
                solvedCount++;
                const best = readBest();
                let extra = '';
                if (!best || seconds < best) { writeBest(seconds); extra = '（新纪录！）'; }
                renderBest();
                setMsg('凑出 43 了！' + moves + ' 步 · ' + seconds + ' 秒' + extra + ' 🎉');
                return;
            }
            over = true;
            stopTimer();
            setMsg('结果是 ' + fmt(tiles[0].val) + '，不是 43，重来或换一题');
            return;
        }
        // 还有救吗？没救就提醒
        const vals = tiles.map(function (t) { return t.val; });
        if (!solve(vals)) {
            setMsg('这条线走不通了，悔一步或重来');
        }
    }

    undoBtn.addEventListener('click', function () {
        if (!history.length) { setMsg('没有可悔的步骤'); return; }
        const s = history.pop();
        tiles = s.tiles;
        selectedId = s.selectedId;
        pendingOp = s.pendingOp;
        over = false;
        moves = Math.max(0, moves - 1);
        setMsg('悔了一步');
        renderTiles(); renderOps();
    });

    hintBtn.addEventListener('click', function () {
        if (over) { setMsg('这局结束了，重来或换一题'); return; }
        const vals = tiles.map(function (t) { return t.val; });
        const path = solve(vals);
        if (!path || !path.length) { setMsg('当前状态已经无解，悔一步试试'); return; }
        const m = path[0];
        const a = tiles[m.i], b = tiles[m.j];
        selectedId = a.id;
        pendingOp = m.op;
        renderTiles(); renderOps();
        setMsg('提示：' + fmt(a.val) + ' ' + opName(m.op) + ' ' + fmt(b.val) + ' 试试');
    });

    resetBtn.addEventListener('click', restart);
    newBtn.addEventListener('click', newPuzzle);

    // ---------- 生命周期 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'number43';
        if (nowActive && !active) {
            if (!tiles.length) newPuzzle();
            else if (!over) startTimer();   // 回到本游戏，续上倒计时
            renderBest();
        }
        if (!nowActive) stopTimer();        // 切走暂停
        active = nowActive;
    });
})();
