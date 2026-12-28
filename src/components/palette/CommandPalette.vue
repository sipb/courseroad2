<template>
  <BaseSheet
    v-model="isOpen"
    label="Search subjects and commands"
    width="640px"
    placement="top"
    :close-button="false"
    initial-focus=".palette-input"
    class="palette"
    @close-auto-focus="onCloseAutoFocus"
  >
    <BaseComboboxRoot
      ref="comboRoot"
      class="palette-combobox"
      @highlight="highlighted = $event"
      @keydown.capture="onKeydownCapture"
      @pointerdown.capture="lastInput = 'pointer'"
    >
      <div class="palette-input-row">
        <BaseIcon name="search" :size="16" class="palette-search-icon" />
        <div class="palette-tokens">
          <button
            v-for="token in activeTokens"
            :key="token.key"
            type="button"
            class="token-chip"
            :aria-label="`Remove filter ${token.label}`"
            @click="removeToken(token.key)"
          >
            {{ token.label }}
            <BaseIcon name="close" :size="9" />
          </button>
          <BaseComboboxInput
            ref="inputEl"
            v-model="query"
            class="palette-input"
            data-cy="classSearchInput"
            placeholder="Search subjects, filters, commands..."
            aria-label="Search subjects, filters, and commands"
            aria-describedby="paletteHelp"
            spellcheck="false"
            @keydown="onInputKeydown"
          />
        </div>
        <BaseKbd class="palette-kbd" :keys="['esc']" aria-hidden="true" />
      </div>
      <span id="paletteHelp" hidden>
        Up and down arrows move through the results. Enter opens a subject or
        runs a command; Tab places the subject on your road.
      </span>
      <div class="sr-only" role="status">{{ resultSummary }}</div>

      <div v-if="tokenSuggestions.length" class="token-suggest-row">
        <span class="token-suggest-label">Filters:</span>
        <BaseChip
          v-for="suggestion in tokenSuggestions"
          :key="suggestion.key"
          interactive
          @click="addToken(suggestion.key)"
        >
          {{ suggestion.label }}
        </BaseChip>
      </div>

      <BaseComboboxList label="Results" class="palette-list" @escape="onEscape">
        <!-- favorites, first, before any search (empty query, no filter) -->
        <BaseComboboxGroup
          v-if="favoriteSubjects.length"
          label-class="palette-section"
        >
          <template #label>Favorites</template>
          <PaletteClassRow
            v-for="subject in favoriteSubjects"
            :key="subject.subject_id"
            :subject="subject"
            :value="`favorite:${subject.subject_id}`"
            :highlighted="highlighted === `favorite:${subject.subject_id}`"
            :data-cy="'favoriteInSearch' + subject.subject_id.replace('.', '_')"
            @pointerdown="rowPointerDown($event, subject)"
            @select="onClassSelect(subject)"
          />
        </BaseComboboxGroup>

        <!-- requirement-aware suggestions (empty query only) -->
        <BaseComboboxGroup
          v-if="showAuditSuggestions"
          label-class="palette-section"
        >
          <template #label>From your progress</template>
          <BaseComboboxItem
            v-for="suggestion in auditSuggestions"
            :key="suggestion.label"
            :value="`audit:${suggestion.label}`"
            class="palette-row suggestion-row"
            @select="applyAuditSuggestion(suggestion)"
          >
            <span class="row-icon ok">
              <BaseIcon name="check" :size="14" />
            </span>
            <span class="row-main">
              <span class="row-title">{{ suggestion.label }}</span>
              <span class="row-sub">{{ suggestion.detail }}</span>
            </span>
          </BaseComboboxItem>
        </BaseComboboxGroup>

        <!-- classes -->
        <BaseComboboxGroup
          v-if="classResults.length"
          label-class="palette-section"
        >
          <template #label>
            Subjects
            <span v-if="resultOverflow > 0" class="section-note">
              (showing {{ classResults.length }} of
              {{ classResults.length + resultOverflow }})
            </span>
          </template>
          <PaletteClassRow
            v-for="subject in classResults"
            :key="subject.subject_id"
            :subject="subject"
            :value="`class:${subject.subject_id}`"
            :highlighted="highlighted === `class:${subject.subject_id}`"
            :data-cy="'classInSearch' + subject.subject_id.replace('.', '_')"
            @pointerdown="rowPointerDown($event, subject)"
            @select="onClassSelect(subject)"
          />
          <!-- mousedown.prevent: a click leaves focus in the input, so the
               arrow keys carry on through the new rows -->
          <BaseComboboxItem
            v-if="resultOverflow > 0"
            value="more:subjects"
            class="palette-row more-row"
            data-cy="paletteShowMore"
            @mousedown.prevent
            @select="showMore"
          >
            <span class="row-icon">
              <BaseIcon name="chevronDown" :size="14" />
            </span>
            <span class="row-title"
              >Show {{ Math.min(PAGE, resultOverflow) }} more</span
            >
          </BaseComboboxItem>
        </BaseComboboxGroup>

        <!-- actions -->
        <BaseComboboxGroup
          v-if="actionResults.length"
          label-class="palette-section"
        >
          <template #label>Actions</template>
          <BaseComboboxItem
            v-for="action in actionResults"
            :key="action.label"
            :value="`action:${action.label}`"
            class="palette-row action-row"
            @select="runAction(action)"
          >
            <span class="row-icon">
              <BaseIcon :name="action.icon" :size="14" />
            </span>
            <span class="row-main">
              <span class="row-title">{{ action.label }}</span>
              <span v-if="action.detail" class="row-sub">{{
                action.detail
              }}</span>
            </span>
          </BaseComboboxItem>
        </BaseComboboxGroup>

        <div v-if="catalog.failed.value" class="palette-empty" role="alert">
          The subject catalog didn't load.
          <BaseButton
            variant="link"
            size="sm"
            :loading="catalog.fetching.value"
            @click="catalog.refetch()"
          >
            Try again
          </BaseButton>
        </div>
        <div
          v-else-if="catalog.loading.value && query.trim().length"
          class="palette-empty"
          role="status"
        >
          Loading the subject catalog...
        </div>
        <div
          v-else-if="
            !classResults.length &&
            !actionResults.length &&
            !showAuditSuggestions
          "
          class="palette-empty"
        >
          No subjects match. Check the subject number, or remove a
          filter.<template v-if="tokenSuggestions.length">
            <BaseKbd :keys="['Tab']" /> applies the suggested filter.</template
          >
        </div>
      </BaseComboboxList>

      <!-- The filter grammar's one line of documentation. A footer rather
           than part of the empty state: with an empty query the base
           actions always render, so an empty-state hint could never
           appear. -->
      <div
        v-if="!query.length && !hasActiveFilters"
        class="palette-hint"
        data-cy="paletteGrammarHint"
      >
        <template v-if="catalog.loading.value"
          >Loading the subject catalog. You can compose filters
          meanwhile:</template
        ><template v-else
          >Type to search {{ catalogSize }} subjects, or compose
          filters:</template
        >
        <code>hass-a</code> then <BaseKbd :keys="['Tab']" />,
        <code>spring</code> then <BaseKbd :keys="['Tab']" />.
      </div>
    </BaseComboboxRoot>
  </BaseSheet>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import {
  BaseComboboxGroup,
  BaseComboboxInput,
  BaseComboboxItem,
  BaseComboboxList,
  BaseComboboxRoot,
} from "../../design/components/BaseCombobox";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseChip from "../../design/components/BaseChip.vue";
import BaseIcon, { type IconName } from "../../design/components/BaseIcon.vue";
import BaseKbd from "../../design/components/BaseKbd.vue";
import BaseSheet from "../../design/components/BaseSheet.vue";
import { useIsMobile } from "../../composables/useIsMobile";
import {
  chosenFiltersFor,
  REQUIREMENT_TOKENS,
  TOKEN_DEFS,
  type TokenDef,
} from "../../lib/commandTokens";
import { semesterType } from "../../lib/offering";
import { SearchIndex } from "../../lib/search";
import { sortCoursesList } from "../../lib/audit";
import { openAttributeGaps } from "../../lib/suggestions";
import type { Subject } from "../../lib/types";
import { useAuditStore } from "../../stores/audit";
import { useCourseDataStore } from "../../stores/courseData";
import { useFavoritesStore } from "../../stores/favorites";
import { useCatalogState } from "../../queries/catalog";
import PaletteClassRow from "./PaletteClassRow.vue";
import { getSubject } from "../../lib/types";
import { dragNewSubject } from "../../stores/dragdrop";
import { history } from "../../stores/history";

