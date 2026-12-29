export const metadata = {
  title: "Page not found - Windocker",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/404/" },
};
export default async function Page() {
  return (
    <div className="docs">
      <main id="main" className="flex min-h-screen items-center">
        <div className="prose">
          <p className="font-mono text-[11px] tracking-[0.08em] text-mute uppercase">404</p>
          <h1 className="mt-3 text-[clamp(2rem,5vw,3.5rem)]">This page left the dock.</h1>
          <p className="mx-auto mt-4 max-w-md text-mute">
            The link is broken or the page moved. Everything about Windocker is on the home page.
          </p>
          <div className="mt-8 flex justify-center">
            <a className="wd-btn wd-btn--primary" href="/windocker/">
              Back to Windocker
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
