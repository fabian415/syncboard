import { ref, computed } from 'vue';
import { uploadDeepDiveMedia, mediaAssetTypeOf, MEDIA_ACCEPT } from '../api/deepDive.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Screenshots arrive as a generic "image.png"; give them a readable,
// unique-ish name so the inserted title isn't always "image".
function renamePastedFile(file, index) {
  if (file.name && !/^image\.\w+$/i.test(file.name)) return file;
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const d = new Date();
  const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  const suffix = index > 0 ? `-${index + 1}` : '';
  return new File([file], `截圖-${stamp}${suffix}.${ext}`, { type: file.type, lastModified: file.lastModified });
}

// Brackets/parens would break the ![title](url) syntax.
function mediaTitle(file) {
  return file.name.replace(/\.[^.]+$/, '').replace(/[[\]()]/g, ' ').trim() || '圖片';
}

function mediaMarkdown(assetType, title, url) {
  return assetType === 'VIDEO' ? `!video[${title}](${url})` : `![${title}](${url})`;
}

function uploadErrorMessage(err) {
  return err?.originalResponse?.getBody?.() || err?.message || '上傳失敗';
}

// Image/video upload into a MarkdownEditor (toolbar button or Ctrl+V).
// Files go into that meeting's Deep Dive asset list; the editor gets a
// placeholder line at the caret right away, swapped for the real
// ![title](url) / !video[title](url) once the upload finishes.
//
// Usage: bind `editorRef` as the MarkdownEditor's ref (with
// accept-file-paste + @paste-files="handlePasteFiles"), and `mediaInputRef`
// as a hidden <input type="file" multiple :accept="MEDIA_ACCEPT">.
export function useMediaUpload(meetingDate) {
  const editorRef = ref(null);
  const mediaInputRef = ref(null);
  const uploads = ref([]); // { key, progress }
  const mediaError = ref('');
  let seq = 0;

  const mediaUploadSummary = computed(() => {
    const list = uploads.value;
    if (!list.length) return '';
    const avg = Math.round(list.reduce((sum, u) => sum + u.progress, 0) / list.length);
    return `上傳中 ${list.length} 個檔案（${avg}%）`;
  });

  function uploadFiles(files) {
    mediaError.value = '';
    const rejected = files.filter((f) => !mediaAssetTypeOf(f));
    if (rejected.length) {
      mediaError.value = `不支援的檔案：${rejected.map((f) => f.name).join('、')}（僅支援 png/jpg/gif/webp/mp4/webm/m4v/mov）`;
    }
    const entries = files
      .filter((f) => mediaAssetTypeOf(f))
      .map((file) => {
        const key = ++seq;
        const assetType = mediaAssetTypeOf(file);
        const title = mediaTitle(file);
        return { key, file, assetType, title, placeholder: mediaMarkdown(assetType, `⏳ 上傳中：${title} #${key}`, '') };
      });
    if (!entries.length) return;

    // Placeholders go in right away so the content lands where the caret
    // was, even if the user keeps typing while the upload runs.
    editorRef.value?.insertBlockAtCursor(entries.map((e) => e.placeholder).join('\n'));

    for (const entry of entries) {
      uploads.value.push({ key: entry.key, progress: 0 });
      const tracked = uploads.value[uploads.value.length - 1];
      uploadDeepDiveMedia(entry.file, meetingDate, (p) => (tracked.progress = p))
        .then((url) => {
          editorRef.value?.replaceText(entry.placeholder, mediaMarkdown(entry.assetType, entry.title, url));
        })
        .catch((err) => {
          const editor = editorRef.value;
          if (editor && !editor.replaceText(`${entry.placeholder}\n`, '')) editor.replaceText(entry.placeholder, '');
          mediaError.value = `「${entry.file.name}」上傳失敗：${uploadErrorMessage(err)}`;
        })
        .finally(() => {
          uploads.value = uploads.value.filter((u) => u.key !== entry.key);
        });
    }
  }

  function openMediaPicker() {
    mediaInputRef.value?.click();
  }

  function handleMediaInputChange(event) {
    uploadFiles(Array.from(event.target.files || []));
    event.target.value = '';
  }

  function handlePasteFiles(files) {
    uploadFiles(files.map((f, i) => renamePastedFile(f, i)));
  }

  return {
    MEDIA_ACCEPT,
    editorRef,
    mediaInputRef,
    mediaError,
    mediaUploadSummary,
    openMediaPicker,
    handleMediaInputChange,
    handlePasteFiles,
  };
}
