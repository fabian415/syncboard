<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: String, required: true },
  // When true, pasting files (e.g. a screenshot) emits `paste-files`
  // instead of letting the browser drop them.
  acceptFilePaste: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue', 'paste-files']);

const textareaRef = ref(null);

const INDENT = '  ';

// Programmatic edits (media upload placeholders) can land back-to-back
// before Vue re-renders, so keep our own copy of the latest value and the
// selection we intend to restore instead of reading stale props/DOM.
let latestValue = props.modelValue;
watch(
  () => props.modelValue,
  (v) => {
    latestValue = v;
  }
);
let pendingSelection = null;

function currentSelection() {
  if (pendingSelection) return pendingSelection;
  const textarea = textareaRef.value;
  if (!textarea) return { start: latestValue.length, end: latestValue.length };
  return { start: textarea.selectionStart, end: textarea.selectionEnd };
}

// Emits `next` and then restores `selection` — Vue would otherwise jump
// the caret to the end when it replaces the textarea's value.
function commit(next, selection, { focus = false } = {}) {
  latestValue = next;
  pendingSelection = selection;
  emit('update:modelValue', next);
  requestAnimationFrame(() => {
    if (pendingSelection !== selection) return; // a newer commit will restore
    pendingSelection = null;
    const textarea = textareaRef.value;
    if (!textarea) return;
    if (focus) textarea.focus();
    textarea.selectionStart = selection.start;
    textarea.selectionEnd = selection.end;
  });
}

// Inserts `text` as its own line(s) after the caret's line, so media syntax
// (which must sit alone on a line) never gets glued onto existing text.
function insertBlockAtCursor(text) {
  const value = latestValue;
  const caret = Math.min(currentSelection().end, value.length);
  const lineEnd = value.indexOf('\n', caret);
  const pos = caret === 0 || value[caret - 1] === '\n' ? caret : lineEnd === -1 ? value.length : lineEnd;
  const before = pos > 0 && value[pos - 1] !== '\n' ? '\n' : '';
  const after = pos < value.length && value[pos] !== '\n' ? '\n' : '';
  const next = value.slice(0, pos) + before + text + after + value.slice(pos);
  const caretAfter = pos + before.length + text.length;
  commit(next, { start: caretAfter, end: caretAfter }, { focus: true });
}

// Replaces the first occurrence of `search`, keeping the user's caret in
// place. Returns false if it's gone (e.g. the user deleted an upload
// placeholder while it was still uploading).
function replaceText(search, replacement) {
  const value = latestValue;
  const idx = value.indexOf(search);
  if (idx === -1) return false;
  const editEnd = idx + search.length;
  const delta = replacement.length - search.length;
  const shift = (p) => (p >= editEnd ? p + delta : p > idx ? Math.min(p, idx + replacement.length) : p);
  const { start, end } = currentSelection();
  commit(value.slice(0, idx) + replacement + value.slice(editEnd), { start: shift(start), end: shift(end) });
  return true;
}

defineExpose({ insertBlockAtCursor, replaceText });

function handlePaste(event) {
  if (!props.acceptFilePaste) return;
  const data = event.clipboardData;
  const files = Array.from(data?.files || []);
  if (!files.length) return;
  // Office apps (Excel cells, Word text) put a rendered image on the
  // clipboard alongside the text — paste the text in that case.
  if (data.getData('text/plain').trim()) return;
  event.preventDefault();
  emit('paste-files', files);
}

function dedentLine(line) {
  if (line.startsWith(INDENT)) return { line: line.slice(INDENT.length), removed: INDENT.length };
  if (line.startsWith(' ')) return { line: line.slice(1), removed: 1 };
  return { line, removed: 0 };
}

function handleKeydown(event) {
  if (event.key !== 'Tab') return;
  event.preventDefault();

  const textarea = event.target;
  const { value, selectionStart, selectionEnd } = textarea;
  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1;
  const multiLine = value.slice(selectionStart, selectionEnd).includes('\n');

  // Single cursor (no selection), plain Tab: insert indent at the caret.
  if (!event.shiftKey && !multiLine) {
    const next = value.slice(0, selectionStart) + INDENT + value.slice(selectionEnd);
    emit('update:modelValue', next);
    requestAnimationFrame(() => {
      textarea.selectionStart = textarea.selectionEnd = selectionStart + INDENT.length;
    });
    return;
  }

  // Otherwise indent/dedent every line touched by the selection (or the
  // current line, for a collapsed Shift+Tab), keeping the selection in place.
  let lineEnd = value.indexOf('\n', Math.max(selectionEnd - 1, lineStart));
  if (lineEnd === -1) lineEnd = value.length;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  let firstLineDelta = 0;
  const newLines = lines.map((line, index) => {
    if (event.shiftKey) {
      const { line: deduced, removed } = dedentLine(line);
      if (index === 0) firstLineDelta = -removed;
      return deduced;
    }
    if (index === 0) firstLineDelta = INDENT.length;
    return INDENT + line;
  });

  const newBlock = newLines.join('\n');
  const next = value.slice(0, lineStart) + newBlock + value.slice(lineEnd);
  emit('update:modelValue', next);
  requestAnimationFrame(() => {
    textarea.selectionStart = Math.max(lineStart, selectionStart + firstLineDelta);
    textarea.selectionEnd = lineStart + newBlock.length;
  });
}
</script>

<template>
  <div class="flex-1 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden flex flex-col">
    <div class="bg-gray-50 border-b border-gray-200 px-4 py-1.5 flex items-center">
      <div class="flex space-x-2">
        <div class="w-3 h-3 rounded-full bg-red-400"></div>
        <div class="w-3 h-3 rounded-full bg-yellow-400"></div>
        <div class="w-3 h-3 rounded-full bg-green-400"></div>
      </div>
      <span class="ml-4 text-xs font-mono text-gray-500">report.md</span>
      <div class="ml-auto flex items-center gap-2">
        <slot name="toolbar" />
      </div>
    </div>
    <textarea
      ref="textareaRef"
      :value="modelValue"
      class="flex-1 w-full p-5 bg-slate-900 text-gray-100 font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 leading-relaxed min-h-[320px]"
      spellcheck="false"
      @input="$emit('update:modelValue', $event.target.value)"
      @keydown="handleKeydown"
      @paste="handlePaste"
    ></textarea>
  </div>
</template>
