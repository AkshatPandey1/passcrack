// Holds a generated phrase in memory while the page moves to the checker.
// It never goes in the URL, storage, analytics or the clipboard, and a reload drops it.
let pending = "";
export const hand = (value: string) => {
  pending = value;
};
export const take = () => {
  const value = pending;
  pending = "";
  return value;
};
