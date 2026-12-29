# Windocker website

The Next.js App Router exports static HTML under `/windocker/` for [GitHub Pages](https://temidayoxyz.github.io/windocker/). Run the following in this folder with Node 24 and pnpm 10.33.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000/windocker/. For a production check, run `pnpm build`, `pnpm check` and `pnpm test`. The last command validates the generated files in `out/`.

The Pages workflow builds on changes to this site, companion sprites and published releases. GitHub release notes and installer counts are fetched at build time. Downloads use GitHub’s latest release alias directly. The hero is an interactive preview over an original generated wallpaper. Settings images show Windocker only.
