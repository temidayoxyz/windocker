/** Stable product capabilities shared by the download and feature strips. */
export const figures = {
  companions: { value: "7", unit: "", label: "dock companions" },
  systems: { value: "2", unit: "", label: "Windows versions (10 and 11)" },
  architecture: { value: "64", unit: "bit", label: "Windows installer" },
  admin: { value: "0", unit: "", label: "admin rights needed" },
} as const;

/** The stat strip, in the order the landing shows them. */
export const stats = Object.values(figures);
