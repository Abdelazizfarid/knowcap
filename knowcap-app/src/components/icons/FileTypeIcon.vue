<template>
    <img :src="iconSrc" alt="File type icon" class="tw-w-6 tw-h-6" @error="onImageError" />
</template>

<script setup>
import { computed, ref } from 'vue';
import { Platform } from 'quasar';

const props = defineProps({
    type: {
        type: String,
        required: true,
    },
});

const imageError = ref(false);

const ICON_MAP = {
    AEP: 'FileTypes/aep-icon.svg',
    AI: 'FileTypes/ai-icon.svg',
    AUDIO: 'FileTypes/audio-icon.svg',
    AVI: 'FileTypes/avi-icon.svg',
    CODE: 'FileTypes/code-icon.svg',
    CSS: 'FileTypes/css-icon.svg',
    CSV: 'FileTypes/csv-icon.svg',
    DMG: 'FileTypes/dmg-icon.svg',
    DOC: 'FileTypes/doc-icon.svg',
    DOCX: 'FileTypes/docx-icon.svg',
    DOCUMENT: 'FileTypes/document-icon.svg',
    EMPTY: 'FileTypes/empty-icon.svg',
    EPS: 'FileTypes/eps-icon.svg',
    EXE: 'FileTypes/exe-icon.svg',
    FIG: 'FileTypes/fig-icon.svg',
    FOLDER: 'FileTypes/folder-icon.svg',
    GIF: 'FileTypes/gif-icon.svg',
    HTML: 'FileTypes/html-icon.svg',
    IMAGE: 'FileTypes/image-icon.svg',
    IMG: 'FileTypes/img-icon.svg',
    INDD: 'FileTypes/indd-icon.svg',
    JAVA: 'FileTypes/java-icon.svg',
    JPEG: 'FileTypes/jpeg-icon.svg',
    JPG: 'FileTypes/jpg-icon.svg',
    JS: 'FileTypes/js-icon.svg',
    JSON: 'FileTypes/json-icon.svg',
    MKV: 'FileTypes/mkv-icon.svg',
    MP3: 'FileTypes/mp3-icon.svg',
    MP4: 'FileTypes/mp4-icon.svg',
    MPEG: 'FileTypes/mpeg-icon.svg',
    PDF: 'FileTypes/pdf-icon.svg',
    'APPLICATION/PDF': 'FileTypes/pdf-icon.svg',
    PNG: 'FileTypes/png-icon.svg',
    PPT: 'FileTypes/ppt-icon.svg',
    PPTX: 'FileTypes/pptx-icon.svg',
    PSD: 'FileTypes/psd-icon.svg',
    RAR: 'FileTypes/rar-icon.svg',
    RSS: 'FileTypes/rss-icon.svg',
    SPREADSHEET: 'FileTypes/spreadsheet-icon.svg',
    SQL: 'FileTypes/sql-icon.svg',
    SVG: 'FileTypes/svg-icon.svg',
    TIFF: 'FileTypes/tiff-icon.svg',
    TEXT: 'FileTypes/txt-icon.svg',
    'VIDEO-02': 'FileTypes/video-02-icon.svg',
    VIDEO: 'FileTypes/video-02-icon.svg',
    WAV: 'FileTypes/wav-icon.svg',
    WEBP: 'FileTypes/webp-icon.svg',
    XLS: 'FileTypes/xls-icon.svg',
    XLSX: 'FileTypes/xlsx-icon.svg',
    XML: 'FileTypes/xml-icon.svg',
    ZIP: 'FileTypes/zip-icon.svg',
    WEBSITE: 'FileTypes/website-icon.svg',
    URL: 'FileTypes/website-icon.svg',
    YOUTUBE: 'FileTypes/youtube-icon.svg',
    MEETING: 'FileTypes/meeting-icon.svg',
    RECORDING: 'FileTypes/recording-icon.svg',
};

const FALLBACK_ICON = 'FileTypes/document-icon.svg';

const processMode = computed(() => {
    try {
        return process.env.MODE || 'unknown';
    } catch {
        return 'no-process-env';
    }
});

const basePath = computed(() => {
    const isElectron1 = Platform.is.electron;
    const isElectron2 = !!(window.process && window.process.versions && window.process.versions.electron);
    const isElectron3 = processMode.value === 'electron';
    if (isElectron1 || isElectron2 || isElectron3) {
        return './';
    } else {
        return '/';
    }
});

const iconSrc = computed(() => {
    if (imageError.value) {
        return basePath.value + FALLBACK_ICON;
    }

    const key = props.type.toUpperCase().replace(' ', '-');
    const iconPath = ICON_MAP[key] || FALLBACK_ICON;
    return basePath.value + iconPath;
});

const onImageError = () => {
    if (!imageError.value) {
        imageError.value = true;
        console.warn(`Icon not found for type: ${props.type}, using fallback`);
    }
};
</script>