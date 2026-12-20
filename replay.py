"""Reconstruct US entry signals from historical SEC filings and market closes."""
from bisect import bisect_left
from collections import defaultdict
import datetime as dt
import json
import math
import sys
import time
from pathlib import Path
from refresh import universe, indicators, score, fetch

ROOT = Path(__file__).resolve().parent
TICKERS = 'https://www.sec.gov/files/company_tickers.json'
SEC = 'https://data.sec.gov/api/xbrl/companyfacts/CIK%010d.json'
CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=1d&range=10y&events=splits,div'


def inputs(cache):
    cache.mkdir(exist_ok=True, parents=True)
    tickers = {x['ticker']: x['cik_str'] for x in json.loads(fetch(TICKERS,cache,'company_tickers.json')).values()}
    for info in universe():
        symbol = info['symbol']
        if symbol.isdigit():
            continue
        cik = tickers[symbol]
        key = 'CIK%010d.json'%cik
        if not (cache/key).exists():
            time.sleep(.25)
        fetch(SEC%cik, cache, key)
        fetch(CHART%symbol, cache, symbol)
        print(symbol, flush=True)
        yield symbol, cik, cache/key



DATE = dt.date.fromisoformat
DAY = dt.timedelta(days=1)
FIELDS = {
    'rev': ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet',
            'RevenueFromContractWithCustomerIncludingAssessedTax'],
    'op': ['OperatingIncomeLoss'],
    'income': ['NetIncomeLossAvailableToCommonStockholdersDiluted', 'NetIncomeLoss',
               'NetIncomeLossAvailableToCommonStockholdersBasic', 'ProfitLoss'],
    'shares': ['WeightedAverageNumberOfDilutedSharesOutstanding'],
    'cash': ['NetCashProvidedByUsedInOperatingActivities'],
    'capex': ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets',
              'PaymentsToAcquireOtherPropertyPlantAndEquipment'],
}


def quotes(path):
    r=json.loads(path.read_text())['chart']['result'][0]
    if r['meta']['currency']!='USD' or r['meta']['symbol']!=path.name:
        raise ValueError(path)
    def day(t):
        return dt.datetime.fromtimestamp(t,dt.timezone.utc).date()
    bar=r['indicators']['quote'][0]
    prices={day(t):(p,v) for t,p,v in zip(r['timestamp'],bar['close'],bar['volume'])
            if p and p>0 and v is not None}
    splits={day(x['date']):x['numerator']/x['denominator']
            for x in r.get('events',{}).get('splits',{}).values()}
    return prices,splits


def filings(path):
    facts=json.loads(path.read_text())['facts']['us-gaap']
    by_filing=defaultdict(dict)
    for key,names in FIELDS.items():
        unit='shares' if key=='shares' else 'USD'
        for tag in names:
            for x in facts.get(tag,{}).get('units',{}).get(unit,[]):
                if x['form'] not in ('10-Q','10-K') or not x.get('start') or x['fp'] not in ('FY','Q1','Q2','Q3'):
                    continue
                by_filing[(DATE(x['filed']),x['accn'],x['fp'])].setdefault(
                    (DATE(x['start']),DATE(x['end'])),{}).setdefault(key,x['val'])
    data={}
    for (filed,acc,fp),periods in sorted(by_filing.items()):
        end=max(end for _,end in periods)
        if not 0<(filed-end).days<=120:
            continue
        for period,values in periods.items():
            data.setdefault(period,{}).update(values)
        yield filed,end,acc,fp,data


def statement(end,fp,data):
    # Match fiscal periods by their actual endpoints, including 52/53-week years.
    def period(stop,quarters):
        hits=[p for p in data if p[1]==stop and abs((p[1]-p[0]).days+1-91.31*quarters)<12]
        if len(hits)!=1:
            raise ValueError('period')
        return hits[0]
    n={'Q1':1,'Q2':2,'Q3':3,'FY':4}[fp]
    current=period(end,n)
    last=period(current[0]-DAY,4)
    def parallel(p):
        start,stop=p
        matches=[k for k in data if abs((start-k[0]).days-365)<=8 and abs((stop-k[1]).days-365)<=8]
        if len(matches)!=1:
            raise ValueError('prior year')
        return matches[0]
    prior=parallel(current)
    def trailing(key):
        if n==4:
            return data[current][key]
        if last[0]!=prior[0]:
            raise ValueError('fiscal year')
        return data[current][key]+data[last][key]-data[prior][key]
    def quarter(stop,key):
        if n<4:
            return data[period(stop,1)][key]
        annual=period(stop,4)
        ytd=[p for p in data if p[0]==annual[0] and 80<=(stop-p[1]).days<=103]
        if len(ytd)!=1:
            raise ValueError('Q4')
        return data[annual][key]-data[ytd[0]][key]
    sales=quarter(end,'rev')
    previous=quarter(prior[1],'rev')
    ttm=trailing('rev')
    shares=data[period(end,1) if n<4 else current]['shares']
    if min(sales,previous,ttm,shares)<=0 or trailing('capex')<0:
        raise ValueError('units')
    free=trailing('cash')-trailing('capex')
    return dict(yoy=round(100*(sales/previous-1),2),op=round(100*quarter(end,'op')/sales,2),
                fcf=free,fcfMargin=round(100*free/ttm,2),shares=shares,income=trailing('income'))


