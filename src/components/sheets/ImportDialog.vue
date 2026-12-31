<template>
  <BaseSheet v-model="isOpen" label="Import road" width="480px">
    <div class="import-sheet">
      <div class="import-head">
        <h2 class="import-title">Import a road</h2>
      </div>

      <BaseInput
        v-model="roadtitle"
        label="Road name"
        placeholder="Junior spring draft"
        data-cy="importRoadTitle"
        :invalid="nameError !== undefined"
        :error="nameError"
        @keyup.enter="importRoad"
      />

      <label class="import-file">
        <input
          id="file"
          type="file"
          accept=".road"
          data-cy="importRoadFileInput"
          @input="onFileChange"
        />
        <span class="import-file-label">
          <BaseIcon name="file" :size="14" />
          {{ fileName ?? "Choose a .road file" }}
        </span>
      </label>

      <BaseTextarea
        v-model="inputtext"
        label="...or paste a road here"
        monospace
        :rows="5"
        data-cy="importRoadText"
        spellcheck="false"
      />

      <p v-if="badinput" class="import-error" role="alert">
        That isn't a valid <code>.road</code> file. Only files exported from
        CourseRoad can be imported.
      </p>

      <div class="import-actions">
        <BaseButton variant="ghost" @click="close">Cancel</BaseButton>
        <BaseButton
          variant="primary"
          :disabled="nameError !== undefined || inputtext === ''"
          data-cy="importRoadSubmitButton"
          @click="importRoad"
        >
          Import road
        </BaseButton>
      </div>
    </div>
  </BaseSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import BaseButton from "../../design/components/BaseButton.vue";
import BaseTextarea from "../../design/components/BaseTextarea.vue";
import BaseSheet from "../../design/components/BaseSheet.vue";
import BaseIcon from "../../design/components/BaseIcon.vue";
import BaseInput from "../../design/components/BaseInput.vue";
import { toast } from "../../design/toast";
import { parseRoadFile, uniqueRoadName } from "../../lib/roads";
import type { ProgressAssertion, SelectedSubject } from "../../lib/types";
import { useCourseDataStore } from "../../stores/courseData";

const isOpen = defineModel<boolean>({ required: true });

const emit = defineEmits<{
  (
    e: "add-road",
    name: string,
    coursesOfStudy: string[],
    selectedSubjects: SelectedSubject[][],
    progressOverrides: Record<string, number>,
    progressAssertions: Record<string, ProgressAssertion>,
  ): void;
}>();

const store = useCourseDataStore();

const inputtext = ref("");
const roadtitle = ref("");
const badinput = ref(false);
const fileName = ref<string>();
/** The name this dialog filled in, so a later file pick may replace it. */
const suggestedName = ref("");

watch(
  () => isOpen.value,
  (open) => {
    if (open) {
      inputtext.value = "";
      // Naming is not a gate elsewhere (a new road is "Untitled road", a
      // file names the road after itself), so pasting must not stall on
      // an empty field.
      suggestedName.value = uniqueRoadName(store.roads, "Imported road");
      roadtitle.value = suggestedName.value;
      badinput.value = false;
      fileName.value = undefined;
    }
  },
);

const hasDuplicateName = computed(() => {
  const title = roadtitle.value.trim().toLowerCase();
  if (!title) {
    return false;
  }
  return Object.keys(store.roads).some(
    (road) => store.roads[road].name.trim().toLowerCase() === title,
  );
});

/** Why the import cannot run, as far as the name goes. The button reads this too. */
const nameError = computed(() => {
  if (roadtitle.value === "") {
    return "A road name is required.";
  }
  if (hasDuplicateName.value) {
    return "There's already a road with this name.";
  }
  return undefined;
});

function close() {
  isOpen.value = false;
}

function onFileChange(event: Event) {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) {
    return;
  }
  if (!file.name.toLowerCase().endsWith(".road")) {
    flagBadInput();
    return;
  }
  fileName.value = file.name;
  // The file's own name wins over the suggestion, but never over a name
  // the student typed.
  if (roadtitle.value === "" || roadtitle.value === suggestedName.value) {
    roadtitle.value = file.name.substring(0, file.name.length - 5);
  }
  const reader = new FileReader();
  reader.onload = (loadEvent) => {
    inputtext.value = (loadEvent.target?.result as string) ?? "";
  };
  reader.readAsText(file);
}

function importRoad() {
  if (nameError.value !== undefined || inputtext.value === "") {
    // Enter can reach this while the button is disabled; the field already
    // carries the reason.
    return;
  }
  try {
    const parsed = parseRoadFile(inputtext.value, store.catalog);
    emit(
      "add-road",
      roadtitle.value,
      parsed.coursesOfStudy,
      parsed.selectedSubjects,
      parsed.progressOverrides,
      parsed.progressAssertions,
    );
    if (parsed.droppedSubjects.length > 0) {
      const listed = parsed.droppedSubjects.slice(0, 4).join(", ");
      const more =
        parsed.droppedSubjects.length > 4
          ? ` and ${parsed.droppedSubjects.length - 4} more`
          : "";
      toast.warn(
        parsed.droppedSubjects.length === 1
          ? "1 subject was skipped"
          : `${parsed.droppedSubjects.length} subjects were skipped`,
        `Not in the subject catalog: ${listed}${more}.`,
      );
    }
    badinput.value = false;
    close();
  } catch (error) {
    console.error("import failed with error:", error);
    flagBadInput();
  }
}

function flagBadInput() {
  badinput.value = true;
  setTimeout(() => {
    badinput.value = false;
  }, 7000);
}
</script>

<style scoped>
.import-sheet {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  overflow-y: auto;
}
.import-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.import-title {
  font: var(--text-title);
  margin: 0;
}

.import-file input[type="file"] {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.import-file-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--text-body);
  color: var(--base-ink-2);
  border: 1.5px dashed var(--base-line-strong);
  border-radius: var(--radius-sm);
  padding: var(--space-3);
  cursor: pointer;
  transition: border-color var(--motion-quick) var(--ease-out);
}
.import-file-label:hover {
  border-color: var(--base-accent);
  color: var(--base-ink);
}

/* The file input itself is invisible; its label is what shows focus. */
.import-file:focus-within .import-file-label {
  box-shadow: var(--base-focus-ring);
}

.import-error {
  font: var(--text-small);
  color: var(--base-danger);
  margin: 0;
}

.import-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
