<template>
  <div class="styleguide">
    <header class="sg-header">
      <BaseWordmark size="lg" />
      <p class="sg-tagline">
        Every token and component in CourseRoad. Styled components render live;
        behavior primitives are listed with where the app styles them. Switch
        the theme to check both.
      </p>
      <div class="sg-controls">
        <BaseButton variant="subtle" @click="toggleTheme">
          {{ isDark ? "Switch to light" : "Switch to dark" }}
        </BaseButton>
        <RouterLink v-slot="{ href, navigate }" to="/road" custom>
          <BaseLink :href="href" tone="quiet" @click="navigate">
            <BaseIcon name="back" :size="12" class="sg-back-icon" />Back to the
            app
          </BaseLink>
        </RouterLink>
      </div>
    </header>

    <!-- principles -->
    <section class="sg-section">
      <h2 class="sg-h2">Principles</h2>
      <dl class="sg-principles">
        <template v-for="p in principles" :key="p.title">
          <dt class="sg-principle-title">{{ p.title }}</dt>
          <dd class="sg-principle-body">{{ p.body }}</dd>
        </template>
      </dl>
    </section>

    <!-- color -->
    <section class="sg-section">
      <h2 class="sg-h2">Color</h2>
      <p class="sg-body sg-note">
        Cool gray neutrals, MIT cardinal as the single accent, and muted
        semantic tints. Dark mode leads with MIT silver and keeps cardinal for
        the brand mark. Dark values are set by hand, not inverted.
      </p>
      <div class="sg-swatch-grid">
        <div
          v-for="swatch in semanticSwatches"
          :key="swatch.name"
          class="sg-swatch"
        >
          <div
            class="sg-swatch-color"
            :style="{ background: `var(${swatch.varName})` }"
          />
          <span class="sg-swatch-name">{{ swatch.name }}</span>
          <code class="sg-swatch-var">{{ swatch.varName }}</code>
        </div>
      </div>

      <h3 class="sg-h3" style="margin-top: var(--space-6)">
        Department colors
      </h3>
      <p class="sg-body sg-note">
        Every department sits in a fixed OKLCH lightness/chroma band, so chips
        are equally vivid and on-color text passes contrast by construction.
        Hues are carried over from the previous CourseRoad so returning students
        recognize them.
      </p>
      <div class="sg-dept-grid">
        <div
          v-for="dept in deptSwatches"
          :key="dept.key"
          class="sg-dept-chip"
          :style="{
            background: `var(--dept-${dept.key})`,
            color: 'var(--dept-on)',
          }"
        >
          <span class="sg-dept-id">{{ dept.label }}</span>
          <span class="sg-dept-name">{{ dept.name }}</span>
        </div>
      </div>
    </section>

    <!-- type -->
    <section class="sg-section">
      <h2 class="sg-h2">Type</h2>
      <p class="sg-body sg-note">
        Overpass Variable for everything, subject ids included: ids lead by
        weight, and tabular figures keep them aligned down a list. Overpass Mono
        Variable is only for key caps and pasted data.
      </p>
      <div class="sg-type-ramp sg-block">
        <div class="sg-type-row">
          <code class="sg-type-token">--text-display</code>
          <span style="font: var(--text-display)">Plan all four years</span>
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-title</code>
          <span style="font: var(--text-title)"
            >Sophomore spring, 48 units</span
          >
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-heading</code>
          <span style="font: var(--text-heading)">Requirements satisfied</span>
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-body</code>
          <span style="font: var(--text-body)">
            Introduction to Algorithms. Techniques for the design and analysis
            of efficient algorithms.
          </span>
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-small</code>
          <span
            class="meta-list"
            style="font: var(--text-small); color: var(--base-ink-2)"
          >
            <span>Prereq: 6.1200 or 18.062</span>
            <span>12 units</span>
            <span>Fall, Spring</span>
          </span>
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-micro</code>
          <span style="font: var(--text-micro); color: var(--base-ink-3)"
            >Classes</span
          >
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-id</code>
          <span style="font: var(--text-id)">6.006, 18.01, 21M.301</span>
        </div>
        <div class="sg-type-row">
          <code class="sg-type-token">--text-id-small</code>
          <span style="font: var(--text-id-small); color: var(--base-ink-3)"
            >GIR:REST, 6.1210</span
          >
        </div>
      </div>
    </section>

    <!-- space & shape -->
    <section class="sg-section">
      <h2 class="sg-h2">Space &amp; shape</h2>
      <div class="sg-row">
        <div class="sg-half sg-block">
          <h3 class="sg-h3">Spacing on a 4px grid</h3>
          <div class="sg-space-ramp">
            <div
              v-for="s in [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]"
              :key="s"
              class="sg-space-row"
            >
              <code class="sg-type-token">--space-{{ s }}</code>
              <span
                class="sg-space-bar"
                :style="{ width: `var(--space-${s})` }"
              />
            </div>
          </div>
        </div>
        <div class="sg-half sg-block">
          <h3 class="sg-h3">Radius &amp; elevation</h3>
          <div class="sg-shape-row">
            <div
              v-for="r in ['xs', 'sm', 'md', 'lg']"
              :key="r"
              class="sg-radius-demo"
              :style="{ borderRadius: `var(--radius-${r})` }"
            >
              {{ r }}
            </div>
          </div>
          <div class="sg-shape-row" style="margin-top: var(--space-4)">
            <div
              v-for="e in [1, 2, 3]"
              :key="e"
              class="sg-shadow-demo"
              :style="{ boxShadow: `var(--shadow-${e})` }"
            >
              shadow-{{ e }}
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- motion -->
    <section class="sg-section">
      <h2 class="sg-h2">Motion</h2>
      <p class="sg-body sg-note">
        Elements enter with an ease-out curve and leave with an ease-in. Longer
        distances get longer durations. With reduced motion enabled, transitions
        are skipped.
      </p>
      <div class="sg-block">
        <div class="sg-motion-row">
          <BaseButton
            class="sg-motion-play"
            variant="subtle"
            @click="runMotionDemo"
          >
            Play
          </BaseButton>
          <div class="sg-motion-track">
            <div class="sg-motion-lane">
              <code class="sg-motion-label">quick 140ms</code>
              <div
                class="sg-motion-dot quick"
                :class="{ go: motionPlaying }"
              ></div>
            </div>
            <div class="sg-motion-lane">
              <code class="sg-motion-label">standard 220ms</code>
              <div
                class="sg-motion-dot standard"
                :class="{ go: motionPlaying }"
              ></div>
            </div>
            <div class="sg-motion-lane">
              <code class="sg-motion-label">deliberate 340ms</code>
              <div
                class="sg-motion-dot deliberate"
                :class="{ go: motionPlaying }"
              ></div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- components -->
    <section class="sg-section">
      <h2 class="sg-h2">Components</h2>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Buttons</h3>
        <div class="sg-row-wrap">
          <BaseButton variant="primary">Add to plan</BaseButton>
          <BaseButton variant="subtle">Duplicate road</BaseButton>
          <BaseButton variant="ghost">Cancel</BaseButton>
          <BaseButton variant="danger">Delete road</BaseButton>
          <BaseButton variant="primary" disabled>Primary, disabled</BaseButton>
          <BaseButton variant="subtle" disabled>Subtle, disabled</BaseButton>
          <BaseButton variant="primary" loading>Importing...</BaseButton>
          <BaseButton variant="subtle" size="sm">Small</BaseButton>
          <BaseButton variant="ghost" size="xs" icon-only aria-label="Close">
            <BaseIcon name="close" :size="13" />
          </BaseButton>
          <BaseButton variant="link" size="sm">Retry</BaseButton>
          <BaseButton variant="field" style="width: 220px">
            <BaseIcon name="search" :size="14" /> Add classes
          </BaseButton>
          <BaseButton size="sm" href="https://catalog.mit.edu/" external>
            Catalog <BaseIcon name="external" :size="12" />
          </BaseButton>
        </div>
        <p class="sg-body sg-note">
          The field variant stands in for a text field, or names what its menu
          holds: the header's class search and road switcher. It takes the
          field's rings, with a button's focus ring.
        </p>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Links</h3>
        <p class="sg-body sg-note">
          Inline, in a sentence: confirm with the
          <BaseLink href="https://student.mit.edu/" external
            >official audit</BaseLink
          >.
        </p>
        <p class="sg-body sg-note">
          Quiet, standing alone:
          <BaseLink href="https://catalog.mit.edu/" tone="quiet" external
            >Degree charts</BaseLink
          >
        </p>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Checkbox</h3>
        <div class="sg-row-wrap">
          <BaseCheckbox v-model="demoCheck">Show a fifth year</BaseCheckbox>
          <BaseCheckbox :model-value="false" disabled>Disabled</BaseCheckbox>
          <BaseCheckbox :model-value="true" disabled>
            Checked, disabled
          </BaseCheckbox>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Inputs</h3>
        <div class="sg-row-wrap" style="align-items: flex-start">
          <BaseInput
            v-model="demoInput"
            label="Road name"
            placeholder="Junior spring draft"
            hint="Visible on the tab"
            style="width: 260px"
          />
          <BaseInput
            v-model="demoInputInvalid"
            label="New road name"
            invalid
            error="There's already a road with this name."
            style="width: 260px"
          />
          <BaseInput
            v-model="demoInputDisabled"
            label="Disabled field"
            disabled
            style="width: 260px"
          />
        </div>
        <p class="sg-body sg-note">
          Every field sits in a BaseField, which ties its caption, hint and
          error to the control. Its box is one shared shell, so a text field,
          number field, select and text area all rest, hover, focus and fail the
          same way.
        </p>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Number field &amp; select</h3>
        <div class="sg-row-wrap" style="align-items: flex-start">
          <BaseNumberField
            v-model="demoNumber"
            label="Units"
            :min="0"
            style="width: 140px"
          />
          <BaseSelect
            v-model="demoSelect"
            label="Term"
            :options="demoSelectOptions"
            style="width: 200px"
          />
          <BaseSelect
            v-model="demoSelect"
            label="Term"
            :options="demoSelectOptions"
            invalid
            error="Not offered that term."
            style="width: 200px"
          />
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Text area</h3>
        <BaseTextarea
          v-model="demoNote"
          label="Note on 6.006"
          placeholder="Check prereqs with the instructor"
          hint="Up to 280 characters."
          :maxlength="280"
          style="max-width: 420px"
        />
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Progress</h3>
        <div class="sg-row-wrap" style="align-items: flex-start">
          <BaseProgress
            class="sg-progress-demo"
            fill-class="sg-progress-demo-fill"
            :value="68"
          />
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Chips</h3>
        <div class="sg-row-wrap">
          <BaseChip>Fall</BaseChip>
          <BaseChip interactive>HASS-A</BaseChip>
          <BaseChip selected>CI-H</BaseChip>
          <BaseChip closable @close="noop">6-3 Major</BaseChip>
          <BaseChip dept="course-6" closable @close="noop">6.006</BaseChip>
          <BaseChip dept="course-21M">21M.301</BaseChip>
          <BaseChip dept="course-8">8.01</BaseChip>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Drawer</h3>
        <div class="sg-row-wrap">
          <BaseButton variant="subtle" @click="demoDrawer = true">
            Open drawer
          </BaseButton>
          <BaseDrawer v-model="demoDrawer" label="Demo drawer">
            <div class="sg-drawer-demo">
              <strong style="font: var(--text-body-strong)"
                >A bottom sheet</strong
              >
              <span style="font: var(--text-small); color: var(--base-ink-2)">
                Swipe down, tap outside, or press Escape to close.
              </span>
            </div>
          </BaseDrawer>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Popover &amp; tooltip</h3>
        <div class="sg-row-wrap">
          <BasePopover v-model="demoPopover" label="Demo popover">
            <template #anchor="{ toggle, triggerProps }">
              <BaseButton variant="subtle" v-bind="triggerProps" @click="toggle"
                >Open popover</BaseButton
              >
            </template>
            <div
              style="display: flex; flex-direction: column; gap: var(--space-2)"
            >
              <strong style="font: var(--text-body-strong)"
                >Move 6.006 here?</strong
              >
              <span style="font: var(--text-small); color: var(--base-ink-2)">
                Offered in spring, prereqs satisfied
              </span>
              <BaseButton
                variant="primary"
                size="sm"
                @click="demoPopover = false"
                >Place it</BaseButton
              >
            </div>
          </BasePopover>
          <BaseTooltip text="Expected hours, averaged across terms">
            <BaseButton variant="ghost">Hover for tooltip</BaseButton>
          </BaseTooltip>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Menu</h3>
        <p class="sg-body sg-note">
          Actions on a road. A destructive item turns red only while
          highlighted. Menu items, select options and search results share one
          row: tinted while highlighted, 44px tall on a touch screen.
        </p>
        <BaseMenu v-model="demoMenu">
          <template #trigger>
            <BaseButton variant="subtle">
              Road actions <BaseIcon name="chevronDown" :size="13" />
            </BaseButton>
          </template>
          <BaseMenuItem>Duplicate road</BaseMenuItem>
          <BaseMenuItem>Export as .road</BaseMenuItem>
          <BaseMenuSeparator />
          <BaseMenuItem danger>Delete road</BaseMenuItem>
        </BaseMenu>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Sheet</h3>
        <p class="sg-body sg-note">
          For tasks with no in-place alternative, such as importing a file.
        </p>
        <BaseButton variant="subtle" @click="demoSheet = true">
          Import a road
        </BaseButton>
        <BaseSheet v-model="demoSheet" label="Import road" width="480px">
          <div class="sg-sheet-demo">
            <h2 class="sg-h3">Import road</h2>
            <BaseTextarea
              v-model="demoImport"
              label="Contents of a .road file"
              monospace
              :rows="5"
            />
            <div class="sg-sheet-actions">
              <BaseButton variant="ghost" @click="demoSheet = false">
                Cancel
              </BaseButton>
              <BaseButton variant="primary" @click="demoSheet = false">
                Import
              </BaseButton>
            </div>
          </div>
        </BaseSheet>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Inline dialog</h3>
        <p class="sg-body sg-note">
          A step that takes over part of a panel instead of floating over it.
          Focus moves in, Escape closes it, and focus goes back to what opened
          it.
        </p>
        <BaseButton
          v-if="!demoInline"
          variant="subtle"
          @click="demoInline = true"
        >
          Add 6.006 to a term
        </BaseButton>
        <div v-else class="sg-inline-demo">
          <BaseInlineDialog
            initial-focus=".sg-inline-term"
            described-by
            @close="demoInline = false"
          >
            <div class="sg-inline-body">
              <BaseInlineDialogTitle as="strong" class="sg-inline-title">
                Add 6.006 to...
              </BaseInlineDialogTitle>
              <div class="sg-row-wrap">
                <BaseButton
                  v-for="term in ['Fall', 'IAP', 'Spring']"
                  :key="term"
                  size="sm"
                  class="sg-inline-term"
                  @click="demoInline = false"
                >
                  {{ term }}
                </BaseButton>
              </div>
              <BaseInlineDialogDescription class="sg-small">
                Prereqs complete from Fall.
              </BaseInlineDialogDescription>
            </div>
          </BaseInlineDialog>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Keyboard keys</h3>
        <p class="sg-body sg-note">
          Press
          <BaseKbd :keys="searchKeys.keys" :joiner="searchKeys.joiner" /> to add
          classes, <BaseKbd :keys="['Enter']" /> to place one, and
          <BaseKbd :keys="['Esc']" /> to cancel.
        </p>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Toasts with undo as the confirmation</h3>
        <div class="sg-row-wrap">
          <BaseButton variant="subtle" @click="demoUndoToast">
            Delete with undo
          </BaseButton>
          <BaseButton variant="subtle" @click="toast.ok('Road saved')">
            Success
          </BaseButton>
          <BaseButton
            variant="subtle"
            @click="
              toast.warn(
                '8.02 isn\'t usually offered in IAP',
                'It will stay on your plan with a warning.',
              )
            "
          >
            Warning
          </BaseButton>
        </div>
      </div>

      <div class="sg-component-block sg-block">
        <h3 class="sg-h3">Behavior primitives</h3>
        <p class="sg-body sg-note">
          These carry keyboard and screen-reader behavior. Most leave their look
          to the feature that uses them (BaseCombobox brings the shared row);
          the last column says where to look.
        </p>
        <table class="sg-primitives">
          <thead>
            <tr>
              <th scope="col">Component</th>
              <th scope="col">Provides</th>
              <th scope="col">Styled in</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in primitives" :key="p.name">
              <td>
                <code>{{ p.name }}</code>
              </td>
              <td data-label="Provides">{{ p.provides }}</td>
              <td data-label="Styled in">{{ p.seeIt }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <footer class="sg-footer">
      <span class="sg-small">
        CourseRoad design language. Tokens are in
        <code>src/design/tokens.css</code>
      </span>
    </footer>

    <BaseToastHost />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import BaseButton from "../design/components/BaseButton.vue";
import BaseCheckbox from "../design/components/BaseCheckbox.vue";
import BaseChip from "../design/components/BaseChip.vue";
import BaseDrawer from "../design/components/BaseDrawer.vue";
import BaseIcon from "../design/components/BaseIcon.vue";
import {
  BaseInlineDialog,
  BaseInlineDialogDescription,
  BaseInlineDialogTitle,
} from "../design/components/BaseInlineDialog";
import BaseInput from "../design/components/BaseInput.vue";
import BaseKbd from "../design/components/BaseKbd.vue";
import BaseLink from "../design/components/BaseLink.vue";
import {
  BaseMenu,
  BaseMenuItem,
  BaseMenuSeparator,
} from "../design/components/BaseMenu";
import BaseNumberField from "../design/components/BaseNumberField.vue";
import BasePopover from "../design/components/BasePopover.vue";
import BaseProgress from "../design/components/BaseProgress.vue";
import BaseSelect from "../design/components/BaseSelect.vue";
import BaseSheet from "../design/components/BaseSheet.vue";
import BaseTextarea from "../design/components/BaseTextarea.vue";
import { BaseToastHost } from "../design/components/BaseToast";
import BaseTooltip from "../design/components/BaseTooltip.vue";
import BaseWordmark from "../design/components/BaseWordmark.vue";
import { toast } from "../design/toast.ts";
import { useTheme } from "../composables/useTheme.ts";
import { shortcutKeys } from "../lib/platform.ts";
import { useCourseDataStore } from "../stores/courseData.ts";

const store = useCourseDataStore();

const isDark = computed(() => Boolean(store.isDarkMode));

const { toggleTheme } = useTheme();

const demoInput = ref("");
const demoCheck = ref(true);
const demoInputInvalid = ref("Junior year");
const demoInputDisabled = ref("Not editable here");
const demoNumber = ref(12);
const demoSelect = ref("fall");
const demoSelectOptions = [
  { value: "fall", label: "Fall" },
  { value: "iap", label: "IAP" },
  { value: "spring", label: "Spring" },
];
const demoPopover = ref(false);
const demoDrawer = ref(false);
const demoNote = ref("");
const demoMenu = ref(false);
const demoSheet = ref(false);
const demoInline = ref(false);
const demoImport = ref("");
// A computed, not a plain const: vue-tsc 3.3 loses the `.value` assertion
// for a plain const this deep in the template (TS2339).
const searchKeys = computed(() => shortcutKeys("K"));

const primitives = [
  {
    name: "BaseRadioGroup",
    provides: "One choice from a set, with arrow keys",
    seeIt: "Settings: every choice there",
  },
  {
    name: "BaseMenuLabel, BaseMenuRadioGroup",
    provides: "A menu caption, and one choice that stays picked",
    seeIt: "The road switcher: the road list and its active mark",
  },
  {
    name: "BaseTabs",
    provides: "Switching panels, with arrow keys",
    seeIt: "Degree fit: majors and minors",
  },
  {
    name: "BaseCombobox",
    provides: "A search field over a list of results",
    seeIt: "The command palette (Add classes), and Explore's first search",
  },
  {
    name: "BaseCollapsible",
    provides: "A section that shows and hides from its heading",
    seeIt: "Progress: a program and its requirement groups",
  },
  {
    name: "BaseToggle",
    provides: "A button that stays pressed",
    seeIt: "Class detail: the favorite star",
  },
  {
    name: "BaseToggleGroup",
    provides: "Several toggles, one Tab stop, arrow keys between them",
    seeIt: "Explore: the edge filters. Onboarding: majors and minors",
  },
  {
    name: "BaseColorSwatchPicker",
    provides: "A color grid, each swatch named for screen readers",
    seeIt: "New custom activity: Color",
  },
];
const motionPlaying = ref(false);

function runMotionDemo() {
  motionPlaying.value = false;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      motionPlaying.value = true;
    });
  });
}