def timeline(path,splits):
    rows=[]
    for filed,end,acc,fp,data in filings(path):
        row=None
        try:
            item=statement(end,fp,data)
            # Use the same split-adjusted units as the historical price series.
            # A split after quarter end but before filing makes share units ambiguous.
            if not any(end<date<=filed for date in splits):
                scale=math.prod(v for date,v in splits.items() if date>filed)
                shares=item.pop('shares')*scale
                row=dict(**item,eps=item['income']/shares,fcfShare=item['fcf']/shares,
                         filed=str(filed),period=str(end),acc=acc)
        except (KeyError,ValueError,ZeroDivisionError):
            pass
        rows.append((filed,end,row))
    return rows


def anniversary(start,years):
    try:
        return start.replace(year=start.year+years)
    except ValueError:
        return start.replace(year=start.year+years,day=28)


def results(day,prices,spy,calendar):
    i=bisect_left(calendar,day)+1
    if i>=len(calendar):
        return {}
    start=calendar[i]
    if start not in prices:
        return {'gap':True}
    out={'start':str(start),'entry':round(prices[start][0],4)}
    for years in (1,3):
        target=anniversary(start,years)
        j=bisect_left(calendar,target)
        if j>=len(calendar):
            continue
        stop=calendar[j]
        if stop not in prices:
            out['gap']=True
            continue
        def change(series):
            return round((series[stop][0]/series[start][0]-1)*100,2)
        out[str(years)]={'date':str(stop),'price':round(prices[stop][0],4),
                         'stock':change(prices),'spy':change(spy)}
    return out


def build(cache):
    cache.mkdir(exist_ok=True, parents=True)
    fetch(CHART%'SPY',cache,'SPY')
    spy,_=quotes(cache/'SPY')
    calendar=sorted(spy)
    assert len(calendar)>2200 and max((b-a).days for a,b in zip(calendar,calendar[1:]))<=7
    # Use complete calendar weeks only. Signals are computed after Friday's close.
    weeks=[i for i,d in enumerate(calendar) if d>=DATE('2018-01-01') and
           (d.weekday()==4 or (i+1<len(calendar) and calendar[i+1].weekday()<d.weekday()))]
    events=[]
    coverage={}
    for symbol,cik,path in inputs(cache):
        prices,splits=quotes(cache/symbol)
        statements=timeline(path,splits)
        covered=0
        next_allowed=calendar[0]
        k=-1
        for i in weeks:
            day=calendar[i]
            while k+1<len(statements) and statements[k+1][0]<day:
                k+=1
            if k<0 or not statements[k][2] or (day-statements[k][1]).days>180:
                continue
            window=calendar[i-125:i+1]
            if len(window)!=126 or any(d not in prices for d in window):
                continue
            closes,volumes=zip(*(prices[d] for d in window))
            factor=math.prod(v for d,v in splits.items() if d>day)
            original=[p*factor for p in closes]
            row=statements[k][2].copy()
            row.update(indicators(original,volumes))
            row.update(close=round(original[-1],2),change=round((original[-1]/original[-6]-1)*100,2),
                       eps=round(row['eps']*factor,2),fcfShare=round(row['fcfShare']*factor,2))
            score(row)
            covered+=1
            if row['status']!='可研究分批' or day<next_allowed:
                continue
            next_allowed=anniversary(day,1)
            events.append(dict(symbol=symbol,cik=cik,signal=str(day),filed=row['filed'],period=row['period'],
                               acc=row['acc'],quality=row['quality'],technical=row['technical'],
                               close=round(row['close']/factor,4),low=round(row['low']/factor,4),
                               high=round(row['high']/factor,4),**results(day,prices,spy,calendar)))
        coverage[symbol]=covered
    return dict(asOf=str(calendar[-1]),first=str(calendar[weeks[0]]),weeks=len(weeks),
                coverage=coverage,events=sorted(events,key=lambda x:x['signal'],reverse=True))


if __name__=='__main__':
    replay=build(Path(sys.argv[1]))
    (ROOT/'reports'/'simulation.json').write_text(json.dumps(replay,allow_nan=False,separators=(',',':'))+'\n')
