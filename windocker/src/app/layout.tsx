import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "@fontsource-variable/geist-mono/index.css";
import "@/styles/landing.css";
import "@/styles/site.css";
import Brand from "@/components/Brand";
import Theme from "@/components/Theme";
import LandingFooter from "@/components/landing/LandingFooter";
import { site } from "@/data/site";
export const metadata = {
  metadataBase: new URL(site.url),
  title: "Windocker — A glass dock for Windows",
  description: site.description,
  icons: { icon: "/windocker/favicon.ico" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{const t=localStorage.getItem('windocker-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch{}",
          }}
        />
      </head>
      <body id="top">
        <div className="wd-landing">
          <a className="skip" href="#main">
            Skip to content
          </a>
          <header className="mast">
            <Brand />
            <nav aria-label="Main">
              <a href="/windocker/#dock">Dock</a>
              <a href="/windocker/#notch">Notch</a>
              <a href="/windocker/#companions">Pets</a>
              <a href="/windocker/changelog/">Releases</a>
              <a href="/windocker/#customize">Customize</a>
              <a href="/windocker/#faq">FAQ</a>
            </nav>
            <div>
              <Theme />
              <a className="get" href={site.download}>
                Download <span aria-hidden>↓</span>
              </a>
            </div>
          </header>
          {children}
          <LandingFooter />
        </div>
      </body>
    </html>
  );
}
