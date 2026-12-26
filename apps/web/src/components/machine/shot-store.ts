/**
 * The picture of one machine from its front corner, kept in this browser so a page shows it at once. `updatedAt` is the
 * module's when it was last checked, and `stamp` says what it was taken of: its 3D file, how it stands and its look.
 */
export type KeptShot = { stamp: string; updatedAt: string; picture: Blob };

const [NAME, STORE] = ["kinemate-machines", "shots"];
/** The most machines kept: Home lists 100 workspaces with up to four machines each. Past it, the one not looked at for longest goes. */
const MOST = 400;

let opened: Promise<IDBDatabase> | undefined;
const open = () =>
  (opened ??= new Promise((resolve, reject) => {
    const asked = indexedDB.open(NAME, 3);
    asked.onupgradeneeded = () => {
      // The first version kept 31 pictures of each machine, and the second had them in another shape.
      if (asked.result.objectStoreNames.contains(STORE)) asked.result.deleteObjectStore(STORE);
      asked.result.createObjectStore(STORE).createIndex("usedAt", "usedAt");
    };
    asked.onsuccess = () => {
      // A newer Kinemate in another tab may change the store.
      asked.result.onversionchange = () => asked.result.close();
      resolve(asked.result);
    };
    asked.onerror = () => reject(asked.error);
    // An older Kinemate in another tab holds it. Pictures are then taken, but not kept.
    asked.onblocked = () => reject(new Error("The store of the pictures is in use."));
  }));

const answer = <T>(asked: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });

const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);

/** The picture kept under `key`, or undefined, also where the browser keeps nothing, such as in a private window. */
export async function keptShot(key: string): Promise<KeptShot | undefined> {
  try {
    return await answer((await store("readonly")).get(key) as IDBRequest<KeptShot | undefined>);
  } catch {
    return undefined;
  }
}

/** Keeps `shot` under `key`. A browser that keeps nothing takes them again next time. */
export async function keepShot(key: string, shot: KeptShot): Promise<void> {
  try {
    const all = await store("readwrite");
    await answer(all.put({ ...shot, usedAt: Date.now() }, key));
    const over = (await answer(all.count())) - MOST;
    if (over > 0) for (const old of await answer(all.index("usedAt").getAllKeys(null, over))) all.delete(old);
  } catch {
    // Nothing kept: the picture still shows until the page goes.
  }
}
