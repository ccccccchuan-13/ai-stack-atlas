"""Dated ETF comparisons, separate from corporate valuation scores."""
import datetime as dt
import json
import re
from concurrent.futures import ThreadPoolExecutor
import refresh as r

FUNDS = {
    'UFO': ('太空衛星', 'Procure Space', '太空產業指數，涵蓋衛星通訊、定位與發射', .75, 'https://www.procureetfs.com/ufo/'),
    'MARS': ('太空衛星', 'Roundhill Space & Technology', '主動配置太空基礎設施、衛星與發射服務', .75, 'https://www.roundhillinvestments.com/etf/mars/'),
    'XBI': ('生技醫療', 'SPDR S&P Biotech', '修正等權，涵蓋大中小型生技公司', .35, 'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-biotech-etf-xbi'),
    'IBB': ('生技醫療', 'iShares Biotechnology', '美國掛牌生技股，觀察大型藥廠與研發進度', .44, 'https://www.ishares.com/us/products/239699/fund'),
    'XLV': ('生技醫療', 'Health Care Select Sector SPDR', '標普 500 醫療板塊，含製藥、器材與醫療服務', .08, 'https://www.ssga.com/us/en/intermediary/etfs/state-street-health-care-select-sector-spdr-etf-xlv')
}


def snapshot(cache, report):
    end = report['dates']['US']
    universe = {s['symbol'] for s in r.universe()}

    def prices(s):
        url = r.links(s)['chart']
        raw = json.loads(r.fetch(url, cache, s+'price'))['chart']['result'][0]
        if raw['meta']['symbol'] != s or raw['meta']['currency'] != 'USD':
            raise ValueError(s+' 幣別或代號錯誤')
        series = {dt.datetime.fromtimestamp(t,dt.timezone.utc).date().isoformat():round(p,2)
                  for t,p in zip(raw['timestamp'],raw['indicators']['quote'][0]['close']) if p and p>0}
        return {day:series[day] for day in sorted(series) if day<=end}

    base = prices('SPY')
    days = list(base)[-61:]
    if len(days)!=61 or days[-1]!=end:
        raise ValueError('SPY 缺收盤')

    def fund(s):
        series = prices(s) if s!='SPY' else base
        p = [series[day] for day in days]
        data = dict(symbol=s,close=p[-1],bars=p,chart=r.links(s)['chart'],
                    returns=[round(100*(p[-1]/p[-1-n]-1),2) for n in (5,20,60)],
                    drawdown=round(min(100*(v/max(p[:i+1])-1) for i,v in enumerate(p)),2))
        if s=='SPY':
            return data
        theme,name,style,fee,url = FUNDS[s]
        source = 'https://stockanalysis.com/etf/'+s.lower()+'/holdings/'
        page = r.fetch(source, cache, s+'holds')
        date = dt.datetime.strptime(re.search(r'Updated</span> (\w+ \d+, \d{4})',page)[1],'%b %d, %Y').date()
        if not 0 <= (dt.date.fromisoformat(report['date'])-date).days <= 15:
            raise ValueError(s+' 持股日期待核對')
        holdings = [[v[0],float(v[2].rstrip('%'))] for k,v in r.rows(page).items()
                    if k.isdigit() and int(k)<=20 and v[2].endswith('%')]
        if len(holdings)!=20 or not 0<sum(w for _,w in holdings)<=100.2:
            raise ValueError(s+' 持股欄位異常')
        return dict(**data,theme=theme,name=name,style=style,fee=fee,url=url,source=source,
                    updated=str(date),holdings=holdings,top5=round(sum(w for _,w in holdings[:5]),2),
                    overlap=[[t,w] for t,w in holdings if t in universe])

    with ThreadPoolExecutor(3) as pool:
        funds = list(pool.map(fund,FUNDS))
    return dict(days=days,benchmark=fund('SPY'),funds=funds,feeDate='2026-12-28')

