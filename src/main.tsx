import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { StoreProvider } from "./store/store";
import "./styles/index.css";
import { version } from "../package.json";

document.title = `哥布林破甲 v${version}`;

const container = document.getElementById("root");
if (!container) {
  throw new Error("找不到 #root 挂载点");
}

// 在首帧之前定下主题与密度，避免闪白。
const root = document.documentElement;
if (!root.dataset.theme) root.dataset.theme = "dark";
if (!root.dataset.density) root.dataset.density = "cozy";

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
