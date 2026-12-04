/* ============================================================
   记忆翻牌：翻开两张找配对
   3/4/5 对难度 / 计时 / 步数 / 最佳记录 / 3D 翻牌动画
   通过 game.js 的 games-panel 事件驱动生命周期
   ============================================================ */
(function () {
    const boardEl = document.getElementById('mfBoard');
    const timeEl = document.getElementById('mfTime');
    const stepsEl = document.getElementById('mfSteps');
    const bestEl = document.getElementById('mfBest');
    const matchedEl = document.getElementById('mfMatched');
    const levelSelect = document.getElementById('mfLevel');
    const newBtn = document.getElementById('mfNew');
    const msgEl = document.getElementById('mfMsg');

    const ICONS = ['🍎', '🍌', '🍇', '🍉', '🍓', '🍑', '🍍', '🥝', '🍒', '🥥'];
    const BEST_KEY = 'dede.memory.best';
    const LOCK_MS = 700;   // 两张不匹配后翻回的延时

    // 难度：卡对数（总牌数 = pairs*2）
    const LEVELS = {
        easy:   { pairs: 3, cols: 3 },   // 3 对 6 张
        normal: { pairs: 5, cols: 4 },   // 5 对 10 张
        hard:   { pairs: 8, cols: 4 }    // 8 对 16 张
    };

    let pairs, cols;
    let deck = [];              // {icon, id, flipped, matched}
    let openIds = [];           // 当前翻开待比对的两张
    let steps = 0, seconds = 0, matchedCount = 0;
    let timer = null, lockTimer = null;
    let over = false, busy = false;
    let active = false;
    let uid = 1;

    function readBest() {
        try {
            const raw = localStorage.getItem(BEST_KEY);
            return raw === null ? null : (parseInt(raw, 10) || 0); // 0 秒是合法记录
        } catch (e) { return null; }
    }
    function writeBest(v) {
        try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { }
    }
    function renderBest() {
        const b = readBest();
        bestEl.textContent = b === null ? '—' : b + 's';
    }

    // ---------- 新局 ----------
    function newGame() {
        const lv = LEVELS[levelSelect.value] || LEVELS.easy;
        pairs = lv.pairs; cols = lv.cols;
        const chosen = ICONS.slice(0, pairs);
        deck = chosen.concat(chosen).map(function (icon) {
            return { icon: icon, id: uid++, flipped: false, matched: false };
        });
        // Fisher-Yates 洗牌
        for (let i = deck.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
        }
        openIds = []; steps = 0; seconds = 0; matchedCount = 0;
        over = false; busy = false;
        stopTimer(); stopLock();
        timeEl.textContent = '0';
        stepsEl.textContent = '0';
        matchedEl.textContent = '0 / ' + pairs;
        setMsg('翻开两张，找出相同的图案');
        startTimer();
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
    function stopLock() { if (lockTimer) { clearTimeout(lockTimer); lockTimer = null; } }

    function setMsg(t) { msgEl.textContent = t; }

    // ---------- 翻牌 ----------
    function flip(id) {
        if (over || busy) return;
        const card = deck.find(function (c) { return c.id === id; });
        if (!card || card.flipped || card.matched) return;
        if (openIds.length >= 2) return;

        card.flipped = true;
        openIds.push(id);
        if (!steps || openIds.length === 1) { /* 首张，不计步 */ }
        render();

        if (openIds.length === 2) {
            steps++;
            stepsEl.textContent = steps;
            const [a, b] = openIds.map(function (cid) { return deck.find(function (c) { return c.id === cid; }); });
            if (a.icon === b.icon) {
                a.matched = true; b.matched = true;
                matchedCount++;
                matchedEl.textContent = matchedCount + ' / ' + pairs;
                openIds = [];
                setMsg('配对成功！');
                render();
                if (matchedCount === pairs) win();
            } else {
                busy = true;
                setMsg('不一样，记住位置…');
                lockTimer = setTimeout(function () {
                    a.flipped = false; b.flipped = false;
                    openIds = [];
                    busy = false;
                    render();
                    setMsg('继续找配对');
                }, LOCK_MS);
            }
        }
    }

    function win() {
        over = true;
        stopTimer();
        const best = readBest();
        let extra = '';
        if (best === null || seconds < best) { writeBest(seconds); extra = '（新纪录！）'; }
        renderBest();
        setMsg('全部配对！' + steps + ' 步 · ' + seconds + ' 秒' + extra + ' 🎉');
    }

    // ---------- 渲染 ----------
    function render() {
        boardEl.style.gridTemplateColumns = 'repeat(' + cols + ', var(--mf-cell))';
        const frag = document.createDocumentFragment();
        deck.forEach(function (c) {
            const el = document.createElement('div');
            el.className = 'mf-card';
            el.dataset.id = c.id;
            const show = c.flipped || c.matched;
            if (show) el.classList.add('flipped');
            if (c.matched) el.classList.add('matched');
            el.innerHTML =
                '<div class="mf-inner">' +
                '<div class="mf-face mf-back">?</div>' +
                '<div class="mf-face mf-front">' + c.icon + '</div>' +
                '</div>';
            frag.appendChild(el);
        });
        boardEl.replaceChildren(frag);
    }

    // ---------- 交互 ----------
    boardEl.addEventListener('click', function (e) {
        const el = e.target.closest('.mf-card');
        if (!el) return;
        flip(+el.dataset.id);
    });

    levelSelect.addEventListener('change', newGame);
    newBtn.addEventListener('click', newGame);

    // ---------- 生命周期 ----------
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const nowActive = d.visible === 'memoryflip';
        if (nowActive && !active) {
            if (!deck.length) newGame();
            else if (!over) startTimer();   // 回来续表
            renderBest();
        }
        if (!nowActive) {
            stopTimer(); stopLock();
            // 未配对但翻开的牌翻回去，避免回来时卡在两张待比对状态
            openIds.forEach(function (id) {
                const c = deck.find(function (x) { return x.id === id; });
                if (c && !c.matched) c.flipped = false;
            });
            openIds = []; busy = false;
            if (deck.length) render();
        }
        active = nowActive;
    });
})();
