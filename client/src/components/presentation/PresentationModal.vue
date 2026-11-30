<script setup>
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { X, Pencil, PanelLeftClose, PanelLeftOpen, Check, ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { usePresentationStore } from '../../stores/presentation.js';
import { findSlideIndexContaining } from '../../utils/slides.js';

const presentation = usePresentationStore();
const currentPage = ref(0);
const stageRef = ref(null);
// Gates slide rendering until the first auto-pagination pass has run, so the
// viewer never flashes unpaginated (potentially overflowing) content.
const paginated = ref(false);

// Persistent agenda panel — stays mounted across slide/deck changes so
// presenters and audience always know who's up now and who's next.
const outlineOpen = ref(true);
const outlineItemRefs = ref([]);

// One-shot "your turn" cue on the outline row a deck switch just landed on.
// Set explicitly at the navigation call sites (not via a deckIndex watcher)
// so opening a fresh presentation — which also changes deckIndex — never
// falsely flashes deck 0 as "just switched".
const recentlyChangedDeck = ref(null);
let recentlyChangedTimer = null;
function flashDeckSwitch(index) {
  clearTimeout(recentlyChangedTimer);
  recentlyChangedDeck.value = index;
  recentlyChangedTimer = setTimeout(() => {
    recentlyChangedDeck.value = null;
  }, 3000);
}
function setOutlineItemRef(el, index) {
  if (el) outlineItemRefs.value[index] = el;
}
async function toggleOutline() {
  outlineOpen.value = !outlineOpen.value;
  // The stage width changes with the sidebar, so re-run pagination against
  // the new viewport size (same reasoning as the window-resize handler).
  await nextTick();
  runAutoPaginate();
}

// Deck titles come in two shapes: "Physical AI－Alex" (project－presenter,
// used by a project's member playlist) and "Physical AI－Product Overall
// Status" (project－fixed section label, used by the Follow-up queue).
// Whichever half repeats identically across every splittable deck is the
// redundant one: a shared prefix gets hoisted into the panel's header, a
// shared suffix just gets dropped so each row shows only the project name.
const DECK_TITLE_SEP = '－';
function splitDeckTitle(title) {
  const idx = title.indexOf(DECK_TITLE_SEP);
  return idx === -1 ? null : [title.slice(0, idx), title.slice(idx + DECK_TITLE_SEP.length)];
}
const outlineSplit = computed(() => {
  const decks = presentation.decks;
  if (decks.length < 2) return { mode: 'none' };
  const splittable = decks.map((deck) => splitDeckTitle(deck.title)).filter(Boolean);
  if (splittable.length < 2) return { mode: 'none' };
  const [firstPrefix, firstSuffix] = splittable[0];
  if (splittable.every(([prefix]) => prefix === firstPrefix)) return { mode: 'prefix', value: firstPrefix };
  if (splittable.every(([, suffix]) => suffix === firstSuffix)) return { mode: 'suffix', value: firstSuffix };
  return { mode: 'none' };
});
const outlineContext = computed(() => (outlineSplit.value.mode === 'prefix' ? outlineSplit.value.value : ''));
function outlineRowTitle(deck) {
  const parts = splitDeckTitle(deck.title);
  if (!parts) return deck.title;
  const mode = outlineSplit.value.mode;
  if (mode === 'prefix') return parts[1];
  if (mode === 'suffix') return parts[0];
  return deck.title;
}

// Re-pagination is skipped when the measured size hasn't actually changed.
// Without this, opening the modal sets body.style.overflow: hidden, which
// removes the page's scrollbar and widens the viewport — firing a native
// window 'resize' event ~150ms later that re-ran pagination against the
// same final size anyway. That redundant pass replaced presentation.decks
// (new page strings) right as the first next()/prev() transition was
// in flight, which is what ate the page-1-to-2 slide animation.
let lastPaginateSize = null;
function runAutoPaginate() {
  const stage = stageRef.value;
  if (!stage) return;
  // Never re-paginate while something on the slide is in native fullscreen.
  // Entering fullscreen on an embedded <video> hides the browser chrome, which
  // fires a window 'resize' — and re-pagination replaces presentation.decks
  // with fresh page strings, so v-html rebuilds the slide and the fullscreen
  // <video> is removed from the document. Per the Fullscreen spec, removing
  // the fullscreen element exits fullscreen, so the video would snap straight
  // back out (~150ms after opening) and lose its playback position. The
  // deferred pass in handleFullscreenChange picks the layout back up on exit.
  if (document.fullscreenElement) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (lastPaginateSize && lastPaginateSize.width === width && lastPaginateSize.height === height) return;
  lastPaginateSize = { width, height };
  presentation.autoPaginate({ width, height });
  if (currentPage.value > presentation.pages.length - 1) {
    currentPage.value = Math.max(0, presentation.pages.length - 1);
  }
}

let resizeTimer = null;
function handleResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(runAutoPaginate, 150);
}

