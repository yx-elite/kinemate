/**
 * The pictures of one machine, kept in this browser so a page shows it at once: the machine from
 * many sides in a row, the one from the front corner in the middle. `whole` is false while only that one is there and
 * the others are still to come. `updatedAt` is the module's when they were last checked, and `stamp` says what they were
 * taken of: its 3D file, how it stands and its look.
 */
export type KeptShots = { stamp: string; updatedAt: string; frames: Blob[]; whole: boolean };

const [NAME, STORE] = ["kinemate-machines", "shots"];
/** The most machines kept: Home lists 100 workspaces with up to four machines each. Past it, the one not looked at for longest goes. */
const MOST = 400;

let opened: Promise<IDBDatabase> | undefined;
const open = () =>
  (opened ??= new Promise((resolve, reject) => {
    const asked = indexedDB.open(NAME, 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE).createIndex("usedAt", "usedAt");
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  }));

const answer = <T>(asked: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });

const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);

/** The pictures kept under `key`, or undefined, also where the browser keeps nothing, such as in a private window. */
export async function keptShots(key: string): Promise<KeptShots | undefined> {
  try {
    return await answer((await store("readonly")).get(key) as IDBRequest<KeptShots | undefined>);
  } catch {
    return undefined;
  }
}

/** Keeps `shots` under `key`. A browser that keeps nothing takes them again next time. */
export async function keepShots(key: string, shots: KeptShots): Promise<void> {
  try {
    const all = await store("readwrite");
    await answer(all.put({ ...shots, usedAt: Date.now() }, key));
    const over = (await answer(all.count())) - MOST;
    if (over > 0) for (const old of await answer(all.index("usedAt").getAllKeys(null, over))) all.delete(old);
  } catch {
    // Nothing kept: the pictures still show until the page goes.
  }
}
