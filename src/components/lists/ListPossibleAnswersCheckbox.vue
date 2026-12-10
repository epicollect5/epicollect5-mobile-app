<template>
	<ion-list
		class="possible-answers-list ion-no-padding"
		:class="{ 'has-error': hasError, 'animate__animated animate__fadeIn': !isGroupInput }"
	>
		<div
			class="possible-answer-item"
			v-for="possibleAnswer in state.possibleAnswersChunk"
			:key="possibleAnswer.answer_ref"
			:class="state.currentSelectedAnswers.indexOf(possibleAnswer.answer_ref) > -1 ? 'checkbox-checked' : ''"
		>
			<ion-grid
				class="half-padding checkbox-padding"
				@click="toggleCheckbox(possibleAnswer.answer_ref)"
			>
				<ion-row class="ion-align-items-start">
					<ion-col
						size-xs="10"
						size-sm="11"
						size-md="11"
						size-lg="11"
						size-xl="11"
					>
						<ion-label class="possible-answer-label">{{ possibleAnswer.answer }}</ion-label>
					</ion-col>

					<ion-col
						size-xs="2"
						size-sm="1"
						size-md="1"
						size-lg="1"
						size-xl="1"
						class="ion-text-center"
					>
						<div>
							<input
								class="possible-answer-checkbox"
								type="checkbox"
								:checked="isChecked(possibleAnswer.answer_ref)"
							/>
						</div>
					</ion-col>
				</ion-row>

			</ion-grid>
		</div>
	</ion-list>

	<ion-infinite-scroll
		v-show="showInfiniteLoader"
		class="ion-margin-top"
		:disabled="disableInfiniteLoader"
		@ionInfinite="loadPossibleAnswersChunk($event)"
		threshold="100px"
	>
		<ion-infinite-scroll-content
			loading-spinner="crescent"
			:loading-text="labels.loading"
		>
		</ion-infinite-scroll-content>
	</ion-infinite-scroll>
</template>

<script>
import { STRINGS } from '@/config/strings.js';
import { onMounted, onUpdated } from 'vue';
import { useRootStore } from '@/stores/root-store.js';
import { reactive, readonly, toRefs, computed } from '@vue/reactivity';
import { PARAMETERS } from '@/config/index.js';

export default {
	props: {
		possibleAnswers: {
			type: Array,
			required: true
		},
		selectedAnswers: {
			type: Array,
			required: true
		},
		isGroupInput: {
			type: Boolean,
			required: true
		},
		isModal: {
			type: Boolean,
			required: true
		},
		hasError: {
			type: Boolean,
			default: false
		}
	},
	emits: ['on-selected-answers'],
	setup(props, context) {
		const rootStore = useRootStore();
		const language = rootStore.language;
		const labels = STRINGS[language].labels;
		const { possibleAnswers, isGroupInput, isModal } = readonly(props);
		const { selectedAnswers } = toRefs(props);
		const state = reactive({
			currentSelectedAnswers: selectedAnswers.value,
			possibleAnswersChunk: []
		});
		const publicPath = import.meta.env.BASE_URL;

		//do not use lazy loading for checkboxes within a GROUP
		//imp: ONLY when NOT loading list in a modal (SEARCH or filtering)
		if (isModal) {
			state.possibleAnswersChunk = possibleAnswers.slice(0, PARAMETERS.POSSIBLE_ANSWERS_PER_PAGE);
		}
		else {
			if (isGroupInput) {
				state.possibleAnswersChunk = possibleAnswers.slice(0);
			} else {
				state.possibleAnswersChunk = possibleAnswers.slice(0, PARAMETERS.POSSIBLE_ANSWERS_PER_PAGE);
			}
		}
		if (isGroupInput) {
			state.possibleAnswersChunk = possibleAnswers.slice(0);
		} else {
			state.possibleAnswersChunk = possibleAnswers.slice(0, PARAMETERS.POSSIBLE_ANSWERS_PER_PAGE);
		}

		const computedScope = {
			showInfiniteLoader: computed(() => {
				return state.possibleAnswersChunk.length < possibleAnswers.length;
			}),
			disableInfiniteLoader: computed(() => {
				if (isModal) {
					return false;
				}
				return isGroupInput || possibleAnswers.length <= PARAMETERS.POSSIBLE_ANSWERS_LAZY_THRESHOLD;
			})
		};

		const methods = {
			onChange() {
				console.log('onChange called');
			},
			isChecked(answerRef) {
				return state.currentSelectedAnswers.indexOf(answerRef) > -1;
			},
			toggleCheckbox(answerRef) {
				const idx = state.currentSelectedAnswers.indexOf(answerRef);
				// Is currently selected
				if (idx > -1) {
					state.currentSelectedAnswers.splice(idx, 1);
				}
				// Is newly selected
				else {
					state.currentSelectedAnswers.push(answerRef);
				}
				//emit to parent
				context.emit('on-selected-answers', state.currentSelectedAnswers);
			},
			loadPossibleAnswersChunk(ev) {
				function pushPossibleAnswersChunk() {
					const offset = PARAMETERS.POSSIBLE_ANSWERS_PER_PAGE;
					const max = state.possibleAnswersChunk.length + offset;
					const min = max - offset;
					for (let i = min; i < max; i++) {
						if (possibleAnswers[i] === undefined) {
							break;
						}
						state.possibleAnswersChunk.push(possibleAnswers[i]);
					}
				}

				setTimeout(() => {
					const limit = PARAMETERS.POSSIBLE_ANSWERS_LIMIT;
					pushPossibleAnswersChunk();
					if (ev) {
						ev.target.complete();
					}
					// App logic to determine if all data is loaded
					// and disable the infinite scroll
					if (state.possibleAnswersChunk.length === limit) {
						ev.target.disabled = true;
					}
				}, PARAMETERS.DELAY_MEDIUM);
			}
		};

		//do not use lazy loading for checkboxes within a GROUP
		if (!isGroupInput) {
			methods.loadPossibleAnswersChunk();
		}

		onMounted(() => {
			console.log('the component is now mounted.');
		});

		onUpdated(() => {
			console.log('the component is now updated.');
		});

		return {
			labels,
			state,
			...methods,
			...computedScope,
			publicPath
		};
	}
};
</script>

<style src="@/theme/components/lists/ListPossibleAnswersCheckbox.scss" lang="scss"></style>
