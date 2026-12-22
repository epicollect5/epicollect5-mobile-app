import Rollbar from 'rollbar';
import { Capacitor } from '@capacitor/core';
import { useRootStore } from '@/stores/root-store';
import { projectModel } from '@/models/project-model.js';

//https://docs.rollbar.com/docs/rollbarjs-configuration-reference
//Messages the SDK drops before sending (rollbar `ignoredMessages`: matched
//case-insensitively as regexes against the error message). These are deliberate
//user choices, not failures, so they must never page us. Kept in one place on
//purpose: a new suppression must not mean touching every callsite. This runs for
//every reporting path (critical/criticalWithContext, the Vue errorHandler,
//captureUncaught and captureUnhandledRejections).
//Keep entries specific: a bare "denied"/"permission denied" would also swallow
//genuine failures (e.g. an EACCES filesystem error).
//Structural conditions (error codes) cannot be expressed here and still need a
//guard at the callsite.
const IGNORED_MESSAGES = [
    // camera plugin (@epicollect5/capacitor-native-camera): user backed out of the capture app
    'user cancelled photos app',
    // camera plugin: permission refusal ("User denied access to camera" / "photos")
    'user denied',
    // @capgo/camera-preview, and our own _ensurePermission() throw
    'camera permission denied',
    // camera plugin: no app handles the capture intent (emulators, tablets
    // with the camera app disabled) — environment limitation, not a code defect
    'unable to resolve camera activity'
];

//the PWA build is known at bundle time (VITE_MODE is baked in): its payloads
//are tagged from construction, so reports fired before init() (the startup
//path can submit) already carry the pwa environment and the package version
const isPwaBuild = import.meta.env.VITE_MODE === 'PWA';

//native context captured before init() runs: reports fired during the boot
//window (a db open failure aborts the boot before mount) otherwise carry no
//code_version and no environment, which makes them unscopeable to a build in
//Rollbar. Set as soon as device/app info is known (see
//configureNativePayloadContext); init() stamps the same values from then on
let nativePayloadContext = null;

//the enabled state the app's reporting policy dictates (the collect-errors
//preference, build gates, the boot-time "starts off" default). Diagnostics
//are a one-off exception on top of it (see reportDiagnostic): after they
//send, the reporter returns to this state, so an opted-out user never gets
//ordinary errors reported
let reportingPolicyEnabled = false;

//normalises the app.js frame filename for iOS source maps, folded here so the
//constructor transform and init()'s transformer share one implementation
function _normaliseAppFrames(payload) {
    if (payload && payload.body && payload.body.trace && payload.body.trace.frames) {
        const frames = payload.body.trace.frames;
        for (let i = 0; i < frames.length; i++) {
            if (frames[i].filename && frames[i].filename.indexOf('app.js') > -1) {
                payload.body.trace.frames[i].filename = 'file://app.js';
            }
        }
    }
}

//fingerprint by operation context so one noisy operation groups as one item
//(documented client-side fingerprint key, takes precedence over the default
//frames+class fingerprint; Rollbar hashes strings over 40 chars)
function _fingerprintByContext(payload) {
    const context = payload && payload.custom && payload.custom.context;
    if (context) {
        payload.fingerprint = 'cc:' + context;
    }
}

//runs for every payload until init() replaces the transform: normalises the
//frames, stamps the native context once it is known and fingerprints by
//operation context, so pre-init reports group like post-init ones
function _earlyPayloadTransform(payload) {
    try {
        _enrichPayload(payload);
        if (nativePayloadContext) {
            payload.environment = nativePayloadContext.environment;
            payload.client = {
                javascript: {
                    code_version: nativePayloadContext.codeVersion
                }
            };
        }
        _fingerprintByContext(payload);
    } catch (ignored) {
        console.log('rollbar early transform skipped');
    }
}

//environment string for native payloads, shared by the early context and
//init() so both stamp the exact same value
function _nativeEnvironment(rootStore) {
    let environment = rootStore.device.operatingSystem + ' ' + rootStore.device.osVersion;
    environment += ' - ' + rootStore.device.model;
    environment += ' - WebView ' + rootStore.device.webViewVersion;
    return environment;
}

const rollbar = new Rollbar({
    enabled: true,
    accessToken: import.meta.env.VITE_ROLLBAR_POST_TOKEN,
    captureUncaught: true,
    captureUnhandledRejections: true,
    reportLevel: 'error',
    captureIp: false,
    //rollbar telemetry defaults capture console output into payloads; logs
    //routinely carry collected entry data (answers, GPS fixes) on dev and
    //staging builds (only prod builds strip console calls), and the app
    //reports errors and exceptions, never user data. The structural
    //telemetry stays: network requests (urls and status codes only, the SDK
    //captures no headers or bodies by default) and DOM selectors (v4 has no
    //keyboard/input capture at all)
    autoInstrument: {
        log: false
    },
    itemsPerMinute: 1,
    timeout: 3000,
    maxRetries: 3,
    ignoredMessages: IGNORED_MESSAGES,
    payload: {
        environment: isPwaBuild ? 'pwa' : '',//native: set at run time, see init() below
        source_map_enabled: true,
        guess_uncaught_frames: true,
        client: {
            javascript: {
                code_version: isPwaBuild ? import.meta.env.VITE_APP_VERSION : ''//native: defined at run time, see init() below
            }
        }
    },
    //this is to tackle iOS where the file location will be a dynamic hash
    //see https://chris-hand.medium.com/ionic-and-rollbar-the-perfect-pair-5e0e711bcbab
    transform: _earlyPayloadTransform
}
);

