"use client";
// Claude reads one chapter and proposes additions to the bible, for the writer to accept or reject.
// (The full version arrives with src/lib/ai.ts.)
export function AnalyseChapter({ chapterId }: { chapterId: string }) {
  return <div className="notice" data-chapter={chapterId}>Claude can read this chapter and suggest characters, places, events and relationships for the bible.</div>;
}
