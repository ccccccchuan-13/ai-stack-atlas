"""Publish a supplied DOCX as an archived HTML issue; no financial content invented.

Only Python's standard library is needed. Original DOCX bytes are preserved.
"""
import argparse
import base64
import hashlib
import html
import json
import mimetypes
from pathlib import Path
import posixpath
import re
import shutil
import xml.etree.ElementTree as ET
import zipfile

W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
A='http://schemas.openxmlformats.org/drawingml/2006/main'
NS={'w':W,'r':R,'a':A}
def q(name): return '{'+W+'}'+name
def esc(value): return html.escape(str(value),quote=True)

class Report:
    def __init__(self, source):
        self.z=zipfile.ZipFile(source)
        self.root=ET.fromstring(self.z.read('word/document.xml'))
        rel=ET.fromstring(self.z.read('word/_rels/document.xml.rels'))
        self.rels={r.get('Id'):r.attrib for r in rel}
        self.toc=[];self.images=set();self.tables=0;self.paragraphs=0;self.links=0
        self.all_text=[''.join(t.text or '' for t in p.findall('.//w:t',NS)) for p in self.root.findall('.//w:body/w:p',NS)]

    def safe_link(self, url):
        return url if url.startswith(('https://','http://','mailto:','#')) else None

    def inline(self, node):
        tag=node.tag
        if tag==q('del'): return ''
        if tag==q('t'): return esc(node.text or '')
        if tag==q('tab'): return '　'
        if tag==q('br'): return '<br>' if node.get(q('type'))!='page' else ''
        if tag==q('bookmarkStart'):
            name=node.get(q('name'),'')
            return '<span id="'+esc(name)+'"></span>' if name else ''
        if tag==q('hyperlink'):
            rel=self.rels.get(node.get('{'+R+'}id'),{})
            url=rel.get('Target') or ('#'+node.get(q('anchor')) if node.get(q('anchor')) else '')
            content=''.join(self.inline(c) for c in node)
            if self.safe_link(url):
                self.links+=1
                return '<a href="'+esc(url)+'"'+(' target="_blank" rel="noopener"' if not url.startswith('#') else '')+'>'+content+'</a>'
            return content
        if tag==q('drawing') or tag==q('pict'):
            images=[]
            ids=[b.get('{'+R+'}embed') for b in node.findall('.//a:blip',NS)]
            for rid in ids:
                target=self.rels.get(rid,{}).get('Target','')
                path=posixpath.normpath(posixpath.join('word',target))
                if not path.startswith('word/media/') or path not in self.z.namelist(): continue
                self.images.add(path)
                mime=mimetypes.guess_type(path)[0] or 'image/png'
                data=base64.b64encode(self.z.read(path)).decode('ascii')
                images.append('<img class="report-figure" loading="lazy" src="data:'+mime+';base64,'+data+'" alt="原報告圖表 '+str(len(self.images))+'">')
            return ''.join(images)
        if tag==q('r'):
            content=''.join(self.inline(c) for c in node if c.tag!=q('rPr'))
            props=node.find('w:rPr',NS)
            if props is not None:
                if props.find('w:b',NS) is not None and props.find('w:b',NS).get(q('val')) not in ['0','false']: content='<strong>'+content+'</strong>'
                if props.find('w:i',NS) is not None: content='<em>'+content+'</em>'
                color=props.find('w:color',NS)
                if color is not None and re.fullmatch('[a-fA-F0-9]{6}',color.get(q('val'),'')):
                    content='<span style="color:#'+color.get(q('val'))+'">'+content+'</span>'
            return content
        if tag in [q('instrText'),q('pPr'),q('rPr'),q('sectPr')]: return ''
        return ''.join(self.inline(c) for c in node)

    def paragraph(self,p,cell=False):
        self.paragraphs+=1
        content=''.join(self.inline(c) for c in p)
        if not content.strip(): return ''
        style=p.find('w:pPr/w:pStyle',NS)
        style=style.get(q('val'),'') if style is not None else ''
        plain=''.join(t.text or '' for t in p.findall('.//w:t',NS))
        if style.startswith('Heading'):
            level=min(int(style[-1])+1,6)
            identity='section-'+str(self.paragraphs)
            self.toc.append((level,identity,plain))
            return f'<h{level} id="{identity}">{content}</h{level}>'
        if style=='Title': return '<h1>'+content+'</h1>'
        css='caption' if style=='Caption' else ''
        if p.find('w:pPr/w:numPr',NS) is not None: css+=' list-item'
        return '<p'+(' class="'+css.strip()+'"' if css else '')+'>'+content+'</p>'

    def table(self,table):
        self.tables+=1
        rows=[]
        for tr in table.findall('w:tr',NS):
            cells=[];column=0
            for tc in tr.findall('w:tc',NS):
                span=tc.find('w:tcPr/w:gridSpan',NS)
                span=int(span.get(q('val'),'1')) if span is not None else 1
                merge=tc.find('w:tcPr/w:vMerge',NS)
                cells.append(dict(node=tc,column=column,span=span,merge=merge.get(q('val'),'continue') if merge is not None else None))
                column+=span
            rows.append(cells)
        output=[]
        for i,row in enumerate(rows):
            cells=[]
            for c in row:
                if c['merge']=='continue': continue
                rowspan=1
                if c['merge']=='restart':
                    for nextrow in rows[i+1:]:
                        after=next((x for x in nextrow if x['column']==c['column']),None)
                        if not after or after['merge']!='continue': break
                        rowspan+=1
                tag='th' if i==0 else 'td'
                attrs=(' colspan="'+str(c['span'])+'"' if c['span']>1 else '')+(' rowspan="'+str(rowspan)+'"' if rowspan>1 else '')
                cells.append('<'+tag+attrs+'>'+''.join(self.block(n,True) for n in c['node'] if n.tag!=q('tcPr'))+'</'+tag+'>')
            output.append('<tr>'+''.join(cells)+'</tr>')
        return '<div class="table-wrap"><table><thead>'+output[0]+'</thead><tbody>'+''.join(output[1:])+'</tbody></table></div>'

    def block(self,node,cell=False):
        if node.tag==q('p'): return self.paragraph(node,cell)
        if node.tag==q('tbl'): return self.table(node)
        return ''

    def render(self): return ''.join(self.block(n) for n in self.root.find('w:body',NS))