//JSON.stringify throws on circular values, BigInt, or throwing toJSON: fall
//back so reporting itself never throws and hides the original failure.
//Functions are capped to a short tag (their source via String(fn) could bloat
//payloads past Rollbar limits)
function _safeStringify(value) {
    if (typeof value === 'function') {
        try {
            return '[Function ' + (value.name || 'anonymous') + ']';
        } catch (error) {
            return '[Function]';
        }
    }
    try {
        const result = JSON.stringify(value);
        return typeof result === 'string' ? result : String(value);
    } catch (error) {
        try {
            return String(value);
        } catch (ignored) {
            return '[unserializable]';
        }
    }
}

//opaque identifier (not user data) of the project loaded at the time of the
//report: the one field that says which project a crash happened on. The
//add-entry crash carried none, so it could not be attributed afterwards.
//Reads the plain model singleton, so it works before/without pinia; guarded
//because a half-parsed model throws on the details lookup, and a reporting
//helper must never be the reason a payload is lost. Empty when no project is
//loaded: the field is then omitted rather than sent blank
function _currentProjectRef () {
    try {
        return projectModel.hasInitialised() ? projectModel.getProjectRef() : '';
    } catch (ignored) {
        return '';
    }
}

//Fields every payload needs, whether it is sent before init() (constructor
//transform) or after it (configured transform): normalize the iOS dynamic
//frame names and attribute the report to the project loaded when it fired.
//Kept pure and side-effect free so a throw cannot drop the transform.
function _enrichPayload (payload) {
    try {
        _normaliseAppFrames(payload);
    } catch (ignored) {
        console.log('rollbar frame normalization skipped');
    }
    try {
        const projectRef = _currentProjectRef();
        if (projectRef) {
            payload.custom = payload.custom || {};
            payload.custom.projectRef = projectRef;
        }
    } catch (ignored) {
        console.log('rollbar project ref skipped');
    }
}