const isOpen = defineModel<boolean>({ required: true });

const emit = defineEmits<{
  (e: "action", name: string, payload?: string): void;
}>();

const store = useCourseDataStore();
const catalog = useCatalogState();
const auditStore = useAuditStore();
const isMobile = useIsMobile();

const inputEl = useTemplateRef("inputEl");
const comboRoot = useTemplateRef("comboRoot");
const query = ref("");

/* Tokens */

const activeTokenKeys = ref<string[]>([]);

const activeTokens = computed(() =>
  activeTokenKeys.value
    .map((key) => TOKEN_DEFS.find((t) => t.key === key))
    .filter((t): t is TokenDef => t !== undefined),
);

const chosenFilters = computed(() => chosenFiltersFor(activeTokens.value));

const hasActiveFilters = computed(() => activeTokenKeys.value.length > 0);

function addToken(key: string) {
  if (!activeTokenKeys.value.includes(key)) {
    activeTokenKeys.value.push(key);
  }
  // strip the matched word from the query
  const word = currentWord.value.toLowerCase();
  if (word.length) {
    const def = TOKEN_DEFS.find((t) => t.key === key);
    if (def?.aliases.some((a) => a.startsWith(word))) {
      query.value = query.value
        .slice(0, query.value.length - currentWord.value.length)
        .trimEnd();
    }
  }
  inputEl.value?.focus();
}