// Leaving fullscreen restores the original viewport size, so run the layout
// pass that was skipped above. lastPaginateSize means this is a no-op unless
// the stage really did change size while fullscreen was open.
function handleFullscreenChange() {
  if (!document.fullscreenElement) handleResize();
}

function handleEdit() {
  const onEdit = presentation.onEdit;
  presentation.close();
  onEdit?.();
}

function jumpToDeck(index) {
  if (index === presentation.deckIndex) return;
  presentation.goToDeck(index);
  currentPage.value = 0;
  flashDeckSwitch(index);
}

// Keeps the current deck's outline entry scrolled into view as playback
// advances through a long agenda, without yanking focus on manual jumps.
watch(
  () => presentation.deckIndex,
  async () => {
    await nextTick();
    outlineItemRefs.value[presentation.deckIndex]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
);

watch(
  () => presentation.isOpen,
  async (isOpen) => {
    if (!isOpen) {
      paginated.value = false;
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      return;
    }
    currentPage.value = 0;
    outlineItemRefs.value = [];
    paginated.value = false;
    lastPaginateSize = null;
    await nextTick();
    runAutoPaginate();
    if (presentation.initialQuery) {
      const matchIndex = findSlideIndexContaining(presentation.pages, presentation.initialQuery);
      if (matchIndex !== -1) currentPage.value = matchIndex;
    }
    paginated.value = true;
    window.addEventListener('resize', handleResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
  },
);

// Running page number across every merged deck, e.g. deck 2's page 1 after a
// 3-page deck 1 is global page 4 — not deck-local page 1.
const globalPageNumber = computed(() => presentation.pagesBeforeCurrentDeck + currentPage.value + 1);

// The topbar shows the deck title trimmed to just its project/section
// context when the outline is already spelling out who's presenting
// (deck.title's own "－name" suffix), so the two don't repeat each other.
const topbarTitle = computed(() => outlineContext.value || presentation.title);

// A Product slide's single Owner is generated as its own leading <h2>Owner：xxx</h2>
// (see server/src/ai/*Prompt.js) so it isn't repeated across every sub-item
// heading. Pull it out of the slide body and show it in the topbar next to
// the title instead, rather than as a body line above the sub-items.
const OWNER_HEADING_RE = /<h2>\s*Owner[：:]\s*([^<]*?)\s*<\/h2>\s*/i;
const currentSlide = computed(() => {
  const raw = presentation.pages[currentPage.value] ?? '';
  const match = raw.match(OWNER_HEADING_RE);
  if (!match) return { html: raw, owner: '' };
  return {
    html: raw.slice(0, match.index) + raw.slice(match.index + match[0].length),
    owner: match[1].trim(),
  };
});

const isAtFirstDeckPage = () => currentPage.value === 0 && !presentation.hasPrevDeck;
const isAtLastDeckPage = () => currentPage.value === presentation.pages.length - 1 && !presentation.hasNextDeck;

// Fires the caller's onComplete once playback actually lands on the final
// page of the final deck — not merely when the "next" button is clicked.
watch(
  () => [currentPage.value, presentation.deckIndex, presentation.pages.length],
  () => {
    if (presentation.pages.length > 0 && isAtLastDeckPage()) {
      presentation.onComplete?.();
    }
  },
);

function prev() {
  if (currentPage.value > 0) {
    currentPage.value -= 1;
  } else if (presentation.hasPrevDeck) {
    const targetIndex = presentation.deckIndex - 1;
    presentation.goToDeck(targetIndex);
    currentPage.value = presentation.pages.length - 1;
    flashDeckSwitch(targetIndex);
  }
}
function next() {
  if (currentPage.value < presentation.pages.length - 1) {
    currentPage.value += 1;
  } else if (presentation.hasNextDeck) {
    const targetIndex = presentation.deckIndex + 1;
    presentation.goToDeck(targetIndex);
    currentPage.value = 0;
    flashDeckSwitch(targetIndex);
  }
}

// The lightbox browses every image on the current slide page (not the whole
// deck), so the list is captured fresh from that slide's DOM each time it opens.
const lightboxImages = ref([]);
const lightboxIndex = ref(null);
const lightboxSrc = computed(() =>
  lightboxIndex.value === null ? null : lightboxImages.value[lightboxIndex.value] ?? null,
);
function closeLightbox() {
  lightboxIndex.value = null;
  lightboxImages.value = [];
}
function lightboxPrev() {
  if (lightboxIndex.value > 0) lightboxIndex.value -= 1;
}
function lightboxNext() {
  if (lightboxIndex.value < lightboxImages.value.length - 1) lightboxIndex.value += 1;
}

function handleKeydown(e) {
  if (!presentation.isOpen) return;
  // While a slide's <video> is in native fullscreen the UA owns the keyboard:
  // Esc means "leave fullscreen" (not "close the deck"), and arrow keys must
  // not flip the page out from under the element that's currently fullscreen.
  if (document.fullscreenElement) return;
  if (e.key === 'Escape') {
    if (lightboxSrc.value) closeLightbox();
    else presentation.close();
    return;
  }
  if (lightboxIndex.value !== null) {
    if (e.key === 'ArrowRight') lightboxNext();
    else if (e.key === 'ArrowLeft') lightboxPrev();
    return;
  }
  if (e.key === 'ArrowRight') next();
  else if (e.key === 'ArrowLeft') prev();
}

// Opens the lightbox on one specific image, keeping the full per-slide image
// list so Esc/←/→ still browse every image on the page (see handleKeydown) —
// shared by both direct image clicks and #imgN reference-link clicks below.
function openLightboxOn(root, img) {
  const images = Array.from(root.querySelectorAll('img[src]'));
  lightboxImages.value = images.map((el) => el.src);
  lightboxIndex.value = images.indexOf(img);
}

// Rows with more than 3 images switch to a horizontally-scrolling single
// line via `.image-row:has(img:nth-child(4))` (presentation.css) instead of
// wrapping onto extra lines and growing the slide vertically. CSS alone
// can't wire up a click handler, so the prev/next buttons that drive that
// scroll are injected here after each slide render (idempotent — skips rows
// already wrapped by a previous pass).
//
// The buttons are NOT appended inside the scrolling row itself. An
// `overflow: auto` element scrolls everything painted inside it, including
// an absolutely-positioned descendant whose containing block is that same
// element — position:absolute only takes it out of normal-flow *layout*, not
// out of the ancestor's scrolling. A button that's a child of `row` was
// visibly sliding along with the images instead of staying pinned at the
// edge (confirmed: its screen position tracked scrollLeft 1:1). So instead
// the row is wrapped in a plain, non-scrolling `.image-row-wrap` and the
// buttons are appended to *that* — a sibling of the row, not a descendant of
// it — which is the standard fix for "carousel arrows that shouldn't scroll
// with the carousel".
function enhanceImageRows(root) {
  if (!root) return;
  root.querySelectorAll('.image-row').forEach((row) => {
    if (row.parentElement?.classList.contains('image-row-wrap')) return;
    // Jump-link targets (img[id^="img"]) are hidden by presentation.css and
    // don't occupy a carousel slot, so count/measure only the visible ones.
    const VISIBLE_IMG = ':scope > img:not([id^="img"])';
    const imageCount = row.querySelectorAll(VISIBLE_IMG).length;
    if (imageCount <= 3) return;

    const wrap = document.createElement('div');
    wrap.className = 'image-row-wrap';
    row.replaceWith(wrap);
    wrap.appendChild(row);

    // One click advances by exactly one image's width (measured from the
    // actual DOM so it accounts for the row's gap), not a fraction of the
    // container. A container-relative step like 0.9× overshoots the real
    // scrollable range whenever there are only 1-2 images beyond the visible
    // 3 (e.g. 5 images only has ~0.67× container width left to scroll), so
    // the very first click clamps straight to the end and the "next" button
    // is already disabled by the time a second click is attempted.
    const stepWidth = () => {
      const [first, second] = row.querySelectorAll(VISIBLE_IMG);
      if (first && second) return second.offsetLeft - first.offsetLeft;
      return row.clientWidth / 3;
    };
    const makeNavButton = (direction, label, path) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `image-row-nav image-row-${direction > 0 ? 'next' : 'prev'}`;
      btn.setAttribute('aria-label', label);
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        row.scrollBy({ left: direction * stepWidth(), behavior: 'smooth' });
      });
      return btn;
    };
    const prevBtn = makeNavButton(-1, '上一張圖片', 'm15 18-6-6 6-6');
    const nextBtn = makeNavButton(1, '下一張圖片', 'm9 18 6-6-6-6');
    // The *initial* "next" state deliberately does NOT come from measuring
    // row.scrollWidth. Read synchronously right after the replaceWith/
    // appendChild move above (or even one requestAnimationFrame later),
    // scrollWidth intermittently still reflects layout from before the
    // browser has reconciled the row's :has(img:nth-child(4))
    // nowrap/overflow-x switch, reading as if there were no overflow at all —
    // which disables "next" immediately. Nothing would ever re-run this check
    // afterward (only a `scroll` event does, and a disabled button can never
    // produce one), so a single premature reading here means permanently
    // stuck, not just briefly wrong. We already know independently, from
    // imageCount > 3 above, that there IS more content than fits — so start
    // "next" enabled unconditionally instead of re-deriving that from a
    // layout read that isn't reliably ready yet.
    nextBtn.disabled = false;
    prevBtn.disabled = true; // always true at scrollLeft 0 — no layout read needed
    const updateNavState = () => {
      prevBtn.disabled = row.scrollLeft <= 1;
      nextBtn.disabled = row.scrollLeft >= row.scrollWidth - row.clientWidth - 1;
    };
    row.addEventListener('scroll', updateNavState);
    wrap.appendChild(prevBtn);
    wrap.appendChild(nextBtn);
  });
}

