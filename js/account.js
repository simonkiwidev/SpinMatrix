/*
 * Optional sign-in (Google or email) and saving lists to the account.
 *
 * The app always works from the copy on this device; signing in only keeps a
 * second copy in Firestore (users/{uid}/data/spinmatrix) and brings it to
 * other devices. Nothing is loaded from Firebase until Sign in is tapped or
 * someone has signed in before.
 *
 * Syncing compares three versions: this device, the account, and the last one
 * they agreed on. If only one side changed, it wins. If both did, the teacher
 * chooses; nothing is overwritten without asking.
 */
import { firebaseConfig } from './firebase-config.js';

const META = 'spinMatrix.sync';          // { uid, base }
const RETURNING = 'spinMatrix.signedIn'; // load Firebase at startup next time

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch { /* private mode: keep going */ }
};

/** JSON with sorted keys, so the same content always gives the same text. */
export function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const MESSAGES = {
  'auth/configuration-not-found': 'Sign-in isn’t switched on in Firebase yet (Authentication → Get started).',
  'auth/operation-not-allowed': 'This way of signing in isn’t switched on in Firebase yet.',
  'auth/unauthorized-domain': `Google sign-in needs one more step: in Firebase, go to Authentication → Settings → Authorised domains and add ${location.hostname}`,
  'auth/invalid-credential': 'That email and password don’t match an account.',
  'auth/wrong-password': 'That email and password don’t match an account.',
  'auth/user-not-found': 'That email and password don’t match an account.',
  'auth/invalid-email': 'That doesn’t look like an email address.',
  'auth/missing-password': 'Type a password.',
  'auth/email-already-in-use': 'There’s already an account for that email. Try Sign in.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/password-does-not-meet-requirements': 'That password is too simple for this project’s rules.',
  'auth/popup-blocked': 'The browser blocked the Google window. Allow pop-ups and try again.',
  'auth/network-request-failed': 'No internet connection. Try again when you’re online.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.'
};
const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