function demoUndoToast() {
  toast.undoable("“Sophomore spring” deleted", () => toast.ok("Road restored"));
}

function noop() {}

// Outside the (app) shell, which sets the title for every other page.
document.title = "Styleguide | CourseRoad";

const principles = [
  {
    title: "The plan comes first",
    body: "The road canvas is the main view. Search, class detail, and the audit sit beside it and never cover it.",
  },
  {
    title: "Show consequences immediately",
    body: "Selecting a class shows, without delay, what it unlocks, what it requires, and which requirements it satisfies.",
  },
  {
    title: "Edit in place",
    body: "Rename inline. Destructive actions run right away and offer Undo instead of a confirmation prompt. Dialogs are used only when there is no in-place alternative.",
  },
  {
    title: "Motion shows where things went",
    body: "Elements move from where they were to where they end up. Enter uses ease-out, exit uses ease-in, and longer distances get longer durations.",
  },
  {
    title: "Color carries meaning",
    body: "Color means department. Green means progress. Nothing is colored for decoration alone.",
  },
  {
    title: "Fast by default",
    body: "Updates apply optimistically. Layout does not shift when data arrives. Search results update on every keystroke.",
  },
];

const semanticSwatches = [
  { name: "Background", varName: "--base-bg" },
  { name: "Surface", varName: "--base-surface" },
  { name: "Sunken", varName: "--base-surface-sunken" },
  { name: "Ink", varName: "--base-ink" },
  { name: "Ink 2", varName: "--base-ink-2" },
  { name: "Ink 3", varName: "--base-ink-3" },
  { name: "Line", varName: "--base-line" },
  { name: "Accent", varName: "--base-accent" },
  { name: "Cardinal", varName: "--base-brand" },
  { name: "OK", varName: "--base-ok" },
  { name: "Warn", varName: "--base-warn" },
  { name: "Danger", varName: "--base-danger" },
  { name: "Info", varName: "--base-info" },
  { name: "Info 2", varName: "--base-info-2" },
];

