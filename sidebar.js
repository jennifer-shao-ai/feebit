/* 飛比特共用側邊欄：全站唯一選單來源。要增減項目只改這個檔案。 */
(function(){
  var MENU=[{"l": "總覽", "items": [{"i": "🌳", "t": "技能樹", "h": "skill-tree.html", "x": null, "soon": false}, {"i": "🎓", "t": "課程專區", "h": "courses.html", "x": null, "soon": false}]}, {"l": "營運", "items": [{"i": "📊", "t": "帳務分析", "h": "finance-dashboard.html", "x": null, "soon": false}, {"i": "📊", "t": "品牌趨勢分析", "h": "brand-trend.html", "x": null, "soon": false}, {"i": "🛍️", "t": "通路營收分析", "h": "channel-revenue.html", "x": null, "soon": false}]}, {"l": "技能樹分類", "items": [{"i": "🤖", "t": "AI 員工", "h": "skill-tree.html?cat=AI%20%E5%93%A1%E5%B7%A5", "x": null, "soon": false}, {"i": "🧠", "t": "模擬顧問", "h": "skill-tree.html?cat=%E6%A8%A1%E6%93%AC%E9%A1%A7%E5%95%8F", "x": null, "soon": false}, {"i": "💰", "t": "財務帳務", "h": "skill-tree.html?cat=%E8%B2%A1%E5%8B%99%E5%B8%B3%E5%8B%99", "x": null, "soon": false}, {"i": "📦", "t": "庫存管理", "h": "skill-tree.html?cat=%E5%BA%AB%E5%AD%98%E7%AE%A1%E7%90%86", "x": null, "soon": false}, {"i": "🛒", "t": "電商銷售", "h": "skill-tree.html?cat=%E9%9B%BB%E5%95%86%E9%8A%B7%E5%94%AE", "x": null, "soon": false}, {"i": "🧪", "t": "研發法規", "h": "skill-tree.html?cat=%E7%A0%94%E7%99%BC%E6%B3%95%E8%A6%8F", "x": null, "soon": false}, {"i": "🗂️", "t": "人事行政", "h": "skill-tree.html?cat=%E4%BA%BA%E4%BA%8B%E8%A1%8C%E6%94%BF", "x": null, "soon": false}, {"i": "✨", "t": "AI Skill", "h": "skill-tree.html?cat=AI%20Skill", "x": null, "soon": false}, {"i": "⚙️", "t": "自動化", "h": "skill-tree.html?cat=%E8%87%AA%E5%8B%95%E5%8C%96", "x": null, "soon": false}, {"i": "🖥️", "t": "系統", "h": "skill-tree.html?cat=%E7%B3%BB%E7%B5%B1", "x": null, "soon": false}, {"i": "🧳", "t": "生活", "h": "skill-tree.html?cat=%E7%94%9F%E6%B4%BB", "x": null, "soon": false}, {"i": "💡", "t": "ESUSE", "h": "skill-tree.html?cat=ESUSE", "x": null, "soon": false}]}];
  var cur=location.pathname.split('/').pop()||'index.html';
  var curCat=cur==='skill-tree.html'?(new URLSearchParams(location.search).get('cat')||''):'';
  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');}
  var h='';
  MENU.forEach(function(sec){
    h+='<div class="sidebar-section"><div class="sidebar-label">'+esc(sec.l)+'</div>';
    sec.items.forEach(function(it){
      if(!it.h){h+='<div class="nav-item soon"><span class="icon">'+it.i+'</span> '+esc(it.t)+'<span class="soon-tag">即將推出</span></div>';return;}
      var p=it.h.split('?'),f=p[0],q=p[1]||'';
      var wantCat=q?decodeURIComponent(q.replace('cat=','')):'';
      var act=(f===cur&&wantCat===curCat)?' active':'';
      h+='<a class="nav-item'+act+'" href="'+esc(it.h)+'"'+(it.x?' target="'+it.x+'"':'')+'><span class="icon">'+it.i+'</span> '+esc(it.t)+'</a>';
    });
    h+='</div>';
  });
  var me=document.currentScript;
  if(!me)return;
  me.insertAdjacentHTML('beforebegin',h);
  var logo=me.parentElement&&me.parentElement.querySelector('.sidebar-logo');
  if(logo&&!logo.dataset.home){logo.dataset.home='1';logo.style.cursor='pointer';logo.title='回儀表板首頁';logo.addEventListener('click',function(){location.href='index.html';});}
})();