export function initAccount({ getData, applyData, isBusy, isStarter, onUser }) {
  const $ = (id) => document.getElementById(id);
  const ui = {
    out: $('account-out'), in: $('account-in'), who: $('account-who'),
    status: $('account-status'), choose: $('account-choose'),
    google: $('account-google'), email: $('account-email'), password: $('account-password'),
    form: $('account-form'), create: $('account-create'), reset: $('account-reset'),
    signOut: $('account-signout'), useCloud: $('account-use-cloud'), useLocal: $('account-use-local')
  };
  let fb = null;          // the loaded SDK
  let loading = null;
  let user = null;
  let timer = 0;
  let running = false;
  let again = false;
  let pending = null;     // the account's copy, while the teacher chooses

  const say = (text) => { ui.status.textContent = text; };
  const setReady = (ready) => {
    for (const el of [ui.google, ui.create, ui.reset, ...ui.form.querySelectorAll('[type="submit"]')]) el.disabled = !ready;
  };

  function load() {
    if (!loading) {
      loading = Promise.all([
        import('./vendor/firebase/firebase-app.js'),
        import('./vendor/firebase/firebase-auth.js'),
        import('./vendor/firebase/firebase-firestore-lite.js')
      ]).then(([app, auth, store]) => {
        const instance = app.initializeApp(firebaseConfig);
        fb = { auth, store, a: auth.getAuth(instance), db: store.getFirestore(instance) };
        auth.onAuthStateChanged(fb.a, changedUser);
        setReady(true);
      }).catch(() => {
        loading = null;
        say('Couldn’t load sign-in. Check your connection and try again.');
      });
    }
    return loading;
  }

  function changedUser(next) {
    user = next;
    pending = null;
    ui.out.hidden = !!user;
    ui.in.hidden = !user;
    ui.choose.hidden = true;
    ui.who.textContent = user ? (user.email || user.displayName || 'your account') : '';
    onUser(!!user);
    if (user) {
      write(RETURNING, true);
      ui.password.value = '';
      say('Checking your saved lists…');
      sync();
    }
  }

  async function run(action) {
    say('');
    try {
      await action();
    } catch (err) {
      if (!QUIET.includes(err.code)) say(MESSAGES[err.code] || `That didn’t work (${err.code || 'unknown error'}).`);
    }
  }

  // Buttons stay disabled until the SDK is ready, so the Google window opens
  // straight from the tap (browsers block it otherwise).
  ui.google.addEventListener('click', () => run(() => fb.auth.signInWithPopup(fb.a, new fb.auth.GoogleAuthProvider())));
  ui.form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(() => fb.auth.signInWithEmailAndPassword(fb.a, ui.email.value.trim(), ui.password.value));
  });
  ui.create.addEventListener('click', () => run(() => fb.auth.createUserWithEmailAndPassword(fb.a, ui.email.value.trim(), ui.password.value)));
  ui.reset.addEventListener('click', () => run(async () => {
    const email = ui.email.value.trim();
    if (!email) return say('Type your email above, then tap “Forgot password?”.');
    await fb.auth.sendPasswordResetEmail(fb.a, email);
    say('If that address has an account, a reset email is on its way.');
  }));
  ui.signOut.addEventListener('click', () => run(async () => {
    write(META, null);
    write(RETURNING, null);
    await fb.auth.signOut(fb.a);
    say('Signed out. Your lists are still on this device.');
  }));

  const ref = () => fb.store.doc(fb.db, 'users', user.uid, 'data', 'spinmatrix');
  const agreed = (base) => {
    write(META, { uid: user.uid, base });
    say('Your lists are saved to your account.');
  };
  async function push(local) {
    await fb.store.setDoc(ref(), { data: local, updated: Date.now() });
    agreed(local);
  }

  function later(ms = 1500) {
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  }

  async function sync() {
    if (!user || pending) return;
    if (running) { again = true; return; }
    running = true;
    const uid = user.uid;
    try {
      const snap = await fb.store.getDoc(ref());
      if (!user || user.uid !== uid) return;
      if (isBusy()) { later(3000); return; }     // never swap lists mid-spin or mid-edit
      let cloud = null;
      if (snap.exists()) {
        try { cloud = stable(JSON.parse(snap.data().data)); } catch { cloud = null; }
      }
      const local = stable(getData());           // read after the wait: it may have changed
      const meta = read(META);
      const base = meta && meta.uid === uid ? meta.base : null;

      if (cloud === null) await push(local);
      else if (cloud === local) agreed(local);
      else if (local === base || (base === null && isStarter())) { applyData(JSON.parse(cloud)); agreed(stable(getData())); }
      else if (cloud === base) await push(local);
      else {
        pending = cloud;
        ui.choose.hidden = false;
        say('');
        onUser(true, true);
      }
    } catch (err) {
      if (err.code === 'permission-denied') say('Firebase refused to save. Check the Firestore rules.');
      else if (err.code === 'not-found' || err.code === 'failed-precondition') say('The Firestore database hasn’t been created yet.');
      else say('Couldn’t reach your account. Your lists are safe on this device and will sync later.');
    } finally {
      running = false;
      if (again) { again = false; later(); }
    }
  }

  function chosen() {
    pending = null;
    ui.choose.hidden = true;
    onUser(true);
  }
  ui.useCloud.addEventListener('click', () => {
    if (!pending || isBusy()) return;
    applyData(JSON.parse(pending));
    chosen();
    agreed(stable(getData()));
  });
  ui.useLocal.addEventListener('click', () => {
    if (!pending) return;
    chosen();
    run(() => push(stable(getData())));
  });

  window.addEventListener('online', () => sync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setReady(false);
  if (read(RETURNING)) load();

  return {
    open: load,                                  // the sign-in box opened
    changed: () => {                             // something was saved on this device
      const meta = read(META);
      if (user && (!meta || stable(getData()) !== meta.base)) later();
    }
  };
}
