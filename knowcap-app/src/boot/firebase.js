import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

// Default config from environment variables (with Production fallbacks)
let firebaseConfig = {
    apiKey: process.env.FIREBASE_API_KEY || 'AIzaSyCfhoDG6mMrXdfNOdzK3diMKDW0-XbPxJY',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || 'knowcap-ai.firebaseapp.com',
    projectId: process.env.FIREBASE_PROJECT_ID || 'knowcap-ai',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'knowcap-ai.firebasestorage.app',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '555698170996',
    appId: process.env.FIREBASE_APP_ID || '1:555698170996:web:8b546576cedbdb5682b521',
    measurementId: process.env.FIREBASE_MEASUREMENT_ID || 'G-938VVR0FMS'
};

// Override with staging config when running on the staging URL
if (typeof window !== 'undefined' && window.location.hostname === 'app.staging.knowcap.ai') {
    firebaseConfig = {
        apiKey: 'AIzaSyDv6rCBKcwXAXu3AH83fLmnBqATTfGMNxk',
        authDomain: 'goodoai-staging.firebaseapp.com',
        projectId: 'goodoai-staging',
        storageBucket: 'goodoai-staging.firebasestorage.app',
        messagingSenderId: '833656660232',
        appId: '1:833656660232:web:71025ffef948ea38680cbd'
    };
}

// Logic to determine if we should run emulators
// Only use emulators if:
// 1. USE_EMULATORS env var is explicitly 'true', OR
// 2. Running on localhost AND not in production/staging domain
const isProductionDomain = typeof window !== 'undefined' &&
    (window.location.hostname.includes('knowcap.ai') ||
        window.location.hostname.includes('goodoai-staging'));
const isLocalhost = typeof window !== 'undefined' &&
    !isProductionDomain &&
    (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '');
const shouldUseEmulators = process.env.USE_EMULATORS === 'true' || isLocalhost;

// Control whether to use Auth emulator (set USE_AUTH_EMULATOR=false to use real Firebase Auth for Google OAuth)
const shouldUseAuthEmulator = process.env.USE_AUTH_EMULATOR !== 'false' && shouldUseEmulators;

// When using emulators and config is missing, use dummy config values (emulators don't validate these)
// Only override if we don't have a valid API key (meaning we're truly in emulator mode)
// BUT: If we're using real Auth, we need real config values
if (shouldUseAuthEmulator && (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'demo-api-key')) {
    firebaseConfig = {
        apiKey: 'demo-api-key',
        authDomain: 'localhost',
        projectId: 'goodoai-staging',
        storageBucket: 'goodoai-staging.firebasestorage.app',
        messagingSenderId: '123456789',
        appId: '1:123456789:web:abcdef'
    };
}

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);

if (shouldUseEmulators) {
    console.log('🔥 Connecting to Firebase Emulators...');

    // Authentication - Only connect if USE_AUTH_EMULATOR is not 'false'
    // This allows using real Firebase Auth (with Google OAuth) while using emulators for other services
    if (shouldUseAuthEmulator) {
        console.log('  ✓ Using Auth Emulator (Google OAuth will not work)');
        connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    } else {
        console.log('  ✓ Using Real Firebase Auth (Google OAuth enabled)');
    }

    // Firestore - Port 8080
    connectFirestoreEmulator(db, '127.0.0.1', 8080);

    // Functions - Port 5001
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);

    // Storage - Port 9199
    connectStorageEmulator(storage, '127.0.0.1', 9199);
}

// Initialize providers
export const googleProvider = new GoogleAuthProvider();

export default app;