const deptSwatches = [
  { key: "course-1", label: "1", name: "Civil & Env" },
  { key: "course-2", label: "2", name: "MechE" },
  { key: "course-3", label: "3", name: "Materials" },
  { key: "course-4", label: "4", name: "Architecture" },
  { key: "course-5", label: "5", name: "Chemistry" },
  { key: "course-6", label: "6", name: "EECS" },
  { key: "course-7", label: "7", name: "Biology" },
  { key: "course-8", label: "8", name: "Physics" },
  { key: "course-9", label: "9", name: "Brain & Cog" },
  { key: "course-10", label: "10", name: "ChemE" },
  { key: "course-11", label: "11", name: "Urban Studies" },
  { key: "course-12", label: "12", name: "EAPS" },
  { key: "course-14", label: "14", name: "Economics" },
  { key: "course-15", label: "15", name: "Management" },
  { key: "course-16", label: "16", name: "AeroAstro" },
  { key: "course-17", label: "17", name: "Political Sci" },
  { key: "course-18", label: "18", name: "Math" },
  { key: "course-20", label: "20", name: "BioE" },
  { key: "course-21H", label: "21H", name: "History" },
  { key: "course-21L", label: "21L", name: "Literature" },
  { key: "course-21M", label: "21M", name: "Music" },
  { key: "course-21W", label: "21W", name: "Writing" },
  { key: "course-22", label: "22", name: "Nuclear" },
  { key: "course-24", label: "24", name: "Ling & Phil" },
  { key: "course-CMS", label: "CMS", name: "Comp Media" },
  { key: "course-HST", label: "HST", name: "Health Sci" },
  { key: "course-MAS", label: "MAS", name: "Media Arts" },
  { key: "course-STS", label: "STS", name: "STS" },
  { key: "generic-GIR", label: "GIR", name: "Generic GIR" },
  { key: "generic-HASS-A", label: "H-A", name: "HASS Arts" },
  { key: "generic-CI-H", label: "CI-H", name: "Comm Intensive" },
  { key: "course-none", label: "?", name: "Unknown" },
];
</script>

