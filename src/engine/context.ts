export type Ctx = { progress: (done: number, total: number, label?: string) => void };
export const silent: Ctx = { progress: () => {} };
/** Give the event loop a turn so a cancel message can land between pages. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));
