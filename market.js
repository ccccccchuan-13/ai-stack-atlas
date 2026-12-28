(() => {
  const originalRoute = route;
  const reports = new Map();
  let historyList = [];
  let documents = [];
  function issueFiles(date){
    const file=documents.find(item=>item.date===date);
    if(!file)return '';
    return `<a href="${h(file.url)}">週報全文</a><a href="${h(file.download)}" download>下載 Word</a>`;
  }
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
    <p>成長率取最新季營收年增率的一半，限 0 至 15%。近四季 EPS 乘以（16 加成長百分點）占 60%。每股自由現金流按此成長率推估五年，折現率 11%、永續成長率 3%，加總折現和終值後占 40%。模型價的 75% 至 90% 為研究區間，屬統一試算假設。<a href="#performance">查看美股歷史模擬與限制 →</a></p>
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


  function fundPanel(r){
    const e=r.etfs;
    if(!e)return '';
    const delta=n=>(n>0?'+':'')+n.toFixed(2)+'%';
    const weights=rows=>rows.map(([s,w])=>h(s)+' '+w.toFixed(2)+'%').join('、');
    function chart(f){
      const series=[f,e.benchmark].map(t=>t.bars.map(p=>100*(p/t.bars[0]-1)));
      const lo=Math.min(...series.flat()),hi=Math.max(...series.flat());
      const y=v=>92-84*(v-lo)/(hi-lo||1);
      return `<svg viewBox="0 0 300 100" role="img" aria-label="${h(f.symbol)} 與 SPY 近 60 日累計價格變動">
        <path d="M0 ${y(0)} H300" stroke="currentColor" opacity=".25" stroke-dasharray="3 4"/>
        ${series.map((points,i)=>`<polyline stroke="${i?'#8995a8':'#0b9984'}" stroke-width="${i?1.5:2.5}" fill="none" points="${points.map((v,j)=>j*5+','+y(v)).join(' ')}"/>`).join('')}</svg>`;
    }
    return `<section class="brief-block atlas-funds" id="funds"><p class="kicker">ETF　/　${h(e.days[60])}</p>
      <h2>衛星與生技醫療 ETF</h2>
      <p>美元收盤價，點開基金比較持股與走勢。近 60 日從 ${h(e.days[0])} 起算，SPY 同期 ${delta(e.benchmark.returns[2])}。價格未加回股息，ETF 獨立比較，不套用個股估值。</p>
      ${[...new Set(e.funds.map(f=>f.theme))].map(theme=>`<h3>${h(theme)}</h3>
        ${e.funds.filter(f=>f.theme===theme).map(f=>`<details><summary><strong>${h(f.symbol)}　$${f.close.toFixed(2)}</strong>
        ${f.returns.map((v,i)=>`<span>${[5,20,60][i]} 日　${delta(v)}</span>`).join('')}
        <span>年費率　${f.fee}%</span></summary>
        <div class="fund-body"><div><b>${h(f.name)}</b><p>${h(f.style)}</p>
        ${chart(f)}<small>綠線 ${f.symbol}　灰線 SPY　虛線 0%<br>60 日最大回撤 ${delta(f.drawdown)}　相對 SPY ${fmt(f.returns[2]-e.benchmark.returns[2])} 個百分點</small></div>
        <div><b>前五大占 ${f.top5}% · ${h(f.updated)}</b><p>${weights(f.holdings.slice(0,5))}</p>
        <b>前 20 大與本站個股重疊</b><p>${weights(f.overlap)||'未見相同代號'}</p>
        ${link(f.url,'發行商')}　${link(f.source,'持股')}　${link(f.chart,'日線')}</div></div></details>`).join('')}`).join('')}
      <small>年費率核對日 ${h(e.feeDate)}。持股日期依來源，前 20 大以外的部位未比對。最大回撤按期間收盤高點至其後低點計算。</small></section>`;
  }

  function research(r){
    return (r.chapters||[]).map(ch=>`<section class="brief-block atlas-study"><h2>${h(ch.title)}</h2><p>${h(ch.lead)}</p>
      <div class="study-scroll"><table>${ch.table.map((row,i)=>`<tr>${row.map(cell=>i?`<td>${h(cell)}</td>`:`<th>${h(cell)}</th>`).join('')}</tr>`).join('')}</table></div>
      ${ch.sections.map(([title,body])=>`<h3>${h(title)}</h3><p>${h(body)}</p>`).join('')}<small>${h(ch.note)}</small></section>`).join('');
  }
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

  // Published signals and retrospective simulations deliberately use separate records.
  const percentFormat=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'});
  const signed=n=>n==null?'—':percentFormat.format(n)+'%';
  const tone=n=>n>0?'positive':n<0?'negative':'';
  function liveTracking(r){
    const events=r.candidates||r.stocks.filter(ready).map(s=>({issue:r.date,signal:s.date,symbol:s.symbol,currency:s.currency}));
    const result=(e,k)=>e[k]?signed(e[k].stock):e.gap?'資料中斷':e.start?'未滿期':'待進場';
    return `<section class="record-live"><div class="record-line"><h2>正式週報追蹤</h2><a href="#issue/${r.date}">最新週報 ↗</a></div>
      <p>截至 ${r.date}，共 ${events.length} 筆分批研究候選。以週報發布後第一個交易日收盤為起點，每週更新一次。</p>
      ${events.length?`<table><thead><tr><th>公司</th><th>發布日</th><th>模擬進場日</th><th>進場價</th><th>追蹤至</th><th>追蹤期漲跌</th><th>一年</th><th>三年</th></tr></thead>
      <tbody>${events.map(e=>`<tr><td><a href="#stock/${e.issue}/${h(e.symbol)}">${h(e.symbol)} ↗</a></td>
      <td>${e.issue}</td><td>${e.start||'等待報價'}</td><td>${e.entry?h(e.currency)+' '+fmt(e.entry):'—'}</td>
      <td>${e.asOf||'—'}</td><td>${e.gap?'資料中斷':e.factor==null?'—':signed((e.factor-1)*100)}</td>
      <td>${result(e,'1')}</td><td>${result(e,'3')}</td></tr>`).join('')}</tbody></table>`:''}
      <small>只追蹤標記「可研究分批」的股票。入選週報前五名不代表通過進場條件。這裡沒有使用你的持股或實際成交紀錄。</small></section>`;
  }

  function performancePage(r,sim){
    const symbols=Object.keys(sim.coverage);
    const covered=symbols.filter(s=>sim.coverage[s]>0);
    const options=[...new Set(sim.events.map(s=>s.symbol))].sort();
    screen.innerHTML=`<article class="page brief markets performance">
      <div class="record-line"><div><div class="record-overline">ATLAS　 /　 研究驗證</div><h1 tabindex="-1">推薦績效</h1></div>
      <div class="record-toggle"><button data-mode="sim" aria-pressed="true">歷史模擬</button><button data-mode="live" aria-pressed="false">正式週報 ${r.candidates?.length??r.stocks.filter(ready).length}</button></div></div>
      <div id="live-track" hidden>${liveTracking(r)}<div class="record-note">以當地幣別計算股價漲跌，追蹤至三年滿期當週。每檔股票一年內只記第一次入選，透過週報日線的重疊日期銜接拆股前後價格。股息、稅費及匯率未計入。缺少可銜接的報價時停止計算。</div></div>
      <div id="sim-track">
      <div class="record-line record-intro"><div><h2>符合分批條件後，能跑贏大盤嗎？</h2>
      <p>美股歷史模擬　·　${sim.first} 至 ${sim.asOf}　·　${covered.length} 檔有可用資料　·　${sim.events.length} 筆訊號</p></div>
      <div class="record-toggle"><button data-years="1" aria-pressed="true">持有一年</button><button data-years="3" aria-pressed="false">持有三年</button></div></div>
      <section id="sim-result" aria-live="polite"></section>
      <section class="record-box">
      <div class="record-line"><h2>逐筆驗證 <small id="shown"></small></h2>
      <div class="record-filters"><select id="sim-company" aria-label="篩選公司"><option value="">全部公司</option>${options.map(x=>`<option>${h(x)}</option>`).join('')}</select>
      <select id="sim-group" aria-label="篩選績效"><option value="all">全部訊號</option><option value="mature">已滿期</option><option value="loss">虧損</option><option value="lag">落後 SPY</option><option value="open">尚無結果</option></select>
      <select id="sim-order" aria-label="排序"><option value="date">最近優先</option><option value="worst">報酬最低優先</option><option value="best">報酬最高優先</option></select></div></div>
      <div class="record-scroll"><table><thead><tr><th>股票</th><th>訊號日</th><th>進場日／美元</th><th>到期日／美元</th><th>個股漲跌</th><th>同期 SPY</th><th>領先或落後（百分點）</th><th>財報申報日</th></tr></thead><tbody id="sim-body"></tbody></table></div></section>
      <details class="record-method"><summary>計算方式、資料來源與缺漏</summary>
      <p>以目前股票池的 ${symbols.length} 檔美股回看 ${sim.weeks} 週。每週最後交易日使用前 126 個交易日（含當天）的股價與成交量，財報限當日前已向 SEC 申報的 10-Q 與 10-K。資料不足、財季結束超過 180 天或拆股口徑有疑問時略過。台股未納入這次模擬。</p>
      <p>沿用週報評分與「可研究分批」條件。近四季淨利及自由現金流除以最新季稀釋股數，第四季用全年平均股數。自由現金流以營業現金流減資本支出估算。資料來源與週報不同，結果可能有差異。</p>
      <p>同一公司自訊號日起一年內只記首次入選。假設次一交易日收盤買進，滿一年或三年後的首個交易日收盤賣出。比較同期持有追蹤標普 500 的 SPY。採美元拆股調整價，未計股息、匯率、成本及稅。未滿期與缺資料的紀錄均不計入統計。</p>
      <p>每筆等權，報酬為累計漲跌。三年持有期間可能重疊，同家公司可能多次入選。這些紀錄無法代表一個投資組合的實際報酬。依目前名單回看可能高估過去績效，尤其未涵蓋已下市公司。</p>
      <p>各股可計算週數（最多 ${sim.weeks} 週）</p><div class="record-coverage">${symbols.map(s=>`<span>${h(s)}　${sim.coverage[s]}</span>`).join('')}</div>
      <p>${link('https://www.sec.gov/edgar/sec-api-documentation','SEC 財報')}　${link('https://finance.yahoo.com/quote/SPY/history/','Yahoo Finance 股價')}　${link('https://github.com/ccccccchuan-13/ai-stack-atlas/blob/main/replay.py','計算程式')}　<a href="reports/simulation.json" download>下載模擬紀錄 ↓</a></p></details>
      ${explain()}</div></article>`;
    const find=selector=>screen.querySelector(selector);
    let years='1';
    const mean=a=>a.reduce((sum,x)=>sum+x,0)/a.length;
    function render(){
      const all=sim.events;
      const complete=all.filter(e=>e[years]);
      const n=complete.length;
      const values=complete.map(e=>e[years].stock).sort((a,b)=>a-b);
      const benchmark=complete.map(e=>e[years].spy);
      const beat=complete.filter(e=>e[years].stock>e[years].spy).length;
      const worst=complete.find(e=>e[years].stock===values[0]);
      const median=n?mean(values.slice(Math.floor((n-1)/2),Math.floor(n/2)+1)):null;
      const card=(title,number,caption)=>`<div><span>${title}</span><b>${number}</b><small>${caption}</small></div>`;
      find('#sim-result').innerHTML=n?`<div class="record-metrics">
        ${card('跑贏 SPY',beat+' / '+n,'共 '+n+' 筆滿期，'+(all.length-n)+' 筆未計入')}
        ${card('報酬中位數',signed(median),values.filter(v=>v<0).length+' 筆虧損')}
        ${card('平均累計漲跌',signed(mean(values)),'同期 SPY 平均 '+signed(mean(benchmark)))}
        ${card('最低累計漲跌',signed(values[0]),h(worst.symbol)+' · '+worst.start+' 進場')}
      </div><div class="record-note">這是用今天的股票名單回看過去，樣本只有 ${new Set(complete.map(e=>e.symbol)).size} 家公司。最高一筆 ${signed(values[n-1])}，會拉高平均值。正式週報的結果另列追蹤。</div>`:'尚無滿期紀錄。';
      draw();
    }
    function draw(){
      const group=find('#sim-group').value, company=find('#sim-company').value, order=find('#sim-order').value;
      const rows=sim.events.filter(e=>{
        if(company&&e.symbol!==company)return false;
        const t=e[years];
        return group==='all'||(group==='open'?!t:!!t&&(group==='mature'||(group==='loss'?t.stock<0:t.stock<t.spy)));
      });
      if(order!=='date')rows.sort((a,b)=>!a[years]?Number(!!b[years]):!b[years]?-1:(a[years].stock-b[years].stock)*(order==='worst'?1:-1));
      const scale=Math.max(1,...sim.events.map(e=>e[years]?Math.abs(e[years].stock-e[years].spy):0));
      find('#shown').textContent=rows.length+' 筆';
      find('#sim-body').innerHTML=rows.map(e=>{
        const t=e[years],gap=t?t.stock-t.spy:0,width=49*Math.abs(gap)/scale;
        const url='https://www.sec.gov/Archives/edgar/data/'+e.cik+'/'+e.acc.replaceAll('-','')+'/'+e.acc+'-index.html';
        const diff=`<span class="record-diff ${tone(gap)}"><i><b style="left:${gap<0?50-width:50}%;width:${width}%"></b></i>${gap>0?'+':''}${gap.toFixed(2)}</span>`;
        return `<tr><td><b>${h(e.symbol)}</b></td><td>${e.signal}</td><td>${e.start||'—'}<small>${fmt(e.entry,4)}</small></td>
        <td>${t?t.date+'<small>'+fmt(t.price,4)+'</small>':e.gap?'缺報價':'未滿期'}</td>
        <td class="${tone(t?.stock)}"><b>${signed(t?.stock)}</b></td><td>${signed(t?.spy)}</td><td>${t?diff:'—'}</td>
        <td>${link(url,e.filed)}</td></tr>`;
      }).join('')||'<tr><td colspan="8">沒有符合條件的紀錄。</td></tr>';
    }
    for(const field of screen.querySelectorAll('.record-filters select'))field.onchange=draw;
    for(const btn of screen.querySelectorAll('.record-toggle button'))btn.onclick=()=>{
      for(const b of btn.parentElement.children)b.setAttribute('aria-pressed',String(b===btn));
      if(btn.dataset.mode){
        find('#live-track').hidden=btn.dataset.mode!=='live';
        find('#sim-track').hidden=btn.dataset.mode!=='sim';
      }else{
        years=btn.dataset.years;
        render();
      }
    };
    render();
    document.title='推薦績效｜Atlas';
    syncChrome();
    window.scrollTo({top:0,behavior:'instant'});
  }


  function archive(){
    originalRoute(true);
    const archive=screen.querySelector('.weekly-archive');
    if(!archive)return;
    if(archive.querySelector('.weekly-actions')&&window.ATLAS_WEEKLY_ISSUES[0].picks){
      archive.querySelector('.weekly-actions').insertAdjacentHTML('beforeend','<a href="#selection">該期選股圖表 →</a>');
    }
    archive.previousElementSibling.innerHTML=`<a href="#">← 回首頁</a>　共 ${historyList.length+window.ATLAS_WEEKLY_ISSUES.length} 期　<a href="#performance">推薦績效 →</a>`;
    archive.insertAdjacentHTML('afterbegin',historyList.map(issue=>`<article class="brief-block"><div class="brief-top">
      <h2>${issue.date} 台美股選股週報</h2><a href="${archiveLink(issue.date)}">閱讀週報 →</a></div>
      <div class="weekly-actions">${issueFiles(issue.date)}</div><p>${h(issue.focus.join('　·　'))}</p><p>${h(issue.summary)}</p></article>`).join(''));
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
        <div class="pick-actions">${issueFiles(r.date)}<a href="#weekly">歷史週報</a>
        <a class="button" href="${view==='issue'?'#':archiveLink(r.date)}">${view==='issue'?'回首頁':'閱讀週報'} ${icon('arrow')}</a></div></div>
        ${r.etfs?'<button type="button" class="button ghost" id="jump-funds">衛星・生技醫療 ETF 比較 ↓</button>':''}
        ${main?homeWatch(r):''}
        ${main?focusBlock(r):view==='issue'?week(r):''}${fundPanel(r)}${view==='issue'?research(r):''}${ranking(r)}</section>`;
      if(main){
        originalRoute(true);
        const old=screen.querySelector('.picks')||screen.querySelector('.dashboard-intro');
        old.outerHTML=intro+'<div class="pick-other"><h2>產業研究</h2><a href="#explore/all">瀏覽所有公司 →</a></div>';
        bindFocus(r);
      }else screen.innerHTML=`<article class="page brief">${intro}</article>`;
      const jump=screen.querySelector('#jump-funds');
      if(jump)jump.onclick=()=>screen.querySelector('#funds').scrollIntoView({block:'start'});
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
    if(!['','home','stock','issue','rank','weekly','watchlist','performance'].includes(view))return originalRoute(initial);
    try{
      if(!historyList.length){
        [historyList,documents]=await Promise.all([
          json('reports/list.json'),json('manifest.json').catch(()=>[])
        ]);
      }
      if(revision!==number)return;
      if(view==='weekly')return archive();
      const key=view==='watchlist'||!date?historyList[0].date:date;
      if(!historyList.some(t=>t.date===key))throw Error('找不到週報');
      if(!reports.has(key))reports.set(key,await json('reports/'+key+'.json'));
      if(revision!==number)return;
      if(view==='performance'){
        const sim=await json('reports/simulation.json');
        if(revision===number)performancePage(reports.get(key),sim);
        return;
      }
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
