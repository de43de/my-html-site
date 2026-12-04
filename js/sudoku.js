/* ============================================================
   数独：唯一解题目 / 三难度 / 笔记模式 / 提示 / 检查 / 计时
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const boardEl = document.getElementById('suBoard');
    const padEl = document.getElementById('suPad');
    const timeEl = document.getElementById('suTime');
    const mistakesEl = document.getElementById('suMistakes');
    const levelSel = document.getElementById('suLevel');
    const noteBtn = document.getElementById('suNote');
    const eraseBtn = document.getElementById('suErase');
    const hintBtn = document.getElementById('suHint');
    const checkBtn = document.getElementById('suCheck');
    const newBtn = document.getElementById('suNew');
    const msgEl = document.getElementById('suMsg');

    const LEVELS = { easy: 40, normal: 50, hard: 58 }; // 挖空数量
    const SIZE = 9;
    let solution, fixed, values = null, notes, mistakes, seconds, timer, over, active = false;
    let noteMode = false, selected = -1;

    // ---------- 求解器 ----------
    function candidates(g, r, c) {
        const used = new Set();
        for (let i = 0; i < 9; i++) {
            used.add(g[r][i]); used.add(g[i][c]);
        }
        const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) used.add(g[br + i][bc + j]);
        const out = [];
        for (let v = 1; v <= 9; v++) if (!used.has(v)) out.push(v);
        return out;
    }

    // 求解，最多找 2 个解（用于判断唯一性）；limit=1 找到一个即停
    function solve(g, limit) {
        const grid = g.map(function (row) { return row.slice(); });
        let count = 0, first = null;
        function dfs() {
            if (count >= (limit || 2)) return;
            let br = -1, bc = -1, best = null;
            for (let r = 0; r < 9; r++) {
                for (let c = 0; c < 9; c++) {
                    if (grid[r][c]) continue;
                    const cs = candidates(grid, r, c);
                    if (!cs.length) return;
                    if (!best || cs.length < best.length) {
                        best = cs; br = r; bc = c;
                        if (cs.length === 1) break;
                    }
                }
                if (best && best.length === 1) break;
            }
            if (br === -1) {
                count++;
                if (!first) first = grid.map(function (row) { return row.slice(); });
                return;
            }
            for (let k = 0; k < best.length; k++) {
                grid[br][bc] = best[k];
                dfs();
                grid[br][bc] = 0;
                if (count >= (limit || 2)) return;
            }
        }
        dfs();
        return { count: count, grid: first };
    }

    function makeGrid() {
        // 先随机生成一个完整解
        const base = Array.from({ length: 9 }, function () { return new Array(9).fill(0); });
        function fill() {
            let br = -1, bc = -1, best = null;
            for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
                if (base[r][c]) continue;
                const cs = candidates(base, r, c);
                if (!best || cs.length < best.length) { best = cs; br = r; bc = c; }
            }
            if (br === -1) return true;
            for (let k = best.length - 1; k >= 0; k--) {
                // 洗牌
                const j = (Math.random() * (k + 1)) | 0;
                const t = best[k]; best[k] = best[j]; best[j] = t;
            }
            for (let k = 0; k < best.length; k++) {
                base[br][bc] = best[k];
                if (fill()) return true;
                base[br][bc] = 0;
            }
            return false;
        }
        fill();
        return base;
    }

    // 生成唯一解题目
    function generate(removeCount) {
        const sol = makeGrid();
        const puzzle = sol.map(function (row) { return row.slice(); });
        const cells = [];
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) cells.push([r, c]);
        // 洗牌
        for (let i = cells.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            const t = cells[i]; cells[i] = cells[j]; cells[j] = t;
        }
        let removed = 0;
        for (let i = 0; i < cells.length && removed < removeCount; i++) {
            const r = cells[i][0], c = cells[i][1];
            const backup = puzzle[r][c];
            puzzle[r][c] = 0;
            const res = solve(puzzle, 2);
            if (res.count === 1) removed++;
            else puzzle[r][c] = backup;   // 挖了会多解，放回
        }
        return { solution: sol, puzzle: puzzle };
    }

    // ---------- 状态 ----------
    function newGame() {
        const g = generate(LEVELS[levelSel.value] || LEVELS.easy);
        solution = g.solution;
        fixed = g.puzzle.map(function (row) { return row.slice(); });
        values = g.puzzle.map(function (row) { return row.slice(); });
        notes = Array.from({ length: 81 }, function () { return new Set(); });
        mistakes = 0; seconds = 0; over = false; selected = -1; noteMode = false;
        noteBtn.classList.remove('active');
        noteBtn.textContent = '✎ 笔记：关';
        stopTimer(); startTimer();
        mistakesEl.textContent = '0';
        timeEl.textContent = '0';
        setMsg('选一个格子，填入 1–9');
        render();
    }

    function startTimer() {
        stopTimer();
        timer = setInterval(function () {
            seconds++;
            if (seconds > 9999) seconds = 9999;
            timeEl.textContent = seconds;
        }, 1000);
    }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function setMsg(t) { msgEl.textContent = t; }

    function select(index) {
        selected = index;
        render();
    }

    function inputNumber(v) {
        if (over || selected < 0) { setMsg('先选一个格子'); return; }
        const r = (selected / 9) | 0, c = selected % 9;
        if (fixed[r][c]) { setMsg('这是题目给定的数字'); return; }
        if (noteMode) {
            if (values[r][c]) return;
            const s = notes[selected];
            if (s.has(v)) s.delete(v); else s.add(v);
            render();
            return;
        }
        if (values[r][c] === v) { values[r][c] = 0; notes[selected].clear(); render(); return; }
        values[r][c] = v;
        notes[selected].clear();
        // 即时判错（最多 3 次）
        if (v !== solution[r][c]) {
            mistakes++;
            mistakesEl.textContent = mistakes;
            values[r][c] = 0;
            render();
            if (mistakes >= 3) {
                over = true; stopTimer();
                setMsg('错了 3 次，游戏结束');
                return;
            }
            setMsg('这个数字不对，还剩 ' + (3 - mistakes) + ' 次机会');
            return;
        }
        render();
        checkWin();
    }

    function erase() {
        if (over || selected < 0) return;
        const r = (selected / 9) | 0, c = selected % 9;
        if (fixed[r][c]) return;
        values[r][c] = 0; notes[selected].clear(); render();
    }

    function checkWin() {
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++)
            if (values[r][c] !== solution[r][c]) return;
        over = true; stopTimer();
        setMsg('完成！用时 ' + seconds + ' 秒 · 错误 ' + mistakes + ' 次 🎉');
    }

    function hint() {
        if (over) return;
        // 找一个空格
        for (let i = 0; i < 81; i++) {
            const r = (i / 9) | 0, c = i % 9;
            if (!values[r][c]) {
                const v = solution[r][c];
                values[r][c] = v; notes[i].clear();
                selected = i;
                render();
                setMsg('提示：这里填 ' + v);
                checkWin();
                return;
            }
        }
        setMsg('已经填满了');
    }

    function checkNow() {
        if (over) return;
        setMsg(mistakes === 0 ? '目前正确，继续保持' : '已有 ' + mistakes + ' 处错误，注意');
    }

    // ---------- 渲染 ----------
    function render() {
        const frag = document.createDocumentFragment();
        const selR = selected >= 0 ? (selected / 9) | 0 : -1;
        const selC = selected >= 0 ? selected % 9 : -1;
        for (let i = 0; i < 81; i++) {
            const r = (i / 9) | 0, c = i % 9;
            const el = document.createElement('div');
            el.className = 'su-cell';
            if (c === 2 || c === 5) el.classList.add('br');
            if (r === 2 || r === 5) el.classList.add('bb');
            if (i === selected) el.classList.add('sel');
            else if ((r === selR || c === selC) || (r / 3 | 0) === (selR / 3 | 0) && (c / 3 | 0) === (selC / 3 | 0)) el.classList.add('related');
            if (fixed[r][c]) {
                el.classList.add('given');
                el.textContent = fixed[r][c];
            } else if (values[r][c]) {
                el.classList.add('user');
                el.textContent = values[r][c];
            } else if (notes[i].size) {
                const nf = document.createElement('div');
                nf.className = 'su-notes';
                for (let v = 1; v <= 9; v++) {
                    const s = document.createElement('span');
                    s.textContent = notes[i].has(v) ? v : '';
                    nf.appendChild(s);
                }
                el.appendChild(nf);
            }
            el.dataset.i = i;
            frag.appendChild(el);
        }
        boardEl.replaceChildren(frag);
    }

    // ---------- 交互 ----------
    boardEl.addEventListener('click', function (e) {
        const el = e.target.closest('.su-cell');
        if (!el) return;
        select(+el.dataset.i);
    });
    padEl.addEventListener('click', function (e) {
        const b = e.target.closest('.su-pad-btn');
        if (!b) return;
        const v = b.dataset.v;
        if (v === 'erase') erase(); else inputNumber(+v);
    });
    // 键盘数字输入
    window.addEventListener('keydown', function (e) {
        if (!active) return;
        if (e.key >= '1' && e.key <= '9') { inputNumber(+e.key); return; }
        if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { e.preventDefault(); erase(); return; }
        if (e.key === 'ArrowLeft' && selected >= 0 && selected % 9 > 0) { selected--; render(); }
        if (e.key === 'ArrowRight' && selected >= 0 && selected % 9 < 8) { selected++; render(); }
        if (e.key === 'ArrowUp' && selected >= 9) { selected -= 9; render(); }
        if (e.key === 'ArrowDown' && selected < 72) { selected += 9; render(); }
    });

    noteBtn.addEventListener('click', function () {
        noteMode = !noteMode;
        noteBtn.classList.toggle('active', noteMode);
        noteBtn.textContent = noteMode ? '✎ 笔记：开' : '✎ 笔记：关';
        setMsg(noteMode ? '笔记模式：点数字记为候选' : '普通模式：点数字直接填入');
    });
    eraseBtn.addEventListener('click', erase);
    hintBtn.addEventListener('click', hint);
    checkBtn.addEventListener('click', checkNow);
    newBtn.addEventListener('click', newGame);
    levelSel.addEventListener('change', newGame);

    // ---------- 生命周期 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'sudoku';
        if (nowActive && !active) {
            if (!values) newGame();
            else if (!over) startTimer();
        }
        if (!nowActive) stopTimer();
        active = nowActive;
    });
})();
