import { site } from "@/data/site";
import Notch from "@/components/Notch";
import Dock from "@/components/landing/Dock";
import Icon from "@/components/landing/Icon";
import Studio from "@/components/landing/Studio";
import Anatomy from "@/components/landing/Anatomy";
import Beyond from "@/components/landing/Beyond";
import Companions from "@/components/landing/Companions";
import Faq from "@/components/landing/Faq";
import Genie from "@/components/landing/Genie";
import Demo from "@/components/Demo";
import settings from "@/assets/tide/settings.png";
import island from "@/assets/tide/island-settings.png";
export const metadata = { alternates: { canonical: site.url } };
export default function Home() {
  return (
    <main id="main">
      <section className="vista">
        <div className="sky" />
        <a className="edition" href="/windocker/changelog/">
          <i /> Windocker {site.version} <span>What's new ↗</span>
        </a>
        <h1>
          Your Windows desktop,
          <br />
          <em>within reach.</em>
        </h1>
        <p>
          Pin your apps to a glass dock, find files in seconds,
          <br /> and control music from the notch.
        </p>
        <div className="launch">
          <a className="primary" href={site.download}>
            <Icon name="windows" size={19} />
            Download for Windows
          </a>
          <a className="ghost" href={site.repository}>
            <Icon name="github" size={20} />
            GitHub
          </a>
        </div>
        <small>Free and open source &nbsp;·&nbsp; Windows 10 &amp; 11 &nbsp;·&nbsp; x64</small>
        <div className="dock-stage">
          <Dock tips magnify />
        </div>
      </section>
      <section className="gallery" id="notch">
        <h2>
          The dock and the <em>notch.</em>
        </h2>
        <Notch />
        <div>
          {[
            [settings, "Dock", "Choose an edge, icon size and spacing."],
            [island, "Island", "Keep playback controls in the menu bar."],
          ].map(
            ([pic, name, text]) =>
              typeof pic !== "string" && (
                <a key={String(name)} href={pic.src}>
                  <h3>{String(name)} ↗</h3>
                  <p>{String(text)}</p>
                  <img
                    loading="lazy"
                    src={pic.src}
                    width={pic.width}
                    height={pic.height}
                    alt={name + " settings in Windocker 3"}
                  />
                </a>
              ),
          )}
        </div>
      </section>
      <Companions />
      <Anatomy />
      <Genie />
      <Beyond />
      <Studio />
      <Faq />
      <Demo />
    </main>
  );
}
