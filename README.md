# AI Stack Atlas

首頁顯示最新的台美股精選與雙策略排行。網站統一使用 GitHub Pages 的 main 分支根目錄。公司資料庫與歷史文章各自標示資料日期。

## 產生選股週報

以 Python 3.10 以上及 curl 執行。定時任務由站主的 ChatGPT 排程觸發，網站本身只讀取公開檔案。每次使用最新 main 建立乾淨工作目錄。

1. 執行 `python3 refresh.py`，依 `universe.csv` 抓取收盤日線與財報，輸出 `market-draft.json`。收盤行情取自 Yahoo Finance，台股核對證交所，季度財務和估值比率使用 Stock Analysis。來源格式、幣別、資料日期或樣本數不符時會列缺口。若有效排名少於 25 或任一市場少於 5 檔，停止更新。
2. 依草稿的 focus 和可核對公開資料整理本期研究。建立 `editorial.json`，欄位為當期 date、summary、outlook、analysis 和 sources。analysis 以 5 個股票代號為鍵，每檔填寫 reason、risk、trigger 三個字串。sources 是由來源名稱與 HTTPS 網址組成的二元素陣列清單。只使用公開資訊。
3. 執行 `python3 publish.py`，檢查 `reports/YYYY-MM-DD.json` 與 `reports/list.json`。相同日期會更新當期，跨期會計算前期精選的收盤變化。資料與編輯稿驗證通過後才將這兩個檔案一起提交。歷史頁以 `#issue/YYYY-MM-DD` 存取。
4. 本機可在站點根目錄執行 `python3 -m http.server 8000 --bind 127.0.0.1`。確認首頁、個股與歷史週報顯示正確，並於發布後核對線上資料日期。

## 分析口徑

預設 A 權重為基本面 50%、估值 35%、技術 15%。B 為 40%、40%、20%。完整公式見排行下方的「評分、試算區間與選股規則」。評分與價格區間為篩選假設，尚未回測。產業與公司範圍由 CSV 明列。加入美股時使用股票代號，台股使用上市公司數字代碼。

## 更新靜態頁面

保留 reports 目錄及首頁載入的 market.js 和 market.css。僅提交公開頁面所需檔案。

## 另行匯入 Word 歷史報告

在本資料夾執行（需要 Python 3.10 以上，無須另外安裝套件）：

```text
python build-weekly-site.py "本週報告.docx" --site-dir . --flat --issue-date YYYY-MM-DD --report-date YYYY-MM-DD --data-date "實際資料基準日"
```

日期依該期原文填寫。新增一期後，將更新的 `index.html`、`manifest.json` 與當期 HTML、DOCX 上傳至根目錄。以前期數保留；同一期發布日重跑視為修訂。

原有公司、13F 與 Podcast 內容保留。新增週報不會自動刷新其他研究資料。

## 推薦績效

電腦版 `#performance` 分為正式週報與歷史模擬。正式追蹤由 `publish.py` 每期讀取歷史公開週報，將 `candidates` 放進新一期的 JSON。第一期未含此欄位時，網頁直接從當期狀態列出符合條件者。每檔只計一年內首次「可研究分批」訊號，以發布後下一交易日收盤為起點。以週報的重疊日收盤價串接跨期漲跌，遇缺少重疊日期則中止，不以較晚價格代補。此欄與前五名每週價格比較分開。

歷史模擬為獨立、固定截至日的研究，不隨每週發布而改寫。重算時使用 Python 3.10 以上、curl 與新的站外快取目錄，執行 `python3 replay.py /path/to/new-cache`。若要驗算同一份輸入，可保留已下載的快取重跑。原始輸入來自 SEC Company Facts、股票代號對照表和 Yahoo Finance 最近十年日線。資料期間隨查詢時間移動，重跑請確認期間、各股可用週數、缺漏與拆股後價格後，再決定是否更新 `reports/simulation.json`。不將快取提交到 Git。用 `python3 -m unittest test_performance` 檢查日期、進場、缺漏、拆股及報酬。

每週末只使用訊號日前提交的 10-Q 與 10-K。近四季累計值由上年度加當年累計減去年同期累計取得，第四季由全年減前三季推算。單季營業利益率、近四季營收與自由現金流、每股數字可計算且日線滿 126 日才計分。財報標籤備選順序見 `replay.py`。自由現金流採營業現金流減資本支出，稀釋股數、營收及資本支出口徑可能與週報供應商不同。每股數字按拆股比例與歷史價格配對。進場、出場皆採拆股調整收盤，週年遇休市順延。比較標的為 SPY 同期股價漲跌，不含分紅與交易成本。

採現有美股清單回溯有存活者偏差，且多筆三年區間重疊。逐筆等權的累計漲跌無法視為投資組合年化報酬，也不能據此推論未來勝率。台股未納入此歷史樣本。
