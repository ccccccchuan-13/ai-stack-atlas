"""Validate public editorial copy and atomically stage the weekly files for one Git commit."""
import datetime as dt
import json
from pathlib import Path
from urllib.parse import urlsplit
from refresh import TAIPEI

ROOT=Path(__file__).resolve().parent
OUT=ROOT/'reports'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(path,data):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n',encoding='utf-8')
    tmp.replace(path)


def checked(value):
    if not isinstance(value,str) or not value.strip() or len(value)>800:
        raise ValueError('檢查公開週報文字')
    return value.strip()


def prepare(report,editorial):
    day=dt.datetime.now(TAIPEI).date().isoformat()
    if report['date']!=day or editorial['date']!=day:
        raise ValueError('資料日期或編輯稿日期已過期')
    if set(report['focus'])!=set(editorial['analysis']) or len(report['focus'])!=5:
        raise ValueError('公開研究須涵蓋當期五檔')
    report['summary']=checked(editorial['summary'])
    report['outlook']=checked(editorial['outlook'])
    report['analysis']={}
    for symbol in report['focus']:
        section=editorial['analysis'][symbol]
        report['analysis'][symbol]={k:checked(section[k]) for k in ['reason','risk','trigger']}
    report['sources']=[]
    for label,url in editorial.get('sources',[]):
        if urlsplit(url).scheme!='https' or not urlsplit(url).hostname:
            raise ValueError('檢查來源連結')
        report['sources'].append([checked(label),checked(url)])
    return report


def track_candidates(issues):
    """Replay public snapshots in order, chaining overlapping closes across splits."""
    from replay import anniversary, DATE
    events=[]
    allowed={}
    for report in issues:
        issue=DATE(report['date'])
        stocks={s['symbol']:s for s in report['stocks']}
        for event in events:
            s=stocks.get(event['symbol'])
            if not s or '3' in event or event.get('gap'):
                continue
            bars={d:p for d,p in s['bars'] if p and p>0}
            if not bars:
                continue
            if not event.get('start'):
                days=sorted(d for d in bars if d>event['issue'])
                if not days:
                    continue
                if min(bars)>event['signal'] or (DATE(days[0])-DATE(event['issue'])).days>14:
                    event['gap']=True
                    continue
                event.update(start=days[0],entry=bars[days[0]],asOf=days[0],factor=1.)
            base=bars.get(event['asOf'])
            if not base:
                event['gap']=True
                continue
            for years in (1,3):
                target=anniversary(DATE(event['start']),years)
                if str(years) in event:
                    continue
                end=min((day for day in bars if DATE(day)>=target),default=None)
                if end:
                    if (DATE(end)-target).days>14:
                        event['gap']=True
                        break
                    event[str(years)]=dict(date=end,stock=round(100*(event['factor']*bars[end]/base-1),2))
            last=max(bars)
            event.update(asOf=last,factor=event['factor']*bars[last]/base)
        for s in report['stocks']:
            symbol=s['symbol']
            if s['status']!='可研究分批' or not s['low']<=s['close']<=s['high']:
                continue
            if symbol in allowed and DATE(s['date'])<allowed[symbol]:
                continue
            events.append(dict(issue=str(issue),signal=s['date'],symbol=symbol,currency=s['currency']))
            allowed[symbol]=anniversary(DATE(s['date']),1)
    return list(reversed(events))



def publish():
    report=prepare(read(ROOT/'market-draft.json'),read(ROOT/'editorial.json'))
    OUT.mkdir(exist_ok=True)
    listing=OUT/'list.json'
    history=read(listing) if listing.exists() else []
    date=report['date']
    if history and history[0]['date']>date:
        raise ValueError('日期倒退')
    previous=next((item for item in history if item['date']<date),None)
    if previous:
        prior=read(OUT/(previous['date']+'.json'))
        if any(report['dates'][market]<prior['dates'][market] for market in ['TW','US']):
            raise ValueError('交易日倒退')
        prices={row['symbol']:row for row in report['stocks']}
        report['tracking']=[]
        for row in prior['stocks']:
            symbol=row['symbol']
            if symbol in prior['focus'] and symbol in prices:
                report['tracking'].append(dict(symbol=symbol,old=row['close'],date=row['date'],
                                               new=prices[symbol]['close'],currency=row['currency']))
    prior_dates=sorted(r['date'] for r in history if r['date']<date)
    def issues():
        for day in prior_dates:
            yield read(OUT/(day+'.json'))
        yield report
    report['candidates']=track_candidates(issues())
    issue={k:report[k] for k in ['date','dates','summary','focus']}
    save(OUT/(date+'.json'),report)
    save(listing,[issue]+[r for r in history if r['date']!=date])
    print(date,report['focus'],len(history))


if __name__=='__main__':
    publish()