// Ref to the live .presentation-slide element, so image rows can be
// re-enhanced when its content changes without the element itself being
// remounted (e.g. jumpToDeck landing back on page 0, where :key="currentPage"
// stays the same but v-html's content changes underneath it).
const slideEl = ref(null);
function setSlideEl(el) {
  slideEl.value = el;
  enhanceImageRows(el);
}
watch(
  () => currentSlide.value.html,
  async () => {
    await nextTick();
    enhanceImageRows(slideEl.value);
  },
);

function handleSlideClick(e) {
  // Clicks on a player's own controls (play, seek, fullscreen) belong to the
  // <video>; don't let the lightbox/link handling below preventDefault them.
  if (e.target.closest('video')) return;
  const link = e.target.closest('a[href]');
  if (link) {
    e.preventDefault();
    // "#imgN" is a link authored as `[圖一](#img1)` (see personalReportPrompt.js)
    // that jumps straight to a specific image instead of navigating anywhere —
    // the matching <img id="img1"> lives elsewhere on the same slide.
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#')) {
      const targetImg = e.currentTarget.querySelector(`img[id="${CSS.escape(href.slice(1))}"]`);
      if (targetImg) openLightboxOn(e.currentTarget, targetImg);
      return;
    }
    window.open(link.href, '_blank', 'noopener');
    return;
  }
  const img = e.target.closest('img[src]');
  if (img) {
    e.preventDefault();
    openLightboxOn(e.currentTarget, img);
  }
}

