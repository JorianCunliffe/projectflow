import { initializeApp } from 'firebase/app';
import { followCatalog } from './hyperflowCatalog';
import { deserializeFromCloud, isLegacyV1Data, mergeWorkspaceSave, type WorkspaceState } from './cloudSyncEngine';
import { applyWorkSnapshot, storageKey, type Ledger, type WorkBatch } from './projectWork';
import { getDatabase, ref as dbRef, set, onValue, get, runTransaction, connectDatabaseEmulator } from 'firebase/database';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { connectAuthEmulator, getAuth, signInWithPopup, GoogleAuthProvider, signInAnonymously, onAuthStateChanged, User, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { Project, AppSettings, ScratchTask, ActivityLog } from '../types';

export const USE_MULTI_TENANT = true;

const CONFIG_STORAGE_KEY = 'projectflow_firebase_config';
const DISCONNECT_FLAG_KEY = 'projectflow_manual_disconnect';
const ACCOUNT_ID = 'default_user';

// User provided configuration
const DEFAULT_CONFIG = {
  apiKey: "AIzaSyDPFo1kN2hV1xK3a6lFeGXgUuUnJEfKGH4",
  authDomain: "projectflow-storage.firebaseapp.com",
  databaseURL: "https://projectflow-storage-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "projectflow-storage",
  storageBucket: "projectflow-storage.firebasestorage.app",
  messagingSenderId: "282501228704",
  appId: "1:282501228704:web:e0dae10ef3f6cd9b8b81c5",
  measurementId: "G-JCVTVXCS8T"
};

let db: any = null;
let storage: any = null;
let auth: any = null;
let currentUser: User | null = null;
let currentOrgId: string | null = null;
let isConfigured = false;

// Bind catalog publishing to the same authenticated organisation as the project view.
window.addEventListener('firebase-auth-changed', () => {
  if (db) followCatalog(db, currentUser, currentOrgId);
});

// specific parsing to handle the user pasting the raw JS object from Firebase console
const parseConfig = (raw: string | null) => {
  if (!raw) return null;
  
  // 1. Try strict JSON parse first (fastest/safest)
  try {
    return JSON.parse(raw);
  } catch (e) {
    // 2. If JSON fails, assume it's a JavaScript Object Literal (e.g. copied from code)
    try {
      // Remove comments (single line // and multi-line /* */)
      // This is crucial because { ... } might contain comments which new Function handles, 
      // but if the braces are commented out, we need to know.
      // Also, finding the first '{' is safer if comments are removed.
      const cleaned = raw.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      
      if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
         return null;
      }
      
      // Extract just the object literal part: { key: "value", ... }
      const objectLiteral = cleaned.substring(firstBrace, lastBrace + 1);
      
      // Use Function constructor to parse the JS object literal.
      // This natively handles:
      // - Trailing commas
      // - Unquoted keys
      // - Single vs Double quotes
      // - Whitespace
      // Note: We use the cleaned string to ensure no malicious code outside the braces runs,
      // though inside the braces code execution is still possible (e.g. { a: (()=>{})() }).
      // Given this is a user-configuration input for their own local app, this is acceptable.
      const fn = new Function('return ' + objectLiteral);
      return fn();
    } catch (e2) {
      console.error("Config parsing failed:", e2);
      return null;
    }
  }
};

try {
  // Check if manually disconnected to prevent auto-reconnect loop
  const isManuallyDisconnected = localStorage.getItem(DISCONNECT_FLAG_KEY) === 'true';

  if (!isManuallyDisconnected) {
    // Check local storage first, otherwise use default
    const saved = localStorage.getItem(CONFIG_STORAGE_KEY);
    const emulator=import.meta.env.DEV && import.meta.env.VITE_PROJECTFLOW_EMULATOR==='1' && ['localhost','127.0.0.1'].includes(location.hostname);
    const config = emulator ? {...DEFAULT_CONFIG, projectId:'demo-projectflow',apiKey:'demo-api-key',
      databaseURL:'https://demo-projectflow-default-rtdb.firebaseio.com',authDomain:'demo-projectflow.firebaseapp.com'}
      : saved ? parseConfig(saved) : DEFAULT_CONFIG;
    
    if (config && config.databaseURL) {
      const app = initializeApp(config);
      db = getDatabase(app);
      storage = getStorage(app);
      auth = getAuth(app);
      if(emulator) {connectDatabaseEmulator(db,'127.0.0.1',9900);connectAuthEmulator(auth,'http://127.0.0.1:9901',{disableWarnings:true});}
      isConfigured = true;

      if (USE_MULTI_TENANT) {
        onAuthStateChanged(auth, async (user) => {
          if (user && user.isAnonymous) {
            console.warn("Security policy: Anonymous access is strictly prohibited. Signing out.");
            await auth.signOut();
            currentUser = null;
            currentOrgId = null;
            window.dispatchEvent(new Event('firebase-auth-changed'));
            return;
          }
          currentUser = user;
          if (user) {
            const userRef = dbRef(db, `users/${user.uid}`);
            const userSnap = await get(userRef);
            if (userSnap.exists()) {
               currentOrgId = userSnap.val().orgId;
            } else {
               currentOrgId = null; // Needs to create/join org
            }
            window.dispatchEvent(new Event('firebase-auth-changed'));
          } else {
            currentOrgId = null;
            window.dispatchEvent(new Event('firebase-auth-changed'));
          }
        });
      }
    }
  }
} catch (e) {
  console.error("Firebase Initialization Error:", e);
}

