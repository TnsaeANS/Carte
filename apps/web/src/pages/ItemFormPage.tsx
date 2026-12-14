import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CATEGORIES, CONDITIONS, MAX_IMAGES_PER_ITEM, type Item, type ItemInput } from "@tradecards/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../api/client";
import { keys, useItem } from "../api/hooks";
import { ConfirmDialog } from "../components/Dialog";
import { ErrorText } from "../components/ErrorText";
import { usePopup } from "../components/popup";
import { Select } from "../components/Select";
import { conditionLabel } from "../lib/format";

const empty: ItemInput = {
  name: "",
  description: "",
  category: "cards",
  condition: "GOOD",
  authenticityNotes: null,
  visibility: "PUBLIC",
  imageUrls: [],
};

/** Create (/inventory/new) or edit (/inventory/:id/edit) an item. Images are URLs for the MVP; uploads come later. */
export function ItemFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const { data: existing } = useItem(id ?? "");
  const [form, setForm] = useState<ItemInput>(empty);
  const [imagesText, setImagesText] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const popup = usePopup();
  const [confirming, setConfirming] = useState(false);
  /** Back to your inventory or the trade you were building; from anywhere else, show the inventory. */
  const done = () => {
    if (popup && (popup.page === "/inventory" || popup.page.startsWith("/trades/"))) popup.close();
    else navigate("/inventory");
  };

  useEffect(() => {
    if (existing) {
      setForm({ ...existing });
      setImagesText(existing.imageUrls.join("\n"));
    }
  }, [existing]);

  const save = useMutation({
    mutationFn: (body: ItemInput) =>
      editing ? api<Item>(`/items/${id}`, { method: "PATCH", body }) : api<Item>("/items", { method: "POST", body }),
    onSuccess: async (item) => {
      await qc.invalidateQueries({ queryKey: keys.myItems });
      qc.setQueryData(keys.item(item.id), item);
      done();
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/items/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.myItems });
      done();
    },
  });

  const set = <K extends keyof ItemInput>(k: K, v: ItemInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const imageUrls = imagesText.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, MAX_IMAGES_PER_ITEM);
    save.mutate({ ...form, imageUrls, authenticityNotes: form.authenticityNotes || null });
  };

  return (
    <>
      <form className="panel narrow" onSubmit={submit}>
        <h1>{editing ? "Edit item" : "Add an item to your inventory"}</h1>
        <label>
          Name
          <input value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={100} />
        </label>
        <label>
          Description
          <textarea rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} />
        </label>
        <div className="row">
          <label>
            Category
            <Select
              label="Category"
              value={form.category}
              options={CATEGORIES.map((c) => ({ value: c, label: c[0]!.toUpperCase() + c.slice(1) }))}
              onChange={(v) => set("category", v)}
            />
          </label>
          <label>
            Condition
            <Select
              label="Condition"
              value={form.condition}
              options={CONDITIONS.map((c) => ({ value: c, label: conditionLabel[c] }))}
              onChange={(v) => set("condition", v)}
            />
          </label>
        </div>
        <label>
          Image URLs (one per line, up to {MAX_IMAGES_PER_ITEM})
          <textarea rows={3} value={imagesText} onChange={(e) => setImagesText(e.target.value)} placeholder="https://…" />
        </label>
        <label>
          Authenticity notes (optional)
          <input value={form.authenticityNotes ?? ""} onChange={(e) => set("authenticityNotes", e.target.value)} maxLength={1000} />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.visibility === "PUBLIC"} onChange={(e) => set("visibility", e.target.checked ? "PUBLIC" : "PRIVATE")} />
          Public — show this on my profile and in search
        </label>
        <ErrorText error={save.error ?? remove.error} />
        <div className="row">
          <button className="btn primary" disabled={save.isPending}>
            {editing ? "Save changes" : "Add to inventory"}
          </button>
          {editing && (
            <button
              type="button"
              className="btn danger"
              disabled={remove.isPending}
              onClick={() => setConfirming(true)}
            >
              Delete
            </button>
          )}
        </div>
      </form>
      {confirming && (
        <ConfirmDialog
          title="Delete this item?"
          body="It leaves your inventory for good. Trade history keeps a record of it."
          confirmLabel="Yes, delete"
          cancelLabel="Keep it"
          tone="danger"
          onConfirm={() => {
            setConfirming(false);
            remove.mutate();
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
