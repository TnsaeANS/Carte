// The item form's photos: upload from the device, or paste a link.
// The first photo is the one shown on the card.
import { MAX_IMAGES_PER_ITEM } from "@tradecards/shared";
import { useEffect, useState } from "react";
import { useUploadStatus } from "../api/hooks";
import { uploadPhoto } from "../api/upload";
import { PhotoIcon } from "./ItemCard";

interface Props {
  urls: string[];
  /** Called with an updater, so uploads that finish later add to the latest list. */
  onChange: (update: (urls: string[]) => string[]) => void;
  /** Lets the form hold off saving while files are still uploading. */
  onBusyChange?: (busy: boolean) => void;
}

export function PhotoPicker({ urls, onChange, onBusyChange }: Props) {
  const { data: status } = useUploadStatus();
  const canUpload = !!status;
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const room = MAX_IMAGES_PER_ITEM - urls.length - uploading;
  useEffect(() => onBusyChange?.(uploading > 0), [uploading, onBusyChange]);

  const addFiles = async (files: File[]) => {
    setError(null);
    const batch = files.slice(0, Math.max(room, 0));
    if (batch.length < files.length) setError(`Up to ${MAX_IMAGES_PER_ITEM} photos per item.`);
    if (batch.length === 0) return;
    setUploading((n) => n + batch.length);
    const results = await Promise.allSettled(batch.map((file) => uploadPhoto(file, status!.mode)));
    const added = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) setError(failed.reason instanceof Error ? failed.reason.message : "Upload failed");
    if (added.length > 0) onChange((prev) => [...prev, ...added].slice(0, MAX_IMAGES_PER_ITEM));
    setUploading((n) => n - batch.length);
  };

  const addLink = () => {
    const url = link.trim();
    if (!url) return;
    if (!/^https?:\/\/\S+$/i.test(url)) return setError("Links must start with http:// or https://");
    if (room <= 0) return setError(`Up to ${MAX_IMAGES_PER_ITEM} photos per item.`);
    setError(null);
    onChange((prev) => [...prev, url]);
    setLink("");
  };

  const remove = (i: number) => onChange((prev) => prev.filter((_, j) => j !== i));
  const makeCover = (i: number) => onChange((prev) => [prev[i]!, ...prev.filter((_, j) => j !== i)]);

  return (
    <fieldset className="photo-picker">
      <legend>
        Photos <span className="muted">(up to {MAX_IMAGES_PER_ITEM}; the first one is the cover)</span>
      </legend>
      <div className="photo-picker-grid">
        {urls.map((url, i) => (
          <div key={url + i} className={`photo-picker-tile ${i === 0 ? "cover" : ""}`}>
            <img src={url} alt={`Photo ${i + 1}`} />
            {i > 0 && (
              <button type="button" className="photo-picker-cover" onClick={() => makeCover(i)}>
                Make cover
              </button>
            )}
            <button type="button" className="remove-chip" onClick={() => remove(i)} aria-label={`Remove photo ${i + 1}`}>
              ×
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`up${i}`} className="photo-picker-tile pending" aria-live="polite">
            Uploading…
          </div>
        ))}
        {canUpload && room > 0 && (
          <label className="photo-picker-tile add">
            <PhotoIcon size={24} />
            Add photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void addFiles(files);
              }}
            />
          </label>
        )}
      </div>
      <div className="photo-picker-link">
        <input
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addLink();
            }
          }}
          placeholder="…or paste an image link (https://…)"
          aria-label="Image link"
        />
        <button type="button" className="btn small" onClick={addLink} disabled={!link.trim()}>
          Add link
        </button>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </fieldset>
  );
}
