import { site } from "@/data/site";

export const navigation = [
  { label: "Dock", href: "/windocker/#dock" },
  { label: "Features", href: "/windocker/features" },
  { label: "Compare", href: "/windocker/compare" },
  { label: "Settings", href: "/windocker/#customize" },
  { label: "FAQ", href: "/windocker/#faq" },
  { label: "About", href: "/windocker/about" },
] as const;

export const footerGroups = [
  {
    title: "Product",
    links: [
      { label: "The Dock", href: "/windocker/#dock", external: false },
      { label: "All features", href: "/windocker/features", external: false },
      { label: "Compare docks", href: "/windocker/compare", external: false },
      { label: "Make Windows look like macOS", href: "/windocker/make-windows-11-look-like-mac", external: false },
      { label: "AI usage", href: "/windocker/#ai-usage", external: false },
      { label: "Settings", href: "/windocker/#customize", external: false },
      { label: "FAQ", href: "/windocker/#faq", external: false },
      { label: "Download", href: "/windocker/download", external: false },
    ],
  },
  {
    title: "Source",
    links: [
      { label: "GitHub", href: site.repository, external: true },
      { label: "Releases", href: site.releases, external: true },
      { label: "Issues", href: site.issues, external: true },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "License", href: `${site.repository}/blob/main/LICENSE`, external: true },
      { label: "Changelog", href: "/windocker/changelog", external: false },
      { label: "About", href: "/windocker/about", external: false },
      { label: "Contribute", href: site.issues, external: true },
      { label: "Code signing policy", href: "/windocker/code-signing-policy", external: false },
      { label: "Privacy", href: "/windocker/privacy", external: false },
    ],
  },
] as const;
