import type { AppFile } from './files';
/** Files travelling from the home page (or a finished job) to the next tool. Memory only. */
let waiting: AppFile[] = [];
export const giveFiles = (f: AppFile[]) => { waiting = f; };
export const peekFiles = () => waiting;
export const clearFiles = () => { waiting = []; };