type WorkspaceData = { projects: Project[], settings: AppSettings, scratchTasks?: ScratchTask[], activityLogs?: ActivityLog[] };

async function commitOrganisation(organisation:string, update:(current:any)=>any, backUpLegacy = false) {
  if (!currentUser || currentOrgId!==organisation) throw Error('ProjectFlow organisation changed.');
  const target=dbRef(db,'projects/'+organisation);
  const snapshot = await get(target);
  if (backUpLegacy && isLegacyV1Data(snapshot.val())) await migrationBackup(organisation, snapshot.val());
  let unchanged=false;
  const commit = await runTransaction(target, raw => {
    unchanged=false;
    if (currentOrgId!==organisation) return;
    const current = raw || {};
    const next = update(current);
    if (next===current) {unchanged=true;return;}
    return JSON.parse(JSON.stringify({...next,writeRevision:(current.writeRevision || 0)+1,lastUpdated:Math.max(Date.now(),(current.lastUpdated || 0)+1)}));
  },{applyLocally:false});
  if (!commit.committed && !unchanged) throw Error('The organisation changed. Reload the project.');
  return commit.snapshot.val();
}

interface MigrationBackup {
  organisation: string;
  backedUpAt: number;
  data: unknown;
}

// Store the first pre-migration snapshot away from the small localStorage cache.
async function migrationBackup(organisation: string, candidate?: unknown): Promise<MigrationBackup | null> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('projectflow-recovery', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('organisations');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<MigrationBackup | null>((resolve, reject) => {
      const tx = database.transaction('organisations', candidate === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('organisations');
      const read = store.get(organisation);
      let backup: MigrationBackup | null = null;
      read.onsuccess = () => {
        backup = read.result || null;
        if (!backup && candidate !== undefined) {
          backup = { organisation, backedUpAt: Date.now(), data: candidate };
          store.add(backup, organisation);
        }
      };
      tx.oncomplete = () => resolve(backup);
      tx.onabort = () => reject(tx.error || Error('Could not store the pre-migration backup.'));
    });
  } finally { database.close(); }
}

