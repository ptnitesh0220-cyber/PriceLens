import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  User as FirebaseUser,
  updateProfile
} from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { UserProfile, SearchHistoryItem, WishlistItem, PriceAlert } from "../types";

// Firebase config is read from Vite env vars (see .env.example).
// Get these values from Firebase Console -> Project settings -> Your apps -> Web app.
const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
  appId: env.VITE_FIREBASE_APP_ID as string,
};
// Optional: only needed if you created a named (non-default) Firestore database.
const firestoreDatabaseId = (env.VITE_FIREBASE_FIRESTORE_DATABASE_ID as string | undefined) || "";

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);
if (!isFirebaseConfigured) {
  console.error(
    "Firebase is not configured. Copy .env.example to .env and fill in the VITE_FIREBASE_* values, then restart the dev server."
  );
}

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firebase Auth
export const auth = getAuth(app);

// Load the heavier Firestore SDK only when the authenticated account needs it.
type FirestoreContext = { sdk: typeof import("firebase/firestore"); db: Firestore };
let firestoreContext: FirestoreContext | undefined;
let firestoreLoading: Promise<FirestoreContext> | undefined;
function getFirestoreContext(): Promise<FirestoreContext> {
  if (firestoreContext) return Promise.resolve(firestoreContext);
  if (!firestoreLoading) {
    firestoreLoading = import("firebase/firestore").then(sdk => {
      firestoreContext = { sdk, db: sdk.initializeFirestore(app, { ignoreUndefinedProperties: true }, firestoreDatabaseId || undefined) };
      return firestoreContext;
    }).catch(error => { firestoreLoading = undefined; throw error; });
  }
  return firestoreLoading;
}

const googleProvider = new GoogleAuthProvider();

const userAvatarImage = new URL("../assets/images/user_profile_avatar_1784733370687.jpg", import.meta.url).href;

// Helper to convert FirebaseUser to UserProfile
export function formatUserProfile(fbUser: FirebaseUser, customName?: string): UserProfile {
  return {
    id: fbUser.uid,
    name: customName || fbUser.displayName || fbUser.email?.split("@")[0] || "Smart Shopper",
    email: fbUser.email || "",
    avatar: fbUser.photoURL || userAvatarImage,
    joinedDate: "July 2026",
    preferences: {
      emailAlerts: true,
      priceDropNotifications: true,
      currency: "INR",
      preferredPlatforms: ["Amazon", "Flipkart", "Myntra", "Ajio"],
      darkMode: true
    }
  };
}

// Ensure User Profile document exists in Firestore
export async function syncUserProfileToFirestore(profile: UserProfile): Promise<void> {
  try {
    const { sdk: { doc, setDoc }, db } = await getFirestoreContext();
    requireOwner(profile.id);
    const userRef = doc(db, "users", profile.id);
    await setDoc(userRef, profile, { merge: true });
  } catch (err) {
    console.error("Firestore syncUserProfile error:", err);
  }
}

export async function fetchUserProfileFromFirestore(userId: string): Promise<UserProfile | null> {
  try {
    const { sdk: { doc, getDoc }, db } = await getFirestoreContext();
    requireOwner(userId);
    const userRef = doc(db, "users", userId);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
  } catch (err) {
    console.error("Firestore fetchUserProfile error:", err);
  }
  return null;
}

// Authentication Service Calls
export async function loginWithEmailPassword(email: string, pass: string): Promise<UserProfile> {
  const userCredential = await signInWithEmailAndPassword(auth, email, pass);
  let profile = await fetchUserProfileFromFirestore(userCredential.user.uid);
  if (!profile) {
    profile = formatUserProfile(userCredential.user);
    await syncUserProfileToFirestore(profile);
  }
  return profile;
}

export async function registerWithEmailPassword(email: string, pass: string, name: string): Promise<UserProfile> {
  const userCredential = await createUserWithEmailAndPassword(auth, email, pass);
  if (name.trim()) {
    await updateProfile(userCredential.user, { displayName: name });
  }
  const profile = formatUserProfile(userCredential.user, name);
  await syncUserProfileToFirestore(profile);
  return profile;
}

export async function loginWithGooglePopup(): Promise<UserProfile> {
  const userCredential = await signInWithPopup(auth, googleProvider);
  let profile = await fetchUserProfileFromFirestore(userCredential.user.uid);
  if (!profile) {
    profile = formatUserProfile(userCredential.user);
    await syncUserProfileToFirestore(profile);
  }
  return profile;
}

export async function logoutFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await firebaseSendPasswordResetEmail(auth, email);
}

// Authenticated, per-account cloud storage. Never accept another user's UID.
type CloudItems = {
  wishlist: WishlistItem;
  searchHistory: SearchHistoryItem;
  priceAlerts: PriceAlert;
};
export type CloudCollection = keyof CloudItems;

function requireOwner(userId: string) {
  if (!auth.currentUser || auth.currentUser.uid !== userId) throw new Error("Sign in to sync your PriceLens data.");
}

// Firestore docs must be JSON-safe. Large inline photos can exceed the document
// limit; retain the rest of the record and any normal product image URLs.
function cloudSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, v) =>
    typeof v === "string" && v.startsWith("data:image/") && v.length > 45000 ? null : v
  ));
}
export async function readCloudItems<K extends CloudCollection>(userId: string, name: K): Promise<CloudItems[K][]> {
  requireOwner(userId);
  const { sdk: { getDocsFromServer, collection }, db } = await getFirestoreContext();
  requireOwner(userId);
  const snap = await getDocsFromServer(collection(db, "users", userId, name));
  requireOwner(userId);
  return snap.docs.map(d => ({ ...d.data(), id: d.id } as CloudItems[K]));
}
export function watchCloudItems<K extends CloudCollection>(userId: string, name: K, receive: (items: CloudItems[K][]) => void, fail: (error: unknown) => void) {
  requireOwner(userId);
  if (!firestoreContext) throw new Error("Firestore must be loaded before subscribing");
  const { sdk: { onSnapshot, collection }, db } = firestoreContext;
  return onSnapshot(collection(db, "users", userId, name), { includeMetadataChanges: true }, snap => {
    if (auth.currentUser?.uid !== userId || (snap.metadata.fromCache && !snap.metadata.hasPendingWrites)) return;
    receive(snap.docs.map(d => ({ ...d.data(), id: d.id } as CloudItems[K])));
  }, fail);
}
export async function writeCloudItem<K extends CloudCollection>(userId: string, name: K, item: CloudItems[K]): Promise<void> {
  requireOwner(userId);
  const { sdk: { setDoc, doc }, db } = await getFirestoreContext();
  requireOwner(userId);
  await setDoc(doc(db, "users", userId, name, item.id), cloudSafe(item));
}
export async function deleteCloudItem(userId: string, name: CloudCollection, id: string): Promise<void> {
  requireOwner(userId);
  const { sdk: { deleteDoc, doc }, db } = await getFirestoreContext();
  requireOwner(userId);
  await deleteDoc(doc(db, "users", userId, name, id));
}
export async function clearCloudHistory(userId: string): Promise<void> {
  const items = await readCloudItems(userId, "searchHistory");
  const { sdk: { writeBatch, doc }, db } = await getFirestoreContext();
  for (let i = 0; i < items.length; i += 400) {
    requireOwner(userId);
    const batch = writeBatch(db);
    for (const item of items.slice(i, i + 400)) batch.delete(doc(db, "users", userId, "searchHistory", item.id));
    await batch.commit();
  }
}
