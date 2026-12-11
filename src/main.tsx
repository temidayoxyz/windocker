import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import App from "./App";
import { DesktopPanel } from "./components/DesktopPanel";
import { DynamicIsland } from "./components/DynamicIsland";
import { WindowsBridge } from "./components/WindowsBridge";
import "./brand.css";
import "./styles.css";

const view = getCurrentWebviewWindow().label;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {view === "island" ? <DynamicIsland /> : view === "windows-bridge" ? <WindowsBridge /> : view === "control" || view === "spotlight" ? <DesktopPanel view={view} /> : <App />}
  </React.StrictMode>,
);
