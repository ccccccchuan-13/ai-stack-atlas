"""Regression tests for reported and simulated holding periods. No network required."""
import json
from pathlib import Path
from unittest import TestCase, main
from publish import track_candidates
from replay import DATE, anniversary, results


def snapshot(day, bars, status='等待止穩'):
    stock=dict(symbol='TEST',currency='USD',status=status,low=95,high=105,close=bars[-1][1],
               date=bars[-1][0],bars=bars)
    return dict(date=day,stocks=[stock])


first=snapshot('2020-02-29',[['2020-02-28',100]],'可研究分批')
second=snapshot('2020-03-07',[['2020-02-28',100],['2020-03-02',102],['2020-03-06',104]],'可研究分批')


class TrackingTests(TestCase):
    def test_no_backdated_trade(self):
        self.assertNotIn('entry',track_candidates([first])[0])
        rows=track_candidates([first,second])
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]['start'],'2020-03-02')
        self.assertEqual(rows[0]['entry'],102)

    def test_split_and_horizons(self):
        adjusted=snapshot('2021-03-06',[['2020-03-06',52],['2021-03-02',60],['2021-03-05',61]])
        last=snapshot('2023-03-04',[['2021-03-05',61],['2023-03-02',45]])
        row=track_candidates([first,second,adjusted,last])[0]
        self.assertEqual(row['1']['stock'],17.65)
        self.assertEqual(row['3']['stock'],-11.76)

    def test_gap_does_not_create_a_trade(self):
        late=snapshot('2021-02-27',[['2021-02-26',62]])
        row=track_candidates([first,late])[0]
        self.assertTrue(row['gap'])
        self.assertNotIn('entry',row)

    def test_anniversary_and_calendar(self):
        self.assertEqual(anniversary(DATE('2020-02-29'),1),DATE('2021-02-28'))
        dates=list(map(DATE,['2020-07-02','2020-07-06','2021-07-06','2023-07-06']))
        stock=dict(zip(dates,[(90,),(100,),(130,),(85,)]))
        index=dict(zip(dates,[(95,),(100,),(110,),(150,)]))
        t=results(dates[0],stock,index,dates)
        self.assertEqual((t['1']['stock'],t['1']['spy'],t['3']['stock']),(30,10,-15))
        self.assertNotIn('1',results(dates[2],stock,index,dates))

    def test_snapshot(self):
        sim=json.loads((Path(__file__).parent/'reports/simulation.json').read_text())
        latest={}
        for e in sorted(sim['events'],key=lambda x:x['signal']):
            self.assertLess(e['filed'],e['signal'])
            self.assertLessEqual(e['low'],e['close'])
            self.assertLessEqual(e['close'],e['high'])
            self.assertGreaterEqual(e['technical'],40)
            self.assertGreaterEqual(e['quality'],55)
            if e['symbol'] in latest:
                self.assertGreaterEqual(DATE(e['signal']),anniversary(latest[e['symbol']],1))
            latest[e['symbol']]=DATE(e['signal'])
            if 'start' not in e:
                continue
            self.assertGreater(e['start'],e['signal'])
            for k in ['1','3']:
                if k not in e:
                    continue
                t=e[k]
                self.assertGreaterEqual(DATE(t['date']),anniversary(DATE(e['start']),int(k)))
                self.assertLessEqual(t['date'],sim['asOf'])
                self.assertAlmostEqual(100*(t['price']/e['entry']-1),t['stock'],delta=.015)


if __name__=='__main__':
    main()