<style scoped>
.styleguide {
  min-height: 100vh;
  background: var(--base-bg);
  color: var(--base-ink);
  font: var(--text-body);
  padding: var(--space-10) var(--space-8) var(--space-16);
  max-width: 1080px;
  margin: 0 auto;
}

.sg-header {
  margin-bottom: var(--space-12);
}
.sg-tagline {
  font: var(--text-title);
  font-weight: 400;
  color: var(--base-ink-2);
  max-width: 38em;
  margin: var(--space-4) 0 var(--space-5);
}
.sg-controls {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.sg-section {
  margin-bottom: var(--space-12);
}
.sg-h2 {
  font: var(--text-title);
  margin-bottom: var(--space-4);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--base-line);
}
.sg-inline-demo {
  max-width: 360px;
}
.sg-inline-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.sg-inline-title {
  font: var(--text-body-strong);
}
.sg-h3 {
  font: var(--text-heading);
  /* no top margin: the card's padding alone sets the inset */
  margin: 0 0 var(--space-3);
}
.sg-body {
  font: var(--text-body);
  color: var(--base-ink-2);
}
.sg-note {
  max-width: 46em;
  margin-bottom: var(--space-5);
}
.sg-small {
  font: var(--text-small);
  color: var(--base-ink-3);
}

