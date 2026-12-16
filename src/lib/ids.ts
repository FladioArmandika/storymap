import { customAlphabet } from "nanoid";

/** short ids for everything in a project: readable in exported JSON, unique enough within one book */
export const newId = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 10);

/** a readable id from a name, for characters and places ("Mrs. Bennet" -> "mrs-bennet"), made unique among `taken` */
export function slugId(name: string, taken: Iterable<string>): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || newId();
  const used = new Set(taken);
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  return id;
}
