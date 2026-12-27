import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  increment,
  onSnapshot,
  enableIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAmYKjuVdz6Fzz3fxT9jztPsppZCt-3Lzc",
  authDomain: "slaty-b383b.firebaseapp.com",
  projectId: "slaty-b383b",
  storageBucket: "slaty-b383b.firebasestorage.app",
  messagingSenderId: "461836331622"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Enable offline Firestore cache safely (ignore multi-tab or private-mode restrictions)
try {
  enableIndexedDbPersistence(db).catch(() => {});
} catch {
  // Continue without IndexedDB offline cache
}

export {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  increment,
  onSnapshot
};

/**
 * Authenticated same-origin call to Slaty Vercel backend API routes.
 */
export async function callBackendApi(path, body = null, method = "POST") {
  const headers = { "Content-Type": "application/json" };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(path, {
    method,
    headers,
    body: method === "GET" || body == null ? undefined : JSON.stringify(body)
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.message || `Request failed (HTTP ${resp.status})`);
  }
  return data;
}

export const FALLBACK_TUTORS = [
  {
    id: "tutor_1",
    name: "Dr. Emmanuel Okon",
    username: "emmanuel_okon",
    specialization: "Engineering Physics & Mechanics",
    rating: 4.9,
    reviewsCount: 128,
    hourlyRate: 4500,
    bio: "Senior Physics lecturer specializing in WAEC, JAMB, and undergraduate engineering mechanics.",
    subjects: ["Physics", "Mathematics", "Engineering"],
    verified: true,
    location: "Lagos, Nigeria",
    academicLevels: ["Undergraduate", "JAMB/UTME"]
  },
  {
    id: "tutor_2",
    name: "Amina Yusuf",
    username: "amina_yusuf",
    specialization: "Biology & Chemistry",
    rating: 4.8,
    reviewsCount: 94,
    hourlyRate: 3500,
    bio: "Dedicated medical sciences tutor helping students master genetics, organic chemistry, and CBT drills.",
    subjects: ["Biology", "Chemistry"],
    verified: true,
    location: "Abuja, Nigeria",
    academicLevels: ["Secondary (WAEC/NECO)", "JAMB/UTME"]
  },
  {
    id: "tutor_3",
    name: "Chukwudi Nnamdi",
    username: "chukwudi_nnamdi",
    specialization: "Calculus & Differential Equations",
    rating: 4.9,
    reviewsCount: 112,
    hourlyRate: 5000,
    bio: "Applied Mathematics researcher focused on Laplace transforms, linear algebra, and exam prep.",
    subjects: ["Mathematics", "Calculus", "Engineering"],
    verified: true,
    location: "Enugu, Nigeria",
    academicLevels: ["Undergraduate", "Postgraduate"]
  }
];

export const FALLBACK_COMMUNITIES = [
  {
    id: "comm_1",
    name: "Engineering & Math Prep",
    description: "Daily problem solving for Physics, Calculus, and Engineering coursework.",
    memberCount: 214,
    category: "Engineering",
    subjects: ["Physics", "Mathematics", "Engineering"],
    academicLevels: ["Undergraduate", "JAMB/UTME"]
  },
  {
    id: "comm_2",
    name: "JAMB & WAEC Excellence Hub",
    description: "Group CBT drills, past questions, and tips for top exam scores.",
    memberCount: 389,
    category: "Exam Prep",
    subjects: ["Biology", "Chemistry", "Physics", "English"],
    academicLevels: ["Secondary (WAEC/NECO)", "JAMB/UTME"]
  }
];
