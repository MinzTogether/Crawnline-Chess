import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile as updateFirebaseAuthProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const OFFICIAL_FIREBASE_AUTH_DOMAIN =
  (typeof firebaseConfig.authDomain === 'string' && firebaseConfig.authDomain.trim()) ||
  `${firebaseConfig.projectId}.firebaseapp.com`;

const app = initializeApp({
  ...firebaseConfig,
  authDomain: OFFICIAL_FIREBASE_AUTH_DOMAIN,
});
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, indexedDBLocalPersistence).catch(() =>
    setPersistence(auth, browserLocalPersistence).catch(() => undefined)
  );
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateFirebaseAuthProfile,
  type User,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    isAuthenticated: boolean;
    emailVerified: boolean | null;
    isAnonymous: boolean | null;
    providerIds: string[];
  };
}

export interface CloudOperationResult {
  ok: boolean;
  error: FirestoreErrorInfo | null;
}

export function redactFirestorePath(path: string | null): string | null {
  if (!path) return null;
  return path.replace(/(^|\/)users\/[^/]+/g, '$1users/[redacted-uid]');
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const currentUser = auth.currentUser;
  const providerIds = Array.isArray(currentUser?.providerData)
    ? currentUser.providerData
        .map((provider) => provider?.providerId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];

  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      isAuthenticated: Boolean(currentUser),
      emailVerified: currentUser ? Boolean(currentUser.emailVerified) : null,
      isAnonymous: currentUser ? Boolean(currentUser.isAnonymous) : null,
      providerIds,
    },
    operationType,
    path: redactFirestorePath(path),
  };
}

export function recordFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.warn('Firestore sync error:', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return recordFirestoreError(error, operationType, path);
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
