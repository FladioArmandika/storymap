// How relationships and characters are drawn, as in the reader's viewer (web/app.js).
import type { Character, Role } from "@/lib/types";

export interface RelGroup {
  key: string;
  label: string;
  color: string;
  types: string[];
  dashed?: boolean;
}

/** the colour groups of the viewer; the classics also use engaged, married, suitor, mentor and prey */
export const REL_GROUPS: RelGroup[] = [
  { key: "love", label: "love", color: "#e7a1b0", types: ["love", "engaged", "married", "suitor"] },
  { key: "family", label: "family", color: "#d4a55a", types: ["family"] },
  { key: "bond", label: "friends & allies", color: "#8a7f70", types: ["friend", "ally", "colleague", "mentor"] },
  { key: "threat", label: "enemies & rivals", color: "#c8323c", types: ["enemy", "rival", "prey"] },
  { key: "servant", label: "servant", color: "#8d6bc0", types: ["servant"], dashed: true },
];

export const relGroup = (type: string): RelGroup => REL_GROUPS.find((g) => g.types.includes(type)) || REL_GROUPS[2];

export const MINOR_COLOR = "#887d70";

export const ROLE_RADIUS: Record<Role, number> = { protagonist: 11, antagonist: 10, main: 8.5, supporting: 6.5, minor: 4.5 };

export const colorOf = (c: Character | undefined) => c?.color || MINOR_COLOR;
export const isMajor = (c: Character | undefined) => !!c && (c.role === "protagonist" || c.role === "antagonist" || c.role === "main");
