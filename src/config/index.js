
//carto basemaps are key-gated: the key is baked at build time from
//VITE_CARTO_API_KEY (.env.local); without it tile requests are rejected
const CARTO_API_KEY_PARAM = import.meta.env.VITE_CARTO_API_KEY
    ? '?key=' + import.meta.env.VITE_CARTO_API_KEY
    : '';

export const PARAMETERS = {
    APP_NAME: 'Epicollect5',
    DB_NAME: 'epicollect5.db',
    USER_GUIDE_URL: 'https://docs.epicollect.net',
    COMMUNITY_SUPPORT_URL: 'https://community.epicollect.net',
    PRODUCTION_SERVER_URL: 'https://five.epicollect.net',
    ADD_PROJECTS_DOCS_URL: 'https://docs.epicollect.net/mobile-application/add-projects',
    EDIT_BRANCH_ENTRIES_DOCS_URL: 'https://docs.epicollect.net/web-application/adding-data#add-or-edit-branch-entries',
    JUMPS_AND_BRANCHES_DOCS_URL: 'https://docs.epicollect.net/formbuilder/jumps#jumps-and-branches',
    UPLOAD_MEDIA_DOCS_URL: 'https://docs.epicollect.net/mobile-application/upload-entries#uploading-media-files',
    DOWNLOAD_ENTRIES_DOCS_URL: 'https://docs.epicollect.net/mobile-application/download-entries',
    UPDATE_PROJECT_DOCS_URL: 'https://docs.epicollect.net/mobile-application/updating-a-project-mobile',
    PROJECT_VERSION_DOCS_URL: 'https://docs.epicollect.net/mobile-application/export-entries-mobile#project-version-not-compatible',
    PROJECT_REGEX_DOCS_URL: 'https://docs.epicollect.net/formbuilder/add-inputs#regex',
    LOCKDOWN_MODE_DOCS_URL: 'https://docs.epicollect.net/extra/known-issues#lockdown-mode-on-iphone',
    EXPORT_FOLDER_DOCS_URL: 'https://docs.epicollect.net/mobile-application/export-entries-mobile#export-folder-left-by-a-previous-installation',
    EXPORT_FOLDER_NOT_WRITABLE: 'export_folder_not_writable',
    NOTIFICATIONS_PERMISSIONS_DOCS_URL: 'https://docs.epicollect.net/mobile-application/mobile-app-permissions#notification-permission',
    IN_APP_CAMERA_DOCS_URL: 'https://docs.epicollect.net/mobile-application/mobile-application#embedded-camera',
    KEEP_SCREEN_ON_DOCS_URL: 'https://docs.epicollect.net/mobile-application/keep-screen-on',
    NOTIFICATIONS_PERMISSIONS_DENIED_WARNING_SHOWN: 'notifications_permissions_denied_warning_shown',
    DEBUG: import.meta.env.VITE_DEBUG,
    IS_LOCALHOST: import.meta.env.PROD ? 0 : 1, //for debugging outside of Laravel(production), it is set to 1
    BYPASS_UNIQUENESS: import.meta.env.VITE_BYPASS_UNIQUENESS,
    ROLLBAR_CONSENT_PWA: import.meta.env.VITE_ROLLBAR_CONSENT_PWA,
    // url production
    DEFAULT_SERVER_URL: 'https://five.epicollect.net',
    //DEFAULT_SERVER_URL: 'http://localhost/~mirko/epicollect5-server/public',
    HOW_MANY_ENTRIES: 10,
    HOW_MANY_BRANCH_ENTRIES: 2,
    ZOOM_LEVELS: 7,
    DEFAULT_LANGUAGE: 'en',
    SUPPORTED_LANGUAGES: [
        'es',
        'fr',
        'it',
        'pl',
        'pt',
        'ca',
        'de',
        'sl'
    ],

    EASTER_EGG: {
        PROJECT_REF: '031ad19cdaf04dbb9cc9a1c2086bdcbd'
    },

    //platforms
    WEB: 'web',
    ANDROID: 'android',
    IOS: 'ios',
    PWA: 'pwa',

    //build mode (VITE_MODE env), uppercase to match scripts/.env
    WEBVIEW: 'WEBVIEW',

    //legacy platforms
    LEGACY_ANDROID: 'Android',
    LEGACY_IOS: 'iOS',
    LEGACY_WEB: 'WEB',

    //providers
    PROVIDERS: {
        APPLE: 'apple',
        GOOGLE: 'google',
        PASSWORDLESS: 'passwordless',
        LOCAL: 'local',
        LDAP: 'ldap'
    },

    PROJECT_LOGO_PLACEHOLDER: './assets/images/ec5-placeholder-100x100.jpg',

    CHECKBOX_SVG: '/assets/svg/checkbox.svg',

    API: {
        ROUTES: {
            ROOT: '/api',
            PROJECT: '/project/',
            PROJECTS: '/projects/',
            UPLOAD: '/upload/',
            MEDIA: '/media/',
            PROJECT_VERSION: '/project-version/',
            GET_LOGIN: '/login',
            LOGIN: '/login/',
            HANDLE_GOOGLE: '/handle/google',
            HANDLE_APPLE: '/handle/apple',
            GOOGLE_AUTH: 'https://accounts.google.com/o/oauth2/auth?',
            LOCALHOST: 'http://localhost',
            ENTRIES: '/entries/',
            PASSWORDLESS_CODE: '/login/passwordless/code',
            PASSWORDLESS_AUTH: '/login/passwordless',
            VERIFY: {
                GOOGLE: '/login/verify-google',
                APPLE: '/login/verify-apple'
            },
            ACCOUNT_DELETION: '/profile/account-deletion-request',
            PWA: {
                ROOT: '/api/internal',
                UPLOAD: '/web-upload/', //same as bulk upload from dataviewer
                PROJECT: '/project/',
                ENTRIES: '/entries/',
                MEDIA: '/media/',
                UPLOAD_FILE: '/web-upload-file/',
                TEMP_MEDIA: '/temp-media/',
                TEMP_MEDIA_DELETE: '/temp-media-delete/',
                UNIQUE_ANSWER: '/unique-answer/',
                DATA_VIEWER: '/data',
                OPENCAGE: '/proxies/opencage/',
                ANSWERS: '/answers/'
            }
        },
        PARAMS: {
            PROJECT_LOGO_QUERY_STRING: '?type=photo&name=logo.jpg&format=project_mobile_logo',
            GOOGLE_CODE: 'code',
            DATA_VIEWER_RESTORE_QUERY_STRING: '?restore=1'
        }
    },

    MAPS_ENDPOINT: {
        OM: 'https://omaps.app/map?v=1&ll=',
        GM: 'https://www.google.com/maps?q=',
        HM: 'https://share.here.com/l/',
        AM: 'https://maps.apple.com/?ll='
    },

    PHOTO_EXT: '.jpg',
    AUDIO_EXT: '.mp4',
    VIDEO_EXT: '.mp4',

    ALLOWED_ORDERING_COLUMNS: ['title', 'created_at'],
    ALLOWED_ORDERING: ['ASC', 'DESC'],

    DEFAULT_ORDERING_COLUMN: 'created_at',
    DEFAULT_ORDERING: 'DESC',

    AUTH_ERROR_CODES: [
        'ec5_70',
        'ec5_71',
        'ec5_77',
        'ec5_78',
        'ec5_50',
        'ec5_51'
    ],

    PROJECT_OUTDATED_ERROR_CODES: [
        'ec5_201'
    ],

    ENTRY_ADD: 'ADD',
    ENTRY_EDIT: 'EDIT',
    ENTRY_UPLOAD: 'UPLOAD',

    // Error codes which should stop all entry uploads, ie project does not exist, user not authenticated etc
    UPLOAD_STOPPING_ERROR_CODES: [
        'ec5_11', // project does not exist
        'ec5_50', // problem with JWT
        'ec5_51', // problem with JWT
        'ec5_70', // log in
        'ec5_71', // need permission
        'ec5_77', // private project, log in
        'ec5_78', // private project, need permission
        'ec5_116', // server error
        'ec5_103', //unknown error
        'ec5_201', // project version out of date
        'ec5_202', // project locked
        'ec5_255', // too many attempts,
        'ec5_252' // maintenance mode is on
    ],

    ENTRY: 'entry',
    ENTRIES_TABLE: 'entries',
    BRANCH_ENTRY: 'branch_entry',
    BRANCH_ENTRIES_TABLE: 'branch_entries',


    // Jumps
    JUMPS: {
        IS: 'IS',
        IS_NOT: 'IS_NOT',
        NO_ANSWER_GIVEN: 'NO_ANSWER_GIVEN',
        ALL: 'ALL',
        END_OF_FORM: 'END'
    },

    QUESTION_TYPES: {
        TEXT: 'text',
        PHONE: 'phone',
        TEXTAREA: 'textarea',
        INTEGER: 'integer',
        DECIMAL: 'decimal',
        DATE: 'date',
        TIME: 'time',
        RADIO: 'radio',
        CHECKBOX: 'checkbox',
        DROPDOWN: 'dropdown',
        BARCODE: 'barcode',
        LOCATION: 'location',
        AUDIO: 'audio',
        VIDEO: 'video',
        PHOTO: 'photo',
        BRANCH: 'branch',
        GROUP: 'group',
        README: 'readme',
        SEARCH_SINGLE: 'searchsingle',
        SEARCH_MULTIPLE: 'searchmultiple'

    },

    QUESTION_ANSWER_MAX_LENGTHS: {
        TEXT: 255,
        PHONE: 255,
        TEXTAREA: 1000,
        INTEGER: 255,
        DECIMAL: 255,
        DATE: 25,
        TIME: 25,
        RADIO: 13,
        //CHECKBOX: '',
        DROPDOWN: 13,
        BARCODE: 255,
        //LOCATION: '',
        AUDIO: 51,
        VIDEO: 51,
        PHOTO: 51,
        BRANCH: 0,
        GROUP: 0
    },

    //date formats
    DATE_FORMAT_1: 'dd/MM/YYYY',
    DATE_FORMAT_2: 'MM/dd/YYYY',
    DATE_FORMAT_3: 'YYYY/MM/dd',
    DATE_FORMAT_4: 'MM/YYYY',
    DATE_FORMAT_5: 'dd/MM',

    //time formats
    TIME_FORMAT_1: 'HH:mm:ss',
    TIME_FORMAT_2: 'hh:mm:ss',
    TIME_FORMAT_3: 'HH:mm',
    TIME_FORMAT_4: 'hh:mm',
    TIME_FORMAT_5: 'mm:ss',

    DEFAULT_TEXT_SIZE: '0',//todo: rename to zoom level or display size?
    MAX_SEARCH_HITS: 10,
    MAX_SAVED_ANSWERS: 50,
    POSSIBLE_ANSWERS_FILTER_THRESHOLD: 10,
    POSSIBLE_ANSWERS_LAZY_THRESHOLD: 10,

    FILTERS: {
        TITLE: 'title',
        DATES: 'dates'
    },
    FILTERS_DEFAULT: {
        title: '',
        from: null,
        to: null,
        oldest: null,
        newest: null,
        get status() {
            return PARAMETERS.STATUS.ALL;
        }
    },
    STATUS: {
        ALL: 'ALL',
        INCOMPLETE: 'INCOMPLETE',
        ERROR: 'ERROR'
    },
    ANDROID_ASSETS_ABS_PATH: 'file:///android_asset/www/',
    IOS_ASSETS_ABS_PATH: '',//set at run time
    USER_AGENT: '',

    COMPONENTS_PATH: 'js/components/',

    DEFAULT_TIMEOUT: 30000,
    GEOLOCATION_DEFAULT_ACCURACY: 4,

    DELAY_FAST: 250,
    DELAY_MEDIUM: 500,
    DELAY_LONG: 1000,
    DELAY_EXTRA_LONG: 2000,

    //native loader hide: wait for a settled WebView instead of hiding on the
    //first painted frame. A heavy GROUP keeps laying out/painting/hydrating
    //over several frames after mount; a frame longer than the threshold
    //resets the streak, and the timeout guarantees the ring never sticks.
    //34 ms tolerates a 30 Hz cadence (33.3 ms), so a low-refresh WebView
    //settles instead of always waiting the timeout out
    NATIVE_LOADER_SETTLE_FRAMES: 3,
    NATIVE_LOADER_SETTLE_FRAME_MS: 34,
    NATIVE_LOADER_SETTLE_TIMEOUT: 1500,

    //file paths
    ANDROID_APP_PRIVATE_URI: 'file:///data/data/', //package name is appended at run time
    IOS_APP_PRIVATE_URI: '', //set at run time, it is the Documents folder or the Library folder
    ANDROID_APP_DOWNLOAD_FOLDER: 'Download/epicollect5/',

    PHOTO_DIR: 'photos/',
    AUDIO_DIR: 'audios/',
    VIDEO_DIR: 'videos/',
    LOGOS_DIR: 'logos/',
    TEMP_DIR: 'temp/',

    ROUTES: {
        PWA_QUIT: 'pwa-quit',
        PROFILE: 'profile',
        PROJECTS: 'projects',
        PROJECTS_ADD: 'projects-add',
        ENTRIES: 'entries',
        ENTRIES_ADD: 'entries-add',
        ENTRIES_EDIT: 'entries-edit',
        ENTRIES_BRANCH_ADD: 'entries-branch-add',
        ENTRIES_VIEW: 'entries-view',
        ENTRIES_VIEW_BRANCH: 'entries-view-branch',
        ENTRIES_UPLOAD: 'entries-upload',
        ENTRIES_ERRORS: 'entries-errors',
        ENTRIES_DOWNLOAD: 'entries-download',
        SETTINGS: 'settings',
        NOT_FOUND: 'not-found'
    },

    ENTRIES_REMOTE_PER_PAGE: 250,//this for the remote entries download
    ENTRIES_UPDATE_CHUNK_SIZE: 250,//rows per chunk when migrating entries on project update, matches the download page size
    ENTRIES_PER_PAGE: 25,//Entries
    ANSWERS_PER_PAGE: 25,//EntriesView
    POSSIBLE_ANSWERS_PER_PAGE: 25,
    POSSIBLE_ANSWERS_LIMIT: 300,

    SYNCED_CODES: {
        SYNCED_WITH_ERROR: -1,
        UNSYNCED: 0,
        SYNCED: 1,
        INCOMPLETE: 2,
        HAS_UNSYNCED_CHILD_ENTRIES: 3
    },

    EDIT_CODES: {
        CAN: 1,
        CANT: 0
    },

    REMOTE_CODES: {
        IS: 1,
        ISNT: 0
    },

    ANIMATION_FADEIN: 'animated fadeIn',
    ANIMATION_FADEOUT: '',//not used yet
    BARCODE_VIEW_STYLE: ' card ec5-barcode ec5__input ',

    SHARE_STATUS: {
        NOT_SHARED: 0,
        SHARED: 1
    },

    ACTIONS: {
        FILE_DELETED: 'file-deleted',
        FILE_QUEUED: 'file-queued',
        DRAW: 'draw',
        ENTRY_QUIT: 'entry-quit',
        ENTRY_SAVE: 'entry-save',
        DOWNLOAD_RESUME: 'download-resume',
        DOWNLOAD_RESTART: 'download-restart'
    },
    SETTINGS_KEYS: {
        SERVER_URL: 'server_url',
        SELECTED_TEXT_SIZE: 'selected_text_size',
        COLLECT_ERRORS: 'collect_errors',
        IN_APP_CAMERA: 'in_app_camera',
        IN_APP_CAMERA_VIDEO: 'in_app_camera_video',
        KEEP_SCREEN_ON_DURING_TRANSFER: 'keep_screen_on_during_transfer',
        THEME: 'theme'
    },
    DEFAULT_THEME: 'light',
    THEMES: {
        LIGHT: 'light',
        DARK: 'dark',
        SYSTEM: 'system'
    },
    PWA_MIMETYPES: {
        PHOTO: ['image/jpeg', 'image/jpg', 'image/png'],
        //imp: audio-only tracks in an mp4 container are typed video/mp4 by browsers, accept both
        AUDIO: ['audio/mp4', 'audio/wav', 'video/mp4'],
        VIDEO: ['video/mp4']
    },
    //bytes
    PWA_UPLOAD_MAX_SIZE: {
        PHOTO: 5000000, // 5MB
        AUDIO: 10000000,// 10MB
        VIDEO: 25000000 //25MB
    },
    PWA_FILE_ACCEPTED_FORMATS: {
        PHOTO: 'jpg or png only, max file size 5 MB, max resolution 4096 x 4096px',
        AUDIO: 'mp4 or wav only, max file size 10 MB',
        VIDEO: 'mp4 only, max file size 25 MB'
    },
    PWA_ADD_ENTRY: 'add-entry',
    PWA_EDIT_ENTRY: 'edit-entry',
    PWA_BRANCH_LOCAL: 'branch-local',
    PWA_BRANCH_REMOTE: 'branch-remote',
    PWA_FILE_STATE: {
        CACHED: 'cached',
        STORED: 'stored'
    },
    PWA_MAX_LATLONG_LENGTH: 10,
    PWA_LANGUAGE_FILES_ENDPOINT: '/pwa/assets/ec5-status-codes/',
    //error reporting consent (PWA): cookie-consent semantics — a stored answer
    //gates reporting; without one, nothing is reported until the user answers
    //the consent toast, and only clearing the browser data asks again
    PWA_ERROR_REPORTING_CONSENT: {
        STORAGE_KEY: 'epicollect5-rollbar-consent',
        GRANTED: 'granted',
        DECLINED: 'declined'
    },

    //ESRI satellite -> https://wiki.openstreetmap.org/wiki/Esri#Legal_permissions
    ESRI_TILES_PROVIDER_SATELLITE: 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + import.meta.env.VITE_ESRI_API_TOKEN,
    //https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9
    ESRI_TILES_PROVIDER_ATTRIBUTION: 'Powered by Esri | Esri, Maxar, Earthstar Geographics, and the GIS User Community',

    //OpenTopoMap https://opentopomap.org/
    OPENTOPO_TILES_PROVIDER: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    //https://opentopomap.org/about
    OPENTOPO_TILES_ATTRIBUTION: 'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',


    //carto https://carto.com/basemaps/
    CARTO_LIGHT_TILES_PROVIDER: 'https://cartodb-basemaps-{s}.global.ssl.fastly.net/light_all/{z}/{x}/{y}.png' + CARTO_API_KEY_PARAM,
    CARTO_DARK_TILES_PROVIDER: 'https://cartodb-basemaps-{s}.global.ssl.fastly.net/dark_all/{z}/{x}/{y}.png' + CARTO_API_KEY_PARAM,
    CARTO_TILES_ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, &copy; <a href="https://carto.com/attribution">CARTO</a>',

    //OSM tiles
    OSM_TILES_PROVIDER: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    OSM_TILES_ATTRIBUTION: 'Map data &copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',


    //bookmark title alphanumeric and - _
    REGEX_BOOKMARK_TITLE: /^[\w\-\s]+$/
};

export const MIGRATIONS = {
    dbVersionName: 'db_version',
    dbVersion: 1
};

export const DEMO_PROJECT = {
    PROJECT_LOGO_IMG_FILENAME: 'ec5-demo-project-logo.jpg',
    PROJECT_LOGO_STORED_FILENAME: 'mobile-logo.jpg',
    PROJECT_FILENAME: './assets/ec5-demo-project.json',
    PROJECT_NAME: 'EC5 Demo Project',
    PROJECT_SLUG: 'ec5-demo-project',
    PROJECT_REF: 'b963c3867b1441b89cb552b982f04bc8',
    LAST_UPDATED: '2016-10-26 16:06:57',
    PROJECT_EXTRA: '',//set at runtime
    MAPPING: ''//set at runtime
};

export const DB_ERRORS = {
    0: 'ec5_109',
    1: 'ec5_104',
    2: 'ec5_105',
    3: 'ec5_106',
    4: 'ec5_107',
    5: 'ec5_108',
    6: 'ec5_109',
    7: 'ec5_110'
};
