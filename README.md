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
