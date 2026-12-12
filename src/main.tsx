import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./styles.css";
import App from "./App";
import { AuthProvider } from "./lib/auth";
import { LangProvider } from "./lib/i18n";
import { ToastProvider } from "./components/ui";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <LangProvider><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></LangProvider>
    </BrowserRouter>
  </React.StrictMode>
);