function removeToken(key: string) {
  activeTokenKeys.value = activeTokenKeys.value.filter((k) => k !== key);
  inputEl.value?.focus();
}

const currentWord = computed(() => {
  const parts = query.value.split(/\s+/);
  return parts.at(-1) ?? "";
});

const tokenSuggestions = computed(() => {
  const word = currentWord.value.toLowerCase();
  if (word.length < 2) {
    return [];
  }
  return TOKEN_DEFS.filter(
    (t) =>
      !activeTokenKeys.value.includes(t.key) &&
      t.aliases.some((a) => a.startsWith(word)),
  ).slice(0, 5);
});

/* Search */

const searchIndex = new SearchIndex();

const allSubjects = computed(() =>
  (store.genericCourses as Subject[]).concat(store.subjectsInfo as Subject[]),
);

watch(allSubjects, (subjects) => searchIndex.setSubjects(subjects), {
  immediate: true,
});

const catalogSize = computed(() => allSubjects.value.length);

const PAGE = 50;
const shownResults = ref(PAGE);

const fullResults = computed(() => {
  void allSubjects.value.length; // reactive dep on catalog updates
  return searchIndex.search(query.value.trim(), chosenFilters.value);
});

const classResults = computed(() =>
  fullResults.value.slice(0, shownResults.value),
);
const resultOverflow = computed(() =>
  Math.max(0, fullResults.value.length - shownResults.value),
);

/** Reveal the next page and highlight its first subject. */
function showMore() {
  const firstNew = fullResults.value[shownResults.value];
  shownResults.value += PAGE;
  void nextTick(() =>
    comboRoot.value?.highlightItem(`class:${firstNew.subject_id}`),
  );
}

