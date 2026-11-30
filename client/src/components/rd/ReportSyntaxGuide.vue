<script setup>
import { computed } from 'vue';
import { X } from 'lucide-vue-next';

const props = defineProps({
  // 'personal' = 個人報告上傳；'meetingStatus' = 整體進度上傳的專案進度
  variant: { type: String, default: 'personal' },
});

defineEmits(['close']);

const UPLOAD_NOTE =
  '圖片與影片請先到「整體進度上傳 → Deep Dive」上傳，再用卡片上的「複製連結」／「複製 Markdown 語法」取得網址；語法要獨立成一行。';

// `[圖一](#1)` jump links — supported by both personalReportPrompt.js and
// projectSectionPrompt.js; presentation.css hides the targeted images from
// the carousel, which is what these notes explain.
const JUMP_LINK_ROW = { kind: '圖片跳轉連結', example: '[圖一](#1)、[圖二](#2)', result: '點擊直接放大顯示對應的第 N 張圖片，不是外部連結；被指到的圖片不會出現在下方圖片列' };

const JUMP_LINK_NOTES = [
  '想讓一段文字「點下去直接跳到某張圖片放大」，就在文字裡加 `[圖一](#1)`、`[圖二](#2)`……，數字 N 是這張圖片在本段落中依出現順序的第幾張（從 1 開始算，所有 `![...](...)` 都要算進去，包含不會顯示在圖片列的那幾張）。放大檢視時 Esc 可離開、左右鍵仍可切換到同頁其他張圖片。',
  {
    text: '圖片要不要出現在下方圖片列（carousel），取決於它有沒有被跳轉連結指到：',
    children: [
      '沒有被任何 `[文字](#N)` 指到的圖片 → 照常顯示在段落下方的圖片列，超過 3 張時可左右捲動。',
      '有被 `[文字](#N)` 指到的圖片 → 不會出現在圖片列，只能透過點擊那段連結文字放大檢視。如果整排圖片都被指到，就不會顯示圖片列。',
      '例如寫了 3 張圖片，文字裡只用到 `[圖二](#2)`：簡報下方的圖片列只顯示第 1、3 張，第 2 張要點「圖二」才看得到。',
    ],
  },
];

const GUIDES = {
  personal: {
    statusThirdHeader: '轉換成 Icon',
    statusTags: [
      { tag: '[NEW DONE]', meaning: '本週全新完成', effect: '🎉', strong: true },
      { tag: '[UPDATED]', meaning: '本週有重要進展/狀態變更', effect: '⚡', strong: true },
      { tag: '[NEW]', meaning: '本週新提出/新增的項目', effect: '🆕' },
      { tag: '[WIP]', meaning: '正常進行中', effect: '⏳' },
      { tag: '[BLOCKED]', meaning: '卡關 / 需跨團隊協助', effect: '🚫' },
      { tag: '[DONE]', meaning: '之前就已完成（背景資訊）', effect: '✅' },
    ],
    statusNotes: [
      '寫 `[DONE]` 或直接寫 `✅` 都會渲染成同一個徽章，其餘標籤同理（`[WIP]` = `⏳`、`[BLOCKED]` = `🚫` …）。',
      '標籤放在該條列項目文字的「最前面」（例如 `* [NEW DONE] **1. [功能/模組]**：...`），一條只放一個。',
      '核心重點、下週計畫、討論/阻礙的每一條都可以加，沒有標籤的項目就維持純文字。',
    ],
    attachments: [
      { kind: '一般連結', example: '[顯示文字](https://example.com)', result: '另開新分頁' },
      { kind: '圖片', example: '![圖片標題](圖片網址)', result: '內嵌顯示，點擊放大' },
      { kind: '影片', example: '!video[影片標題](影片網址)', result: '內嵌播放器，可點全螢幕' },
      JUMP_LINK_ROW,
    ],
    attachmentNotes: [UPLOAD_NOTE, ...JUMP_LINK_NOTES],
  },
  meetingStatus: {
    statusThirdHeader: 'AI 生成 HTML 時的渲染效果建議',
    statusTags: [
      { tag: '🎉 [NEW DONE]', meaning: '本週全新完成', effect: '亮綠色卡片 / 發光綠色 Badge', strong: true },
      { tag: '⚡ [UPDATED]', meaning: '本週有重要進展/狀態變更', effect: '藍色 / 紫色高亮標籤', strong: true },
      { tag: '🆕 [NEW]', meaning: '本週新提出/新增的項目', effect: '亮黃色 NEW 動態標籤' },
      { tag: '⏳ [WIP]', meaning: '正常進行中', effect: '預設灰色 / 藍色標籤' },
      { tag: '🚫 [BLOCKED]', meaning: '卡關 / 需跨團隊協助', effect: '紅色警示邊框 / 紅色 Card' },
      { tag: '✅ [DONE]', meaning: '之前就已完成（背景資訊）', effect: '灰綠色低調標籤' },
    ],
    statusNotes: [],
    attachments: [
      { kind: '一般連結', example: '[顯示文字](https://example.com)', result: '另開新分頁' },
      { kind: '圖片', example: '![圖片標題](圖片網址)', result: '內嵌顯示，點擊放大' },
      { kind: '影片', example: '!video[影片標題](影片網址)', result: '內嵌播放器，可點全螢幕' },
      JUMP_LINK_ROW,
    ],
    attachmentNotes: [UPLOAD_NOTE, ...JUMP_LINK_NOTES],
  },
};

