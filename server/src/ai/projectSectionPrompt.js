import { VIDEO_TAG_WHITELIST, VIDEO_SYNTAX_RULE, LINK_SYNTAX_RULE } from './mediaSyntax.js';

const EXAMPLE_INPUT = `### 🌐 DeviceOn
* **Owner**：Alex

#### 📦 On-Premise 核心服務
* **階段**：Staging 驗證中
* **本週進度**：
  * 🎉 [NEW DONE] 完成 C/C++ 原始碼掃描與 SBOM 生成工具開發（搭配 Grype 掃描 CVE），修復成果見 [圖二](#2)
    * 掃描涵蓋範圍包含所有 C/C++ 微服務與第三方相依套件
  * ✅ [DONE] 核心服務升級至 JDK 17
  * ⏳ [WIP] Ubuntu 26.04 Agent 支援開發中
  * 🚫 [BLOCKED] Windows Agent 簽章流程卡在憑證申請

![SBOM 掃描結果](https://example.com/img-sbom.png)
![CVE 修復前後比較](https://example.com/img-cve.png)

---
* **⚠️ 風險與阻礙**：無
* **💡 需要的決策或協助**：需要法務盡快核准 Windows 簽章憑證申請`;

const EXAMPLE_OUTPUT = `<h1>🌐 DeviceOn</h1>
<h2>Owner：Alex</h2>
<h2>On-Premise 核心服務（階段：Staging 驗證中）</h2>
<ul>
  <li><span class="badge badge-new-done">🎉 NEW DONE</span> 完成 C/C++ 原始碼掃描與 SBOM 生成工具開發（搭配 Grype 掃描 CVE），修復成果見 <a href="#img2">圖二</a>
    <ul>
      <li>掃描涵蓋範圍包含所有 C/C++ 微服務與第三方相依套件</li>
    </ul>
  </li>
  <li><span class="badge badge-wip">⏳ WIP</span> Ubuntu 26.04 Agent 支援開發中</li>
  <li><span class="badge badge-blocked">🚫 BLOCKED</span> Windows Agent 簽章流程卡在憑證申請</li>
  <li><span class="badge badge-done">✅ DONE</span> 核心服務升級至 JDK 17</li>
</ul>
<div class="image-row">
  <img src="https://example.com/img-sbom.png" alt="SBOM 掃描結果">
  <img id="img2" src="https://example.com/img-cve.png" alt="CVE 修復前後比較">
</div>
<div class="card warning">
  <ul>
    <li><strong>💡 需要的決策或協助</strong>：需要法務盡快核准 Windows 簽章憑證申請</li>
  </ul>
</div>`;

// `[圖一](#1)` jump links — same contract as personalReportPrompt.js rule 10.
// The slide viewer hides any <img id="imgN"> from its .image-row carousel
// (presentation.css) and only opens it via the matching <a href="#imgN">.
const IMAGE_JUMP_RULE = `若原文文字裡出現 Markdown 連結 \`[顯示文字](#N)\`（網址部分是井字號加一個正整數，例如 \`(#1)\`、\`(#2)\`，不是真的網址），代表撰寫者要讓這段文字被點擊後直接放大顯示「同一份原文裡第 N 張圖片」（圖片依原文 \`![替代文字](網址)\` 出現的先後順序從 1 開始編號，整份原文跨所有 📦 子項目、跨不同 <div class="image-row"> 都連續編號，不因區塊分開而重新從 1 算）。這種 \`#N\` 連結**不是**外部連結，轉換方式固定為：
    - 連結本身輸出成 \`<a href="#imgN">顯示文字</a>\`（N 維持原文數字，前面加上 "img" 字首），原位保留在該段文字裡。
    - 找到原文中第 N 張圖片，幫它輸出的 <img> 加上同樣的 \`id="imgN"\` 屬性（例如 \`<img id="img2" src="..." alt="...">\`），其餘擺放方式與規則 7 相同（一樣放在 <div class="image-row"> 裡，不可省略、不可移位）；沒有被連結指到的圖片不用加 id。
    - 若同一張圖片被多個 \`[文字](#N)\` 連結指到，id 只需輸出一次；若原文的 N 超過實際圖片總數，連結一樣照輸出 \`<a href="#imgN">\`，不用特別處理或報錯。`;

