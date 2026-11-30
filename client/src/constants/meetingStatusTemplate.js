export function buildFollowUpTemplate() {
  return `## 1. Follow-up

* 項目 1｜**[事項名稱]**
  * Owner：[姓名]｜狀態：✅ Done
  * Description：
    * [簡短說明背景或問題，無則可刪除]
  * Result：
    * [簡短說明成果]
      * [子項目，無則可刪除]
    * ![圖片標題1](https://picsum.photos/600/400?random=1)
    * ![圖片標題2](https://picsum.photos/600/400?random=2)
    * !video[影片標題](上傳到 Deep Dive 後複製的影片連結，無則可刪除)

* 項目 2｜**[事項名稱]**
  * Owner：[姓名]｜狀態：✅ Done
  * Description：
    * [簡短說明背景或問題，無則可刪除]
  * Result：
    * [簡短說明成果]

> **補充說明**：
> [整體性的補充說明，無則可刪除]
`;
}

export function buildProjectSectionTemplate({ projectName }) {
  return `### 🌐 ${projectName}
* **Owner**：[姓名]

#### 📦 [子項目名稱]
* **階段**：[目前所處階段]
* **本週進度**：
  * 🎉 [NEW DONE] [本週全新完成的項目]
    * [子項目補充說明，無則可刪除]
  * ✅ [DONE] [之前就已完成的背景資訊]
  * ⏳ [WIP] [正常進行中的項目]

![圖片標題1](https://picsum.photos/600/400?random=1)
![圖片標題2](https://picsum.photos/600/400?random=2)
!video[影片標題](上傳到 Deep Dive 後複製的影片連結，無則可刪除)

---
* **⚠️ 風險與阻礙**：無
* **💡 需要的決策或協助**：無
`;
}