const guide = computed(() => GUIDES[props.variant] ?? GUIDES.personal);

// A note is either a plain string or { text, children } for a nested sub-list.
const noteText = (note) => (typeof note === 'string' ? note : note.text);
const noteChildren = (note) => (typeof note === 'string' ? [] : note.children ?? []);

// Split a note on `code` spans so inline code renders as <code> without v-html.
function segments(text) {
  return text.split(/(`[^`]+`)/).filter(Boolean).map((part) =>
    part.startsWith('`') ? { code: true, text: part.slice(1, -1) } : { code: false, text: part }
  );
}
</script>

<template>
  <div class="relative bg-white rounded-xl shadow-sm border border-gray-200 p-4 max-h-[45vh] overflow-y-auto text-sm text-gray-700">
    <button
      class="absolute top-2 right-2 p-1 rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      title="關閉語法說明"
      @click="$emit('close')"
    >
      <X class="w-4 h-4" />
    </button>

    <div class="grid gap-5 lg:grid-cols-2">
      <section class="space-y-2">
        <h3 class="font-bold text-gray-900">狀態標籤</h3>
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="text-xs text-gray-500 border-b border-gray-200">
              <th class="py-1.5 pr-3 font-medium">標籤語法</th>
              <th class="py-1.5 pr-3 font-medium">語意說明</th>
              <th class="py-1.5 font-medium">{{ guide.statusThirdHeader }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in guide.statusTags" :key="t.tag" class="border-b border-gray-100 align-top">
              <td class="py-1.5 pr-3 whitespace-nowrap"><code class="px-1 py-0.5 rounded bg-gray-100 text-xs">{{ t.tag }}</code></td>
              <td class="py-1.5 pr-3" :class="t.strong && 'font-semibold'">{{ t.meaning }}</td>
              <td class="py-1.5">{{ t.effect }}</td>
            </tr>
          </tbody>
        </table>
        <ul v-if="guide.statusNotes.length" class="list-disc pl-5 space-y-1 text-xs text-gray-600">
          <li v-for="(note, i) in guide.statusNotes" :key="i">
            <template v-for="(s, j) in segments(note)" :key="j">
              <code v-if="s.code" class="px-1 rounded bg-gray-100">{{ s.text }}</code>
              <template v-else>{{ s.text }}</template>
            </template>
          </li>
        </ul>
      </section>

      <section class="space-y-2">
        <h3 class="font-bold text-gray-900">附件語法</h3>
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="text-xs text-gray-500 border-b border-gray-200">
              <th class="py-1.5 pr-3 font-medium">附件語法</th>
              <th class="py-1.5 pr-3 font-medium">語法範例</th>
              <th class="py-1.5 font-medium">簡報中的呈現</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in guide.attachments" :key="a.kind" class="border-b border-gray-100 align-top">
              <td class="py-1.5 pr-3 whitespace-nowrap">{{ a.kind }}</td>
              <td class="py-1.5 pr-3"><code class="px-1 py-0.5 rounded bg-gray-100 text-xs break-all">{{ a.example }}</code></td>
              <td class="py-1.5">{{ a.result }}</td>
            </tr>
          </tbody>
        </table>
        <ul class="list-disc pl-5 space-y-1 text-xs text-gray-600">
          <li v-for="(note, i) in guide.attachmentNotes" :key="i">
            <template v-for="(s, j) in segments(noteText(note))" :key="j">
              <code v-if="s.code" class="px-1 rounded bg-gray-100">{{ s.text }}</code>
              <template v-else>{{ s.text }}</template>
            </template>
            <ul v-if="noteChildren(note).length" class="list-[circle] pl-5 mt-1 space-y-1">
              <li v-for="(child, k) in noteChildren(note)" :key="k">
                <template v-for="(s, j) in segments(child)" :key="j">
                  <code v-if="s.code" class="px-1 rounded bg-gray-100">{{ s.text }}</code>
                  <template v-else>{{ s.text }}</template>
                </template>
              </li>
            </ul>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