.sg-principles {
  display: grid;
  grid-template-columns: minmax(9rem, max-content) minmax(0, 34em);
  gap: var(--space-2) var(--space-5);
  margin: 0;
  max-width: 52em;
}
.sg-principle-title {
  font: var(--text-body-strong);
  color: var(--base-ink);
}
.sg-principle-body {
  font: var(--text-body);
  color: var(--base-ink-2);
  margin: 0;
}
@media (max-width: 640px) {
  .sg-principles {
    grid-template-columns: 1fr;
    gap: var(--space-1);
  }
  .sg-principle-body {
    margin-bottom: var(--space-3);
  }
}

.sg-swatch-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: var(--space-3);
}
.sg-swatch {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.sg-swatch-color {
  height: 56px;
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 1px var(--base-line);
}
.sg-swatch-name {
  font: var(--text-body-strong);
}
.sg-swatch-var {
  font: var(--text-id-small);
  color: var(--base-ink-3);
}

.sg-dept-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
  gap: var(--space-2);
}
.sg-dept-chip {
  border-radius: var(--radius-sm);
  padding: var(--space-2) var(--space-3);
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-height: 52px;
  transition: background-color var(--motion-standard) var(--ease-out);
}
.sg-dept-id {
  font: var(--text-id);
}
.sg-dept-name {
  font: var(--text-small);
  opacity: 0.85;
}

