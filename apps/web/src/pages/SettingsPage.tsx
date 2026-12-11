import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CONTACT_KINDS, type ContactInput, type ContactKind } from "@tradecards/shared";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { keys, useContacts, useMe } from "../api/hooks";
import { ErrorText } from "../components/ErrorText";

/** Profile + settings on one page (decision from the design doc). */
export function SettingsPage() {
  const { data: me } = useMe();
  const { data: contacts } = useContacts();
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [contact, setContact] = useState<ContactInput>({ kind: "EMAIL", value: "", label: "" });

  useEffect(() => {
    if (me) {
      setDisplayName(me.displayName);
      setBio(me.bio);
    }
  }, [me]);

  const saveProfile = useMutation({
    mutationFn: () => api("/me", { method: "PATCH", body: { displayName, bio } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
  const addContact = useMutation({
    mutationFn: (c: ContactInput) => api("/me/contacts", { method: "POST", body: { ...c, label: c.label || undefined } }),
    onSuccess: () => {
      setContact({ kind: contact.kind, value: "", label: "" });
      qc.invalidateQueries({ queryKey: keys.contacts });
    },
  });
  const removeContact = useMutation({
    mutationFn: (id: string) => api(`/me/contacts/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.contacts }),
  });

  return (
    <>
      <h1>Profile & settings</h1>
      <form
        className="panel narrow"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          saveProfile.mutate();
        }}
      >
        <h2>Profile</h2>
        <label>
          Display name
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} minLength={2} maxLength={40} required />
        </label>
        <label>
          Bio
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={500} />
        </label>
        <ErrorText error={saveProfile.error} />
        <button className="btn primary" disabled={saveProfile.isPending}>
          {saveProfile.isSuccess ? "Saved ✓" : "Save profile"}
        </button>
      </form>

      <section className="panel narrow">
        <h2>Contact info</h2>
        <p className="muted">
          Never public. A trade partner sees these only when your trade completes, or if you choose “Share my contact” during a trade.
        </p>
        <ul className="list">
          {contacts?.map((c) => (
            <li key={c.id} className="list-row">
              <span>
                <strong>{c.label || c.kind.toLowerCase()}:</strong> {c.value}
              </span>
              <button className="btn small" onClick={() => removeContact.mutate(c.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <form
          className="row wrap"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            addContact.mutate(contact);
          }}
        >
          <select value={contact.kind} onChange={(e) => setContact({ ...contact, kind: e.target.value as ContactKind })}>
            {CONTACT_KINDS.map((k) => (
              <option key={k} value={k}>
                {k.toLowerCase()}
              </option>
            ))}
          </select>
          <input placeholder="Label (e.g. Telegram)" value={contact.label ?? ""} onChange={(e) => setContact({ ...contact, label: e.target.value })} maxLength={40} />
          <input placeholder="Value" value={contact.value} onChange={(e) => setContact({ ...contact, value: e.target.value })} required maxLength={200} />
          <button className="btn">Add</button>
        </form>
        <ErrorText error={addContact.error} />
      </section>
    </>
  );
}