/* Actions */

interface PaletteAction {
  label: string;
  detail?: string;
  icon: IconName;
  keywords: string;
  run: () => void;
}

const baseActions = computed<PaletteAction[]>(() => {
  const actions: PaletteAction[] = [
    {
      label: "Settings",
      detail: "Theme, layout, highlighting and panel side",
      icon: "settings",
      keywords: "theme dark light mode switch settings preferences system",
      run: () => emit("action", "open-settings"),
    },
    {
      label: "New road",
      icon: "plus",
      keywords: "new road create plan",
      run: () => emit("action", "create-road"),
    },
    {
      label: "New custom subject",
      detail: "Cross-registered subjects, PE, etc.",
      icon: "pencil",
      keywords: "custom subject activity urop create new class",
      run: () => emit("action", "new-custom-activity"),
    },
    {
      label: "Import a road",
      icon: "import",
      keywords: "import road file upload",
      run: () => emit("action", "open-import"),
    },
    {
      label: "Export this road",
      icon: "download",
      keywords: "export road file download save",
      run: () => emit("action", "export-road"),
    },
    {
      label: "About CourseRoad",
      icon: "info",
      keywords: "about help info credits",
      run: () => emit("action", "open-about"),
    },
  ];
  if (history.canUndo) {
    actions.unshift({
      label: `Undo: ${history.undoLabel}`,
      icon: "undo",
      keywords: "undo revert back",
      run: () => emit("action", "undo"),
    });
  }
  if (history.canRedo) {
    actions.unshift({
      label: `Redo: ${history.redoLabel}`,
      icon: "redo",
      keywords: "redo again forward",
      run: () => emit("action", "redo"),
    });
  }
  // The graph is not offered on mobile: it can grow heavy enough to slow
  // or crash the browser there.
  if (!isMobile.value) {
    actions.push({
      label: "Explore connections",
      detail: "See which subjects connect to the ones on your road",
      icon: "graph",
      keywords: "explore connections graph discover related crossings",
      run: () => emit("action", "open-explore"),
    });
  }
  // jump to roads
  for (const [roadID, road] of Object.entries(store.roads)) {
    if (roadID !== store.activeRoad) {
      actions.push({
        label: `Go to road: ${road.name}`,
        icon: "plan",
        keywords: `road switch go ${road.name.toLowerCase()}`,
        run: () => emit("action", "switch-road", roadID),
      });
    }
  }
  return actions;
});

const programActions = computed<PaletteAction[]>(() => {
  if (query.value.trim().length < 2) {
    return [];
  }
  const selected = store.roads[store.activeRoad]?.contents.coursesOfStudy ?? [];
  return sortCoursesList(auditStore.reqList)
    .filter((entry) => !selected.includes(entry.key))
    .filter((entry) =>
      entry["medium-title"]
        .toLowerCase()
        .includes(query.value.trim().toLowerCase()),
    )
    .slice(0, 4)
    .map((entry) => ({
      label: `Add program: ${entry["medium-title"]}`,
      icon: "plus",
      keywords: "",
      // runAction() keeps the palette open after this action so several
      // programs can be added in one go.
      run: () => {
        store.addReq(entry.key);
      },
    }));
});

const actionResults = computed<PaletteAction[]>(() => {
  const q = query.value.trim().toLowerCase();
  let matches: PaletteAction[];
  if (q.length === 0) {
    matches = hasActiveFilters.value ? [] : baseActions.value.slice(0, 4);
  } else {
    matches = baseActions.value.filter(
      (action) =>
        action.label.toLowerCase().includes(q) || action.keywords.includes(q),
    );
  }
  return [...matches, ...programActions.value].slice(0, 6);
});

function runAction(action: PaletteAction) {
  action.run();
  if (!action.label.startsWith("Add program")) {
    closeAfterAction();
  }
}

/* Requirement-aware suggestions */

interface AuditSuggestion {
  label: string;
  detail: string;
  tokens: string[];
}