.sg-type-ramp {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.sg-type-row {
  display: grid;
  grid-template-columns: 140px 1fr;
  gap: var(--space-4);
  align-items: baseline;
}
.sg-type-token {
  font: var(--text-id-small);
  color: var(--base-ink-3);
}

.sg-row {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.sg-half {
  flex: 1 1 320px;
  padding: var(--space-5);
}
.sg-space-ramp {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.sg-space-row {
  display: grid;
  grid-template-columns: 110px 1fr;
  align-items: center;
  gap: var(--space-3);
}
.sg-space-bar {
  height: 14px;
  background: var(--base-ink-3);
  border-radius: var(--radius-xs);
  opacity: 0.85;
}
.sg-shape-row {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.sg-radius-demo {
  width: 72px;
  height: 56px;
  background: var(--base-surface-sunken);
  box-shadow: inset 0 0 0 1.5px var(--base-line-strong);
  display: flex;
  align-items: center;
  justify-content: center;
  font: var(--text-small);
  color: var(--base-ink-2);
}
.sg-shadow-demo {
  width: 100px;
  height: 56px;
  background: var(--base-surface);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  font: var(--text-small);
  color: var(--base-ink-2);
}

.sg-motion-play {
  align-self: flex-start;
}
.sg-motion-row {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
}
.sg-motion-track {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.sg-motion-dot {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-full);
  background: var(--base-ink-3);
  transform: translateX(0);
}
.sg-motion-dot.quick.go {
  transition: transform var(--motion-quick) var(--ease-out);
  transform: translateX(220px);
}
.sg-motion-dot.standard.go {
  transition: transform var(--motion-standard) var(--ease-out);
  transform: translateX(220px);
}
.sg-motion-dot.deliberate.go {
  transition: transform var(--motion-deliberate) var(--ease-settle);
  transform: translateX(220px);
}
.sg-motion-lane {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.sg-motion-label {
  flex: none;
  width: 18ch;
  font: var(--text-id-small);
  color: var(--base-ink-3);
}
/* the back arrow leads the link's text; flex layout drops the space */
.sg-back-icon {
  margin-right: var(--space-1);
}

.sg-component-block {
  padding: var(--space-5);
  margin-bottom: var(--space-4);
}
.sg-drawer-demo {
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.sg-sheet-demo {
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.sg-sheet-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
.sg-primitives {
  width: 100%;
  border-collapse: collapse;
  font: var(--text-small);
  color: var(--base-ink-2);
}
.sg-primitives th {
  text-align: left;
  font-weight: 600;
  color: var(--base-ink);
  padding: var(--space-2) var(--space-3) var(--space-2) 0;
  border-bottom: 1px solid var(--base-line);
}
.sg-primitives td {
  padding: var(--space-2) var(--space-3) var(--space-2) 0;
  border-bottom: 1px solid var(--base-line);
  vertical-align: top;
}
.sg-primitives code {
  font: var(--text-id-small);
  color: var(--base-ink);
}
/* Too narrow for three columns: each row stacks, its labels inline. */
@media (max-width: 599px) {
  .sg-primitives thead {
    display: none;
  }
  .sg-primitives tr,
  .sg-primitives td {
    display: block;
  }
  .sg-primitives tr {
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--base-line);
  }
  .sg-primitives td {
    padding: var(--space-05) 0;
    border-bottom: none;
  }
  .sg-primitives td[data-label]::before {
    content: attr(data-label) ": ";
    font-weight: 600;
    color: var(--base-ink);
  }
}
.sg-progress-demo {
  width: 240px;
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--base-surface-sunken);
  overflow: hidden;
}
/* :deep(): BaseProgress's own indicator, a grandchild from here. */
:deep(.sg-progress-demo-fill) {
  display: block;
  height: 100%;
  background: var(--base-progress);
}
.sg-row-wrap {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: center;
}

.sg-footer {
  border-top: 1px solid var(--base-line);
  padding-top: var(--space-5);
}

/* Sections divide by a hairline, not a box. After the block rules above,
   so it drops only their horizontal padding. */
.sg-block {
  border-top: 1px solid var(--base-line);
  padding-inline: 0;
}
/* the heading's own rule already divides it */
.sg-h2 + .sg-block {
  border-top: none;
  padding-top: 0;
}
</style>
