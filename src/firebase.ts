import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  setPersistence,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const adminGoogleProvider = new GoogleAuthProvider();
adminGoogleProvider.setCustomParameters({ prompt: 'select_account' });

export function isExplicitSandboxLaunch(): boolean {
  return false;
}

/**
 * Prevents automatic re-sign-in from a previously cached Firebase session
 * when launching inside Pi System Sandbox. Manual sign-ins during the session
 * still work normally until the next relaunch.
 */
export async function clearAutoSignInInSandbox(): Promise<boolean> {
  if (!isExplicitSandboxLaunch()) return false;
  try {
    await auth.authStateReady();
    if (auth.currentUser) {
      await signOut(auth);
    }
    await setPersistence(auth, inMemoryPersistence);
    return true;
  } catch {
    return false;
  }
}

export function formatFirebaseAuthError(
  err: unknown,
  context: 'user' | 'admin' = 'user'
): Error {
  const code = (err as { code?: string } | null)?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return new Error(
        `Google sign-in is blocked because "${host}" is not listed under Firebase Authentication → Settings → Authorized domains.`
      );
    case 'auth/popup-blocked':
    case 'auth/operation-not-supported-in-this-environment':
      return new Error(
        context === 'admin'
          ? 'Administrator Google sign-in popup was blocked in this WebView frame. Open this URL in a standard desktop or mobile browser tab to sign in.'
          : 'Google sign-in popup was blocked by this WebView frame. Use "Continue with Pi" above or open this URL in a standard browser tab.'
      );
    case 'auth/popup-closed-by-user':
      return new Error('Google sign-in was cancelled before finishing. Please try again.');
    case 'auth/cancelled-popup-request':
      return new Error('Another sign-in window is already open. Close it and try again.');
    case 'auth/network-request-failed':
      return new Error('Network error while contacting Google Sign-In. Check your connection and try again.');
    case 'auth/web-storage-unsupported':
      return new Error('Browser storage or third-party cookies are blocked here. Allow cookies or open this app in a standard browser tab.');
    case 'auth/user-disabled':
      return new Error('This Google account has been disabled in Firebase Authentication.');
    case 'auth/account-exists-with-different-credential':
      return new Error('An account already exists with this email using a different sign-in method.');
    case 'auth/operation-not-allowed':
      return new Error('Google sign-in is not enabled in Firebase Authentication → Sign-in method.');
    case 'auth/internal-error':
      return new Error(
        `Google sign-in failed inside this browser frame. Confirm "${host}" is authorized in Firebase Console or open this URL in a standard browser tab.`
      );
    default:
      if (err instanceof Error && err.message) {
        return err;
      }
      return new Error(
        context === 'admin' ? 'Administrator Google sign-in failed.' : 'Google sign-in failed.'
      );
  }
}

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();
