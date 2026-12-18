import Link from "next/link";

/** Publish and the reader's map are one section: what you share, and what readers will see */
export function PublishTabs({ base, at }: { base: string; at: "publish" | "map" }) {
  return (
    <nav className="tabs" aria-label="Publish">
      <Link href={`${base}publish/`} aria-current={at === "publish" ? "page" : undefined}>Publish</Link>
      <Link href={`${base}map/`} aria-current={at === "map" ? "page" : undefined}>The reader’s map</Link>
    </nav>
  );
}
