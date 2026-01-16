import { ref, onUnmounted } from 'vue';

const extensionInstalled = ref(false);
const extensionChecked = ref(false);
const extensionDismissed = ref(false);
const isIncognito = ref(false);

const EXTENSION_ID = 'mdcodkbhabjcmbajfmapfiimlkeheche';
const EXTENSION_URL = 'https://chrome.google.com/webstore/detail/knowcap-extension/mdcodkbhabjcmbajfmapfiimlkeheche';

// Check if we're in local development - don't show banner on localhost
// since extension detection may not work due to web_accessible_resources restrictions
const isLocalDevelopment = typeof window !== 'undefined' && 
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

let checkInterval = null;

// Check if browser is in incognito/private mode using multiple methods
const checkIncognitoMode = async () => {
    if (typeof window === 'undefined') return false;
    
    console.log('[Incognito Check] Starting detection...');
    
    // Method 1: Check FileSystem API (disabled in Chrome incognito)
    try {
        const fs = window.RequestFileSystem || window.webkitRequestFileSystem;
        if (fs) {
            return new Promise((resolve) => {
                fs(window.TEMPORARY, 100, 
                    () => {
                        console.log('[Incognito Check] FileSystem works - not incognito');
                        resolve(false);
                    },
                    () => {
                        console.log('[Incognito Check] FileSystem FAILED - Chrome incognito detected');
                        resolve(true);
                    }
                );
            });
        }
    } catch (e) {
        console.log('[Incognito Check] FileSystem check error:', e);
    }
    
    // Method 2: Check IndexedDB behavior (Firefox private mode)
    try {
        const db = indexedDB.open('incognito-test');
        await new Promise((resolve, reject) => {
            db.onerror = () => {
                console.log('[Incognito Check] IndexedDB FAILED - Firefox private mode');
                reject();
            };
            db.onsuccess = () => {
                console.log('[Incognito Check] IndexedDB works');
                indexedDB.deleteDatabase('incognito-test');
                resolve(true);
            };
        });
    } catch {
        return true;
    }
    
    // Method 3: Check localStorage behavior (Safari private mode)
    try {
        const testKey = '__incognito_test__';
        localStorage.setItem(testKey, '1');
        localStorage.removeItem(testKey);
        console.log('[Incognito Check] localStorage works');
    } catch (e) {
        console.log('[Incognito Check] localStorage FAILED - Safari private mode', e);
        return true;
    }
    
    console.log('[Incognito Check] Final result: NOT incognito');
    return false;
};

const performExtensionCheck = async () => {
    // Method 1: Check for global variable injected by extension
    if (typeof window !== 'undefined' && window.knowcapExtensionInstalled) {
        extensionInstalled.value = true;
        extensionChecked.value = true;
        return;
    }
    
    // Method 2: Try to fetch a web-accessible resource from the extension
    const resourceUrl = `chrome-extension://${EXTENSION_ID}/installed.json`;
    try {
        const response = await fetch(resourceUrl);
        extensionInstalled.value = response.ok;
    } catch {
        // On localhost, the extension might be installed but we can't detect it
        // because web_accessible_resources might not include localhost
        // In this case, we'll try an alternative detection method
        extensionInstalled.value = false;
    } finally {
        extensionChecked.value = true;
    }
};

const checkExtension = async () => {
    await performExtensionCheck();
    
    // Method 3: Listen for message from extension (if extension sends one)
    if (typeof window !== 'undefined') {
        window.addEventListener('knowcap-extension-installed', () => {
            extensionInstalled.value = true;
        }, { once: true });
    }
};

// Start periodic check for extension installation (every 5 seconds)
const startPeriodicCheck = () => {
    if (checkInterval) return;
    
    checkInterval = setInterval(async () => {
        // Only check if extension is not already detected
        if (!extensionInstalled.value) {
            await performExtensionCheck();
        } else {
            // If extension is installed, stop checking
            stopPeriodicCheck();
        }
    }, 5000);
};

const stopPeriodicCheck = () => {
    if (checkInterval) {
        clearInterval(checkInterval);
        checkInterval = null;
    }
};

const dismissExtensionBanner = () => {
    extensionDismissed.value = true;
    // Don't persist to sessionStorage - banner will reappear on navigation
};

// Reset dismissed state (called on route change)
const resetDismissedState = () => {
    extensionDismissed.value = false;
};

const initializeExtensionCheck = async () => {
    // Check for incognito mode first
    isIncognito.value = await checkIncognitoMode();
    console.log('[Extension] isIncognito:', isIncognito.value);
    console.log('[Extension] isLocalDevelopment:', isLocalDevelopment);
    
    // Don't persist dismissed state - each page navigation shows banner again
    extensionDismissed.value = false;
    
    await checkExtension();
    console.log('[Extension] extensionInstalled:', extensionInstalled.value);
    console.log('[Extension] extensionChecked:', extensionChecked.value);
    
    // Start periodic check for extension installation
    startPeriodicCheck();
};

export function useExtension() {
    // Clean up interval on component unmount
    onUnmounted(() => {
        stopPeriodicCheck();
    });
    
    return {
        extensionInstalled,
        extensionChecked,
        extensionDismissed,
        isLocalDevelopment,
        isIncognito,
        checkExtension,
        dismissExtensionBanner,
        resetDismissedState,
        initializeExtensionCheck,
        startPeriodicCheck,
        stopPeriodicCheck,
        EXTENSION_URL,
        EXTENSION_ID
    };
}

