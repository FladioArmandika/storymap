import Link from "next/link";

export default function Home() {
  return (
    <main className="page" style={{ padding: 48 }}>
      <h1>Storymap</h1>
      <p><Link href="/studio/">Open the studio</Link> · <Link href="/classics/">The classics</Link></p>
    </main>
  );
}
