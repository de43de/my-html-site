
(function(){
  var idx = window.WIKI_INDEX || [];
  var q = document.getElementById('q');
  var box = document.getElementById('results');
  if(!q || !box) return;
  var cur = -1;

  function render(items, term){
    if(!term){ box.className='results'; box.innerHTML=''; cur=-1; return; }
    if(!items.length){ box.className='results on'; box.innerHTML='<div class="empty">没有找到「'+term+'」</div>'; return; }
    box.className='results on';
    box.innerHTML = items.map(function(it,i){
      return '<a href="'+it.u+'" data-i="'+i+'"><span>'+it.t+'</span><span class="pg">'+it.p+'</span></a>';
    }).join('');
    cur=-1;
  }

  function search(term){
    var toks = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if(!toks.length) return [];
    var hit = [];
    idx.forEach(function(it){
      var s = (it.t+' '+it.s+' '+it.p).toLowerCase();
      if(toks.every(function(t){ return s.indexOf(t) >= 0; })) hit.push(it);
    });
    hit.sort(function(a,b){
      var ai = a.t.toLowerCase().indexOf(toks[0]), bi = b.t.toLowerCase().indexOf(toks[0]);
      if(ai >= 0 && bi < 0) return -1;
      if(bi >= 0 && ai < 0) return 1;
      return a.t.length - b.t.length;
    });
    return hit.slice(0, 12);
  }

  q.addEventListener('input', function(){ render(search(q.value), q.value); });
  q.addEventListener('focus', function(){ if(q.value) render(search(q.value), q.value); });
  q.addEventListener('keydown', function(e){
    var links = box.querySelectorAll('a');
    if(e.key === 'ArrowDown'){ e.preventDefault(); cur = Math.min(cur+1, links.length-1); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); cur = Math.max(cur-1, 0); }
    else if(e.key === 'Enter'){
      if(links.length){ e.preventDefault(); window.location.href = (links[Math.max(cur,0)]).getAttribute('href'); }
      return;
    }
    else if(e.key === 'Escape'){ box.className='results'; q.blur(); return; }
    links.forEach(function(l,i){ l.style.background = (i===cur) ? '#f4ede0' : ''; });
  });
  document.addEventListener('click', function(e){
    if(!box.contains(e.target) && e.target !== q) box.className='results';
  });
  document.addEventListener('keydown', function(e){
    if(e.key === '/' && document.activeElement !== q){ e.preventDefault(); q.focus(); }
  });

  var btn = document.querySelector('.menu-btn');
  var side = document.querySelector('.sidebar');
  if(btn && side){ btn.addEventListener('click', function(){ side.classList.toggle('open'); }); }

  // 支持 ?q=关键词 深链
  try{
    var qs = new URLSearchParams(location.search).get('q');
    if(qs){ q.value = qs; q.focus(); render(search(qs), qs); }
  }catch(e){}

  // 目录高亮
  var toc = document.querySelectorAll('.toc a');
  if(toc.length){
    var map = {};
    toc.forEach(function(a){ map[a.getAttribute('href').slice(1)] = a; });
    var obs = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.isIntersecting){
          toc.forEach(function(a){ a.classList.remove('cur'); });
          var a = map[en.target.id];
          if(a) a.classList.add('cur');
        }
      });
    }, {rootMargin:'-10% 0px -80% 0px'});
    document.querySelectorAll('article h2[id], article h3[id]').forEach(function(h){ obs.observe(h); });
  }
})();
