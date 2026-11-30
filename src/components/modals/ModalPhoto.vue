<template>
	<ion-header class="ion-no-border">
		<ion-toolbar>
			<ion-buttons slot="start">
				<ion-button @click="dismiss()">
					<ion-icon
						slot="icon-only"
						:icon="closeOutline"
					>
					</ion-icon>
				</ion-button>
			</ion-buttons>
			<ion-buttons slot="end">
				<ion-button
					v-if="!isPWA"
					@click="share()"
				>
					<ion-icon
						slot="icon-only"
						:icon="shareSocialSharp"
					>
					</ion-icon>
				</ion-button>
			</ion-buttons>
		</ion-toolbar>
	</ion-header>
	<ion-content>

		<swiper
			:modules="sliderModules"
			:zoom="true"
		>
			<swiper-slide>
				<div class="swiper-zoom-container">
					<ion-spinner
						class="spinner ion-margin-top"
						v-show="!state.imageLoaded && !state.imageError"
						name="crescent"
					></ion-spinner>
					<img
						v-show="!state.imageError"
						:src="imageSource"
						@load="onImageLoad()"
						@error="onImageError()"
					>
					<div
						class="ion-text-center ion-margin-top"
						v-show="state.imageError"
						data-translate="error"
					>{{ labels.error }}</div>
				</div>
			</swiper-slide>

		</swiper>

	</ion-content>
</template>

<script>
import { reactive } from '@vue/reactivity';
import { IonicSlides } from '@ionic/vue';
import { modalController } from '@ionic/vue';
import { Share } from '@capacitor/share';
import { shareSocialSharp, closeOutline } from 'ionicons/icons';
import { Swiper, SwiperSlide } from 'swiper/vue';
import { Zoom } from 'swiper/modules';
import 'swiper/css';
import '@ionic/vue/css/ionic-swiper.css';
import 'swiper/css/zoom';
import { useRootStore } from '@/stores/root-store';
import { STRINGS } from '@/config/strings';
import { rollbarService } from '@/services/utilities/rollbar-service';

export default {
	components: { Swiper, SwiperSlide },
	props: {
		imageSource: {
			type: String,
			required: true
		},
		fileSource: {
			type: String,
			required: true
		},
		isPWA: {
			type: Boolean,
			required: true
		}
	},
	setup(props) {
		const rootStore = useRootStore();
		const labels = STRINGS[rootStore.language].labels;
		const sliderModules = [Zoom, IonicSlides];
		const state = reactive({
			imageLoaded: false,
			imageError: false
		});
		const methods = {
			dismiss() {
				modalController.dismiss();
			},
			async share() {
				try {
					await Share.share({
						title: '',
						text: '',
						//this works in ios 14+
						url: 'file://' + props.fileSource,
						dialogTitle: ''
					});
				}
				catch (error) {
					console.log('User cancelled shared action');
				}
			},
			onImageLoad() {
				state.imageLoaded = true;
			},
			//a 404 or a failed request never fires @load: stop the spinner,
			//surface an error message and report the failure instead of
			//spinning forever
			onImageError() {
				state.imageError = true;
				rollbarService.criticalWithContext('photo viewer load failed', { imageSource: props.imageSource });
			}
		};

		return {
			...props,
			state,
			sliderModules,
			labels,
			...methods,
			//icons
			shareSocialSharp,
			closeOutline
		};
	}
};
</script>

<style src="@/theme/components/modals/ModalPhoto.scss" lang="scss"></style>