export const rollbarService = {
    //imp: edited to avoid memory leaks
    //imp: see https://github.com/rollbar/rollbar.js/issues/1126
    install(app) {
        app.config.errorHandler = (error, vm, info) => {
            rollbar.error(error, { info });
            if (app.config.devtools) {
                console.error(error);
            }
        };

        app.config.warnHandler = (msg) => {
            console.warn(msg);
        };

        app.provide('rollbar', rollbar);
    },
    critical(error) {
        try {
            const reportableError = error instanceof Error ? error : new Error(_safeStringify(error));
            rollbar.critical(reportableError);
        } catch (ignored) { /* fire-and-forget */ }
    },
    //Shared reporter for caught errors: fingerprints by operation context for
    //Rollbar grouping (the default fingerprint is stack frames + class, which
    //the message prefix alone cannot influence), preserves the original stack,
    //name and cause chain, and passes through diagnostic fields (code,
    //resizeContext, ...) via custom so they are not lost in the wrapper.
    //extraFields merges structured diagnostics (stage, db fields) into custom
    criticalWithContext(context, error, extraFields) {
        try {
            let reportableError;
            const custom = { context };
            if (error instanceof Error) {
                reportableError = new Error(context + ': ' + error.message);
                reportableError.stack = error.stack;
                if (error.name && error.name !== 'Error') {
                    reportableError.name = error.name;
                }
                if (error.cause !== undefined) {
                    reportableError.cause = error.cause;
                }
                //own enumerable diagnostics ride in custom (never on the wrapper,
                //where Rollbar would ignore them): each read is guarded so a
                //throwing getter cannot break reporting
                try {
                    const keys = Object.keys(error);
                    for (const key of keys) {
                        if (key === 'message' || key === 'stack' || key === 'cause' || key === 'name') {
                            continue;
                        }
                        try {
                            custom[key] = error[key];
                        } catch (ignored) {
                            custom[key] = _safeStringify(error[key]);
                        }
                    }
                    if (typeof Object.getOwnPropertySymbols === 'function') {
                        const symbols = Object.getOwnPropertySymbols(error);
                        for (const sym of symbols) {
                            try {
                                if (Object.prototype.propertyIsEnumerable.call(error, sym)) {
                                    custom[sym.toString()] = error[sym];
                                }
                            } catch (ignored) {
                                continue;
                            }
                        }
                    }
                } catch (ignored) {
                    console.log('rollbar custom fields skipped: ' + ignored);
                }
            } else if (error && (typeof error === 'object' || typeof error === 'function')) {
                reportableError = new Error(context + ': ' + _safeStringify(error));
                try {
                    const keys = Object.keys(error);
                    for (const key of keys) {
                        try {
                            custom[key] = error[key];
                        } catch (ignored) {
                            custom[key] = _safeStringify(error[key]);
                        }
                    }
                } catch (ignored) {
                    console.log('rollbar custom fields skipped: ' + ignored);
                }
            } else {
                reportableError = new Error(context + ': ' + _safeStringify(error));
            }
            if (extraFields) {
                Object.assign(custom, extraFields);
            }
            rollbar.critical(reportableError, custom);
        } catch (ignored) { /* fire-and-forget */ }
    },
    configure(params) {
        rollbar.configure(params);
    },
    //captures the native environment/code version as soon as they are known,
    //before init() runs at mount: a boot-window report (a db open failure
    //aborts the boot before mount) must still be scopeable to a build.
    //Reporting itself stays off; the PWA is skipped, its payloads are tagged
    //from construction. Idempotent: call again once app info (the version)
    //becomes known
    configureNativePayloadContext() {
        try {
            const rootStore = useRootStore();
            if (isPwaBuild || rootStore.isPWA) {
                return;
            }
            nativePayloadContext = {
                environment: _nativeEnvironment(rootStore),
                codeVersion: rootStore.app && rootStore.app.version ? rootStore.app.version : ''
            };
        } catch (ignored) {
            console.log('rollbar native context skipped: ' + ignored);
        }
    },
    init(app) {
        const rootStore = useRootStore();
        //the PWA reports as its own environment: same project, filterable in the
        //Rollbar UI, and never mixed into the per-device native environments
        const environment = rootStore.isPWA ? 'pwa' : _nativeEnvironment(rootStore);
        console.log('Environment -> ', environment);

        //set rollbar version & environment for payloads; fingerprint by
        //operation context so one noisy operation groups as one item
        //(documented client-side fingerprint key, takes precedence over the
        //default frames+class fingerprint; Rollbar hashes strings over 40 chars)
        const transformer = function (payload) {
            //configure() overwrites the constructor transform, so re-apply the
            //shared normalization and project attribution here: keep it pure
            //and side-effect free so a throw cannot drop the transform and its
            //fingerprint with it
            _enrichPayload(payload);
            payload.client = {
                javascript: {
                    //native: the app version from the device bundle; PWA: the
                    //package version baked at build time (rootStore.app is not
                    //populated on the PWA boot path)
                    code_version: rootStore.isPWA
                        ? import.meta.env.VITE_APP_VERSION
                        : rootStore.app.version
                }
            };
            payload.environment = environment;
            try {
                _fingerprintByContext(payload);
            } catch (ignored) {
                console.log('rollbar fingerprint skipped');
            }
        };

        rollbar.configure({ transform: transformer });

        if (rootStore.isPWA) {
            //reporting was gated at boot by the error reporting consent (see
            //error-reporting-consent.js): an unanswered consent toast keeps
            //it off. Payloads are anonymous technical data (captureIp is
            //false, no person tracking, no device fields)
            app.use(rollbarService);
        }
        else if (!Capacitor.DEBUG && Capacitor.isNativePlatform()) {
            //if user did not opt out, inject rollbar in release builds
            if (rootStore.collectErrors) {
                console.log('Rollbar reporting enabled');
                app.use(rollbarService);
                rollbarService.applyReportingPolicy(true);
            }
            else {
                console.log('Rollbar reporting disabled');
                rollbarService.applyReportingPolicy(false);
            }
        }
        else {
            console.log('Rollbar reporting disabled');
            rollbarService.applyReportingPolicy(false);
        }
    },

    //records the reporting policy state and applies it. Call this instead of
    //configure({ enabled }) everywhere the app's reporting policy (not a
    //diagnostic exception) decides the enabled flag, so reportDiagnostic can
    //restore it afterwards
    applyReportingPolicy(enabled) {
        reportingPolicyEnabled = enabled;
        rollbar.configure({ enabled: enabled });
    },

    //one-off exception to the reporting policy for db diagnostics: sends a
    //single report with reporting temporarily enabled, then restores the
    //policy state, so an opted-out user's ordinary reporting is untouched.
    //Safe because the SDK's enabled gate is checked synchronously at
    //notifier.log entry and never re-checked by the queue
    reportDiagnostic(context, error, extraFields) {
        try {
            rollbar.configure({ enabled: true });
            rollbarService.criticalWithContext(context, error, extraFields);
        } catch (ignored) {
            console.log('rollbar diagnostic report failed');
        } finally {
            rollbar.configure({ enabled: reportingPolicyEnabled });
        }
    }
};