const auditSuggestions = computed<AuditSuggestion[]>(() => {
  if (
    query.value.length > 0 ||
    hasActiveFilters.value ||
    !store.hasGIRReqList
  ) {
    return [];
  }
  const suggestions: AuditSuggestion[] = [];
  const nextSeason =
    semesterType(store.currentSemester) === "Spring" ? "fall" : "spring";
  for (const req of openAttributeGaps(
    Object.values(auditStore.reqTrees),
  ).keys()) {
    // Only HASS and CI gaps are offered here; Lab and REST are not.
    const token = /^(HASS|CI)-/.test(req) ? REQUIREMENT_TOKENS[req] : undefined;
    if (token === undefined) {
      continue;
    }
    suggestions.push({
      label: `${req} still needed`,
      detail: `Show ${req} subjects offered in the ${nextSeason}`,
      tokens: [token, nextSeason],
    });
    if (suggestions.length >= 3) {
      break;
    }
  }
  return suggestions;
});

const showAuditSuggestions = computed(
  () => auditSuggestions.value.length > 0 && query.value.length === 0,
);

function applyAuditSuggestion(suggestion: AuditSuggestion) {
  for (const token of suggestion.tokens) {
    if (!activeTokenKeys.value.includes(token)) {
      activeTokenKeys.value.push(token);
    }
  }
  inputEl.value?.focus();
}

/* Selection model */

// The highlighted item's value ("class:6.006", "action:...", "audit:..."),
// from the combobox. It is the input's aria-activedescendant.
const highlighted = ref<string | undefined>(undefined);

const totalCount = computed(
  () =>
    favoriteSubjects.value.length +
    (showAuditSuggestions.value ? auditSuggestions.value.length : 0) +
    classResults.value.length +
    actionResults.value.length,
);

// New results under the input: back to one page, with the first highlighted.
watch(
  [query, activeTokenKeys],
  () => {
    shownResults.value = PAGE;
    void nextTick(() => comboRoot.value?.highlightFirst());
  },
  { deep: true },
);

/* Favorites: the student's list, before any search */
const favoritesStore = useFavoritesStore();
const favoriteSubjects = computed<Subject[]>(() => {
  if (query.value.length > 0 || hasActiveFilters.value) {
    return [];
  }
  // A favorite the catalog no longer has (or hasn't loaded yet) is skipped.
  return favoritesStore.ids
    .map((id) => getSubject(store.catalog, id))
    .filter((subject): subject is Subject => subject !== undefined);
});

function highlightedClass(): Subject | undefined {
  const value = highlighted.value ?? "";
  const [kind, id] = [
    value.slice(0, value.indexOf(":")),
    value.slice(value.indexOf(":") + 1),
  ];
  const list =
    kind === "class"
      ? classResults.value
      : kind === "favorite"
        ? favoriteSubjects.value
        : [];
  return list.find((subject) => subject.subject_id === id);
}

/* Enter opens a class, a click places it. The combobox chooses on Enter
   by clicking the highlighted item, so the choice itself can't say which
   it was; the last key or pointer press does. */
const lastInput = ref<"keyboard" | "pointer">("keyboard");

function onKeydownCapture(event: KeyboardEvent) {
  lastInput.value = "keyboard";
  // The open shortcut closes it again (the global listener stands aside
  // inside a dialog).
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    dismiss();
  }
}

function onClassSelect(subject: Subject) {
  if (lastInput.value === "keyboard") {
    openClass(subject);
  } else {
    placeClass(subject);
  }
}

function onInputKeydown(event: KeyboardEvent) {
  if (event.key === "Backspace" && query.value === "") {
    activeTokenKeys.value.pop();
    return;
  }
  // Tab completes a filter or places the highlighted class when there is one
  // (never Shift+Tab); consumed, so the dialog's focus trap skips it.
  if (event.key === "Tab" && !event.shiftKey) {
    if (tokenSuggestions.value.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      addToken(tokenSuggestions.value[0].key);
      return;
    }
    const subject = highlightedClass();
    if (subject !== undefined) {
      event.preventDefault();
      event.stopPropagation();
      placeClass(subject);
    }
  }
}

