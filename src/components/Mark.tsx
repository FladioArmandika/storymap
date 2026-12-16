/** Storymap's mark: a trail ending at a place */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ color: "var(--blood)", flex: "none" }}>
      <path d="M7 23 Q 13 9 25 10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="25" cy="10" r="3.6" fill="currentColor" />
    </svg>
  );
}
