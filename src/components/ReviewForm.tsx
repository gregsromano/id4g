"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { createReviewUploadAction, submitReviewAction } from "@/app/(store)/review/[token]/actions";
import { getSupabase } from "@/lib/supabase";

const MAX_PHOTOS = 3;
const MAX_VIDEOS = 1;
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 30;
/**
 * Named types, not image/*: Safari on iPhone then hands over photos as JPEG
 * instead of HEIC, which most browsers can't show.
 */
const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime";

const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
};

/**
 * The file's type, falling back to its extension: some browsers report a
 * .mov (or any file from certain pickers) with an empty or odd type.
 */
function fileType(file: File): string {
  if (ACCEPT.split(",").includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return TYPE_BY_EXTENSION[ext] ?? file.type;
}

type Attachment = {
  id: string;
  name: string;
  kind: "image" | "video";
  previewUrl: string;
  state: "uploading" | "done" | "failed";
  path?: string;
  message?: string;
};

/** Seconds of a video file, or null if this browser can't read it (e.g. HEVC). */
function videoSeconds(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const timer = window.setTimeout(() => resolve(null), 8000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve(Number.isFinite(video.duration) ? video.duration : null);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    video.src = url;
  });
}

/** One product's review on the /review page: stars, a few words, photos or a clip, name. */
export default function ReviewForm({
  token,
  productId,
  defaultName,
}: {
  token: string;
  productId: string;
  defaultName: string;
}) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [name, setName] = useState(defaultName);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [pickError, setPickError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrls = useRef<string[]>([]);

  // Free the local previews when the form goes away.
  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function patch(id: string, change: Partial<Attachment>) {
    setAttachments((all) => all.map((a) => (a.id === id ? { ...a, ...change } : a)));
  }

  async function upload(id: string, file: File, type: string) {
    try {
      const slot = await createReviewUploadAction(token, productId, type);
      if (!slot.ok) {
        patch(id, { state: "failed", message: slot.message });
        return;
      }
      // Browser -> Storage directly: Vercel caps a request to the server at 4.5MB.
      // For a File, storage-js sends the file's OWN type and ignores
      // contentType, so a .mov the browser left untyped would arrive as
      // application/octet-stream and be refused by the bucket. Relabel it.
      const body = file.type === type ? file : new File([file], file.name, { type });
      const { error: putError } = await getSupabase()
        .storage.from("review-media")
        .uploadToSignedUrl(slot.path, slot.token, body, { contentType: type });
      if (putError) {
        patch(id, {
          state: "failed",
          message: /size|large/i.test(putError.message) ? "Too large to upload." : "Upload failed.",
        });
        return;
      }
      patch(id, { state: "done", path: slot.path });
    } catch {
      patch(id, { state: "failed", message: "Upload failed. Check your connection." });
    }
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (inputRef.current) inputRef.current.value = "";
    setPickError(null);
    let photos = attachments.filter((a) => a.kind === "image").length;
    let videos = attachments.filter((a) => a.kind === "video").length;
    const problems: string[] = [];

    for (const file of files) {
      const type = fileType(file);
      const kind = type.startsWith("video/") ? "video" : type.startsWith("image/") ? "image" : null;
      if (!kind || !ACCEPT.split(",").includes(type)) {
        problems.push(`${file.name} isn't a supported photo or video.`);
        continue;
      }
      if (kind === "image" && photos >= MAX_PHOTOS) {
        problems.push(`Up to ${MAX_PHOTOS} photos.`);
        continue;
      }
      if (kind === "video" && videos >= MAX_VIDEOS) {
        problems.push("Just one video.");
        continue;
      }
      if (file.size > (kind === "image" ? MAX_PHOTO_BYTES : MAX_VIDEO_BYTES)) {
        problems.push(
          kind === "image"
            ? `${file.name} is too large (20 MB max).`
            : `That video is too large (50 MB max). Try a shorter clip.`,
        );
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.push(previewUrl);
      if (kind === "video") {
        const seconds = await videoSeconds(previewUrl);
        if (seconds !== null && seconds > MAX_VIDEO_SECONDS + 1) {
          problems.push(`That clip is ${Math.round(seconds)} seconds. Keep it to ${MAX_VIDEO_SECONDS} or less.`);
          continue;
        }
      }
      if (kind === "image") photos += 1;
      else videos += 1;
      const id = crypto.randomUUID();
      setAttachments((all) => [...all, { id, name: file.name, kind, previewUrl, state: "uploading" }]);
      void upload(id, file, type);
    }
    if (problems.length > 0) setPickError([...new Set(problems)].join(" "));
  }

  function remove(id: string) {
    setAttachments((all) => all.filter((a) => a.id !== id));
    setPickError(null);
  }

  const uploading = attachments.some((a) => a.state === "uploading");
  const failed = attachments.some((a) => a.state === "failed");
  const photoCount = attachments.filter((a) => a.kind === "image").length;
  const videoCount = attachments.filter((a) => a.kind === "video").length;
  const canAddMore = photoCount < MAX_PHOTOS || videoCount < MAX_VIDEOS;

  if (done) {
    return (
      <p className="text-sm text-[var(--accent)]">
        Thank you! Your review will appear on the site once it&rsquo;s approved.
      </p>
    );
  }

  function submit() {
    setError(null);
    if (rating === 0) {
      setError("Pick a star rating.");
      return;
    }
    if (uploading) {
      setError("Wait for your photos or video to finish uploading.");
      return;
    }
    if (failed) {
      setError("Remove the file that didn't upload, then submit.");
      return;
    }
    const media = attachments.flatMap((a) => (a.path ? [a.path] : []));
    startTransition(async () => {
      const result = await submitReviewAction(token, { productId, rating, authorName: name, body, media });
      if ("error" in result) setError(result.error);
      else setDone(true);
    });
  }

  const shown = hover || rating;
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Rating" className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            className={`text-3xl leading-none transition-colors ${
              n <= shown ? "text-[#f5b301]" : "text-[var(--border)]"
            }`}
          >
            ★
          </button>
        ))}
      </div>

      <label className="block">
        <span className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Your review (optional)
        </span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="How does it look, fit and feel?"
          className="w-full border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </label>

      <div>
        <span className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Photos or a video (optional)
        </span>
        <p className="mb-3 text-xs text-[var(--text-muted)]">
          Up to {MAX_PHOTOS} photos and one clip of {MAX_VIDEO_SECONDS} seconds or less.
        </p>
        {attachments.length > 0 && (
          <ul className="mb-3 flex flex-wrap gap-3">
            {attachments.map((a) => (
              <li key={a.id} className="w-24">
                <div className="relative h-24 w-24 overflow-hidden border border-[var(--border)] bg-[var(--bg-section-alt)]">
                  {/* While uploading the box shows only the spinner, never
                      the spinner over the picture (nothing drawn on top of
                      anything else). */}
                  {a.state === "uploading" ? (
                    <div className="flex h-full w-full items-center justify-center">
                      <span className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
                    </div>
                  ) : a.kind === "image" ? (
                    // A local preview (blob: URL), which next/image can't load.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.previewUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <video
                      src={a.previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                  {a.state === "uploading"
                    ? "Uploading..."
                    : a.state === "failed"
                      ? ""
                      : a.kind === "video"
                        ? "Video"
                        : "Photo"}
                </p>
                {a.state === "failed" && <p className="text-xs text-red-400">{a.message}</p>}
                <button
                  type="button"
                  onClick={() => remove(a.id)}
                  aria-label={`Remove ${a.kind === "video" ? "video" : "photo"}`}
                  className="min-h-[44px] text-xs uppercase tracking-widest text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {canAddMore && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-[44px] border border-[var(--border)] px-4 text-xs uppercase tracking-widest text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
          >
            {attachments.length === 0 ? "Add photos or a video" : "Add more"}
          </button>
        )}
        <input ref={inputRef} type="file" accept={ACCEPT} multiple onChange={pick} className="hidden" />
        {pickError && <p className="mt-2 text-sm text-red-400">{pickError}</p>}
      </div>

      <label className="block">
        <span className="mb-1 block text-xs uppercase tracking-widest text-[var(--text-muted)]">
          Name to show
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          className="w-full max-w-xs border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
        />
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button type="button" onClick={submit} disabled={isPending || uploading} className="btn-primary disabled:opacity-40">
        {isPending ? "Sending..." : uploading ? "Uploading..." : "Submit review"}
      </button>
    </div>
  );
}
