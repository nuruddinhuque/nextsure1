// Firebase compat config for Google Login. In production, add your domain in Firebase Auth > Authorized domains.
const firebaseConfig = {
  apiKey: "AIzaSyCXhfBmVjh--qFtwcMjWMR5TRu80hOe5wc",
  authDomain: "nextsure-admin.firebaseapp.com",
  projectId: "nextsure-admin",
  storageBucket: "nextsure-admin.firebasestorage.app",
  messagingSenderId: "736664254101",
  appId: "1:736664254101:web:32c59df3ea8cca168b0d9c"
};
if(window.firebase && !firebase.apps.length){ firebase.initializeApp(firebaseConfig); }
