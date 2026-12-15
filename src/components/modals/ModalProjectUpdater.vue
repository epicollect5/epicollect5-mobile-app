<template>
  <ion-header class="ion-no-border">
    <ion-toolbar color="primary">
      <ion-title
          class="project-header ion-text-center"
          v-html="projectHeaderMarkup"
      ></ion-title>
    </ion-toolbar>
    <ion-toolbar
        color="dark"
        class="toolbar-title"
    >
      <ion-title
          class="ion-text-center ion-text-uppercase"
          color="light"
      >
        {{ header }}
      </ion-title>
    </ion-toolbar>
  </ion-header>
  <ion-content class="ion-text-center">
    <div
        class="updater-body"
        :class="{ 'updater-done': isDone }"
    >
    <div v-if="!isDone">
      <ion-item-divider
          class="form-name"
          mode="md"
      >
        <ion-label class="form-name-label ion-text-nowrap updater-label">
          {{ currentFormName }}
        </ion-label>
      </ion-item-divider>
      <ion-item lines="none">
        <ion-label class="ion-text-center ion-text-nowrap updater-label">
          <strong>{{ statusDisplay }} {{ labels.forms_checked }}</strong>
        </ion-label>
      </ion-item>
      <ion-spinner
          class="spinner-update"
          name="crescent">
      </ion-spinner>
      <div class="progress-update animate__animated animate__fadeIn">
        <ion-progress-bar
            color="primary"
            :value="progress"
        >
        </ion-progress-bar>
        <ion-item lines="none">
          <ion-label class="ion-text-center">
            <strong>{{ percentageDisplay }}</strong>
          </ion-label>
        </ion-item>
        <div class="updater-separator"></div>
        <ion-item lines="none">
          <ion-label class="ion-text-center ion-text-nowrap updater-label">
            <strong>{{ entriesDisplay }} {{ labels.entries_checked }}</strong>
          </ion-label>
        </ion-item>
        <ion-progress-bar
            color="secondary"
            :value="entriesProgress"
        >
        </ion-progress-bar>
        <ion-item lines="none">
          <ion-label class="ion-text-center">
            <strong>{{ entriesPercentageDisplay }}</strong>
          </ion-label>
        </ion-item>
      </div>
    </div>
    <div v-else class="animate__animated animate__fadeIn">
      <ion-item lines="none">
        <ion-label
            class="ion-text-center"
            v-html="doneMessage"
        >
        </ion-label>
      </ion-item>
      <grid-question-narrow>
        <template #content>
          <ion-button
              class="question-action-button ion-text-nowrap"
              color="secondary"
              expand="block"
              @click="dismiss()"
          >
            <ion-icon
                slot="start"
                :icon="checkmark"
            ></ion-icon>
            {{ labels.ok }}
          </ion-button>
        </template>
      </grid-question-narrow>
    </div>
    </div>
  </ion-content>
</template>

<script>
import { reactive, computed } from '@vue/reactivity';
import { modalController } from '@ionic/vue';
import { checkmark } from 'ionicons/icons';
import { useRootStore } from '@/stores/root-store';
import { STRINGS } from '@/config/strings';
import { utilsService } from '@/services/utilities/utils-service';
import GridQuestionNarrow from '@/components/GridQuestionNarrow.vue';

const ModalProjectUpdater = {
  components: {GridQuestionNarrow},
  props: {
    header: {
      type: String,
      required: true
    }
  },
  setup() {
    const rootStore = useRootStore();
    const language = rootStore.language;
    const labels = STRINGS[language].labels;
    const state = reactive({});
    const doneMessage = STRINGS[language].status_codes.ec5_137;
    const projectHeaderMarkup = utilsService.getProjectNameMarkup();
    const methods = {
      async dismiss() {
        if (rootStore.updateDone !== true) {
          return;
        }
        await modalController.dismiss();
      }
    };
    const computedScope = {
      isDone: computed(() => {
        return rootStore.updateDone === true;
      }),
      progress: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.total === 0) {
          return 0;
        }
        //cap at 99% while updating: the last tick sits at 100% during the
        //anti-flash hold before the done phase, and a bar parked at 100%
        //reads as stuck. The done phase replaces the whole modal, so the
        //true 100% is never shown as a static state
        return Math.min(progress.done / progress.total, 0.99);
      }),
      percentageDisplay: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.total === 0) {
          return '0%';
        }
        return Math.round(Math.min(progress.done / progress.total, 0.99) * 100) + '%';
      }),
      statusDisplay: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.total === 0) {
          return '0 / 0';
        }
        return progress.done + ' / ' + progress.total;
      }),
      currentFormName: computed(() => {
        return rootStore.progressUpdate.formName;
      }),
      entriesProgress: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.entriesTotal === 0) {
          return 0;
        }
        //same 99% cap as the forms bar: see progress above
        return Math.min(progress.entriesDone / progress.entriesTotal, 0.99);
      }),
      entriesPercentageDisplay: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.entriesTotal === 0) {
          return '0%';
        }
        return Math.round(Math.min(progress.entriesDone / progress.entriesTotal, 0.99) * 100) + '%';
      }),
      entriesDisplay: computed(() => {
        const progress = rootStore.progressUpdate;
        if (progress.entriesTotal === 0) {
          return '0 / 0';
        }
        return progress.entriesDone + ' / ' + progress.entriesTotal;
      })
    };
    return {
      labels,
      state,
      doneMessage,
      projectHeaderMarkup,
      ...methods,
      ...computedScope,
      checkmark
    };  }
};

export default ModalProjectUpdater;
</script>

<style src="@/theme/components/modals/ModalProjectUpdater.scss" lang="scss"></style>
