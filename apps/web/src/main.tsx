import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { setBookLibrary } from "@bertinis-vault/vetools-ref";
import Gate from "@/routes/Gate";
import FaroGate, { ToProfile } from "@/components/FaroGate";
import LanguageSwitch from "@/components/ui/LanguageSwitch";
import { FARO_APP, framed } from "@/lib/faro";
import { startLang } from "@/lib/translate";

// Every book, so a saved character finds its picks wherever it is opened. The
// Forge narrows this to what the character's table allows.
setBookLibrary("all");

/*
 * The working rooms load when they are entered.
 *
 * The Gate is the door: it shows the title and asks whether you are starting
 * or continuing. It has no business waiting for the Forge's chambers, the
 * Codex's tomes and the Ritual's export to parse before it can paint.
 */
const Forge = lazy(() => import("@/routes/Forge"));
const Codex = lazy(() => import("@/routes/Codex"));
const Ritual = lazy(() => import("@/routes/Ritual"));
// A borrowed tome: someone else's code, opened as a character. Lazy like the
// rest — most visits never reach it, and it pulls the whole Vision with it.
const SharedTome = lazy(() => import("@/routes/SharedTome"));
const Credits = lazy(() => import("@/routes/Credits"));
const Personajes = lazy(() => import("@/routes/Personajes"));
const SalonTomo = lazy(() => import("@/routes/SalonTomo"));
const AccessHeld = lazy(() => import("@/routes/AccessHeld"));
// Order is the cascade: Tailwind's layers first, then the rules that override
// its preflight. See the note at the top of globals.css.
import "./styles/globals.css";
import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/animations.css";

// Restore the language the visitor chose last time (whole page, Google translator).
startLang();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Visitors who asked their system for less motion get opacity changes
        only: no sliding, spinning or scaling. */}
    <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <FaroGate>
      {!(FARO_APP && framed()) && <LanguageSwitch />}
      {/* Nothing on purpose: the swap is a frame or two on a warm cache, and
          a spinner that flashes is worse than a beat of the page you left. */}
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Gate />} />
          <Route path="/forge" element={<Forge />} />
          <Route path="/codex" element={FARO_APP && !framed() ? <ToProfile /> : <Codex />} />
          {FARO_APP && <Route path="/personajes" element={framed() ? <Personajes /> : <ToProfile />} />}
          {FARO_APP && <Route path="/salon" element={<SalonTomo />} />}
          <Route path="/ritual" element={<Ritual />} />
          <Route path="/tomo/:code" element={<SharedTome />} />
          <Route path="/creditos" element={<Credits />} />
          <Route path="/acceso" element={<AccessHeld />} />
        </Routes>
      </Suspense>
      </FaroGate>
    </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
