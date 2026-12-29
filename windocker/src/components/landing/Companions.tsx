import "@/styles/Companions.css";
import crab from "../../../../apps/settings/src/assets/mascots/crab.png";
import cat from "../../../../apps/settings/src/assets/mascots/cat.png";
import fox from "../../../../apps/settings/src/assets/mascots/fox.png";
import capybara from "../../../../apps/settings/src/assets/mascots/capybara.png";
import mochi from "../../../../apps/settings/src/assets/mascots/mochi.png";
import girl from "../../../../apps/settings/src/assets/mascots/girl.png";
import santa from "../../../../apps/settings/src/assets/mascots/santa.png";
export default function Companions() {
  const crew = [
    ["crab", "Pip", "Dives into a double hop"],
    ["cat", "Sprig", "Stops to smile"],
    ["fox", "Kite", "Bounces three times"],
    ["capybara", "Reef", "Takes long naps"],
    ["mochi", "Comet", "Moves fastest"],
    ["girl", "Echo", "Blinks between walks"],
    ["santa", "Beacon", "Dozes by the dock"],
  ];
  const strips: Record<string, ImageMetadata> = { crab, cat, fox, capybara, mochi, girl, santa };
  return (
    <>
      {" "}
      <section className="crew" id="companions" aria-labelledby="crew-title">
        <div className="wd-wrap">
          <h2 className="wd-display" id="crew-title">
            Meet the dock crew.
          </h2>
          <p>
            Choose a desktop pet for walks along the dock, stretch breaks and low-battery reminders.
          </p>
          <ul>
            {crew.map(([key, name, habit]) => (
              <li key={key} tabIndex={0}>
                <span aria-hidden="true">
                  <img loading="lazy" alt="" src={strips[key].src} />
                </span>
                <b>{name}</b>
                <small>{habit}</small>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
