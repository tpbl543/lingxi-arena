export const pref = <T extends string | number>(k: string, d: T): string | T => {
  try {
    return localStorage.getItem((import.meta.env.MODE === 'dispatch' ? 'lx.dispatch.' : 'lx.') + k) ?? d;
  } catch {
    return d;
  }
};
export const save = (k: string, v: string | number | boolean) => {
  try {
    localStorage.setItem((import.meta.env.MODE === 'dispatch' ? 'lx.dispatch.' : 'lx.') + k, String(v));
  } catch {}
};
