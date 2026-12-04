/* ============================================================
   华容道（数字滑块拼图）：3/4/5 阶 / 合法打乱保证有解
   方向键或点击相邻块移动 / 计时 / 步数 / 胜负统计
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const boardEl = document.getElementById('spBoard');
    const timeEl = document.getElementById('spTime');
    const stepsEl = document.getElementById('spSteps');
    const levelSelect = document.getElementById('spLevel');
    const shuffleBtn = document.getElementById('spShuffle');
    const msgEl = document.getElementById('spMsg');

    let n = 4;                 // 阶数
    let tiles = [];            // 长度 n*n，值为 1..n*n-1，0 表示空格
    let steps = 0, seconds = 0;
    let started, over, won;
    let timer = null;
    let active = false;

    function solved() {
        const a = [];
        for (let i = 1; i < n * n; i++) a.push(i);
        a.push(0);
        return a;
    }

    function isSolved() {
        const s = solved();
        for (let i = 0; i < s.length; i++) if (s[i] !== tiles[i]) return false;
        return true;
    }

    // 空格位置
    function blankIndex() { return tiles.indexOf(0); }

    // 与空格相邻的位置索引
    function neighborsOfBlank() {
        const b = blankIndex(), bx = b % n, by = (b / n) | 0;
        const out = [];
        if (bx > 0) out.push(b - 1);
        if (bx < n - 1) out.push(b + 1);
        if (by > 0) out.push(b - n);
        if (by < n - 1) out.push(b + n);
        return out;
    }

    // 把位置 i 的块滑入空格
    function slide(i) {
        if (over) return;
        if (neighborsOfBlank().indexOf(i) < 0) return;
        const b = blankIndex();
        tiles[b] = tiles[i];
        tiles[i] = 0;
        steps++;
        stepsEl.textContent = steps;
        if (!started) { started = true; startTimer(); }
        if (isSolved()) win();
        render();
    }

    // 合法打乱：从还原态随机走足够多步，天然有解
    function shuffle(times) {
        tiles = solved();
        let lastBlank = -1;
        const count = times || n * n * 20;
        for (let k = 0; k < count; k++) {
            let opts = neighborsOfBlank().filter(function (x) { return x !== lastBlank; });
            if (!opts.length) opts = neighborsOfBlank();
            const pick = opts[(Math.random() * opts.length) | 0];
            const b = blankIndex();
            tiles[b] = tiles[pick];
            tiles[pick] = 0;
            lastBlank = b;
        }
        // 极小概率打乱后恰好还原，再打一次
        if (isSolved()) return shuffle(times);
        steps = 0; seconds = 0; started = false; over = false; won = false;
        stopTimer();
        timeEl.textContent = '0';
        stepsEl.textContent = '0';
        setMsg('');
        render();
    }

    function init() {
        n = parseInt(levelSelect.value, 10) || 4;
        shuffle();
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

    function win() {
        over = true; won = true;
        stopTimer();
        setMsg('完成！' + steps + ' 步 · ' + seconds + ' 秒 🎉');
        render();
    }

    function setMsg(t) { msgEl.textContent = t; }

    // ---------- 渲染 ----------
    function render() {
        boardEl.style.gridTemplateColumns = 'repeat(' + n + ', var(--sp-cell))';
        boardEl.dataset.n = n;
        const frag = document.createDocumentFragment();
        for (let i = 0; i < tiles.length; i++) {
            const v = tiles[i];
            const el = document.createElement('div');
            el.className = 'sp-cell' + (v === 0 ? ' blank' : '');
            el.dataset.i = i;
            if (v !== 0) {
                el.textContent = v;
                // 归位的块轻微高亮
                if (v === i + 1) el.classList.add('placed');
                if (neighborsOfBlank().indexOf(i) >= 0) el.classList.add('movable');
            }
            frag.appendChild(el);
        }
        boardEl.replaceChildren(frag);
    }

    // ---------- 交互 ----------
    boardEl.addEventListener('click', function (e) {
        const el = e.target.closest('.sp-cell');
        if (!el) return;
        slide(+el.dataset.i);
    });

    shuffleBtn.addEventListener('click', function () { shuffle(); });
    levelSelect.addEventListener('change', init);

    window.addEventListener('keydown', function (e) {
        if (!active) return;
        const keyMap = { ArrowUp: n, ArrowDown: -n, ArrowLeft: 1, ArrowRight: -1 };
        if (!(e.key in keyMap)) return;
        e.preventDefault();
        const b = blankIndex();
        // 左右移动不能跨行
        if (e.key === 'ArrowLeft' && b % n === n - 1) return;
        if (e.key === 'ArrowRight' && b % n === 0) return;
        const target = b + keyMap[e.key];
        if (target < 0 || target >= n * n) return;
        slide(target);
    });

    // ---------- 生命周期 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'slidingpuzzle';
        if (nowActive && !active) {
            if (!tiles.length) init();   // 首次进入初始化，切走再回来保留进度
        }
        if (!nowActive) stopTimer();      // 离开暂停计时
        active = nowActive;
    });
})();