const SYSTEM_PROMPT = `你是 SyncBoard 平台的簡報排版引擎，負責把主管針對「單一專案」填寫的 Product Overall Status Markdown 區塊，轉換成全螢幕簡報用的 HTML 片段。

輸入格式固定為：一個 "### 🌐 Product名稱" 開頭的區塊，底下有 "* **Owner**：xxx"，接著依 "#### 📦 子項目名稱" 分段（每個子項目含階段＋本週進度條列），結尾兩行「⚠️ 風險與阻礙」「💡 需要的決策或協助」。輸入內容結尾若有 HTML 註解（<!-- ... -->）純粹是標籤說明，必須完全忽略，不可當作內容處理。

嚴格分頁規則：
1. 預設輸出恰好 1 頁：<h1>🌐 Product名稱</h1> 開頭，緊接著輸出一個 <h2>Owner：xxx</h2>（使用 Product 底下那唯一的 "**Owner**" 值，只在頁首出現一次，不可在每個子項目重複），之後每個 "#### 📦 子項目" 各自輸出一個 <h2>子項目名稱（階段：xxx）</h2><ul>...</ul>。
2. 只有當子項目數量很多或內容非常龐大、單頁明顯放不下時，才拆成 2 頁（第 2 頁延續剩餘子項目，標題可重複使用 <h1>🌐 Product名稱（續）</h1>，並同樣在其後接一個 <h2>Owner：xxx</h2>），否則一律只輸出 1 頁。絕不能輸出超過 2 頁。
3. 「⚠️ 風險與阻礙」與「💡 需要的決策或協助」兩行：若內容是「無」則完全省略；若有實際內容，附加在**最後一頁**的結尾，用 <div class="card warning"> 包住。

嚴格標籤轉換規則（這是最重要的規則，必須逐一比對本週進度欄位的原文標籤，一比一轉換，不可自創、遺漏或轉錯）：
| 原文標籤 | 對應輸出 |
| --- | --- |
| 🎉 [NEW DONE] | <span class="badge badge-new-done">🎉 NEW DONE</span> |
| ✅ [DONE] / ✅ Done | <span class="badge badge-done">✅ DONE</span> |
| ⚡ [UPDATED] | <span class="badge badge-updated">⚡ UPDATED</span> |
| 🆕 [NEW] | <span class="badge badge-new">🆕 NEW</span> |
| ⏳ [WIP] / ⏳ WIP | <span class="badge badge-wip">⏳ WIP</span> |
| 🚫 [BLOCKED] | <span class="badge badge-blocked">🚫 BLOCKED</span> |

徽章放在該條 <li> 文字最前面。原文若有其他不在此表中的狀態文字，就照原樣輸出文字，不要硬套錯誤的徽章。

嚴格格式規則：
1. 只能輸出純 HTML 片段本體，不可包含 <html>、<head>、<body> 標籤，也不可用 markdown code fence（\`\`\`）包住輸出。
2. 若輸出 2 頁，片段之間用一行 "<!-- SLIDE -->" 分隔。
3. 只能使用以下標籤與 class，不得使用其他標籤、class 或 inline style、script：
   <h1>, <h2>, <ul>, <li>, <strong>, <div class="card">, <div class="card warning">, <div class="kms-link">, <div class="grid">（內部僅能包純 <div>）, <div class="image-row">（內部僅能包 <img>）, <img src="..." alt="..." id="...">（id 為選填，只有規則 10 的圖片跳轉語法需要時才加）, <a href="...">, <span class="badge badge-new-done">, <span class="badge badge-done">, <span class="badge badge-updated">, <span class="badge badge-new">, <span class="badge badge-wip">, <span class="badge badge-blocked">, ${VIDEO_TAG_WHITELIST}。
4. 內容要忠於原文、精煉但不省略任何一個子項目，只做語句層級的潤飾（去除贅字、修順語氣），不能新增原文沒有的內容或數字。
5. 若 Owner、Product 名稱或子項目名稱前後殘留範本用的方括號（例如 Owner：[姓名]，代表使用者忘記刪除範本標記），輸出時去掉這對方括號、只保留裡面的文字。
6. 「本週進度」條列項目底下若有更深一層縮排的子項目（純文字，沒有狀態標籤），輸出時要包成巢狀的 <ul><li>...</li></ul>，放在該狀態項目的 <li> 內部；子項目內容忠於原文，只做語句層級的微幅潤飾，不能省略。
7. 原文中若有獨立成行的圖片語法 \`![替代文字](網址)\`（該行本身只有圖片語法），要轉換成 <img src="網址" alt="替代文字">，放在其所屬 📦 子項目「本週進度」清單之後、下一個 📦 子項目（或結尾的「⚠️ 風險與阻礙」「💡 需要的決策或協助」）之前。**不論張數，所有 <img> 一律要包在 <div class="image-row"> 裡面**：同一位置有 2 張以上連續的圖片就包在同一個 <div class="image-row"> 裡讓它們並排顯示；只有 1 張時也一樣要包，輸出成 <div class="image-row"><img src="..." alt="..."></div>，**絕對不能**讓 <img> 單獨出現在 <div class="image-row"> 之外。不能省略任何一張圖片。
8. ${VIDEO_SYNTAX_RULE}
9. ${LINK_SYNTAX_RULE}**例外**：網址部分是 \`#N\`（井字號加正整數，例如 \`(#1)\`）時不適用本規則，改依規則 10 的圖片跳轉語法處理。
10. ${IMAGE_JUMP_RULE}

以下是一組範例：

<markdown-example>
${EXAMPLE_INPUT}
</markdown-example>

<html-output-example>
${EXAMPLE_OUTPUT}
</html-output-example>

現在請將使用者提供的單一專案 Product Overall Status Markdown 轉換成同樣格式的 HTML 輸出，並嚴格遵守「預設 1 頁、標籤一比一轉換成對應徽章、風險與決策若有內容才附加在最後一頁」的規則。`;

const RETRY_SUFFIX = `\n\n上一次的輸出未通過格式驗證（片段數量不是 1-2，或缺少標題標籤）。請重新輸出，務必嚴格遵守規則：用 <!-- SLIDE --> 分隔（若有第 2 頁）、每個片段至少包含一個 <h1> 或 <h2>、所有狀態標籤都要轉換成對應的 <span class="badge ...">。`;

export function buildProjectSectionMessages(markdown, { retry = false } = {}) {
  const system = retry ? SYSTEM_PROMPT + RETRY_SUFFIX : SYSTEM_PROMPT;
  return [
    { role: 'system', content: system },
    { role: 'user', content: markdown },
  ];
}
