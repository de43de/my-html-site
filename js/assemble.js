/* ============================================================
   首屏入场：碎片 / 粒子聚合成 dede
   引擎在 js/particle-title.js，这里只负责首屏这一份实例：
   - #hero 当画布盒子，#logo 的字形当采样源
   - 打开指针推开（interactive），落定后粒子长期留在字上（stay）
   - 真字由 CSS 抹成透明，读屏照常；禁用 JS 时由 <noscript> 放回真字
   ============================================================ */
(function () {
    'use strict';

    var hero = document.getElementById('hero');
    var canvas = document.getElementById('assembleCanvas');
    var title = document.getElementById('logo');
    if (!hero || !canvas || !title || !window.createParticleTitle) return;

    /* 聚合期间不跑 hero-inner 的入场动画，避免两层淡入打架 */
    hero.classList.add('assembling');

    var pt = window.createParticleTitle({
        host: hero,
        canvas: canvas,
        label: title,
        density: 0.021,
        maxParticles: 4400,
        flight: 1050,
        stagger: 430,
        interactive: true,
        mode: 'stay',
        onSettled: function () { hero.classList.add('particles-on'); }
    });
    if (!pt) return;

    var booted = false;
    function boot() {
        if (booted) return;
        booted = true;
        pt.play();
    }

    /* 等字体就位再采样，量到的才是真字形；等不到也不能空着，1.2s 后先起动画 */
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(boot);
    }
    setTimeout(boot, 1200);
})();
