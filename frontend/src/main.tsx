import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Mukta has clear plain zeros and the rupee sign (in the latin-ext files).
import "@fontsource/mukta/latin-400.css";
import "@fontsource/mukta/latin-700.css";
import "@fontsource/mukta/latin-ext-400.css";
import "@fontsource/mukta/latin-ext-700.css";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