/**
 * Escape closes the palette from anywhere inside it. The result list is
 * the top dismissable layer, so it gets the keypress; marking it consumed
 * keeps ClassDetail's and RoadCanvas's window listeners off it: one
 * Escape, one layer.
 */
function onEscape(event: KeyboardEvent) {
  event.preventDefault();
  dismiss();
}

/* Result count, spoken: settles for a beat so typing isn't read
   letter by letter */
const resultSummary = ref("");
let summaryTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  [() => isOpen.value, totalCount, query, activeTokenKeys],
  () => {
    clearTimeout(summaryTimer);
    if (!isOpen.value) {
      resultSummary.value = "";
      return;
    }
    summaryTimer = setTimeout(() => {
      resultSummary.value = describeResults();
    }, 500);
  },
  { deep: true },
);
onBeforeUnmount(() => clearTimeout(summaryTimer));

function describeResults(): string {
  const favorites = favoriteSubjects.value.length;
  if (favorites > 0 || showAuditSuggestions.value) {
    const parts: string[] = [];
    if (favorites > 0) {
      parts.push(`${favorites} ${favorites === 1 ? "favorite" : "favorites"}`);
    }
    if (showAuditSuggestions.value) {
      parts.push(
        `${auditSuggestions.value.length} suggestions from your progress`,
      );
    }
    return parts.join(", ");
  }
  const classes = classResults.value.length;
  const actions = actionResults.value.length;
  if (classes === 0 && actions === 0) {
    return "No results";
  }
  const parts: string[] = [];
  if (classes > 0) {
    parts.push(
      resultOverflow.value > 0
        ? `${classes + resultOverflow.value} subjects, showing ${classes}`
        : `${classes} ${classes === 1 ? "subject" : "subjects"}`,
    );
  }
  if (actions > 0) {
    parts.push(`${actions} ${actions === 1 ? "command" : "commands"}`);
  }
  return parts.join(", ");
}

/* Behaviors */

/* Click and Tab arm canvas placement; Enter opens the detail. The
   pointerdown that precedes every click runs dragStartClass first, which
   presets itemAdding with the same subject and addingFromCard false, so
   the addFromCard here overwrites rather than double-arms. */

function openClass(subject: Subject) {
  // Let go of the input before the detail opens, so focus is stranded
  // and the detail takes it (see ClassDetail's takeStrandedFocus).
  inputEl.value?.blur();
  store.pushClassStack(subject.subject_id);
  closeAfterAction();
}

function placeClass(subject: Subject) {
  store.addFromCard(subject);
  closeAfterAction();
}

function rowPointerDown(event: PointerEvent, subject: Subject) {
  dragNewSubject(event, subject);
}

/* The dialog returns focus on dismiss, but not after opening a class,
   placing one, or running a command: focus belongs to what that opened. */
let returnFocus = true;

function dismiss() {
  returnFocus = true;
  isOpen.value = false;
}

function closeAfterAction() {
  returnFocus = false;
  isOpen.value = false;
}

function onCloseAutoFocus(event: Event) {
  if (!returnFocus) {
    event.preventDefault();
  }
}

watch(
  () => isOpen.value,
  (open) => {
    if (open) {
      returnFocus = true;
      lastInput.value = "keyboard";
      query.value = "";
      activeTokenKeys.value = [];
    }
  },
);

defineExpose({
  openWithTokens: (tokens: string[]) => {
    isOpen.value = true;
    void nextTick(() => {
      activeTokenKeys.value = [...tokens];
      inputEl.value?.focus();
    });
  },
  openWithQuery: (text: string) => {
    isOpen.value = true;
    void nextTick(() => {
      query.value = text;
      inputEl.value?.focus();
      inputEl.value?.select();
    });
  },
});
</script>

