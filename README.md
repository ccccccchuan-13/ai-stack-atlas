# AI Stack Atlas

首頁包含最新「投資週報」；每期提供網頁閱讀、原始 Word 下載、資料基準日與歷史索引。原有公司頁、圖表、13F 與 Podcast 保留。

## 開啟與部署

本機直接開啟 `index.html`，並保留整個資料夾。

GitHub Pages：將本資料夾內的檔案上傳至儲存庫根目錄，再到 **Settings → Pages → Deploy from a branch**，選 `main` 與 `/(root)`，儲存後等待部署完成。實際網站連結以 Pages 頁面顯示為準。

[GitHub Pages 官方設定說明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 每週新增報告

需要 Python 3.10 以上，不需另外安裝套件。在本資料夾執行：

```text
python scripts/build-weekly-site.py "本週報告.docx" --issue-date YYYY-MM-DD --report-date YYYY-MM-DD --data-date "報告實際資料基準日"
```

發布日、報告日與資料基準日依該期原文填寫。可用 `--title`、`--description` 調整首頁文字，或用 `--companies avgo,amd,mrvl,spcx` 指定網站公司 ID。

程式會新增 `reports/日期.html`、保留 `reports/日期.docx`、更新 `reports/manifest.json` 與首頁；以前的期數不會移除。同一發布日重跑時，視為修訂該期。將異動檔案推送至 Pages 來源分支即可更新網站。

現有研究資料不會因為新增週報而自動刷新。這個網站沒有啟動自動撰稿或定期投資通知。

## 本期

- 發布：2026-12-14；報告日期：2026-12-12；價格及研究基準：2026-12-11 美東收盤。
- 保留 30 個表格、12 張圖表及原文來源連結。
- 原文提及的 Excel 模型未包含於這次提供的檔案。