export const firebaseService = {
  getPreMigrationBackup: () => currentOrgId ? migrationBackup(currentOrgId) : Promise.resolve(null),
  workConnections: async (org:string) => {
    if (org !== currentOrgId || !currentUser) return {};
    return (await get(dbRef(db,'projectWorkConnections/'+org))).val() || {};
  },
  connectWork: async (org:string,pid:string,token:string) => {
    if (org !== currentOrgId || !currentUser) throw Error('Sign in to the project organisation.');
    await set(dbRef(db,'projectWorkConnections/'+org+'/'+storageKey(pid)),{project:pid,token,enabled:false});
  },
  enableWork: async (org:string,pid:string) => {
    if (org !== currentOrgId || !currentUser) throw Error('Organisation changed.');
    await set(dbRef(db,'projectWorkConnections/'+org+'/'+storageKey(pid)+'/enabled'),true);
  },
  commitWork: async (batch:WorkBatch, expected:string | null, choices:Record<string,string>={}) => {
    let receipts:Record<string,string> = {};
    const now=Date.now();
    await commitOrganisation(batch.organisation,current=>{
      const result=applyWorkSnapshot(current,batch,expected,choices,now);
      receipts=result.receipts;
      return result.snapshot;
    });
    return receipts;
  },
  acknowledgeWork: async (org:string,pid:string,version:string) => {
    if (!currentUser || currentOrgId!==org) throw Error('Organisation changed.');
    await commitOrganisation(org,current=>{
      const id=storageKey(pid), entry=current.correspondence?.[id];
      if(entry?.version!==version || (entry.acknowledged && entry.receiptSchema===2)) return current;
      return {...current,correspondence:{...current.correspondence,[id]:{...entry,acknowledged:true,receiptSchema:2}}};
    });
  },
  ledger: async (org:string,pid:string):Promise<Ledger> => {
    if(!currentUser || currentOrgId!==org) throw Error('Organisation changed.');
    return (await get(dbRef(db,'projects/'+org+'/correspondence/'+storageKey(pid)))).val() || {};
  },
  isConfigured: () => isConfigured,

  configure: (configString: string) => {
    const config = parseConfig(configString);
    if (config && config.databaseURL) {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
      localStorage.removeItem(DISCONNECT_FLAG_KEY); // Clear manual disconnect flag
      window.location.reload();
      return true;
    }
    return false;
  },

  disconnect: () => {
    localStorage.removeItem(CONFIG_STORAGE_KEY);
    localStorage.setItem(DISCONNECT_FLAG_KEY, 'true'); // Set manual disconnect flag
    window.location.reload();
  },

  loginWithGoogle: async () => {
    if (!auth) return null;
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      console.log("Logged in as:", result.user.email);
      return result.user;
    } catch (e: any) {
      console.error("Login failed:", e);
      if (e.code === 'auth/unauthorized-domain') {
        throw new Error("This domain is not authorized in Firebase. Please add this domain to Authorized Domains in Firebase Console > Authentication > Settings.");
      }
      throw e;
    }
  },

  loginWithEmail: async (email: string, pass: string) => {
    if (!auth) return null;
    try {
      const result = await signInWithEmailAndPassword(auth, email, pass);
      return result.user;
    } catch (e: any) {
      console.error("Email login failed", e);
      throw e;
    }
  },

  signupWithEmail: async (email: string, pass: string) => {
    if (!auth) return null;
    try {
      const result = await createUserWithEmailAndPassword(auth, email, pass);
      return result.user;
    } catch (e: any) {
      console.error("Email signup failed", e);
      throw e;
    }
  },

  logout: async () => {
    if (!auth) return;
    try {
      await auth.signOut();
    } catch (e) {
      console.error("Logout failed:", e);
    }
  },

  getCurrentUser: () => currentUser,
  getCurrentOrgId: () => currentOrgId,

  createOrganization: async (orgName: string) => {
    if (!currentUser || !db || currentUser.isAnonymous) {
      throw new Error("You must be signed in with a verified account to create an organization.");
    }
    try {
      const secureId = typeof crypto !== 'undefined' && crypto.randomUUID 
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
      const newOrgId = `org_${secureId}`;

      const userRef = dbRef(db, `users/${currentUser.uid}`);
      await set(userRef, {
        email: currentUser.email,
        orgId: newOrgId,
        role: "admin"
      });
      await set(dbRef(db, `organizations/${newOrgId}`), {
        name: orgName,
        createdAt: Date.now(),
        createdBy: currentUser.uid
      });
      currentOrgId = newOrgId;
      window.dispatchEvent(new Event('firebase-auth-changed'));
      return true;
    } catch (e) {
      console.error("Failed to create org", e);
      return false;
    }
  },

  createInviteResultUrl: async (emailToInvite: string) => {
    if (!currentUser || !currentOrgId || !db || currentUser.isAnonymous) return null;
    try {
      const token = `token_${crypto.randomUUID()}`;
      await set(dbRef(db, `invites/${token}`), {
        orgId: currentOrgId,
        invitedBy: currentUser.uid,
        email: emailToInvite,
        createdAt: Date.now()
      });
      // Return a full URL that points to our domain with ?token=
      const url = new URL(window.location.href);
      url.searchParams.set('token', token);
      return url.toString();
    } catch (e) {
      console.error("Failed to create invite", e);
      return null;
    }
  },

  consumeInviteToken: async (token: string) => {
    if (!currentUser || !db || currentUser.isAnonymous) {
      throw new Error("You must be signed in with a valid account to accept an invitation.");
    }
    try {
      const cleanToken = token.trim();
      const inviteRef = dbRef(db, `invites/${cleanToken}`);
      const snap = await get(inviteRef);
      if (snap.exists()) {
         const { orgId, email } = snap.val();
         // Verify invite recipient if specified
         if (email && currentUser.email && email.trim().toLowerCase() !== currentUser.email.trim().toLowerCase()) {
           throw new Error(`This invitation was issued for ${email}. You are currently signed in as ${currentUser.email}.`);
         }

         // Update user record with the authorized orgId
         const userRef = dbRef(db, `users/${currentUser.uid}`);
         await set(userRef, {
           email: currentUser.email,
           orgId: orgId,
           inviteToken: cleanToken,
           role: "member"
         });
         currentOrgId = orgId;
         
         // Delete the invite token after consumption
         try {
           await set(inviteRef, null);
         } catch(e) {
           console.warn("Could not delete invite token after consumption", e);
         }

         window.dispatchEvent(new Event('firebase-auth-changed'));
         return true;
      }
      throw new Error("Invitation token is invalid or has already been used.");
    } catch (e) {
       console.error("Failed to consume invite token", e);
       throw e;
    }
  },

  subscribe: (
    callback: (data: { projects: Project[], settings: AppSettings, scratchTasks?: ScratchTask[], activityLogs?: ActivityLog[], lastUpdated?: number } | null) => void,
    onError?: (error: Error) => void
  ) => {
    if (!db) return () => {};

    if (USE_MULTI_TENANT) {
      if (!currentUser || !currentOrgId) {
        callback(null);
        return () => {};
      }
      const dataRef = dbRef(db, `projects/${currentOrgId}`);
      return onValue(dataRef, 
        (snapshot) => {
          const data = snapshot.val();
          // Map backend multi-tenant format if necessary, or just return them
          // Here we assume mapping is needed or they're stored directly as the legacy structure inside `projects/${orgId}`
          // To make it easy, assume `projects/${orgId}` contains the same structure as legacy `projectflow_v1`
          callback(data ? { ...data, ...deserializeFromCloud(data) } as WorkspaceData : null);
        },
        (error) => {
          if (onError) onError(error);
        }
      );

    } else {
      const legacyDataRef = dbRef(db, 'projectflow_v1');
      const accountDataRef = dbRef(db, `accounts/${ACCOUNT_ID}/projectflow_v1`);

      // Run migration check without blocking the return of the unsubscribe function
      (async () => {
        try {
          const snap = await get(accountDataRef);
          if (!snap.exists()) {
            const legacySnap = await get(legacyDataRef);
            if (legacySnap.exists()) {
              await set(accountDataRef, legacySnap.val());
            }
          }
        } catch (e) {
          console.warn("Migration check failed", e);
        }
      })();

      return onValue(accountDataRef, 
        (snapshot) => {
          const data = snapshot.val();
          callback(data);
        },
        (error) => {
          if (onError) onError(error);
        }
      );
    }
  },

  save: async (data: WorkspaceData, baseline:WorkspaceData, organisation:string | null) => {
    if (!db) return;
    const cleanData = JSON.parse(JSON.stringify({
      projects: data.projects || [],
      settings: data.settings,
      scratchTasks: data.scratchTasks || [],
      activityLogs: data.activityLogs || [],
      lastUpdated: Date.now()
    }));

    if (USE_MULTI_TENANT) {
       if (!organisation) throw Error('Sign in to save project changes.');
       const saved = await commitOrganisation(organisation,
         current => mergeWorkspaceSave(current, baseline as WorkspaceState, data as WorkspaceState), true);
       return saved ? deserializeFromCloud(saved) : null;
    } else {
       const dataRef = dbRef(db, `accounts/${ACCOUNT_ID}/projectflow_v1`);
       await set(dataRef, cleanData);
    }
  },

  uploadRecording: async (file: Blob, subtaskId: string): Promise<string | null> => {
    if (!storage) {
      console.warn("Storage not initialized.");
      return null;
    }
    const ext = file.type.includes('video') ? 'webm' : (file.type.includes('audio') ? 'webm' : 'bin');
    const timestamp = Date.now();
    let fileRef;
    if (USE_MULTI_TENANT) {
      if (!currentUser || !currentOrgId) return null;
      fileRef = storageRef(storage, `organizations/${currentOrgId}/recordings/${subtaskId}_${timestamp}.${ext}`);
    } else {
      fileRef = storageRef(storage, `accounts/${ACCOUNT_ID}/recordings/${subtaskId}_${timestamp}.${ext}`);
    }
    await uploadBytes(fileRef, file);
    return await getDownloadURL(fileRef);
  }
};