<style>
/* Not scoped: the panel is BaseSheet's, teleported by Reka, and the rows
   are Reka's elements; every rule is under .palette (the panel's class)
   instead. */
.palette-combobox {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.palette .palette-input-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--base-line);
}
.palette .palette-search-icon {
  color: var(--base-ink-3);
}
.palette .palette-tokens {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  min-width: 0;
}
.palette .token-chip {
  /* 24px: the minimum target size (WCAG 2.5.8) */
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font: var(--text-small);
  font-weight: 600;
  color: var(--base-on-accent);
  background: var(--base-accent-fill);
  border: none;
  border-radius: var(--radius-full);
  padding: var(--space-05) var(--space-2);
  cursor: pointer;
}
.palette .token-chip:focus-visible {
  outline: none;
  box-shadow: var(--base-focus-ring);
}
.palette .palette-input {
  flex: 1;
  min-width: 140px;
  font: var(--text-body-lg);
  color: var(--base-ink);
  background: transparent;
  border: none;
  outline: none;
  height: 30px;
}
.palette .palette-input::placeholder {
  color: var(--base-ink-3);
}

.palette .token-suggest-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--base-line);
  background: var(--base-surface-2);
}
.palette .token-suggest-label {
  font: var(--text-small);
  color: var(--base-ink-3);
}

.palette .palette-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-2);
}
.palette .palette-section {
  font: var(--text-micro);
  color: var(--base-ink-3);
  padding: var(--space-2) var(--space-3) var(--space-1);
}
/* The count aside is secondary: lighter weight than the head it follows. */
.palette .section-note {
  font-weight: 400;
}

.palette .palette-row {
  gap: var(--space-3);
  width: 100%;
  padding: 6px var(--space-3);
}
.palette .class-row {
  cursor: grab;
}

.palette .row-dept {
  width: 8px;
  height: 24px;
  border-radius: var(--radius-full);
  flex-shrink: 0;
  background: color-mix(
    in srgb,
    var(--dept-color, var(--base-line-strong)) var(--dept-rest-mix),
    var(--base-line-strong)
  );
  transition: background-color var(--motion-quick) var(--ease-out);
}
.palette .palette-row[data-highlighted] .row-dept {
  background: var(--dept-color);
}
.palette .row-id {
  font: var(--text-id);
  color: var(--base-ink);
  min-width: 72px;
  flex-shrink: 0;
}
.palette .row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-xs);
  background: var(--base-surface-sunken);
  color: var(--base-ink-2);
  flex-shrink: 0;
}
.palette .row-icon.ok {
  background: var(--base-ok-tint);
  color: var(--base-ok);
}
.palette .row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
/* single nowrap lines: tight leading, the 2px margin does the separating */
.palette .row-title {
  font: var(--text-body);
  line-height: 1.3;
  color: var(--base-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.palette .row-sub {
  font: var(--text-small);
  line-height: 1.3;
  color: var(--base-ink-3);
  margin-top: var(--space-05);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.palette .row-place {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font: var(--text-small);
  color: var(--base-ink-3);
  white-space: nowrap;
}
/* Key hints mean nothing without a keyboard, and on a phone they squeeze
   the class title to a few letters. */
@media (pointer: coarse) {
  .palette .row-place,
  .palette .palette-kbd {
    display: none;
  }
}

.palette .palette-empty {
  padding: var(--space-6) var(--space-4);
  font: var(--text-body);
  color: var(--base-ink-3);
  text-align: center;
}

.palette .palette-hint {
  border-top: 1px solid var(--base-line);
  padding: var(--space-2) var(--space-4);
  font: var(--text-small);
  color: var(--base-ink-3);
}
.palette .palette-hint code {
  font: var(--text-id-small);
  background: var(--base-surface-sunken);
  border-radius: var(--radius-xs);
  padding: 1px 5px;
}
</style>
