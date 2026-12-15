import { useEffect } from "react";
import { useLocation } from "react-router-dom";

import { FARO_APP, framed } from "@/lib/faro";

/** Inside Faro only `/personajes` (the profile) and `/salon` (the hall) live in the frame; any other page takes the whole tab. */
export default function FaroGate({ children }: { children: React.ReactNode }) {
  const { pathname, search } = useLocation();
  const leaves = Boolean(FARO_APP) && framed() && pathname !== "/personajes" && pathname !== "/salon";

  useEffect(() => {
    if (leaves) window.top!.location.href = window.location.origin + pathname + search;
  }, [leaves, pathname, search]);

  return leaves ? null : <>{children}</>;
}

/** Where the Codex used to be. */
export function ToProfile() {
  useEffect(() => {
    window.location.replace(`${FARO_APP}/personajes`);
  }, []);
  return null;
}