CSS='''*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:80px}body{margin:0;color:#23304b;background:#f4f6fa;font:16px/1.85 system-ui,-apple-system,"Segoe UI","Microsoft JhengHei",sans-serif}a{color:#295cbc;text-underline-offset:3px}header{position:sticky;top:0;z-index:5;background:#ffffffed;border-bottom:1px solid #dce2ee;padding:13px 5%;display:flex;align-items:center;justify-content:space-between;gap:15px;backdrop-filter:blur(12px)}header a{text-decoration:none}.layout{display:grid;grid-template-columns:250px minmax(0,1fr);max-width:1380px;margin:32px auto;gap:28px;padding:0 24px}aside{position:sticky;top:80px;align-self:start;max-height:calc(100vh - 105px);overflow:auto;font-size:13px}aside a{display:block;padding:6px 0;color:#5b6883;text-decoration:none}main{min-width:0;background:white;border:1px solid #e1e6ef;border-radius:16px;padding:40px 45px}h1{font-size:32px;line-height:1.4;margin:12px 0 22px}h2{font-size:24px;border-top:1px solid #dfe5ef;padding-top:24px;margin-top:40px;line-height:1.5}h3{font-size:19px;margin-top:28px;line-height:1.6}p{margin:12px 0}.caption{font-size:13px;color:#667187;line-height:1.8}.list-item{padding-left:20px;position:relative}.list-item:before{content:"•";position:absolute;left:0}.issue-meta{padding:18px;background:#f0f5ff;border-radius:10px;font-size:13px}.eyebrow{text-transform:uppercase;letter-spacing:.16em;color:#5072ae;font-size:12px}.report-figure{display:block;max-width:100%;height:auto;margin:24px auto}.table-wrap{max-width:100%;overflow:auto;margin:20px 0;border:1px solid #dfe4ef;border-radius:9px}table{border-collapse:collapse;width:100%;font-size:13px;line-height:1.65}th,td{padding:10px 12px;border-bottom:1px solid #e1e6ef;border-right:1px solid #e1e6ef;vertical-align:top;min-width:95px}th{background:#edf2fa;font-weight:650}td p,th p{margin:2px 0}tr:nth-child(even) td{background:#fafbfd}footer{font-size:13px;color:#667187;margin-top:32px;border-top:1px solid #ddd;padding-top:16px}@media(max-width:900px){.layout{display:block;margin-top:18px;padding:0 12px}aside{position:static;max-height:260px;margin:0 0 18px;padding:15px;background:white;border-radius:12px}main{padding:24px 20px}h1{font-size:27px}header{padding:12px 18px;font-size:13px}}@media print{header,aside{display:none}.layout{display:block;margin:0;padding:0}main{border:0;padding:0}body{background:white;font-size:11pt}.table-wrap{overflow:visible}h2,h3{break-after:avoid}.report-figure{max-height:90vh;break-inside:avoid}}'''

