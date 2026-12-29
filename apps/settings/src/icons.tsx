export type SectionId = "appearance" | "dock" | "windows" | "menubar" | "island" | "search" | "system";

const symbols: Record<SectionId, string> = {
  appearance: "M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18Zm0 0v18M15 7v10m3-8v6",
  dock: "M3 13v4q0 2 2 2h14q2 0 2-2v-4M5 9h2v3H5zM11 6h2v6h-2zM17 9h2v3h-2z",
  windows: "M7 15H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10q2 0 2 2v2M8 9h13v11H8zM8 12h13",
  menubar: "M3 5h18v14H3zM3 10h18m-4-2.5h1",
  island: "M2 5h4v2q0 4 4 4h4q4 0 4-4V5h4M8 16h8m-6 3h4",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  system: "M3 7h4m5 0h9M3 17h9m5 0h4M7 7a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0Zm5 10a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0Z",
};

export function SectionIcon({ section }: { section: SectionId }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={symbols[section]} />
    </svg>
  );
}
