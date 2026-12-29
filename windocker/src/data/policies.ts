import { site } from "@/data/site";

export const signingCredit = "Version 3.0.0 has a signed updater and GitHub attestation. The Windows installer has no publisher certificate.";

// SignPath roles are granted to project maintainers; the account below owns
// the Windocker repository. Adjust if the SignPath project names others.
export const signingTeam = {
  committers: [{ name: "temidayoxyz", href: "https://github.com/temidayoxyz" }],
  reviewers: [{ name: "temidayoxyz", href: "https://github.com/temidayoxyz" }],
  approvers: [{ name: "temidayoxyz", href: "https://github.com/temidayoxyz" }],
} as const;

export const updateManifest = `${site.releases}/latest/download/latest.json`;
