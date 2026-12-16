"use client";

import { useRef, useState } from "react";
import { Button, Panel, Tag } from "@/components/ui";
import { initialsFor, useAuthUser } from "@/components/auth/AuthProvider";

const MAX_FILE = 5 * 1024 * 1024;
const TARGET = 256;
const ACCEPT = ["image/png", "image/jpeg", "image/webp"];

/** Crop to a centred square, resize to 256×256 and encode as JPEG. */
async function toAvatarDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not read that image."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = TARGET;
    canvas.height = TARGET;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not process the image.");
    const side = Math.min(img.width, img.height);
    const sx = (img.width - side) / 2;
    const sy = (img.height - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET, TARGET);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AvatarUploader() {
  const { user, avatar, refreshAvatar } = useAuthUser();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setSaved(null);
    if (!ACCEPT.includes(file.type)) {
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > MAX_FILE) {
      setError("Image must be 5 MB or smaller.");
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await toAvatarDataUrl(file);
      const res = await fetch("/api/profile/avatar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save the picture.");
        return;
      }
      await refreshAvatar();
      setSaved("Picture updated");
      window.setTimeout(() => setSaved(null), 2_000);
    } catch (e) {
      setError((e as Error).message || "Could not upload the picture.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setSaved(null);
    setBusy(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (!res.ok) {
        setError("Could not remove the picture.");
        return;
      }
      await refreshAvatar();
      setSaved("Picture removed");
      window.setTimeout(() => setSaved(null), 2_000);
    } catch {
      setError("Could not remove the picture.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Profile picture"
      subtitle="Shown in the sidebar and workspace"
      className="mt-4"
      action={saved ? <Tag tone="mint">{saved}</Tag> : undefined}
    >
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-ink text-lg font-semibold text-paper">
          {avatar ? (
            <img src={avatar} alt="Profile picture" className="h-full w-full object-cover" />
          ) : (
            initialsFor(user)
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT.join(",")}
            aria-label="Upload profile picture"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
          <Button type="button" size="sm" loading={busy} onClick={() => inputRef.current?.click()}>
            {avatar ? "Change picture" : "Upload picture"}
          </Button>
          {avatar && (
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          )}
        </div>
      </div>
      {error ? (
        <p className="mt-3 text-xs text-ember" role="alert">
          {error}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-muted">
        PNG, JPEG or WebP up to 5 MB. Resized to 256×256 and stored with your account.
      </p>
    </Panel>
  );
}