def build(args):
    source=Path(args.source).resolve();site=Path(args.site_dir).resolve();site.mkdir(parents=True,exist_ok=True)
    reports=site if args.flat else site/'reports';reports.mkdir(exist_ok=True)
    manifest_path=reports/'manifest.json'
    manifest=json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else []
    base=Path(args.base_html).resolve() if args.base_html else site/'index.html'
    if not base.exists(): raise SystemExit('Provide --base-html with the existing Atlas HTML.')
    report=Report(source);content=report.render()
    report_date=args.report_date or '依原文'
    issue=dict(date=args.issue_date,title=args.title or next((t for t in report.all_text if t.strip()),'投資研究'),
               reportDate=report_date,dataDate=args.data_date or '依原文',
               description=args.description or '本期整理研究公司的財務、研發、資本支出、估值與待追蹤事項。',
               companies=args.companies.split(','),url=('' if args.flat else 'reports/')+args.issue_date+'.html',download=('' if args.flat else 'reports/')+args.issue_date+'.docx',
               sourceSHA256=hashlib.sha256(source.read_bytes()).hexdigest(),tables=report.tables,figures=len(report.images))
    toc=''.join('<a href="#'+identity+'">'+esc(title)+'</a>' for level,identity,title in report.toc if level==2)
    page='<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>投資週報 '+args.issue_date+'｜AI Stack Atlas</title><style>'+CSS+'</style></head><body><header><a href="../index.html#home">← AI Stack Atlas 首頁</a><a href="'+args.issue_date+'.docx" download>下載 Word 原檔 ↓</a></header><div class="layout"><aside aria-label="本期目錄"><strong>投資週報 '+args.issue_date+'</strong>'+toc+'</aside><main><p class="eyebrow">Investment Weekly</p><section class="issue-meta">發布日 '+esc(args.issue_date)+'　報告日期 '+esc(report_date)+'　資料截至 '+esc(issue['dataDate'])+'<br>由使用者提供的審閱最終版轉為網頁，保留原文修訂標示、圖表與來源。估值是報告當時的研究假設，不是即時價格。原文提及的 Excel 模型未包含在這次上傳中。</section>'+content+'<footer><a href="../index.html#weekly">查看歷史週報 →</a>　<a href="'+args.issue_date+'.docx" download>下載原始報告</a></footer></main></div></body></html>'
    if args.flat: page=page.replace('href="../index.html#','href="index.html#')
    (reports/(args.issue_date+'.html')).write_text(page,encoding='utf-8')
    shutil.copyfile(source,reports/(args.issue_date+'.docx'))
    manifest=[m for m in manifest if m['date']!=args.issue_date]+[issue]
    manifest.sort(key=lambda m:m['date'],reverse=True)
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    raw=base.read_text(encoding='utf-8')
    raw=re.sub(r'<!-- ATLAS_WEEKLY_START -->[\s\S]*?<!-- ATLAS_WEEKLY_END -->','',raw)
    raw=raw.replace('if(!location.hash)location.hash="#podcast";','')
    js=Path(__file__).with_name('weekly-home.js').read_text(encoding='utf-8')
    data=json.dumps(manifest,ensure_ascii=False).replace('<','\\u003c')
    injection='<!-- ATLAS_WEEKLY_START --><script>window.ATLAS_WEEKLY_ISSUES='+data+';</script><script>'+js+'</script><!-- ATLAS_WEEKLY_END -->'
    raw=raw.replace('</body>',injection+'</body>')
    (site/'index.html').write_text(raw,encoding='utf-8')
    (site/'.nojekyll').write_text('',encoding='utf-8')
    scripts=site if args.flat else site/'scripts';scripts.mkdir(exist_ok=True)
    for path in [Path(__file__),Path(__file__).with_name('weekly-home.js')]:
        dest=scripts/path.name
        if path.resolve()!=dest.resolve(): shutil.copyfile(path,dest)
    print(json.dumps(dict(site=str(site),issue=args.issue_date,tables=report.tables,images=len(report.images),sourceLinks=report.links,paragraphs=report.paragraphs,issues=len(manifest),docxSHA256=issue['sourceSHA256']),ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source');parser.add_argument('--site-dir',default=str(Path(__file__).resolve().parent.parent))
    parser.add_argument('--base-html');parser.add_argument('--issue-date',required=True)
    parser.add_argument('--flat',action='store_true',help='Keep all website and maintenance files in the repository root.')
    parser.add_argument('--report-date');parser.add_argument('--data-date');parser.add_argument('--title');parser.add_argument('--description')
    parser.add_argument('--companies',default='avgo,amd,mrvl,spcx')
    build(parser.parse_args())
