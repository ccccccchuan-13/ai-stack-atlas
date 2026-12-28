"""Build a dated, public Atlas report from public market data only."""
import csv
import datetime as dt
import html
import json
import math
import os
from pathlib import Path
import re
import statistics
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent
TAIPEI = dt.timezone(dt.timedelta(hours=8))
TWSE = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'
AGENT = 'Atlas Research (+https://ccccccchuan-13.github.io/ai-stack-atlas/)'


def fetch(url, cache, key):
    path = cache / key
    if not path.exists():
        result = subprocess.run(['curl', '-fsSL', '--max-time', '18', '--retry', '1',
                                 '-A', AGENT, url], capture_output=True, timeout=46)
        if result.returncode:
            raise ValueError(key + ' ' + result.stderr.decode(errors='replace')[:85])
        path.write_bytes(result.stdout)
    return path.read_text(encoding='utf-8-sig')


def links(symbol):
    tw = symbol.isdigit()
    site = 'https://stockanalysis.com/' + ('quote/tpe/' if tw else 'stocks/') + symbol.lower()
    quote = symbol + ('.TW' if tw else '')
    return dict(chart='https://query1.finance.yahoo.com/v8/finance/chart/' + quote + '?interval=1d&range=6mo',
                financial=site + '/financials/?p=quarterly', stats=site + '/statistics/')


def download(info, cache):
    errors = []
    for kind, url in links(info['symbol']).items():
        try:
            fetch(url, cache, info['symbol'] + '-' + kind)
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            errors.append(str(error))
    if errors:
        print(info['symbol'], errors, flush=True)


def universe():
    with (ROOT / 'universe.csv').open(encoding='utf-8') as f:
        return list(csv.DictReader(f))


def collect(cache):
    fetch(TWSE, cache, 'twse')
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda entry: download(entry, cache), universe()))


def rows(page):
    result = {}
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', page, re.S):
        cells = [' '.join(html.unescape(re.sub('<[^>]*>', ' ', x)).split())
                 for x in re.findall(r'<t[hd]\b[^>]*>(.*?)</t[hd]>', row, re.S)]
        if len(cells) > 1:
            result.setdefault(cells[0], cells[1:])
    return result


def number(value):
    clean = value.replace(',', '').replace('$', '').replace('%', '').replace('−','-')
    if re.fullmatch(r'-?\d+(?:\.\d+)?', clean):
        return float(clean)
    return None


def read_financials(fin, stats, close, currency, today):
    if 'millions ' + currency not in fin:
        raise ValueError('財報幣別或單位待核對')
    data = rows(fin)
    values = rows(stats)
    dates = [dt.datetime.strptime(' '.join(t.split()[-3:]), '%b %d, %Y').date()
             for t in data['Period Ending'][:5]]
    if not 0 <= (today - dates[0]).days <= 180 or len(dates) < 5:
        raise ValueError('財報期間不足或過期')
    if any(not 65 <= (a-b).days <= 115 for a,b in zip(dates,dates[1:])):
        raise ValueError('財季不連續')

    def field(label):
        return number(values.get(label, [''])[0])

    def series(label):
        key = next(key for key in data if key==label or key.startswith(label+' '+label+' Growth'))
        return [number(value) for value in data[key][:5]]

    revenue = series('Revenue')
    if not all(x and x>0 for x in revenue):
        raise ValueError('營收資料不完整')
    eps = field('Earnings Per Share (EPS)')
    pe = field('PE Ratio')
    if pe and eps and eps>0 and abs(pe*eps/close-1)>.055:
        raise ValueError('本益比與收盤價待核對')
    op = series('Operating Margin')[0]
    fcf = series('Free Cash Flow')
    if op is None or None in fcf[:4]:
        raise ValueError('缺營業利益率或現金流')
    return dict(period=dates[0].isoformat(), revenue=revenue[0],
                quarters=[[day.isoformat(),v] for day,v in reversed(list(zip(dates,revenue)))],
                yoy=round(100*(revenue[0]/revenue[4]-1),2), gross=series('Gross Margin')[0],
                op=op, eps=eps, fcf=round(sum(fcf[:4]),2), fcfMargin=round(100*sum(fcf[:4])/sum(revenue[:4]),2),
                fcfShare=field('FCF Per Share'), peg=field('PEG Ratio'), pe=pe, forward=field('Forward PE'))


def ema(seq, length):
    result = [statistics.mean(seq[:length])]
    for value in seq[length:]:
        result.append(result[-1]+2/(length+1)*(value-result[-1]))
    return result


def indicators(prices, volumes):
    delta = [b-a for a,b in zip(prices,prices[1:])]
    up = statistics.mean(max(d,0) for d in delta[:14])
    down = statistics.mean(max(-d,0) for d in delta[:14])
    for change in delta[14:]:
        up = (13*up+max(change,0))/14
        down = (13*down+max(-change,0))/14
    slow = ema(prices,26)
    diff = [fast-base for fast,base in zip(ema(prices,12)[-len(slow):],slow)]
    avg = statistics.mean(volumes[-21:-1])
    return dict(rsi=round(100*up/(up+down) if up+down else 50,1),
                macd=round(diff[-1],3), signal=round(ema(diff,9)[-1],3),
                ma20=round(statistics.mean(prices[-20:]),2),ma60=round(statistics.mean(prices[-60:]),2),
                volume=volumes[-1],volRatio=round(volumes[-1]/avg,2) if avg else None)


def roc(text):
    return dt.date(int(text[:3])+1911,int(text[3:5]),int(text[5:]))


