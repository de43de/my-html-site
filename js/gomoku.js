/* ============================================================
   五子棋：人机对战，入口 #/gomoku
   三档难度 / 悔棋 / 胜负统计 / 落子动画
   ============================================================ */
(function () {
    const canvas = document.getElementById('gomokuCanvas');
    const ctx = canvas.getContext('2d');
    const statusEl = document.getElementById('gomokuStatus');
    const scoreBlackEl = document.getElementById('scoreBlack');
    const scoreDrawEl = document.getElementById('scoreDraw');
    const scoreWhiteEl = document.getElementById('scoreWhite');
    const startBtn = document.getElementById('gomokuStart');
    const undoBtn = document.getElementById('gomokuUndo');
    const levelSelect = document.getElementById('gomokuDifficulty');

    const N = 15;                       // 15x15 棋盘
    const PAD = 26;                     // 边距
    const CELL = 30;                    // 逻辑格宽
    const SIZE = PAD * 2 + CELL * (N - 1);
    const STONE_R = CELL * 0.44;

    const EMPTY = 0, BLACK = 1, WHITE = 2;
    let board, turn, over, history, winLine;
    let score = { black: 0, white: 0, draw: 0 };
    let aiThinking = false;
    let hintTimer = null;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(SIZE * dpr);
    canvas.height = Math.round(SIZE * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    function newBoard() {
        return Array.from({ length: N }, function () { return new Uint8Array(N); });
    }

    // ---------- 胜负判定 ----------
    function checkWin(x, y, color) {
        const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
        for (let d = 0; d < dirs.length; d++) {
            const dx = dirs[d][0], dy = dirs[d][1];
            const line = [[x, y]];
            let c = 1;
            for (let s = -1; s <= 1; s += 2) {
                let cx = x + dx * s, cy = y + dy * s;
                while (cx >= 0 && cx < N && cy >= 0 && cy < N && board[cy][cx] === color) {
                    line.push([cx, cy]); c++; cx += dx * s; cy += dy * s;
                }
            }
            if (c >= 5) {
                line.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
                return line.slice(0, 5);
            }
        }
        return null;
    }

    function isBoardFull() {
        for (let y = 0; y < N; y++)
            for (let x = 0; x < N; x++)
                if (!board[y][x]) return false;
        return true;
    }

    // ---------- 棋形评估：对人类(黑)与 AI(白)各算一次威胁分数 ----------
    // 返回某个颜色在整盘上的进攻分，用于选点。
    function evaluate(color) {
        const enemy = color === BLACK ? WHITE : BLACK;
        let total = 0;
        const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                if (board[y][x] !== color) continue;
                for (let d = 0; d < dirs.length; d++) {
                    const dx = dirs[d][0], dy = dirs[d][1];
                    let count = 1, open = 0;
                    // 正向
                    let cx = x + dx, cy = y + dy;
                    while (cx >= 0 && cx < N && cy >= 0 && cy < N && board[cy][cx] === color) { count++; cx += dx; cy += dy; }
                    if (cx >= 0 && cx < N && cy >= 0 && cy < N && !board[cy][cx]) open++;
                    // 反向
                    cx = x - dx; cy = y - dy;
                    while (cx >= 0 && cx < N && cy >= 0 && cy < N && board[cy][cx] === color) { count--; cx -= dx; cy -= dy; }
                    // 只从连续段的一端统计一次
                    if (count <= 0) continue;
                    cx = x - dx; cy = y - dy;
                    if (cx >= 0 && cx < N && cy >= 0 && cy < N && !board[cy][cx]) open++;
                    if (count >= 5) { total += 10000000; continue; }
                    let s = 0;
                    if (count === 4) s = open === 2 ? 500000 : (open === 1 ? 50000 : 0);
                    else if (count === 3) s = open === 2 ? 10000 : (open === 1 ? 1000 : 0);
                    else if (count === 2) s = open === 2 ? 500 : (open === 1 ? 80 : 0);
                    else if (count === 1) s = open === 2 ? 20 : (open === 1 ? 5 : 0);
                    total += s;
                }
            }
        }
        return total;
    }

    // ---------- 候选点：已有棋子周围两格内的空点 ----------
    function candidates() {
        const set = new Set();
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                if (!board[y][x]) continue;
                for (let dy = -2; dy <= 2; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        const nx = x + dx, ny = y + dy;
                        if (nx >= 0 && nx < N && ny >= 0 && ny < N && !board[ny][nx]) {
                            set.add(ny * N + nx);
                        }
                    }
                }
            }
        }
        if (!set.size) set.add(7 * N + 7); // 空盘，下天元
        return Array.from(set);
    }

    // 若某点落子能直接成五，立刻返回（防守/进攻都靠它）
    function winningMove(color) {
        const list = candidates();
        for (let i = 0; i < list.length; i++) {
            const idx = list[i], x = idx % N, y = (idx / N) | 0;
            board[y][x] = color;
            const win = checkWin(x, y, color);
            board[y][x] = EMPTY;
            if (win) return idx;
        }
        return -1;
    }

    // ---------- AI 决策 ----------
    function aiMove() {
        const level = levelSelect.value; // easy / normal / hard
        let idx;

        // 1) 自己能成五就赢
        const win = winningMove(WHITE);
        if (win >= 0) { idx = win; }
        else {
            // 2) 必须堵住人类的活四/成五
            const block = winningMove(BLACK);
            if (block >= 0) { idx = block; }
            else if (level === 'easy') {
                const list = candidates();
                idx = list[(Math.random() * list.length) | 0];
            } else {
                // 3) 评估每个空点：落子后自身进攻力 + 对对手的封堵力
                const list = candidates();
                let best = -Infinity, bestIdx = list[0];
                // 简单裁剪：normal 取前若干候选按评估，hard 全量
                for (let i = 0; i < list.length; i++) {
                    const c = list[i], x = c % N, y = (c / N) | 0;
                    board[y][x] = WHITE;
                    const myAtk = evaluate(WHITE);
                    board[y][x] = EMPTY;
                    board[y][x] = BLACK;
                    const theirAtk = evaluate(BLACK);
                    board[y][x] = EMPTY;
                    const center = 8 - (Math.abs(x - 7) + Math.abs(y - 7)) * 0.3;
                    let s = myAtk * 1.0 + theirAtk * 0.85 + center;
                    if (level === 'hard') s += myAtk * 0.15;
                    // 加入少量随机，避免每局完全一样
                    s += Math.random() * (level === 'hard' ? 60 : 400);
                    if (s > best) { best = s; bestIdx = c; }
                }
                idx = bestIdx;
            }
        }
        place(idx % N, (idx / N) | 0, WHITE);
    }

    // ---------- 落子 ----------
    function place(x, y, color) {
        if (over || board[y][x]) return;
        board[y][x] = color;
        history.push({ x: x, y: y, color: color });
        const win = checkWin(x, y, color);
        if (win) {
            winLine = win; over = true;
            if (color === BLACK) score.black++; else score.white++;
            setStatus(color === BLACK ? '你赢了！🎉' : 'AI 赢了，再来一局？', color === BLACK ? 'win' : 'lose');
            updateScore();
        } else if (isBoardFull()) {
            over = true; score.draw++; updateScore(); setStatus('平局', 'draw');
        } else {
            turn = color === BLACK ? WHITE : BLACK;
            setStatus(turn === BLACK ? '轮到你（黑）落子' : 'AI 思考中…', turn === BLACK ? 'turn' : 'think');
            if (turn === WHITE && !over) {
                aiThinking = true;
                hintTimer = setTimeout(function () { aiThinking = false; aiMove(); }, 360);
            }
        }
        draw();
    }

    function setStatus(text, kind) {
        statusEl.textContent = text;
        statusEl.className = 'gomoku-status ' + (kind || '');
    }

    function updateScore() {
        scoreBlackEl.textContent = score.black;
        scoreDrawEl.textContent = score.draw;
        scoreWhiteEl.textContent = score.white;
    }

    // ---------- 悔棋：退回己方上一步，连同 AI 应手一起撤 ----------
    function undo() {
        if (aiThinking) return;
        // 撤掉最后两步（AI 的应手 + 玩家的一手）
        let steps = 0;
        while (history.length && steps < 2) {
            const m = history.pop();
            board[m.y][m.x] = EMPTY;
            steps++;
            if (m.color === BLACK) break;
        }
        over = false; winLine = null; turn = BLACK;
        setStatus('轮到你（黑）落子', 'turn');
        draw();
    }

    function reset() {
        board = newBoard();
        turn = BLACK; over = false; history = []; winLine = null; aiThinking = false;
        if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
        setStatus('轮到你（黑）落子', 'turn');
        draw();
    }

    // ---------- 渲染 ----------
    function draw() {
        ctx.fillStyle = '#e8c98a';
        ctx.fillRect(0, 0, SIZE, SIZE);

        // 木纹质感（细线）
        ctx.strokeStyle = 'rgba(120, 80, 30, 0.06)';
        ctx.lineWidth = 1;
        for (let i = 0; i < SIZE; i += 6) {
            ctx.beginPath(); ctx.moveTo(0, i + 0.5); ctx.lineTo(SIZE, i + 0.5); ctx.stroke();
        }

        // 网格
        ctx.strokeStyle = 'rgba(60, 40, 15, 0.75)';
        ctx.lineWidth = 1;
        for (let i = 0; i < N; i++) {
            const p = PAD + i * CELL;
            ctx.beginPath(); ctx.moveTo(PAD, p); ctx.lineTo(SIZE - PAD, p); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(p, PAD); ctx.lineTo(p, SIZE - PAD); ctx.stroke();
        }
        // 星位
        const stars = [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]];
        ctx.fillStyle = 'rgba(60, 40, 15, 0.85)';
        stars.forEach(function (s) {
            ctx.beginPath();
            ctx.arc(PAD + s[0] * CELL, PAD + s[1] * CELL, 3.2, 0, Math.PI * 2);
            ctx.fill();
        });

        // 棋子
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                if (board[y][x]) drawStone(x, y, board[y][x]);
            }
        }

        // 胜利连线
        if (winLine) {
            ctx.strokeStyle = 'rgba(255, 40, 40, 0.9)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            const a = winLine[0], b = winLine[winLine.length - 1];
            ctx.moveTo(PAD + a[0] * CELL, PAD + a[1] * CELL);
            ctx.lineTo(PAD + b[0] * CELL, PAD + b[1] * CELL);
            ctx.stroke();
        }
    }

    function drawStone(x, y, color) {
        const cx = PAD + x * CELL, cy = PAD + y * CELL;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.beginPath(); ctx.arc(cx, cy, STONE_R, 0, Math.PI * 2);
        const g = ctx.createRadialGradient(cx - STONE_R * 0.35, cy - STONE_R * 0.35, STONE_R * 0.1, cx, cy, STONE_R);
        if (color === BLACK) {
            g.addColorStop(0, '#6a6a6a'); g.addColorStop(0.5, '#252525'); g.addColorStop(1, '#050505');
        } else {
            g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#ececec'); g.addColorStop(1, '#bdbdbd');
        }
        ctx.fillStyle = g; ctx.fill();
        ctx.restore();
    }

    // ---------- 交互 ----------
    canvas.addEventListener('click', function (e) {
        if (over || aiThinking) return;
        const rect = canvas.getBoundingClientRect();
        const px = (e.clientX - rect.left) * (SIZE / rect.width);
        const py = (e.clientY - rect.top) * (SIZE / rect.height);
        const x = Math.round((px - PAD) / CELL);
        const y = Math.round((py - PAD) / CELL);
        if (x < 0 || x >= N || y < 0 || y >= N) return;
        if (board[y][x]) return;
        place(x, y, BLACK);
    });

    canvas.addEventListener('mousemove', function (e) {
        if (over || aiThinking || turn !== BLACK) { canvas.style.cursor = 'default'; return; }
        const rect = canvas.getBoundingClientRect();
        const px = (e.clientX - rect.left) * (SIZE / rect.width);
        const py = (e.clientY - rect.top) * (SIZE / rect.height);
        const x = Math.round((px - PAD) / CELL), y = Math.round((py - PAD) / CELL);
        const hover = x >= 0 && x < N && y >= 0 && y < N && !board[y][x];
        canvas.style.cursor = hover ? 'pointer' : 'default';
    });

    startBtn.addEventListener('click', reset);
    undoBtn.addEventListener('click', undo);
    levelSelect.addEventListener('change', function () {
        reset();
        setStatus('难度已切换为' + (levelSelect.value === 'easy' ? '简单' : levelSelect.value === 'hard' ? '困难' : '普通') + '，轮到你（黑）落子', 'turn');
    });

    // ---------- 生命周期：由小游戏面板的 games-panel 事件驱动 ----------
    // game.js 在打开/关闭面板、切换 tab 时都会派发该事件。
    // detail.open   面板是否打开
    // detail.visible 当前真正可见的游戏（'gomoku' 表示五子棋在前台）
    window.addEventListener('games-panel', function (e) {
        const d = e.detail || {};
        const active = d.visible === 'gomoku';
        if (active) {
            if (!board) reset();                 // 首次切到五子棋，初始化棋盘
        } else {
            aiThinking = false;                  // 离开五子棋，取消待执行的 AI
            if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
        }
    });
})();
