interface Props {
  name: string;
  size?: number;
  stroke?: number;
  className?: string;
}

export default function Icon(props: Props) {
  /**
   * Monochrome UI glyph set for the landing page. 24px grid, 1.7 stroke.
   * Brand-coloured app icons come from the real asset folder instead.
   */

  const { name, size = 18, stroke = 1.7, className } = props;

  const paths: Record<string, string> = {
    "arrow-right": '<path d="M4 12h15M13 6l6 6-6 6"/>',
    "arrow-up-right": '<path d="M7 17 17 7M9 7h8v8"/>',
    "arrow-down": '<path d="M12 4v15M6 13l6 6 6-6"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    menu: '<path d="M4 8h16M4 16h16"/>',
    search: '<circle cx="11" cy="11" r="6.6"/><path d="m16 16 5 5"/>',
    download: '<path d="M12 3.5v11.5M7.2 10.4 12 15.2l4.8-4.8M4.5 20h15"/>',
    github:
      '<path fill="currentColor" stroke="none" d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.8-.25.8-.56v-2.2c-3.24.7-3.92-1.37-3.92-1.37-.53-1.35-1.3-1.7-1.3-1.7-1.06-.73.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4 1 .1-.77.4-1.27.74-1.57-2.6-.3-5.33-1.3-5.33-5.78 0-1.28.46-2.32 1.2-3.14-.12-.3-.52-1.49.12-3.1 0 0 .98-.31 3.2 1.2a11 11 0 0 1 5.84 0c2.22-1.51 3.2-1.2 3.2-1.2.64 1.61.24 2.8.12 3.1.75.82 1.2 1.86 1.2 3.14 0 4.5-2.74 5.48-5.35 5.77.42.36.8 1.08.8 2.17v3.22c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z"/>',
    windows:
      '<path fill="currentColor" stroke="none" d="M3.2 4.3 11 3.2v8.1H3.2V4.3Zm8.9-1.25L21 1.8v9.5h-8.9V3.05ZM3.2 12.5H11v8.1l-7.8-1.1v-7Zm8.9 0H21v9.5l-8.9-1.25V12.5Z"/>',
    play: '<path fill="currentColor" stroke="none" d="M8 5.2c0-.8.86-1.3 1.55-.9l10 6.8c.63.43.63 1.37 0 1.8l-10 6.8c-.69.47-1.55-.04-1.55-.9V5.2Z"/>',
    pause: '<path fill="currentColor" stroke="none" d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z"/>',
    "prev-track":
      '<path fill="currentColor" stroke="none" d="M5 5h2.2v14H5zM19 5.5v13l-9.5-6.5L19 5.5Z"/>',
    "next-track":
      '<path fill="currentColor" stroke="none" d="M16.8 5H19v14h-2.2zM5 5.5 14.5 12 5 18.5v-13Z"/>',
    wifi: '<path d="M3.5 9.4a12.4 12.4 0 0 1 17 0M6.5 12.6a8 8 0 0 1 11 0M9.4 15.7a3.8 3.8 0 0 1 5.2 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
    battery:
      '<rect x="2.5" y="7.5" width="16.5" height="9" rx="2.2"/><path d="M21 10.5v3"/><rect x="4.8" y="9.7" width="10.4" height="4.6" rx="1" fill="currentColor" stroke="none"/>',
    volume:
      '<path d="M4 9.6h3.4L12 5.7v12.6L7.4 14.4H4z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.4 7.4 0 0 1 0 10.4"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6"/>',
    camera:
      '<path d="M4 7.5h3l1.4-2h7.2l1.4 2h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5Z"/><circle cx="12" cy="13.2" r="3.4"/>',
    bluetooth: '<path d="m7 7 10 10-5 4V3l5 4L7 17"/>',
    shield:
      '<path d="M12 3 5 6v5.3c0 4.3 2.8 7.6 7 9.7 4.2-2.1 7-5.4 7-9.7V6l-7-3Z"/><path d="m9 11.8 2.2 2.2 4-4.2"/>',
    refresh:
      '<path d="M20 11a8 8 0 0 0-14.6-3.6L4 9M4 5v4h4M4 13a8 8 0 0 0 14.6 3.6L20 15M20 19v-4h-4"/>',
    layers:
      '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3.5 12.2 8.5 4.8 8.5-4.8M3.5 16.2 12 21l8.5-4.8"/>',
    monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2.2"/><path d="M8.5 21h7M12 17v4"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2.2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
    code: '<path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>',
    terminal: '<path d="M3.5 5.5h17v13h-17z"/><path d="m7 10 2.6 2L7 14M12.5 14.2H16"/>',
    keyboard:
      '<rect x="2.5" y="6" width="19" height="12" rx="2.4"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>',
    spark:
      '<path fill="currentColor" stroke="none" d="M12 1.8c.55 5.1 3.1 7.65 8.2 8.2-5.1.55-7.65 3.1-8.2 8.2-.55-5.1-3.1-7.65-8.2-8.2 5.1-.55 7.65-3.1 8.2-8.2Z"/>',
    pointer: '<path d="M5.5 3.8v15.4l3.9-3.9 2.7 6 2.6-1.2-2.7-5.9h5.5L5.5 3.8Z"/>',
    mouse: '<rect x="7" y="2.8" width="10" height="18.4" rx="5"/><path d="M12 7v4"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.4"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.4"/><path d="m4 7.5 8 6 8-6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
    moon: '<path d="M20 14.2A8.4 8.4 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z"/>',
    droplet:
      '<path d="M12 3s6.2 6.3 6.2 10.7A6.2 6.2 0 0 1 12 20a6.2 6.2 0 0 1-6.2-6.3C5.8 9.3 12 3 12 3Z"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
    clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.3V12l3.3 2"/>',
    folder:
      '<path d="M3 7.2A2.2 2.2 0 0 1 5.2 5h4l2 2.2h7.6A2.2 2.2 0 0 1 21 9.4v8.4a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.8V7.2Z"/>',
    bolt: '<path d="M13.2 2.5 4.8 13.4h6L9.8 21.5l8.4-11.1h-6l1-7.9Z"/>',
    cpu2: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 9h6v6H9z"/>',
    eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.7"/>',
    layers2: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m4 12.2 8 4.5 8-4.5"/>',
  };
  const content = paths[name] ?? "";
  return (
    <>
      {" "}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={["wd-icon", className].filter(Boolean).join(" ")}
        aria-hidden="true"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: content }}
      />
    </>
  );
}
