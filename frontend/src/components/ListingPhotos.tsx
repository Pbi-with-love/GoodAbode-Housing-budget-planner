import { useState } from "react";
import type { AuthSession } from "../lib/auth";
import type { HousingOption } from "../lib/housing";
import { uploadListingPhoto, deleteListingPhoto, reorderListingPhotos } from "../services/housingService";

export default function ListingPhotos({ option, session, onChanged }: { option: HousingOption; session: AuthSession; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); await onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to update photos."); }
    finally { setBusy(false); }
  }
  return <details className="listing-photos"><summary>Photos ({option.images.length})</summary>
    <p>At least one photo is required to publish. The first photo is the cover.</p>
    <ul>{option.images.map((image, index) => <li key={image.id}>
      <img src={image.urls.thumb} alt={`${option.name}, photo ${index + 1}`} width="100" height="75" />
      <button type="button" disabled={busy || index === 0} onClick={() => void run(() => reorderListingPhotos(session, option.id, [image.id, ...option.images.filter(i => i.id !== image.id).map(i => i.id)]))}>Make cover</button>
      <button type="button" disabled={busy} onClick={() => { if (window.confirm("Delete this photo?")) void run(() => deleteListingPhoto(session, option.id, image.id)); }}>Delete photo</button>
    </li>)}</ul>
    <label>Add photo to {option.name}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => {
      const file = e.target.files?.[0]; e.target.value = "";
      if (file) void run(() => uploadListingPhoto(session, option.id, file));
    }} /></label>
    {busy && <p role="status">Updating photos…</p>}{error && <p role="alert">{error}</p>}
  </details>;
}
