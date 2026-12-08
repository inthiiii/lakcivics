import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";

// The Firebase web config is public by design (it identifies the project, it is not a secret).
// Access is protected by Firebase Auth rules and by the backend verifying ID tokens.
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

let app: FirebaseApp | undefined;
let auth: Auth | undefined;

export function getFirebaseAuth(): Auth {
  if (!firebaseConfigured) {
    throw new Error("Firebase isn't configured. Add the NEXT_PUBLIC_FIREBASE_* values to frontend/.env.local.");
  }
  app ??= getApps().length ? getApp() : initializeApp(config);
  auth ??= getAuth(app);
  return auth;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
