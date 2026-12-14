# AI Stack Atlas

這一版配合 GitHub 儲存庫目前的上傳方式：所有檔案放在根目錄。首頁、週報全文、Word 下載與歷史週報連結使用相同結構。

## 更新網站

將本資料夾內的全部檔案上傳至 `ai-stack-atlas` 儲存庫根目錄，按 Commit changes。保留既有的 GitHub Pages 設定，部署後即可更新。

## 每週新增週報

在本資料夾執行（需要 Python 3.10 以上，無須另外安裝套件）：

```text
python build-weekly-site.py "本週報告.docx" --site-dir . --flat --issue-date YYYY-MM-DD --report-date YYYY-MM-DD --data-date "實際資料基準日"
```

日期依該期原文填寫。新增一期後，將更新的 `index.html`、`manifest.json` 與當期 HTML、DOCX 上傳至根目錄。以前期數保留；同一期發布日重跑視為修訂。

原有公司、13F 與 Podcast 內容保留。新增週報不會自動刷新其他研究資料。
