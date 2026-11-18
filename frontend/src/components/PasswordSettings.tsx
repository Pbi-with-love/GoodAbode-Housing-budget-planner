import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/AuthContext";
import { changeAccountPassword } from "../services/authService";

export default function PasswordSettings() {
  const { session } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || busy) return;
    setError(""); setSaved(false);
    if (newPassword !== confirmation) { setError("New passwords do not match."); return; }
    if (currentPassword === newPassword) { setError("Choose a different new password."); return; }
    setBusy(true);
    try {
      await changeAccountPassword(session, currentPassword, newPassword);
      setCurrentPassword(""); setNewPassword(""); setConfirmation(""); setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to change password.");
    } finally { setBusy(false); }
  }

  return <form className="account-form" aria-label="Change password" onSubmit={submit}>
    <h3>Change password</h3>
    <p className="account-form__hint">Use 8 to 128 characters. Other signed in sessions will be ended.</p>
    <div className="account-form__field"><label htmlFor="current-password">Current password</label>
      <input id="current-password" type="password" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={e => { setCurrentPassword(e.target.value); setSaved(false); }} /></div>
    <div className="account-form__field"><label htmlFor="new-password">New password</label>
      <input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={newPassword} onChange={e => { setNewPassword(e.target.value); setSaved(false); }} /></div>
    <div className="account-form__field"><label htmlFor="confirm-password">Confirm new password</label>
      <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirmation} onChange={e => { setConfirmation(e.target.value); setSaved(false); }} /></div>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status" className="account-success">Password changed. Other sessions have been signed out.</p>}
    <button className="account-primary" type="submit" disabled={busy}>{busy ? "Changing…" : "Change password"}</button>
  </form>;
}
