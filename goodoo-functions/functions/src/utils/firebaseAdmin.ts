/**
 * Firebase Admin SDK initialization utility
 *
 * This utility ensures that the Firebase Admin SDK is initialized only once
 * across the entire application, preventing duplicate initialization errors.
 */
import { App, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

/**
 * Initializes the Firebase Admin SDK if it hasn't been initialized yet
 * @returns The Firebase Admin app instance
 */
export function getFirebaseAdminApp(): App {
  // Check if any Firebase apps have been initialized
  const apps = getApps();

  // If no apps have been initialized, initialize one
  if (!apps.length) {
    return initializeApp();
  }

  // Otherwise, return the first (default) app
  return apps[0];
}

/**
 * Gets the Firestore instance, initializing the app if needed
 * @returns Firestore instance
 */
export function getFirestoreInstance() {
  getFirebaseAdminApp(); // Ensure app is initialized
  return getFirestore();
}

/**
 * Gets the Storage instance, initializing the app if needed
 * @returns Storage instance
 */
export function getStorageInstance() {
  getFirebaseAdminApp(); // Ensure app is initialized
  return getStorage();
}

/**
 * Gets the BigQuery project ID based on the current environment
 * @returns BigQuery project ID
 */
export function getBigQueryProject(): string {
  const app = getFirebaseAdminApp();
  const projectId = app.options.projectId;

  // Map Firebase project ID to BigQuery project
  // staging: goodoai-staging -> goodoai-staging
  // production: knowcap-ai -> knowcap-ai
  return projectId || "goodoai-staging";
}
