(() => {
  const originalRoute = route;
  const reports = new Map();
  let historyList = [];
  let revision = 0;
  let chosen = '';
  let strategy = 'a';
  let filter = 'all';
  let query = '';
  const fmt = (x,digits=2) => x == null ? '—' : x.toLocaleString('en-US',{maximumFractionDigits:digits});
  const pct = x => x == null ? '—' : fmt(x)+'%';
  const value = (label,number) => `<div><span>${h(label)}</span><strong>${h(number)}</strong></div>`;
  const link = (url,label) => `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)} ↗</a>`;
  const archiveLink = date => '#issue/'+date;
  const stockLink = (r,s) => '#stock/'+r.date+'/'+s.symbol;
  const sorted = r => r.stocks.filter(s=>s.a!=null).sort((x,y)=>y[strategy]-x[strategy]||x.symbol.localeCompare(y.symbol));
  const span = s => s.fair ? fmt(s.low)+' – '+fmt(s.high) : '待重估';
  const market = s => s.market==='TW'?'台股':'美股';
  const dateBar = r => `台股 ${h(r.dates.TW)}　·　美股 ${h(r.dates.US)} 收盤`;
  const pending = s => s.fair==null ? s.status :
    s.close<s.low ? '跌破模型下緣，先重核成長假設與現金流。' :
    Math.max(s.dcf,s.peModel)>2*Math.min(s.dcf,s.peModel) ? '兩種估值相差超過一倍，先核對模型假設。' :
    s.quality<55||s.yoy<=0 ? '營收或獲利品質未達門檻，等待新財報。' :
    s.close>s.high ? '收盤需再跌 '+pct((1-s.high/s.close)*100)+' 才到模型上緣。' :
    s.technical<40 ? '價格進入區間，技術分數仍低於 40。' : '價格進入區間，先確認獲利與現金流能延續。';

  // Keep the original company IDs so previously saved lists and the catalog agree.
  const weeklyPrefix='weekly:';
  const companyBySymbol=new Map();
  for(const c of companies){
    for(const symbol of c.ticker.split('/')){
      companyBySymbol.set(symbol.trim().replace(/\.TW$/,''),c);
    }
  }
  const savedKey=s=>s.legacy||companyBySymbol.get(s.symbol)?.id || weeklyPrefix+s.symbol;
  const isSaved=s=>workspace.saved.includes(savedKey(s)) || workspace.saved.includes(weeklyPrefix+s.symbol);
  const hasBand=s=>Number.isFinite(s.close)&&s.close>0&&Number.isFinite(s.low)&&s.low>0&&Number.isFinite(s.high)&&s.high>=s.low;
  const inBand=s=>hasBand(s)&&s.close>=s.low&&s.close<=s.high;
  const ready=s=>inBand(s)&&s.status==='可研究分批';
  function followButton(s,compact=false){
    const on=isSaved(s);
    const text=on?'移出觀察':'加入觀察';
    return `<button type="button" class="watch-save${compact?' watch-icon':''}" data-follow="${h(s.symbol)}" aria-pressed="${on}" title="${text}" aria-label="${text} ${h(s.symbol)}">${icon('bookmark')}${compact?'':text}</button>`;
  }

  function watchEntries(r,all){
    const list=r.stocks.filter(s=>all||isSaved(s));
    const covered=new Set(r.stocks.flatMap(s=>[savedKey(s),weeklyPrefix+s.symbol]));
    for(const e of r.errors||[]){
      if(all||isSaved(e))list.push({...e,missing:true});
      covered.add(savedKey(e));
      covered.add(weeklyPrefix+e.symbol);
    }
    if(!all){
      for(const id of workspace.saved){
        if(covered.has(id))continue;
        const c=profile(id);
        if(c)list.push({symbol:c.ticker,name:c.name,legacy:id,missing:true,reason:'本期選股範圍未涵蓋'});
        else if(id.startsWith(weeklyPrefix))list.push({symbol:id.slice(weeklyPrefix.length),name:'歷史觀察',missing:true,reason:'本期未涵蓋'});
      }
    }
    return list;
  }

  function bandOrder(s){
    if(!hasBand(s))return 4;
    if(ready(s))return 0;
    if(inBand(s))return 1;
    return s.close>s.high?2:3;
  }
  function bandDescription(s){
    if(s.missing)return s.reason;
    if(!hasBand(s))return '獲利或自由現金流尚未符合估值條件。';
    if(ready(s))return `基本面 ${fmt(s.quality)} 分、技術面 ${fmt(s.technical)} 分，已通過本期篩選。`;
    if(s.status==='等待止穩')return `技術面 ${fmt(s.technical)} 分，未達 40 分門檻。`;
    if(s.status==='重核基本面'&&s.dcf>0&&s.peModel>0){
      const ratio=Math.max(s.dcf,s.peModel)/Math.min(s.dcf,s.peModel);
      if(ratio>2)return `${s.dcf>s.peModel?"現金流估值是本益比估值的":"本益比估值是現金流估值的"} ${fmt(ratio)} 倍，需核對現金流與成長假設。`;
    }
    return pending(s);
  }

  function watchGauge(s){
    if(!hasBand(s))return '<span class="watch-unavailable">暫無模型區間</span>';
    const start=Math.min(s.low,s.close),end=Math.max(s.high,s.close);
    const percent=x=>end===start?50:5+90*(x-start)/(end-start);
    const gap=s.close>s.high?'需跌 '+pct((1-s.high/s.close)*100):
      s.close<s.low?'低於下緣 '+pct((1-s.close/s.low)*100):'區間內';
    return `<div class="watch-gauge"><div class="watch-bounds"><span>${span(s)}</span><small>${gap}</small></div>
      <div class="watch-track" aria-hidden="true"><i style="left:${percent(s.low)}%;width:${percent(s.high)-percent(s.low)}%"></i><b style="left:${percent(s.close)}%"></b></div></div>`;
  }

  function watchRow(r,s){
    const url=s.missing?(s.legacy?pathFor(s.legacy):''):stockLink(r,s);
    const label=s.missing?'本期缺資料':!hasBand(s)?'待評估':s.status;
    const company=`<strong>${h(s.symbol)}</strong><small>${h(s.name)}</small>`;
    const title=url?`<a href="${h(url)}">${company}</a>`:`<span>${company}</span>`;
    return `<li class="watch-row ${ready(s)?'eligible':inBand(s)?'inside':''}">
      <div class="watch-company">${followButton(s,true)}${title}</div>
      <div class="watch-price">${fmt(s.close)} <small>${h(s.currency||'')}</small></div>
      ${watchGauge(s)}
      <div class="watch-verdict"><strong>${h(label)}</strong><small>${h(bandDescription(s))}</small></div>
      ${url?`<a class="watch-more" href="${h(url)}" aria-label="查看 ${h(s.symbol)} 分析">${icon('arrow')}</a>`:'<span></span>'}</li>`;
  }

  const watchFilters=[
    ['all','全部',()=>true],['ready','可研究分批',ready],['inside','區間內',inBand],
    ['above','高於上緣',s=>hasBand(s)&&s.close>s.high],
    ['below','低於下緣',s=>hasBand(s)&&s.close<s.low],
    ['missing','待評估',s=>!hasBand(s)]
  ];
  function watchOverview(r,all,rows){
    const inside=rows.filter(inBand);
    const eligible=inside.filter(ready);
    const title=eligible.length?eligible.map(s=>s.symbol).join('、')+' 通過分批研究條件':
      !rows.length?'先加入你關注的股票':!rows.some(hasBand)?'本期尚無可用估值':'本期尚無分批研究候選';
    const detail=rows.length?`共 ${rows.length} 檔，${inside.length} 檔在區間內，${eligible.length} 檔通過篩選，${rows.filter(s=>!hasBand(s)).length} 檔待評估。`:
      '從本期名單點選書籤，這裡就會列出收盤價、模型區間和需要等待的原因。';
    return `<section class="watch-summary">
      <div><div class="watch-kicker">${all?'本期全部股票':'我的觀察'} · ${h(r.date)}</div>
      <h2>${h(title)}</h2><p>${detail}</p></div>
      ${all?`<a href="#watchlist">我的觀察（${workspace.saved.length}）→</a>`:`<a href="#watchlist/market">從本期名單新增 ＋</a>`}
    </section>`;
  }

  function watchPanel(r,all,active='all',search=''){
    const rows=watchEntries(r,all);
    const container=screen.querySelector('#watch-panel');
    container.innerHTML=watchOverview(r,all,rows)+`<section class="watch-card">
      <div class="watch-tools"><div class="watch-tabs" aria-label="依進場狀態篩選">
        ${watchFilters.map(([key,label,test])=>`<button type="button" data-watch-filter="${key}" aria-pressed="${active===key}">${label} ${rows.filter(test).length}</button>`).join('')}
      </div><input type="search" aria-label="搜尋觀察股票" placeholder="代號、公司或產業" value="${h(search)}"></div>
      <div class="watch-head"><span>公司</span><span>收盤價</span><span>模型區間　<span class="watch-legend">● 收盤位置</span></span><span>進場判斷</span></div>
      <ul class="watch-rows" aria-live="polite"></ul>
      <p class="watch-foot">觀察清單只儲存在這個瀏覽器。以本期收盤價判斷，包含上下緣。區間內的股票仍須通過基本面、估值與技術面檢查。低於下緣需重新評估。</p>
      </section>`;
    const input=container.querySelector('input');
    const buttons=container.querySelectorAll('[data-watch-filter]');
    function draw(){
      const predicate=watchFilters.find(f=>f[0]===active)[2];
      const matched=rows.filter(s=>predicate(s)&&normalSearch([s.symbol,s.name,s.sector].join(' ')).includes(normalSearch(input.value)));
      const distance=s=>hasBand(s)?Math.abs(1-s.high/s.close):0;
      matched.sort((a,b)=>bandOrder(a)-bandOrder(b)||distance(a)-distance(b)||a.symbol.localeCompare(b.symbol));
      container.querySelector('.watch-rows').innerHTML=matched.length?matched.map(s=>watchRow(r,s)).join(''):
        `<li class="watch-blank">${!rows.length?'這個瀏覽器還沒有觀察紀錄。<a href="#watchlist/market">瀏覽本期股票 →</a>':'沒有符合這組條件的股票。'}</li>`;
    }
    buttons.forEach(btn=>btn.onclick=()=>{
      active=btn.dataset.watchFilter;
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
      draw();
    });
    input.oninput=draw;
    draw();
  }

  function watchPage(r,all){
    screen.innerHTML=`<article class="page brief markets watch-page">
      <div class="brief-back"><a href="#">← 本週選股</a>${workspace.saved.some(profile)?'<a href="#watchlist/catalog">查看公司庫收藏 →</a>':'<a href="#explore/all">瀏覽公司庫 →</a>'}</div>
      <h1 tabindex="-1">進場觀察</h1><p class="watch-dates">${dateBar(r)}</p>
      <div id="watch-panel"></div>
      <div class="watch-notes">${explain()}</div></article>`;
    watchPanel(r,all);
    document.title='進場觀察｜Atlas';
  }
  function homeWatch(r){
    const mine=watchEntries(r,false);
    const rows=mine.length?mine:r.stocks;
    const names=rows.filter(ready).map(s=>s.symbol);
    const label=names.length?names.join('、')+' 可研究分批':'尚無符合分批條件的股票';
    return `<a class="home-watch" href="#watchlist${mine.length?'':'/market'}">${icon('bookmark')}<b>${mine.length?'我的觀察':'本期全部'}</b><span>${rows.filter(inBand).length} 檔在區間內 · ${h(label)}</span><span class="home-watch-link">查看清單 →</span></a>`;
  }

  function bindSaves(r,all){
    function refresh(){
      const host=screen.querySelector('#watch-panel');
      if(host){
        watchPanel(r,all,host.querySelector('[aria-pressed=true][data-watch-filter]').dataset.watchFilter,host.querySelector('input').value);
      }else{
        const summary=screen.querySelector('.home-watch');
        if(summary)summary.outerHTML=homeWatch(r);
        screen.querySelectorAll('[data-follow]').forEach(b=>{
          const row=r.stocks.find(s=>s.symbol===b.dataset.follow);
          if(row)b.outerHTML=followButton(row,b.classList.contains('watch-icon'));
        });
      }
      document.querySelector('#nav-watch-count').textContent=workspace.saved.length;
    }
    const root=screen.querySelector('.markets');
    root.addEventListener('click',e=>{
      const button=e.target.closest('[data-follow]');
      if(!button)return;
      const symbol=button.dataset.follow;
      const row=watchEntries(r,true).find(s=>s.symbol===symbol)||watchEntries(r,false).find(s=>s.symbol===symbol);
      if(!row)return;
      const key=savedKey(row);
      const remove=isSaved(row);
      workspace.saved=remove?workspace.saved.filter(k=>k!==key&&k!==weeklyPrefix+symbol):[...workspace.saved,key];
      const saved=workspaceWrite();
      refresh();
      const next=[...root.querySelectorAll('[data-follow]')].find(b=>b.dataset.follow===symbol);
      (next||root.querySelector('[data-watch-filter][aria-pressed=true]'))?.focus({preventScroll:true});
      workspaceToast(symbol+(remove?' 已移出觀察':' 已加入觀察')+(saved?'':'。此瀏覽器無法保存，僅於本次瀏覽有效。'));
    });
  }


  function priceChart(s) {
    const points=s.bars.map(x=>x[1]);
    const low=Math.min(...points), high=Math.max(...points);
    const coords=points.map((price,i)=>[100*i/(points.length-1),92-84*(price-low)/(high-low||1)]);
    const line=coords.map(p=>p.join(',')).join(' ');
    return `<figure class="rev-chart market-chart"><figcaption><span>近 60 個交易日 <small>${s.currency}</small></span>
      <span class="rev-stats"><b>${fmt(s.close)}</b><em class="${s.change<0?'down':''}">5 日 ${s.change>0?'+':''}${pct(s.change)}</em></span></figcaption>
      <div class="rev-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="收盤價最低 ${low}，最高 ${high}" role="img">
      <defs><linearGradient id="price-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
      <polygon points="0,100 ${line} 100,100" fill="url(#price-fill)"/><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
      <input type="range" min="0" max="${points.length-1}" value="${points.length-1}" aria-label="查看每日收盤價"><output hidden></output></div>
      <div class="rev-axis"><span>${s.bars[0][0]}</span><span>低 ${fmt(low)}　高 ${fmt(high)}</span><span>${s.date}</span></div></figure>`;
  }

  function explain() {
    return `<details class="stock-rules"><summary>評分、試算區間與選股規則</summary>
    <p>各項分數以 0 至 100 為限。策略 A 按基本面、估值、技術面各占 50%、35%、15%。策略 B 各占 40%、40%、20%。週報取 A 前五名，另列 A 第 6 至 25 名。切換策略可在全體排行比較。</p>
    <p>基本面由最新單季營收年增率加 50 分（40%）、營業利益率乘 2.5（30%）、近四季自由現金流率乘 3.33（30%）組成，各項用百分點計算並先限制在 0 到 100。估值分為 50 加上模型價相對收盤的漲跌百分點。營業利益、每股盈餘或自由現金流未達正值的公司另列觀察。</p>
    <p>技術面看收盤不低於 60 日線、20 日線不低於 60 日線、MACD 不低於訊號線，各 20 分。RSI 介於 40 至 65 得 25 分，其餘介於 30 至 75 得 10 分。近五日上漲且成交量達前 20 日均量得 15 分。</p>
    <p>成長率取最新季營收年增率的一半，限 0 至 15%。近四季 EPS 乘以（16 加成長百分點）占 60%。每股自由現金流按此成長率推估五年，折現率 11%、永續成長率 3%，加總折現和終值後占 40%。模型價的 75% 至 90% 為研究區間，屬統一試算假設，尚未回測。</p>
    <p>若跌破下緣、兩種估值相差超過一倍、營收未成長或基本面低於 55 分，先重核基本面。高於上緣則等待回檔。在區間內還需技術面達 40 分，才列為分批研究候選。個股頁提供資料日期與連結，價格使用當地幣別。</p></details>`;
  }

  function dataTable(r) {
    const rows=sorted(r);
    const watch=filter==='watch';
    let list=watch? r.stocks.filter(s=>s.a!=null).sort((a,b)=>b.a-a.a||a.symbol.localeCompare(b.symbol)).slice(5,25)
                 : filter==='waiting'?r.stocks.filter(s=>s.a==null):rows;
    list=list.filter(s=>(!['TW','US'].includes(filter)||s.market===filter)
        &&[s.name,s.symbol,s.sector].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
    const place=new Map(rows.map((s,i)=>[s.symbol,i+1]));
    if(watch)list.sort((a,b)=>place.get(a.symbol)-place.get(b.symbol));
    return `<div class="market-scroll"><table><thead><tr><th>排名 / 公司</th><th>收盤</th><th>模型區間</th><th>基本面</th><th>估值</th><th>技術</th><th>策略 A</th><th>策略 B</th><th>研究結論</th></tr></thead>
      <tbody>${list.map(s=>`<tr><td>${followButton(s,true)}<a href="${stockLink(r,s)}"><small>${place.get(s.symbol)||'–'}</small> ${h(s.symbol)} · ${h(s.name)}</a></td>
      <td>${fmt(s.close)} <small>${s.currency}</small></td><td>${span(s)}</td>
      ${['quality','valuation','technical','a','b'].map(key=>`<td class="${key===strategy?'active-score':''}">${fmt(s[key],1)}</td>`).join('')}
      <td>${h(s.status)}</td></tr>`).join('')}</tbody></table></div>
      ${list.length?'':'<p class="market-empty">查無符合條件的公司</p>'}`;
  }

  function ranking(r) {
    return `<section class="market-ranking" id="ranking">
      <div class="brief-top"><h2>選股排行</h2><select aria-label="排序策略" id="rank-method">
      <option value="a" ${strategy==='a'?'selected':''}>A　優質成長</option><option value="b" ${strategy==='b'?'selected':''}>B　價值成長</option></select></div>
      <div class="market-controls"><div>${[['all','全部排名'],['watch','觀察 20'],['TW','台股'],['US','美股'],['waiting','待評估']].map(([k,t])=>`<button data-filter-market="${k}" aria-pressed="${k===filter}">${t}</button>`).join('')}</div>
      <input id="rank-query" type="search" placeholder="代號、公司或產業" aria-label="篩選排行" value="${h(query)}"></div>
      <div id="market-table">${dataTable(r)}</div>${explain()}
      <details class="stock-rules"><summary>資料涵蓋與缺口 · ${r.universe} 檔中 ${sorted(r).length} 檔完成評分</summary>
      <p>以指定產業清單掃描 ${r.universe} 檔，取得 ${r.stocks.length} 檔資料。${r.stocks.length-sorted(r).length} 檔未通過獲利與現金流條件。${r.errors.map(e=>h(e.name+' '+e.reason)).join('、')}</p>
      <p>各市場採最新共同收盤日，日線取自 Yahoo Finance，台股收盤與證交所核對。財報與估值比率取自 Stock Analysis，個股頁可查原始資料。網站的公司資料庫與舊週報各自保留原來的日期。</p></details></section>`;
  }

  function focusPanel(r,s){
    return `<div class="pick-header"><h2>${h(s.name)} <small>${h(s.symbol)}</small></h2>${followButton(s,true)}<span class="stock-pill">A ${s.a.toFixed(1)}　B ${s.b.toFixed(1)}</span></div>
      ${priceChart(s)}
      <div class="pick-note"><h3>進場判斷 <small>${h(s.status)}</small></h3>
      <p>${h(pending(s))} ${h(r.analysis[s.symbol].trigger)}</p></div>
      <div class="pick-links"><a href="${stockLink(r,s)}">深入研究 ${h(s.symbol)} ${icon('arrow')}</a><a href="#rank/${r.date}">完整排行 →</a></div>`;
  }

  function bindChart() {
    const slider=screen.querySelector('.market-chart input');
    if(!slider)return;
    const tooltip=slider.nextElementSibling;
    const show=()=>{
      const i=Number(slider.value);
      const [day,price]=slider.bars[i];
      tooltip.hidden=false;
      tooltip.style.left=Math.max(20,Math.min(80,100*i/(slider.bars.length-1)))+'%';
      tooltip.textContent=day+' · '+fmt(price);
      slider.setAttribute('aria-valuetext',tooltip.textContent);
    };
    slider.oninput=show;
    slider.onpointermove=e=>{
      const rect=slider.getBoundingClientRect();
      slider.value=Math.round((e.clientX-rect.left)/rect.width*(slider.bars.length-1));
      show();
    };
    slider.onfocus=show;
    slider.onblur=slider.onpointerleave=()=>{tooltip.hidden=true};
  }

  function bindRanking(r){
    const refresh=()=>{screen.querySelector('#market-table').innerHTML=dataTable(r)};
    screen.querySelector('#rank-query').oninput=e=>{query=e.target.value;refresh()};
    screen.querySelector('#rank-method').onchange=e=>{strategy=e.target.value;refresh()};
    const controls=screen.querySelectorAll('[data-filter-market]');
    controls.forEach(btn=>btn.onclick=()=>{
      filter=btn.dataset.filterMarket;
      controls.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
      refresh();
    });
  }

  function focusBlock(r){
    const picks=r.focus.map(symbol=>r.stocks.find(s=>s.symbol===symbol));
    return `<div class="pick-grid"><div class="pick-left">
      <div class="pick-top"><h2>本週精選 5 檔</h2><small>依策略 A 排序</small></div>
      <div class="pick-columns"><span>公司</span><span>收盤價</span><span>模型區間</span><span>研究結論</span></div>
      <div id="weekly-stocks">${picks.map(s=>`<button type="button" class="pick-line" data-stock="${s.symbol}" aria-controls="pick-detail">
        <span class="pick-company"><span><strong>${h(s.symbol)}</strong><small>${h(s.name)}</small></span></span>
        <span class="pick-price">${fmt(s.close)}<small>${s.currency}</small></span>
        <span class="pick-band">${span(s)}<small>${h(s.sector)}</small></span>
        <span class="pick-status">${h(s.status)}</span><span class="pick-chevron">›</span></button>`).join('')}</div></div>
        <div id="pick-detail" aria-live="polite"></div></div>`;
  }

  function bindFocus(r){
    const buttons=screen.querySelectorAll('[data-stock]');
    const panel=screen.querySelector('#pick-detail');
    function select(btn){
      chosen=btn.dataset.stock;
      const s=r.stocks.find(s=>s.symbol===chosen);
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(btn===b)));
      panel.innerHTML=focusPanel(r,s);
      panel.querySelector('input').bars=s.bars;
      bindChart();
      position();
    }
    function position(){
      const active=screen.querySelector('[data-stock][aria-pressed=true]');
      if(small.matches)active.after(panel);
      else screen.querySelector('.pick-grid').append(panel);
    }
    buttons.forEach(btn=>btn.onclick=()=>{
      select(btn);
      if(small.matches)btn.scrollIntoView({block:'start'});
    });
    select([...buttons].find(b=>b.dataset.stock===chosen)||buttons[0]);
    small.onchange=position;
  }
  const small=matchMedia('(max-width:760px)');


  function week(r) {
    const track=r.tracking?.length?`<section class="brief-block"><h2>上期精選追蹤</h2><p>上期收盤至本期收盤的原幣價格變動，未計股息、交易成本與匯差。</p>
      <div class="brief-finance">${r.tracking.map(t=>value(t.symbol+' · '+t.date,pct((t.new/t.old-1)*100))).join('')}</div></section>`:'';
    return `<div class="market-week"><section class="brief-block"><h2>本週研究結論</h2><p>${h(r.summary)}</p><p>${h(r.outlook)}</p></section>
      ${r.focus.map(symbol=>{
        const s=r.stocks.find(t=>t.symbol===symbol), a=r.analysis[symbol];
        return `<section class="brief-block"><div class="brief-top"><h2>${h(s.name)} · ${symbol}</h2><a href="${stockLink(r,s)}">數據與估值 →</a></div>
          <p class="brief-caption">${s.currency} ${fmt(s.close)}　·　模型區間 ${span(s)}　·　${h(s.status)}</p>
          <p>${h(a.reason)}</p><p><b>風險　</b>${h(a.risk)}</p><p><b>再評估條件　</b>${h(a.trigger)}</p></section>`;
      }).join('')}${track}<div class="market-sources">${r.sources.map(([name,url])=>link(url,name)).join('')}</div></div>`;
  }

  function stockPage(r,s){
    const copy=r.analysis[s.symbol];
    const model=s.fair?`<section class="brief-block"><h2>估值與進場條件</h2>
      <div class="brief-finance">${value('本益比法',fmt(s.peModel))}${value('現金流折現法',fmt(s.dcf))}
      ${value('成長假設',pct(s.g))}${value('假設本益比',fmt(s.multiple)+' 倍')}
      ${value('近四季本益比',fmt(s.pe))}${value('預估本益比',fmt(s.forward))}
      ${value('PEG',fmt(s.peg))}${value('每股自由現金流',fmt(s.fcfShare))}</div>
      <p>${h(pending(s))}</p>${explain()}</section>`:'';
    return `<article class="page brief markets"><div class="brief-back"><a href="#rank/${r.date}">← 選股排行</a><a href="#watchlist">我的觀察</a><a href="${archiveLink(r.date)}">${r.date} 週報 →</a></div>
      <div class="brief-head"><div><h1 tabindex="-1">${h(s.name)} <small>${h(s.symbol)}</small></h1>
      <p>${h(s.sector)}　·　${s.date} 收盤　·　${s.currency}</p></div>${followButton(s)}</div>
      <div class="brief-prices">${value('收盤價',fmt(s.close))}${value('試算合理價',fmt(s.fair))}
      ${value('模型區間',span(s))}${value('研究結論',s.status)}</div>
      <section class="brief-block stock-reason"><h2>${copy?'本期研究':'評估依據'}</h2>
        <p>${h(copy?.reason||pending(s))}</p>${copy?`<p><b>風險　</b>${h(copy.risk)}</p><p><b>再評估條件　</b>${h(copy.trigger)}</p>`:''}
        <div class="stock-grades">${[['quality','基本面'],['valuation','估值'],['technical','技術'],['a','策略 A'],['b','策略 B']].map(([k,l])=>`<div>${l} <strong>${fmt(s[k])}</strong><div class="model-track"><div style="width:${s[k]||0}%"></div></div></div>`).join('')}</div>
      </section>
      <div class="brief-layout"><section class="brief-block"><h2>技術面</h2>${priceChart(s)}
      <div class="brief-finance">${value('20 日均線',fmt(s.ma20))}${value('60 日均線',fmt(s.ma60))}
      ${value('RSI（14 日）',fmt(s.rsi))}${value('成交量 / 前 20 日均量',s.volRatio==null?'—':fmt(s.volRatio)+' 倍')}
      ${value('MACD（12、26）',fmt(s.macd,3))}${value('訊號線（9 日）',fmt(s.signal,3))}</div></section>
      <section class="brief-block"><div class="brief-top"><h2>基本面</h2><small>季末 ${s.period}</small></div>
      <div class="quarter-bars">${s.quarters.map(([date,num])=>`<div><span>${date.slice(2,7)}</span><i style="height:${Math.max(1,Math.round(106*num/Math.max(...s.quarters.map(t=>t[1]))))}px"></i><small>${fmt(num/1000,2)}</small></div>`).join('')}</div>
      <p class="brief-caption">單季營收 · 十億${s.currency==='USD'?'美元':'新台幣'}</p>
      <div class="brief-finance">${value('營收年增',pct(s.yoy))}${value('當季毛利率',pct(s.gross))}${value('當季營業利益率',pct(s.op))}
      ${value('近四季 EPS',fmt(s.eps))}${value('近四季自由現金流率',pct(s.fcfMargin))}${value('自由現金流（百萬）',fmt(s.fcf))}</div></section></div>
      ${model}<div class="market-sources">${link(s.urls.financial,'季度財報')}${link(s.urls.stats,'估值與每股數據')}${link(s.urls.chart,'日線資料')}${s.urls.exchange?link(s.urls.exchange,'證交所收盤行情'):''}</div></article>`;
  }

  function archive(){
    originalRoute(true);
    const archive=screen.querySelector('.weekly-archive');
    if(!archive)return;
    if(archive.querySelector('.weekly-actions')&&window.ATLAS_WEEKLY_ISSUES[0].picks){
      archive.querySelector('.weekly-actions').insertAdjacentHTML('beforeend','<a href="#selection">該期選股圖表 →</a>');
    }
    archive.previousElementSibling.innerHTML=`<a href="#">← 回首頁</a>　共 ${historyList.length+window.ATLAS_WEEKLY_ISSUES.length} 期`;
    archive.insertAdjacentHTML('afterbegin',historyList.map(issue=>`<article class="brief-block"><div class="brief-top">
      <h2>${issue.date} 台美股選股週報</h2><a href="${archiveLink(issue.date)}">閱讀週報 →</a></div>
      <p>${h(issue.focus.join('　·　'))}</p><p>${h(issue.summary)}</p></article>`).join(''));
  }

  function display(view,r,symbol,scope){
    if(view==='watchlist'){
      watchPage(r,scope==='market');
    }else if(view==='stock'){
      const stock=r.stocks.find(t=>t.symbol===symbol);
      if(!stock)throw Error('股票不存在');
      screen.innerHTML=stockPage(r,stock);
      screen.querySelector('.market-chart input').bars=stock.bars;
      bindChart();
      document.title=stock.name+'｜Atlas 個股研究';
    }else{
      const main=!view||view==='home';
      const title=main?'本週選股':view==='issue'?'台美股研究週報':'台美股排行';
      const intro=`<section class="picks markets"><div class="pick-intro"><div>
        <p class="kicker">ATLAS　/　${h(r.date)}</p><h1 tabindex="-1">${title}</h1><p class="pick-date">${dateBar(r)}</p></div>
        <div class="pick-actions"><a href="#weekly">歷史週報</a>
        <a class="button" href="${view==='issue'?'#':archiveLink(r.date)}">${view==='issue'?'回首頁':'閱讀週報'} ${icon('arrow')}</a></div></div>
        ${main?homeWatch(r):''}
        ${main?focusBlock(r):view==='issue'?week(r):''}${ranking(r)}</section>`;
      if(main){
        originalRoute(true);
        const old=screen.querySelector('.picks')||screen.querySelector('.dashboard-intro');
        old.outerHTML=intro+'<div class="pick-other"><h2>產業研究</h2><a href="#explore/all">瀏覽所有公司 →</a></div>';
        bindFocus(r);
      }else screen.innerHTML=`<article class="page brief">${intro}</article>`;
      bindRanking(r);
      document.title=title+'｜Atlas';
    }
    bindSaves(r,view==='watchlist'&&scope==='market');
    syncChrome();
    window.scrollTo({top:0,behavior:'instant'});
  }

  async function json(path){
    const response=await fetch(path,{cache:'no-cache'});
    if(!response.ok)throw Error('HTTP '+response.status);
    return response.json();
  }

  route=async function(initial=false){
    const number=++revision;
    if(currentRoute()[0]!=='stock'){
      query='';
      filter='all';
    }
    small.onchange=null;
    const [view,date,symbol]=currentRoute();
    if(view==='brief' || view==='selection')return originalRoute(initial);
    if(view==='watchlist'&&date==='catalog')return originalRoute(initial);
    if(!['','home','stock','issue','rank','weekly','watchlist'].includes(view))return originalRoute(initial);
    try{
      if(!historyList.length)historyList=await json('reports/list.json');
      if(revision!==number)return;
      if(view==='weekly')return archive();
      const key=view==='watchlist'||!date?historyList[0].date:date;
      if(!historyList.some(t=>t.date===key))throw Error('找不到週報');
      if(!reports.has(key))reports.set(key,await json('reports/'+key+'.json'));
      if(revision!==number)return;
      display(view,reports.get(key),symbol,date);
    }catch(error){
      if(revision!==number)return;
      console.warn(error);
      originalRoute(true);
      screen.insertAdjacentHTML('afterbegin','<p class="data-banner">這期資料暫時無法讀取。下方為原站歷史資料。<a href="#weekly">查看歷史週報</a></p>');
    }
  };
  route(true);
})();
