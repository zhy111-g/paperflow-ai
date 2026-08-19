import type { ActivityRecord, PaperRecord, SavedComparison, WorkspaceBackup } from "./types";

const DATABASE_NAME = "paperflow-ai-workspace";
const DATABASE_VERSION = 1;
const PAPER_STORE = "papers";
const ACTIVITY_STORE = "activities";
const SETTING_STORE = "settings";
const COMPARISON_KEY = "saved-comparison";

let databasePromise: Promise<IDBDatabase> | null = null;

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("本地数据库操作失败"));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("本地数据库写入失败"));
    transaction.onabort = () => reject(transaction.error ?? new Error("本地数据库写入已中止"));
  });
}

function openDatabase() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(PAPER_STORE)) database.createObjectStore(PAPER_STORE, { keyPath: "id" });
        if (!database.objectStoreNames.contains(ACTIVITY_STORE)) database.createObjectStore(ACTIVITY_STORE, { keyPath: "id" });
        if (!database.objectStoreNames.contains(SETTING_STORE)) database.createObjectStore(SETTING_STORE, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("无法打开浏览器本地数据库"));
    });
  }
  return databasePromise;
}

export async function loadPapers() {
  const database = await openDatabase();
  const values = await requestResult(database.transaction(PAPER_STORE, "readonly").objectStore(PAPER_STORE).getAll()) as PaperRecord[];
  return values.sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function savePaper(paper: PaperRecord) {
  const database = await openDatabase();
  const transaction = database.transaction(PAPER_STORE, "readwrite");
  transaction.objectStore(PAPER_STORE).put(paper);
  await transactionDone(transaction);
}

export async function savePapers(papers: PaperRecord[]) {
  const database = await openDatabase();
  const transaction = database.transaction(PAPER_STORE, "readwrite");
  const store = transaction.objectStore(PAPER_STORE);
  papers.forEach((paper) => store.put(paper));
  await transactionDone(transaction);
}

export async function removePaperRecord(id: string) {
  const database = await openDatabase();
  const transaction = database.transaction(PAPER_STORE, "readwrite");
  transaction.objectStore(PAPER_STORE).delete(id);
  await transactionDone(transaction);
}

export async function loadActivities(limit = 100) {
  const database = await openDatabase();
  const values = await requestResult(database.transaction(ACTIVITY_STORE, "readonly").objectStore(ACTIVITY_STORE).getAll()) as ActivityRecord[];
  return values.sort((left, right) => right.createdAt - left.createdAt).slice(0, limit);
}

export async function saveActivity(activity: ActivityRecord) {
  const database = await openDatabase();
  const transaction = database.transaction(ACTIVITY_STORE, "readwrite");
  transaction.objectStore(ACTIVITY_STORE).put(activity);
  await transactionDone(transaction);
}

export async function saveComparison(comparison: SavedComparison | null) {
  const database = await openDatabase();
  const transaction = database.transaction(SETTING_STORE, "readwrite");
  const store = transaction.objectStore(SETTING_STORE);
  if (comparison) store.put({ key: COMPARISON_KEY, value: comparison });
  else store.delete(COMPARISON_KEY);
  await transactionDone(transaction);
}

export async function loadComparison() {
  const database = await openDatabase();
  const item = await requestResult(database.transaction(SETTING_STORE, "readonly").objectStore(SETTING_STORE).get(COMPARISON_KEY)) as { key: string; value: SavedComparison } | undefined;
  return item?.value ?? null;
}

export async function clearWorkspaceStorage() {
  const database = await openDatabase();
  const transaction = database.transaction([PAPER_STORE, ACTIVITY_STORE, SETTING_STORE], "readwrite");
  transaction.objectStore(PAPER_STORE).clear();
  transaction.objectStore(ACTIVITY_STORE).clear();
  transaction.objectStore(SETTING_STORE).clear();
  await transactionDone(transaction);
}

export async function createWorkspaceBackup(): Promise<WorkspaceBackup> {
  const [papers, activities, comparison] = await Promise.all([loadPapers(), loadActivities(10_000), loadComparison()]);
  return { schemaVersion: 1, exportedAt: Date.now(), papers, activities, comparison };
}

export async function restoreWorkspaceBackup(backup: WorkspaceBackup) {
  if (backup.schemaVersion !== 1 || !Array.isArray(backup.papers) || !Array.isArray(backup.activities)) {
    throw new Error("备份文件格式不受支持");
  }
  const database = await openDatabase();
  const transaction = database.transaction([PAPER_STORE, ACTIVITY_STORE, SETTING_STORE], "readwrite");
  const paperStore = transaction.objectStore(PAPER_STORE);
  const activityStore = transaction.objectStore(ACTIVITY_STORE);
  const settingStore = transaction.objectStore(SETTING_STORE);
  paperStore.clear();
  activityStore.clear();
  settingStore.clear();
  backup.papers.forEach((paper) => paperStore.put(paper));
  backup.activities.forEach((activity) => activityStore.put(activity));
  if (backup.comparison) settingStore.put({ key: COMPARISON_KEY, value: backup.comparison });
  await transactionDone(transaction);
}

export async function estimateStorage() {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0 };
  const estimate = await navigator.storage.estimate();
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
}
