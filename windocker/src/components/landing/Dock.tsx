interface Props {
  className?: string;
  light?: boolean;
  tips?: boolean;
  anatomy?: boolean;
  magnify?: boolean;
  /** Label of the item that receives `data-genie-target` (for the Genie stage). */
  target?: string;
  [key: string]: unknown;
}
import downloads from "@/assets/icons/downloads.webp";
import fileExplorer from "@/assets/icons/file-explorer.webp";
import microsoftPhotos from "@/assets/icons/microsoft-photos.webp";
import microsoftStore from "@/assets/icons/microsoft-store.webp";
import settings from "@/assets/icons/settings.webp";
import windowsMediaPlayer from "@/assets/icons/windows-media-player.webp";
import recycleBin from "@/assets/icons/recycle-bin.webp";
import windowsTerminal from "@/assets/icons/windows-terminal.webp";
import Icon from "./Icon";
import "@/styles/dock.css";
export default function Dock(props: Props) {
  const {
    className,
    light = false,
    tips = false,
    anatomy = false,
    magnify = false,
    target,
    ...rest
  } = props;

  type Item = {
    kind: "start" | "icon" | "window" | "divider";
    label: string;
    part: string;
    icon?: ImageMetadata;
    open?: boolean;
  };

  const items: Item[] = [
    { kind: "start", label: "Start", part: "start" },
    { kind: "icon", label: "File Explorer", part: "pinned", icon: fileExplorer, open: true },
    { kind: "icon", label: "Microsoft Store", part: "pinned", icon: microsoftStore },
    { kind: "icon", label: "Terminal", part: "pinned", icon: windowsTerminal, open: true },
    { kind: "icon", label: "Settings", part: "pinned", icon: settings },
    { kind: "icon", label: "Photos", part: "recent", icon: microsoftPhotos, open: true },
    { kind: "icon", label: "Media Player", part: "recent", icon: windowsMediaPlayer },
    { kind: "divider", label: "", part: "" },
    { kind: "icon", label: "Downloads", part: "downloads", icon: downloads },
    ...(anatomy
      ? ([{ kind: "window", label: "Minimized windows", part: "minimized" }] as Item[])
      : []),
    { kind: "icon", label: "Recycle Bin", part: "trash", icon: recycleBin },
  ];
  return (
    <>
      {" "}
      <div
        className={["wd-dock", light && "wd-dock--light", className].filter(Boolean).join(" ")}
        data-magnify={magnify && tips ? "" : undefined}
        aria-hidden="true"
        {...rest}
      >
        <span className="wd-dock-glass"></span>
        <span className="wd-dock-reflection"></span>
        {items.map((item) =>
          item.kind === "divider" ? (
            <span key={item.part} className="wd-dock-divider"></span>
          ) : (
            <span
              key={item.label}
              className={["wd-dock-item", item.open && "is-open"].filter(Boolean).join(" ")}
              data-wd-dock-item
              data-part={item.part}
              data-open={item.open ? "true" : undefined}
              data-genie-target={target === item.label ? "" : undefined}
            >
              {tips && <span className="wd-dock-tip">{item.label}</span>}
              {item.kind === "start" && (
                <span className="wd-dock-icon">
                  <span className="wd-dock-tile wd-dock-tile--start">
                    <Icon name="windows" size={24} />
                  </span>
                </span>
              )}
              {item.kind === "icon" && item.icon && (
                <span className="wd-dock-icon">
                  <img src={item.icon.src} alt="" loading="eager" decoding="async" />
                </span>
              )}
              {item.kind === "window" && (
                <span className="wd-dock-icon">
                  <span className="wd-dock-tile wd-dock-tile--win">
                    <i></i>
                    <i></i>
                    <i></i>
                  </span>
                </span>
              )}
              <span className="wd-dock-dot"></span>
            </span>
          ),
        )}
      </div>
    </>
  );
}