watch(
  () => presentation.isOpen,
  (isOpen) => {
    document.body.style.overflow = isOpen ? 'hidden' : 'auto';
  },
);

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', handleResize);
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  clearTimeout(resizeTimer);
  clearTimeout(recentlyChangedTimer);
  document.body.style.overflow = 'auto';
});
</script>

<template>
  <div v-if="presentation.isOpen" class="presentation-shell fixed inset-0 z-50 flex flex-col">
    <div class="presentation-topbar flex justify-between items-center px-6 py-1.5 border-b">
      <div class="flex items-center space-x-3">
        <button
          v-if="presentation.decks.length > 1"
          class="presentation-icon-btn p-1.5 rounded-full"
          :title="outlineOpen ? '隱藏議程大綱' : '顯示議程大綱'"
          @click="toggleOutline"
        >
          <PanelLeftClose v-if="outlineOpen" class="w-4 h-4" />
          <PanelLeftOpen v-else class="w-4 h-4" />
        </button>
        <span class="presentation-title font-medium">{{ topbarTitle }}</span>
        <span v-if="currentSlide.owner" class="presentation-owner-badge">Owner：{{ currentSlide.owner }}</span>
      </div>
      <div class="flex items-center space-x-4">
        <button
          v-if="presentation.onEdit"
          class="presentation-btn flex items-center px-3 py-1 rounded-full text-sm font-medium"
          @click="handleEdit"
        >
          <Pencil class="w-4 h-4 mr-1.5" />
          {{ presentation.editLabel }}
        </button>
        <button class="presentation-icon-btn p-1.5 rounded-full" @click="presentation.close">
          <X class="w-5 h-5" />
        </button>
      </div>
    </div>

    <div class="presentation-body flex-1 flex min-h-0">
      <aside v-if="outlineOpen && presentation.decks.length > 1" class="presentation-outline shrink-0">
        <div class="presentation-outline-header">
          <div class="presentation-outline-eyebrow">Outline</div>
          <!-- <div v-if="outlineContext" class="presentation-outline-context">{{ outlineContext }}</div> -->
        </div>
        <ol class="presentation-outline-list">
          <li
            v-for="(deck, index) in presentation.decks"
            :key="index"
            :ref="(el) => setOutlineItemRef(el, index)"
            class="presentation-outline-item"
            :class="{
              'is-current': index === presentation.deckIndex,
              'is-done': index < presentation.deckIndex,
              'is-next': index === presentation.deckIndex + 1,
              'is-just-switched': index === recentlyChangedDeck,
            }"
            @click="jumpToDeck(index)"
          >
            <span class="presentation-outline-index">
              <Check v-if="index < presentation.deckIndex" class="w-3 h-3" />
              <template v-else>{{ index + 1 }}</template>
            </span>
            <div class="presentation-outline-text">
              <div class="presentation-outline-title">{{ outlineRowTitle(deck) }}</div>
              <div v-if="index === presentation.deckIndex" class="presentation-outline-meta">
                第 {{ currentPage + 1 }}/{{ presentation.pages.length }} 頁
              </div>
              <div v-else-if="index === presentation.deckIndex + 1" class="presentation-outline-meta presentation-outline-next">
                接下來
              </div>
              <div class="presentation-outline-turn-pill">換你了</div>
            </div>
          </li>
        </ol>
      </aside>

      <div ref="stageRef" class="presentation-stage flex-1 relative overflow-hidden">
        <Transition v-if="paginated" name="slide-fade" mode="out-in">
          <div
            :key="currentPage"
            :ref="setSlideEl"
            class="presentation-slide"
            v-html="currentSlide.html"
            @click="handleSlideClick"
          ></div>
        </Transition>
      </div>
    </div>

    <div class="presentation-navbar flex items-center justify-between px-6 py-1.5 border-t">
      <button class="presentation-nav-btn" :disabled="isAtFirstDeckPage()" @click="prev">← 上一頁</button>
      <div class="flex items-center gap-3">
        <span class="presentation-page-info">{{ globalPageNumber }} / {{ presentation.totalPages }}</span>
        <div class="presentation-progress-bar">
          <div
            class="presentation-progress-fill"
            :style="{ width: (globalPageNumber / presentation.totalPages) * 100 + '%' }"
          ></div>
        </div>
        <span class="presentation-hint hidden md:inline select-none">← → 切換頁面．Esc 關閉簡報</span>
      </div>
      <button
        class="presentation-nav-btn"
        :disabled="isAtLastDeckPage()"
        @click="next"
      >
        下一頁 →
      </button>
    </div>

    <Transition name="lightbox-fade">
      <div v-if="lightboxSrc" class="presentation-lightbox" @click="closeLightbox">
        <button class="presentation-lightbox-close" title="關閉" @click="closeLightbox">
          <X class="w-5 h-5" />
        </button>
        <button
          v-if="lightboxImages.length > 1"
          class="presentation-lightbox-nav presentation-lightbox-prev"
          title="上一張圖"
          :disabled="lightboxIndex === 0"
          @click.stop="lightboxPrev"
        >
          <ChevronLeft class="w-5 h-5" />
        </button>
        <img :src="lightboxSrc" class="presentation-lightbox-img" @click.stop />
        <button
          v-if="lightboxImages.length > 1"
          class="presentation-lightbox-nav presentation-lightbox-next"
          title="下一張圖"
          :disabled="lightboxIndex === lightboxImages.length - 1"
          @click.stop="lightboxNext"
        >
          <ChevronRight class="w-5 h-5" />
        </button>
        <span v-if="lightboxImages.length > 1" class="presentation-lightbox-count">
          {{ lightboxIndex + 1 }} / {{ lightboxImages.length }}
        </span>
      </div>
    </Transition>
  </div>
</template>
