import { openDB, type DBSchema } from 'idb';
import type { El } from './elements';

/** Nothing is written here unless the person ticks a box. */
export type SavedAsset = { bytes: Uint8Array; type: 'png' | 'jpg'; w: number; h: number };
export type Project = { id: string; name: string; updated: number; bytes: Uint8Array; elements: El[]; assets: Record<string, SavedAsset> };
export type ProjectInfo = Pick<Project, 'id' | 'name' | 'updated'>;
export type SavedSignature = SavedAsset & { id: string; created: number };
interface Schema extends DBSchema {
  projects: { key: string; value: Project };
  info: { key: string; value: ProjectInfo };
  signatures: { key: string; value: SavedSignature };
}
const NAME = 'pdf-editor';
const open = () => openDB<Schema>(NAME, 1, {
  upgrade(d) { d.createObjectStore('projects', { keyPath: 'id' }); d.createObjectStore('info', { keyPath: 'id' }); d.createObjectStore('signatures', { keyPath: 'id' }); },
});
let conn: ReturnType<typeof open> | null = null;
const db = () => (conn ??= open());
/** Looking must not create a database for someone who has never saved anything. */
const exists = async () => { try { return !indexedDB.databases || (await indexedDB.databases()).some((d) => d.name === NAME); } catch { return false; } };

export const listProjects = async () => ((await exists()) ? (await (await db()).getAll('info')).sort((a, b) => b.updated - a.updated) : []);
export const getProject = async (id: string) => ((await exists()) ? (await db()).get('projects', id) : undefined);
export async function saveProject(p: Project) {
  const t = (await db()).transaction(['projects', 'info'], 'readwrite');
  await Promise.all([t.objectStore('projects').put(p), t.objectStore('info').put({ id: p.id, name: p.name, updated: p.updated }), t.done]);
}
export async function removeProject(id: string) {
  const t = (await db()).transaction(['projects', 'info'], 'readwrite');
  await Promise.all([t.objectStore('projects').delete(id), t.objectStore('info').delete(id), t.done]);
}
export const listSignatures = async () => ((await exists()) ? (await (await db()).getAll('signatures')).sort((a, b) => b.created - a.created) : []);
export const saveSignature = async (s: SavedSignature) => { await (await db()).put('signatures', s); };
export const removeSignature = async (id: string) => { await (await db()).delete('signatures', id); };
export async function eraseAll() {
  if (!(await exists())) return;
  const t = (await db()).transaction(['projects', 'info', 'signatures'], 'readwrite');
  await Promise.all([t.objectStore('projects').clear(), t.objectStore('info').clear(), t.objectStore('signatures').clear(), t.done]);
}
