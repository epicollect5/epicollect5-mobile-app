import { defineStore } from 'pinia';
import { PARAMETERS } from '@/config';

export const useRootStore = defineStore('RootStore', {
    state: () => {
        return {
            serverUrl: '',
            device: {},
            isPWA: false,
            app: {},
            language: PARAMETERS.DEFAULT_LANGUAGE,
            tempDir: '',
            persistentDir: '',
            hierarchyNavigation: [],
            selectedTextSize: PARAMETERS.DEFAULT_TEXT_SIZE,
            theme: PARAMETERS.DEFAULT_THEME,
            //by default, we collect WebView errors in production
            collectErrors: true,
            //PWA only: no stored error reporting consent yet, so the consent
            //toast must ask before anything is reported
            showErrorReportingConsentPWA: false,
            inAppCamera: false,
            inAppCameraVideo: false,
            //keep the screen on while an upload or download is in progress (opt-in)
            keepScreenOnDuringTransfer: false,
            continueProjectVersionBackgroundCheck: false,
            user: {
                jwt: null,
                name: '',
                email: '',
                action: ''
            },
            deviceGeolocation: {
                error: null,
                position: null,
                watchId: 0
            },
            //this will stop location watchPosition on web browser
            geolocationPermission: false,
            routeParams: {},
            routeParamsEntries: {},
            progressDialog: null,
            nextRoute: null,
            attemptedUploadOrErrorFix: false,
            progressTransfer: {
                total: 0,
                done: 0
            },
            progressEncoding: {
                done: 0
            },
            progressExport: {
                total: 0,
                done: 0
            },
            modalLogin: {},
            afterUserIsLoggedIn: {
                callback: null,
                params: null
            },
            isAudioModalActive: false,
            isLocationModalActive: false,
            isVideoEncodingModalActive: false,
            isCameraPreviewModalActive: false,
            isPhotoCaptureActive: false,
            isVideoCaptureActive: false,
            isDrawModalActive: false,
            isExportModalActive: false,
            isProjectUpdating: false,
            isProjectUpdateModalActive: false,
            progressUpdate: {
                total: 0,
                done: 0,
                formName: '',
                entriesDone: 0,
                entriesTotal: 0
            },
            updateDone: false,
            ec5LoadingDialog: null,
            hasGoogleServices: true,
            entriesAddScope: {},
            queueFilesToDelete: [],
            searchParams: null,
            notFound: false,
            queueTempBranchEntriesPWA: {},
            queueRemoteFilesToDeletePWA: [],
            queueBranchUploadErrorsPWA: {},
            queueGlobalUploadErrorsPWA: [],
            // Imp: local or remote (default to local if hierarchy)
            //  Local is when adding branch entries to a hierarchy entry,
            //  so get stored media using "temp media" controller
            //  Remote is when adding or editing an existing branch entry directly,
            //  so get stored media using "media" controller
            branchEditType: PARAMETERS.PWA_BRANCH_LOCAL,
            providedSegment: null,
            easterEgg: false
        };
    },
    getters: {},
    actions: {}
});
