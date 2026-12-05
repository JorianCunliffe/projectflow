import { Database, get, onValue, ref, set } from 'firebase/database';
import { User } from 'firebase/auth';

const classifier = import.meta.env.DEV && import.meta.env.VITE_HYPERFLOW_ORIGIN || 'https://hyperflow6.vercel.app';
const pairing = /^#hyperflow-catalog=([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1];
let stop = () => {};

export function followCatalog(db: Database, user: User | null, organisation: string | null) {
  stop();
  if (!user || user.isAnonymous || !organisation) return;
  const source = ref(db, 'projects/' + organisation).toString();
  const binding = ref(db, 'organizations/' + organisation + '/hyperflowCatalogKey');
  let closed = false;
  let busy = false;
  let again = false;
  let key = '';
  let revisionSent = 0;
  let tryingPair = false;

  // Read committed cloud state. Local optimistic Firebase events can fire before a rejected save.
  async function read(field: string) {
    const url = new URL(source);
    url.pathname += '/' + field + '.json';
    if(import.meta.env.DEV && import.meta.env.VITE_PROJECTFLOW_EMULATOR==='1') url.searchParams.set('ns','demo-projectflow-default-rtdb');
    url.searchParams.set('auth', await user!.getIdToken());
    const response = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
    if (!response.ok) throw new Error('ProjectFlow could not read its saved project directory.');
    return response.json();
  }

  async function sync() {
    if (closed || !key) return;
    if (busy) { again = true; return; }
    busy = true;
    const credential = key;
    try {
      const stamp = await read('lastUpdated');
      const revision = stamp ?? 1; // A newly created empty organisation has no project snapshot yet.
      if (revision === revisionSent) return;
      const list = await read('projects');
      if (await read('lastUpdated') !== stamp) { again = true; return; }
      // Firebase omits empty arrays and may return a sparse numeric-keyed object.
      if (stamp === null && list !== null) throw new Error('Save the project directory in ProjectFlow before connecting it.');
      const rows = list === null ? [] : Object.values(list);
      const projects = rows.filter(row => row !== null).map((p: any) => ({
        id: p.id, name: p.name, archived: p.isArchived === true
      }));
      if (closed || key !== credential) return;
      const response = await fetch(classifier + '/matching/projectflow/catalog', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: {'Authorization': 'Bearer ' + credential, 'Content-Type': 'application/json'},
        body: JSON.stringify({organisation, revision, projects})
      });
      if (!response.ok) throw new Error('HyperFlow could not accept the catalog. Reconnect from the classifier if the link has expired.');
      if (closed || key !== credential) return;
      if (tryingPair && credential === pairing) {
        const receipt = await response.json();
        if (typeof receipt.publisher !== 'string') throw new Error('Start a new connection from HyperFlow.');
        await set(binding, receipt.publisher);
        tryingPair = false;
        location.replace(classifier + '/classifier');
      }
      revisionSent = revision;
    } catch (err) {
      if (tryingPair && !closed) {
        tryingPair = false;
        window.alert(err instanceof Error ? err.message : 'Could not connect the classifier.');
      }
    } finally {
      busy = false;
      if (again && !closed) { again = false; void sync(); }
    }
  }

  const offKey = onValue(binding, snap => {
    if (tryingPair || closed) return;
    key = typeof snap.val() === 'string' ? snap.val() : '';
    revisionSent = 0;
    void sync();
  });
  const offRevision = onValue(ref(db, 'projects/' + organisation + '/lastUpdated'), () => void sync());
  const retry = window.setInterval(() => void sync(), 60000);
  stop = () => { closed = true; offKey(); offRevision(); window.clearInterval(retry); };
  if (pairing) {
    void get(ref(db, 'organizations/' + organisation + '/name')).then(snap => {
      if (closed || !window.confirm('Connect ' + (snap.val() || organisation) +
          ' to the HyperFlow classifier? This shares project names, IDs and archive status.')) return;
      tryingPair = true;
      key = pairing;
      revisionSent = 0;
      void sync();
    }).catch(() => { if (!closed) window.alert('Could not read this ProjectFlow organisation.'); });
  }
}
