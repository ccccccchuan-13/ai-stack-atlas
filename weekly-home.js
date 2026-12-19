(() => {
  const issues=window.ATLAS_WEEKLY_ISSUES||[];
  const latest=issues[0];
  if(!latest)return;
  const stocks=issue=>(issue.companies||[]).map(id=>{const c=profile(id);return c?`<a class="weekly-stock" href="${pathFor(id,'overview')}">${mono(c)}<span>${h(c.ticker)}</span></a>`:'';}).join('');
  function card(issue,featured=false){return `<article class="weekly-issue ${featured?'weekly-featured':'panel'}"><div class="weekly-copy"><p class="kicker">INVESTMENT WEEKLY</p><h2>${featured?'投資週報':h(issue.date+' 投資週報')}</h2><h3>${h(issue.title)}</h3><p>${h(issue.description)}</p><p class="weekly-meta">發布 ${h(issue.date)}　報告 ${h(issue.reportDate||'依原文')}　資料截至 ${h(issue.dataDate||'依原文')}</p><div class="weekly-stocks">${stocks(issue)}</div><div class="weekly-actions"><a class="button" href="${h(issue.url)}">閱讀本期週報 →</a><a class="button ghost" href="${h(issue.download)}" download>下載 Word 原檔</a>${featured?'<a class="weekly-archive-link" href="#weekly">歷史週報 →</a>':''}</div></div><div class="weekly-summary"><span class="weekly-tag">${h(issue.date)}</span><strong>${issue.companies.length}</strong><span>家公司，本期研究</span><p>財務與研發<br>資本支出與現金流<br>估值、風險與追蹤事項</p><small>報告數字與模型假設依原文，並非即時行情。</small></div></article>`;}
  const money = n => n.toLocaleString('en-US', {maximumFractionDigits:2});
  const gap = row => (row.close - row.high) / row.close * 100;
  const position = row => row.close > row.high ? '高於區間' : row.close < row.low ? '低於區間' : '區間內';
  const side = row => row.reference ? '僅供參考' : gap(row)>0 ? '需跌 '+gap(row).toFixed(1)+'%' : position(row);
  let selected = 0;
  let sortMode = 'rank';

  const bar=document.querySelector('.app-topbar');
  bar.insertAdjacentHTML('afterbegin',`
    <a class="atlas-logo" href="#" aria-label="Atlas 研究首頁"><i aria-hidden="true"></i>Atlas</a>
    <nav class="atlas-nav" aria-label="常用功能">
      <a href="#" data-app-nav="home">研究首頁</a>
      <a href="#explore/all" data-app-nav="explore">公司資料庫</a>
      <a href="#watchlist" data-app-nav="watchlist">我的觀察</a>
      <a href="#weekly" data-app-nav="weekly">歷史週報</a>
    </nav>`);
  bar.append(document.querySelector('#menu-toggle'));
  const narrowScreen=matchMedia('(max-width: 760px)');
  const queryBox=bar.querySelector('#global-query');
  function searchLabel(){
    queryBox.placeholder=narrowScreen.matches?'搜尋公司':'搜尋公司、代號或業務…';
  }
  searchLabel();
  narrowScreen.addEventListener('change',searchLabel);
  const dismissMenu=()=>document.querySelector('#sidebar-shade').click();
  document.querySelector('#app-sidebar').addEventListener('click',e=>{if(e.target.closest('a'))dismissMenu()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&document.querySelector('#app-sidebar.open')){
      dismissMenu();
      document.querySelector('#menu-toggle').focus();
    }
  });

  function revenuePlot(row) {
    const series=(earnings[row.id]||[]).filter(q=>Number.isFinite(q.now?.revenue)&&q.ended<=latest.date)
      .map(q=>({period:q.period.replace('FY20','FY'), revenue:q.now.revenue}));
    if(row.extraQuarter&&!series.some(q=>q.period===row.extraQuarter.period))series.push(row.extraQuarter);
    if(series.length<2)return '';
    const last=series.at(-1);
    const high=Math.max(...series.map(q=>q.revenue))*1.12;
    const low=Math.min(...series.map(q=>q.revenue))*0.84;
    const points=series.map((q,i)=>({
      x:4+92*i/(series.length-1), y:100*(high-q.revenue)/(high-low), period:q.period, value:(q.revenue/1000).toFixed(2)
    }));
    const line=points.map(p=>p.x+','+p.y).join(' ');
    return `<figure class="rev-chart">
      <figcaption><span>季度營收 <small>十億美元</small></span>
      <span class="rev-stats"><b>${(last.revenue/1000).toFixed(2)}</b> ${row.yoy?`<em>年增 ${h(row.yoy)}</em>`:''}</span></figcaption>
      <div class="rev-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="fill-revenue" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
      <polygon points="4,100 ${line} 96,100" fill="url(#fill-revenue)"/>
      <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
      ${points.map(p=>`<span class="rev-dot" tabindex="0" role="img" aria-label="${h(p.period)} 營收 ${p.value} 十億美元" style="left:${p.x}%;top:${p.y}%"><span>${h(p.period)} · ${p.value}</span></span>`).join('')}
      </div><div class="rev-axis">${points.map(p=>`<span>${h(p.period.replace('2026','26').replace('FY',''))}</span>`).join('')}</div>
    </figure>`;
  }

  function rowMarkup(row,index){
    const company=profile(row.id);
    return `<button type="button" class="pick-line" data-pick="${index}" aria-pressed="${index===selected}" aria-controls="pick-detail">
      <span class="pick-company">${company?mono(company):''}<span><strong>${h(row.symbol)}</strong><small>${h(row.name)}</small></span></span>
      <span class="pick-price">${row.close.toFixed(2)}</span>
      <span class="pick-band">${money(row.low)} – ${money(row.high)}<small>${side(row)}</small></span>
      <span class="pick-status">${h(row.action)}</span>
      <span class="pick-chevron" aria-hidden="true">›</span>
    </button>`;
  }

  function detail(row){
    return `<div class="pick-header"><h2>${h(row.name)} <small>${h(row.symbol)}</small></h2>
      ${profile(row.id)?workspaceButton('saved',row.id):''}</div>
      ${revenuePlot(row)}
      <div class="pick-note"><h3>${h(row.reasonTitle)}<small>${h(row.action)}</small></h3><p>${h(row.reason)}</p></div>
      <div class="pick-links"><a href="#brief/${h(row.id)}">深入研究 ${h(row.symbol)} ${icon('arrow')}</a>
      <a href="${h(latest.url)}#${h(latest.reviewAnchor)}">估值修訂 ↗</a></div>`;
  }

  function briefing(row){
    const maxPrice=Math.max(...row.models.map(model=>model.value),row.close);
    const metric=(label,value)=>`<div><span>${h(label)}</span><strong>${h(String(value))}</strong></div>`;
    const buyGap=Math.max(0,gap(row));
    const flow=row.cash==='—'?'未揭露':row.cash;
    const minPrice=Math.min(row.low,row.close,row.fair);
    const span=Math.max(row.high,row.close,row.fair)-minPrice||1;
    const scale=value=>3+94*(value-minPrice)/span;
    screen.innerHTML=`<article class="page brief">
      <div class="brief-back"><a href="#">← 本期選股</a>
        <select id="brief-stock" aria-label="切換研究公司">${latest.picks.map(p=>`<option value="${h(p.id)}" ${p.id===row.id?'selected':''}>${h(p.symbol)} · ${h(p.name)}</option>`).join('')}</select>
      </div>
      <div class="brief-head">${mono(profile(row.id))}<div><h1 tabindex="-1">${h(row.name)} <small>${h(row.symbol)}</small></h1>
      <p>${h(latest.dataDate)} · ${h(row.currency)} · 週報快照</p></div>${workspaceButton('saved',row.id)}</div>
      <section class="brief-prices">
        ${metric('收盤價',row.close.toFixed(2))}${metric('加權合理價',row.fair)}
        ${metric(row.reference?'僅供參考的區間':'進場區間',row.low+' – '+row.high)}
        ${metric(row.reference?'研究結論':'回到上緣所需跌幅',row.reference?row.action:buyGap.toFixed(1)+'%')}
        <div class="range-summary">
          <div class="range-axis" aria-hidden="true">
            <span style="left:${scale(row.low)}%;width:${scale(row.high)-scale(row.low)}%"></span>
            <i style="left:${scale(row.fair)}%"></i><b style="left:${scale(row.close)}%"></b>
          </div>
          <div class="range-key"><span>${row.reference?'參考區間':'進場區間'}</span><span>合理價</span><span>收盤價</span></div>
        </div>
      </section>
      <div class="brief-layout">
        <section class="brief-block"><div class="brief-top"><h2>財務趨勢</h2><span>${h(row.quarter)}</span></div>
          ${revenuePlot(row)}
          <div class="brief-finance">${metric('毛利率',row.gross)}${metric('營業利益率',row.operating)}${metric('研發占營收',row.rd)}${metric('自由現金流（十億美元）',flow)}</div>
          <p class="brief-caption">營收依公司資料庫的財季排列${row.extraQuarter?'，最新一季取自週報':''}。財務比率與現金流依本期週報口徑。${row.id==='spcx'?'本期營業利益率採週報數字，與公司庫損益口徑有差異。':''}</p>
          <div class="brief-source"><a href="${h(latest.url)}#${h(row.financialSource)}">本期財報原表 ↗</a><a href="${pathFor(row.id,'earnings')}">公司歷季財報 →</a></div>
        </section>
        <section class="brief-block"><div class="brief-top"><h2>估值模型比較</h2><span>每股美元</span></div>
          <div class="model-labels"><span>估值方法與權重</span><span>收盤 ${row.close.toFixed(2)}</span></div>
          <div class="model-set" style="--close:${row.close/maxPrice*100}%">
          ${row.models.map(model=>`<div class="model-line">
            <div><span>${h(model.name.split('（')[0])}</span><small>${model.weight}%</small><b>$${model.value}</b></div>
            <div class="model-track"><div style="width:${model.value/maxPrice*100}%"></div></div></div>`).join('')}</div>
          <p class="brief-caption">直線標記當期收盤價。DCF 已扣除股權薪酬。${row.id==='avgo'?'依表中金額與權重重算為 313.35 美元。週報列 314 美元，差異待原始模型核對。':'加權合理價依週報列值顯示。'}</p>
          <div class="brief-source"><a href="${h(latest.url)}#section-180">估值模型原表 ↗</a><a href="${h(latest.url)}#${h(latest.bandAnchor)}">進場價算法 ↗</a></div>
        </section>
      </div>
      <section class="brief-block brief-watch"><div class="brief-top"><h2>為什麼等？</h2><a href="${h(latest.url)}#${h(row.source)}">公司分析 ↗</a></div>
        <p>${h(row.reason)}</p>
        <div class="brief-finance">${metric('2028 年營收成長假設',row.growth)}${metric('收盤價隱含成長',row.implied)}${metric('折現率',row.discount)}${metric('終值占比',row.terminal)}</div>
        <h3>重新評估的條件</h3><p>${h(row.trigger)}</p>
        <p class="brief-caption">週報列出的下一個檢查點 · ${h(row.checkpoint)}</p>
      </section>
      <div class="brief-source"><a href="#">← 本期選股</a><a href="${h(latest.url)}">閱讀週報全文 ↗</a></div>
    </article>`;
    screen.querySelector('#brief-stock').onchange=e=>{location.hash='brief/'+e.target.value};
    syncChrome();
    document.title=row.name+' 個股研究｜Atlas';
    screen.querySelector('h1').focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }

  function drawPicks() {
    const list=screen.querySelector('#pick-list');
    const panel=screen.querySelector('#pick-detail');
    if(list.contains(panel)) screen.querySelector('.pick-grid').append(panel);
    const rows=latest.picks.map((row,index)=>({row,index}));
    if(sortMode==='symbol') rows.sort((a,b)=>a.row.symbol.localeCompare(b.row.symbol));
    if(sortMode==='gap') rows.sort((a,b)=>Number(a.row.reference)-Number(b.row.reference)||gap(a.row)-gap(b.row));
    list.innerHTML = rows.map(({row,index})=>rowMarkup(row,index)).join('');
    showPick(selected);
  }

  function showPick(index) {
    selected=index;
    const panel=screen.querySelector('#pick-detail');
    const rows=screen.querySelectorAll('[data-pick]');
    rows.forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.pick)===index)));
    panel.innerHTML=detail(latest.picks[index]);
    const active=screen.querySelector('[data-pick][aria-pressed="true"]');
    if (matchMedia('(max-width: 760px)').matches) active.after(panel);
    else screen.querySelector('.pick-grid').append(panel);
  }

  function showIssue(intro){
    const allAbove=latest.picks.every(row=>row.close>row.high);
    intro.outerHTML=`<section class="picks" aria-label="本期選股">
      <div class="pick-intro"><div><p class="kicker">投資週報　·　${h(latest.date.replaceAll('-','.'))}</p>
      <h1 tabindex="-1">本期選股</h1>
      <p class="pick-date">${h(latest.dataDate)}　·　歷史快照</p></div>
      <div class="pick-actions"><a href="#weekly">歷史週報</a>
      <a class="button" href="${h(latest.url)}">閱讀週報 ${icon('arrow')}</a></div></div>
      <div class="pick-grid">
      <div class="pick-left"><div class="pick-top">
      <h2>${allAbove?latest.picks.length+' 檔均高於進場區間':'進場條件追蹤'}</h2>
      <select id="pick-sort" aria-label="選股排序"><option value="rank">研究優先序</option><option value="gap" ${sortMode==='gap'?'selected':''}>最接近進場價</option><option value="symbol" ${sortMode==='symbol'?'selected':''}>股票代號</option></select></div>
      <div class="pick-columns"><span>公司</span><span>收盤價 <small>USD</small></span><span>進場區間</span><span>研究結論</span></div>
      <div id="pick-list"></div>
      <div class="pick-foot"><span>需跌幅度＝（收盤價 − 區間上緣）÷ 收盤價</span><a href="${h(latest.url)}#${h(latest.bandAnchor||'')}">區間算法 ↗</a></div></div>
      <div id="pick-detail" aria-live="polite" aria-atomic="true"></div></div>
      <div class="pick-other"><h2>產業研究</h2><a href="#explore/all">瀏覽所有公司 →</a></div></section>`;
    drawPicks();
    screen.querySelector('#pick-sort').onchange=e=>{sortMode=e.target.value;drawPicks()};
    screen.querySelector('#pick-list').onclick=e=>{
      const button=e.target.closest('[data-pick]');
      if(!button)return;
      showPick(Number(button.dataset.pick));
      if(matchMedia('(max-width: 760px)').matches) button.scrollIntoView({block:'start'});
    };
  }
  matchMedia('(max-width: 760px)').addEventListener('change',()=>{
    if(screen.querySelector('#pick-list'))showPick(selected);
  });
  const oldHome=home;
  home=function(){
    oldHome();
    const intro=screen.querySelector('.dashboard-intro');
    if(!intro)return;
    if(latest.picks?.length) showIssue(intro);
    else intro.insertAdjacentHTML('afterend','<section class="weekly-home" aria-label="投資週報">'+card(latest,true)+'</section>');
  };
  function archive(){screen.innerHTML=`<article class="page"><p class="kicker">INVESTMENT WEEKLY ARCHIVE</p><h1 class="page-title">投資週報</h1><p class="page-lead">每期保留獨立連結、資料基準日與原始報告，方便回看不同時點的研究判斷。</p><p><a href="#home">← 回首頁</a>　共 ${issues.length} 期</p><div class="weekly-archive">${issues.map(issue=>card(issue)).join('')}</div></article>`;document.title='投資週報｜AI Stack Atlas';}
  const previousRoute=route;
  route=function(initial=false){const [view,id]=currentRoute();
    if(view==='brief'){
      const index=latest.picks?.findIndex(row=>row.id===id);
      if(index>=0){
        selected=index;
        briefing(latest.picks[index]);
        return;
      }
    }
    if(view==='weekly'){archive();syncChrome();document.querySelector('#top-context').textContent='歷史週報';window.scrollTo(0,0);return;}return previousRoute(initial);};
  const style=document.createElement('style');style.textContent=`:root,[data-theme=light]{
 --paper:#f6f7f9;--ink:#141820;--deep:#171b22;--muted:#626b7b;--line:#e5e8ee;
 --accent:#285bea;--lime:#eff4ff;--card:#fff;--soft:#f1f3f6;--green:#097858;
 font-family:-apple-system,BlinkMacSystemFont,"Inter","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif
}
[data-theme=dark]{--soft:#263448;--green:#5de3b6;--lime:#203354}
body{letter-spacing:0}
.shell{max-width:1264px;margin:auto;padding-inline:36px}
.sidebar{display:none;z-index:72;width:254px;padding:22px 16px;box-shadow:0 0 45px #15264916}
.sidebar.open{display:flex}
.sidebar-shade.open{display:block;position:fixed;inset:0;z-index:71;background:#10192b42;backdrop-filter:blur(4px);border:0}
.app-topbar{margin:0;padding:0 max(36px,calc((100vw - 1192px)/2));height:72px;gap:14px;background:color-mix(in srgb,var(--card) 93%,transparent);backdrop-filter:blur(22px)}
.app-topbar .top-context,.app-topbar .top-date{display:none}
.atlas-logo,.atlas-nav,.atlas-nav a,.menu-toggle,.theme-toggle,.pick-company,.pick-links a,.pick-actions,.brief-head{display:flex;align-items:center}
.atlas-logo{gap:11px;text-decoration:none;font-size:26px;letter-spacing:-1.2px;font-weight:740;line-height:1}
.atlas-logo i{display:inline-block;position:relative;width:32px;height:30px;clip-path:polygon(50% 0,100% 97%,72% 97%,50% 52%,29% 97%,0 97%);background:linear-gradient(119deg,#86aeff 10%,#3d77ff 47%,#204eda 47.5%,#1b47cc)}
.atlas-nav{gap:29px;height:100%;margin-left:32px}
.atlas-nav a{height:100%;font-size:14px;font-weight:520;color:var(--muted);text-decoration:none;white-space:nowrap;position:relative}
.atlas-nav a:hover,.atlas-nav a.current{color:var(--ink)}
.atlas-nav a.current:after{content:"";position:absolute;inset:auto 0 0;height:2px;background:var(--ink)}
.global-search{width:min(23vw,272px)}
.global-search-box{height:38px;border-radius:20px;border:1px solid transparent;background:var(--soft);padding-inline:14px}
.global-search input{font-size:13px}
.theme-toggle,.menu-toggle{width:36px;height:36px;flex:none;justify-content:center;border:none;border-radius:50%;cursor:pointer;background:none;font-size:20px;color:var(--ink)}
.theme-toggle:hover,.menu-toggle:hover{background:var(--soft)}
.page:has(.picks),.page.brief{padding:46px 0 60px}
.picks,.brief{font-variant-numeric:tabular-nums}
.picks a,.brief a{text-decoration:none;font-weight:550;font-size:13px}
.picks a:hover,.brief a:hover{text-decoration:underline}
.pick-intro,.pick-actions,.pick-grid,.pick-top,.pick-foot,.pick-other,.pick-header,.pick-links,.rev-chart figcaption,.rev-axis,.pick-note h3,.brief-back,.brief-top,.brief-source,.model-labels{display:flex;align-items:center;justify-content:space-between;gap:15px}
.pick-intro{align-items:flex-end;margin:0 0 26px}
.pick-intro>div:first-child{display:grid;grid-template-columns:auto 1fr;align-items:baseline;column-gap:22px}
.picks .kicker{grid-column:1/-1;color:var(--accent);font-weight:650;letter-spacing:.045em;font-size:12px;margin:0 0 6px}
.picks h1,.brief h1{font-size:clamp(31px,3.1vw,42px);letter-spacing:-.04em;line-height:1.25;margin:0;font-weight:730}
.pick-date{font-size:13px;margin:0;color:var(--muted)}
.pick-actions{gap:22px}
.pick-actions a{font-size:14px}
.pick-actions .button{padding:11px 19px;gap:12px;background:var(--ink);color:var(--card);border:0;border-radius:26px}
.pick-grid{display:grid;grid-template-columns:minmax(0,1.53fr) minmax(0,1fr);align-items:stretch;gap:22px}
.pick-left,#pick-detail,.brief-block,.brief-prices{border-radius:23px;min-width:0;background:var(--card);box-shadow:0 3px 14px #111c3604,0 1px 2px #111c3605;border:1px solid color-mix(in srgb,var(--line) 75%,transparent)}
.pick-left{overflow:hidden;display:flex;flex-direction:column}
.pick-top{padding:24px 28px 19px}
.picks h2,.brief h2{margin:0;font-size:21px;font-weight:675;letter-spacing:-.035em;line-height:1.4}
.pick-top h2{font-size:18px}
.pick-top select,.brief-back select{min-width:0;background:var(--paper);font-size:12px;font-weight:520;cursor:pointer;padding:8px 10px;border:0;border-radius:9px;color:var(--ink)}
.pick-line,.pick-columns{border:0;display:grid;grid-template-columns:1.38fr .93fr 1.12fr .84fr 12px;gap:10px;padding:0 28px;align-items:center;text-align:left;width:100%}
.pick-columns{font-size:12px;color:var(--muted);padding-block:9px 14px}
.pick-columns small{font-size:10px}
.pick-line{min-height:87px;cursor:pointer;background:transparent;color:var(--ink);line-height:1.48;font-size:16px;font-weight:585;letter-spacing:-.012em;border-top:1px solid var(--line)}
.pick-line:hover{background:var(--paper)}
.pick-line[aria-pressed=true]{background:var(--lime)}
.pick-line:focus-visible{outline-offset:-4px}
.pick-company{gap:13px}
.pick-company strong{font-size:16px;letter-spacing:0;font-weight:690}
.pick-company .brand-mark,.brief-head .brand-mark{width:42px;height:42px;min-width:42px;background:white;display:grid;place-items:center;border:1px solid #e5e8ee;border-radius:50%;box-shadow:none}
.pick-company img,.brief-head img{width:27px;height:27px;object-fit:contain}
.pick-line small{display:block;color:var(--muted);font-weight:440;font-size:12px;margin-top:2px}
.pick-status{font-size:13px;font-weight:500}
.pick-chevron{font-size:21px;font-weight:400;color:var(--muted)}
.pick-line[aria-pressed=true] .pick-chevron,.pick-line[aria-pressed=true] strong,.pick-foot a,.pick-other a,.brief-source a,.brief-top a{color:var(--accent)}
.pick-foot{font-size:12px;color:var(--muted);margin-top:auto;border-top:1px solid var(--line);padding:17px 28px;gap:4px}
.pick-foot a{font-size:12px;white-space:nowrap}
#pick-detail{padding:25px 28px;display:flex;flex-direction:column}
.pick-header h2{font-size:24px}
.pick-header h2 small,.brief-head h1 small{font-size:13px;letter-spacing:0;font-weight:510;color:var(--muted);margin-left:5px}
.picks .save-button,.brief .save-button{font-size:12px;padding:7px 13px;min-height:32px;font-weight:520;white-space:nowrap;border-radius:19px}
.picks .save-button[aria-pressed=true],.brief .save-button[aria-pressed=true]{background:var(--lime);color:var(--accent)}
.rev-chart{margin:21px 0 0;padding:0}
.rev-chart figcaption{font-size:14px;font-weight:550;gap:5px}
.rev-chart figcaption small{font-size:11px;font-weight:440;color:var(--muted);margin-left:5px}
.rev-stats{display:flex;align-items:center;gap:10px}
.rev-stats b{font-size:18px;letter-spacing:-.03em}
.rev-stats em{color:var(--green);font-style:normal;font-size:12px;font-weight:610}
.rev-plot{height:124px;margin:15px 0 5px;position:relative;color:var(--accent);background:repeating-linear-gradient(to top,var(--line) 0 1px,transparent 1px 33.33%)}
.rev-plot svg{width:100%;height:100%;display:block}
.rev-dot{display:grid;place-items:center;position:absolute;transform:translate(-50%,-50%);width:26px;height:30px;cursor:crosshair}
.rev-dot:before{content:"";display:block;border:2px solid currentColor;background:var(--card);width:6px;height:6px;border-radius:50%}
.rev-dot:last-child:before,.rev-dot:hover:before,.rev-dot:focus:before{background:currentColor;box-shadow:0 0 0 5px #447bfe25}
.rev-dot span{position:absolute;bottom:100%;background:var(--ink);color:var(--card);border-radius:7px;font-size:12px;padding:5px 9px;white-space:nowrap;visibility:hidden}
.rev-dot:focus span,.rev-dot:hover span{visibility:visible}
.rev-dot:first-of-type span{left:0}
.rev-dot:last-child span{right:0}
.rev-axis{color:var(--muted);font-size:11px;gap:0}
.pick-note{border-top:1px solid var(--line);margin:19px 0 20px;padding-top:17px}
.pick-note h3{font-size:15px;margin:0 0 6px;letter-spacing:0}
.pick-note h3 small{font-weight:550;font-size:12px;color:var(--accent)}
.pick-note p,.brief p{font-size:14px;line-height:1.75;margin:0;color:color-mix(in srgb,var(--ink) 60%,var(--muted))}
.pick-links{margin-top:auto;gap:12px}
.pick-links a{justify-content:center;white-space:nowrap;min-height:42px;gap:12px}
.pick-links a:first-child{flex:1;background:var(--accent);color:var(--card);border-radius:22px;font-size:14px;font-weight:590}
.pick-links a:first-child:hover,.pick-actions .button:hover{text-decoration:none;filter:brightness(1.14)}
.pick-links a+a{padding-inline:10px;color:var(--muted)}
.pick-other{margin:42px 0 18px}
.dashboard-categories .sector-tile{background:var(--card);border-radius:19px;border:1px solid var(--line);padding:22px}
.sector-tile .sector-icon{border-radius:14px}
.dashboard-categories .sector-tile:hover{transform:translateY(-2px);box-shadow:0 5px 18px #1328440a}
.brief-back{margin-bottom:26px;color:var(--muted)}
.brief-head{gap:18px;margin-bottom:25px}
.brief-head .brand-mark{width:65px;height:65px}
.brief-head img{width:40px;height:40px}
.brief-head .save-button{margin-left:auto}
.brief-head p,.brief .brief-caption{font-size:12px;margin-top:8px;color:var(--muted)}
.brief-prices,.brief-finance{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}
.brief-prices{padding:25px 32px}
.brief-prices span,.brief-finance span,.model-labels,.brief-top>span,.model-line small{font-size:13px;color:var(--muted)}
.brief-prices strong,.brief-finance strong{display:block;font-size:28px;font-weight:620;letter-spacing:-.035em}
.brief-prices div:nth-child(3) strong{color:var(--accent)}
.brief-layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;margin:22px 0}
.brief-block{padding:28px;display:flex;flex-direction:column}
.brief-block .rev-plot{height:155px}
.brief-finance{margin:22px 0 8px}
.brief-layout .brief-finance{grid-template-columns:1fr 1.25fr;border-top:1px solid var(--line);padding-top:15px}
.brief-finance strong{font-size:21px}
.brief-source{padding-top:20px;margin-top:auto}
.model-labels{margin:22px 0 18px;font-size:12px}
.model-labels span:last-child:before{content:"";display:inline-block;background:var(--ink);width:2px;height:11px;margin-right:7px}
.model-line{margin-bottom:22px}
.model-line>div:first-child{display:flex;gap:12px;align-items:center;font-weight:540}
.model-line b{margin-left:auto}
.model-track{background:var(--soft);height:9px;margin-top:9px;position:relative;border-radius:5px}
.model-track>div{height:100%;background:var(--accent);border-radius:5px}
.model-track:after{content:"";position:absolute;left:var(--close);top:-4px;height:17px;width:2px;background:var(--ink)}
.brief-watch .brief-top{margin-bottom:10px}
.brief-watch h3{margin:14px 0 4px;font-size:16px}
@media(max-width:1120px){
 .atlas-nav{gap:20px;margin-left:10px}
 .pick-line,.pick-columns{padding-inline:17px;gap:6px;font-size:14px}
 .pick-columns{font-size:12px}
 .pick-company{gap:9px}
 .pick-company .brand-mark{min-width:33px;height:33px;width:33px}
 .pick-company img{width:23px;height:23px}
 .pick-top,.pick-foot,#pick-detail{padding-inline:20px}
 .pick-grid{gap:16px;grid-template-columns:minmax(0,1.45fr) minmax(320px,1fr)}
 .app-topbar,.shell{padding-inline:24px}
 .rev-chart figcaption small{margin-left:1px}
}
@media(max-width:920px){
 .atlas-nav{display:none}
 .global-search{width:min(45vw,300px)}
 .pick-company .brand-mark,.pick-status,.pick-columns span:nth-child(4){display:none}
 .pick-line,.pick-columns{grid-template-columns:1fr .85fr 1.12fr 10px}
 .pick-top h2{font-size:15px}
 .pick-top{gap:6px}
 .brief-block{padding:20px}
 .pick-header h2{font-size:20px}
 .pick-intro>div:first-child{display:block}
 .pick-date{margin-top:7px;font-size:12px}
}
@media(max-width:760px){
 .app-topbar,.shell{padding-inline:17px}
 .app-topbar{height:62px;gap:7px}
 .atlas-logo{font-size:21px;gap:7px;letter-spacing:-.8px}
 .atlas-logo i{width:25px;height:23px}
 .menu-toggle,.theme-toggle{width:31px;height:35px}
 .global-search{min-width:0;width:min(39vw,260px)}
 .global-search-box{height:34px;padding-inline:10px;gap:5px}
 .global-search input{font-size:12px}
 .global-search .kbd{display:none}
 .search-popover{position:fixed;top:58px;left:12px;right:12px}
 .page:has(.picks),.page.brief{padding:26px 0 34px}
 .pick-intro{margin-bottom:18px;align-items:center;gap:0}
 .pick-actions{flex-direction:column-reverse;gap:7px}
 .pick-actions a{font-size:12px}
 .pick-actions .button{padding:7px 12px;min-height:33px;gap:4px}
 .pick-actions .button svg{display:none}
 .pick-date{font-size:11px;letter-spacing:-.02em}
 .picks .kicker{font-size:11px}
 .pick-grid,.brief-layout{display:block}
 .pick-left,#pick-detail,.brief-block,.brief-prices{border-radius:17px}
 .pick-line,.pick-columns{padding-inline:16px;grid-template-columns:1.25fr .84fr 1.08fr 9px}
 .pick-columns{padding-block:6px 10px}
 .pick-line{min-height:70px;scroll-margin-top:66px}
 .pick-top{padding:17px 16px}
 .pick-top select{padding:7px;font-size:11px;max-width:42%}
 .pick-company strong{font-size:14px}
 .pick-line small{font-size:11px}
 #pick-detail{padding:15px 19px 19px;border:none;box-shadow:none;border-radius:0}
 .rev-chart{margin-top:13px}
 .rev-plot{height:92px;margin-top:9px}
 .pick-note{margin:13px 0 15px;padding-top:11px}
 .pick-note p{font-size:13px}
 .pick-foot{font-size:11px;padding:13px}
 .pick-other{margin:28px 0 15px}
 .brief-head{gap:10px;margin-bottom:18px}
 .brief-head h1{font-size:24px}
 .brief-head p{font-size:10px}
 .brief-head .brand-mark{display:none}
 .brief-prices,.brief-finance{grid-template-columns:1fr 1fr}
 .brief-prices,.brief-block{padding:19px}
 .brief-prices strong{font-size:22px}
 .brief-layout{margin:14px 0}
 .brief-block+.brief-block{margin-top:14px}
 .brief-finance span{font-size:11px}
 .brief-block .rev-plot{height:115px}
 .pick-links a:first-child{font-size:13px;gap:6px}
}
@media(min-width:400px) and (max-width:760px){.pick-company .brand-mark{display:grid}}
@media(max-width:370px){
 .app-topbar,.shell{padding-inline:12px}
 .pick-date{font-size:10px}
 .pick-top h2{font-size:14px}
 .pick-top,.pick-line,.pick-columns{padding-inline:12px}
 .pick-columns small{display:none}.brief-head h1 small{font-size:11px}
 .pick-foot{font-size:10px}
 .pick-links a+a{padding-inline:0}
 .brief-prices span,.model-line{font-size:12px}
 .rev-chart figcaption,.rev-stats em{font-size:12px}
 .rev-stats{gap:5px}
 .brief-prices,.brief-block{padding:15px}
}
@media print{.app-topbar,.sidebar{display:none}.brief-block{break-inside:avoid}}
.range-summary{grid-column:1/-1;margin-top:7px}
.range-axis{height:7px;border-radius:8px;background:var(--soft);position:relative}
.range-axis span,.range-axis b,.range-axis i{position:absolute;top:50%;transform:translate(-50%,-50%)}
.range-axis span{transform:translateY(-50%);height:100%;background:var(--accent);border-radius:8px}
.range-axis i{background:var(--green);width:3px;height:18px;border-radius:2px}
.range-axis b{height:14px;width:14px;background:var(--ink);border:2px solid var(--card);border-radius:50%;box-shadow:0 0 0 1px var(--line)}
.range-key{display:flex;gap:20px;margin-top:12px}
.range-key span{font-size:12px}
.range-key span:before{content:"";display:inline-block;height:8px;width:8px;border-radius:30px;margin-right:6px;background:var(--ink)}
.range-key span:first-child:before{height:6px;width:15px;background:var(--accent)}
.range-key span:nth-child(2):before{height:11px;width:3px;background:var(--green)}
@media(max-width:760px){.app-topbar .global-search{margin-left:auto}.range-key{gap:12px}}

.weekly-home{margin:10px 0 30px}.weekly-issue{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:30px;padding:30px;border:1px solid var(--line);border-radius:18px;background:var(--card)}.weekly-featured{background:linear-gradient(120deg,rgba(71,124,237,.10),transparent 66%),var(--card)}.weekly-copy h2{font-size:29px;margin:5px 0 10px}.weekly-copy h3{font-size:18px;line-height:1.6;margin:0 0 12px}.weekly-copy p{line-height:1.8}.weekly-meta{font-size:12px;color:var(--muted)}.weekly-stocks,.weekly-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px}.weekly-stock{display:flex;align-items:center;gap:8px;padding:5px 12px 5px 5px;border:1px solid var(--line);border-radius:30px;font-size:12px}.weekly-stock .mono{width:30px;height:30px;min-width:30px}.weekly-stock img{width:27px;height:27px;object-fit:contain}.weekly-archive-link{font-size:13px}.weekly-summary{border-left:1px solid var(--line);padding-left:28px;display:flex;flex-direction:column;align-items:flex-start;justify-content:center}.weekly-tag{font-size:12px;padding:5px 11px;border-radius:30px;background:rgba(71,124,237,.12)}.weekly-summary strong{font-size:72px;line-height:1.15;margin-top:16px}.weekly-summary>span:not(.weekly-tag){font-size:13px;color:var(--muted)}.weekly-summary p{font-size:13px;line-height:1.9}.weekly-summary small{font-size:11px;line-height:1.7;color:var(--muted)}.weekly-archive{display:grid;gap:22px;margin-top:28px}@media(max-width:720px){.weekly-issue{grid-template-columns:1fr;padding:22px;gap:20px}.weekly-summary{border-left:0;border-top:1px solid var(--line);padding:18px 0 0;display:none}.weekly-copy h2{font-size:25px}.weekly-actions .button{font-size:13px}}`;document.head.appendChild(style);
  window.ATLAS_WEEKLY={issues,card,archive};
  route(true);
})();
