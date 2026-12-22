"use client";
import { useEffect, useRef } from "react";
import { finishLogin } from "@/lib/spotify";
export default function Callback() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishLogin()
      .then(() => location.replace("/?spotify=connected"))
      .catch(() => location.replace("/?spotify=failed"));
  }, []);
  return <main className="center">Connecting Spotify…</main>;
}