def stock(info,cache,twse,today):
    symbol=info['symbol']
    urls=links(symbol)
    def read(kind):
        return (cache/(symbol+'-'+kind)).read_text(encoding='utf-8-sig')
    market='TW' if symbol.isdigit() else 'US'
    currency='TWD' if market=='TW' else 'USD'
    raw=json.loads(read('chart'))['chart']['result'][0]
    if raw['meta']['currency']!=currency or raw['meta']['symbol']!=symbol+('.TW' if market=='TW' else ''):
        raise ValueError('股票或幣別不符')
    quote=raw['indicators']['quote'][0]
    bars=[(dt.datetime.fromtimestamp(t,dt.timezone.utc).date(),p,v)
          for t,p,v in zip(raw['timestamp'],quote['close'],quote['volume']) if p and p>0 and v is not None]
    if len(bars)<65 or not 0<=(today-bars[-1][0]).days<=6:
        raise ValueError('日線不足或過期')
    dates,prices,volumes=zip(*bars)
    close=round(prices[-1],2)
    if market=='TW':
        official=twse[symbol]
        if roc(official['Date'])!=dates[-1] or abs(float(official['ClosingPrice'])-close)>.01:
            raise ValueError('與證交所交易日或收盤價不一致')
        urls['exchange']=TWSE
    fundamental=read_financials(read('financial'),read('stats'),close,currency,today)
    return dict(**info, **fundamental, **indicators(prices,volumes), close=close,market=market,
                currency=currency,date=dates[-1].isoformat(),urls=urls,
                change=round(100*(close/prices[-6]-1),2),
                bars=[[d.isoformat(),round(p,2)] for d,p,_ in bars[-60:]])


def clipped(value):
    return max(0,min(100,value))


def score(row):
    growth=row['yoy']
    close=row['close']
    quality=round(.4*clipped(50+growth)+.3*clipped(2.5*row['op'])+.3*clipped(3.33*row['fcfMargin']),1)
    technical=20*(close>=row['ma60'])+20*(row['ma20']>=row['ma60'])+20*(row['macd']>=row['signal'])
    technical+=25 if 40<=row['rsi']<=65 else 10 if 30<=row['rsi']<=75 else 0
    technical+=15 if row['volRatio'] and row['volRatio']>=1 and row['change']>0 else 0
    row.update(quality=quality,technical=technical)
    if min(row['op'],row['eps'] or 0,row['fcfShare'] or 0,row['fcf'])<=0:
        row.update(status='等待獲利與現金流轉正')
        return
    g=max(0,min(.15,growth/200))
    cash=row['fcfShare']
    projected=[cash*((1+g)/1.11)**year for year in range(1,6)]
    dcf=sum(projected)+projected[-1]*1.03/(.11-.03)
    multiple=16+g*100
    pe_model=multiple*row['eps']
    fair=.6*pe_model+.4*dcf
    valuation=round(clipped(50+100*(fair/close-1)),1)
    a=round(.50*quality+.35*valuation+.15*technical,1)
    b=round(.40*quality+.40*valuation+.20*technical,1)
    low,high=round(fair*.75,2),round(fair*.90,2)
    if growth<=0 or quality<55 or max(dcf,pe_model)>2*min(dcf,pe_model) or close<low:
        status='重核基本面'
    elif close>high:
        status='等待回檔'
    elif technical<40:
        status='等待止穩'
    else:
        status='可研究分批'
    row.update(g=round(g*100,3),multiple=round(multiple,3),dcf=round(dcf,2),peModel=round(pe_model,2),
               fair=round(fair,2),low=low,high=high,valuation=valuation,a=a,b=b,status=status)


def build(cache,today):
    twse={r['Code']:r for r in json.loads((cache/'twse').read_text(encoding='utf-8-sig'))}
    errors=[]
    stocks=[]
    for info in universe():
        try:
            row=stock(info,cache,twse,today)
            score(row)
            stocks.append(row)
        except (OSError, ValueError, TypeError, KeyError, IndexError, StopIteration, ArithmeticError) as exc:
            msg=str(exc) if isinstance(exc,ValueError) and not isinstance(exc,json.JSONDecodeError) else ''
            errors.append({**info,'reason':msg if msg and not msg.isascii() else '資料缺漏或格式待核對'})
    dates={m:max((row['date'] for row in stocks if row['market']==m),default=None) for m in ['TW','US']}
    eligible=[]
    for row in stocks:
        if row['date']!=dates[row['market']]:
            errors.append({k:row[k] for k in ('symbol','name','sector')}|{'reason':'收盤日期落後同市場'})
        else:
            eligible.append(row)
    ranked=sorted([row for row in eligible if 'a' in row],key=lambda x:(-x['a'],x['symbol']))
    if len(ranked)<25 or any(sum(row['market']==m for row in ranked)<5 for m in dates):
        raise ValueError('有效排名不足，保留上期網站')
    return dict(date=today.isoformat(),dates=dates,universe=len(universe()),stocks=eligible,errors=errors,
                focus=[r['symbol'] for r in ranked[:5]])


if __name__=='__main__':
    today=dt.datetime.now(TAIPEI).date()
    with tempfile.TemporaryDirectory() as folder:
        cache=Path(folder)
        collect(cache)
        report=build(cache,today)
        import etfs
        try:
            report['etfs']=etfs.snapshot(cache,report)
        except (ValueError, KeyError, OSError, TypeError, IndexError, AttributeError, subprocess.TimeoutExpired) as exc:
            print('ETF 資料未通過檢查，本期暫不列出',exc)
    target=ROOT/'market-draft.json'
    target.write_text(json.dumps(report,ensure_ascii=False,allow_nan=False,indent=2))
    print('完成選股草稿',report['date'],report['dates'],report['focus'],len(report['errors']))
