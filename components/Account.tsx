import { useEffect, useState } from "react";
import { createClient, RealtimeChannel, User, SupabaseClient } from "@supabase/supabase-js";
import { Track, unique, key } from "@/lib/music";
import { Feedback, emptyFeedback } from "@/lib/recommend";

let client: SupabaseClient | undefined;
function connect(config: { url: string; anon: string }) {
  return (client ??= createClient(config.url, config.anon, {
    auth: {
      storage: sessionStorage,
      storageKey: "offshuffle-auth",
      detectSessionInUrl: !location.hash.startsWith("#seed="),
    },
  }));
}
export function Account({
  config,
  crate,
  restore,
  notify,
  library,
  add,
}: {
  config: { url: string; anon: string };
  crate: Track[];
  restore: (tracks: Track[], taste: Feedback, history: string[]) => void;
  notify: (s: string) => void;
  library: Track[];
  add: (track: Track) => void;
}) {
  const [editing, edit] = useState(() => new URLSearchParams(location.hash.slice(1)).get("type") === "recovery");
  const [db] = useState(() => connect(config));
  const [email, address] = useState(""),
    [password, secret] = useState(""),
    [user, login] = useState<User | null>(null);
  const [pending, busy] = useState(false),
    [message, status] = useState("");
  const [code, enter] = useState(""),
    [room, join] = useState<RealtimeChannel | null>(null);
  const [online, live] = useState(false),
    [songs, suggestions] = useState<string[]>([]);
  const [choice, select] = useState("");
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, session) => {
      login(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") edit(true);
      if (event === "SIGNED_OUT") {
        edit(false);
        join(null);
        enter("");
        suggestions([]);
        secret("");
      }
    });
    return () => data.subscription.unsubscribe();
  }, [db]);
  useEffect(() => {
    if (!room) return;
    room
      .on("broadcast", { event: "song" }, ({ payload }) => {
        const id = payload?.id;
        if (typeof id === "string" && id.length < 500)
          suggestions((old) => unique([id, ...old], (x) => x).slice(0, 12));
      })
      .subscribe((state) => {
        live(state === "SUBSCRIBED");
        if (state === "CHANNEL_ERROR" || state === "TIMED_OUT")
          status("Unable to join. Check Realtime access.");
      });
    return () => {
      void db.removeChannel(room);
    };
  }, [room, db]);
  function open(id: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id)) {
      status("Enter a valid room code.");
      return;
    }
    enter(id);
    status("");
    suggestions([]);
    live(false);
    join(
      db.channel("offshuffle:" + id, { config: { private: true, broadcast: { ack: true, self: true } } }),
    );
  }
  async function action(name: string) {
    if (pending) return;
    busy(true);
    status("");
    try {
      if (name === "recover") {
        if (!email.trim()) throw Error("Enter your email address first.");
        const { error } = await db.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: location.origin + location.pathname,
        });
        if (error) throw error;
        status("If an account exists, check your email for a password reset link.");
        return;
      }
      if (name === "password" && user) {
        if (password.length < 8) throw Error("Use at least eight characters.");
        const { error } = await db.auth.updateUser({ password });
        if (error) throw error;
        secret("");
        edit(false);
        status("Password updated.");
        return;
      }
      if (name === "out") {
        const { error } = await db.auth.signOut({ scope: "local" });
        if (error) throw error;
        join(null);
        enter("");
        return;
      }
      if (!user) {
        const { data, error } =
          name === "register"
            ? await db.auth.signUp({
                email,
                password,
                options: { emailRedirectTo: location.origin + location.pathname },
              })
            : await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        secret("");
        if (!data.session) status("Check your email to confirm your account, then sign in.");
        return;
      }
      if (name === "send") {
        if ((await room?.send({ type: "broadcast", event: "song", payload: { id: choice } })) !== "ok")
          throw Error("Suggestion could not be sent.");
        return;
      }
      if (name === "export") {
        const { data, error } = await db.functions.invoke("offshuffle-export", { body: {} });
        if (error) throw error;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([data.csv], { type: "text/csv" }));
        a.download = "OffShuffle-cloud.csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return;
      }
      const bucket = db.storage.from("offshuffle-crates");
      const profile = {
        crate,
        taste: JSON.parse(localStorage.getItem("offshuffle-taste-v1") || "null") || emptyFeedback,
        history: JSON.parse(localStorage.getItem("cd-history") || "[]"),
      };
      if (name === "backup") {
        const { error } = await bucket.upload(
          user.id + "/" + Date.now() + ".json",
          new Blob([JSON.stringify(profile)], { type: "application/json" }),
        );
        if (error) throw error;
        status("Private snapshot saved.");
        return;
      }
      if (name === "save") {
        const { error } = await db
          .from("offshuffle_profiles")
          .upsert({ user_id: user.id, profile, updated_at: new Date().toISOString() });
        if (error) throw error;
        status("Cloud profile saved.");
        return;
      }
      let copy;
      if (name === "snapshot") {
        const files = await bucket.list(user.id, { limit: 1, sortBy: { column: "name", order: "desc" } });
        if (files.error) throw files.error;
        if (!files.data?.length) throw Error("No snapshots yet.");
        const { data, error } = await bucket.download(user.id + "/" + files.data[0].name);
        if (error) throw error;
        copy = JSON.parse(await data.text());
      } else {
        const { data, error } = await db
          .from("offshuffle_profiles")
          .select("profile")
          .eq("user_id", user.id)
          .maybeSingle();
        if (error) throw error;
        copy = data?.profile;
      }
      if (!copy) throw Error("No saved cloud profile yet.");
      if (
        !Array.isArray(copy.crate) ||
        !copy.crate.every(
          (t: Track) =>
            t &&
            [t.artist, t.title, t.genre, t.cover].every((v) => typeof v === "string") &&
            (!t.tags || (Array.isArray(t.tags) && t.tags.every((tag) => typeof tag === "string"))),
        ) ||
        (copy.taste?.skippedArtists !== undefined &&
          (!Array.isArray(copy.taste.skippedArtists) ||
            !copy.taste.skippedArtists.every((id: unknown) => typeof id === "string"))) ||
        !Object.keys(emptyFeedback).every(
          (k) =>
            Array.isArray(copy.taste?.[k]) && copy.taste[k].every((s: unknown) => typeof s === "string"),
        )
      )
        throw Error("Invalid backup.");
      const history = Array.isArray(copy.history)
        ? copy.history.filter((s: unknown) => typeof s === "string").slice(-80)
        : [];
      restore(unique([...crate, ...copy.crate], key), copy.taste, history);
      status(name === "snapshot" ? "Snapshot restored." : "Cloud profile restored.");
      notify("Crates merged and preferences restored.");
    } catch (e) {
      status(e instanceof Error ? e.message : "Connection unavailable. Your local crate is safe.");
    } finally {
      busy(false);
    }
  }
  const button = (name: string, title: string) => (
    <button disabled={pending} onClick={() => action(name)}>
      {title}
    </button>
  );
  return (
    <div className="connections">
      <h3>OffShuffle account</h3>
      <details>
        <summary>Privacy and storage</summary>
        <p>Your crate, history and preferences stay in this browser after sign-out. Use a private window on shared devices. Clearing site data removes local saves.</p>
        <p>Supabase handles your email and sign-in. Save and backup buttons upload your music and preferences to your account. Room members see songs you share. Music searches, artwork and playback may contact third-party providers including YouTube, Spotify, MusicBrainz, Deezer and Last.fm.</p>
      </details>
      {!user ? (
        <>
          <p>Optional. Sign in to back up your crate or share songs live.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void action("login");
            }}
          >
            <input
              aria-label="Account email"
              type="email"
              value={email}
              autoComplete="email"
              placeholder="Email"
              required
              onChange={(e) => address(e.target.value)}
            />
            <input
              aria-label="Account password"
              type="password"
              value={password}
              autoComplete="current-password"
              placeholder="Password"
              required
              onChange={(e) => secret(e.target.value)}
            />
            <div className="exportButtons">
              <button disabled={pending}>Sign in</button>
              <button type="button" disabled={pending} onClick={() => action("register")}>
                Create account
              </button>
            </div>
          </form>
          {button("recover", "Forgot password?")}
          {editing && <p>If your link has expired, request a new one.</p>}
        </>
      ) : (
        <>
          {editing ? (
            <form onSubmit={(e) => { e.preventDefault(); void action("password"); }}>
              <label>New password
                <input type="password" autoComplete="new-password" required minLength={8}
                  value={password} onChange={(e) => secret(e.target.value)} />
              </label>
              <button disabled={pending}>Update password</button>
              <button type="button" onClick={() => { secret(""); edit(false); }}>Cancel</button>
            </form>
          ) : <button onClick={() => edit(true)}>Change password</button>}
          <p>{user.email} · Your local crate stays on this device after sign-out.</p>
          <p>
            Save replaces your cloud profile. Restore merges songs and replaces local feedback and history.
          </p>
          <div className="exportButtons">
            {button("save", "Save profile")}
            {button("restore", "Restore profile")}
            {button("export", "Export cloud CSV")}
            {button("out", "Sign out")}
          </div>
          <h3>Private backups</h3>
          <div className="exportButtons">
            {button("backup", "Create snapshot")}
            {button("snapshot", "Restore latest snapshot")}
          </div>
          <h3>Live listening room</h3>
          <p>
            Keep this window open. Anyone signed in with the code can send song suggestions. Only share it
            with friends.
          </p>
          <input
            aria-label="Room code"
            placeholder="Room code"
            readOnly={!!room}
            value={code}
            onChange={(e) => enter(e.target.value.trim())}
          />
          <div className="exportButtons">
            {room ? (
              <>
                <button
                  onClick={() =>
                    navigator.clipboard.writeText(code).then(
                      () => status("Code copied."),
                      () => status("Select the code to copy it."),
                    )
                  }
                >
                  Copy code
                </button>
                <button onClick={() => join(null)}>Leave</button>
              </>
            ) : (
              <>
                <button onClick={() => open(crypto.randomUUID())}>Create room</button>
                <button onClick={() => open(code)}>Join room</button>
              </>
            )}
          </div>
          {room &&
            (online ? (
              <>
                <select value={choice} aria-label="Crate song" onChange={(e) => select(e.target.value)}>
                  <option value="">Choose a song from My Crate</option>
                  {crate.map((t) => (
                    <option key={key(t)} value={key(t)}>
                      {t.artist} — {t.title}
                    </option>
                  ))}
                </select>
                <div className="exportButtons">
                  {choice && button("send", "Send song")}
                  {songs.map((id) => {
                    const t = library.find((v) => key(v) === id);
                    return t ? (
                      <button key={id} onClick={() => add(t)}>
                        + {t.artist} — {t.title}
                      </button>
                    ) : null;
                  })}
                </div>
              </>
            ) : (
              <p>Connecting…</p>
            ))}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
